"use client";

import { create } from "zustand";
import type { FiberStatus } from "@/domain/fiber";
import { buildRoster, type RosterEntry } from "@/domain/fiber-roster";
import { WORLD } from "@/domain/world";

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
  refresh: async () => {
    try {
      const res = await fetch("/api/fiber", { cache: "no-store" });
      if (res.status === 401) {
        window.location.replace("/login");
        return;
      }
      const result = (await res.json()) as FiberStatus;
      const roster = "data" in result && result.data ? buildRoster(WORLD.layout, result.data) : [];
      set({ result, roster, rosterByKey: new Map(roster.map((e) => [e.key, e])) });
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
