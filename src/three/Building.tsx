"use client";

import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { WORLD, rectCenter, sideNormal, type BuildingDef, type DepartmentDef, type DoorPlacement, type WallSegment } from "@/domain/world";
import { player } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";
import { FONT_SEMIBOLD } from "./fonts";
import { geometries, materials } from "./materials";
import { sceneRefs } from "./scene-refs";
import { DepartmentDisplays } from "./Displays";

const { layout } = WORLD;

function Wall({ w }: { w: WallSegment }) {
  if (w.material === "glass") {
    // Glass pane with a metal base, header and a thin warm light line on top.
    return (
      <group position={[w.cx, 0, w.cz]}>
        <mesh geometry={geometries.box} material={materials.glass} position={[0, w.height / 2, 0]} scale={[w.sx, w.height, w.sz]} userData={{ wall: true }} ref={registerWall} />
        <mesh geometry={geometries.box} material={materials.frame} position={[0, 0.06, 0]} scale={[w.sx, 0.12, w.sz + 0.06]} castShadow receiveShadow />
        <mesh geometry={geometries.box} material={materials.frame} position={[0, w.height - 0.09, 0]} scale={[w.sx, 0.18, w.sz + 0.06]} castShadow />
        <mesh geometry={geometries.box} material={materials.goldTrim} position={[0, w.height + 0.01, 0]} scale={[w.sx, 0.02, 0.04]} />
      </group>
    );
  }
  const mat = w.material === "exterior" ? materials.exteriorWall : materials.solidWall;
  return (
    <mesh
      geometry={geometries.box}
      material={mat}
      position={[w.cx, w.height / 2, w.cz]}
      scale={[w.sx, w.height, w.sz]}
      castShadow
      receiveShadow
      userData={{ wall: true }}
      ref={registerWall}
    />
  );
}

function registerWall(m: THREE.Mesh | null) {
  if (!m) return;
  sceneRefs.walls.push(m);
  return () => {
    sceneRefs.walls = sceneRefs.walls.filter((o) => o !== m);
  };
}

/** Sliding glass double door that opens when the player is close. */
function SlidingDoor({ d }: { d: DoorPlacement }) {
  const left = useRef<THREE.Mesh>(null);
  const right = useRef<THREE.Mesh>(null);
  const open = useRef(0);
  const h = (d.buildingId ? layout.buildings.find((b) => b.id === d.buildingId)!.wallHeight - 1.5 : layout.wallHeight) - 0.18;
  const half = d.width / 2;
  useFrame((_, dt) => {
    const near = Math.hypot(player.x - d.cx, player.z - d.cz) < 3.2;
    open.current = THREE.MathUtils.damp(open.current, near ? 1 : 0, 6, dt);
    const shift = half * 0.5 + open.current * half * 0.92;
    if (d.axis === "x") {
      left.current?.position.set(-shift, h / 2, 0);
      right.current?.position.set(shift, h / 2, 0);
    } else {
      left.current?.position.set(0, h / 2, -shift);
      right.current?.position.set(0, h / 2, shift);
    }
  });
  const scale: [number, number, number] = d.axis === "x" ? [half, h, 0.05] : [0.05, h, half];
  return (
    <group position={[d.cx, 0, d.cz]}>
      <mesh ref={left} geometry={geometries.box} material={materials.glass} scale={scale} />
      <mesh ref={right} geometry={geometries.box} material={materials.glass} scale={scale} />
    </group>
  );
}

/** Large sign above a building's entrance, outside. */
function EntranceSign({ d }: { d: DoorPlacement }) {
  const b = layout.buildings.find((x) => x.id === d.buildingId)!;
  const n = sideNormal(d.side);
  const rotY = Math.atan2(n.x, n.z);
  const accent = b.style === "warehouse" ? "#5fb3c9" : "#d4b26a";
  return (
    <group position={[d.cx + n.x * 0.25, b.wallHeight - 1.0, d.cz + n.z * 0.25]} rotation={[0, rotY, 0]}>
      <Text font={FONT_SEMIBOLD} fontSize={0.6} letterSpacing={0.2} color="#f2ede3" anchorX="center" anchorY="middle">
        {b.name.toUpperCase()}
      </Text>
      <mesh position={[0, -0.5, 0]} geometry={geometries.box} scale={[Math.min(b.name.length * 0.5, 9), 0.03, 0.01]}>
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.4} />
      </mesh>
    </group>
  );
}

function DoorSign({ dept, d }: { dept: DepartmentDef; d: DoorPlacement }) {
  const n = sideNormal(d.side);
  const rotY = Math.atan2(n.x, n.z);
  const y = layout.wallHeight - 0.55;
  return (
    <group position={[d.cx + n.x * 0.16, y, d.cz + n.z * 0.16]} rotation={[0, rotY, 0]}>
      <Text font={FONT_SEMIBOLD} fontSize={0.28} letterSpacing={0.18} color="#f2ede3" anchorX="center" anchorY="middle">
        {dept.name.toUpperCase()}
      </Text>
      <mesh position={[0, -0.26, 0]} geometry={geometries.box} scale={[Math.min(dept.name.length * 0.24, 4.6), 0.012, 0.01]}>
        <meshStandardMaterial color={dept.accent} emissive={dept.accent} emissiveIntensity={1.2} />
      </mesh>
      {dept.status === "planned" && (
        <Text font={FONT_SEMIBOLD} position={[0, -0.48, 0]} fontSize={0.14} letterSpacing={0.3} color="#8d8d93" anchorX="center">
          PLANNED
        </Text>
      )}
    </group>
  );
}

/** Building floor: polished stone for offices, sealed concrete with safety lines for warehouses. */
function BuildingFloor({ b }: { b: BuildingDef }) {
  const c = rectCenter(b.bounds);
  const mat = b.style === "warehouse" ? materials.concrete : materials.floor;
  return (
    <mesh
      geometry={geometries.plane}
      material={mat}
      rotation-x={-Math.PI / 2}
      position={[c.x, 0.001, c.z]}
      scale={[b.bounds.maxX - b.bounds.minX, b.bounds.maxZ - b.bounds.minZ, 1]}
      receiveShadow
    />
  );
}

function RoomFloor({ dept }: { dept: DepartmentDef }) {
  const c = rectCenter(dept.rect);
  const w = dept.rect.maxX - dept.rect.minX;
  const d = dept.rect.maxZ - dept.rect.minZ;
  const accent = useMemo(
    () => new THREE.MeshStandardMaterial({ color: dept.accent, emissive: dept.accent, emissiveIntensity: dept.status === "planned" ? 0.15 : 0.45 }),
    [dept.accent, dept.status],
  );
  const inset = dept.walls === false ? 0.15 : 0.6;
  const t = dept.walls === false ? 0.08 : 0.04;
  return (
    <group position={[c.x, 0, c.z]}>
      {dept.walls !== false && (
        <mesh geometry={geometries.plane} material={materials.roomFloor} rotation-x={-Math.PI / 2} position-y={0.004} scale={[w, d, 1]} receiveShadow />
      )}
      {/* Accent inlay just inside the walls */}
      <mesh geometry={geometries.box} material={accent} position={[0, 0.008, -d / 2 + inset]} scale={[w - inset * 2, 0.004, t]} />
      <mesh geometry={geometries.box} material={accent} position={[0, 0.008, d / 2 - inset]} scale={[w - inset * 2, 0.004, t]} />
      <mesh geometry={geometries.box} material={accent} position={[-w / 2 + inset, 0.008, 0]} scale={[t, 0.004, d - inset * 2]} />
      <mesh geometry={geometries.box} material={accent} position={[w / 2 - inset, 0.008, 0]} scale={[t, 0.004, d - inset * 2]} />
    </group>
  );
}

function MapLabels() {
  const mode = useWorld((s) => s.cameraMode);
  if (mode !== "bird") return null;
  return (
    <>
      {layout.buildings.map((b) => {
        const c = rectCenter(b.bounds);
        return (
          <group key={b.id} position={[c.x, b.wallHeight + 1.5, b.bounds.minZ - 3]} rotation={[-Math.PI / 2, 0, 0]}>
            <Text font={FONT_SEMIBOLD} fontSize={2.4} letterSpacing={0.12} color="#f5efe2" anchorX="center" anchorY="middle">
              {b.name.toUpperCase()}
            </Text>
          </group>
        );
      })}
      {layout.departments.map((dept) => {
        const c = rectCenter(dept.rect);
        const big = dept.status === "operational" && dept.walls !== false && dept.buildingId === "hq";
        return (
          <group key={dept.id} position={[c.x, layout.wallHeight + 1.2, c.z + (big ? 4 : 0)]} rotation={[-Math.PI / 2, 0, 0]}>
            <Text font={FONT_SEMIBOLD} fontSize={big ? 1.4 : 0.8} letterSpacing={0.08} color="#f5efe2" anchorX="center" anchorY="middle" maxWidth={(dept.rect.maxX - dept.rect.minX) * 0.9} textAlign="center">
              {big ? dept.name : dept.shortName}
            </Text>
            <Text font={FONT_SEMIBOLD} position={[0, big ? -1.4 : -1.0, 0]} fontSize={big ? 0.55 : 0.4} letterSpacing={0.25} color={dept.status === "planned" ? "#8d8d93" : dept.accent} anchorX="center">
              {dept.status === "planned" ? "PLANNED" : dept.buildingId === "hq" ? `${dept.workstations.filter((w) => w.kind !== "department-console").length} WORKSTATIONS` : "LIVE DATA"}
            </Text>
          </group>
        );
      })}
    </>
  );
}

export function Building() {
  const b = layout.buildings.find((x) => x.id === "hq")!.bounds;
  const campus = layout.bounds;
  const graphics = useSettings((s) => s.graphics);
  const deptById = useMemo(() => new Map(layout.departments.map((d) => [d.id, d])), []);
  return (
    <group>
      {/* Campus ground and building floors */}
      <mesh
        geometry={geometries.plane}
        material={materials.ground}
        rotation-x={-Math.PI / 2}
        position={[(campus.minX + campus.maxX) / 2, -0.002, (campus.minZ + campus.maxZ) / 2]}
        scale={[campus.maxX - campus.minX + 200, campus.maxZ - campus.minZ + 200, 1]}
        receiveShadow
        name="floor"
      />
      {layout.buildings.map((bd) => (
        <BuildingFloor key={bd.id} b={bd} />
      ))}
      {/* Corridor gold inlays */}
      {[-3.4, 3.4].map((z) => (
        <mesh key={z} geometry={geometries.box} material={materials.goldTrim} position={[0, 0.006, z]} scale={[b.maxX - b.minX - 4, 0.004, 0.03]} />
      ))}

      {WORLD.walls.map((w) => (
        <Wall key={w.id} w={w} />
      ))}
      {WORLD.doors.map((d) => (
        <SlidingDoor key={d.id} d={d} />
      ))}
      {WORLD.doors.map((d) =>
        d.buildingId ? <EntranceSign key={`sign-${d.id}`} d={d} /> : <DoorSign key={`sign-${d.id}`} dept={deptById.get(d.departmentId)!} d={d} />,
      )}
      {layout.departments.map((d) => (
        <RoomFloor key={d.id} dept={d} />
      ))}
      <DepartmentDisplays />
      <MapLabels />

      {/* Warm architectural lighting in the operational rooms and corridor */}
      {graphics !== "performance" &&
        layout.departments
          .filter((d) => d.status === "operational" && d.buildingId === "hq")
          .map((d) => {
            const c = rectCenter(d.rect);
            return [-0.25, 0.25].map((f) => (
              <pointLight key={`${d.id}${f}`} position={[c.x + (d.rect.maxX - d.rect.minX) * f, 3.4, c.z]} intensity={45} distance={20} decay={1.5} color="#ffdcae" />
            ));
          })}
      {graphics !== "performance" &&
        [-24, 0, 24].map((x) => <pointLight key={x} position={[x, 3.3, 0]} intensity={10} distance={16} decay={1.6} color="#ffe2bd" />)}
      {/* Warehouse high-bay lighting (cool white) */}
      {graphics !== "performance" &&
        [
          [66, -14],
          [94, -14],
          [66, 10],
          [94, 10],
        ].map(([x, z]) => <pointLight key={`wh${x}${z}`} position={[x, 6.2, z]} intensity={90} distance={30} decay={1.5} color="#eef4ff" />)}
    </group>
  );
}
