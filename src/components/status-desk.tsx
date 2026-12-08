"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type {
  ServiceChannel,
  StatusUpdate,
  UpdateKind,
} from "@/data/status";

type FilterKind = "all" | UpdateKind;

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
  services,
  updates,
  modeLabel = "STATIC JSON",
}: {
  services: ServiceChannel[];
  updates: StatusUpdate[];
  modeLabel?: string;
}) {
  const [selectedId, setSelectedId] = useState<string>("all");
  const [filter, setFilter] = useState<FilterKind>("all");

  const onlineCount = services.filter((s) => s.state === "online").length;
  const selectedService = services.find((s) => s.id === selectedId);

  const visibleUpdates = useMemo(() => {
    return updates.filter((u) => {
      const matchesChannel =
        selectedId === "all" ||
        (selectedService && u.channel === selectedService.name);
      const matchesKind = filter === "all" || u.kind === filter;
      return matchesChannel && matchesKind;
    });
  }, [updates, selectedId, selectedService, filter]);

  const oledTitle = selectedService
    ? `${selectedService.code} · ${selectedService.name} · ${selectedService.uptime} UP · ${selectedService.latency}`
    : `ALL CHANNELS · ${onlineCount}/${services.length} OPERATIONAL · ${visibleUpdates.length} ENTRIES`;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
      <div className="mk-chassis overflow-hidden rounded-2xl">
        {/* Top hardware bezel */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfdcd3] bg-[var(--chassis-bar)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#ff5f56]" />
              <span className="size-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="size-2.5 rounded-full bg-[#27c93f]" />
            </div>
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
              SOURCE: {modeLabel}
            </span>
          </div>
        </header>

        {/* Main deck body */}
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {/* 4-channel hardware modules */}
          <section
            aria-label="Service channels"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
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
                      {svc.uptime} · {svc.latency}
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
            className="mk-oled flex flex-col gap-3.5 rounded-xl p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232825] pb-2.5 text-[11px] tracking-[0.08em] text-[var(--oled-phosphor)]">
              <span>{oledTitle}</span>
              <span>NEXT.JS + AWS AMPLIFY</span>
            </div>

            {visibleUpdates.length === 0 ? (
              <div className="py-5 text-xs text-[#7e8d84]">
                NO UPDATES MATCH THE ACTIVE FILTER. PRESS [F1] TO SHOW ALL
                ENTRIES.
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
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {(
                [
                  { id: "all", label: "[F1] ALL UPDATES" },
                  { id: "release", label: "[F2] RELEASES" },
                  { id: "incident", label: "[F3] INCIDENTS" },
                  { id: "maintenance", label: "[F4] MAINT" },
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
        </div>
      </div>
    </main>
  );
}
