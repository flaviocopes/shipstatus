"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type {
  ServiceChannel,
  StatusUpdate,
  UpdateKind,
  UpdateSeverity,
} from "@/data/status";
import { backend } from "@/lib/backend";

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
  owner_id: string;
  kind: UpdateKind;
  severity: UpdateSeverity;
  version: string | null;
  channel: string;
  title: string;
  summary: string;
  published: boolean;
  resolved: boolean;
  created_at: string;
};

type SessionUser = {
  id: string;
  email: string;
  name?: string | null;
};

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);

  const [services, setServices] = useState<ServiceChannel[]>([]);
  const [updates, setUpdates] = useState<
    (StatusUpdate & { ownerId: string; published: boolean })[]
  >([]);
  const [selectedUpdateId, setSelectedUpdateId] = useState<number | null>(null);

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<UpdateKind>("release");
  const [severity, setSeverity] = useState<UpdateSeverity>("normal");
  const [channel, setChannel] = useState("WEB APP");
  const [version, setVersion] = useState("v2.5.0");
  const [summary, setSummary] = useState("");
  const [published, setPublished] = useState(true);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>("READY · POSTGRES 17");
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const client = backend();
    const [svcRes, updRes] = await Promise.all([
      client
        .from("services")
        .select("id, code, name, uptime, latency, state, sort_order")
        .order("sort_order", { ascending: true }),
      client
        .from("status_updates")
        .select(
          "id, owner_id, kind, severity, version, channel, title, summary, published, resolved, created_at"
        )
        .order("created_at", { ascending: false }),
    ]);

    if (svcRes.error) {
      setError(`Services query failed (${svcRes.error.code}): ${svcRes.error.message}`);
    } else if (svcRes.data) {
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

    if (updRes.error) {
      setError(`Updates query failed (${updRes.error.code}): ${updRes.error.message}`);
    } else if (updRes.data) {
      const mapped = (updRes.data as DbUpdateRow[]).map((u) => ({
        id: u.id,
        ownerId: u.owner_id,
        kind: u.kind,
        severity: u.severity,
        version: u.version,
        channel: u.channel,
        title: u.title,
        summary: u.summary,
        published: u.published,
        resolved: u.resolved,
        createdAt: u.created_at,
      }));
      setUpdates(mapped);
      setSelectedUpdateId((prev) =>
        prev && mapped.some((m) => m.id === prev) ? prev : (mapped[0]?.id ?? null)
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    backend()
      .auth.getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const sessionUser = data?.session?.user;
        if (!sessionUser) {
          router.replace("/login");
          return;
        }
        setUser({
          id: sessionUser.id,
          email: sessionUser.email ?? "",
          name: sessionUser.name,
        });
        setChecking(false);
        await loadData();
      })
      .catch(() => {
        if (active) router.replace("/login");
      });

    return () => {
      active = false;
    };
  }, [router, loadData]);

  async function toggleService(svc: ServiceChannel, online: boolean) {
    setError(null);
    const nextState = online ? "online" : "degraded";
    setServices((prev) =>
      prev.map((s) => (s.id === svc.id ? { ...s, state: nextState } : s))
    );

    const { error: updateErr } = await backend()
      .from("services")
      .update({ state: nextState, updated_at: new Date().toISOString() })
      .eq("id", svc.id);

    if (updateErr) {
      setError(`Failed to update ${svc.name}: ${updateErr.message}`);
      await loadData();
      return;
    }
    setStatusMsg(`UPDATED ${svc.name} → ${nextState.toUpperCase()}`);
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !summary.trim()) return;
    setError(null);
    setBusy(true);

    try {
      const { error: insertErr } = await backend()
        .from("status_updates")
        .insert({
          kind,
          severity,
          version: version.trim() || null,
          channel,
          title: title.trim(),
          summary: summary.trim(),
          published,
          resolved: kind !== "incident",
        })
        .select();

      if (insertErr) {
        setError(`Insert blocked (${insertErr.code}): ${insertErr.message}`);
        return;
      }

      setTitle("");
      setSummary("");
      setStatusMsg(
        published
          ? "ROW INSERTED · VISIBLE TO ANON & AUTH"
          : "DRAFT INSERTED · HIDDEN FROM ANON BY RLS"
      );
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  const selectedRow = updates.find((u) => u.id === selectedUpdateId) ?? null;
  const ownsSelected = Boolean(
    selectedRow && user && selectedRow.ownerId === user.id
  );

  async function toggleSelectedPublished() {
    if (!selectedRow) return;
    setError(null);
    const nextPub = !selectedRow.published;
    const { data, error: err } = await backend()
      .from("status_updates")
      .update({ published: nextPub })
      .eq("id", selectedRow.id)
      .select();

    if (err || !data?.length) {
      setError(
        err?.message || "RLS prevented editing a row owned by another user."
      );
      return;
    }
    setStatusMsg(
      nextPub
        ? `ROW #${selectedRow.id} → PUBLISHED`
        : `ROW #${selectedRow.id} → DRAFT (PRIVATE)`
    );
    await loadData();
  }

  async function toggleSelectedResolved() {
    if (!selectedRow) return;
    setError(null);
    const nextRes = !selectedRow.resolved;
    const { data, error: err } = await backend()
      .from("status_updates")
      .update({ resolved: nextRes })
      .eq("id", selectedRow.id)
      .select();

    if (err || !data?.length) {
      setError(
        err?.message || "RLS prevented editing a row owned by another user."
      );
      return;
    }
    setStatusMsg(
      nextRes
        ? `ROW #${selectedRow.id} → RESOLVED`
        : `ROW #${selectedRow.id} → OPEN`
    );
    await loadData();
  }

  async function deleteSelected() {
    if (!selectedRow) return;
    setError(null);
    const { data, error: err } = await backend()
      .from("status_updates")
      .delete()
      .eq("id", selectedRow.id)
      .select();

    if (err || !data?.length) {
      setError(
        err?.message || "RLS prevented deleting a row owned by another user."
      );
      return;
    }
    setStatusMsg(`DELETED ROW #${selectedRow.id}`);
    await loadData();
  }

  async function handleSignOut() {
    await backend().auth.signOut();
    router.push("/");
  }

  if (checking) {
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        <div className="mk-chassis rounded-2xl p-6">
          <div className="mk-oled rounded-xl p-6 text-center text-xs tracking-[0.08em] text-[var(--oled-phosphor)]">
            VERIFYING BETTER AUTH SESSION...
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
      <div className="mk-chassis overflow-hidden rounded-2xl">
        {/* Top bezel */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfdcd3] bg-[var(--chassis-bar)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#ff5f56]" />
              <span className="size-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="size-2.5 rounded-full bg-[#27c93f]" />
            </div>
            <h1 className="text-xs font-bold tracking-[0.12em] text-[#1d1e22] sm:text-sm">
              SHIPSTATUS // CONSOLE
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded border border-[#ccc8bc] bg-[#e4e1d8] px-2 py-0.5 text-[10px] font-semibold text-[#26272b]">
              {user?.email}
            </span>
            <Link
              href="/"
              className="rounded border border-[#ccc8bc] bg-[#f8f7f3] px-2.5 py-0.5 text-[10px] font-bold tracking-[0.06em] text-[#26272b] transition-colors hover:bg-[#e8e5dc]"
            >
              LIVE BOARD ↗
            </Link>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={handleSignOut}
              className="h-6 rounded border-[#ccc8bc] bg-[#e4e1d8] px-2 text-[10px] font-bold tracking-[0.06em] text-[#26272b] hover:bg-[#dad6cb]"
            >
              SIGN OUT
            </Button>
          </div>
        </header>

        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {/* 4-channel hardware switchboard */}
          <section
            aria-label="Service switchboard"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {services.map((svc) => {
              const online = svc.state === "online";
              return (
                <Card
                  key={svc.id}
                  className="mk-module gap-2.5 rounded-xl p-3.5 ring-0"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`size-2.5 rounded-full ${
                        online ? "mk-led-online" : "mk-led-degraded"
                      }`}
                    />
                    <Switch
                      checked={online}
                      onCheckedChange={(checked) => toggleService(svc, checked)}
                      aria-label={`Toggle ${svc.name}`}
                      className="data-checked:bg-[#1d1e21] data-unchecked:bg-[#c9c5b9] [&_[data-slot=switch-thumb]]:data-checked:bg-[#ea580c] [&_[data-slot=switch-thumb]]:data-unchecked:bg-[#f8f7f3]"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-bold tracking-[0.06em] text-[#1b1c1f]">
                      {svc.name}
                    </div>
                    <div className="mt-0.5 text-[10px] tracking-[0.05em] text-[#6d6b63] uppercase">
                      STATE: {svc.state}
                    </div>
                  </div>
                </Card>
              );
            })}
          </section>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#e3a3ab] bg-[#fcecef] px-3.5 py-2.5 text-xs text-[#9c1f2e]"
            >
              {error}
            </div>
          )}

          {/* Split panel: Dispatch form + OLED Postgres rows */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <form
              onSubmit={handlePublish}
              className="mk-module flex flex-col gap-3 rounded-xl p-4 lg:col-span-5"
            >
              <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.08em] text-[#66645c] uppercase">
                <span>DISPATCH UPDATE</span>
                <span>POST /REST/STATUS_UPDATES</span>
              </div>

              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="title"
                  className="text-[10px] font-bold tracking-[0.06em] text-[#66645c] uppercase"
                >
                  Headline
                </Label>
                <Input
                  id="title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="v2.5.0 — Live Postgres backend"
                  className="h-8 bg-white text-xs text-[#1b1c1f]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-bold tracking-[0.06em] text-[#66645c] uppercase">
                    Type
                  </Label>
                  <Select
                    value={kind}
                    onValueChange={(v) => {
                      if (v) setKind(v as UpdateKind);
                    }}
                  >
                    <SelectTrigger className="h-8 w-full bg-white text-xs text-[#1b1c1f]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="release">RELEASE</SelectItem>
                      <SelectItem value="incident">INCIDENT</SelectItem>
                      <SelectItem value="maintenance">MAINT</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-bold tracking-[0.06em] text-[#66645c] uppercase">
                    Severity
                  </Label>
                  <Select
                    value={severity}
                    onValueChange={(v) => {
                      if (v) setSeverity(v as UpdateSeverity);
                    }}
                  >
                    <SelectTrigger className="h-8 w-full bg-white text-xs text-[#1b1c1f]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">LOW</SelectItem>
                      <SelectItem value="normal">NORMAL</SelectItem>
                      <SelectItem value="critical">CRITICAL</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-bold tracking-[0.06em] text-[#66645c] uppercase">
                    Channel
                  </Label>
                  <Select
                    value={channel}
                    onValueChange={(v) => {
                      if (v) setChannel(v);
                    }}
                  >
                    <SelectTrigger className="h-8 w-full bg-white text-xs text-[#1b1c1f]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="WEB APP">WEB APP</SelectItem>
                      <SelectItem value="PUBLIC API">PUBLIC API</SelectItem>
                      <SelectItem value="DATABASE">DATABASE</SelectItem>
                      <SelectItem value="WEBHOOKS">WEBHOOKS</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <Label
                    htmlFor="version"
                    className="text-[10px] font-bold tracking-[0.06em] text-[#66645c] uppercase"
                  >
                    Tag / Version
                  </Label>
                  <Input
                    id="version"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="v2.5.0"
                    className="h-8 bg-white text-xs text-[#1b1c1f]"
                  />
                </div>

                <div className="flex flex-col justify-between gap-1">
                  <Label
                    htmlFor="pub-switch"
                    className="text-[10px] font-bold tracking-[0.06em] text-[#66645c] uppercase"
                  >
                    Visibility (RLS)
                  </Label>
                  <div className="flex h-8 items-center justify-between rounded-lg border border-input bg-white px-2.5">
                    <span className="text-[11px] font-semibold text-[#1b1c1f]">
                      {published ? "PUBLIC" : "DRAFT"}
                    </span>
                    <Switch
                      id="pub-switch"
                      size="sm"
                      checked={published}
                      onCheckedChange={setPublished}
                      className="data-checked:bg-[#1d1e21] data-unchecked:bg-[#c9c5b9] [&_[data-slot=switch-thumb]]:data-checked:bg-[#ea580c] [&_[data-slot=switch-thumb]]:data-unchecked:bg-[#f8f7f3]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="summary"
                  className="text-[10px] font-bold tracking-[0.06em] text-[#66645c] uppercase"
                >
                  Summary
                </Label>
                <Textarea
                  id="summary"
                  required
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Short operational note..."
                  className="min-h-16 resize-none bg-white text-xs text-[#1b1c1f]"
                />
              </div>

              <Button
                type="submit"
                disabled={busy}
                className="mk-btn-orange h-9 w-full rounded-lg text-[11px] font-bold tracking-[0.08em] uppercase"
              >
                {busy
                  ? "WRITING ROW..."
                  : published
                    ? "▶ PUBLISH TO POSTGRES"
                    : "▶ SAVE PRIVATE DRAFT"}
              </Button>
            </form>

            {/* Recessed OLED row console */}
            <section
              aria-label="Recent database rows"
              className="mk-oled flex flex-col justify-between gap-3 rounded-xl p-4 lg:col-span-7"
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232825] pb-2 text-[10px] tracking-[0.08em] text-[var(--oled-phosphor)]">
                  <span>{statusMsg}</span>
                  <span>{updates.length} ROWS · RLS ENFORCED</span>
                </div>

                {updates.length === 0 ? (
                  <div className="py-6 text-xs text-[#7e8d84]">
                    NO ROWS IN PUBLIC.STATUS_UPDATES YET. USE THE DISPATCH FORM
                    TO INSERT YOUR FIRST RECORD.
                  </div>
                ) : (
                  <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto pr-1">
                    {updates.map((row) => {
                      const active = row.id === selectedUpdateId;
                      return (
                        <button
                          key={row.id}
                          type="button"
                          onClick={() => setSelectedUpdateId(row.id)}
                          className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            active
                              ? "border-[#e85616] bg-[#1a1d1b]"
                              : "border-[#1f2622] bg-[#141816] hover:border-[#2e3a33]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5 truncate">
                              <span
                                className={
                                  row.published
                                    ? "font-bold text-emerald-400"
                                    : "font-bold text-amber-300"
                                }
                              >
                                {row.published ? "[LIVE]" : "[DRAFT]"}
                              </span>
                              <span className="text-[#849389]">
                                #{row.id} · {row.channel}
                              </span>
                              <span className="truncate font-semibold text-[#f1f4f1]">
                                {row.title}
                              </span>
                            </div>
                            <span className="shrink-0 text-[10px] text-[#6d7c73] uppercase">
                              {row.resolved ? "RESOLVED" : "OPEN"}
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-[#8f9c94]">
                            {row.summary}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2 border-t border-[#232825] pt-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!selectedRow || !ownsSelected}
                    onClick={toggleSelectedPublished}
                    className="cursor-pointer rounded border border-[#665224] bg-[#1e2118] px-2.5 py-1.5 text-[10px] font-semibold tracking-[0.05em] text-[#f4b942] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    [F1] {selectedRow?.published ? "MAKE DRAFT" : "PUBLISH"}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedRow || !ownsSelected}
                    onClick={toggleSelectedResolved}
                    className="cursor-pointer rounded border border-[#295a3a] bg-[#142219] px-2.5 py-1.5 text-[10px] font-semibold tracking-[0.05em] text-[#5ce08a] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    [F2] {selectedRow?.resolved ? "REOPEN" : "RESOLVE"}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedRow || !ownsSelected}
                    onClick={deleteSelected}
                    className="cursor-pointer rounded border border-[#662a36] bg-[#22161a] px-2.5 py-1.5 text-[10px] font-semibold tracking-[0.05em] text-[#f26d85] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    [F3] DELETE{" "}
                    {selectedRow ? `#${selectedRow.id}` : ""}
                  </button>
                </div>
                <div className="text-[10px] tracking-[0.04em] text-[#6a7a70]">
                  RLS POLICY: ANON READS PUBLISHED ONLY · AUTHENTICATED WRITES
                  OWN ROWS (OWNER_ID = AUTH.UID())
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
