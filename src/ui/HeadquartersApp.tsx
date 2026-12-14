"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { startFiberPolling, useFiber } from "@/state/fiber-store";
import { npcPos } from "@/state/workforce";
import { sceneRefs } from "@/three/scene-refs";
import { player } from "@/state/player";
import { useWorld } from "@/state/world-store";
import { walkToInteract, walkToPerson } from "./actions";
import { BottomBar } from "./BottomBar";
import { LiveFeed } from "./LiveFeed";
import { Minimap } from "./Minimap";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";
import { PanelHost } from "./panels/PanelHost";
import { SideNav } from "./SideNav";
import { Toast } from "./Toast";
import { TopBar } from "./TopBar";

// The 3D scene is client-only (WebGL); the 2D interface renders immediately.
const Scene = dynamic(() => import("@/three/Scene").then((m) => m.Scene), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 grid place-items-center text-sm tracking-[0.3em] text-white/40">LOADING HEADQUARTERS</div>
  ),
});

function Crosshair() {
  const mode = useWorld((s) => s.cameraMode);
  const target = useWorld((s) => s.targetId);
  const locked = useWorld((s) => s.pointerLocked);
  const panel = useWorld((s) => s.panel);
  const noLock = useWorld((s) => s.pointerLockUnavailable);
  if (mode !== "first" || panel) return null;
  return (
    <>
      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className={`h-1.5 w-1.5 rounded-full transition-all ${target ? "scale-150 bg-gold" : "bg-white/70"}`} />
      </div>
      {!locked && (
        <div className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 rounded-full px-4 py-1.5 text-xs text-white/70 glass">
          {noLock ? "Hold the mouse button and drag to look around" : "Click to look around · Esc to release the mouse"}
        </div>
      )}
    </>
  );
}

export function HeadquartersApp() {
  useKeyboardShortcuts();

  // Read-only debug handle used by the automated browser tests.
  useEffect(() => {
    (window as unknown as { __VHQ__: unknown }).__VHQ__ = { player, world: useWorld, walkToInteract, walkToPerson, fiber: useFiber, npcCount: () => npcPos.size, meshes: () => { const out: Record<string, number> = {}; sceneRefs.scene?.traverseVisible((o) => { const m = o as unknown as { isMesh?: boolean; geometry?: { type: string } }; if (m.isMesh) { const k = (o.constructor as { name: string }).name + ":" + (m.geometry?.type ?? ""); out[k] = (out[k] ?? 0) + 1; } }); return out; }, stats: () => { const i = sceneRefs.gl?.info; return i ? { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, progs: i.programs?.length } : null; } };
    startFiberPolling();
  }, []);

  return (
    <main className="relative h-dvh w-screen select-none overflow-hidden">
      <Scene />
      <Crosshair />
      <TopBar />
      <SideNav />
      <BottomBar />
      <Minimap />
      <LiveFeed />
      <Toast />
      <PanelHost />
    </main>
  );
}
