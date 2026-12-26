-- VELORA Health schema. Everything lives in the private "velora" schema, which is
-- not exposed through Supabase's public Data API. The Worker connects as velora_app.

create extension if not exists btree_gist;
create schema if not exists velora;

do $$
begin
  if not exists (select from pg_roles where rolname = 'velora_app') then
    -- The deployer sets LOGIN and a password. See docs/deployment.md.
    create role velora_app nologin nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
end $$;

-- Catalogue -----------------------------------------------------------------

create table velora.locations (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  time_zone text not null
);

create table velora.services (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  title text not null
);

create table velora.practitioners (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null
);

create table velora.assignments (
  practitioner_id text not null references velora.practitioners,
  service_id text not null references velora.services,
  location_id text not null references velora.locations,
  primary key (practitioner_id, service_id, location_id)
);

create table velora.shift_templates (
  practitioner_id text not null references velora.practitioners,
  location_id text not null references velora.locations,
  weekday smallint not null check (weekday between 1 and 7),
  start_local time not null,
  end_local time not null check (end_local > start_local),
  primary key (practitioner_id, weekday, start_local)
);

create table velora.demo_profiles (
  id text primary key,
  alias text not null unique
);

-- Workspaces and access -------------------------------------------------------

create table velora.workspaces (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('demo', 'staff')),
  label text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  check ((kind = 'demo') = (expires_at is not null))
);
create index workspaces_expiry on velora.workspaces (expires_at) where kind = 'demo';

-- Only a SHA-256 hash of each session token is stored.
create table velora.demo_sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  workspace_id uuid not null unique references velora.workspaces on delete cascade,
  created_at timestamptz not null default now()
);

create table velora.staff_memberships (
  auth_user_id uuid not null,
  workspace_id uuid not null references velora.workspaces on delete cascade,
  role text not null check (role in ('admin', 'reception', 'viewer')),
  display_name text not null check (length(display_name) between 1 and 80),
  active boolean not null default true,
  primary key (auth_user_id, workspace_id)
);

create table velora.staff_sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  auth_user_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (auth_user_id, workspace_id) references velora.staff_memberships on delete cascade
);

-- Scheduling ------------------------------------------------------------------

create table velora.demo_contacts (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references velora.workspaces on delete cascade,
  profile_id text not null references velora.demo_profiles,
  alias text not null,
  primary key (workspace_id, id),
  unique (workspace_id, profile_id)
);

create table velora.schedule_shifts (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references velora.workspaces on delete cascade,
  practitioner_id text not null references velora.practitioners,
  location_id text not null references velora.locations,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'withdrawn')),
  primary key (workspace_id, id),
  check (end_at > start_at and end_at - start_at <= interval '12 hours'),
  -- One practitioner cannot be in two places, or on two shifts, at once.
  constraint shifts_no_overlap exclude using gist (
    workspace_id with =, practitioner_id with =, tstzrange(start_at, end_at) with &&
  ) where (status = 'active')
);

create table velora.availability_slots (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null,
  shift_id uuid not null,
  practitioner_id text not null,
  location_id text not null references velora.locations,
  start_at timestamptz not null,
  end_at timestamptz not null,
  state text not null default 'open' check (state in ('open', 'blocked', 'withdrawn')),
  primary key (workspace_id, id),
  foreign key (workspace_id, shift_id) references velora.schedule_shifts on delete cascade,
  -- Slots are exactly 30 minutes and sit on the half hour, so the unique key
  -- below is enough to rule out any overlap for a practitioner.
  check (end_at = start_at + interval '30 minutes'),
  check (extract(epoch from start_at)::bigint % 1800 = 0),
  unique (workspace_id, practitioner_id, start_at)
);
create index slots_by_time on velora.availability_slots (workspace_id, start_at) where state = 'open';

create table velora.appointments (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references velora.workspaces on delete cascade,
  reference text not null check (reference ~ '^VH-[A-Z0-9]{6}$'),
  slot_id uuid not null,
  contact_id uuid not null,
  service_id text not null,
  practitioner_id text not null,
  location_id text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'confirmed'
    check (status in ('confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')),
  source text not null check (source in ('visitor', 'fixture')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, reference),
  -- Composite keys keep every relationship inside one workspace.
  foreign key (workspace_id, slot_id) references velora.availability_slots on delete cascade,
  foreign key (workspace_id, contact_id) references velora.demo_contacts on delete cascade,
  foreign key (practitioner_id, service_id, location_id) references velora.assignments
);
-- The database itself guarantees one live appointment per slot …
create unique index appointments_one_live_per_slot
  on velora.appointments (workspace_id, slot_id) where status <> 'cancelled';
-- … and that one contact is never booked twice at the same time.
create unique index appointments_one_per_contact_time
  on velora.appointments (workspace_id, contact_id, start_at) where status <> 'cancelled';
create index appointments_by_time on velora.appointments (workspace_id, start_at);

create table velora.activity_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references velora.workspaces on delete cascade,
  appointment_id uuid,
  actor text not null check (actor in ('visitor', 'staff_simulation', 'staff', 'system')),
  event_type text not null check (event_type in (
    'booked', 'rescheduled', 'status_changed', 'slot_blocked', 'slot_opened', 'shift_added', 'shift_withdrawn'
  )),
  from_status text,
  to_status text,
  -- Administrative facts only (times and catalogue ids), written by the functions below.
  details jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp(),
  foreign key (workspace_id, appointment_id) references velora.appointments on delete cascade
);
create index activity_by_workspace on velora.activity_events (workspace_id, id desc);
create index activity_by_appointment on velora.activity_events (workspace_id, appointment_id);

create table velora.idempotency_keys (
  workspace_id uuid not null references velora.workspaces on delete cascade,
  action text not null,
  client_key uuid not null,
  request_hash text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (workspace_id, action, client_key)
);

create table velora.waitlist_entries (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references velora.workspaces on delete cascade,
  contact_id uuid not null,
  service_id text not null references velora.services,
  location_id text references velora.locations,
  practitioner_id text references velora.practitioners,
  status text not null default 'waiting' check (status in ('waiting', 'offered', 'booked', 'withdrawn')),
  offered_slot_id uuid,
  created_at timestamptz not null default now(),
  primary key (workspace_id, id),
  foreign key (workspace_id, contact_id) references velora.demo_contacts on delete cascade,
  foreign key (workspace_id, offered_slot_id) references velora.availability_slots on delete cascade,
  check ((status in ('offered', 'booked')) = (offered_slot_id is not null))
);

create table velora.notification_outbox (
  id uuid not null default gen_random_uuid(),
  workspace_id uuid not null references velora.workspaces on delete cascade,
  appointment_id uuid,
  waitlist_id uuid,
  kind text not null check (kind in ('confirmation', 'reminder', 'rescheduled', 'cancellation', 'waitlist_offer')),
  -- "preview" is the only channel. There is no code path that sends a message.
  channel text not null default 'preview' check (channel = 'preview'),
  dedupe_key text not null,
  scheduled_at timestamptz not null default now(),
  state text not null default 'queued'
    check (state in ('queued', 'processing', 'previewed', 'retry_scheduled', 'failed', 'cancelled')),
  attempts smallint not null default 0,
  max_attempts smallint not null default 3,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  -- Demo switch: how many upcoming attempts should fail on purpose.
  simulate_failures smallint not null default 0 check (simulate_failures between 0 and 3),
  subject text,
  body text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, dedupe_key),
  foreign key (workspace_id, appointment_id) references velora.appointments on delete cascade,
  foreign key (workspace_id, waitlist_id) references velora.waitlist_entries on delete cascade,
  check (num_nonnulls(appointment_id, waitlist_id) = 1)
);
create index outbox_due on velora.notification_outbox (next_attempt_at)
  where state in ('queued', 'retry_scheduled', 'processing');

create table velora.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, window_start)
);
