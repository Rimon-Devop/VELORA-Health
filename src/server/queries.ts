import type { Tx } from './db';
import { ApiError } from './errors';

/**
 * Read queries. Row-level security limits every one of them to the workspace
 * opened for the transaction, so no query takes a workspace id.
 */
const appointmentColumns = (tx: Tx) => tx`
  a.id, a.reference, a.status, a.version, a.source, a.service_id as "serviceId", a.practitioner_id as "practitionerId",
  a.location_id as "locationId", a.start_at as "startAt", a.end_at as "endAt", c.alias as contact, a.created_at as "createdAt"`;
const fromAppointments = (tx: Tx) => tx`
  from velora.appointments a join velora.demo_contacts c on (c.workspace_id, c.id) = (a.workspace_id, a.contact_id)`;

export interface SlotFilter {
  service?: string | undefined;
  location?: string | undefined;
  practitioner?: string | undefined;
}

const bookable = (tx: Tx, f: SlotFilter) => tx`
  s.state = 'open' and s.start_at > now()
  and not exists (select from velora.appointments a
                   where (a.workspace_id, a.slot_id) = (s.workspace_id, s.id) and a.status <> 'cancelled')
  ${f.location ? tx`and s.location_id = ${f.location}` : tx``}
  ${f.practitioner ? tx`and s.practitioner_id = ${f.practitioner}` : tx``}
  ${
    f.service
      ? tx`and exists (select from velora.assignments x
                        where (x.practitioner_id, x.location_id, x.service_id) = (s.practitioner_id, s.location_id, ${f.service}))`
      : tx``
  }`;

const localDate = (tx: Tx, column: string) =>
  tx`to_char(${tx(column)} at time zone 'Europe/Amsterdam', 'YYYY-MM-DD')`;
/** Clinic-local midnight at the start of a date. */
const midnight = (tx: Tx, date: string) => tx`(${date}::date)::timestamp at time zone 'Europe/Amsterdam'`;
const dayAfter = (tx: Tx, date: string) => tx`(${date}::date + 1)::timestamp at time zone 'Europe/Amsterdam'`;

export async function availability(tx: Tx, filter: SlotFilter & { date?: string | undefined }) {
  const days = await tx`
    select ${localDate(tx, 's.start_at')} as date, count(*)::int as count
      from velora.availability_slots s where ${bookable(tx, filter)} group by 1 order by 1`;
  const date = filter.date ?? (days[0]?.date as string | undefined) ?? null;
  const slots = date
    ? await tx`
        select s.id, s.practitioner_id as "practitionerId", s.location_id as "locationId", s.start_at as "startAt"
          from velora.availability_slots s
         where ${bookable(tx, filter)} and s.start_at >= ${midnight(tx, date)} and s.start_at < ${dayAfter(tx, date)}
         order by s.start_at, s.practitioner_id`
    : [];
  return { days, date, slots };
}

/** The next free times of each practitioner, for the directory and profile pages. */
export async function nextAvailable(tx: Tx, practitioner?: string) {
  return tx`
    select id, "practitionerId", "locationId", "startAt" from (
      select s.id, s.practitioner_id as "practitionerId", s.location_id as "locationId", s.start_at as "startAt",
             row_number() over (partition by s.practitioner_id order by s.start_at) as n
        from velora.availability_slots s where ${bookable(tx, { practitioner })}) t
     where n <= ${practitioner ? 6 : 1} order by "startAt"`;
}

export const contacts = (tx: Tx) => tx`select id, alias from velora.demo_contacts order by alias`;

export const visitorAppointments = (tx: Tx) => tx`
  select ${appointmentColumns(tx)} ${fromAppointments(tx)}
   where a.source = 'visitor' order by a.created_at desc, a.id`;

const eventColumns = (tx: Tx) => tx`
  e.id::int as id, e.event_type as type, e.actor, e.from_status as "fromStatus", e.to_status as "toStatus",
  e.details, e.created_at as "createdAt"`;
const notificationColumns = (tx: Tx) => tx`
  n.id, n.kind, n.state, n.attempts, n.max_attempts as "maxAttempts", n.scheduled_at as "scheduledAt",
  n.next_attempt_at as "nextAttemptAt", n.updated_at as "updatedAt", n.last_error as "lastError", n.subject, n.body`;

/** `reference` for visitors, who only ever see bookings they made; `id` for staff. */
export async function appointmentDetail(tx: Tx, key: { reference: string } | { id: string }) {
  const [appointment] = await tx`
    select ${appointmentColumns(tx)} ${fromAppointments(tx)}
     where ${'reference' in key ? tx`a.reference = ${key.reference} and a.source = 'visitor'` : tx`a.id = ${key.id}`}`;
  if (!appointment) throw new ApiError('APPOINTMENT_NOT_FOUND');
  const events = await tx`
    select ${eventColumns(tx)}, null as reference from velora.activity_events e
     where e.appointment_id = ${appointment.id} order by e.id`;
  const notifications = await tx`
    select ${notificationColumns(tx)}, null as reference from velora.notification_outbox n
     where n.appointment_id = ${appointment.id} order by n.created_at, n.id`;
  return { appointment, events, notifications };
}

export const waitlist = (tx: Tx) => tx`
  select w.id, c.alias as contact, w.service_id as "serviceId", w.location_id as "locationId",
         w.practitioner_id as "practitionerId", w.status, w.created_at as "createdAt",
         case when s.id is not null then jsonb_build_object('id', s.id, 'practitionerId', s.practitioner_id,
           'locationId', s.location_id, 'startAt', s.start_at) end as "offeredSlot"
    from velora.waitlist_entries w
    join velora.demo_contacts c on (c.workspace_id, c.id) = (w.workspace_id, w.contact_id)
    left join velora.availability_slots s on (s.workspace_id, s.id) = (w.workspace_id, w.offered_slot_id)
   where w.status in ('waiting', 'offered') order by w.created_at`;

// Staff -------------------------------------------------------------------------

export async function overview(tx: Tx) {
  const [counts] = await tx`
    select (select count(*)::int from velora.appointments a
             where a.status <> 'cancelled' and ${localDate(tx, 'a.start_at')} = to_char(now() at time zone 'Europe/Amsterdam', 'YYYY-MM-DD')) as today,
           (select count(*)::int from velora.appointments where status = 'confirmed' and start_at > now()) as upcoming,
           (select count(*)::int from velora.notification_outbox where state in ('queued', 'processing', 'retry_scheduled')) as "previewsPending",
           (select count(*)::int from velora.notification_outbox where state = 'failed') as "previewsFailed"`;
  const queue = await tx`
    select ${appointmentColumns(tx)} ${fromAppointments(tx)}
     where a.status = 'checked_in' or (a.status = 'confirmed' and a.start_at > now()) order by a.start_at, a.id limit 8`;
  const [latest] = await tx`
    select ${appointmentColumns(tx)} ${fromAppointments(tx)}
     where a.source = 'visitor' order by a.created_at desc, a.id limit 1`;
  return { ...counts, queue, latest: latest ?? null };
}

export interface RangeFilter {
  from: string;
  to: string;
  location?: string | undefined;
  practitioner?: string | undefined;
}
const inRange = (tx: Tx, alias: string, f: RangeFilter) => tx`
  ${tx(`${alias}.start_at`)} >= ${midnight(tx, f.from)} and ${tx(`${alias}.start_at`)} < ${dayAfter(tx, f.to)}
  ${f.location ? tx`and ${tx(`${alias}.location_id`)} = ${f.location}` : tx``}
  ${f.practitioner ? tx`and ${tx(`${alias}.practitioner_id`)} = ${f.practitioner}` : tx``}`;

const shifts = (tx: Tx, f: RangeFilter) => tx`
  select h.id, h.practitioner_id as "practitionerId", h.location_id as "locationId", h.start_at as "startAt", h.end_at as "endAt"
    from velora.schedule_shifts h where h.status = 'active' and ${inRange(tx, 'h', f)} order by h.start_at, h.practitioner_id`;

export async function calendar(tx: Tx, f: RangeFilter) {
  const appointments = await tx`
    select ${appointmentColumns(tx)} ${fromAppointments(tx)}
     where a.status <> 'cancelled' and ${inRange(tx, 'a', f)} order by a.start_at, a.practitioner_id`;
  return { appointments, shifts: await shifts(tx, f) };
}

export async function schedule(tx: Tx, f: RangeFilter) {
  const slots = await tx`
    select s.id, s.shift_id as "shiftId", s.start_at as "startAt", s.state, a.reference
      from velora.availability_slots s
      left join velora.appointments a on (a.workspace_id, a.slot_id) = (s.workspace_id, s.id) and a.status <> 'cancelled'
     where s.state <> 'withdrawn' and ${inRange(tx, 's', f)} order by s.start_at`;
  return { shifts: await shifts(tx, f), slots };
}

export interface AppointmentFilter {
  q?: string | undefined;
  status?: string | undefined;
  service?: string | undefined;
  location?: string | undefined;
  practitioner?: string | undefined;
  contact?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  sort: 'asc' | 'desc';
  page: number;
}

export async function appointments(tx: Tx, f: AppointmentFilter) {
  const pageSize = 20;
  const like = f.q && `%${f.q.replace(/[\\%_]/g, '\\$&')}%`;
  const where = tx`true
    ${like ? tx`and (a.reference ilike ${like} or c.alias ilike ${like})` : tx``}
    ${f.status ? tx`and a.status = ${f.status}` : tx``}
    ${f.service ? tx`and a.service_id = ${f.service}` : tx``}
    ${f.location ? tx`and a.location_id = ${f.location}` : tx``}
    ${f.practitioner ? tx`and a.practitioner_id = ${f.practitioner}` : tx``}
    ${f.contact ? tx`and a.contact_id = ${f.contact}` : tx``}
    ${f.from ? tx`and a.start_at >= ${midnight(tx, f.from)}` : tx``}
    ${f.to ? tx`and a.start_at < ${dayAfter(tx, f.to)}` : tx``}`;
  const [count] = await tx`select count(*)::int as total ${fromAppointments(tx)} where ${where}`;
  const items = await tx`
    select ${appointmentColumns(tx)} ${fromAppointments(tx)} where ${where}
     order by a.start_at ${f.sort === 'desc' ? tx`desc` : tx`asc`}, a.id limit ${pageSize} offset ${(f.page - 1) * pageSize}`;
  return { items, total: Number(count?.total), page: f.page, pageSize };
}

export const contactSummaries = (tx: Tx) => tx`
  select c.id, c.alias, count(a.id)::int as total,
         count(a.id) filter (where a.status = 'confirmed' and a.start_at > now())::int as upcoming
    from velora.demo_contacts c left join velora.appointments a on (a.workspace_id, a.contact_id) = (c.workspace_id, c.id)
   group by c.id, c.alias order by c.alias`;

export async function activity(tx: Tx, page: number) {
  const pageSize = 25;
  const [count] = await tx`select count(*)::int as total from velora.activity_events`;
  const items = await tx`
    select ${eventColumns(tx)}, a.reference from velora.activity_events e
      left join velora.appointments a on (a.workspace_id, a.id) = (e.workspace_id, e.appointment_id)
     order by e.id desc limit ${pageSize} offset ${(page - 1) * pageSize}`;
  return { items, total: Number(count?.total), page, pageSize };
}

export async function notifications(tx: Tx, state: string | undefined, page: number) {
  const pageSize = 20;
  const where = state ? tx`n.state = ${state}` : tx`true`;
  const [count] = await tx`select count(*)::int as total from velora.notification_outbox n where ${where}`;
  const items = await tx`
    select ${notificationColumns(tx)}, a.reference from velora.notification_outbox n
      left join velora.appointments a on (a.workspace_id, a.id) = (n.workspace_id, n.appointment_id)
     where ${where}
     order by case n.state when 'failed' then 0 when 'retry_scheduled' then 1 else 2 end, n.updated_at desc, n.next_attempt_at, n.id
     limit ${pageSize} offset ${(page - 1) * pageSize}`;
  return { items, total: Number(count?.total), page, pageSize };
}

/** Counts for a date range. Blocked and withdrawn times are not counted as offered. */
export async function report(tx: Tx, f: RangeFilter) {
  const practitioners = await tx`
    select s.practitioner_id as "practitionerId", count(*)::int as offered, count(a.id)::int as booked
      from velora.availability_slots s
      left join velora.appointments a on (a.workspace_id, a.slot_id) = (s.workspace_id, s.id) and a.status <> 'cancelled'
     where s.state = 'open' and ${inRange(tx, 's', f)} group by 1 order by 1`;
  const rows = await tx`
    select a.status, count(*)::int as n from velora.appointments a where ${inRange(tx, 'a', f)} group by 1`;
  const outcomes = { confirmed: 0, checked_in: 0, completed: 0, cancelled: 0, no_show: 0 };
  for (const row of rows) outcomes[row.status as keyof typeof outcomes] = row.n;
  return { from: f.from, to: f.to, practitioners, outcomes };
}
