-- add archived_at column (nullable, backward-compatible with older web deployments)
alter table public.status_updates
  add column archived_at timestamptz;
