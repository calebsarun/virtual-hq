"use client";

import { create } from "zustand";
import type { FiberStatus } from "@/domain/fiber";

const POLL_MS = 60_000;

interface FiberStore {
  result: FiberStatus | { status: "loading" };
  /** Person under the mouse in the pipeline lanes. */
  hoverPersonId: string | null;
  refresh: () => Promise<void>;
  setHoverPerson: (id: string | null) => void;
}

export const useFiber = create<FiberStore>((set) => ({
  result: { status: "loading" },
  hoverPersonId: null,
  refresh: async () => {
    try {
      const res = await fetch("/api/fiber", { cache: "no-store" });
      if (res.status === 401) {
        window.location.replace("/login");
        return;
      }
      set({ result: (await res.json()) as FiberStatus });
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
