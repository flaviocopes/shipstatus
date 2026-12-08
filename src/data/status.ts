export type ServiceState = "online" | "degraded" | "outage";

export type ServiceChannel = {
  id: string;
  code: string;
  name: string;
  uptime: string;
  latency: string;
  state: ServiceState;
};

export type UpdateKind = "release" | "incident" | "maintenance";
export type UpdateSeverity = "low" | "normal" | "critical";

export type StatusUpdate = {
  id: number;
  kind: UpdateKind;
  severity?: UpdateSeverity;
  version?: string | null;
  channel: string;
  title: string;
  summary: string;
  createdAt: string;
  resolved?: boolean;
};

export const INITIAL_SERVICES: ServiceChannel[] = [
  {
    id: "web",
    code: "CH 01",
    name: "WEB APP",
    uptime: "100.0%",
    latency: "42MS",
    state: "online",
  },
  {
    id: "api",
    code: "CH 02",
    name: "PUBLIC API",
    uptime: "99.94%",
    latency: "84MS",
    state: "online",
  },
  {
    id: "db",
    code: "CH 03",
    name: "DATABASE",
    uptime: "99.98%",
    latency: "US-E1",
    state: "online",
  },
  {
    id: "webhooks",
    code: "CH 04",
    name: "WEBHOOKS",
    uptime: "100.0%",
    latency: "18MS",
    state: "online",
  },
];

export const INITIAL_UPDATES: StatusUpdate[] = [
  {
    id: 103,
    kind: "release",
    version: "v2.4.0",
    channel: "PUBLIC API",
    title: "Streaming webhook retries and faster SSR cold starts",
    summary:
      "Added exponential retry headers and cut average API p95 latency from 210ms to 84ms.",
    createdAt: "2026-12-08T18:10:00Z",
    resolved: true,
  },
  {
    id: 102,
    kind: "incident",
    version: "14M",
    channel: "DATABASE",
    title: "Elevated read latency on status feed queries",
    summary:
      "Added a composite index on status_updates(published, created_at). Query times returned to normal in 14 minutes.",
    createdAt: "2026-12-06T14:22:00Z",
    resolved: true,
  },
  {
    id: 101,
    kind: "maintenance",
    version: "0M",
    channel: "WEB APP",
    title: "Upgraded Next.js runtime and refreshed CDN cache rules",
    summary:
      "Zero-downtime deployment across preview and production environments.",
    createdAt: "2026-12-03T09:00:00Z",
    resolved: true,
  },
  {
    id: 100,
    kind: "release",
    version: "v2.3.1",
    channel: "WEBHOOKS",
    title: "Signed delivery headers and replay protection",
    summary:
      "All outbound payloads now include HMAC-SHA256 signatures and 5-minute replay windows.",
    createdAt: "2026-11-29T16:40:00Z",
    resolved: true,
  },
];
