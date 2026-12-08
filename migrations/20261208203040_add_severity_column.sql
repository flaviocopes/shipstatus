-- add severity column to status_updates
alter table public.status_updates
  add column severity text not null default 'normal'
  check (severity in ('low', 'normal', 'critical'));

create index status_updates_severity_idx on public.status_updates (severity);
