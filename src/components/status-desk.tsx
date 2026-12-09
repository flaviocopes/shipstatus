"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type {
  ServiceChannel,
  StatusUpdate,
  UpdateKind,
  UpdateSeverity,
} from "@/data/status";
import { backend, isBackendConfigured, isHostedDemo } from "@/lib/backend";

type FilterKind = "all" | UpdateKind | "critical";

type DbServiceRow = {
  id: string;
  code: string;
  name: string;
  uptime: string;
  latency: string;
  state: "online" | "degraded" | "outage";
  sort_order: number;
};

type DbUpdateRow = {
  id: number;
  kind: UpdateKind;
  severity: UpdateSeverity;
  version: string | null;
  channel: string;
  title: string;
  summary: string;
  resolved: boolean;
  created_at: string;
};

function formatShortDate(iso: string) {
  const date = new Date(iso);
  return date
    .toLocaleDateString("en-US", { month: "short", day: "2-digit" })
    .toUpperCase();
}

function ledClass(state: ServiceChannel["state"]) {
  if (state === "degraded") return "mk-led-degraded";
  if (state === "outage") return "mk-led-outage";
  return "mk-led-online";
}

function tagStyle(update: StatusUpdate) {
  if (update.kind === "release") {
    return { label: "RELEASE", cls: "text-sky-300" };
  }
  if (update.kind === "maintenance") {
    return { label: "MAINT", cls: "text-amber-300" };
  }
  if (update.resolved) {
    return { label: "RESOLVED", cls: "text-emerald-400" };
  }
  return { label: "INCIDENT", cls: "text-rose-400" };
}

export function StatusDesk({
  initialServices,
  initialUpdates,
}: {
  initialServices: ServiceChannel[];
  initialUpdates: StatusUpdate[];
}) {
  const [services, setServices] = useState<ServiceChannel[]>(initialServices);
  const [updates, setUpdates] = useState<StatusUpdate[]>(initialUpdates);
  const [sourceLabel, setSourceLabel] = useState<string>(
    isBackendConfigured() ? "CONNECTING PG 17..." : "STATIC JSON"
  );
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>("all");
  const [filter, setFilter] = useState<FilterKind>("all");

  useEffect(() => {
    if (!isBackendConfigured()) return;
    let active = true;

    async function load() {
      const client = backend();
      const [svcRes, updRes, sessionRes] = await Promise.all([
        client
          .from("services")
          .select("id, code, name, uptime, latency, state, sort_order")
          .order("sort_order", { ascending: true }),
        client
          .from("status_updates")
          .select(
            "id, kind, severity, version, channel, title, summary, resolved, created_at"
          )
          .eq("published", true)
          .order("created_at", { ascending: false }),
        client.auth.getSession(),
      ]);

      if (!active) return;

      if (!svcRes.error && svcRes.data && svcRes.data.length > 0) {
        setServices(
          (svcRes.data as DbServiceRow[]).map((s) => ({
            id: s.id,
            code: s.code,
            name: s.name,
            uptime: s.uptime,
            latency: s.latency,
            state: s.state,
          }))
        );
      }

      if (!updRes.error && updRes.data) {
        setUpdates(
          (updRes.data as DbUpdateRow[]).map((u) => ({
            id: u.id,
            kind: u.kind,
            severity: u.severity,
            version: u.version,
            channel: u.channel,
            title: u.title,
            summary: u.summary,
            resolved: u.resolved,
            createdAt: u.created_at,
          }))
        );
        setSourceLabel("POSTGRES 17");
      }

      setSignedInEmail(sessionRes.data?.session?.user?.email ?? null);
    }

    load().catch(() => {
      if (active) setSourceLabel("STATIC FALLBACK");
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const filterByKey: Record<string, FilterKind> = {
      F1: "all",
      "1": "all",
      F2: "release",
      "2": "release",
      F3: "incident",
      "3": "incident",
      F4: "maintenance",
      "4": "maintenance",
      F5: "critical",
      "5": "critical",
    };

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "Escape") {
        setSelectedId((prev) => {
          if (prev !== "all") return "all";
          setFilter("all");
          return prev;
        });
        return;
      }

      const nextFilter = filterByKey[e.key];
      if (nextFilter) {
        if (e.key.startsWith("F")) e.preventDefault();
        setFilter(nextFilter);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const onlineCount = services.filter((s) => s.state === "online").length;
  const selectedService = services.find((s) => s.id === selectedId);

  const visibleUpdates = useMemo(() => {
    return updates.filter((u) => {
      const matchesChannel =
        selectedId === "all" ||
        (selectedService && u.channel === selectedService.name);
      const matchesKind =
        filter === "all"
          ? true
          : filter === "critical"
            ? u.severity === "critical"
            : u.kind === filter;
      return matchesChannel && matchesKind;
    });
  }, [updates, selectedId, selectedService, filter]);

  const oledTitle = selectedService
    ? `${selectedService.code} · ${selectedService.name} · ${selectedService.uptime} UP · ${selectedService.latency}`
    : `ALL CHANNELS · ${onlineCount}/${services.length} OPERATIONAL · ${visibleUpdates.length} ENTRIES`;

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--chassis)]">
      {/* Top hardware header */}
      <header className="w-full border-b border-[#d6d3c9] bg-[var(--chassis-bar)]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <span
              className="size-2.5 rounded-[2px] bg-[#e85616]"
              aria-hidden="true"
            />
            <h1 className="text-xs font-bold tracking-[0.12em] text-[#1d1e22] sm:text-sm">
              SHIPSTATUS // MK-1
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-[11px] tracking-[0.06em] text-[#5c5b55]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1d1e22]">
              <span
                className={`size-2 rounded-full ${
                  onlineCount === services.length
                    ? "mk-led-online"
                    : "mk-led-degraded"
                }`}
              />
              STATUS: {onlineCount}/{services.length} OK
            </span>
            <span className="text-[#b8b4a8]">·</span>
            <span className="rounded border border-[#ccc8bc] bg-[#e4e1d8] px-2 py-0.5 text-[10px] font-semibold text-[#26272b]">
              {sourceLabel}
            </span>
            {isBackendConfigured() && (
              <Link
                href={signedInEmail ? "/dashboard" : "/login"}
                className="rounded border border-[#b93d08] bg-[#e85616] px-2.5 py-0.5 text-[10px] font-bold tracking-[0.06em] text-white transition-colors hover:bg-[#dc4a0c]"
              >
                {signedInEmail ? "CONSOLE ↗" : "SIGN IN ↗"}
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main workspace */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-5 py-6 sm:px-8 sm:py-8">
        {/* 4-channel hardware modules */}
        <section
          aria-label="Service channels"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
            {services.map((svc) => {
              const isSelected = selectedId === svc.id;
              return (
                <Card
                  key={svc.id}
                  className={`gap-2.5 rounded-xl p-3.5 ring-0 ${
                    isSelected ? "mk-module-active" : "mk-module"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`size-2.5 rounded-full ${ledClass(svc.state)}`}
                      title={svc.state}
                    />
                    <span className="text-[10px] font-bold tracking-[0.08em] text-[#737067]">
                      {svc.code}
                    </span>
                  </div>

                  <div>
                    <div className="text-xs font-bold tracking-[0.06em] text-[#1b1c1f]">
                      {svc.name}
                    </div>
                    <div className="mt-0.5 text-[11px] tracking-[0.04em] text-[#6d6b63]">
                      {svc.state === "online"
                        ? `${svc.uptime} · ${svc.latency}`
                        : `STATE: ${svc.state.toUpperCase()}`}
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      setSelectedId(isSelected ? "all" : svc.id)
                    }
                    className={`mt-1 h-8 w-full rounded-lg text-[11px] font-bold tracking-[0.08em] uppercase ${
                      isSelected ? "mk-btn-orange" : "mk-btn-stone"
                    }`}
                  >
                    {isSelected ? "■ ACTIVE" : "▶ INSPECT"}
                  </Button>
                </Card>
              );
            })}
          </section>

        {/* Recessed OLED status & release readout */}
        <section
          aria-label="Status and release feed"
          className="mk-oled flex flex-1 flex-col gap-4 rounded-xl p-5 sm:p-6"
        >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232825] pb-2.5 text-[11px] tracking-[0.08em] text-[var(--oled-phosphor)]">
              <span>{oledTitle}</span>
              <span>RLS: ANON PUBLIC READ</span>
            </div>

            {visibleUpdates.length === 0 ? (
              <div className="py-5 text-xs text-[#7e8d84]">
                NO PUBLISHED UPDATES YET. SIGN IN AT /LOGIN TO PUBLISH THE FIRST
                STATUS ENTRY.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {visibleUpdates.map((item) => {
                  const tag = tagStyle(item);
                  return (
                    <article
                      key={item.id}
                      className="flex flex-col gap-1 border-b border-[#1c211e] pb-3 last:border-b-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span
                            className={`text-[11px] font-bold tracking-[0.06em] ${tag.cls}`}
                          >
                            {tag.label}
                          </span>
                          {item.severity === "critical" && (
                            <span className="rounded border border-[#7a2a36] bg-[#2a1418] px-1.5 py-0.5 text-[10px] font-bold tracking-[0.06em] text-[#ff7086]">
                              CRITICAL
                            </span>
                          )}
                          <span className="text-[11px] text-[#849389]">
                            [
                            {item.version
                              ? `${item.version} · ${item.channel}`
                              : item.channel}
                            ]
                          </span>
                          <span className="font-semibold text-[#f1f4f1]">
                            {item.title}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#6d7c73]">
                          {formatShortDate(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#9ca9a0]">
                        {item.summary}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Hardware function-key filter row */}
            <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[#1c211e] pt-4">
              {(
                [
                  { id: "all", label: "[F1] ALL UPDATES" },
                  { id: "release", label: "[F2] RELEASES" },
                  { id: "incident", label: "[F3] INCIDENTS" },
                  { id: "maintenance", label: "[F4] MAINT" },
                  { id: "critical", label: "[F5] CRITICAL" },
                ] as const
              ).map((key) => {
                const active = filter === key.id;
                return (
                  <button
                    key={key.id}
                    type="button"
                    onClick={() => setFilter(key.id)}
                    className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-[11px] font-semibold tracking-[0.05em] transition-colors ${
                      active
                        ? "border-[#705926] bg-[#212016] text-[#f4b942]"
                        : "border-[#2a3830] bg-[#161c19] text-[#95b3a0] hover:border-[#3e5246] hover:text-[#c7ded0]"
                    }`}
                  >
                    {key.label}
                  </button>
                );
              })}

              {selectedId !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedId("all")}
                  className="ml-auto cursor-pointer rounded-md border border-[#5e2934] bg-[#221519] px-2.5 py-1.5 text-[11px] font-semibold tracking-[0.05em] text-[#f26d85] hover:border-[#853949]"
                >
                  [ESC] CLEAR CHANNEL
                </button>
              )}
            </div>
        </section>
      </main>

      {isHostedDemo() && (
        <footer className="w-full border-t border-[#d6d3c9] bg-[var(--chassis-bar)]">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[10px] tracking-[0.05em] text-[#5c5b55] sm:px-8">
            <span className="font-bold text-[#26272b]">
              READ-ONLY LIVE DEMO · PUBLIC SIGN-UP DISABLED
            </span>
            <span>
              TRY FULL CONSOLE LOCALLY:{" "}
              <a
                href="https://github.com/flaviocopes/shipstatus"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-[#b93d08] underline underline-offset-2 hover:text-[#e85616]"
              >
                github.com/flaviocopes/shipstatus
              </a>{" "}
              (<code>npm install &amp;&amp; aws amplifygen3 local run</code>)
            </span>
          </div>
        </footer>
      )}
    </div>
  );
}
