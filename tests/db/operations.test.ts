import { describe, expect, it } from 'vitest';
import { processOutbox, runScheduled } from '@/server/notifications';
import { addDays, today, weekday } from '@/lib/time';
import type { Appointment, Notification, Overview, Page, Report, ScheduleData } from '@/lib/api-types';
import { admin, app, key, visitor, workspaceOf } from './helpers';

type Client = Awaited<ReturnType<typeof visitor>>;
const setStatus = (c: Client, a: Appointment, to: string, version = a.version) =>
  c.call<{ appointment: Appointment }>('POST', `/staff/appointments/${a.id}/status`, {
    to,
    version,
    key: key(),
  });
/** A weekend date, on which no fixture shifts exist. */
const freeDay = () => {
  let date = addDays(today(), 2);
  while (weekday(date) < 6) date = addDays(date, 1);
  return date;
};

describe('staff simulation', () => {
  it('sees a visitor booking and moves it through its lifecycle', async () => {
    const client = await visitor();
    const booked = await client.book();
    const overview = await client.call<Overview>('GET', '/staff/overview');
    expect(overview.latest?.reference).toBe(booked.reference);

    const found = await client.call<Page<Appointment>>(
      'GET',
      `/staff/appointments?q=${booked.reference.toLowerCase()}`,
    );
    expect(found.items).toHaveLength(1);
    expect(
      await client.refused('POST', `/staff/appointments/${booked.id}/status`, {
        to: 'completed',
        version: 1,
        key: key(),
      }),
    ).toBe('409 INVALID_TRANSITION');
    expect(
      await client.refused('POST', `/staff/appointments/${booked.id}/status`, {
        to: 'no_show',
        version: 1,
        key: key(),
      }),
    ).toBe('409 TOO_EARLY');
    await setStatus(client, booked, 'checked_in');
    await setStatus(client, booked, 'completed', 2);
    const detail = await client.detail(booked.reference);
    expect(detail.appointment.status).toBe('completed');
    expect(detail.events.map((e) => [e.actor, e.toStatus])).toEqual([
      ['visitor', 'confirmed'],
      ['staff_simulation', 'checked_in'],
      ['staff_simulation', 'completed'],
    ]);
    expect(
      await client.refused('POST', `/appointments/${booked.id}/cancel`, { version: 3, key: key() }),
    ).toBe('409 INVALID_TRANSITION');
  });

  it('counts the overview and report from real rows', async () => {
    const client = await visitor();
    const ws = await workspaceOf(client);
    const before = await client.call<Overview>('GET', '/staff/overview');
    await client.book();
    const after = await client.call<Overview>('GET', '/staff/overview');
    expect(after.upcoming).toBe(before.upcoming + 1);
    const range = `from=${addDays(today(), -7)}&to=${addDays(today(), 14)}`;
    const report = await client.call<Report>('GET', `/staff/report?${range}`);
    const [row] =
      await admin`select count(*) filter (where status = 'no_show')::int as n from velora.appointments where workspace_id = ${ws}`;
    expect(report.outcomes.no_show).toBe(row!.n);
    for (const p of report.practitioners) expect(p.booked).toBeLessThanOrEqual(p.offered);
  });
});

describe('schedule', () => {
  it('adds a shift with bookable slots, then withdraws it', async () => {
    const client = await visitor();
    const day = freeDay();
    const body = {
      practitionerId: 'marcus-reed',
      locationId: 'garden-quarter',
      date: day,
      start: '09:00',
      end: '11:00',
    };
    const { id } = await client.call<{ id: string }>('POST', '/staff/shifts', body);
    const slots = await client.slots(`service=dental-care&date=${day}`);
    expect(slots).toHaveLength(4);
    expect(await client.refused('POST', '/staff/shifts', { ...body, start: '10:30', end: '12:00' })).toBe(
      '409 SHIFT_OVERLAP',
    );
    // A booking protects its shift.
    const booked = await client.book(slots[0]);
    expect(await client.refused('DELETE', `/staff/shifts/${id}`)).toBe('409 SHIFT_HAS_BOOKINGS');
    expect(await client.refused('POST', `/staff/slots/${slots[0]!.id}`, { blocked: true })).toBe(
      '409 SLOT_BOOKED',
    );
    await setStatus(client, booked, 'cancelled');
    await client.call('DELETE', `/staff/shifts/${id}`);
    expect(await client.slots(`service=dental-care&date=${day}`)).toHaveLength(0);
    // The same hours can be published again.
    await client.call('POST', '/staff/shifts', body);
    expect(await client.slots(`service=dental-care&date=${day}`)).toHaveLength(4);
  });

  it('refuses impossible shifts', async () => {
    const client = await visitor();
    const base = {
      practitionerId: 'marcus-reed',
      locationId: 'garden-quarter',
      date: freeDay(),
      start: '09:00',
      end: '11:00',
    };
    const post = (body: object) => client.refused('POST', '/staff/shifts', { ...base, ...body });
    expect(await post({ locationId: 'north-quarter' })).toBe('409 INVALID_ASSIGNMENT');
    expect(await post({ date: today() })).toBe('409 SHIFT_DATE_RANGE');
    expect(await post({ date: addDays(today(), 61) })).toBe('409 SHIFT_DATE_RANGE');
    expect(await post({ start: '11:00', end: '09:00' })).toBe('409 SHIFT_TIME_RANGE');
    expect(await post({ start: '09:15' })).toBe('409 SHIFT_TIME_RANGE');
    expect(await post({ start: '05:00' })).toBe('409 SHIFT_TIME_RANGE');
  });

  it('blocks and reopens a free time', async () => {
    const client = await visitor();
    const slot = (await client.slots())[0]!;
    await client.call('POST', `/staff/slots/${slot.id}`, { blocked: true });
    expect((await client.slots()).map((s) => s.id)).not.toContain(slot.id);
    await client.call('POST', `/staff/slots/${slot.id}`, { blocked: false });
    expect((await client.slots()).map((s) => s.id)).toContain(slot.id);
    const date = slot.startAt.slice(0, 10);
    const { slots } = await client.call<ScheduleData>(
      'GET',
      `/staff/schedule?from=${date}&to=${date}&practitioner=marcus-reed`,
    );
    expect(slots.length).toBeGreaterThan(0);
  });

  it('keeps local opening hours across both clock changes', async () => {
    const client = await visitor();
    const ws = await workspaceOf(client);
    const starts = await admin.begin(async (tx) => {
      const out: string[] = [];
      // Saturday to Monday around the change to summer time and back again.
      for (const day of ['2027-03-27', '2027-03-29', '2027-10-30', '2027-11-01']) {
        await tx`select velora.create_shift(${ws}, 'marcus-reed', 'garden-quarter', ${day}::date, '09:00', '10:00')`;
        const [row] =
          await tx`select to_char(min(start_at) at time zone 'UTC', 'HH24:MI') as utc from velora.availability_slots
          where workspace_id = ${ws} and start_at::date = ${day}::date`;
        out.push(row!.utc);
      }
      return out;
    });
    expect(starts).toEqual(['08:00', '07:00', '07:00', '08:00']);
    // 02:30 does not exist on the morning the clocks go forward.
    await expect(
      admin`select velora.create_shift(${ws}, 'marcus-reed', 'garden-quarter', '2027-03-28', '02:30', '04:00')`,
    ).rejects.toThrow('INVALID_LOCAL_TIME');
  });
});

describe('notification previews', () => {
  const list = (c: Client, state = '') =>
    c.call<Page<Notification>>('GET', `/staff/notifications?state=${state}`);

  it('retries with growing delays, fails after three attempts and recovers by hand', async () => {
    const client = await visitor();
    const ws = await workspaceOf(client);
    const process = () =>
      client.call<{ processed: number; failed: number }>('POST', '/staff/notifications/process', {});
    expect((await process()).failed).toBe(1);
    const [item] = (await list(client, 'retry_scheduled')).items;
    expect(item).toMatchObject({ attempts: 1, lastError: 'Simulated preview failure' });
    const delay = async () => {
      const [row] =
        await admin`select round(extract(epoch from next_attempt_at - updated_at))::int as s from velora.notification_outbox where id = ${item!.id}`;
      return row!.s as number;
    };
    expect(await delay()).toBe(60);
    expect((await process()).failed).toBe(0); // not due yet
    const skipWait = () =>
      admin`update velora.notification_outbox set next_attempt_at = now() where id = ${item!.id} and workspace_id = ${ws}`;
    await skipWait();
    await process();
    expect(await delay()).toBe(240);
    await skipWait();
    await process();
    expect((await list(client, 'failed')).items).toMatchObject([{ id: item!.id, attempts: 3 }]);

    await client.call('POST', `/staff/notifications/${item!.id}/retry`, {});
    expect((await list(client, 'previewed')).items.find((n) => n.id === item!.id)).toMatchObject({
      attempts: 1,
    });
    expect(await client.refused('POST', `/staff/notifications/${item!.id}/retry`, {})).toBe(
      '409 NOTIFICATION_NOT_RETRYABLE',
    );
  });

  it('never processes an item twice when two workers run together', async () => {
    const client = await visitor();
    const ws = await workspaceOf(client);
    await admin`update velora.notification_outbox set next_attempt_at = now(), simulate_failures = 0 where workspace_id = ${ws}`;
    const [total] =
      await admin`select count(*)::int as n from velora.notification_outbox where workspace_id = ${ws} and state = 'queued'`;
    const runs = await Promise.all(
      [1, 2, 3].map(() => client.call<{ processed: number }>('POST', '/staff/notifications/process', {})),
    );
    expect(runs.reduce((sum, r) => sum + r.processed, 0)).toBe(total!.n);
    expect(
      await admin`select 1 from velora.notification_outbox where workspace_id = ${ws} and attempts > 1`,
    ).toHaveLength(0);
  });

  it('picks up work whose worker stopped, once the lease has run out', async () => {
    const client = await visitor();
    const booked = await client.book();
    await admin`update velora.notification_outbox set state = 'processing', next_attempt_at = now() - interval '1 second' where appointment_id = ${booked.id} and kind = 'confirmation'`;
    await processOutbox(app, { limit: 50 });
    const { notifications } = await client.detail(booked.reference);
    expect(notifications.find((n) => n.kind === 'confirmation')?.state).toBe('previewed');
  });

  it('runs the scheduled job across workspaces', async () => {
    const [a, b] = await Promise.all([visitor(), visitor()]);
    await runScheduled(app);
    for (const client of [a, b]) {
      const { items } = await list(client, 'previewed');
      expect(items.length).toBeGreaterThan(0);
    }
  });
});
