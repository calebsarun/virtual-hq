"use client";

import { Billboard, Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { memo, useCallback, useMemo } from "react";
import * as THREE from "three";
import { WORLD, workstationWorld, type DepartmentDef, type WorkstationDef } from "@/domain/world";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";
import { walkToInteract } from "@/ui/actions";
import { FONT_REGULAR, FONT_SEMIBOLD } from "./fonts";
import { DataConsole, useRecruiterSeat } from "./FiberWorld";
import { geometries, materials } from "./materials";

const highlightMat = new THREE.MeshBasicMaterial({ color: "#d4b26a", transparent: true, opacity: 0.85 });
const ringGeo = new THREE.RingGeometry(0.92, 1, 64);
/** Status lamp colour for a workstation with no agent assigned. */
const unassignedLamp = new THREE.MeshStandardMaterial({ color: "#55555b", emissive: "#55555b", emissiveIntensity: 0.6 });
const seatedLamp = new THREE.MeshStandardMaterial({ color: "#4ade80", emissive: "#4ade80", emissiveIntensity: 1 });

function useInteractHandlers(id: string) {
  const setHover = useWorld((s) => s.setHover);
  const onClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      // Ignore clicks that were really camera drags, and clicks while mouse-look is captured.
      if (e.delta > 5 || document.pointerLockElement) return;
      walkToInteract(id);
    },
    [id],
  );
  const onPointerOver = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      if (document.pointerLockElement) return;
      setHover(id);
      document.body.style.cursor = "pointer";
    },
    [id, setHover],
  );
  const onPointerOut = useCallback(() => {
    if (useWorld.getState().hoverId === id) setHover(null);
    document.body.style.cursor = "";
  }, [id, setHover]);
  return { onClick, onPointerOver, onPointerOut };
}

function Desk({ ws }: { ws: WorkstationDef }) {
  const seat = useRecruiterSeat(ws);
  const title = seat ? seat.value : ws.label;
  const sub = seat ? seat.caption : "NO AGENT ASSIGNED";
  const lamp = seat && !["No recruiter", "Open desk", "—"].includes(seat.value) ? seatedLamp : unassignedLamp;
  return (
    <group>
      {/* Desk top and legs */}
      <mesh geometry={geometries.box} material={materials.deskTop} position={[0, 0.74, 0]} scale={[1.8, 0.05, 0.9]} castShadow receiveShadow />
      <mesh geometry={geometries.box} material={materials.deskLeg} position={[-0.86, 0.36, 0]} scale={[0.05, 0.72, 0.8]} castShadow />
      <mesh geometry={geometries.box} material={materials.deskLeg} position={[0.86, 0.36, 0]} scale={[0.05, 0.72, 0.8]} castShadow />
      <mesh geometry={geometries.box} material={materials.deskLeg} position={[0, 0.45, -0.38]} scale={[1.7, 0.3, 0.02]} />
      {/* Monitors facing the user */}
      {[-0.42, 0.42].map((x, i) => (
        <group key={x} position={[x, 1.08, -0.28]} rotation={[0, i === 0 ? 0.12 : -0.12, 0]}>
          <mesh geometry={geometries.box} material={materials.monitorBody} scale={[0.8, 0.46, 0.03]} castShadow />
          <mesh geometry={geometries.plane} material={materials.screen} position={[0, 0, 0.016]} scale={[0.76, 0.42, 1]} />
        </group>
      ))}
      <mesh geometry={geometries.box} material={materials.deskLeg} position={[0, 0.85, -0.3]} scale={[0.06, 0.2, 0.04]} />
      {/* Screen label */}
      <Text font={FONT_SEMIBOLD} position={[-0.42, 1.16, -0.25]} rotation={[0, 0.12, 0]} fontSize={0.045} maxWidth={0.66} color="#e7e1d5" anchorX="center">
        {title}
      </Text>
      <Text font={FONT_REGULAR} position={[-0.42, 1.02, -0.25]} rotation={[0, 0.12, 0]} fontSize={0.032} maxWidth={0.7} color="#8a8780" anchorX="center">
        {sub}
      </Text>
      {/* Status lamp */}
      <mesh position={[0.78, 0.79, 0.3]} material={lamp}>
        <sphereGeometry args={[0.025, 12, 12]} />
      </mesh>
      {/* Chair */}
      <group position={[0, 0, 0.72]}>
        <mesh geometry={geometries.box} material={materials.chair} position={[0, 0.48, 0]} scale={[0.52, 0.08, 0.5]} castShadow />
        <mesh geometry={geometries.box} material={materials.chair} position={[0, 0.85, 0.24]} scale={[0.5, 0.62, 0.06]} castShadow />
        <mesh geometry={geometries.box} material={materials.deskLeg} position={[0, 0.24, 0]} scale={[0.05, 0.44, 0.05]} />
        <mesh geometry={geometries.box} material={materials.deskLeg} position={[0, 0.03, 0]} scale={[0.55, 0.03, 0.55]} />
      </group>
    </group>
  );
}

function CommandConsole() {
  return (
    <group>
      <mesh material={materials.console} position={[0, 0.5, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.6, 1.75, 1, 64]} />
      </mesh>
      <mesh material={materials.goldTrim} position={[0, 1.01, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.5, 1.56, 96]} />
      </mesh>
      <mesh material={materials.screen} position={[0, 1.02, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[1.2, 64]} />
      </mesh>
      {/* Three angled operator screens facing the entrance side */}
      {[-0.65, 0, 0.65].map((a) => (
        <group key={a} rotation={[0, a, 0]}>
          <group position={[0, 1.45, 1.25]} rotation={[-0.35, 0, 0]}>
            <mesh geometry={geometries.box} material={materials.monitorBody} scale={[0.95, 0.55, 0.04]} castShadow />
            <mesh geometry={geometries.plane} material={materials.screen} position={[0, 0, 0.021]} scale={[0.9, 0.5, 1]} />
          </group>
        </group>
      ))}
      <Text font={FONT_SEMIBOLD} position={[0, 1.5, 1.28]} rotation={[-0.35, 0, 0]} fontSize={0.07} letterSpacing={0.2} color="#d4b26a" anchorX="center">
        COMMAND CENTER
      </Text>
      <pointLight position={[0, 1.6, 0]} intensity={4} distance={6} color="#ffd38a" />
    </group>
  );
}

function DepartmentConsole({ dept }: { dept: DepartmentDef }) {
  const accent = useMemo(() => new THREE.MeshStandardMaterial({ color: dept.accent, emissive: dept.accent, emissiveIntensity: 0.8 }), [dept.accent]);
  return (
    <group>
      <mesh material={materials.console} position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.42, 1, 32]} />
      </mesh>
      <mesh material={accent} position={[0, 1.005, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.28, 0.31, 48]} />
      </mesh>
      <group position={[0, 1.22, 0.05]} rotation={[-0.5, 0, 0]}>
        <mesh geometry={geometries.box} material={materials.monitorBody} scale={[0.62, 0.4, 0.03]} />
        <mesh geometry={geometries.plane} material={materials.screen} position={[0, 0, 0.016]} scale={[0.58, 0.36, 1]} />
        <Text font={FONT_SEMIBOLD} position={[0, 0.05, 0.02]} fontSize={0.045} maxWidth={0.52} textAlign="center" color="#ece6da" anchorX="center">
          {dept.name}
        </Text>
        <Text font={FONT_REGULAR} position={[0, -0.07, 0.02]} fontSize={0.03} color={dept.accent} anchorX="center">
          DEPARTMENT CONSOLE
        </Text>
      </group>
    </group>
  );
}

const Workstation = memo(function Workstation({ dept, ws }: { dept: DepartmentDef; ws: WorkstationDef }) {
  const p = workstationWorld(dept, ws);
  const handlers = useInteractHandlers(ws.id);
  const highlighted = useWorld((s) => s.targetId === ws.id || s.hoverId === ws.id);
  const indicators = useSettings((s) => s.showInteractionIndicators);
  const ringR = ws.kind === "command-console" ? 2.2 : ws.kind === "desk" || ws.kind === "data-console" ? 1.15 : 0.7;
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, p.rotation, 0]} {...handlers}>
      {ws.kind === "desk" && <Desk ws={ws} />}
      {ws.kind === "command-console" && <CommandConsole />}
      {ws.kind === "department-console" && <DepartmentConsole dept={dept} />}
      {ws.kind === "data-console" && <DataConsole ws={ws} />}
      {highlighted && indicators && (
        <>
          <mesh geometry={ringGeo} material={highlightMat} rotation-x={-Math.PI / 2} position-y={0.02} scale={ringR} />
          <Billboard position={[0, ws.kind === "command-console" ? 2.6 : ws.kind === "data-console" ? 2.35 : 1.75, 0]}>
            <Text font={FONT_SEMIBOLD} fontSize={0.13} color="#f6f0e3" outlineWidth={0.006} outlineColor="#000" anchorX="center">
              {ws.label}
            </Text>
          </Billboard>
        </>
      )}
    </group>
  );
});

export function Workstations() {
  return (
    <>
      {WORLD.layout.departments.flatMap((dept) => dept.workstations.map((ws) => <Workstation key={ws.id} dept={dept} ws={ws} />))}
    </>
  );
}
