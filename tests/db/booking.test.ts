import { describe, expect, it } from 'vitest';
import type { Appointment } from '@/lib/api-types';
import { admin, key, visitor, workspaceOf } from './helpers';

const statuses = (responses: Response[]) => responses.map((r) => r.status).sort();

describe('booking', () => {
  it('stores a confirmed appointment with its event, confirmation and reminder', async () => {
    const client = await visitor();
    const slot = (await client.slots())[0]!;
    const booked = await client.book(slot);
    expect(booked).toMatchObject({
      status: 'confirmed',
      startAt: expect.stringContaining(slot.startAt.slice(0, 16)),
      version: 1,
    });
    expect(booked.reference).toMatch(/^VH-[A-Z0-9]{6}$/);

    const detail = await client.detail(booked.reference);
    expect(detail.events).toMatchObject([{ type: 'booked', actor: 'visitor', toStatus: 'confirmed' }]);
    const kinds = Object.fromEntries(detail.notifications.map((n) => [n.kind, n]));
    expect(kinds.confirmation).toMatchObject({ state: 'previewed', attempts: 1 });
    expect(kinds.confirmation!.body).toContain('No message was sent');
    expect(kinds.reminder).toBeDefined();
    expect((await client.slots()).map((s) => s.id)).not.toContain(slot.id);
  });

  it('confirms exactly one of ten simultaneous requests for a slot', async () => {
    const client = await visitor();
    const slot = (await client.slots())[0]!;
    const contacts = await client.contacts();
    const responses = await Promise.all(
      contacts
        .slice(0, 10)
        .map((contact) =>
          client.raw('POST', '/appointments', {
            slotId: slot.id,
            serviceId: 'dental-care',
            contactId: contact.id,
            key: key(),
          }),
        ),
    );
    expect(statuses(responses)).toEqual([201, ...Array(9).fill(409)]);
    const [row] =
      await admin`select count(*)::int as n from velora.appointments where slot_id = ${slot.id} and status <> 'cancelled'`;
    expect(row!.n).toBe(1);
  });

  it('refuses a second live row for a slot even from direct SQL', async () => {
    const client = await visitor();
    const booked = await client.book();
    await expect(admin`
      insert into velora.appointments (workspace_id, reference, slot_id, contact_id, service_id, practitioner_id, location_id, start_at, end_at, source)
      select workspace_id, 'VH-ZZZZZZ', slot_id, (select id from velora.demo_contacts c where c.workspace_id = a.workspace_id and c.id <> a.contact_id limit 1),
             service_id, practitioner_id, location_id, start_at, end_at, 'visitor'
        from velora.appointments a where id = ${booked.id}`).rejects.toThrow(
      /appointments_one_live_per_slot/,
    );
  });

  it('replays an identical request and creates one record and one confirmation', async () => {
    const client = await visitor();
    const body = {
      slotId: (await client.slots())[0]!.id,
      serviceId: 'dental-care',
      contactId: (await client.contacts())[0]!.id,
      key: key(),
    };
    const responses = await Promise.all([1, 2, 3].map(() => client.raw('POST', '/appointments', body)));
    expect(statuses(responses)).toEqual([201, 201, 201]);
    const references = await Promise.all(
      responses.map(async (r) => ((await r.json()) as { appointment: Appointment }).appointment.reference),
    );
    expect(new Set(references).size).toBe(1);
    const detail = await client.detail(references[0]!);
    expect(detail.events).toHaveLength(1);
    expect(detail.notifications.filter((n) => n.kind === 'confirmation')).toHaveLength(1);

    const other = { ...body, contactId: (await client.contacts())[1]!.id };
    expect(await client.refused('POST', '/appointments', other)).toBe('409 IDEMPOTENCY_MISMATCH');
  });

  it('stops one demo profile being in two places at once', async () => {
    const client = await visitor();
    // Find a moment at which two general practitioners are both free.
    const { days } = await client.call<{ days: { date: string }[] }>(
      'GET',
      '/availability?service=general-practice',
    );
    for (const { date } of days) {
      const slots = await client.slots(`service=general-practice&date=${date}`);
      const pair = slots.flatMap((a) =>
        slots.filter((b) => b.startAt === a.startAt && b.id !== a.id).map((b) => [a, b] as const),
      )[0];
      if (!pair) continue;
      await client.book(pair[0], 0, 'general-practice');
      const again = {
        slotId: pair[1].id,
        serviceId: 'general-practice',
        contactId: (await client.contacts())[0]!.id,
        key: key(),
      };
      expect(await client.refused('POST', '/appointments', again)).toBe('409 CONTACT_CONFLICT');
      return;
    }
    throw new Error('fixtures contain no overlapping general practice times');
  });

  it('refuses past slots, wrong services, unknown ids and personal data', async () => {
    const client = await visitor();
    const slot = (await client.slots())[0]!;
    const contactId = (await client.contacts())[0]!.id;
    const base = { slotId: slot.id, serviceId: 'dental-care', contactId, key: key() };
    const [past] =
      await admin`select id from velora.availability_slots where workspace_id = ${await workspaceOf(client)} and start_at < now() limit 1`;
    const post = (body: object) => client.refused('POST', '/appointments', { ...base, key: key(), ...body });
    expect(await post({ slotId: past!.id })).toBe('409 SLOT_UNAVAILABLE');
    expect(await post({ serviceId: 'dermatology' })).toBe('409 INVALID_ASSIGNMENT');
    expect(await post({ slotId: key() })).toBe('404 SLOT_NOT_FOUND');
    expect(await post({ contactId: key() })).toBe('404 CONTACT_NOT_FOUND');
    expect(await post({ serviceId: 'surgery' })).toBe('400 INVALID_REQUEST');
    expect(await post({ name: 'A real person', phone: '+31 6 0000 0000' })).toBe('400 INVALID_REQUEST');
    expect((await client.raw('POST', '/appointments', base)).status).toBe(201);
  });
});

describe('reschedule and cancel', () => {
  it('moves the booking, frees the old time and replaces the reminder', async () => {
    const client = await visitor();
    const [first, second] = await client.slots();
    const booked = await client.book(first);
    const { appointment } = await client.call<{ appointment: Appointment }>(
      'POST',
      `/appointments/${booked.id}/reschedule`,
      {
        slotId: second!.id,
        version: booked.version,
        key: key(),
      },
    );
    expect(appointment).toMatchObject({ reference: booked.reference, version: 2, status: 'confirmed' });
    expect(new Date(appointment.startAt)).toEqual(new Date(second!.startAt));
    expect((await client.slots()).map((s) => s.id)).toContain(first!.id);

    const { events, notifications } = await client.detail(booked.reference);
    expect(events.map((e) => e.type)).toEqual(['booked', 'rescheduled']);
    const reminders = notifications.filter((n) => n.kind === 'reminder');
    expect(
      reminders.filter((n) => n.state !== 'cancelled' && n.state !== 'previewed').length,
    ).toBeLessThanOrEqual(1);
    expect(notifications.some((n) => n.kind === 'rescheduled')).toBe(true);
  });

  it('keeps the original booking when the new time is taken', async () => {
    const client = await visitor();
    const [first, second] = await client.slots();
    const mine = await client.book(first);
    await client.book(second, 1);
    const body = { slotId: second!.id, version: 1, key: key() };
    expect(await client.refused('POST', `/appointments/${mine.id}/reschedule`, body)).toBe(
      '409 SLOT_UNAVAILABLE',
    );
    const { appointment, events } = await client.detail(mine.reference);
    expect(appointment).toMatchObject({
      version: 1,
      status: 'confirmed',
      startAt: mine.startAt.replace('+00:00', '.000Z'),
    });
    expect(events).toHaveLength(1);
  });

  it('lets two bookings swap towards one slot without losing either', async () => {
    const client = await visitor();
    const [a, b, target] = await client.slots();
    const one = await client.book(a);
    const two = await client.book(b, 1);
    const responses = await Promise.all(
      [one, two].map((x) =>
        client.raw('POST', `/appointments/${x.id}/reschedule`, {
          slotId: target!.id,
          version: 1,
          key: key(),
        }),
      ),
    );
    expect(statuses(responses)).toEqual([200, 409]);
    const [row] =
      await admin`select count(*)::int as n from velora.appointments where id in (${one.id}, ${two.id}) and status = 'confirmed'`;
    expect(row!.n).toBe(2);
  });

  it('cancels once, frees the slot and drops the reminder', async () => {
    const client = await visitor();
    const slot = (await client.slots())[0]!;
    const booked = await client.book(slot);
    const body = { version: 1, key: key() };
    await client.call('POST', `/appointments/${booked.id}/cancel`, body);
    await client.call('POST', `/appointments/${booked.id}/cancel`, body); // same key: replay
    expect(
      await client.refused('POST', `/appointments/${booked.id}/cancel`, { version: 2, key: key() }),
    ).toBe('409 INVALID_TRANSITION');

    const { appointment, notifications, events } = await client.detail(booked.reference);
    expect(appointment.status).toBe('cancelled');
    expect(events).toHaveLength(2);
    expect(notifications.filter((n) => n.kind === 'cancellation')).toHaveLength(1);
    expect(
      notifications.filter((n) => n.kind === 'reminder' && ['queued', 'retry_scheduled'].includes(n.state)),
    ).toHaveLength(0);
    expect((await client.slots()).map((s) => s.id)).toContain(slot.id);
  });

  it('refuses a stale version', async () => {
    const client = await visitor();
    const [first, second, third] = await client.slots();
    const booked = await client.book(first);
    await client.call('POST', `/appointments/${booked.id}/reschedule`, {
      slotId: second!.id,
      version: 1,
      key: key(),
    });
    expect(
      await client.refused('POST', `/appointments/${booked.id}/reschedule`, {
        slotId: third!.id,
        version: 1,
        key: key(),
      }),
    ).toBe('409 STALE_VERSION');
  });
});

describe('waiting list', () => {
  it('offers a freed time to a matching entry, without holding it', async () => {
    const client = await visitor();
    const slot = (await client.slots())[0]!;
    const booked = await client.book(slot);
    const contactId = (await client.contacts())[3]!.id;
    await client.call('POST', '/waitlist', {
      serviceId: 'dental-care',
      locationId: null,
      practitionerId: null,
      contactId,
    });
    await client.call('POST', `/appointments/${booked.id}/cancel`, { version: 1, key: key() });

    const list = () =>
      client.call<{ entries: { id: string; status: string; offeredSlot: { id: string } | null }[] }>(
        'GET',
        '/waitlist',
      );
    expect((await list()).entries).toMatchObject([{ status: 'offered', offeredSlot: { id: slot.id } }]);
    await client.book(slot, 1); // someone else takes it
    expect((await list()).entries).toMatchObject([{ status: 'waiting', offeredSlot: null }]);
    await client.call('DELETE', `/waitlist/${(await list()).entries[0]!.id}`);
    expect((await list()).entries).toEqual([]);
  });
});
