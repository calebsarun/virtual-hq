"use client";

import { Billboard, Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { num, peopleInStage, rankRecruiters, type FiberData, type FiberPerson } from "@/domain/fiber";
import { FIBER_BUILDING, FIBER_STAGES, laneRect, type WorkstationDef } from "@/domain/world";
import { useFiber, useFiberData } from "@/state/fiber-store";
import { useWorld } from "@/state/world-store";
import { releasePointer } from "@/ui/actions";
import { activityColor } from "@/ui/panels/FiberPanel";
import { FONT_REGULAR, FONT_SEMIBOLD } from "./fonts";
import { geometries, materials } from "./materials";

const ACCENT = "#5fb3c9";
const accentMat = new THREE.MeshStandardMaterial({ color: ACCENT, emissive: ACCENT, emissiveIntensity: 1.2 });
const laneLineMat = new THREE.MeshStandardMaterial({ color: "#d8c35a", roughness: 0.6 });

/** The one line of live data a console's screen shows, or "—" if we have none. */
export function headline(d: FiberData | undefined, dataRef: string): { value: string; caption: string } {
  const [, kind, arg] = dataRef.split(":");
  if (!d) return { value: "—", caption: "NO LIVE DATA" };
  const s = d.summary;
  switch (kind) {
    case "overview":
      return { value: num(s.people), caption: "PEOPLE IN THE BUSINESS" };
    case "stage":
      return { value: num(s.by_stage?.[arg as keyof typeof s.by_stage] ?? peopleInStage(d.people, arg).length), caption: "PEOPLE IN THIS STAGE" };
    case "sales":
      return { value: num(s.sales?.today?.deals), caption: "DEALS TODAY" };
    case "leaderboard":
      return s.top_reps_this_month?.[0]
        ? { value: s.top_reps_this_month[0].name, caption: `${s.top_reps_this_month[0].deals} DEALS THIS MONTH` }
        : { value: "—", caption: "NO DEALS THIS MONTH" };
    case "payouts":
      return { value: num(s.waiting_on_install), caption: "WAITING ON INSTALL" };
    case "calls":
      return { value: num(s.calls_upcoming), caption: "CALLS UPCOMING" };
    case "recruiter": {
      const r = rankRecruiters(d.recruiters)[Number(arg)];
      return r ? { value: r.name, caption: `${r.team_deals_this_month} TEAM DEALS THIS MONTH` } : { value: "No recruiter", caption: "DESK OPEN" };
    }
  }
  return { value: "—", caption: "" };
}

/** Console that shows one live number from the fiber dashboard. */
export function DataConsole({ ws }: { ws: WorkstationDef }) {
  const d = useFiberData();
  const h = headline(d, ws.dataRef ?? "");
  return (
    <group>
      <mesh material={materials.console} position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[1.1, 1.1, 0.5]} />
      </mesh>
      <mesh material={accentMat} position={[0, 1.11, 0.26]} geometry={geometries.box} scale={[1.1, 0.02, 0.01]} />
      <group position={[0, 1.55, 0]} rotation={[-0.25, 0, 0]}>
        <mesh geometry={geometries.box} material={materials.monitorBody} scale={[1.5, 0.9, 0.05]} castShadow />
        <mesh geometry={geometries.plane} material={materials.screen} position={[0, 0, 0.026]} scale={[1.44, 0.84, 1]} />
        <Text font={FONT_SEMIBOLD} position={[0, 0.3, 0.03]} fontSize={0.075} letterSpacing={0.14} color={ACCENT} anchorX="center" maxWidth={1.35}>
          {ws.label.toUpperCase()}
        </Text>
        <Text font={FONT_SEMIBOLD} position={[0, 0.02, 0.03]} fontSize={h.value.length > 8 ? 0.13 : 0.26} color="#f2ede3" anchorX="center" anchorY="middle" maxWidth={1.35} textAlign="center">
          {h.value}
        </Text>
        <Text font={FONT_REGULAR} position={[0, -0.28, 0.03]} fontSize={0.05} color="#9aa3ad" anchorX="center" maxWidth={1.35}>
          {h.caption}
        </Text>
      </group>
    </group>
  );
}

/** Desk screen text for a recruiter desk: the recruiter seated there right now. */
export function useRecruiterSeat(ws: WorkstationDef) {
  const d = useFiberData();
  if (!ws.dataRef?.startsWith("fiber:recruiter:")) return null;
  return headline(d, ws.dataRef);
}

// ---------- Pipeline crowd: one figure per real person, standing in their stage ----------

const SPACING = 0.95;
const MAX_PER_LANE = 150;
const bodyGeo = new THREE.CapsuleGeometry(0.17, 0.85, 4, 10);
bodyGeo.translate(0, 0.6, 0);
const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });

function slots(i: number) {
  const r = laneRect(i);
  const cols = Math.max(1, Math.floor((r.maxX - r.minX - 0.8) / SPACING));
  const x0 = (r.minX + r.maxX) / 2 - ((cols - 1) * SPACING) / 2;
  return (k: number) => ({ x: x0 + (k % cols) * SPACING, z: r.maxZ - 0.6 - Math.floor(k / cols) * SPACING });
}

function LaneCrowd({ index, people }: { index: number; people: FiberPerson[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const shown = people.slice(0, MAX_PER_LANE);
  const at = useMemo(() => slots(index), [index]);
  const setHover = useFiber((s) => s.setHoverPerson);
  const openPanel = useWorld((s) => s.openPanel);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    shown.forEach((p, k) => {
      const { x, z } = at(k);
      // Deterministic small turn per person so the crowd doesn't look stamped out.
      const yaw = ((Number(String(p.id).replace(/\D/g, "")) || k) % 7) * 0.25 - 0.75;
      m.makeRotationY(yaw).setPosition(x, 0, z);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, c.set(activityColor(p.activity)));
    });
    mesh.count = shown.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [shown, at]);

  if (shown.length === 0) return null;
  const overflow = people.length - shown.length;
  return (
    <>
      <instancedMesh
        ref={ref}
        args={[bodyGeo, bodyMat, MAX_PER_LANE]}
        castShadow
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          if (document.pointerLockElement || e.instanceId == null) return;
          setHover(String(shown[e.instanceId]?.id ?? ""));
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHover(null);
          document.body.style.cursor = "";
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta > 5 || e.instanceId == null) return;
          const p = shown[e.instanceId];
          if (!p) return;
          releasePointer();
          openPanel({ type: "fiber-person", id: String(p.id) });
        }}
      />
      {overflow > 0 && (
        <Text font={FONT_SEMIBOLD} position={[(laneRect(index).minX + laneRect(index).maxX) / 2, 0.02, laneRect(index).minZ + 0.6]} rotation-x={-Math.PI / 2} fontSize={0.4} color="#c9d2da" anchorX="center">
          {`+${overflow} more (see lane console)`}
        </Text>
      )}
    </>
  );
}

function HoverName({ data }: { data: FiberData }) {
  const id = useFiber((s) => s.hoverPersonId);
  if (!id) return null;
  for (let i = 0; i < FIBER_STAGES.length; i++) {
    const list = peopleInStage(data.people, FIBER_STAGES[i].key).slice(0, MAX_PER_LANE);
    const k = list.findIndex((p) => String(p.id) === id);
    if (k >= 0) {
      const { x, z } = slots(i)(k);
      const p = list[k];
      return (
        <Billboard position={[x, 1.75, z]}>
          <Text font={FONT_SEMIBOLD} fontSize={0.16} color="#fff" outlineWidth={0.008} outlineColor="#000" anchorX="center">
            {p.name}
          </Text>
          <Text font={FONT_REGULAR} position={[0, -0.18, 0]} fontSize={0.1} color={activityColor(p.activity)} outlineWidth={0.005} outlineColor="#000" anchorX="center">
            {p.days_quiet != null ? `${p.days_quiet} days quiet` : p.activity}
          </Text>
        </Billboard>
      );
    }
  }
  return null;
}

/** Lane boundaries, overhead lane signs with live counts, and the crowd itself. */
function Pipeline({ data }: { data: FiberData | undefined }) {
  return (
    <group>
      {FIBER_STAGES.map((st, i) => {
        const r = laneRect(i);
        const cx = (r.minX + r.maxX) / 2;
        const people = data ? peopleInStage(data.people, st.key) : [];
        const count = data ? num(data.summary.by_stage?.[st.key] ?? people.length) : "—";
        return (
          <group key={st.key}>
            {i > 0 && <mesh geometry={geometries.box} material={laneLineMat} position={[r.minX, 0.006, (r.minZ + r.maxZ + 2.6) / 2]} scale={[0.12, 0.01, r.maxZ - r.minZ + 2.6]} />}
            <group position={[cx, 5.2, r.minZ - 1.2]}>
              <mesh geometry={geometries.box} material={materials.monitorBody} scale={[8.6, 1.6, 0.1]} />
              <Text font={FONT_SEMIBOLD} position={[0, 0.2, 0.06]} fontSize={0.62} letterSpacing={0.12} color="#f2ede3" anchorX="center" anchorY="middle">
                {st.label.toUpperCase()}
              </Text>
              <Text font={FONT_REGULAR} position={[0, -0.48, 0.06]} fontSize={0.32} color={ACCENT} anchorX="center" anchorY="middle">
                {`${count} ${count === "1" ? "PERSON" : "PEOPLE"}`}
              </Text>
            </group>
            {data && <LaneCrowd index={i} people={people} />}
          </group>
        );
      })}
      {data && <HoverName data={data} />}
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
    <group position={[63, 4.6, 4.4]} rotation={[0, Math.PI, 0]}>
      <mesh geometry={geometries.box} material={materials.monitorBody} scale={[14, 3, 0.12]} />
      <mesh geometry={geometries.plane} material={materials.screen} position={[0, 0, 0.065]} scale={[13.6, 2.7, 1]} />
      <Text font={FONT_SEMIBOLD} position={[0, 1.0, 0.08]} fontSize={0.34} letterSpacing={0.2} color={ACCENT} anchorX="center">
        DEALS · LIVE FROM THE FIBER DASHBOARD
      </Text>
      {cells.map(([label, v], i) => (
        <group key={label} position={[-5.1 + i * 3.4, -0.15, 0.08]}>
          <Text font={FONT_SEMIBOLD} fontSize={0.9} color="#f2ede3" anchorX="center" anchorY="middle">
            {v}
          </Text>
          <Text font={FONT_REGULAR} position={[0, -0.8, 0]} fontSize={0.2} letterSpacing={0.12} color="#9aa3ad" anchorX="center">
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
  const text = result.status === "not_configured" ? "LIVE FEED NOT CONNECTED" : `FEED PROBLEM: ${result.error.toUpperCase()}`;
  return (
    <Billboard position={[FIBER_BUILDING.bounds.minX + 4, 3.2, -0.5]}>
      <Text font={FONT_SEMIBOLD} fontSize={0.32} color="#f5b942" outlineWidth={0.01} outlineColor="#000" anchorX="center">
        {text}
      </Text>
    </Billboard>
  );
}

export function FiberWorld() {
  const data = useFiberData();
  return (
    <>
      <Pipeline data={data} />
      <SalesBoard data={data} />
      <FeedBanner />
      {/* Cyan accent strip along the warehouse's inner walls at head height */}
      <mesh geometry={geometries.box} material={accentMat} position={[(FIBER_BUILDING.bounds.minX + FIBER_BUILDING.bounds.maxX) / 2, 6.2, FIBER_BUILDING.bounds.minZ + 0.25]} scale={[FIBER_BUILDING.bounds.maxX - FIBER_BUILDING.bounds.minX - 0.6, 0.06, 0.02]} />
    </>
  );
}
