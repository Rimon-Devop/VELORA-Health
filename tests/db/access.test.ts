import { beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  app,
  Client,
  env,
  key,
  PASSWORD,
  staffIds,
  staffMember,
  visitor,
  workspaceOf,
} from './helpers';
import type { Appointment, Page } from '@/lib/api-types';

beforeAll(async () => {
  const [ws] = await admin`select velora.create_staff_workspace('Test staff') as id`;
  for (const role of ['admin', 'reception', 'viewer'] as const) {
    await admin`insert into velora.staff_memberships values (${staffIds[role]}, ${ws!.id}, ${role}, ${role}, true)`;
  }
});

describe('workspace isolation', () => {
  it('hides and protects appointments of another workspace', async () => {
    const [alice, bob] = await Promise.all([visitor(), visitor()]);
    const booked = await alice.book();
    const bobSlot = (await bob.slots())[0]!;
    expect(await bob.refused('GET', `/appointments/${booked.reference}`)).toBe('404 APPOINTMENT_NOT_FOUND');
    expect(await bob.refused('POST', `/appointments/${booked.id}/cancel`, { version: 1, key: key() })).toBe(
      '404 APPOINTMENT_NOT_FOUND',
    );
    expect(
      await bob.refused('POST', `/appointments/${booked.id}/reschedule`, {
        version: 1,
        slotId: bobSlot.id,
        key: key(),
      }),
    ).toBe('404 APPOINTMENT_NOT_FOUND');
    expect(await bob.refused('GET', `/staff/appointments/${booked.id}`)).toBe('404 APPOINTMENT_NOT_FOUND');
    expect(
      await bob.refused('POST', `/staff/appointments/${booked.id}/status`, {
        to: 'checked_in',
        version: 1,
        key: key(),
      }),
    ).toBe('404 APPOINTMENT_NOT_FOUND');
    // Mixing ids across workspaces fails in both directions.
    const aliceContact = (await alice.contacts())[0]!.id;
    expect(
      await bob.refused('POST', '/appointments', {
        slotId: bobSlot.id,
        serviceId: 'dental-care',
        contactId: aliceContact,
        key: key(),
      }),
    ).toBe('404 CONTACT_NOT_FOUND');
    const aliceSlot = (await alice.slots())[0]!.id;
    expect(await bob.refused('POST', `/staff/slots/${aliceSlot}`, { blocked: true })).toBe(
      '404 SLOT_NOT_FOUND',
    );
  });

  it('does not let a visitor manage fixture appointments', async () => {
    const client = await visitor();
    const [fixture] = await admin`
      select id, reference from velora.appointments where workspace_id = ${await workspaceOf(client)} and source = 'fixture' and status = 'confirmed' limit 1`;
    expect(await client.refused('GET', `/appointments/${fixture!.reference}`)).toBe(
      '404 APPOINTMENT_NOT_FOUND',
    );
    expect(
      await client.refused('POST', `/appointments/${fixture!.id}/cancel`, { version: 1, key: key() }),
    ).toBe('404 APPOINTMENT_NOT_FOUND');
  });

  it('reset removes only the caller’s workspace', async () => {
    const [alice, bob] = await Promise.all([visitor(), visitor()]);
    const [aliceWs, bobWs] = [await workspaceOf(alice), await workspaceOf(bob)];
    const kept = await bob.book();
    await alice.call('POST', '/demo/session', { reset: true });
    const rows = await admin`select id from velora.workspaces where id in (${aliceWs}, ${bobWs})`;
    expect(rows.map((r) => r.id)).toEqual([bobWs]);
    expect((await bob.detail(kept.reference)).appointment.status).toBe('confirmed');
  });

  it('expires after 24 hours and is cleaned up', async () => {
    const client = await visitor();
    const ws = await workspaceOf(client);
    await admin`update velora.workspaces set expires_at = now() - interval '1 second' where id = ${ws}`;
    expect(await client.refused('GET', '/contacts')).toBe('401 SESSION_EXPIRED');
    expect(await client.call('GET', '/demo/session')).toEqual({ session: null });
    await app`select velora.clean_up(100)`;
    // Another request may already be removing it and hold the lock, so wait for the row to go.
    await expect.poll(() => admin`select 1 from velora.workspaces where id = ${ws}`).toHaveLength(0);
    expect(await admin`select 1 from velora.workspaces where kind = 'staff'`).not.toHaveLength(0);
  });
});

describe('staff authorization', () => {
  it('refuses anonymous visitors, demo sessions and forged tokens', async () => {
    const nobody = new Client();
    nobody.mode = 'authorized';
    expect(await nobody.refused('GET', '/staff/session')).toBe('401 STAFF_SESSION_EXPIRED');
    nobody.cookies.set('velora_staff', 'f'.repeat(64));
    expect(await nobody.refused('GET', '/staff/overview')).toBe('401 STAFF_SESSION_EXPIRED');

    const demo = await visitor();
    demo.mode = 'authorized';
    expect(await demo.refused('GET', '/staff/overview')).toBe('401 STAFF_SESSION_EXPIRED');
    // A demo token presented as a staff token opens nothing.
    demo.cookies.set('velora_staff', demo.cookies.get('velora_demo')!);
    expect(await demo.refused('GET', '/staff/appointments')).toBe('401 STAFF_SESSION_EXPIRED');
  });

  it('checks passwords and membership', async () => {
    const client = new Client();
    const login = (email: string, password: string) =>
      client.refused('POST', '/staff/login', { email, password });
    expect(await login('admin@velora.example', 'wrong')).toBe('401 INVALID_CREDENTIALS');
    expect(await login('outsider@velora.example', PASSWORD)).toBe('403 NOT_A_MEMBER');
    const unconfigured = new Client({ ...env, LOCAL_STAFF_USERS: undefined } as never);
    expect(await unconfigured.refused('POST', '/staff/login', { email: 'a@b.example', password: 'x' })).toBe(
      '503 STAFF_AUTH_UNAVAILABLE',
    );
  });

  it('enforces the three roles on the server', async () => {
    const [boss, desk, reader] = await Promise.all([
      staffMember('admin'),
      staffMember('reception'),
      staffMember('viewer'),
    ]);
    const { items } = await desk.call<Page<Appointment>>(
      'GET',
      '/staff/appointments?status=confirmed&sort=desc',
    );
    const target = items[0]!;
    const cancel = { to: 'cancelled', version: target.version, key: key() };
    expect(await reader.refused('POST', `/staff/appointments/${target.id}/status`, cancel)).toBe(
      '403 FORBIDDEN',
    );
    expect(await reader.refused('POST', '/staff/notifications/process', {})).toBe('403 FORBIDDEN');
    await desk.call('POST', `/staff/appointments/${target.id}/status`, cancel);
    const [slot] = await admin`select slot_id as id from velora.appointments where id = ${target.id}`;
    expect(await desk.refused('POST', `/staff/slots/${slot!.id}`, { blocked: true })).toBe('403 FORBIDDEN');
    await boss.call('POST', `/staff/slots/${slot!.id}`, { blocked: true });
    // Real desks cannot check in a visit planned for another day.
    const later = (
      await desk.call<Page<Appointment>>('GET', '/staff/appointments?status=confirmed&sort=desc')
    ).items[0]!;
    expect(
      await desk.refused('POST', `/staff/appointments/${later.id}/status`, {
        to: 'checked_in',
        version: later.version,
        key: key(),
      }),
    ).toBe('409 TOO_EARLY');
  });

  it('ends access on logout and when a membership is switched off', async () => {
    const client = await staffMember('viewer');
    const token = client.cookies.get('velora_staff')!;
    await client.call('GET', '/staff/session');
    await admin`update velora.staff_memberships set active = false where auth_user_id = ${staffIds.viewer}`;
    expect(await client.refused('GET', '/staff/session')).toBe('401 STAFF_SESSION_EXPIRED');
    await admin`update velora.staff_memberships set active = true where auth_user_id = ${staffIds.viewer}`;
    await client.call('POST', '/staff/logout', {});
    client.cookies.set('velora_staff', token);
    expect(await client.refused('GET', '/staff/session')).toBe('401 STAFF_SESSION_EXPIRED');
  });
});

describe('database privileges', () => {
  it('gives the application role no direct writes and no secrets', async () => {
    await visitor();
    for (const statement of [
      `insert into velora.locations values ('x-x', 'x', 'UTC')`,
      `update velora.appointments set status = 'cancelled'`,
      `delete from velora.activity_events`,
      `select * from velora.demo_sessions`,
      `select * from velora.staff_sessions`,
      `select * from velora.staff_memberships`,
      `select velora.create_staff_workspace('mine')`,
      `select velora.seed_workspace(gen_random_uuid())`,
      `select velora.set_context(gen_random_uuid(), 'staff', 'admin')`,
    ]) {
      await expect(app.unsafe(statement), statement).rejects.toThrow(/permission denied/);
    }
  });
  it('returns no workspace rows without an open context', async () => {
    const client = await visitor();
    await client.book();
    for (const table of [
      'appointments',
      'availability_slots',
      'demo_contacts',
      'activity_events',
      'notification_outbox',
    ]) {
      expect(await app.unsafe(`select * from velora.${table} limit 5`), table).toHaveLength(0);
    }
  });
  it('has row-level security on every table', async () => {
    const rows = await admin`
      select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'velora' and c.relkind = 'r' and not c.relrowsecurity`;
    expect(rows).toHaveLength(0);
  });
  it('pins the search path of every security definer function', async () => {
    const rows = await admin`
      select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'velora' and p.prosecdef and not coalesce(p.proconfig::text, '') like '%search_path=%'`;
    expect(rows).toHaveLength(0);
  });
});

describe('request protection', () => {
  it('refuses foreign origins, wrong types, oversized bodies and unknown routes', async () => {
    const client = await visitor();
    expect(await client.refused('POST', '/demo/session', {}, { origin: 'https://evil.example' })).toBe(
      '403 BAD_ORIGIN',
    );
    expect(await client.refused('POST', '/demo/session', '{}', { 'content-type': 'text/plain' })).toBe(
      '415 UNSUPPORTED_MEDIA_TYPE',
    );
    expect(await client.refused('POST', '/demo/session', '{')).toBe('400 INVALID_REQUEST');
    expect(await client.refused('POST', '/demo/session', JSON.stringify({ x: 'a'.repeat(5000) }))).toBe(
      '413 PAYLOAD_TOO_LARGE',
    );
    expect(await client.refused('GET', '/nope')).toBe('404 NOT_FOUND');
    expect(await client.refused('DELETE', '/contacts')).toBe('405 METHOD_NOT_ALLOWED');
    expect(await client.refused('GET', "/availability?location=x'--")).toBe('400 INVALID_REQUEST');
  });

  it('limits repeated sign-in attempts per address', async () => {
    const client = new Client({ ...env, RATE_LIMIT_SCALE: '1' });
    const attempt = () =>
      client.refused(
        'POST',
        '/staff/login',
        { email: 'a@velora.example', password: 'x' },
        { 'cf-connecting-ip': '203.0.113.9' },
      );
    const results: string[] = [];
    for (let i = 0; i < 9; i++) results.push(await attempt());
    expect(results.slice(0, 8)).toEqual(Array(8).fill('401 INVALID_CREDENTIALS'));
    expect(results[8]).toBe('429 RATE_LIMITED');
    expect(await admin`select 1 from velora.rate_limits where bucket like '%203.0.113%'`).toHaveLength(0);
  });

  it('answers 503 without details when the database is down', async () => {
    const client = new Client({ ...env, DATABASE_URL: 'postgres://velora_app:secret@127.0.0.1:1/none' });
    const response = await client.raw('GET', '/health');
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/secret|127\.0\.0\.1|ECONN/);
  });

  it('sets hardened cookies', async () => {
    const { handleApi } = await import('@/server/api');
    const response = await handleApi(
      new Request('https://velora.example/api/demo/session', {
        method: 'POST',
        headers: { origin: 'https://velora.example', 'content-type': 'application/json' },
        body: '{}',
      }),
      env,
    );
    expect(response.headers.get('set-cookie')).toMatch(
      /^__Host-velora_demo=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=86400; Secure$/,
    );
  });
});
