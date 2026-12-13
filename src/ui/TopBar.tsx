"use client";

import { useEffect, useState } from "react";
import { WORLD } from "@/domain/world";
import { useWorld } from "@/state/world-store";
import { releasePointer } from "./actions";
import { Icon } from "./Icon";

type Health = { status: string; services: Record<string, string> } | null;

function useHealth() {
  const [health, setHealth] = useState<Health>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/health")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((h) => alive && (setHealth(h), setError(false)))
        .catch(() => alive && setError(true));
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return { health, error };
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{now ? now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}</span>;
}

export function TopBar() {
  const deptId = useWorld((s) => s.currentDepartmentId);
  const openPanel = useWorld((s) => s.openPanel);
  const dept = WORLD.layout.departments.find((d) => d.id === deptId);
  const { health, error } = useHealth();
  const online = !!health && !error;

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
      <div className="pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-2.5 glass">
        <div className="h-2 w-2 rotate-45 bg-gold" />
        <span className="text-sm font-semibold tracking-[0.2em]">{WORLD.layout.name.toUpperCase()}</span>
        <span className="h-4 w-px bg-white/15" />
        <span className="text-sm text-white/70" data-testid="current-location">
          {dept ? dept.name : "Main corridor"}
        </span>
      </div>

      <div className="pointer-events-auto flex items-center gap-1 rounded-xl px-2 py-1.5 text-sm glass">
        <button
          type="button"
          onClick={() => {
            releasePointer();
            openPanel({ type: "command-center" });
          }}
          title={online ? "Web server online. Database and AI not connected yet (see Command Center)." : "Cannot reach the server"}
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-white/70 hover:bg-white/5"
        >
          <span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-400" : error ? "bg-red-400" : "bg-white/30"}`} />
          <span className="hidden sm:inline">{online ? "Online" : error ? "Offline" : "Checking"}</span>
        </button>
        <span className="px-2.5 text-white/70">
          <Clock />
        </span>
        <button
          type="button"
          aria-label="Settings"
          onClick={() => {
            releasePointer();
            openPanel({ type: "settings" });
          }}
          className="rounded-lg p-2 text-white/70 hover:bg-white/5 hover:text-white"
        >
          <Icon name="settings" />
        </button>
      </div>
    </header>
  );
}
