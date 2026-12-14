"use client";

import { Billboard, Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { player } from "@/state/player";
import { useFiberData } from "@/state/fiber-store";
import * as THREE from "three";
import { WORLD, workstationWorld, type DepartmentDef, type WorkstationDef } from "@/domain/world";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";
import { walkToInteract } from "@/ui/actions";
import { FONT_REGULAR, FONT_SEMIBOLD } from "./fonts";
import { DataConsole, headline, useRecruiterSeat } from "./FiberWorld";
import { geometries, materials } from "./materials";

const highlightMat = new THREE.MeshBasicMaterial({ color: "#d4b26a", transparent: true, opacity: 0.85 });
const ringGeo = new THREE.RingGeometry(0.92, 1, 64);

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

// ---------- Desks: drawn as a handful of instanced batches for the whole campus ----------

const hitMat = new THREE.MeshBasicMaterial({ visible: false });
const lampGeo = new THREE.SphereGeometry(0.025, 8, 8);
const lampMat = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.25 });

/** Desk parts in desk-local space: [material, geometry, x, y, z, rotY, sx, sy, sz]. */
type Part = [keyof typeof materials, "box" | "plane", number, number, number, number, number, number, number];
const DESK_PARTS: Part[] = [
  ["deskTop", "box", 0, 0.74, 0, 0, 1.8, 0.05, 0.9],
  ["deskLeg", "box", -0.86, 0.36, 0, 0, 0.05, 0.72, 0.8],
  ["deskLeg", "box", 0.86, 0.36, 0, 0, 0.05, 0.72, 0.8],
  ["deskLeg", "box", 0, 0.45, -0.38, 0, 1.7, 0.3, 0.02],
  ["monitorBody", "box", -0.42, 1.08, -0.28, 0.12, 0.8, 0.46, 0.03],
  ["monitorBody", "box", 0.42, 1.08, -0.28, -0.12, 0.8, 0.46, 0.03],
  ["screen", "plane", -0.42 + Math.sin(0.12) * 0.016, 1.08, -0.28 + Math.cos(0.12) * 0.016, 0.12, 0.76, 0.42, 1],
  ["screen", "plane", 0.42 - Math.sin(0.12) * 0.016, 1.08, -0.28 + Math.cos(0.12) * 0.016, -0.12, 0.76, 0.42, 1],
  ["deskLeg", "box", 0, 0.85, -0.3, 0, 0.06, 0.2, 0.04],
  ["chair", "box", 0, 0.48, 0.72, 0, 0.52, 0.08, 0.5],
  ["chair", "box", 0, 0.85, 0.96, 0, 0.5, 0.62, 0.06],
  ["deskLeg", "box", 0, 0.24, 0.72, 0, 0.05, 0.44, 0.05],
  ["deskLeg", "box", 0, 0.03, 0.72, 0, 0.55, 0.03, 0.55],
];

const ALL_DESKS = WORLD.layout.departments.flatMap((dept) =>
  dept.workstations.filter((ws) => ws.kind === "desk").map((ws) => ({ ws, p: workstationWorld(dept, ws) })),
);

const ALL_STATIONS = WORLD.layout.departments.flatMap((dept) => dept.workstations.map((ws) => ({ ws, p: workstationWorld(dept, ws) })));

function DeskBatches() {
  const groups = useMemo(() => {
    const byKey = new Map<string, { mat: keyof typeof materials; geo: "box" | "plane"; parts: Part[] }>();
    for (const part of DESK_PARTS) {
      const k = `${part[0]}|${part[1]}`;
      if (!byKey.has(k)) byKey.set(k, { mat: part[0], geo: part[1], parts: [] });
      byKey.get(k)!.parts.push(part);
    }
    return [...byKey.values()];
  }, []);
  const refs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const fiber = useFiberData();

  useLayoutEffect(() => {
    const deskM = new THREE.Matrix4();
    const partM = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    groups.forEach((g, gi) => {
      const mesh = refs.current[gi];
      if (!mesh) return;
      let n = 0;
      for (const { p } of ALL_DESKS) {
        deskM.compose(v.set(p.x, 0, p.z), q.setFromEuler(e.set(0, p.rotation, 0)), sc.set(1, 1, 1));
        for (const [, , x, y, z, ry, sx, sy, sz] of g.parts) {
          partM.compose(v.set(x, y, z), q.setFromEuler(e.set(0, ry, 0)), sc.set(sx, sy, sz));
          mesh.setMatrixAt(n++, partM.premultiply(deskM));
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
    const lm = lamps.current;
    if (lm) {
      ALL_DESKS.forEach(({ p }, i) => {
        deskM.compose(v.set(p.x, 0, p.z), q.setFromEuler(e.set(0, p.rotation, 0)), sc.set(1, 1, 1));
        partM.makeTranslation(0.78, 0.79, 0.3);
        lm.setMatrixAt(i, partM.premultiply(deskM));
      });
      lm.instanceMatrix.needsUpdate = true;
      lm.computeBoundingSphere();
    }
  }, [groups]);

  // Status lamps: green where a real person sits at the desk, grey where nobody does.
  useLayoutEffect(() => {
    const lm = lamps.current;
    if (!lm) return;
    const c = new THREE.Color();
    ALL_DESKS.forEach(({ ws }, i) => {
      const h = ws.dataRef ? headline(fiber, ws.dataRef) : null;
      const seated = !!h && !["No recruiter", "Open desk", "—"].includes(h.value);
      lm.setColorAt(i, c.set(seated ? "#4ade80" : "#55555b"));
    });
    if (lm.instanceColor) lm.instanceColor.needsUpdate = true;
  }, [fiber]);

  return (
    <>
      {groups.map((g, gi) => (
        <instancedMesh
          key={`${g.mat}|${g.geo}`}
          ref={(m) => {
            refs.current[gi] = m;
          }}
          args={[g.geo === "box" ? geometries.box : geometries.plane, materials[g.mat] as THREE.Material, ALL_DESKS.length * g.parts.length]}
          castShadow={g.geo === "box"}
          receiveShadow={g.mat === "deskTop"}
        />
      ))}
      <instancedMesh ref={lamps} args={[lampGeo, lampMat, ALL_DESKS.length]} />
    </>
  );
}

/** Per-desk part: an invisible click target and the screen text (only drawn up close). */
function Desk({ ws }: { ws: WorkstationDef }) {
  const seat = useRecruiterSeat(ws);
  const title = seat ? seat.value : ws.label;
  const sub = seat ? seat.caption : "NO AGENT ASSIGNED";
  const near = useNear(ws.id);
  return (
    <group>
      <mesh geometry={geometries.box} material={hitMat} position={[0, 0.6, 0.2]} scale={[1.9, 1.2, 1.6]} />
      {near && (
        <>
          <Text font={FONT_SEMIBOLD} position={[-0.42, 1.16, -0.25]} rotation={[0, 0.12, 0]} fontSize={0.045} maxWidth={0.66} color="#e7e1d5" anchorX="center">
            {title}
          </Text>
          <Text font={FONT_REGULAR} position={[-0.42, 1.02, -0.25]} rotation={[0, 0.12, 0]} fontSize={0.032} maxWidth={0.7} color="#8a8780" anchorX="center">
            {sub}
          </Text>
        </>
      )}
    </group>
  );
}

/** Which desks are close enough to the character for their screen text to be readable. */
const NEAR_RADIUS = 9;
const useNearStore = create<{ near: Set<string> }>(() => ({ near: new Set() }));
export function useNear(id: string) {
  return useNearStore((s) => s.near.has(id));
}
function NearTracker() {
  useEffect(() => {
    const id = setInterval(() => {
      const bird = useWorld.getState().cameraMode === "bird";
      const next = new Set<string>();
      if (!bird)
        for (const { ws, p } of ALL_STATIONS) {
          const r = ws.kind === "desk" ? NEAR_RADIUS : 24;
          if (Math.hypot(player.x - p.x, player.z - p.z) < r) next.add(ws.id);
        }
      const prev = useNearStore.getState().near;
      if (next.size !== prev.size || [...next].some((k) => !prev.has(k))) useNearStore.setState({ near: next });
    }, 300);
    return () => clearInterval(id);
  }, []);
  return null;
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
      <DeskBatches />
      <NearTracker />
      {WORLD.layout.departments.flatMap((dept) => dept.workstations.map((ws) => <Workstation key={ws.id} dept={dept} ws={ws} />))}
    </>
  );
}
