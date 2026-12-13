"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type GraphicsQuality = "high" | "balanced" | "performance";

export interface Settings {
  mouseSensitivity: number; // 0.2 – 3
  invertY: boolean;
  fov: number; // degrees
  cameraDistance: number; // third-person distance, metres
  cameraSmoothing: number; // 0 = instant, 0.95 = very smooth
  moveSpeed: number; // walking speed, m/s
  graphics: GraphicsQuality;
  showInteractionIndicators: boolean;
  avatarBody: string;
  avatarAccent: string;
  avatarSkin: string;
}

export const DEFAULT_SETTINGS: Settings = {
  mouseSensitivity: 1,
  invertY: false,
  fov: 70,
  cameraDistance: 4.5,
  cameraSmoothing: 0.85,
  moveSpeed: 3.2,
  graphics: "balanced",
  showInteractionIndicators: true,
  avatarBody: "#1c1d21",
  avatarAccent: "#d4b26a",
  avatarSkin: "#c99a78",
};

interface SettingsStore extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    { name: "vhq.settings.v1" },
  ),
);
