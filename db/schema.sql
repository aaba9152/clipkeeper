create extension if not exists pgcrypto;

create table if not exists platform_capabilities (
  platform text primary key,
  status text not null,
  notes text not null
);

insert into platform_capabilities (platform, status, notes) values
  ('youtube', 'supported_public', 'Public videos supported. Some videos may require cookies or visitor data.'),
  ('x', 'supported_public', 'Public posts supported.'),
  ('douyin', 'supported_public', 'Public video pages supported.'),
  ('kuaishou', 'supported_public', 'Public short-video pages supported.'),
  ('reddit', 'supported_public', 'Public Reddit-hosted videos supported.'),
  ('instagram', 'supported_auth_optional', 'Public reels supported best-effort. Login walls route to needs_auth.'),
  ('xiaohongshu', 'supported_fragile', 'Public notes supported best-effort. CAPTCHA or anti-bot may fail fast.')
on conflict (platform) do nothing;

create table if not exists invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_by_user_id text not null,
  email text,
  max_uses integer not null default 1,
  uses_count integer not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists credential_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  label text not null,
  platform text not null,
  ciphertext text not null,
  iv text not null,
  auth_tag text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists download_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  platform text not null,
  platform_support text not null,
  source_url text not null,
  normalized_url text not null,
  source_fingerprint text not null,
  credential_profile_id uuid references credential_profiles(id) on delete set null,
  status text not null,
  failure_reason_code text,
  failure_message text,
  progress_percent integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists download_jobs_owner_created_idx
  on download_jobs (owner_user_id, created_at desc);

create table if not exists job_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references download_jobs(id) on delete cascade,
  type text not null,
  message text not null,
  created_at timestamptz not null default now()
);

create table if not exists video_assets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  platform text not null,
  source_url text not null,
  normalized_url text not null,
  title text not null,
  object_key text not null,
  content_type text not null,
  file_size_bytes bigint not null,
  source_fingerprint text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists usage_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  kind text not null,
  amount bigint not null,
  created_at timestamptz not null default now()
);
