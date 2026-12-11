create table if not exists public.connector_device_push_tokens (
  user_id text not null,
  device_token text not null,
  device_platform text not null default 'web',
  timezone text,
  user_agent text,
  device_label text,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, device_token)
);

create index if not exists idx_connector_device_tokens_user_id
  on public.connector_device_push_tokens (user_id);
