"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { backend, friendlyAuthError, isHostedDemo } from "@/lib/backend";

type AuthMode = "signin" | "signup" | "reset";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (!active) return;
        if (data?.session?.user) {
          router.replace("/dashboard");
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const client = backend();

      if (mode === "signin") {
        const res = await client.auth.signIn.email({ email, password });
        if (res.error) {
          setError(friendlyAuthError(res.error.code, res.error.message));
          return;
        }
        router.push("/dashboard");
        return;
      }

      if (mode === "signup") {
        const res = await client.auth.signUp.email({
          email,
          password,
          name: name.trim() || email.split("@")[0],
        });
        if (res.error) {
          setError(friendlyAuthError(res.error.code, res.error.message));
          return;
        }
        router.push("/dashboard");
        return;
      }

      const res = await client.auth.requestPasswordReset({
        email,
        redirectTo: `${window.location.origin}/login`,
      });
      if (res.error) {
        setError(friendlyAuthError(res.error.code, res.error.message));
        return;
      }
      setNotice(
        "Reset link sent. On the local Amplify stack, inspect it in Mailpit."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10 sm:px-6">
      <div className="mk-chassis overflow-hidden rounded-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-[#dfdcd3] bg-[var(--chassis-bar)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#ff5f56]" />
              <span className="size-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="size-2.5 rounded-full bg-[#27c93f]" />
            </div>
            <h1 className="text-xs font-bold tracking-[0.12em] text-[#1d1e22]">
              ACCESS // LOGIN
            </h1>
          </div>

          <Link
            href="/"
            className="rounded border border-[#ccc8bc] bg-[#e4e1d8] px-2.5 py-1 text-[10px] font-bold tracking-[0.06em] text-[#26272b] transition-colors hover:bg-[#dad6cb]"
          >
            ← PUBLIC BOARD
          </Link>
        </header>

        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {/* Mode selector */}
          <div className="mk-oled flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-3">
            <span className="text-[10px] tracking-[0.08em] text-[var(--oled-phosphor)]">
              BETTER AUTH · AMPLIFY BACKEND
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "signin", label: "[F1] SIGN IN" },
                  { id: "signup", label: "[F2] SIGN UP" },
                  { id: "reset", label: "[F3] RESET" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setError(null);
                    setNotice(null);
                  }}
                  className={`cursor-pointer rounded border px-2 py-1 text-[10px] font-semibold tracking-[0.05em] transition-colors ${
                    mode === tab.id
                      ? "border-[#705926] bg-[#212016] text-[#f4b942]"
                      : "border-[#2a3830] bg-[#161c19] text-[#95b3a0] hover:border-[#3e5246]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {isHostedDemo() && (
            <div className="rounded-xl border border-[#dfcfa8] bg-[#fbf6ea] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#5e471a]">
              <div className="font-bold tracking-[0.06em] text-[#3d2d0d]">
                READ-ONLY LIVE DEMO · PUBLIC SIGN-UP DISABLED
              </div>
              <p className="mt-0.5">
                Sign-up is turned off on production so the tutorial demo stays
                clean. To test sign-up, Postgres 17, and RLS yourself, clone{" "}
                <a
                  href="https://github.com/flaviocopes/shipstatus"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#b93d08] underline underline-offset-2"
                >
                  flaviocopes/shipstatus
                </a>{" "}
                and run{" "}
                <code className="rounded bg-[#efe6cf] px-1 py-0.5 text-[10px]">
                  npm install &amp;&amp; aws amplifygen3 local run
                </code>
                .
              </p>
            </div>
          )}

          {checking ? (
            <div className="rounded-xl border border-[#d9d6cc] bg-[#f8f7f3] p-6 text-center text-xs tracking-[0.06em] text-[#6d6b63]">
              CHECKING ACTIVE SESSION...
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-3.5 rounded-xl border border-[#d9d6cc] bg-[#f8f7f3] p-4"
            >
              {mode === "signup" && (
                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="name"
                    className="text-[10px] font-bold tracking-[0.08em] text-[#66645c] uppercase"
                  >
                    Maintainer Name
                  </Label>
                  <Input
                    id="name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Flavio"
                    className="h-9 bg-white text-xs text-[#1b1c1f]"
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="email"
                  className="text-[10px] font-bold tracking-[0.08em] text-[#66645c] uppercase"
                >
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="demo@shipstatus.dev"
                  className="h-9 bg-white text-xs text-[#1b1c1f]"
                />
              </div>

              {mode !== "reset" && (
                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor="password"
                    className="text-[10px] font-bold tracking-[0.08em] text-[#66645c] uppercase"
                  >
                    Password
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete={
                      mode === "signin" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="h-9 bg-white text-xs text-[#1b1c1f]"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#e3a3ab] bg-[#fcecef] px-3 py-2 text-xs text-[#9c1f2e]"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="rounded-lg border border-[#9fd4b1] bg-[#ebf8ef] px-3 py-2 text-xs text-[#156232]"
                >
                  {notice}
                </div>
              )}

              <Button
                type="submit"
                disabled={submitting}
                className="mk-btn-orange mt-1 h-9 w-full rounded-lg text-xs font-bold tracking-[0.08em] uppercase"
              >
                {submitting
                  ? "AUTHENTICATING..."
                  : mode === "signin"
                    ? "▶ AUTHENTICATE"
                    : mode === "signup"
                      ? "▶ CREATE MAINTAINER ACCOUNT"
                      : "▶ SEND RESET EMAIL"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
