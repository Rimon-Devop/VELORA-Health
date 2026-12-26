import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { seedSql } from '../../scripts/generate-seed';
import { locationHours, practitioners } from '@/data/catalog';
import {
  addDays,
  clinicDate,
  dayInstant,
  formatShortDay,
  formatTime,
  minuteOfDay,
  startOfWeek,
  weekday,
} from '@/lib/time';
import { renderPreview } from '@/server/notifications';
import { verifyPassword } from '@/server/staff-auth';

describe('clinic time', () => {
  it('shows UTC instants in Amsterdam time in winter and summer', () => {
    expect(formatTime('2026-12-28T08:00:00Z')).toBe('09:00');
    expect(formatTime('2027-07-05T08:00:00Z')).toBe('10:00');
    expect(minuteOfDay('2026-12-28T08:30:00Z')).toBe(570);
  });
  it('uses the clinic date around midnight', () => {
    expect(clinicDate('2026-12-31T23:30:00Z')).toBe('2027-01-01');
    expect(clinicDate('2027-07-04T22:30:00Z')).toBe('2027-07-05');
  });
  it('does date arithmetic across clock changes and years', () => {
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekday('2027-01-03')).toBe(7);
    expect(startOfWeek('2027-01-03')).toBe('2026-12-28');
    expect(formatShortDay(dayInstant('2027-03-28'))).toMatch(/^Sun,? 28 Mar$/);
  });
});

describe('catalogue', () => {
  it('matches the generated database seed', () => {
    expect(readFileSync('supabase/seed.sql', 'utf8')).toBe(seedSql);
  });
  it('has bookable half-hour shifts and derived opening hours', () => {
    for (const p of practitioners) {
      for (const time of p.schedule.blocks.flat()) expect(time).toMatch(/^\d\d:(00|30)$/);
    }
    expect(locationHours('north-quarter')[5]).toEqual({ day: 'Saturday', hours: null });
  });
});

describe('previews', () => {
  it('always says that nothing was sent', () => {
    for (const kind of [
      'confirmation',
      'reminder',
      'rescheduled',
      'cancellation',
      'waitlist_offer',
    ] as const) {
      const { subject, body } = renderPreview({
        workspaceId: '',
        id: '',
        attempt: 1,
        fail: false,
        kind,
        reference: 'VH-BCDFGH',
        when: 'Monday',
        service: 'Dental Care',
        practitioner: 'Dr. Marcus Reed',
        location: 'Garden Quarter',
      });
      expect(subject.length).toBeGreaterThan(5);
      expect(body).toContain('Preview only. No message was sent.');
    }
  });
});

describe('staff password check', () => {
  const user = {
    id: 'b7c1d8a2-4a3f-4c1e-9f0a-2f4c5d6e7f80',
    email: 'a@velora.example',
    password: 'a-long-test-password',
  };
  const local = { LOCAL_STAFF_USERS: JSON.stringify([user]) };
  const supabase = { SUPABASE_URL: 'https://project.example', SUPABASE_ANON_KEY: 'anon' };

  it('ignores local users outside localhost', async () => {
    await expect(
      verifyPassword(local, 'https://velora.example/api', user.email, user.password),
    ).rejects.toMatchObject({ code: 'STAFF_AUTH_UNAVAILABLE' });
    await expect(verifyPassword(local, 'http://localhost/api', user.email, user.password)).resolves.toBe(
      user.id,
    );
  });
  it('prefers Supabase and maps its answers', async () => {
    const answer = (status: number, body: unknown = {}) =>
      vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
    const check = (f: typeof fetch) =>
      verifyPassword({ ...local, ...supabase }, 'http://localhost/api', user.email, user.password, f);
    await expect(check(answer(200, { access_token: 'x', user: { id: user.id } }))).resolves.toBe(user.id);
    await expect(check(answer(400))).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(check(answer(503))).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    await expect(check(answer(200, { user: {} }))).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});
