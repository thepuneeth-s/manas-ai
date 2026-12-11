create table if not exists public.connector_runtime_state (
  user_id text primary key,
  messages_enabled boolean not null default false,
  notifications_enabled boolean not null default false,
  gmail_enabled boolean not null default false,
  google_calendar_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_connector_runtime_state_updated_at
  on public.connector_runtime_state (updated_at desc);