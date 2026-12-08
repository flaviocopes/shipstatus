-- Idempotent local seed data for demo@shipstatus.dev
insert into public.status_updates (owner_id, kind, version, channel, title, summary, published, resolved, created_at)
select
  u.id,
  v.kind,
  v.version,
  v.channel,
  v.title,
  v.summary,
  v.published,
  v.resolved,
  v.created_at
from auth."user" u
cross join (
  values
    ('release', 'v2.4.0', 'PUBLIC API', 'Streaming webhook retries and faster SSR cold starts', 'Added exponential retry headers and cut average API p95 latency from 210ms to 84ms.', true, true, now() - interval '2 hours'),
    ('incident', '14M', 'DATABASE', 'Elevated read latency on status feed queries', 'Added a composite index on status_updates(published, created_at). Query times returned to normal in 14 minutes.', true, true, now() - interval '2 days'),
    ('maintenance', '0M', 'WEB APP', 'Upgraded Next.js runtime and refreshed CDN cache rules', 'Zero-downtime deployment across preview and production environments.', true, true, now() - interval '5 days'),
    ('release', 'v2.5.0-rc', 'WEB APP', 'Internal draft: dark OLED theme contrast pass', 'Draft row kept private from anonymous visitors by Postgres Row-Level Security.', false, false, now() - interval '30 minutes')
) as v(kind, version, channel, title, summary, published, resolved, created_at)
where u.email = 'demo@shipstatus.dev'
  and not exists (
    select 1 from public.status_updates existing where existing.title = v.title
  );
