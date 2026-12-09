#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
const VERSION = pkg.version;

const CONFIG_DIR = join(homedir(), ".config", "shipstatus");
const CONFIG_PATH = join(CONFIG_DIR, "config.json");
const PROBES_PATH = join(CONFIG_DIR, "probes.json");
const HISTORY_PATH = join(CONFIG_DIR, "history.json");
const MAX_HISTORY_SAMPLES = 200;

const DEFAULT_PROD_URL = "https://shipstatus.backend.amplify.app";
const DEFAULT_LOCAL_URL = "http://localhost:3001";
const DEFAULT_PROFILE = "amplify-tutorial";
const DEFAULT_REGION = "us-east-1";

// Each channel checks the part of the stack it is named after:
// - WEB APP: the Next.js frontend on Amplify Hosting
// - PUBLIC API: a real anonymous Data API read (sends the publishable key, safe in browser code)
// - DATABASE: the backend health endpoint
// - WEBHOOKS: GitHub's status API, since GitHub webhooks are what trigger Amplify deploys
const DEFAULT_PROBES = [
  { id: "web", code: "CH 01", name: "WEB APP", url: "https://shipstatus.amplify.app/", expectStatus: [200], degradedMs: 1800 },
  { id: "api", code: "CH 02", name: "PUBLIC API", url: "https://shipstatus.backend.amplify.app/rest/services?select=id&limit=1", auth: "publishable-key", expectStatus: [200], degradedMs: 1800 },
  { id: "db", code: "CH 03", name: "DATABASE", url: "https://shipstatus.backend.amplify.app/health", expectStatus: [200], degradedMs: 5000 },
  { id: "webhooks", code: "CH 04", name: "WEBHOOKS", url: "https://www.githubstatus.com/api/v2/status.json", expectStatus: [200], degradedMs: 1800 },
];

const MANIFEST = {
  name: "shipstatus",
  version: VERSION,
  summary: "Read and push service health, fake demo scenarios, live HTTP probes, and status updates to ShipStatus on AWS Amplify.",
  capabilities: [
    {
      description: "Read current service channel states and recent status updates",
      command: "shipstatus status --json",
    },
    {
      description: "Update a service channel state, latency, or uptime metric",
      command: "shipstatus service set api --state degraded --latency 240MS --uptime 99.82%",
    },
    {
      description: "Publish a release, incident, or maintenance update to the status feed",
      command: 'shipstatus post --kind release --channel "WEB APP" --version v2.6.0 --title "Faster builds" --summary "Cut cold starts in half."',
    },
    {
      description: "Edit, publish, resolve, or delete an existing status update by ID",
      command: "shipstatus update 4 --resolve --publish",
    },
    {
      description: "Batch-push service metrics and status updates from JSON file or stdin",
      command: "shipstatus push --file metrics.json",
    },
    {
      description: "Push realistic simulated demo scenarios (normal, degraded, outage, release, or reset)",
      command: "shipstatus demo degraded",
    },
    {
      description: "Run live HTTP health checks against real app URLs with rolling uptime and optional watch loop",
      command: "shipstatus probe --post-on-change --watch 60",
    },
    {
      description: "Target the local Docker Amplify stack instead of production",
      command: "shipstatus status --target local --json",
    },
  ],
  changelog: [
    {
      version: "1.2.0",
      date: "2026-12-09",
      changes: [
        "Default probes now check ShipStatus itself: the frontend, a real Data API read with the publishable key, the backend health endpoint, and GitHub's status API for webhooks",
        "Probe specs accept auth: publishable-key and custom headers; a probe passes only on its expectStatus codes",
      ],
    },
    {
      version: "1.1.0",
      date: "2026-12-09",
      changes: [
        "Added rolling uptime calculation persisted in ~/.config/shipstatus/history.json during probe runs (--keep-uptime to skip)",
        "Added --watch [seconds] continuous probing mode to shipstatus probe",
      ],
    },
    {
      version: "1.0.1",
      date: "2026-12-09",
      changes: [
        "Added --created-at support to post and created_at support to push for backfilling historical status entries",
        "Added service delete <id> and --upsert support on probe for custom service channels",
      ],
    },
    {
      version: "1.0.0",
      date: "2026-12-09",
      changes: [
        "Initial agent-ready CLI with AWS SigV4 service_role auth (no passwords stored)",
        "Added status, service set/list, post, update, delete, push, demo, probe, config, and capabilities commands",
      ],
    },
  ],
};

function printManifest(m) {
  console.log(`${m.name} ${m.version}`);
  console.log(m.summary);
  console.log("\nWhat it can do:");
  for (const cap of m.capabilities) {
    console.log(`  ${cap.description}`);
    if (cap.command) console.log(`    $ ${cap.command}`);
  }
  console.log("\nChanges:");
  for (const rel of m.changelog) {
    console.log(`  ${rel.version} (${rel.date})`);
    for (const ch of rel.changes) console.log(`    - ${ch}`);
  }
}

function printHelp() {
  console.log(`shipstatus ${VERSION} — Agent-ready CLI for ShipStatus // MK-1 (AWS Amplify Postgres 17 backend)

Usage:
  shipstatus <command> [options]

Commands:
  capabilities [--json]          Print static agent-ready capability manifest and changelog
  status                         Show all service channels and recent status updates
  service list                   List all service channels
  service set <id>               Update a service channel (--state, --latency, --uptime, --name, --code, --order, --upsert)
  service delete <id>            Remove a service channel by ID
  post                           Publish a status update (--title, --summary, --kind, --severity, --channel, --version, --created-at, --draft, --open)
  update <id>                    Edit a status update (--publish|--draft, --resolve|--reopen, --severity, --title, --summary)
  delete <id>                    Delete a status update by ID
  push                           Batch-push JSON { services, updates } via --file <path> or stdin
  demo <scenario>                Push simulated data: normal | degraded | outage | release | reset
  probe                          Probe live HTTP endpoints and push measured latency/uptime/state (--config, --map id=url, --post-on-change, --keep-uptime, --watch [sec], --upsert, --dry-run)
  config show|init               Show or initialize ~/.config/shipstatus/config.json and probes.json
  help                           Show this help text

Global options:
  --target <production|local|url>   Backend target (default: production or config.json)
  --profile <name>                  AWS CLI profile for SigV4 signing (default: amplify-tutorial)
  --region <region>                 AWS region for SigV4 signing (default: us-east-1)
  --json                            Output machine-readable JSON
  --version                         Print version and exit
  --help                            Show help and exit

Auth:
  Uses AWS SigV4 (service_role) via \`aws configure export-credentials --profile <name>\` for cloud targets,
  and placeholder SigV4 (no AWS login needed) for \`--target local\`.`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  const multi = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        const k = arg.slice(2, eq);
        const v = arg.slice(eq + 1);
        flags[k] = v;
        (multi[k] ||= []).push(v);
      } else {
        const k = arg.slice(2);
        const next = argv[i + 1];
        const booleanFlags = new Set([
          "json",
          "help",
          "all",
          "draft",
          "publish",
          "open",
          "resolve",
          "reopen",
          "dry-run",
          "post-on-change",
          "keep-uptime",
          "upsert",
          "force",
        ]);
        if (booleanFlags.has(k) || next === undefined || next.startsWith("--")) {
          flags[k] = true;
        } else {
          flags[k] = next;
          (multi[k] ||= []).push(next);
          i++;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-v" || arg === "-V") {
      flags.version = true;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags, multi };
}

function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf8"));
}

function resolveTarget(flags) {
  const cfg = readJsonIfExists(CONFIG_PATH) || {};
  const target = flags.target || process.env.SHIPSTATUS_TARGET || cfg.target || "production";
  const profile = flags.profile || process.env.SHIPSTATUS_AWS_PROFILE || process.env.AWS_PROFILE || cfg.profile || DEFAULT_PROFILE;
  const region = flags.region || process.env.SHIPSTATUS_AWS_REGION || process.env.AWS_REGION || cfg.region || DEFAULT_REGION;

  let backendUrl;
  if (target === "local") {
    const localState =
      readJsonIfExists(join(process.cwd(), "amplify.local.json")) ||
      readJsonIfExists(join(REPO_ROOT, "amplify.local.json"));
    backendUrl = localState?.local?.endpoint || DEFAULT_LOCAL_URL;
  } else if (target === "production" || target === "prod") {
    backendUrl = process.env.SHIPSTATUS_URL || cfg.productionUrl || DEFAULT_PROD_URL;
  } else if (target.startsWith("http://") || target.startsWith("https://")) {
    backendUrl = target.replace(/\/+$/, "");
  } else {
    throw new Error(`Unknown --target "${target}". Use "production", "local", or a full https:// backend URL.`);
  }

  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(backendUrl);
  return { target, backendUrl, profile, region, isLocal };
}

function makeCredentialsProvider({ profile, isLocal }) {
  let cached = null;
  return async () => {
    if (isLocal) {
      return { accessKeyId: "local", secretAccessKey: "local" };
    }
    if (cached && (!cached.expiration || cached.expiration.getTime() - Date.now() > 60_000)) {
      return cached;
    }
    try {
      const out = execFileSync(
        "aws",
        ["configure", "export-credentials", "--profile", profile, "--format", "process"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
      );
      const parsed = JSON.parse(out);
      cached = {
        accessKeyId: parsed.AccessKeyId,
        secretAccessKey: parsed.SecretAccessKey,
        sessionToken: parsed.SessionToken,
        expiration: parsed.Expiration ? new Date(parsed.Expiration) : undefined,
      };
      return cached;
    } catch (err) {
      const stderr = err?.stderr ? String(err.stderr).trim() : err.message;
      throw new Error(
        `Could not load AWS credentials for profile "${profile}". Run \`aws login --profile ${profile}\` first.\nDetails: ${stderr}`
      );
    }
  };
}

function createBackendClients(conn) {
  process.env.AWS_REGION = conn.region;
  const awsCredentialsProvider = makeCredentialsProvider(conn);
  const db = createClient(conn.backendUrl, { awsCredentialsProvider });
  const admin = createServerAdmin({
    baseUrl: `${conn.backendUrl}/auth`,
    awsCredentialsProvider,
  });
  return { db, admin };
}

async function resolveOwnerId(admin, ownerEmail) {
  if (ownerEmail) {
    const { data, error } = await admin.listUsers({
      search: { field: "email", value: ownerEmail },
      limit: 20,
    });
    if (error) throw new Error(`Failed looking up owner "${ownerEmail}": ${error.message || JSON.stringify(error)}`);
    const exact = (data?.users || []).find((u) => u.email?.toLowerCase() === ownerEmail.toLowerCase());
    if (!exact) throw new Error(`No Better Auth user found with email "${ownerEmail}".`);
    return exact.id;
  }

  const { data, error } = await admin.listUsers({ limit: 10 });
  if (error) throw new Error(`Failed listing Better Auth users: ${error.message || JSON.stringify(error)}`);
  const users = data?.users || [];
  const preferred = users.find((u) => u.email === "demo@shipstatus.dev") || users[0];
  if (!preferred) {
    throw new Error("No user exists in auth.\"user\" yet. Create one first (e.g. `aws amplifygen3 local backend user create`).");
  }
  return preferred.id;
}

function output(data, asJson, humanFn) {
  if (asJson) {
    console.log(JSON.stringify(data, null, 2));
  } else {
    humanFn(data);
  }
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function pad(str, len) {
  const s = String(str ?? "");
  return s.length >= len ? s : s + " ".repeat(len - s.length);
}

async function cmdStatus(flags) {
  const conn = resolveTarget(flags);
  const { db } = createBackendClients(conn);
  const limit = Number(flags.limit || 10);

  const [svcRes, updRes] = await Promise.all([
    db.from("services").select("id,code,name,state,uptime,latency,sort_order,updated_at").order("sort_order", { ascending: true }),
    (() => {
      let q = db
        .from("status_updates")
        .select("id,kind,severity,version,channel,title,summary,published,resolved,created_at")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (!flags.all) q = q.eq("published", true);
      return q;
    })(),
  ]);

  if (svcRes.error) throw new Error(svcRes.error.message);
  if (updRes.error) throw new Error(updRes.error.message);

  const payload = {
    target: conn.target,
    backendUrl: conn.backendUrl,
    services: svcRes.data || [],
    updates: updRes.data || [],
  };

  output(payload, Boolean(flags.json), (p) => {
    console.log(`SHIPSTATUS (${p.target} · ${p.backendUrl})\n`);
    console.log("SERVICES");
    for (const s of p.services) {
      console.log(
        `  ${pad(s.code, 6)} ${pad(s.id, 10)} ${pad(s.name, 13)} ${pad(s.state.toUpperCase(), 9)} ${pad(s.uptime, 8)} ${s.latency}`
      );
    }
    console.log(`\nUPDATES (${p.updates.length})`);
    for (const u of p.updates) {
      const vis = u.published ? "LIVE" : "DRAFT";
      const sev = u.severity === "critical" ? " [CRITICAL]" : "";
      const ver = u.version ? ` ${u.version}` : "";
      console.log(`  #${u.id} [${vis}] [${u.kind.toUpperCase()}${sev}] ${u.channel}${ver} — ${u.title}`);
    }
  });
}

async function cmdService(rest, flags) {
  const sub = rest[0] || "list";
  const conn = resolveTarget(flags);
  const { db } = createBackendClients(conn);

  if (sub === "list") {
    const { data, error } = await db
      .from("services")
      .select("id,code,name,state,uptime,latency,sort_order,updated_at")
      .order("sort_order", { ascending: true });
    if (error) throw new Error(error.message);
    output({ target: conn.target, services: data || [] }, Boolean(flags.json), ({ services }) => {
      for (const s of services) {
        console.log(
          `${pad(s.code, 6)} ${pad(s.id, 10)} ${pad(s.name, 13)} ${pad(s.state.toUpperCase(), 9)} ${pad(s.uptime, 8)} ${s.latency}`
        );
      }
    });
    return;
  }

  if (sub === "set") {
    const id = rest[1];
    if (!id) throw new Error("Usage: shipstatus service set <id> [--state online|degraded|outage] [--latency 42MS] [--uptime 100.0%]");
    if (flags.state && !["online", "degraded", "outage"].includes(flags.state)) {
      throw new Error(`Invalid --state "${flags.state}". Expected online, degraded, or outage.`);
    }

    const patch = { updated_at: new Date().toISOString() };
    if (flags.state) patch.state = flags.state;
    if (flags.latency) patch.latency = String(flags.latency);
    if (flags.uptime) patch.uptime = String(flags.uptime);
    if (flags.name) patch.name = String(flags.name);
    if (flags.code) patch.code = String(flags.code);
    if (flags.order !== undefined) patch.sort_order = Number(flags.order);

    let res;
    if (flags.upsert) {
      res = await db
        .from("services")
        .upsert(
          {
            id,
            code: patch.code || "CH 05",
            name: patch.name || id.toUpperCase(),
            uptime: patch.uptime || "100.0%",
            latency: patch.latency || "25MS",
            state: patch.state || "online",
            sort_order: patch.sort_order ?? 10,
            updated_at: patch.updated_at,
          },
          { onConflict: "id" }
        )
        .select();
    } else {
      res = await db.from("services").update(patch).eq("id", id).select();
    }

    if (res.error) throw new Error(res.error.message);
    if (!res.data?.length) throw new Error(`Service "${id}" not found. Pass --upsert to create a new channel.`);
    output({ target: conn.target, service: res.data[0] }, Boolean(flags.json), ({ service }) => {
      console.log(`Updated ${service.id} (${service.name}): state=${service.state} uptime=${service.uptime} latency=${service.latency}`);
    });
    return;
  }

  if (sub === "delete") {
    const id = rest[1];
    if (!id) throw new Error("Usage: shipstatus service delete <id>");
    const { data, error } = await db.from("services").delete().eq("id", id).select();
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(`Service "${id}" not found.`);
    output({ target: conn.target, deleted: data[0] }, Boolean(flags.json), ({ deleted }) => {
      console.log(`Deleted service ${deleted.id} (${deleted.name}).`);
    });
    return;
  }

  throw new Error(`Unknown service subcommand "${sub}". Use "list", "set", or "delete".`);
}

async function cmdPost(flags) {
  if (!flags.title || !flags.summary) {
    throw new Error('Usage: shipstatus post --title "..." --summary "..." [--kind release|incident|maintenance] [--severity low|normal|critical] [--channel "WEB APP"] [--version v2.6.0] [--draft] [--open]');
  }
  const kind = flags.kind || "release";
  const severity = flags.severity || "normal";
  if (!["release", "incident", "maintenance"].includes(kind)) {
    throw new Error(`Invalid --kind "${kind}". Expected release, incident, or maintenance.`);
  }
  if (!["low", "normal", "critical"].includes(severity)) {
    throw new Error(`Invalid --severity "${severity}". Expected low, normal, or critical.`);
  }

  const conn = resolveTarget(flags);
  const { db, admin } = createBackendClients(conn);
  const ownerId = await resolveOwnerId(admin, flags.owner);

  const versionVal =
    typeof flags.version === "string"
      ? flags.version
      : typeof flags.tag === "string"
        ? flags.tag
        : null;

  const row = {
    owner_id: ownerId,
    kind,
    severity,
    version: versionVal,
    channel: flags.channel ? String(flags.channel) : "WEB APP",
    title: String(flags.title),
    summary: String(flags.summary),
    published: !flags.draft,
    resolved: flags.open ? false : kind !== "incident",
  };
  if (flags["created-at"]) {
    row.created_at = String(flags["created-at"]);
  }

  const { data, error } = await db.from("status_updates").insert(row).select();
  if (error) throw new Error(error.message);
  output({ target: conn.target, update: data[0] }, Boolean(flags.json), ({ update }) => {
    console.log(`Created update #${update.id} [${update.published ? "LIVE" : "DRAFT"}] [${update.kind}/${update.severity}] ${update.title}`);
  });
}

async function cmdUpdate(rest, flags) {
  const id = Number(rest[0]);
  if (!Number.isInteger(id)) throw new Error("Usage: shipstatus update <id> [--publish|--draft] [--resolve|--reopen] [--severity ...] [--title ...] [--summary ...]");

  const patch = {};
  if (flags.publish) patch.published = true;
  if (flags.draft) patch.published = false;
  if (flags.resolve) patch.resolved = true;
  if (flags.reopen) patch.resolved = false;
  if (flags.severity) patch.severity = String(flags.severity);
  if (flags.title) patch.title = String(flags.title);
  if (flags.summary) patch.summary = String(flags.summary);
  if (Object.keys(patch).length === 0) throw new Error("Provide at least one field to change (--publish, --draft, --resolve, --reopen, --severity, --title, --summary).");

  const conn = resolveTarget(flags);
  const { db } = createBackendClients(conn);
  const { data, error } = await db.from("status_updates").update(patch).eq("id", id).select();
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error(`Update #${id} not found.`);
  output({ target: conn.target, update: data[0] }, Boolean(flags.json), ({ update }) => {
    console.log(`Updated #${update.id}: published=${update.published} resolved=${update.resolved} severity=${update.severity}`);
  });
}

async function cmdDelete(rest, flags) {
  const id = Number(rest[0]);
  if (!Number.isInteger(id)) throw new Error("Usage: shipstatus delete <id>");

  const conn = resolveTarget(flags);
  const { db } = createBackendClients(conn);
  const { data, error } = await db.from("status_updates").delete().eq("id", id).select();
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error(`Update #${id} not found.`);
  output({ target: conn.target, deleted: data[0] }, Boolean(flags.json), ({ deleted }) => {
    console.log(`Deleted update #${deleted.id}: ${deleted.title}`);
  });
}

async function cmdPush(flags) {
  const raw = flags.file ? readFileSync(String(flags.file), "utf8") : await readStdin();
  if (!raw.trim()) throw new Error("Provide a JSON payload via --file <path> or stdin.");
  const payload = JSON.parse(raw);

  const conn = resolveTarget(flags);
  const { db, admin } = createBackendClients(conn);
  const results = { target: conn.target, servicesUpdated: [], updatesCreated: [] };

  if (Array.isArray(payload.services) && payload.services.length > 0) {
    const now = new Date().toISOString();
    for (const s of payload.services) {
      if (!s.id) throw new Error("Each item in services[] requires an id.");
      const patch = { updated_at: now };
      for (const k of ["code", "name", "uptime", "latency", "state", "sort_order"]) {
        if (s[k] !== undefined) patch[k] = s[k];
      }
      const res = s.code && s.name
        ? await db.from("services").upsert({ id: s.id, uptime: "100.0%", latency: "30MS", state: "online", sort_order: 10, ...patch }, { onConflict: "id" }).select()
        : await db.from("services").update(patch).eq("id", s.id).select();
      if (res.error) throw new Error(`Service "${s.id}": ${res.error.message}`);
      if (res.data?.[0]) results.servicesUpdated.push(res.data[0]);
    }
  }

  if (Array.isArray(payload.updates) && payload.updates.length > 0) {
    const ownerId = await resolveOwnerId(admin, flags.owner);
    for (const u of payload.updates) {
      const row = {
        owner_id: ownerId,
        kind: u.kind || "release",
        severity: u.severity || "normal",
        version: u.version ?? null,
        channel: u.channel || "WEB APP",
        title: u.title,
        summary: u.summary,
        published: u.published ?? true,
        resolved: u.resolved ?? (u.kind !== "incident"),
      };
      if (u.created_at) {
        row.created_at = u.created_at;
      }
      const { data, error } = await db.from("status_updates").insert(row).select();
      if (error) throw new Error(`Update "${u.title}": ${error.message}`);
      if (data?.[0]) results.updatesCreated.push(data[0]);
    }
  }

  output(results, Boolean(flags.json), (r) => {
    console.log(`Pushed to ${r.target}: ${r.servicesUpdated.length} service(s) updated, ${r.updatesCreated.length} update(s) created.`);
  });
}

async function cmdDemo(rest, flags) {
  const scenario = rest[0] || "normal";
  const conn = resolveTarget(flags);
  const { db, admin } = createBackendClients(conn);
  const now = new Date().toISOString();

  const baseline = [
    { id: "web", state: "online", uptime: "100.0%", latency: "42MS" },
    { id: "api", state: "online", uptime: "99.94%", latency: "84MS" },
    { id: "db", state: "online", uptime: "99.98%", latency: "US-E1" },
    { id: "webhooks", state: "online", uptime: "100.0%", latency: "18MS" },
  ];

  const scenarios = {
    normal: {
      services: [
        { id: "web", state: "online", uptime: "100.0%", latency: "36MS" },
        { id: "api", state: "online", uptime: "99.96%", latency: "78MS" },
        { id: "db", state: "online", uptime: "99.99%", latency: "US-E1" },
        { id: "webhooks", state: "online", uptime: "100.0%", latency: "19MS" },
      ],
      update: null,
    },
    degraded: {
      services: [
        { id: "web", state: "online", uptime: "100.0%", latency: "44MS" },
        { id: "api", state: "degraded", uptime: "99.41%", latency: "412MS" },
        { id: "db", state: "online", uptime: "99.98%", latency: "US-E1" },
        { id: "webhooks", state: "online", uptime: "100.0%", latency: "22MS" },
      ],
      update: {
        kind: "incident",
        severity: "normal",
        version: "DEMO",
        channel: "PUBLIC API",
        title: "[DEMO] Elevated p95 latency on Public API",
        summary: "Simulated agent alert: p95 response time climbed to 412ms while upstream cache warms.",
        published: true,
        resolved: false,
      },
    },
    outage: {
      services: [
        { id: "web", state: "online", uptime: "100.0%", latency: "41MS" },
        { id: "api", state: "degraded", uptime: "99.12%", latency: "310MS" },
        { id: "db", state: "online", uptime: "99.98%", latency: "US-E1" },
        { id: "webhooks", state: "outage", uptime: "98.80%", latency: "TIMEOUT" },
      ],
      update: {
        kind: "incident",
        severity: "critical",
        version: "DEMO",
        channel: "WEBHOOKS",
        title: "[DEMO] Webhook delivery queue stalled",
        summary: "Simulated critical outage pushed by the shipstatus CLI. Retrying failed deliveries automatically.",
        published: true,
        resolved: false,
      },
    },
    release: {
      services: baseline,
      update: {
        kind: "release",
        severity: "low",
        version: "v2.6.0",
        channel: "WEB APP",
        title: "[DEMO] Full-viewport MK-1 desk and agent CLI",
        summary: "Shipped edge-to-edge layout and the shipstatus CLI for pushing simulated or live HTTP probe metrics.",
        published: true,
        resolved: true,
      },
    },
    reset: {
      services: baseline,
      resetDemoRows: true,
    },
  };

  const chosen = scenarios[scenario];
  if (!chosen) {
    throw new Error(`Unknown demo scenario "${scenario}". Use: normal, degraded, outage, release, or reset.`);
  }

  const updatedServices = [];
  for (const s of chosen.services) {
    const { data, error } = await db
      .from("services")
      .update({ state: s.state, uptime: s.uptime, latency: s.latency, updated_at: now })
      .eq("id", s.id)
      .select();
    if (error) throw new Error(error.message);
    if (data?.[0]) updatedServices.push(data[0]);
  }

  let createdUpdate = null;
  let deletedDemoRows = 0;

  if (chosen.resetDemoRows) {
    const { data, error } = await db
      .from("status_updates")
      .delete()
      .ilike("title", "[DEMO]%")
      .select("id");
    if (error) throw new Error(error.message);
    deletedDemoRows = data?.length || 0;
  } else if (chosen.update) {
    const ownerId = await resolveOwnerId(admin, flags.owner);
    const { data, error } = await db
      .from("status_updates")
      .insert({ owner_id: ownerId, ...chosen.update })
      .select();
    if (error) throw new Error(error.message);
    createdUpdate = data?.[0] || null;
  }

  output(
    { target: conn.target, scenario, services: updatedServices, createdUpdate, deletedDemoRows },
    Boolean(flags.json),
    (r) => {
      console.log(`Applied demo scenario "${r.scenario}" on ${r.target}:`);
      for (const s of r.services) {
        console.log(`  ${pad(s.id, 10)} ${pad(s.state.toUpperCase(), 9)} ${pad(s.uptime, 8)} ${s.latency}`);
      }
      if (r.createdUpdate) console.log(`  Posted #${r.createdUpdate.id}: ${r.createdUpdate.title}`);
      if (r.deletedDemoRows) console.log(`  Removed ${r.deletedDemoRows} [DEMO] update(s).`);
    }
  );
}

let cachedPublishableKey = null;

function getPublishableKey(flags) {
  if (cachedPublishableKey) return cachedPublishableKey;
  if (process.env.SHIPSTATUS_PUBLISHABLE_KEY) {
    cachedPublishableKey = process.env.SHIPSTATUS_PUBLISHABLE_KEY;
    return cachedPublishableKey;
  }
  const conn = resolveTarget(flags);
  const out = execFileSync(
    "aws",
    ["amplifygen3", "backend", "info", "--app", "shipstatus", "--env", "production", "--profile", conn.profile, "--region", conn.region, "--output", "json"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  cachedPublishableKey = JSON.parse(out).PublishableKey;
  return cachedPublishableKey;
}

async function probeEndpoint(spec, flags = {}, timeoutMs = 8000) {
  const headers = { "user-agent": `shipstatus-cli/${VERSION}`, ...(spec.headers || {}) };
  if (spec.auth === "publishable-key") {
    try {
      headers.apikey = getPublishableKey(flags);
    } catch (err) {
      return {
        ...spec,
        ok: false,
        httpStatus: null,
        elapsedMs: 0,
        latency: "NO KEY",
        state: "degraded",
        error: `Could not read the publishable key (set SHIPSTATUS_PUBLISHABLE_KEY or run aws login): ${err.message.split("\n")[0]}`,
      };
    }
  }
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(spec.url, {
      method: spec.method || "GET",
      redirect: "follow",
      signal: controller.signal,
      headers,
    });
    const elapsedMs = Math.max(1, Math.round(performance.now() - start));
    const expected = spec.expectStatus || [200];
    const ok = expected.includes(res.status);
    const degradedMs = spec.degradedMs || 2000;
    let state = "online";
    if (!ok) {
      state = res.status >= 500 ? "outage" : "degraded";
    } else if (elapsedMs >= degradedMs) {
      state = "degraded";
    }
    return {
      ...spec,
      ok,
      httpStatus: res.status,
      elapsedMs,
      latency: `${elapsedMs}MS`,
      state,
      error: null,
    };
  } catch (err) {
    const elapsedMs = Math.max(1, Math.round(performance.now() - start));
    return {
      ...spec,
      ok: false,
      httpStatus: null,
      elapsedMs,
      latency: "TIMEOUT",
      state: "outage",
      error: err?.name === "AbortError" ? `Timed out after ${timeoutMs}ms` : err.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

function computeRollingUptime(history, probeResult, persist) {
  const prev = Array.isArray(history[probeResult.id]) ? history[probeResult.id] : [];
  const next = [
    ...prev,
    {
      ts: new Date().toISOString(),
      ok: probeResult.ok,
      state: probeResult.state,
      elapsedMs: probeResult.elapsedMs,
    },
  ].slice(-MAX_HISTORY_SAMPLES);

  if (persist) {
    history[probeResult.id] = next;
  }

  const okCount = next.filter((s) => s.ok).length;
  const pct = (okCount / next.length) * 100;
  const decimals = next.length >= 100 && okCount < next.length ? 2 : 1;
  return { uptime: `${pct.toFixed(decimals)}%`, samples: next.length };
}

async function runProbeOnce(probes, flags) {
  // Resolve the publishable key before timing anything: the lookup is synchronous
  // and would otherwise inflate the latency of probes running in parallel.
  if (probes.some((p) => p.auth === "publishable-key")) {
    try {
      getPublishableKey(flags);
    } catch {
      // probeEndpoint reports the missing key on the affected probe
    }
  }
  const rawResults = await Promise.all(probes.map((p) => probeEndpoint(p, flags)));
  const history = readJsonIfExists(HISTORY_PATH) || {};
  const persistHistory = !flags["dry-run"];

  const results = rawResults.map((r) => {
    const rolling = computeRollingUptime(history, r, persistHistory);
    return { ...r, uptime: rolling.uptime, samples: rolling.samples };
  });

  if (flags["dry-run"]) {
    output({ dryRun: true, probes: results }, Boolean(flags.json), ({ probes: list }) => {
      console.log("DRY RUN (no changes written)\n");
      for (const p of list) {
        console.log(
          `  ${pad(p.id, 10)} ${pad(p.state.toUpperCase(), 9)} ${pad(p.uptime, 8)} ${pad(p.latency, 9)} HTTP ${p.httpStatus ?? "ERR"}  ${p.url}`
        );
      }
    });
    return;
  }

  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2) + "\n");

  const conn = resolveTarget(flags);
  const { db, admin } = createBackendClients(conn);
  const { data: prevRows, error: prevErr } = await db.from("services").select("id,name,state");
  if (prevErr) throw new Error(prevErr.message);
  const prevById = new Map((prevRows || []).map((r) => [r.id, r]));

  const now = new Date().toISOString();
  const autoPosted = [];
  let ownerId = null;

  for (let i = 0; i < results.length; i++) {
    const p = results[i];
    const prev = prevById.get(p.id);
    if (!prev && !flags.upsert) {
      throw new Error(`Probe service "${p.id}" does not exist in services table. Pass --upsert to create it.`);
    }
    const updatePatch = { state: p.state, latency: p.latency, updated_at: now };
    if (!flags["keep-uptime"]) {
      updatePatch.uptime = p.uptime;
    }
    const writeRes = !prev
      ? await db
          .from("services")
          .upsert(
            {
              id: p.id,
              code: p.code || `CH ${String(prevById.size + i + 1).padStart(2, "0")}`,
              name: p.name || p.id.toUpperCase(),
              uptime: p.uptime,
              latency: p.latency,
              state: p.state,
              sort_order: p.sort_order ?? prevById.size + i + 1,
              updated_at: now,
            },
            { onConflict: "id" }
          )
          .select()
      : await db
          .from("services")
          .update(updatePatch)
          .eq("id", p.id)
          .select();
    if (writeRes.error) throw new Error(`Updating ${p.id}: ${writeRes.error.message}`);

    if (flags["post-on-change"] && prev && prev.state !== p.state) {
      ownerId ||= await resolveOwnerId(admin, flags.owner);
      const recovered = p.state === "online";
      const row = {
        owner_id: ownerId,
        kind: "incident",
        severity: p.state === "outage" ? "critical" : "normal",
        version: p.httpStatus ? `HTTP ${p.httpStatus}` : "PROBE",
        channel: prev.name || p.name,
        title: recovered
          ? `${prev.name || p.name} recovered (${p.latency})`
          : `${prev.name || p.name} is ${p.state} (${p.latency})`,
        summary: recovered
          ? `Automated probe to ${p.url} returned HTTP ${p.httpStatus} in ${p.elapsedMs}ms.`
          : `Automated probe to ${p.url} reported ${p.error || `HTTP ${p.httpStatus} in ${p.elapsedMs}ms`}.`,
        published: true,
        resolved: recovered,
      };
      const { data: ins, error: insErr } = await db.from("status_updates").insert(row).select();
      if (insErr) throw new Error(insErr.message);
      if (ins?.[0]) autoPosted.push(ins[0]);
    }
  }

  output({ target: conn.target, timestamp: now, probes: results, autoPosted }, Boolean(flags.json), (r) => {
    console.log(`Probed ${r.probes.length} endpoint(s) and pushed to ${r.target} (${r.timestamp}):\n`);
    for (const p of r.probes) {
      console.log(
        `  ${pad(p.id, 10)} ${pad(p.state.toUpperCase(), 9)} ${pad(p.uptime, 8)} ${pad(p.latency, 9)} HTTP ${p.httpStatus ?? "ERR"}  ${p.url}`
      );
    }
    if (r.autoPosted.length) {
      console.log(`\nAuto-posted ${r.autoPosted.length} state-change update(s).`);
    }
  });
}

async function cmdProbe(flags, multi) {
  let probes =
    (flags.config ? readJsonIfExists(String(flags.config)) : null) ||
    readJsonIfExists(PROBES_PATH) ||
    structuredClone(DEFAULT_PROBES);

  if (multi.map?.length) {
    const overrides = new Map();
    for (const pair of multi.map) {
      const idx = pair.indexOf("=");
      if (idx === -1) throw new Error(`Invalid --map "${pair}". Expected id=https://url`);
      overrides.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
    probes = probes.map((p) => (overrides.has(p.id) ? { ...p, url: overrides.get(p.id) } : p));
    for (const [id, url] of overrides.entries()) {
      if (!probes.some((p) => p.id === id)) {
        probes.push({ id, code: "CH 05", name: id.toUpperCase(), url, expectStatus: [200], degradedMs: 2000 });
      }
    }
  }

  if (!flags.watch) {
    await runProbeOnce(probes, flags);
    return;
  }

  const intervalSec = flags.watch === true ? 60 : Number(flags.watch);
  if (!Number.isFinite(intervalSec) || intervalSec < 5) {
    throw new Error(`Invalid --watch interval "${flags.watch}". Pass a number of seconds >= 5.`);
  }

  let stopped = false;
  let sleepTimer = null;
  const stop = () => {
    stopped = true;
    if (sleepTimer) clearTimeout(sleepTimer);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  while (!stopped) {
    await runProbeOnce(probes, flags);
    if (stopped) break;
    await new Promise((resolveSleep) => {
      sleepTimer = setTimeout(resolveSleep, intervalSec * 1000);
    });
  }
}

function cmdConfig(rest, flags) {
  const sub = rest[0] || "show";
  if (sub === "init") {
    mkdirSync(CONFIG_DIR, { recursive: true });
    if (!existsSync(CONFIG_PATH) || flags.force) {
      writeFileSync(
        CONFIG_PATH,
        JSON.stringify(
          {
            target: "production",
            productionUrl: DEFAULT_PROD_URL,
            profile: DEFAULT_PROFILE,
            region: DEFAULT_REGION,
          },
          null,
          2
        ) + "\n"
      );
    }
    if (!existsSync(PROBES_PATH) || flags.force) {
      writeFileSync(PROBES_PATH, JSON.stringify(DEFAULT_PROBES, null, 2) + "\n");
    }
    output({ configPath: CONFIG_PATH, probesPath: PROBES_PATH }, Boolean(flags.json), (r) => {
      console.log(`Initialized config files:\n  ${r.configPath}\n  ${r.probesPath}`);
    });
    return;
  }

  const config = readJsonIfExists(CONFIG_PATH) || {
    target: "production",
    productionUrl: DEFAULT_PROD_URL,
    profile: DEFAULT_PROFILE,
    region: DEFAULT_REGION,
    _default: true,
  };
  const probes = readJsonIfExists(PROBES_PATH) || DEFAULT_PROBES;
  output({ configPath: CONFIG_PATH, probesPath: PROBES_PATH, config, probes }, Boolean(flags.json), (r) => {
    console.log(`Config (${r.configPath}):`);
    console.log(JSON.stringify(r.config, null, 2));
    console.log(`\nProbes (${r.probesPath}):`);
    for (const p of r.probes) console.log(`  ${pad(p.id, 10)} ${pad(p.name, 13)} ${p.url}`);
  });
}

async function main() {
  const { positionals, flags, multi } = parseArgs(process.argv.slice(2));
  const cmd = positionals[0];

  if ((!cmd && flags.version) || cmd === "version") {
    console.log(`shipstatus ${VERSION}`);
    return;
  }

  if (cmd === "capabilities") {
    if (flags.json) {
      console.log(JSON.stringify(MANIFEST, null, 2));
    } else {
      printManifest(MANIFEST);
    }
    return;
  }

  if (!cmd || cmd === "help" || flags.help) {
    printHelp();
    return;
  }

  switch (cmd) {
    case "status":
      await cmdStatus(flags);
      break;
    case "service":
      await cmdService(positionals.slice(1), flags);
      break;
    case "post":
      await cmdPost(flags);
      break;
    case "update":
      await cmdUpdate(positionals.slice(1), flags);
      break;
    case "delete":
      await cmdDelete(positionals.slice(1), flags);
      break;
    case "push":
      await cmdPush(flags);
      break;
    case "demo":
      await cmdDemo(positionals.slice(1), flags);
      break;
    case "probe":
      await cmdProbe(flags, multi);
      break;
    case "config":
      cmdConfig(positionals.slice(1), flags);
      break;
    default:
      throw new Error(`Unknown command "${cmd}". Run \`shipstatus --help\` for usage.`);
  }
}

main().catch((err) => {
  const asJson = process.argv.includes("--json");
  if (asJson) {
    console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }, null, 2));
  } else {
    console.error(`Error: ${err?.message || String(err)}`);
  }
  process.exit(1);
});
