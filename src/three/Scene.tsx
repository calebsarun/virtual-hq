"use client";

import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { PerformanceMonitor } from "@react-three/drei";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { input, installInput } from "@/lib/input";
import { birdView, player } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";
import { openInteractable } from "@/ui/actions";
import { Avatar } from "./Avatar";
import { sceneRefs } from "./scene-refs";
import { Building } from "./Building";
import { PALETTE } from "./materials";
import { PlayerController, standPointFor } from "./PlayerController";
import { Sky } from "./Sky";
import { Effects, StudioEnvironment } from "./Effects";
import { NavMarker } from "./NavMarker";
import { Props } from "./Props";
import { Landscape } from "./Landscape";
import { Celebrations } from "./Celebrations";
import { FiberWorld } from "./FiberWorld";
import { Workforce } from "./Workforce";
import { Workstations } from "./Workstations";

const QUALITY = {
  // Sharpness is capped at 1.5x: on Retina screens 2x draws ~1.8x the pixels for little visible gain.
  high: { dpr: [1, 1.5] as [number, number], shadows: true, shadowMap: 4096 },
  balanced: { dpr: [1, 1.25] as [number, number], shadows: true, shadowMap: 2048 },
  performance: { dpr: [1, 1] as [number, number], shadows: false, shadowMap: 512 },
};

/** Clicking the floor (third person or map) walks the character there. */
function TravelCatcher() {
  const onClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    const s = useWorld.getState();
    if (s.cameraMode === "first" || e.delta > 5 || s.panel) return;
    const p = standPointFor(e.point.x, e.point.z);
    if (!p) {
      s.showToast("Can't get there");
      return;
    }
    s.navigateTo(p.x, p.z);
  }, []);
  // Invisible plane just above the floor so clicks between furniture register.
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, -3]} onClick={onClick} visible={false}>
      <planeGeometry args={[80, 46]} />
    </mesh>
  );
}

function Lights({ shadows, mapSize }: { shadows: boolean; mapSize: number }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const scene = useThree((st) => st.scene);
  // The sun aims at the middle of the campus; its target must live in the scene to count.
  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(34, 0, -3);
    scene.add(l.target);
    return () => {
      scene.remove(l.target);
    };
  }, [scene]);
  return (
    <>
      <ambientLight intensity={0.75} color="#e4e2dc" />
      <hemisphereLight args={["#d8dce4", "#2a2218", 1.1]} />
      <directionalLight
        ref={sun}
        position={[70, 40, 40]}
        intensity={2.4}
        color="#ffdcb0"
        castShadow={shadows}
        shadow-mapSize={[mapSize, mapSize]}
        shadow-camera-left={-85}
        shadow-camera-right={85}
        shadow-camera-top={45}
        shadow-camera-bottom={-45}
        shadow-camera-near={1}
        shadow-camera-far={180}
        shadow-bias={-0.0004}
      />
    </>
  );
}

/** Re-draws the (static) shadow map a few times while the world loads, then never again. */
function ShadowBaker() {
  const gl = useThree((st) => st.gl);
  useEffect(() => {
    const ids = [100, 1000, 3000, 6000].map((ms) =>
      setTimeout(() => {
        gl.shadowMap.needsUpdate = true;
      }, ms),
    );
    // Walls cut away in bird's-eye, so re-draw shadows when the view changes.
    const unsub = useWorld.subscribe((st, prev) => {
      if (st.cameraMode !== prev.cameraMode) setTimeout(() => (gl.shadowMap.needsUpdate = true), 50);
    });
    return () => {
      ids.forEach(clearTimeout);
      unsub();
    };
  }, [gl]);
  return null;
}

/**
 * Watches the frame rate. If it stays low, first lowers sharpness, then steps the graphics
 * preset down once (and says so). Never raises it on its own, so it can't flip-flop.
 */
function AutoQuality() {
  const setDpr = useThree((st) => st.setDpr);
  const dpr = useThree((st) => st.viewport.dpr);
  if (typeof localStorage !== "undefined" && localStorage.getItem("vhq.noAutoQuality")) return null;
  return (
    <PerformanceMonitor
      ms={500}
      iterations={6}
      bounds={() => [38, 200]}
      flipflops={2}
      onDecline={() => {
        if (dpr > 1.01) {
          setDpr(1);
          return;
        }
        const s = useSettings.getState();
        if (s.graphics === "high") s.set("graphics", "balanced");
        else if (s.graphics === "balanced") s.set("graphics", "performance");
        else return;
        useWorld.getState().showToast("Graphics lowered automatically to keep things smooth (Settings to change)");
      }}
    />
  );
}

/**
 * When nobody has touched the mouse or keyboard for a while (and the character isn't walking
 * a route), draw at 30 frames a second instead of the screen's full rate: the world still
 * moves, at about half the CPU/GPU cost.
 */
function IdleThrottle({ active }: { active: boolean }) {
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => invalidate(), 1000 / 30);
    return () => clearInterval(id);
  }, [active, invalidate]);
  return null;
}

function useIdle(ms = 15000) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let last = performance.now();
    const poke = () => {
      last = performance.now();
      setIdle(false);
    };
    const evs = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, poke, { passive: true }));
    const id = setInterval(() => {
      const walking = !!useWorld.getState().navGoal && player.speed > 0.05;
      if (walking) last = performance.now();
      setIdle(performance.now() - last > ms);
    }, 1000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, poke));
      clearInterval(id);
    };
  }, [ms]);
  return idle;
}

/** Stops redrawing while the app is in the background, so it doesn't use battery. */
function useBackgroundPause() {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(t);
      if (document.hidden || !document.hasFocus()) t = setTimeout(() => setPaused(true), 4000);
      else setPaused(false);
    };
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return paused;
}

export function Scene() {
  const graphics = useSettings((s) => s.graphics);
  const paused = useBackgroundPause();
  const idle = useIdle();
  const q = QUALITY[graphics];
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => installInput(), []);

  // Pointer: lock for first-person mouse-look, drag to orbit (third person) or pan (bird's-eye).
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // Last pointer position, so drag-to-look works even where movementX is unreliable
    // (some WebKit app wrappers report 0 for pointer events).
    let last: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY };
      const s = useWorld.getState();
      if (s.panel) return;
      if (document.pointerLockElement && e.button === 0 && s.targetId) {
        openInteractable(s.targetId);
        return;
      }
      if (s.cameraMode === "first" && e.button === 0 && !s.pointerLockUnavailable && !document.pointerLockElement) {
        const canvas = el.querySelector("canvas");
        try {
          const p = canvas?.requestPointerLock?.() as unknown as Promise<void> | undefined;
          p?.catch?.(() => useWorld.getState().setPointerLockUnavailable());
        } catch {
          s.setPointerLockUnavailable();
        }
      }
    };
    const onMove = (e: PointerEvent) => {
      const s = useWorld.getState();
      if (document.pointerLockElement) {
        input.addMouse(e.movementX, e.movementY);
        return;
      }
      const dx = last ? e.clientX - last.x : 0;
      const dy = last ? e.clientY - last.y : 0;
      last = { x: e.clientX, y: e.clientY };
      if (!(e.buttons & 3) || s.panel) return;
      if (s.cameraMode === "bird") {
        const k = birdView.height * 0.0016;
        birdView.x -= dx * k;
        birdView.z -= dy * k;
      } else {
        input.addMouse(dx, dy);
      }
    };
    const onLockError = () => useWorld.getState().setPointerLockUnavailable();
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      input.addWheel(e.deltaY);
    };
    const onLock = () => useWorld.getState().setPointerLocked(!!document.pointerLockElement);
    const noMenu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("contextmenu", noMenu);
    document.addEventListener("pointerlockchange", onLock);
    document.addEventListener("pointerlockerror", onLockError);
    return () => {
      document.removeEventListener("pointerlockerror", onLockError);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("contextmenu", noMenu);
      document.removeEventListener("pointerlockchange", onLock);
    };
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0" data-testid="world">
      <Canvas
        key={graphics}
        shadows={q.shadows}
        dpr={q.dpr}
        frameloop={paused || idle ? "demand" : "always"}
        camera={{ fov: useSettings.getState().fov, near: 0.05, far: 700, position: [0, 6, 10] }}
        gl={{ antialias: graphics === "performance", powerPreference: "high-performance" }}
        onCreated={({ gl, scene }) => {
          sceneRefs.scene = scene;
          gl.toneMappingExposure = 1.25;
          // Shadows are drawn once (and again when asked), not every frame. People and the
          // avatar use soft blob shadows instead, so nothing that moves needs a shadow pass.
          gl.shadowMap.autoUpdate = false;
          sceneRefs.gl = gl;
        }}
        onPointerMissed={() => useWorld.getState().setHover(null)}
      >
        <color attach="background" args={[PALETTE.background]} />
        <fog attach="fog" args={["#8a7a66", 70, 260]} />
        <Sky />
        <Lights shadows={q.shadows} mapSize={q.shadowMap} />
        <ShadowBaker />
        <IdleThrottle active={idle && !paused} />
        {!idle && !paused && <AutoQuality />}
        <Suspense fallback={null}>
          {graphics !== "performance" && <StudioEnvironment />}
          <Building />
          <Workstations />
          <FiberWorld />
          <Workforce />
          <Celebrations />
          <Props />
          <Landscape />
        </Suspense>
        <NavMarker />
        <Avatar />
        <TravelCatcher />
        <PlayerController />
        <Effects quality={graphics} />
      </Canvas>
    </div>
  );
}
