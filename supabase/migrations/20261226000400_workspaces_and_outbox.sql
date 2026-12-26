-- Synthetic fixtures, workspace lifecycle, the notification preview queue and grants.

-- Publishes template shifts and their slots for a range of clinic-local days.
create function velora.publish_schedule(p_ws uuid, p_from date, p_to date) returns void
language sql set search_path = '' as $$
  with days as (
    select d::date as day from generate_series(p_from, p_to, interval '1 day') d
  ), shifts as (
    insert into velora.schedule_shifts (workspace_id, practitioner_id, location_id, start_at, end_at)
    select p_ws, t.practitioner_id, t.location_id,
           (day + t.start_local) at time zone 'Europe/Amsterdam', (day + t.end_local) at time zone 'Europe/Amsterdam'
      from days join velora.shift_templates t on t.weekday = extract(isodow from day)
    on conflict do nothing
    returning *
  )
  insert into velora.availability_slots (workspace_id, shift_id, practitioner_id, location_id, start_at, end_at)
  select p_ws, s.id, s.practitioner_id, s.location_id, t, t + interval '30 minutes'
    from shifts s, generate_series(s.start_at, s.end_at - interval '30 minutes', interval '30 minutes') t
  on conflict do nothing;
$$;

-- Fills a new workspace: 12 synthetic contacts, a week of history, three weeks of
-- availability and about 30 example appointments with matching events and previews.
create function velora.seed_workspace(p_ws uuid) returns void
language plpgsql set search_path = '' as $$
declare today date := (now() at time zone 'Europe/Amsterdam')::date;
begin
  insert into velora.demo_contacts (workspace_id, profile_id, alias) select p_ws, id, alias from velora.demo_profiles;
  perform velora.publish_schedule(p_ws, today - 7, today + 21);

  with picked as (
    select s.*, s.start_at <= now() as past,
           row_number() over (partition by s.start_at <= now() order by md5(p_ws::text || s.id)) as n
      from velora.availability_slots s
     where s.workspace_id = p_ws and s.start_at < now() + interval '14 days'
  ), rows as (
    select p.*, a.service_id, c.id as contact_id,
           case when past and start_at > now() - interval '30 minutes' then 'checked_in'
                when past then (array['completed', 'completed', 'no_show', 'completed', 'cancelled', 'completed', 'completed', 'completed'])[1 + n % 8]
                when n = 5 then 'cancelled' else 'confirmed' end as status
      from picked p
      join lateral (select service_id from velora.assignments x
                     where x.practitioner_id = p.practitioner_id and x.location_id = p.location_id
                     order by md5(p.id::text || service_id) limit 1) a on true
      -- The first profile is the default choice when booking, so its diary stays free.
      join (select id, row_number() over (order by profile_id) - 2 as i from velora.demo_contacts where workspace_id = p_ws) c on c.i = p.n % 11
     where p.n <= case when past then 12 else 18 end
  )
  insert into velora.appointments (workspace_id, reference, slot_id, contact_id, service_id, practitioner_id, location_id,
                                   start_at, end_at, status, source, version, created_at, updated_at)
  select p_ws, velora.new_reference(), id, contact_id, service_id, practitioner_id, location_id, start_at, end_at, status, 'fixture',
         case status when 'confirmed' then 1 else 2 end,
         least(start_at, now()) - interval '1 day' * (1 + n % 5), least(start_at, now() - interval '10 minutes' * n)
    from rows on conflict do nothing;

  insert into velora.activity_events (workspace_id, appointment_id, actor, event_type, from_status, to_status, details, created_at)
  select * from (
    select workspace_id, id, 'system', 'booked', null, 'confirmed', jsonb_build_object('startAt', start_at), created_at as at
      from velora.appointments where workspace_id = p_ws
    union all
    select workspace_id, id, 'system', 'status_changed', 'confirmed', case status when 'completed' then 'checked_in' else status end, '{}', updated_at
      from velora.appointments where workspace_id = p_ws and status <> 'confirmed'
    union all
    select workspace_id, id, 'system', 'status_changed', 'checked_in', 'completed', '{}', least(updated_at + interval '25 minutes', now())
      from velora.appointments where workspace_id = p_ws and status = 'completed'
  ) e order by at;

  -- Upcoming reminders wait in the queue. One confirmation is set to fail so the
  -- retry path can be seen without waiting for a real fault.
  insert into velora.notification_outbox (workspace_id, appointment_id, kind, dedupe_key, scheduled_at, next_attempt_at, simulate_failures)
  select p_ws, id, 'reminder', 'reminder:fixture:' || id, t, t, 0
    from velora.appointments, lateral (select greatest(start_at - interval '24 hours', now()) as t) r
   where workspace_id = p_ws and status = 'confirmed'
  union all
  (select p_ws, id, 'confirmation', 'confirmation:fixture:' || id, now(), now(), case when row_number() over (order by start_at, id) = 1 then 3 else 0 end
     from velora.appointments where workspace_id = p_ws and status = 'confirmed' order by start_at, id limit 4);
end $$;

-- Workspace lifecycle ------------------------------------------------------------

create function velora.create_demo(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ws velora.workspaces;
begin
  perform velora.clean_up(10);
  if (select count(*) from velora.workspaces where kind = 'demo') >= 300 then perform velora.raise('DEMO_CAPACITY'); end if;
  insert into velora.workspaces (kind, label, expires_at)
  values ('demo', 'Demo ' || substr(velora.new_reference(), 4, 4), now() + interval '24 hours') returning * into ws;
  insert into velora.demo_sessions (token_hash, workspace_id) values (p_token_hash, ws.id);
  perform velora.seed_workspace(ws.id);
  return jsonb_build_object('workspace', ws.label, 'startedAt', ws.created_at, 'expiresAt', ws.expires_at);
end $$;

-- Deletes only the workspace that belongs to this session token.
create function velora.delete_demo(p_token_hash bytea) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from velora.workspaces w using velora.demo_sessions s
   where s.token_hash = p_token_hash and w.id = s.workspace_id and w.kind = 'demo';
  return found;
end $$;

create function velora.clean_up(p_limit integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from velora.workspaces where id in (
    select id from velora.workspaces where kind = 'demo' and expires_at <= now()
     order by expires_at limit least(p_limit, 100) for update skip locked);
  get diagnostics n = row_count;
  delete from velora.rate_limits where window_start < now() - interval '1 day';
  delete from velora.staff_sessions where expires_at < now();
  return n;
end $$;

-- Run by the owner with an administrator connection. Not granted to velora_app.
create function velora.create_staff_workspace(p_label text) returns uuid
language plpgsql set search_path = '' as $$
declare ws uuid;
begin
  insert into velora.workspaces (kind, label) values ('staff', p_label) returning id into ws;
  perform velora.seed_workspace(ws);
  return ws;
end $$;

-- Keeps three weeks of availability published in long-lived staff workspaces.
create function velora.extend_staff_schedules() returns void
language plpgsql security definer set search_path = '' as $$
declare r record; today date := (now() at time zone 'Europe/Amsterdam')::date;
begin
  for r in select w.id, (max(s.start_at) at time zone 'Europe/Amsterdam')::date as last_day
             from velora.workspaces w join velora.schedule_shifts s on s.workspace_id = w.id
            where w.kind = 'staff' group by w.id loop
    if r.last_day < today + 14 then perform velora.publish_schedule(r.id, greatest(r.last_day, today) + 1, today + 21); end if;
  end loop;
end $$;

-- Notification previews ------------------------------------------------------------

-- Claims due items with a two-minute lease. With a request context only that
-- workspace is touched; the scheduled job runs without one and serves all.
create function velora.claim_notifications(p_limit integer, p_early_reminders boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ws uuid := velora.workspace_id(); result jsonb;
begin
  if ws is not null then perform velora.require_role('admin', 'reception', 'visitor'); end if;
  with due as (
    select workspace_id, id from velora.notification_outbox
     where (ws is null or workspace_id = ws)
       and state in ('queued', 'retry_scheduled', 'processing')
       and (next_attempt_at <= now() or (p_early_reminders and ws is not null and kind = 'reminder' and state = 'queued'))
     order by next_attempt_at limit least(p_limit, 50) for update skip locked
  ), claimed as (
    update velora.notification_outbox o
       set state = 'processing', attempts = least(attempts + 1, max_attempts), next_attempt_at = now() + interval '2 minutes', updated_at = now()
      from due where (o.workspace_id, o.id) = (due.workspace_id, due.id)
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'workspaceId', o.workspace_id, 'id', o.id, 'kind', o.kind, 'attempt', o.attempts, 'fail', o.simulate_failures > 0,
      'reference', a.reference, 'when', velora.local_label(coalesce(a.start_at, s.start_at)),
      'service', sv.title, 'practitioner', p.name, 'location', l.name)), '[]') into result
    from claimed o
    left join velora.appointments a on (a.workspace_id, a.id) = (o.workspace_id, o.appointment_id)
    left join velora.waitlist_entries w on (w.workspace_id, w.id) = (o.workspace_id, o.waitlist_id)
    left join velora.availability_slots s on (s.workspace_id, s.id) = (w.workspace_id, w.offered_slot_id)
    left join velora.services sv on sv.id = coalesce(a.service_id, w.service_id)
    left join velora.practitioners p on p.id = coalesce(a.practitioner_id, s.practitioner_id)
    left join velora.locations l on l.id = coalesce(a.location_id, s.location_id);
  return result;
end $$;

-- Records outcomes. An item that was cancelled or re-claimed meanwhile is left alone.
create function velora.finish_notifications(p_results jsonb) returns void
language sql security definer set search_path = '' as $$
  update velora.notification_outbox o set
    state = case when r.ok then 'previewed' when o.attempts >= o.max_attempts then 'failed' else 'retry_scheduled' end,
    subject = r.subject, body = r.body, last_error = r.error,
    simulate_failures = case when r.ok then 0 else greatest(o.simulate_failures - 1, 0) end,
    -- 1 minute, then 4 minutes.
    next_attempt_at = case when r.ok then o.next_attempt_at else now() + interval '1 minute' * power(4, o.attempts - 1) end,
    updated_at = now()
  from jsonb_to_recordset(p_results) as r("workspaceId" uuid, id uuid, attempt int, ok boolean, subject text, body text, error text)
  where o.workspace_id = r."workspaceId" and o.id = r.id and o.state = 'processing' and o.attempts = r.attempt
    and (velora.workspace_id() is null or o.workspace_id = velora.workspace_id());
$$;

create function velora.retry_notification(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform velora.require_role('admin', 'reception');
  update velora.notification_outbox
     set state = 'queued', next_attempt_at = now(), last_error = null, updated_at = now(),
         attempts = case state when 'failed' then 0 else attempts end,
         simulate_failures = case state when 'failed' then 0 else simulate_failures end
   where workspace_id = velora.workspace_id() and id = p_id and state in ('failed', 'retry_scheduled');
  if not found then perform velora.raise('NOTIFICATION_NOT_RETRYABLE'); end if;
  return jsonb_build_object('id', p_id);
end $$;

-- Grants ---------------------------------------------------------------------------

revoke all on all tables in schema velora from public;
revoke all on all functions in schema velora from public;
alter default privileges in schema velora revoke execute on functions from public;
grant usage on schema velora to velora_app;
grant execute on function
  velora.workspace_id(), velora.actor(), velora.actor_role(),
  velora.open_demo(bytea, text), velora.open_staff(bytea),
  velora.start_staff_session(bytea, uuid, interval), velora.end_staff_session(bytea),
  velora.hit_rate_limit(text, integer, interval),
  velora.create_demo(bytea), velora.delete_demo(bytea), velora.clean_up(integer), velora.extend_staff_schedules(),
  velora.book(uuid, text, uuid, uuid, text),
  velora.reschedule(uuid, integer, uuid, uuid, text),
  velora.change_status(uuid, integer, text, uuid, text),
  velora.set_slot_blocked(uuid, boolean),
  velora.add_shift(text, text, date, time, time), velora.withdraw_shift(uuid),
  velora.join_waitlist(text, text, text, uuid), velora.leave_waitlist(uuid),
  velora.claim_notifications(integer, boolean), velora.finish_notifications(jsonb), velora.retry_notification(uuid)
to velora_app;
