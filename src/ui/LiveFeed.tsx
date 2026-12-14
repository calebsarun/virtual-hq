"use client";

import { useEffect, useState } from "react";
import type { ActivityEvent, ActivityKind } from "@/domain/fiber-activity";
import { useFiber } from "@/state/fiber-store";
import { useWorld } from "@/state/world-store";
import { locatePerson } from "./actions";

const ICON: Record<ActivityKind, string> = { sale: "💰", first_sale: "🎉", cancel: "↩︎", stage: "➜", join: "👋", call: "📞" };

function stamp(e: ActivityEvent) {
  if (e.at.length <= 10) return "Today";
  const t = new Date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  return e.noticed ? `Seen ${t}` : t;
}

/** Live activity from the fiber dashboard: today's records plus changes seen while the HQ is open. */
export function LiveFeed() {
  const activity = useFiber((s) => s.activity);
  const unseen = useFiber((s) => s.unseen);
  const connected = useFiber((s) => s.result.status === "connected");
  const panel = useWorld((s) => s.panel);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && unseen) useFiber.getState().markSeen();
  }, [open, unseen]);
  if (panel && open) return null;

  return (
    <div className="pointer-events-auto absolute bottom-[4.5rem] left-3 hidden w-72 sm:block" data-testid="live-feed">
      {open && (
        <div className="mb-2 max-h-72 overflow-y-auto rounded-xl p-2 glass">
          <div className="px-2 pb-1.5 pt-1 text-[10px] uppercase tracking-[0.2em] text-white/40">Fiber · today and since you opened</div>
          {activity.length === 0 && <div className="px-2 py-2 text-xs text-white/50">Nothing yet today. New sales, calls and stage moves show up here within a minute.</div>}
          {activity.map((e) => (
            <button
              key={e.id}
              type="button"
              disabled={!e.key}
              onClick={() => e.key && locatePerson(e.key)}
              className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/5 disabled:hover:bg-transparent"
              title={e.key ? "Locate in the world" : undefined}
            >
              <span className="w-4 shrink-0 text-center">{ICON[e.kind]}</span>
              <span className="flex-1 text-white/80">{e.text}</span>
              <span className="shrink-0 text-white/35">{stamp(e)}</span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs text-white/70 glass hover:text-white"
        data-testid="live-feed-toggle"
      >
        <span className={`h-2 w-2 rounded-full ${connected ? "animate-pulse bg-emerald-400" : "bg-white/30"}`} />
        Live activity
        {unseen > 0 && <span className="rounded-full bg-gold px-1.5 text-[10px] font-semibold text-ink">{unseen}</span>}
        <span className="text-white/35">{open ? "▾" : "▸"}</span>
      </button>
    </div>
  );
}
