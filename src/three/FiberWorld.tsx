"use client";

import { Billboard, Text } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  num,
  peopleInStage,
  rankRecruiters,
  type FiberData,
} from "@/domain/fiber";
import {
  FIBER_ACCENT,
  FIBER_BUILDING,
  FIBER_STAGES,
  laneRect,
  type WorkstationDef,
} from "@/domain/world";
import { useFiber, useFiberData } from "@/state/fiber-store";
import { FONT_REGULAR, FONT_SEMIBOLD } from "./fonts";
import { geometries, materials } from "./materials";
import { useNear } from "./Workstations";

const ACCENT = FIBER_ACCENT;
const accentMat = new THREE.MeshStandardMaterial({
  color: ACCENT,
  emissive: ACCENT,
  emissiveIntensity: 1.2,
});
const laneLineMat = new THREE.MeshStandardMaterial({
  color: "#d8c35a",
  roughness: 0.6,
});

/** The one line of live data a console's screen shows, or "—" if we have none. */
export function headline(
  d: FiberData | undefined,
  dataRef: string,
): { value: string; caption: string } {
  const [, kind, arg] = dataRef.split(":");
  if (!d) return { value: "—", caption: "NO LIVE DATA" };
  const s = d.summary;
  switch (kind) {
    case "overview":
      return { value: num(s.people), caption: "PEOPLE IN THE BUSINESS" };
    case "stage":
      return {
        value: num(
          s.by_stage?.[arg as keyof typeof s.by_stage] ??
            peopleInStage(d.people, arg).length,
        ),
        caption: "PEOPLE IN THIS STAGE",
      };
    case "sales":
      return { value: num(s.sales?.today?.deals), caption: "DEALS TODAY" };
    case "leaderboard":
      return s.top_reps_this_month?.[0]
        ? {
            value: s.top_reps_this_month[0].name,
            caption: `${s.top_reps_this_month[0].deals} DEALS THIS MONTH`,
          }
        : { value: "—", caption: "NO DEALS THIS MONTH" };
    case "payouts":
      return {
        value: num(s.waiting_on_install),
        caption: "WAITING ON INSTALL",
      };
    case "calls":
      return { value: num(s.calls_upcoming), caption: "CALLS UPCOMING" };
    case "leader": {
      const l = d.leaders?.[Number(arg)];
      return l
        ? { value: l.name, caption: "LEADER" }
        : { value: "Open desk", caption: "NO LEADER LISTED" };
    }
    case "recruiter": {
      const r = rankRecruiters(d.recruiters)[Number(arg)];
      return r
        ? {
            value: r.name,
            caption: `${r.team_deals_this_month} TEAM DEALS THIS MONTH`,
          }
        : { value: "No recruiter", caption: "DESK OPEN" };
    }
  }
  return { value: "—", caption: "" };
}

/** Console that shows one live number from the fiber dashboard. */
export function DataConsole({ ws }: { ws: WorkstationDef }) {
  const d = useFiberData();
  const h = headline(d, ws.dataRef ?? "");
  const near = useNear(ws.id);
  return (
    <group>
      <mesh material={materials.console} position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[1.1, 1.1, 0.5]} />
      </mesh>
      <mesh
        material={accentMat}
        position={[0, 1.11, 0.26]}
        geometry={geometries.box}
        scale={[1.1, 0.02, 0.01]}
      />
      <group position={[0, 1.55, 0]} rotation={[-0.25, 0, 0]}>
        <mesh
          geometry={geometries.box}
          material={materials.monitorBody}
          scale={[1.5, 0.9, 0.05]}
          castShadow
        />
        <mesh
          geometry={geometries.plane}
          material={materials.screen}
          position={[0, 0, 0.026]}
          scale={[1.44, 0.84, 1]}
        />
        {near && (
          <>
            <Text
              font={FONT_SEMIBOLD}
              position={[0, 0.3, 0.03]}
              fontSize={0.075}
              letterSpacing={0.14}
              color={ACCENT}
              anchorX="center"
              maxWidth={1.35}
            >
              {ws.label.toUpperCase()}
            </Text>
            <Text
              font={FONT_SEMIBOLD}
              position={[0, 0.02, 0.03]}
              fontSize={h.value.length > 8 ? 0.13 : 0.26}
              color="#f2ede3"
              anchorX="center"
              anchorY="middle"
              maxWidth={1.35}
              textAlign="center"
            >
              {h.value}
            </Text>
            <Text
              font={FONT_REGULAR}
              position={[0, -0.28, 0.03]}
              fontSize={0.05}
              color="#9aa3ad"
              anchorX="center"
              maxWidth={1.35}
            >
              {h.caption}
            </Text>
          </>
        )}
      </group>
    </group>
  );
}

/** Desk screen text for a recruiter desk: the recruiter seated there right now. */
export function useRecruiterSeat(ws: WorkstationDef) {
  const d = useFiberData();
  if (
    !ws.dataRef?.startsWith("fiber:recruiter:") &&
    !ws.dataRef?.startsWith("fiber:leader:")
  )
    return null;
  return headline(d, ws.dataRef);
}

/** Lane boundaries, overhead lane signs with live counts, and the crowd itself. */
function Pipeline({ data }: { data: FiberData | undefined }) {
  return (
    <group>
      {FIBER_STAGES.map((st, i) => {
        const r = laneRect(i);
        const cx = (r.minX + r.maxX) / 2;
        const people = data ? peopleInStage(data.people, st.key) : [];
        const count = data
          ? num(data.summary.by_stage?.[st.key] ?? people.length)
          : "—";
        return (
          <group key={st.key}>
            {i > 0 && (
              <mesh
                geometry={geometries.box}
                material={laneLineMat}
                position={[r.minX, 0.02, (r.minZ + r.maxZ + 2.6) / 2]}
                scale={[0.12, 0.01, r.maxZ - r.minZ + 2.6]}
              />
            )}
            <group position={[cx, 5.2, r.minZ - 1.2]}>
              <mesh
                geometry={geometries.box}
                material={materials.monitorBody}
                scale={[8.6, 1.6, 0.1]}
              />
              <Text
                font={FONT_SEMIBOLD}
                position={[0, 0.2, 0.06]}
                fontSize={0.62}
                letterSpacing={0.12}
                color="#f2ede3"
                anchorX="center"
                anchorY="middle"
              >
                {st.label.toUpperCase()}
              </Text>
              <Text
                font={FONT_SEMIBOLD}
                position={[0, -0.48, 0.06]}
                fontSize={0.42}
                color={ACCENT}
                anchorX="center"
                anchorY="middle"
              >
                {`${count} ${count === "1" ? "PERSON" : "PEOPLE"}`}
              </Text>
            </group>
            {/* Floor marker, readable from the map: the count, or that the lane is empty */}
            <group position={[cx, 0.03, r.minZ + 1.6]} rotation={[-Math.PI / 2, 0, 0]}>
              {count === "0" ? (
                <Text font={FONT_SEMIBOLD} fontSize={0.6} color="#8a8f96" anchorX="center" anchorY="middle" maxWidth={9}>
                  {`NO ONE IN ${st.label.toUpperCase()}`}
                </Text>
              ) : (
                <Text font={FONT_SEMIBOLD} fontSize={2.2} color="#e8efe9" fillOpacity={0.85} anchorX="center" anchorY="middle">
                  {count}
                </Text>
              )}
            </group>
          </group>
        );
      })}
    </group>
  );
}

/** Big board hanging over the sales floor, facing the main aisle. */
function SalesBoard({ data }: { data: FiberData | undefined }) {
  const s = data?.summary.sales;
  const cells: Array<[string, string]> = [
    ["TODAY", num(s?.today?.deals)],
    ["THIS WEEK", num(s?.this_week?.deals)],
    ["THIS MONTH", num(s?.this_month?.deals)],
    ["INSTALLS (MONTH)", num(s?.this_month?.installs)],
  ];
  return (
    // Mounted on the Leadership Office's front wall (left of its door), facing the sales floor.
    <group position={[57.9, 2.35, 12.33]} rotation={[0, Math.PI, 0]}>
      <mesh
        geometry={geometries.box}
        material={materials.monitorBody}
        scale={[7, 2.7, 0.06]}
      />
      <mesh
        geometry={geometries.plane}
        material={materials.screen}
        position={[0, 0, 0.035]}
        scale={[6.8, 2.5, 1]}
      />
      <Text
        font={FONT_SEMIBOLD}
        position={[0, 1.0, 0.04]}
        fontSize={0.2}
        letterSpacing={0.18}
        color={ACCENT}
        anchorX="center"
      >
        DEALS · LIVE FROM THE FIBER DASHBOARD
      </Text>
      {cells.map(([label, v], i) => (
        <group
          key={label}
          position={[
            -1.7 + (i % 2) * 3.4,
            0.3 - Math.floor(i / 2) * 1.05,
            0.04,
          ]}
        >
          <Text
            font={FONT_SEMIBOLD}
            fontSize={0.55}
            color="#f2ede3"
            anchorX="center"
            anchorY="middle"
          >
            {v}
          </Text>
          <Text
            font={FONT_REGULAR}
            position={[0, -0.42, 0]}
            fontSize={0.14}
            letterSpacing={0.12}
            color="#9aa3ad"
            anchorX="center"
          >
            {label}
          </Text>
        </group>
      ))}
    </group>
  );
}

/** Honest banner in the lobby when there is no live data. */
function FeedBanner() {
  const result = useFiber((s) => s.result);
  if (result.status === "connected" || result.status === "loading") return null;
  const text =
    result.status === "not_configured"
      ? "LIVE FEED NOT CONNECTED"
      : `FEED PROBLEM: ${result.error.toUpperCase()}`;
  return (
    <Billboard position={[FIBER_BUILDING.bounds.minX + 4, 3.2, -0.5]}>
      <Text
        font={FONT_SEMIBOLD}
        fontSize={0.32}
        color="#f5b942"
        outlineWidth={0.01}
        outlineColor="#000"
        anchorX="center"
      >
        {text}
      </Text>
    </Billboard>
  );
}

// Steel structure and hanging light fixtures (all instanced: a handful of draws).
const steelMat = new THREE.MeshStandardMaterial({
  color: "#1d1e22",
  roughness: 0.45,
  metalness: 0.7,
});
const fixtureMat = new THREE.MeshStandardMaterial({
  color: "#fff8ec",
  emissive: "#fff1d6",
  emissiveIntensity: 1.6,
});
function Structure() {
  const cols = useRef<THREE.InstancedMesh>(null);
  const beams = useRef<THREE.InstancedMesh>(null);
  const lights = useRef<THREE.InstancedMesh>(null);
  const b = FIBER_BUILDING.bounds;
  const colSpots = useMemo(() => {
    const out: Array<[number, number]> = [];
    for (
      let x = b.minX + 0.5;
      x <= b.maxX - 0.4;
      x += (b.maxX - b.minX - 0.9) / 5
    ) {
      out.push([x, b.minZ + 0.45]);
    }
    return out;
  }, [b]);
  const fixtureSpots = useMemo(() => {
    const out: Array<[number, number, number]> = [];
    FIBER_STAGES.forEach((_, i) => {
      const r = laneRect(i);
      out.push([(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, 9]);
    });
    for (const x of [63, 83.75]) out.push([x, 8, 8]);
    out.push([80, 0, 30]);
    return out;
  }, []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    colSpots.forEach(([x, z], i) => cols.current?.setMatrixAt(i, m.compose(new THREE.Vector3(x, 3.5, z), q, new THREE.Vector3(0.35, 7, 0.35))));
    fixtureSpots.forEach(([x, z, len], i) => {
      const along = len > 20; // the long aisle fixture runs east-west
      // Glowing tube underneath, dark housing on top (so from the map they read as fittings, not white bars).
      lights.current?.setMatrixAt(i, m.compose(new THREE.Vector3(x, 5.56, z), q, along ? new THREE.Vector3(len, 0.05, 0.2) : new THREE.Vector3(0.2, 0.05, len)));
      beams.current?.setMatrixAt(i, m.compose(new THREE.Vector3(x, 5.64, z), q, along ? new THREE.Vector3(len + 0.1, 0.1, 0.34) : new THREE.Vector3(0.34, 0.1, len + 0.1)));
    });
    for (const r of [cols, beams, lights]) {
      if (!r.current) continue;
      r.current.instanceMatrix.needsUpdate = true;
      r.current.computeBoundingSphere();
    }
  }, [colSpots, fixtureSpots]);
  return (
    <>
      <instancedMesh
        ref={cols}
        args={[geometries.box, steelMat, colSpots.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={beams}
        args={[geometries.box, steelMat, fixtureSpots.length]}
      />
      <instancedMesh
        ref={lights}
        args={[geometries.box, fixtureMat, fixtureSpots.length]}
      />
    </>
  );
}

export function FiberWorld() {
  const data = useFiberData();
  return (
    <>
      <Pipeline data={data} />
      <SalesBoard data={data} />
      <Structure />
      <FeedBanner />
      {/* Cyan accent strip along the warehouse's inner walls at head height */}
      <mesh
        geometry={geometries.box}
        material={accentMat}
        position={[
          (FIBER_BUILDING.bounds.minX + FIBER_BUILDING.bounds.maxX) / 2,
          6.2,
          FIBER_BUILDING.bounds.minZ + 0.25,
        ]}
        scale={[
          FIBER_BUILDING.bounds.maxX - FIBER_BUILDING.bounds.minX - 0.6,
          0.06,
          0.02,
        ]}
      />
    </>
  );
}
