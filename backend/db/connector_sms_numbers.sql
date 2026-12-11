create table if not exists public.connector_sms_numbers (
  user_id text primary key,
  phone_number text not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_connector_sms_numbers_updated_at
  on public.connector_sms_numbers (updated_at desc);
