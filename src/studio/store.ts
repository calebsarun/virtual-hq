"use client";

import { create } from "zustand";
import { normalizeTimeline, timelineDuration } from "@/domain/studio/timeline";
import type { Timeline } from "@/domain/studio/types";
import { ApiError, get, patch, put, type AssetV, type ProjectBundle, type StudioState } from "./api";

export type Tab = "edit" | "references" | "styles" | "footage" | "queue" | "export" | "team";
export type LibrarySection =
  | "projects:all"
  | "projects:active"
  | "projects:recent"
  | "projects:archived"
  | "media:reference"
  | "media:footage"
  | "media:generated"
  | "media:export"
  | "media:audio"
  | "media:brand"
  | "styles:saved"
  | "styles:prompts";

interface Preview {
  versionId: string;
  label: string;
  timeline: Timeline;
  saved: Timeline;
}

interface S {
  state: StudioState | null;
  bundle: ProjectBundle | null;
  assets: AssetV[]; // every non-archived asset in the library
  projectId: string | null;
  tab: Tab;
  section: LibrarySection;
  // editor
  timeline: Timeline | null;
  revision: number;
  undo: Timeline[];
  redo: Timeline[];
  playhead: number;
  playing: boolean;
  rate: number;
  zoom: number; // px per second
  selection: string[];
  selectedTrack: string | null;
  snap: boolean;
  ripple: boolean;
  tool: "select" | "blade";
  saveState: "saved" | "dirty" | "saving" | "error" | "conflict";
  saveError: string | null;
  savedAt: string | null;
  preview: Preview | null;
  rightPanel: "director" | "inspector";
  compare: "off" | "split" | "reference";
  compareRef: string | null;
  bypassGrade: boolean;
  focusAsset: string | null; // asset to open in a vault screen
  focusStyle: string | null; // style to open in the Prompt Vault
  toast: { text: string; tone: "info" | "error" } | null;
  planOpen: boolean; // the "Free plan: what paying unlocks" panel
  // actions
  loadState: () => Promise<void>;
  loadAssets: () => Promise<void>;
  openProject: (id: string) => Promise<void>;
  refreshProject: () => Promise<void>;
  setTab: (t: Tab) => void;
  setSection: (s: LibrarySection) => void;
  apply: (fn: (tl: Timeline) => Timeline, label?: string) => boolean;
  doUndo: () => void;
  doRedo: () => void;
  setPlayhead: (t: number) => void;
  setPlaying: (p: boolean) => void;
  select: (ids: string[]) => void;
  flash: (text: string, tone?: "info" | "error") => void;
  enterPreview: (p: Omit<Preview, "saved">) => void;
  exitPreview: () => void;
  set: (p: Partial<S>) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let uiTimer: ReturnType<typeof setTimeout> | null = null;

export const useStudio = create<S>((set, get_) => ({
  state: null,
  bundle: null,
  assets: [],
  projectId: null,
  tab: "edit",
  section: "media:footage",
  timeline: null,
  revision: 0,
  undo: [],
  redo: [],
  playhead: 0,
  playing: false,
  rate: 1,
  zoom: 60,
  selection: [],
  selectedTrack: null,
  snap: true,
  ripple: false,
  tool: "select",
  saveState: "saved",
  saveError: null,
  savedAt: null,
  preview: null,
  rightPanel: "director",
  compare: "off",
  compareRef: null,
  bypassGrade: false,
  focusAsset: null,
  focusStyle: null,
  toast: null,
  planOpen: false,

  set: (p) => set(p),

  loadState: async () => {
    const state = await get<StudioState>("/api/studio/state");
    set({ state });
  },

  loadAssets: async () => {
    const r = await get<{ assets: AssetV[] }>("/api/studio/assets");
    set({ assets: r.assets });
  },

  openProject: async (id) => {
    await flushSave();
    const bundle = await get<ProjectBundle>(`/api/studio/projects/${id}`);
    const ui = bundle.project.ui;
    set({
      bundle,
      projectId: id,
      timeline: bundle.timeline,
      revision: bundle.revision,
      savedAt: bundle.savedAt,
      undo: [],
      redo: [],
      selection: ui?.selected ?? [],
      playhead: Math.min(ui?.playhead ?? 0, timelineDuration(bundle.timeline)),
      zoom: ui?.zoom ?? 60,
      tab: (ui?.tab as Tab) ?? "edit",
      playing: false,
      preview: null,
      saveState: "saved",
    });
    try {
      localStorage.setItem("studio:lastProject", id);
    } catch {
      /* private mode */
    }
  },

  refreshProject: async () => {
    const id = get_().projectId;
    if (!id) return;
    const bundle = await get<ProjectBundle>(`/api/studio/projects/${id}`);
    if (get_().projectId !== id) return;
    const s = get_();
    // pick up server-side timeline changes (approved proposals) only when there are no local edits pending
    const take = s.saveState === "saved" && !s.preview && bundle.revision !== s.revision;
    set({ bundle, ...(take ? { timeline: bundle.timeline, revision: bundle.revision, savedAt: bundle.savedAt } : {}) });
  },

  setTab: (tab) => {
    set({ tab });
    persistUi();
  },
  setSection: (section) => set({ section }),

  apply: (fn) => {
    const s = get_();
    if (!s.timeline) return false;
    if (s.preview) {
      s.flash("You are previewing a proposal. Approve it or exit the preview to edit.", "error");
      return false;
    }
    try {
      const next = normalizeTimeline(fn(s.timeline));
      if (next === s.timeline) return false;
      set({ timeline: next, undo: [...s.undo.slice(-199), s.timeline], redo: [], saveState: "dirty" });
      scheduleSave();
      return true;
    } catch (e) {
      s.flash((e as Error).message, "error");
      return false;
    }
  },

  doUndo: () => {
    const s = get_();
    if (!s.undo.length || !s.timeline || s.preview) return;
    const prev = s.undo[s.undo.length - 1];
    set({ timeline: prev, undo: s.undo.slice(0, -1), redo: [...s.redo, s.timeline], saveState: "dirty" });
    scheduleSave();
  },
  doRedo: () => {
    const s = get_();
    if (!s.redo.length || !s.timeline || s.preview) return;
    const next = s.redo[s.redo.length - 1];
    set({ timeline: next, redo: s.redo.slice(0, -1), undo: [...s.undo, s.timeline], saveState: "dirty" });
    scheduleSave();
  },

  setPlayhead: (t) => {
    const tl = get_().timeline;
    const max = tl ? Math.max(timelineDuration(tl), 0) : 0;
    set({ playhead: Math.max(0, Math.min(max, t)) });
    persistUi();
  },
  setPlaying: (p) => set({ playing: p }),
  select: (ids) => {
    set({ selection: ids, ...(ids.length ? { rightPanel: "inspector" as const } : {}) });
    persistUi();
  },
  flash: (text, tone = "info") => {
    set({ toast: { text, tone } });
    setTimeout(() => {
      if (get_().toast?.text === text) set({ toast: null });
    }, 4200);
  },

  enterPreview: (p) => {
    const s = get_();
    if (!s.timeline) return;
    set({ preview: { ...p, saved: s.preview?.saved ?? s.timeline }, timeline: p.timeline, playhead: 0, playing: false, selection: [] });
  },
  exitPreview: () => {
    const s = get_();
    if (!s.preview) return;
    set({ timeline: s.preview.saved, preview: null, playing: false });
  },
}));

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushSave(), 700);
}

export async function flushSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const s = useStudio.getState();
  if (!s.projectId || !s.timeline || s.preview || (s.saveState !== "dirty" && s.saveState !== "error")) return;
  const tl = s.timeline;
  useStudio.setState({ saveState: "saving" });
  try {
    const r = await put<{ revision: number; savedAt: string }>(`/api/studio/projects/${s.projectId}/timeline`, { timeline: tl, revision: s.revision });
    const now = useStudio.getState();
    useStudio.setState({ revision: r.revision, savedAt: r.savedAt, saveState: now.timeline === tl ? "saved" : "dirty", saveError: null });
    if (now.timeline !== tl) scheduleSave();
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) useStudio.setState({ saveState: "conflict", saveError: "This project was changed in another window. Reload to get the latest." });
    else {
      useStudio.setState({ saveState: "error", saveError: (e as Error).message });
      setTimeout(() => void flushSave(), 4000);
    }
  }
}

/** Remember where the user was (playhead, zoom, tab, selection) so the project reopens there. */
function persistUi() {
  if (uiTimer) clearTimeout(uiTimer);
  uiTimer = setTimeout(() => {
    const s = useStudio.getState();
    if (!s.projectId) return;
    void patch(`/api/studio/projects/${s.projectId}`, { ui: { playhead: s.playhead, zoom: s.zoom, tab: s.tab, selected: s.selection } }).catch(() => {});
  }, 1500);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    const s = useStudio.getState().saveState;
    if (s === "dirty" || s === "saving") {
      void flushSave();
      e.preventDefault();
    }
  });
}
