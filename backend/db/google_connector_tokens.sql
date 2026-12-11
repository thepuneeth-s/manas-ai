create table if not exists public.connector_google_oauth_tokens (
  user_id text not null,
  provider text not null default 'google',
  account_email text not null,
  scopes text[] not null default '{}',
  refresh_token_encrypted text not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

create index if not exists idx_connector_google_tokens_user_id
  on public.connector_google_oauth_tokens (user_id);
