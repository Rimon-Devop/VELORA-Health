-- Request context, row-level security and session functions.
--
-- Every request opens a transaction and calls open_demo() or open_staff() with a
-- hashed session token. The workspace, actor and role then come from the database,
-- never from anything the client sent.

create function velora.raise(code text) returns void
language plpgsql immutable as $$
begin
  raise exception using errcode = 'VH001', message = code;
end $$;

create function velora.workspace_id() returns uuid
language sql stable as $$ select nullif(current_setting('velora.workspace_id', true), '')::uuid $$;

create function velora.actor() returns text
language sql stable as $$ select nullif(current_setting('velora.actor', true), '') $$;

create function velora.actor_role() returns text
language sql stable as $$ select coalesce(current_setting('velora.role', true), '') $$;

create function velora.set_context(p_workspace uuid, p_actor text, p_role text) returns void
language sql as $$
  select set_config('velora.workspace_id', p_workspace::text, true),
         set_config('velora.actor', p_actor, true),
         set_config('velora.role', p_role, true);
$$;

-- p_view is 'visitor' or 'staff_simulation': two views of the same isolated workspace.
create function velora.open_demo(p_token_hash bytea, p_view text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare w velora.workspaces;
begin
  if p_view not in ('visitor', 'staff_simulation') then perform velora.raise('INVALID_VIEW'); end if;
  select ws.* into w from velora.demo_sessions s join velora.workspaces ws on ws.id = s.workspace_id
   where s.token_hash = p_token_hash and ws.kind = 'demo' and ws.expires_at > now();
  if not found then perform velora.raise('SESSION_EXPIRED'); end if;
  perform velora.set_context(w.id, p_view, case p_view when 'visitor' then 'visitor' else 'admin' end);
  return jsonb_build_object('mode', 'simulation', 'role', velora.actor_role(), 'name', 'Demo reviewer',
    'workspace', w.label, 'startedAt', w.created_at, 'expiresAt', w.expires_at);
end $$;

create function velora.open_staff(p_token_hash bytea) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select ws.id, ws.label, m.role, m.display_name, s.expires_at into r
    from velora.staff_sessions s
    join velora.staff_memberships m using (auth_user_id, workspace_id)
    join velora.workspaces ws on ws.id = s.workspace_id
   where s.token_hash = p_token_hash and s.expires_at > now() and m.active and ws.kind = 'staff';
  if not found then perform velora.raise('STAFF_SESSION_EXPIRED'); end if;
  perform velora.set_context(r.id, 'staff', r.role);
  return jsonb_build_object('mode', 'authorized', 'role', r.role, 'name', r.display_name,
    'workspace', r.label, 'expiresAt', r.expires_at);
end $$;

-- Called only after the identity provider has verified the password.
create function velora.start_staff_session(p_token_hash bytea, p_auth_user uuid, p_ttl interval) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m velora.staff_memberships;
begin
  select sm.* into m from velora.staff_memberships sm join velora.workspaces w on w.id = sm.workspace_id
   where sm.auth_user_id = p_auth_user and sm.active and w.kind = 'staff'
   order by w.created_at limit 1;
  if not found then perform velora.raise('NOT_A_MEMBER'); end if;
  delete from velora.staff_sessions where expires_at < now();
  insert into velora.staff_sessions (token_hash, auth_user_id, workspace_id, expires_at)
  values (p_token_hash, m.auth_user_id, m.workspace_id, now() + least(p_ttl, interval '12 hours'));
  return jsonb_build_object('role', m.role, 'name', m.display_name);
end $$;

create function velora.end_staff_session(p_token_hash bytea) returns void
language sql security definer set search_path = '' as $$
  delete from velora.staff_sessions where token_hash = p_token_hash;
$$;

-- Role gate used by every staff mutation.
create function velora.require_role(variadic p_roles text[]) returns void
language plpgsql stable set search_path = '' as $$
begin
  if velora.workspace_id() is null then perform velora.raise('SESSION_EXPIRED'); end if;
  if not (velora.actor_role() = any (p_roles)) then perform velora.raise('FORBIDDEN'); end if;
end $$;

-- Fixed-window counter. Buckets are keyed hashes, never raw addresses.
create function velora.hit_rate_limit(p_bucket text, p_limit integer, p_window interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into velora.rate_limits as r (bucket, window_start)
  values (left(p_bucket, 120), date_bin(p_window, now(), timestamptz '2026-01-01'))
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into n;
  return n <= p_limit;
end $$;

-- Row-level security: velora_app can read its catalogue and, once a context is
-- open, rows of that one workspace. It has no direct write access to any table.
do $$
declare t text;
begin
  foreach t in array array['locations', 'services', 'practitioners', 'assignments', 'shift_templates', 'demo_profiles'] loop
    execute format('alter table velora.%I enable row level security', t);
    execute format('create policy catalogue_read on velora.%I for select to velora_app using (true)', t);
    execute format('grant select on velora.%I to velora_app', t);
  end loop;
  foreach t in array array['demo_contacts', 'schedule_shifts', 'availability_slots', 'appointments',
                           'activity_events', 'waitlist_entries', 'notification_outbox'] loop
    execute format('alter table velora.%I enable row level security', t);
    execute format('create policy workspace_read on velora.%I for select to velora_app
                    using (workspace_id = velora.workspace_id())', t);
    execute format('grant select on velora.%I to velora_app', t);
  end loop;
  -- No policy and no grant: reachable only through the functions in this schema.
  foreach t in array array['workspaces', 'demo_sessions', 'staff_memberships', 'staff_sessions',
                           'idempotency_keys', 'rate_limits'] loop
    execute format('alter table velora.%I enable row level security', t);
  end loop;
end $$;
