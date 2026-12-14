"use client";

import { create } from "zustand";

export type CameraMode = "first" | "third" | "bird";

export const CAMERA_MODES: Array<{ id: CameraMode; label: string; key: string }> = [
  { id: "first", label: "First person", key: "1" },
  { id: "third", label: "Third person", key: "2" },
  { id: "bird", label: "Bird's-eye", key: "3" },
];

export type Panel =
  | { type: "workstation"; id: string }
  | { type: "department"; id: string }
  | { type: "command-center" }
  | { type: "directory" }
  | { type: "settings" }
  | { type: "controls" }
  | { type: "fiber"; ref: string; wsId: string }
  | { type: "fiber-person"; id: string }
  | null;

export interface TeleportRequest {
  x: number;
  z: number;
  yaw: number;
  /** Increments on every request so the player controller can detect new ones. */
  seq: number;
}

export interface NavGoal {
  x: number;
  z: number;
  /** Direction to face on arrival (e.g. towards a workstation). */
  yaw?: number;
  /** Interaction to open on arrival. */
  interactId?: string;
  seq: number;
}

interface WorldStore {
  cameraMode: CameraMode;
  /** Department the player is currently standing in (null = corridor). */
  currentDepartmentId: string | null;
  /** Name of where the player is standing (room, warehouse floor, outside). */
  currentPlace: string;
  /** Interactable currently targeted by proximity/aim. */
  targetId: string | null;
  /** Interactable under the mouse cursor (third-person / bird's-eye). */
  hoverId: string | null;
  panel: Panel;
  pointerLocked: boolean;
  /** True when this browser/app refused mouse capture; drag-to-look is used instead. */
  pointerLockUnavailable: boolean;
  teleport: TeleportRequest | null;
  /** Click-to-move destination; the player controller walks the character there. */
  navGoal: NavGoal | null;
  /** Bumps whenever the user performs an interaction, to trigger the avatar's gesture. */
  interactSeq: number;
  toast: { text: string; seq: number } | null;

  setCameraMode: (m: CameraMode) => void;
  cycleCamera: () => void;
  setCurrentDepartment: (id: string | null) => void;
  setCurrentPlace: (name: string) => void;
  setTarget: (id: string | null) => void;
  setHover: (id: string | null) => void;
  openPanel: (p: Panel) => void;
  closePanel: () => void;
  setPointerLocked: (v: boolean) => void;
  setPointerLockUnavailable: () => void;
  requestTeleport: (x: number, z: number, yaw: number) => void;
  navigateTo: (x: number, z: number, opts?: { yaw?: number; interactId?: string }) => void;
  cancelNav: () => void;
  bumpInteract: () => void;
  showToast: (text: string) => void;
}

let navSeq = 0;

export const useWorld = create<WorldStore>()((set, get) => ({
  cameraMode: "third",
  currentDepartmentId: null,
  currentPlace: "Main corridor",
  targetId: null,
  hoverId: null,
  panel: null,
  pointerLocked: false,
  pointerLockUnavailable: false,
  teleport: null,
  navGoal: null,
  interactSeq: 0,
  toast: null,

  setCameraMode: (cameraMode) => set({ cameraMode }),
  cycleCamera: () => {
    const order: CameraMode[] = ["first", "third", "bird"];
    const i = order.indexOf(get().cameraMode);
    set({ cameraMode: order[(i + 1) % order.length] });
  },
  setCurrentPlace: (currentPlace) => set({ currentPlace }),
  setCurrentDepartment: (currentDepartmentId) => set({ currentDepartmentId }),
  setTarget: (targetId) => set({ targetId }),
  setHover: (hoverId) => set({ hoverId }),
  openPanel: (panel) => set({ panel }),
  closePanel: () => set({ panel: null }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setPointerLockUnavailable: () => set({ pointerLockUnavailable: true }),
  requestTeleport: (x, z, yaw) => set((s) => ({ teleport: { x, z, yaw, seq: (s.teleport?.seq ?? 0) + 1 } })),
  navigateTo: (x, z, opts) => set({ navGoal: { x, z, ...opts, seq: ++navSeq } }),
  cancelNav: () => set({ navGoal: null }),
  bumpInteract: () => set((s) => ({ interactSeq: s.interactSeq + 1 })),
  showToast: (text) => set((s) => ({ toast: { text, seq: (s.toast?.seq ?? 0) + 1 } })),
}));
