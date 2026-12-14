"use client";

import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { Suspense, useCallback, useEffect, useRef } from "react";
import { input, installInput } from "@/lib/input";
import { birdView } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";
import { openInteractable } from "@/ui/actions";
import { Avatar } from "./Avatar";
import { Building } from "./Building";
import { PALETTE } from "./materials";
import { PlayerController, standPointFor } from "./PlayerController";
import { Sky } from "./Sky";
import { Effects, StudioEnvironment } from "./Effects";
import { NavMarker } from "./NavMarker";
import { Props } from "./Props";
import { Landscape } from "./Landscape";
import { FiberWorld } from "./FiberWorld";
import { Workforce } from "./Workforce";
import { Workstations } from "./Workstations";

const QUALITY = {
  high: { dpr: [1, 2] as [number, number], shadows: true, shadowMap: 2048 },
  balanced: { dpr: [1, 1.5] as [number, number], shadows: true, shadowMap: 1024 },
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

export function Scene() {
  const graphics = useSettings((s) => s.graphics);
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
        shadows={q.shadows ? "soft" : false}
        dpr={q.dpr}
        camera={{ fov: useSettings.getState().fov, near: 0.05, far: 700, position: [0, 6, 10] }}
        gl={{ antialias: graphics !== "performance", powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.25;
        }}
        onPointerMissed={() => useWorld.getState().setHover(null)}
      >
        <color attach="background" args={[PALETTE.background]} />
        <fog attach="fog" args={["#8a7a66", 70, 260]} />
        <Sky />
        <Lights shadows={q.shadows} mapSize={q.shadowMap} />
        <Suspense fallback={null}>
          {graphics !== "performance" && <StudioEnvironment />}
          <Building />
          <Workstations />
          <FiberWorld />
          <Workforce />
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
