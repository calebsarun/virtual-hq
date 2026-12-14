"use client";

import { create } from "zustand";
import type { FiberStatus } from "@/domain/fiber";
import { buildRoster, type RosterEntry } from "@/domain/fiber-roster";
import { WORLD } from "@/domain/world";
import { diffFeeds, mergeActivity, todaysActivity, type ActivityEvent } from "@/domain/fiber-activity";
import { useWorld } from "./world-store";

const POLL_MS = 60_000;

interface FiberStore {
  result: FiberStatus | { status: "loading" };
  /** Everyone in the feed, placed in the world (rebuilt on every refresh). */
  roster: RosterEntry[];
  rosterByKey: Map<string, RosterEntry>;
  /** Character highlighted by "Locate" (with a beacon), and when the highlight ends. */
  highlight: { key: string; until: number } | null;
  locate: (key: string) => void;
  /** Person under the mouse in the pipeline lanes. */
  hoverPersonId: string | null;
  /** Live activity feed: today's records plus changes seen while open, newest first. */
  activity: ActivityEvent[];
  /** People celebrating a sale right now (roster key -> until timestamp). */
  celebrate: Record<string, number>;
  /** Unseen activity count (cleared when the feed is opened). */
  unseen: number;
  markSeen: () => void;
  refresh: () => Promise<void>;
  setHoverPerson: (id: string | null) => void;
  setHoverPersonId: (id: string | null) => void;
}

export const useFiber = create<FiberStore>((set) => ({
  result: { status: "loading" },
  roster: [],
  rosterByKey: new Map(),
  highlight: null,
  locate: (key) => set({ highlight: { key, until: Date.now() + 12_000 } }),
  hoverPersonId: null,
  activity: [],
  celebrate: {},
  unseen: 0,
  markSeen: () => set({ unseen: 0 }),
  refresh: async () => {
    try {
      const res = await fetch("/api/fiber", { cache: "no-store" });
      if (res.status === 401) {
        window.location.replace("/login");
        return;
      }
      const result = (await res.json()) as FiberStatus;
      const roster = "data" in result && result.data ? buildRoster(WORLD.layout, result.data) : [];
      const prev = useFiber.getState().result;
      const prevData = "data" in prev ? prev.data : undefined;
      const next = "data" in result ? result.data : undefined;
      let { activity, celebrate, unseen } = useFiber.getState();
      if (next) {
        const now = Date.now();
        const fresh = prevData ? diffFeeds(prevData, next, now) : todaysActivity(next, now);
        activity = mergeActivity(activity, fresh);
        if (prevData && fresh.length) {
          unseen += fresh.length;
          celebrate = Object.fromEntries(Object.entries(celebrate).filter(([, t]) => t > now));
          for (const e of fresh) if ((e.kind === "sale" || e.kind === "first_sale") && e.key) celebrate[e.key] = now + 30_000;
          const sale = fresh.find((e) => e.kind === "sale" || e.kind === "first_sale");
          useWorld.getState().showToast(sale ? `🎉 ${sale.text}` : fresh[0].text);
        }
      }
      set({ result, roster, rosterByKey: new Map(roster.map((e) => [e.key, e])), activity, celebrate, unseen });
    } catch {
      set((s) => ({
        result:
          s.result.status === "connected"
            ? { status: "error", error: "Can't reach the HQ server", fetchedAt: s.result.fetchedAt, data: s.result.data }
            : { status: "error", error: "Can't reach the HQ server" },
      }));
    }
  },
  setHoverPerson: (id) => set({ hoverPersonId: id }),
  setHoverPersonId: (id) => set({ hoverPersonId: id }),
}));

/** The latest data we have, even if the most recent refresh failed. */
export function useFiberData() {
  return useFiber((s) => ("data" in s.result ? s.result.data : undefined));
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Starts polling once; refreshes every minute and when the window regains focus. */
export function startFiberPolling() {
  if (timer || typeof window === "undefined") return;
  void useFiber.getState().refresh();
  timer = setInterval(() => void useFiber.getState().refresh(), POLL_MS);
  window.addEventListener("focus", () => void useFiber.getState().refresh());
}
