-- create services and status updates

create table public.services (
  id text primary key,
  code text not null,
  name text not null,
  uptime text not null,
  latency text not null,
  state text not null default 'online' check (state in ('online', 'degraded', 'outage')),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.services enable row level security;

create policy "services_public_read" on public.services
  for select to anon, authenticated
  using (true);

create policy "services_auth_update" on public.services
  for update to authenticated
  using ((select auth.uid()) is not null)
  with check (state in ('online', 'degraded', 'outage'));

grant select on public.services to anon;
grant select, update (state, updated_at) on public.services to authenticated;

insert into public.services (id, code, name, uptime, latency, state, sort_order) values
  ('web', 'CH 01', 'WEB APP', '100.0%', '42MS', 'online', 1),
  ('api', 'CH 02', 'PUBLIC API', '99.94%', '84MS', 'online', 2),
  ('db', 'CH 03', 'DATABASE', '99.98%', 'US-E1', 'online', 3),
  ('webhooks', 'CH 04', 'WEBHOOKS', '100.0%', '18MS', 'online', 4);

create table public.status_updates (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  kind text not null check (kind in ('release', 'incident', 'maintenance')),
  version text,
  channel text not null,
  title text not null,
  summary text not null,
  published boolean not null default true,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create index status_updates_owner_idx on public.status_updates (owner_id);
create index status_updates_public_feed_idx on public.status_updates (published, created_at desc);

alter table public.status_updates enable row level security;

create policy "updates_anon_read_published" on public.status_updates
  for select to anon
  using (published = true);

create policy "updates_auth_read_published_or_own" on public.status_updates
  for select to authenticated
  using (published = true or (select auth.uid()) = owner_id);

create policy "updates_auth_insert_own" on public.status_updates
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "updates_auth_update_own" on public.status_updates
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "updates_auth_delete_own" on public.status_updates
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

grant select on public.status_updates to anon;
grant select, insert, update, delete on public.status_updates to authenticated;
