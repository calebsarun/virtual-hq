"use client";

import { useEffect } from "react";
import { useWorld } from "@/state/world-store";
import { openInteractable, releasePointer } from "./actions";

/** Discrete (press-once) shortcuts. Continuous movement keys are read by the render loop. */
export function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) {
        if (e.code === "Escape") t.blur();
        return;
      }
      if (e.repeat) return;
      const s = useWorld.getState();
      switch (e.code) {
        case "Escape":
          if (s.panel) s.closePanel();
          break;
        case "KeyE":
        case "Enter":
          if (!s.panel && s.targetId) openInteractable(s.targetId);
          break;
        case "Digit1":
          s.setCameraMode("first");
          break;
        case "Digit2":
          releasePointer();
          s.setCameraMode("third");
          break;
        case "Digit3":
        case "KeyM":
          releasePointer();
          s.setCameraMode("bird");
          break;
        case "KeyV": {
          releasePointer();
          s.cycleCamera();
          break;
        }
        case "KeyC":
          releasePointer();
          s.openPanel(s.panel?.type === "command-center" ? null : { type: "command-center" });
          break;
        case "KeyJ":
          releasePointer();
          s.openPanel(s.panel?.type === "directory" ? null : { type: "directory" });
          break;
        case "Slash":
          releasePointer();
          s.openPanel(s.panel?.type === "controls" ? null : { type: "controls" });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
