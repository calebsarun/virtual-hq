"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { RosterEntry, RosterStatus } from "@/domain/fiber-roster";
import { findPath, type Vec2 } from "@/domain/world";
import { useFiber } from "@/state/fiber-store";
import { navGrid } from "@/state/nav";
import { player } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";
import { npcPos, personTarget } from "@/state/workforce";
import { locatePerson, walkToPerson } from "@/ui/actions";
import { FONT_REGULAR, FONT_SEMIBOLD } from "./fonts";

/**
 * The fiber business's real people as characters. WHO is shown, their name, role,
 * workspace and status ring come from the dashboard feed. HOW they move (idling, short
 * walks, visiting their manager) is ambient life-like behaviour and is labelled as such
 * everywhere; it is never presented as a tracked location or real work.
 */

// ---------- Appearance: neutral, professional, distinct; never derived from the real person ----------

const OUTFITS = ["#24324a", "#2d2d31", "#6b4a2f", "#2f5440", "#4a5059", "#5a2c31", "#8a7a62", "#3e3a52", "#5d6b5a", "#7a5a3c"];
const TROUSERS = ["#1b1b1e", "#2a2620", "#232830", "#3b3530", "#2c2f2a"];
const SHIRTS = ["#e9e4da", "#d6dde6", "#e6dccb", "#cfd8cf"];
const HEAD = "#cbbfae"; // one neutral mannequin tone for everyone
const ROLE_ACCENT = { leader: "#d4b26a", recruiter: "#3f9a6a", rep: "#b08550" } as const;
export const STATUS_COLOR: Record<RosterStatus["tone"], string> = {
  green: "#4ade80",
  amber: "#f5b942",
  grey: "#6b7280",
  blue: "#60a5fa",
  violet: "#b48cff",
  unknown: "#3b3b40",
};

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, emissive = 0) {
  const k = `${color}:${emissive}`;
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.05, emissive: emissive ? color : "#000", emissiveIntensity: emissive });
    matCache.set(k, m);
  }
  return m;
}
const G = {
  leg: new THREE.CapsuleGeometry(0.075, 0.68, 4, 10),
  shoe: new THREE.BoxGeometry(0.12, 0.07, 0.26),
  torso: new THREE.CapsuleGeometry(0.19, 0.38, 4, 14),
  lapel: new THREE.BoxGeometry(0.12, 0.34, 0.02),
  arm: new THREE.CapsuleGeometry(0.058, 0.5, 4, 10),
  hand: new THREE.SphereGeometry(0.055, 10, 10),
  neck: new THREE.CylinderGeometry(0.05, 0.06, 0.08, 10),
  head: new THREE.SphereGeometry(0.12, 18, 18),
  lanyard: new THREE.TorusGeometry(0.13, 0.008, 4, 20, Math.PI),
  badge: new THREE.BoxGeometry(0.06, 0.08, 0.01),
  ring: new THREE.RingGeometry(0.3, 0.38, 32),
  beacon: new THREE.CylinderGeometry(0.45, 0.45, 12, 24, 1, true),
};
const beaconMat = new THREE.MeshBasicMaterial({ color: "#f5d78a", transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });

function look(e: RosterEntry) {
  const h = hash(e.key);
  const outfit = e.role === "leader" ? "#232326" : OUTFITS[h % OUTFITS.length];
  return {
    outfit: mat(outfit),
    trousers: mat(TROUSERS[(h >>> 4) % TROUSERS.length]),
    shirt: mat(SHIRTS[(h >>> 8) % SHIRTS.length]),
    style: e.role === "leader" ? 0 : (h >>> 12) % 3, // 0 blazer, 1 sweater, 2 shirt + vest
    accent: mat(ROLE_ACCENT[e.role], 0.4),
    head: mat(HEAD),
    shoes: mat("#141414"),
  };
}

// ---------- Ambient behaviour ----------

type Mode = "home" | "walk" | "linger";
interface Sim {
  key: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  mode: Mode;
  timer: number;
  path: Vec2[];
  pi: number;
  /** Where the current walk ends, and whether after lingering they head home. */
  returning: boolean;
  lingerYaw: number;
  rand: () => number;
  phase: number;
  sit: number;
  refs: Partial<Record<"root" | "body" | "lLeg" | "rLeg" | "lArm" | "rArm" | "label" | "beacon", THREE.Object3D>>;
}

const WALK_SPEED = 1.25;

/** Real status decides whether a character may wander at all. */
function canWander(e: RosterEntry) {
  return e.status.tone === "green" || e.status.tone === "blue" || e.status.tone === "amber";
}

function planOuting(sim: Sim, e: RosterEntry, byKey: Map<string, RosterEntry>): { to: Vec2; face: number } | null {
  const r = sim.rand();
  // Visit their manager (if their manager has a spot in this building).
  if (r < 0.3 && e.managerKey) {
    const m = byKey.get(e.managerKey);
    if (m) {
      // Stand beside them (to their right), turned towards them.
      const rx = Math.cos(m.home.yaw);
      const rz = -Math.sin(m.home.yaw);
      const side = sim.rand() < 0.5 ? 1 : -1;
      const back = 0.3 + sim.rand() * 0.9; // spread visitors out so they don't stack
      const fx = -Math.sin(m.home.yaw);
      const fz = -Math.cos(m.home.yaw);
      const x = m.home.x + rx * side * 0.95 - fx * back;
      const z = m.home.z + rz * side * 0.95 - fz * back;
      return { to: { x, z }, face: Math.atan2(-(m.home.x - x), -(m.home.z - z)) };
    }
  }
  // Leaders and recruiters walk over to someone on their team.
  if (r < 0.6 && e.reportKeys.length) {
    const k = e.reportKeys[Math.floor(sim.rand() * e.reportKeys.length)];
    const t = byKey.get(k);
    if (t) return { to: { x: t.home.x, z: t.home.z + 1.1 }, face: 0 };
  }
  // A short stretch of the legs near their spot.
  const a = sim.rand() * Math.PI * 2;
  const d = 1 + sim.rand() * 2;
  return { to: { x: e.home.x + Math.cos(a) * d, z: e.home.z + Math.sin(a) * d }, face: sim.rand() * Math.PI * 2 };
}

function startWalk(sim: Sim, to: Vec2) {
  const path = findPath(navGrid(), { x: sim.x, z: sim.z }, to);
  if (!path || path.length === 0) return false;
  sim.path = path;
  sim.pi = 0;
  sim.mode = "walk";
  return true;
}

// ---------- Rendering ----------

const Character = memo(function Character({ e, sim, shadows }: { e: RosterEntry; sim: Sim; shadows: boolean }) {
  const L = useMemo(() => look(e), [e]);
  const setHover = useFiber((s) => s.setHoverPersonId);
  const reg = (k: keyof Sim["refs"]) => (o: THREE.Object3D | null) => {
    if (o) sim.refs[k] = o;
  };
  const ring = useMemo(() => new THREE.MeshBasicMaterial({ color: STATUS_COLOR[e.status.tone], transparent: true, opacity: 0.9 }), [e.status.tone]);
  useEffect(() => () => ring.dispose(), [ring]);

  const onClick = (ev: ThreeEvent<MouseEvent>) => {
    ev.stopPropagation();
    if (ev.delta > 5 || document.pointerLockElement) return;
    if (useWorld.getState().cameraMode === "bird") useWorld.getState().openPanel({ type: "person", key: e.key });
    else walkToPerson(e.key);
  };
  return (
    <group
      ref={reg("root")}
      onClick={onClick}
      onPointerOver={(ev) => {
        ev.stopPropagation();
        if (document.pointerLockElement) return;
        setHover(e.key);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        if (useFiber.getState().hoverPersonId === e.key) setHover(null);
        document.body.style.cursor = "";
      }}
    >
      {/* Status ring on the floor: the dashboard's real status */}
      <mesh geometry={G.ring} material={ring} rotation-x={-Math.PI / 2} position-y={0.015} />
      <group ref={reg("body")}>
        <group ref={reg("lLeg")} position={[-0.1, 0.92, 0]}>
          <mesh geometry={G.leg} material={L.trousers} position={[0, -0.42, 0]} castShadow={shadows} />
          <mesh geometry={G.shoe} material={L.shoes} position={[0, -0.88, -0.05]} />
        </group>
        <group ref={reg("rLeg")} position={[0.1, 0.92, 0]}>
          <mesh geometry={G.leg} material={L.trousers} position={[0, -0.42, 0]} castShadow={shadows} />
          <mesh geometry={G.shoe} material={L.shoes} position={[0, -0.88, -0.05]} />
        </group>
        <mesh geometry={G.torso} material={L.style === 2 ? L.shirt : L.outfit} position={[0, 1.22, 0]} castShadow={shadows} />
        {L.style === 0 && (
          <mesh geometry={G.lapel} material={L.shirt} position={[0, 1.3, -0.17]} rotation-x={0.12} />
        )}
        {L.style === 2 && (
          <mesh material={L.outfit} position={[0, 1.2, 0]} scale={[1.06, 0.8, 1.06]}>
            <capsuleGeometry args={[0.19, 0.3, 4, 14]} />
          </mesh>
        )}
        {/* Role marker: gold pin (leader) or a lanyard in the role colour */}
        {e.role === "leader" ? (
          <mesh geometry={G.badge} material={L.accent} position={[0.09, 1.36, -0.185]} scale={[0.6, 0.4, 1]} />
        ) : (
          <>
            <mesh geometry={G.lanyard} material={L.accent} position={[0, 1.4, -0.12]} rotation={[0.35, 0, Math.PI]} />
            <mesh geometry={G.badge} material={L.accent} position={[0, 1.24, -0.2]} />
          </>
        )}
        <group ref={reg("lArm")} position={[-0.27, 1.43, 0]}>
          <mesh geometry={G.arm} material={L.style === 2 ? L.shirt : L.outfit} position={[0, -0.3, 0]} castShadow={shadows} />
          <mesh geometry={G.hand} material={L.head} position={[0, -0.62, 0]} />
        </group>
        <group ref={reg("rArm")} position={[0.27, 1.43, 0]}>
          <mesh geometry={G.arm} material={L.style === 2 ? L.shirt : L.outfit} position={[0, -0.3, 0]} castShadow={shadows} />
          <mesh geometry={G.hand} material={L.head} position={[0, -0.62, 0]} />
        </group>
        <mesh geometry={G.neck} material={L.head} position={[0, 1.55, 0]} />
        <mesh geometry={G.head} material={L.head} position={[0, 1.68, 0]} castShadow={shadows} />
      </group>
      <Billboard ref={reg("label")} position={[0, 2.05, 0]} visible={false}>
        <Text font={FONT_SEMIBOLD} fontSize={0.15} color="#fff" outlineWidth={0.008} outlineColor="#000" anchorX="center" anchorY="bottom">
          {e.name}
        </Text>
        <Text font={FONT_REGULAR} position={[0, -0.04, 0]} fontSize={0.085} color={STATUS_COLOR[e.status.tone] === "#3b3b40" ? "#9ca3af" : STATUS_COLOR[e.status.tone]} outlineWidth={0.005} outlineColor="#000" anchorX="center" anchorY="top">
          {`${e.title} · ${e.status.label}`}
        </Text>
      </Billboard>
      <mesh ref={reg("beacon")} geometry={G.beacon} material={beaconMat} position-y={6} visible={false} />
    </group>
  );
});

export function Workforce() {
  const roster = useFiber((s) => s.roster);
  const byKey = useFiber((s) => s.rosterByKey);
  const graphics = useSettings((s) => s.graphics);
  const sims = useRef(new Map<string, Sim>());

  // Keep one simulation per person; keep their current spot when data refreshes.
  const list = useMemo(() => {
    const next = new Map<string, Sim>();
    for (const e of roster) {
      const prev = sims.current.get(e.key);
      if (prev) next.set(e.key, prev);
      else {
        const r = rng(hash(e.key));
        next.set(e.key, {
          key: e.key, x: e.home.x, z: e.home.z, yaw: e.home.yaw, speed: 0, mode: "home", timer: 4 + r() * 30, path: [], pi: 0,
          returning: false, lingerYaw: 0, rand: r, phase: r() * 10, sit: e.workstationId ? 1 : 0, refs: {},
        });
      }
    }
    for (const k of sims.current.keys()) if (!next.has(k)) npcPos.delete(k);
    sims.current = next;
    return roster.map((e) => ({ e, sim: next.get(e.key)! }));
  }, [roster]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const t = state.clock.elapsedTime;
    const mode = useWorld.getState().cameraMode;
    const { hoverPersonId, highlight } = useFiber.getState();
    const hl = highlight && highlight.until > Date.now() ? highlight.key : null;
    for (const { e, sim } of list) {
      // ---- behaviour ----
      const live = byKey.get(e.key) ?? e;
      if (sim.mode === "home") {
        sim.timer -= dt;
        if (sim.timer <= 0) {
          sim.timer = 12 + sim.rand() * 35;
          if (canWander(live) && sim.rand() < 0.55) {
            const plan = planOuting(sim, live, byKey);
            if (plan && startWalk(sim, plan.to)) {
              sim.returning = false;
              sim.lingerYaw = plan.face;
            }
          }
        }
      } else if (sim.mode === "walk") {
        const target = sim.path[sim.pi];
        if (!target) {
          if (sim.returning) {
            sim.mode = "home";
            sim.x = live.home.x;
            sim.z = live.home.z;
          } else {
            sim.mode = "linger";
            sim.timer = 5 + sim.rand() * 8;
          }
        } else {
          const dx = target.x - sim.x;
          const dz = target.z - sim.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.08) sim.pi++;
          else {
            const step = Math.min(d, WALK_SPEED * dt);
            sim.x += (dx / d) * step;
            sim.z += (dz / d) * step;
            const want = Math.atan2(-dx, -dz);
            let diff = want - sim.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            sim.yaw += diff * Math.min(1, dt * 8);
          }
        }
      } else if (sim.mode === "linger") {
        sim.timer -= dt;
        let diff = sim.lingerYaw - sim.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sim.yaw += diff * Math.min(1, dt * 3);
        if (sim.timer <= 0) {
          if (startWalk(sim, live.home)) sim.returning = true;
          else {
            sim.mode = "home";
            sim.x = live.home.x;
            sim.z = live.home.z;
          }
        }
      }
      if (sim.mode === "home") {
        let diff = live.home.yaw - sim.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sim.yaw += diff * Math.min(1, dt * 4);
      }
      const moving = sim.mode === "walk";
      sim.speed = THREE.MathUtils.damp(sim.speed, moving ? WALK_SPEED : 0, 8, dt);
      const wantSit = sim.mode === "home" && !!live.workstationId ? 1 : 0;
      sim.sit = THREE.MathUtils.damp(sim.sit, wantSit, 6, dt);
      npcPos.set(e.key, { x: sim.x, z: sim.z, activity: moving ? "walking (ambient)" : sim.sit > 0.5 ? "at their desk (ambient)" : "at their spot (ambient)" });

      // ---- pose ----
      const R = sim.refs;
      if (!R.root) continue;
      R.root.position.set(sim.x, 0, sim.z);
      R.root.rotation.y = sim.yaw;
      sim.phase += dt * (sim.speed > 0.1 ? 2.6 + sim.speed * 1.55 : 0);
      const amp = Math.min(1, sim.speed / WALK_SPEED) * 0.5;
      const s = Math.sin(sim.phase);
      const breathe = Math.sin(t * 1.7 + sim.phase) * 0.015;
      const onCall = live.status.tone === "violet" && sim.mode === "home";
      if (R.body) R.body.position.y = -0.42 * sim.sit + Math.abs(s) * amp * 0.08 + breathe * 0.3;
      if (R.lLeg) R.lLeg.rotation.x = s * amp + sim.sit * 1.45;
      if (R.rLeg) R.rLeg.rotation.x = -s * amp + sim.sit * 1.45;
      if (R.lArm) R.lArm.rotation.x = -s * amp * 0.9 + sim.sit * 0.9 + breathe;
      if (R.rArm) {
        R.rArm.rotation.x = s * amp * 0.9 + sim.sit * 0.9 - breathe + (onCall ? 2.3 : 0);
        R.rArm.rotation.z = onCall ? 0.5 : 0;
      }
      // Name tag: close by, hovered or located.
      const near = mode !== "bird" && Math.hypot(player.x - sim.x, player.z - sim.z) < 5;
      if (R.label) R.label.visible = near || hoverPersonId === e.key || hl === e.key;
      if (R.beacon) {
        R.beacon.visible = hl === e.key;
        if (hl === e.key) (R.beacon as THREE.Mesh).scale.setScalar(1 + Math.sin(t * 4) * 0.08);
      }
    }
  });

  if (!roster.length) return null;
  return (
    <>
      {list.map(({ e, sim }) => (
        <Character key={e.key} e={e} sim={sim} shadows={graphics !== "performance"} />
      ))}
    </>
  );
}

export { locatePerson, personTarget };
