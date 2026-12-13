"use client";

import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useRef } from "react";
import { input, installInput } from "@/lib/input";
import { birdView, player } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";
import { Avatar } from "./Avatar";
import { Building } from "./Building";
import { PALETTE } from "./materials";
import { PlayerController, canStandAt } from "./PlayerController";
import { Sky } from "./Sky";
import { Workstations } from "./Workstations";

const QUALITY = {
  high: { dpr: [1, 2] as [number, number], shadows: true, shadowMap: 2048 },
  balanced: { dpr: [1, 1.5] as [number, number], shadows: true, shadowMap: 1024 },
  performance: { dpr: [1, 1] as [number, number], shadows: false, shadowMap: 512 },
};

/** Floor click in bird's-eye mode moves the character to that spot. */
function TravelCatcher() {
  const onClick = useCallback((e: ThreeEvent<MouseEvent>) => {
    const s = useWorld.getState();
    if (s.cameraMode !== "bird" || e.delta > 5) return;
    const { x, z } = e.point;
    if (!canStandAt(x, z)) {
      s.showToast("Can't stand there");
      return;
    }
    s.requestTeleport(x, z, player.yaw);
  }, []);
  // Invisible plane just above the floor so clicks between furniture register.
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, -3]} onClick={onClick} visible={false}>
      <planeGeometry args={[80, 46]} />
    </mesh>
  );
}

function Lights({ shadows, mapSize }: { shadows: boolean; mapSize: number }) {
  return (
    <>
      <ambientLight intensity={0.75} color="#e4e2dc" />
      <hemisphereLight args={["#d8dce4", "#2a2218", 1.1]} />
      <directionalLight
        position={[22, 38, 14]}
        intensity={1.8}
        color="#fff1dc"
        castShadow={shadows}
        shadow-mapSize={[mapSize, mapSize]}
        shadow-camera-left={-45}
        shadow-camera-right={45}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-near={1}
        shadow-camera-far={100}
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
    const onDown = (e: PointerEvent) => {
      const s = useWorld.getState();
      if (s.panel) return;
      if (s.cameraMode === "first" && e.button === 0) {
        const canvas = el.querySelector("canvas");
        // requestPointerLock returns a promise in modern browsers; ignore rejections (e.g. headless).
        const p = canvas?.requestPointerLock?.() as unknown as Promise<void> | undefined;
        p?.catch?.(() => {});
      }
    };
    const onMove = (e: PointerEvent) => {
      const s = useWorld.getState();
      if (document.pointerLockElement) {
        input.addMouse(e.movementX, e.movementY);
      } else if (e.buttons & 3) {
        if (s.cameraMode === "bird") {
          const k = birdView.height * 0.0016;
          birdView.x -= e.movementX * k;
          birdView.z -= e.movementY * k;
        } else {
          input.addMouse(e.movementX, e.movementY);
        }
      }
    };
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
    return () => {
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
        <fog attach="fog" args={[PALETTE.background, 40, 190]} />
        <Sky />
        <Lights shadows={q.shadows} mapSize={q.shadowMap} />
        <Suspense fallback={null}>
          <Building />
          <Workstations />
        </Suspense>
        <Avatar />
        <TravelCatcher />
        <PlayerController />
      </Canvas>
    </div>
  );
}
