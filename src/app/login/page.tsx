"use client";

import { useState } from "react";

export default function LoginPage() {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ passcode: code }) });
    if (res.ok) {
      window.location.replace("/");
      return;
    }
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    setError(j.error ?? "Could not sign in");
    setBusy(false);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#07070a] px-6 text-white">
      <form onSubmit={submit} className="glass w-full max-w-sm rounded-2xl p-7" data-testid="login">
        <div className="text-[11px] font-semibold tracking-[0.22em] text-gold">VIRTUAL HQ</div>
        <h1 className="mt-1 text-xl font-semibold">Enter passcode</h1>
        <p className="mt-1 text-sm text-white/50">This HQ shows live business data, so it is private.</p>
        <input
          type="password"
          autoFocus
          autoComplete="current-password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="mt-5 w-full rounded-lg border border-white/12 bg-black/40 px-3 py-2.5 text-base outline-none focus:border-gold/60"
          aria-label="Passcode"
        />
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
        <button type="submit" disabled={busy || !code} className="mt-4 w-full rounded-lg bg-gold px-3 py-2.5 font-medium text-black disabled:opacity-50">
          {busy ? "Checking…" : "Enter HQ"}
        </button>
      </form>
    </main>
  );
}
