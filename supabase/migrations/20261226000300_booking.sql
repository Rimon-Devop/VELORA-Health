-- Booking, rescheduling, cancellation, staff transitions and schedule changes.
-- Each function is one transaction step: appointment, event and outbox rows
-- are written together or not at all.

create function velora.new_reference() returns text
language sql volatile set search_path = '' as $$
  -- No vowels, 0/O or 1/I, so references are easy to read aloud and never spell words.
  select 'VH-' || string_agg(substr('BCDFGHJKLMNPQRSTVWXZ23456789', 1 + get_byte(b, i) % 28, 1), '')
    from (select uuid_send(gen_random_uuid()) as b offset 0) r, unnest(array[0, 1, 2, 3, 4, 5]) i;
$$;

create function velora.local_label(p_at timestamptz) returns text
language sql stable set search_path = '' as $$
  select to_char(p_at at time zone 'Europe/Amsterdam', 'FMDay FMDD FMMonth YYYY "at" HH24:MI');
$$;

create function velora.appointment_json(p_workspace uuid, p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'reference', a.reference, 'status', a.status, 'version', a.version, 'source', a.source,
    'serviceId', a.service_id, 'practitionerId', a.practitioner_id, 'locationId', a.location_id,
    'startAt', a.start_at, 'endAt', a.end_at, 'contact', c.alias, 'createdAt', a.created_at)
  from velora.appointments a join velora.demo_contacts c on (c.workspace_id, c.id) = (a.workspace_id, a.contact_id)
  where a.workspace_id = p_workspace and a.id = p_id;
$$;

-- Returns the stored response for a repeated request, or null for a new one.
-- The insert blocks while another transaction holds the same key.
create function velora.claim_idempotency(p_action text, p_key uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ws uuid := velora.workspace_id(); k velora.idempotency_keys;
begin
  insert into velora.idempotency_keys (workspace_id, action, client_key, request_hash)
  values (ws, p_action, p_key, p_hash) on conflict do nothing;
  if found then return null; end if;
  select * into strict k from velora.idempotency_keys
   where workspace_id = ws and action = p_action and client_key = p_key;
  if k.request_hash <> p_hash then perform velora.raise('IDEMPOTENCY_MISMATCH'); end if;
  return k.response || '{"replayed": true}';
end $$;

create function velora.finish_idempotency(p_action text, p_key uuid, p_response jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  update velora.idempotency_keys set response = p_response
   where workspace_id = velora.workspace_id() and action = p_action and client_key = p_key
  returning response;
$$;

create function velora.log_event(p_appointment uuid, p_type text, p_from text, p_to text, p_details jsonb default '{}')
returns bigint language sql set search_path = '' as $$
  insert into velora.activity_events (workspace_id, appointment_id, actor, event_type, from_status, to_status, details)
  values (velora.workspace_id(), p_appointment, coalesce(velora.actor(), 'system'), p_type, p_from, p_to, p_details)
  returning id;
$$;

-- Queues the message for an event plus, for live future bookings, a fresh reminder
-- 24 hours ahead. Older undelivered reminders for the appointment are cancelled first.
create function velora.queue_notifications(p_appointment uuid, p_kind text, p_event bigint) returns void
language plpgsql set search_path = '' as $$
declare ws uuid := velora.workspace_id(); a velora.appointments;
begin
  select * into strict a from velora.appointments where workspace_id = ws and id = p_appointment;
  update velora.notification_outbox set state = 'cancelled', updated_at = now()
   where workspace_id = ws and appointment_id = a.id and kind = 'reminder'
     and state in ('queued', 'retry_scheduled', 'processing');
  if p_kind is not null then
    insert into velora.notification_outbox (workspace_id, appointment_id, kind, dedupe_key)
    values (ws, a.id, p_kind, p_kind || ':' || p_event) on conflict do nothing;
  end if;
  if a.status = 'confirmed' and a.start_at > now() then
    insert into velora.notification_outbox (workspace_id, appointment_id, kind, dedupe_key, scheduled_at, next_attempt_at)
    select ws, a.id, 'reminder', 'reminder:' || p_event, t, t
      from (select greatest(a.start_at - interval '24 hours', now()) as t) s
    on conflict do nothing;
  end if;
end $$;

-- Offers a freed slot to the oldest matching waiting-list entry in the same workspace.
create function velora.offer_waitlist(p_slot uuid) returns void
language plpgsql set search_path = '' as $$
declare ws uuid := velora.workspace_id(); e uuid;
begin
  select w.id into e
    from velora.waitlist_entries w
    join velora.availability_slots s on s.workspace_id = w.workspace_id and s.id = p_slot
    join velora.assignments x on (x.practitioner_id, x.location_id, x.service_id) = (s.practitioner_id, s.location_id, w.service_id)
   where w.workspace_id = ws and w.status = 'waiting' and s.state = 'open' and s.start_at > now()
     and coalesce(w.location_id, s.location_id) = s.location_id
     and coalesce(w.practitioner_id, s.practitioner_id) = s.practitioner_id
   order by w.created_at limit 1 for update of w skip locked;
  if e is null then return; end if;
  update velora.waitlist_entries set status = 'offered', offered_slot_id = p_slot where workspace_id = ws and id = e;
  insert into velora.notification_outbox (workspace_id, waitlist_id, kind, dedupe_key)
  values (ws, e, 'waitlist_offer', 'waitlist:' || e || ':' || p_slot) on conflict do nothing;
end $$;

-- An offer does not hold the slot. When someone else takes it, the entry waits again.
create function velora.release_offers(p_slots uuid[]) returns void
language sql set search_path = '' as $$
  update velora.waitlist_entries set status = 'waiting', offered_slot_id = null
   where workspace_id = velora.workspace_id() and status = 'offered' and offered_slot_id = any (p_slots);
$$;

-- Locks a slot and proves it can be booked for the service.
create function velora.lock_free_slot(p_slot uuid, p_service text) returns velora.availability_slots
language plpgsql set search_path = '' as $$
declare ws uuid := velora.workspace_id(); s velora.availability_slots;
begin
  select * into s from velora.availability_slots where workspace_id = ws and id = p_slot for update;
  if not found then perform velora.raise('SLOT_NOT_FOUND'); end if;
  if s.state <> 'open' or s.start_at <= now()
     or exists (select from velora.appointments a where a.workspace_id = ws and a.slot_id = s.id and a.status <> 'cancelled') then
    perform velora.raise('SLOT_UNAVAILABLE');
  end if;
  if not exists (select from velora.assignments
                  where (practitioner_id, service_id, location_id) = (s.practitioner_id, p_service, s.location_id)) then
    perform velora.raise('INVALID_ASSIGNMENT');
  end if;
  return s;
end $$;

create function velora.book(p_slot uuid, p_service text, p_contact uuid, p_key uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid := velora.workspace_id();
  replay jsonb; s velora.availability_slots; new_id uuid; ev bigint;
begin
  perform velora.require_role('visitor');
  replay := velora.claim_idempotency('book', p_key, p_hash);
  if replay is not null then return replay; end if;

  if (select count(*) from velora.appointments where workspace_id = ws and source = 'visitor') >= 40 then
    perform velora.raise('WORKSPACE_LIMIT');
  end if;
  if not exists (select from velora.demo_contacts where workspace_id = ws and id = p_contact) then
    perform velora.raise('CONTACT_NOT_FOUND');
  end if;
  s := velora.lock_free_slot(p_slot, p_service);

  begin
    insert into velora.appointments (workspace_id, reference, slot_id, contact_id, service_id, practitioner_id, location_id, start_at, end_at, source)
    values (ws, velora.new_reference(), s.id, p_contact, p_service, s.practitioner_id, s.location_id, s.start_at, s.end_at, 'visitor')
    returning id into new_id;
  exception when unique_violation then
    if exists (select from velora.appointments where workspace_id = ws and contact_id = p_contact and start_at = s.start_at and status <> 'cancelled') then
      perform velora.raise('CONTACT_CONFLICT');
    end if;
    perform velora.raise('SLOT_UNAVAILABLE');
  end;

  update velora.waitlist_entries set status = 'booked'
   where workspace_id = ws and contact_id = p_contact and offered_slot_id = s.id and status = 'offered';
  perform velora.release_offers(array[s.id]);
  ev := velora.log_event(new_id, 'booked', null, 'confirmed', jsonb_build_object('startAt', s.start_at));
  perform velora.queue_notifications(new_id, 'confirmation', ev);
  return velora.finish_idempotency('book', p_key, jsonb_build_object('appointment', velora.appointment_json(ws, new_id)));
end $$;

-- Loads and locks an appointment the current actor may change.
create function velora.lock_appointment(p_id uuid, p_version integer) returns velora.appointments
language plpgsql set search_path = '' as $$
declare a velora.appointments;
begin
  select * into a from velora.appointments
   where workspace_id = velora.workspace_id() and id = p_id
     and (velora.actor() <> 'visitor' or source = 'visitor')
   for update;
  if not found then perform velora.raise('APPOINTMENT_NOT_FOUND'); end if;
  if a.version <> p_version then perform velora.raise('STALE_VERSION'); end if;
  return a;
end $$;

create function velora.reschedule(p_id uuid, p_version integer, p_slot uuid, p_key uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid := velora.workspace_id();
  replay jsonb; a velora.appointments; s velora.availability_slots; ev bigint;
begin
  perform velora.require_role('visitor', 'admin', 'reception');
  replay := velora.claim_idempotency('reschedule', p_key, p_hash);
  if replay is not null then return replay; end if;

  a := velora.lock_appointment(p_id, p_version);
  if a.status <> 'confirmed' or a.start_at <= now() then perform velora.raise('INVALID_TRANSITION'); end if;
  if a.slot_id = p_slot then perform velora.raise('SAME_SLOT'); end if;
  -- Lock both slots in a fixed order so two crossing reschedules cannot deadlock.
  perform 1 from velora.availability_slots where workspace_id = ws and id in (a.slot_id, p_slot) order by id for update;
  s := velora.lock_free_slot(p_slot, a.service_id);

  begin
    update velora.appointments
       set slot_id = s.id, practitioner_id = s.practitioner_id, location_id = s.location_id,
           start_at = s.start_at, end_at = s.end_at, version = version + 1, updated_at = now()
     where workspace_id = ws and id = a.id;
  exception when unique_violation then
    if exists (select from velora.appointments where workspace_id = ws and contact_id = a.contact_id
                  and start_at = s.start_at and status <> 'cancelled' and id <> a.id) then
      perform velora.raise('CONTACT_CONFLICT');
    end if;
    perform velora.raise('SLOT_UNAVAILABLE');
  end;

  ev := velora.log_event(a.id, 'rescheduled', a.status, a.status, jsonb_build_object('fromStartAt', a.start_at, 'startAt', s.start_at));
  perform velora.queue_notifications(a.id, 'rescheduled', ev);
  perform velora.release_offers(array[s.id]);
  perform velora.offer_waitlist(a.slot_id);
  return velora.finish_idempotency('reschedule', p_key, jsonb_build_object('appointment', velora.appointment_json(ws, a.id)));
end $$;

-- Every status change after booking, including cancellation.
create function velora.change_status(p_id uuid, p_version integer, p_to text, p_key uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid := velora.workspace_id();
  is_demo boolean; replay jsonb; a velora.appointments; ev bigint;
begin
  if p_to = 'cancelled' then
    perform velora.require_role('visitor', 'admin', 'reception');
  else
    perform velora.require_role('admin', 'reception');
  end if;
  replay := velora.claim_idempotency('status', p_key, p_hash);
  if replay is not null then return replay; end if;

  a := velora.lock_appointment(p_id, p_version);
  if not ((a.status, p_to) in (('confirmed', 'checked_in'), ('confirmed', 'cancelled'), ('confirmed', 'no_show'), ('checked_in', 'completed'))) then
    perform velora.raise('INVALID_TRANSITION');
  end if;
  if velora.actor() = 'visitor' and a.start_at <= now() then perform velora.raise('INVALID_TRANSITION'); end if;
  if p_to = 'no_show' and a.start_at > now() then perform velora.raise('TOO_EARLY'); end if;
  -- Real reception desks check people in on the day. The public demo allows it
  -- early so a reviewer can follow a booking they made for next week.
  select kind = 'demo' into is_demo from velora.workspaces where id = ws;
  if p_to = 'checked_in' and not is_demo
     and (a.start_at at time zone 'Europe/Amsterdam')::date <> (now() at time zone 'Europe/Amsterdam')::date then
    perform velora.raise('TOO_EARLY');
  end if;

  update velora.appointments set status = p_to, version = version + 1, updated_at = now()
   where workspace_id = ws and id = a.id;
  ev := velora.log_event(a.id, 'status_changed', a.status, p_to);
  perform velora.queue_notifications(a.id, case p_to when 'cancelled' then 'cancellation' end, ev);
  if p_to = 'cancelled' then perform velora.offer_waitlist(a.slot_id); end if;
  return velora.finish_idempotency('status', p_key, jsonb_build_object('appointment', velora.appointment_json(ws, a.id)));
end $$;

-- Schedule management ----------------------------------------------------------

create function velora.set_slot_blocked(p_slot uuid, p_blocked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ws uuid := velora.workspace_id(); s velora.availability_slots; target text := case when p_blocked then 'blocked' else 'open' end;
begin
  perform velora.require_role('admin');
  select * into s from velora.availability_slots where workspace_id = ws and id = p_slot for update;
  if not found or s.state = 'withdrawn' then perform velora.raise('SLOT_NOT_FOUND'); end if;
  if s.start_at <= now() then perform velora.raise('SLOT_IN_PAST'); end if;
  if p_blocked and exists (select from velora.appointments where workspace_id = ws and slot_id = s.id and status <> 'cancelled') then
    perform velora.raise('SLOT_BOOKED');
  end if;
  if s.state <> target then
    update velora.availability_slots set state = target where workspace_id = ws and id = s.id;
    perform velora.log_event(null, case when p_blocked then 'slot_blocked' else 'slot_opened' end, null, null,
      jsonb_build_object('practitionerId', s.practitioner_id, 'locationId', s.location_id, 'startAt', s.start_at));
    if p_blocked then perform velora.release_offers(array[s.id]); else perform velora.offer_waitlist(s.id); end if;
  end if;
  return jsonb_build_object('id', s.id, 'state', target);
end $$;

-- Shared by fixtures and staff. Local times that do not exist on a daylight-saving
-- change day are rejected by comparing the converted value back.
create function velora.create_shift(p_ws uuid, p_practitioner text, p_location text, p_day date, p_start time, p_end time)
returns uuid language plpgsql set search_path = '' as $$
declare a timestamptz := (p_day + p_start) at time zone 'Europe/Amsterdam';
        b timestamptz := (p_day + p_end) at time zone 'Europe/Amsterdam';
        new_id uuid;
begin
  if (a at time zone 'Europe/Amsterdam') <> p_day + p_start or (b at time zone 'Europe/Amsterdam') <> p_day + p_end then
    perform velora.raise('INVALID_LOCAL_TIME');
  end if;
  insert into velora.schedule_shifts (workspace_id, practitioner_id, location_id, start_at, end_at)
  values (p_ws, p_practitioner, p_location, a, b) returning id into new_id;
  insert into velora.availability_slots as s (workspace_id, shift_id, practitioner_id, location_id, start_at, end_at)
  select p_ws, new_id, p_practitioner, p_location, t, t + interval '30 minutes'
    from generate_series(a, b - interval '30 minutes', interval '30 minutes') t
  on conflict (workspace_id, practitioner_id, start_at) do update
     set shift_id = excluded.shift_id, location_id = excluded.location_id, state = 'open';
  return new_id;
end $$;

create function velora.add_shift(p_practitioner text, p_location text, p_day date, p_start time, p_end time) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ws uuid := velora.workspace_id(); new_id uuid; today date := (now() at time zone 'Europe/Amsterdam')::date;
begin
  perform velora.require_role('admin');
  if p_day <= today or p_day > today + 60 then perform velora.raise('SHIFT_DATE_RANGE'); end if;
  if p_start < '07:00' or p_end > '20:00' or p_end - p_start < interval '30 minutes' or p_end - p_start > interval '10 hours'
     or extract(minute from p_start)::int % 30 <> 0 or extract(minute from p_end)::int % 30 <> 0
     or extract(second from p_start) <> 0 or extract(second from p_end) <> 0 then
    perform velora.raise('SHIFT_TIME_RANGE');
  end if;
  if not exists (select from velora.assignments where practitioner_id = p_practitioner and location_id = p_location) then
    perform velora.raise('INVALID_ASSIGNMENT');
  end if;
  if (select count(*) from velora.schedule_shifts where workspace_id = ws) >= 400 then perform velora.raise('WORKSPACE_LIMIT'); end if;
  begin
    new_id := velora.create_shift(ws, p_practitioner, p_location, p_day, p_start, p_end);
  exception when exclusion_violation then
    perform velora.raise('SHIFT_OVERLAP');
  end;
  perform velora.log_event(null, 'shift_added', null, null,
    (select jsonb_build_object('practitionerId', practitioner_id, 'locationId', location_id, 'startAt', start_at, 'endAt', end_at)
       from velora.schedule_shifts where workspace_id = ws and id = new_id));
  return jsonb_build_object('id', new_id);
end $$;

-- A shift with live bookings is never removed; the caller gets the conflicts instead.
create function velora.withdraw_shift(p_shift uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ws uuid := velora.workspace_id(); s velora.schedule_shifts;
begin
  perform velora.require_role('admin');
  select * into s from velora.schedule_shifts where workspace_id = ws and id = p_shift and status = 'active' for update;
  if not found then perform velora.raise('SHIFT_NOT_FOUND'); end if;
  if s.start_at <= now() then perform velora.raise('SLOT_IN_PAST'); end if;
  perform 1 from velora.availability_slots where workspace_id = ws and shift_id = s.id order by id for update;
  if exists (select from velora.appointments a join velora.availability_slots v on (v.workspace_id, v.id) = (a.workspace_id, a.slot_id)
              where a.workspace_id = ws and v.shift_id = s.id and a.status <> 'cancelled') then
    perform velora.raise('SHIFT_HAS_BOOKINGS');
  end if;
  update velora.schedule_shifts set status = 'withdrawn' where workspace_id = ws and id = s.id;
  update velora.availability_slots set state = 'withdrawn' where workspace_id = ws and shift_id = s.id;
  perform velora.release_offers(array(select id from velora.availability_slots where workspace_id = ws and shift_id = s.id));
  perform velora.log_event(null, 'shift_withdrawn', null, null,
    jsonb_build_object('practitionerId', s.practitioner_id, 'locationId', s.location_id, 'startAt', s.start_at, 'endAt', s.end_at));
  return jsonb_build_object('id', s.id);
end $$;

-- Waiting list -------------------------------------------------------------------

create function velora.join_waitlist(p_service text, p_location text, p_practitioner text, p_contact uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ws uuid := velora.workspace_id(); new_id uuid;
begin
  perform velora.require_role('visitor');
  if not exists (select from velora.assignments where service_id = p_service
                  and location_id = coalesce(p_location, location_id) and practitioner_id = coalesce(p_practitioner, practitioner_id)) then
    perform velora.raise('INVALID_ASSIGNMENT');
  end if;
  if not exists (select from velora.demo_contacts where workspace_id = ws and id = p_contact) then perform velora.raise('CONTACT_NOT_FOUND'); end if;
  if (select count(*) from velora.waitlist_entries where workspace_id = ws and status in ('waiting', 'offered')) >= 5 then
    perform velora.raise('WORKSPACE_LIMIT');
  end if;
  insert into velora.waitlist_entries (workspace_id, contact_id, service_id, location_id, practitioner_id)
  values (ws, p_contact, p_service, p_location, p_practitioner) returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

create function velora.leave_waitlist(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform velora.require_role('visitor');
  update velora.waitlist_entries set status = 'withdrawn', offered_slot_id = null
   where workspace_id = velora.workspace_id() and id = p_id and status in ('waiting', 'offered');
  if not found then perform velora.raise('WAITLIST_NOT_FOUND'); end if;
  return jsonb_build_object('id', p_id);
end $$;
