"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { RosterEntry, RosterStatus } from "@/domain/fiber-roster";
import { findPath, type Vec2 } from "@/domain/world";
import { useFiber } from "@/state/fiber-store";
import { navGrid } from "@/state/nav";
import { player } from "@/state/player";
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

const G = {
  leg: new THREE.CapsuleGeometry(0.075, 0.68, 2, 8),
  shoe: new THREE.BoxGeometry(0.12, 0.07, 0.26),
  torso: new THREE.CapsuleGeometry(0.19, 0.38, 3, 12),
  lapel: new THREE.BoxGeometry(0.12, 0.34, 0.02),
  arm: new THREE.CapsuleGeometry(0.058, 0.5, 2, 8),
  hand: new THREE.SphereGeometry(0.055, 6, 5),
  neck: new THREE.CylinderGeometry(0.05, 0.06, 0.08, 10),
  head: new THREE.SphereGeometry(0.12, 12, 10),
  lanyard: new THREE.TorusGeometry(0.13, 0.008, 4, 20, Math.PI),
  badge: new THREE.BoxGeometry(0.06, 0.08, 0.01),
  ring: new THREE.RingGeometry(0.3, 0.38, 32),
  beacon: new THREE.CylinderGeometry(0.45, 0.45, 12, 24, 1, true),
};
const beaconMat = new THREE.MeshBasicMaterial({ color: "#f5d78a", transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });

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

// ---------- Rendering: every body part of every person is one instanced draw ----------

const SCALE = 1.08;
const BLOB = new THREE.CircleGeometry(0.42, 24);
const blobMat = new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.28, depthWrite: false });
const ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false });
const partMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.05 });
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

type PartKey = "leg" | "shoe" | "torso" | "vest" | "lapel" | "arm" | "hand" | "neck" | "head" | "badge" | "lanyard" | "ring" | "blob";
const PARTS: Array<{ k: PartKey; geo: THREE.BufferGeometry; per: 1 | 2; mat: THREE.Material; shadow?: boolean; pick?: boolean }> = [
  { k: "blob", geo: BLOB, per: 1, mat: blobMat },
  { k: "ring", geo: G.ring, per: 1, mat: ringMat },
  { k: "leg", geo: G.leg, per: 2, mat: partMat, pick: true },
  { k: "shoe", geo: G.shoe, per: 2, mat: partMat },
  { k: "torso", geo: G.torso, per: 1, mat: partMat, pick: true },
  { k: "vest", geo: G.torso, per: 1, mat: partMat },
  { k: "lapel", geo: G.lapel, per: 1, mat: partMat },
  { k: "arm", geo: G.arm, per: 2, mat: partMat, pick: true },
  { k: "hand", geo: G.hand, per: 2, mat: partMat },
  { k: "neck", geo: G.neck, per: 1, mat: partMat },
  { k: "head", geo: G.head, per: 1, mat: partMat, pick: true },
  { k: "badge", geo: G.badge, per: 1, mat: partMat },
  { k: "lanyard", geo: G.lanyard, per: 1, mat: partMat },
];

function colors(e: RosterEntry) {
  const h = hash(e.key);
  const outfit = e.role === "leader" ? "#232326" : OUTFITS[h % OUTFITS.length];
  const shirt = SHIRTS[(h >>> 8) % SHIRTS.length];
  const style = e.role === "leader" ? 0 : (h >>> 12) % 3; // 0 blazer, 1 sweater, 2 shirt + vest
  return {
    style,
    leg: TROUSERS[(h >>> 4) % TROUSERS.length],
    shoe: "#141414",
    torso: style === 2 ? shirt : outfit,
    vest: outfit,
    lapel: shirt,
    arm: style === 2 ? shirt : outfit,
    hand: HEAD,
    neck: HEAD,
    head: HEAD,
    badge: ROLE_ACCENT[e.role],
    lanyard: ROLE_ACCENT[e.role],
    ring: STATUS_COLOR[e.status.tone],
    blob: "#000000",
  } as Record<PartKey, string> & { style: number };
}

// Scratch objects (no per-frame allocation).
const mRoot = new THREE.Matrix4();
const mBody = new THREE.Matrix4();
const mLimb = new THREE.Matrix4();
const mTmp = new THREE.Matrix4();
const mOut = new THREE.Matrix4();
const vPos = new THREE.Vector3();
const qRot = new THREE.Quaternion();
const eRot = new THREE.Euler();
const vScl = new THREE.Vector3();

function local(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return mTmp.compose(vPos.set(x, y, z), qRot.setFromEuler(eRot.set(rx, ry, rz)), vScl.set(sx, sy, sz));
}

interface Pose {
  x: number;
  z: number;
  yaw: number;
  bodyY: number;
  lLeg: number;
  rLeg: number;
  lArm: number;
  rArm: number;
  rArmZ: number;
}

function writeParts(meshes: Partial<Record<PartKey, THREE.InstancedMesh>>, i: number, p: Pose, style: number, role: RosterEntry["role"]) {
  const set = (k: PartKey, idx: number, m: THREE.Matrix4) => meshes[k]?.setMatrixAt(idx, m);
  mRoot.compose(vPos.set(p.x, 0, p.z), qRot.setFromEuler(eRot.set(0, p.yaw, 0)), vScl.set(SCALE, SCALE, SCALE));
  set("blob", i, mOut.multiplyMatrices(mRoot, local(0, 0.008, 0, -Math.PI / 2)));
  set("ring", i, mOut.multiplyMatrices(mRoot, local(0, 0.014, 0, -Math.PI / 2)));
  mBody.multiplyMatrices(mRoot, local(0, p.bodyY, 0));
  // Legs
  [
    [-0.1, p.lLeg],
    [0.1, p.rLeg],
  ].forEach(([x, a], s) => {
    mLimb.multiplyMatrices(mBody, local(x, 0.92, 0, a));
    set("leg", i * 2 + s, mOut.multiplyMatrices(mLimb, local(0, -0.42, 0)));
    set("shoe", i * 2 + s, mOut.multiplyMatrices(mLimb, local(0, -0.88, -0.05)));
  });
  set("torso", i, mOut.multiplyMatrices(mBody, local(0, 1.22, 0)));
  set("vest", i, style === 2 ? mOut.multiplyMatrices(mBody, local(0, 1.2, 0, 0, 0, 0, 1.07, 0.86, 1.07)) : ZERO);
  set("lapel", i, style === 0 ? mOut.multiplyMatrices(mBody, local(0, 1.3, -0.17, 0.12)) : ZERO);
  // Arms
  [
    [-0.27, p.lArm, 0],
    [0.27, p.rArm, p.rArmZ],
  ].forEach(([x, a, z], s) => {
    mLimb.multiplyMatrices(mBody, local(x, 1.43, 0, a, 0, z));
    set("arm", i * 2 + s, mOut.multiplyMatrices(mLimb, local(0, -0.3, 0)));
    set("hand", i * 2 + s, mOut.multiplyMatrices(mLimb, local(0, -0.62, 0)));
  });
  set("neck", i, mOut.multiplyMatrices(mBody, local(0, 1.55, 0)));
  set("head", i, mOut.multiplyMatrices(mBody, local(0, 1.68, 0)));
  if (role === "leader") {
    set("badge", i, mOut.multiplyMatrices(mBody, local(0.09, 1.36, -0.185, 0, 0, 0, 0.6, 0.4, 1)));
    set("lanyard", i, ZERO);
  } else {
    set("badge", i, mOut.multiplyMatrices(mBody, local(0, 1.24, -0.2)));
    set("lanyard", i, mOut.multiplyMatrices(mBody, local(0, 1.4, -0.12, 0.35, 0, Math.PI)));
  }
}

/** Name tags: only for people close by, hovered or located (re-chosen a few times a second). */
function Labels({ list }: { list: Array<{ e: RosterEntry; sim: Sim }> }) {
  const [shown, setShown] = useState<string[]>([]);
  const groups = useRef(new Map<string, THREE.Object3D>());
  useEffect(() => {
    const id = setInterval(() => {
      const mode = useWorld.getState().cameraMode;
      const { hoverPersonId, highlight } = useFiber.getState();
      const keys = new Set<string>();
      if (hoverPersonId) keys.add(hoverPersonId);
      if (highlight && highlight.until > Date.now()) keys.add(highlight.key);
      if (mode !== "bird") {
        list
          .map(({ sim }) => ({ k: sim.key, d: Math.hypot(player.x - sim.x, player.z - sim.z) }))
          .filter((x) => x.d < 6)
          .sort((a, b) => a.d - b.d)
          .slice(0, 6)
          .forEach((x) => keys.add(x.k));
      }
      const next = [...keys].sort();
      setShown((prev) => (prev.length === next.length && prev.every((k, i) => k === next[i]) ? prev : next));
    }, 250);
    return () => clearInterval(id);
  }, [list]);
  useFrame(() => {
    for (const [k, g] of groups.current) {
      const p = npcPos.get(k);
      if (p) g.position.set(p.x, 2.15, p.z);
    }
  });
  const byKey = new Map(list.map((x) => [x.e.key, x.e]));
  return (
    <>
      {shown.map((k) => {
        const e = byKey.get(k);
        if (!e) return null;
        const tone = STATUS_COLOR[e.status.tone];
        return (
          <Billboard
            key={k}
            ref={(g) => {
              if (g) groups.current.set(k, g);
              else groups.current.delete(k);
            }}
          >
            <Text font={FONT_SEMIBOLD} fontSize={0.17} color="#fff" outlineWidth={0.01} outlineColor="#000" anchorX="center" anchorY="bottom">
              {e.name}
            </Text>
            <Text font={FONT_REGULAR} position={[0, -0.04, 0]} fontSize={0.095} color={e.status.tone === "unknown" ? "#9ca3af" : tone} outlineWidth={0.006} outlineColor="#000" anchorX="center" anchorY="top">
              {`${e.title} · ${e.status.label}`}
            </Text>
          </Billboard>
        );
      })}
    </>
  );
}

export function Workforce() {
  const roster = useFiber((s) => s.roster);
  const byKey = useFiber((s) => s.rosterByKey);
  const sims = useRef(new Map<string, Sim>());
  const meshes = useRef<Partial<Record<PartKey, THREE.InstancedMesh>>>({});
  const beacon = useRef<THREE.Mesh>(null);
  const boundsTimer = useRef(0);
  const setHover = useFiber((s) => s.setHoverPersonId);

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
          returning: false, lingerYaw: 0, rand: r, phase: r() * 10, sit: e.workstationId ? 1 : 0,
        });
      }
    }
    for (const k of sims.current.keys()) if (!next.has(k)) npcPos.delete(k);
    sims.current = next;
    return roster.map((e) => ({ e, sim: next.get(e.key)!, c: colors(e) }));
  }, [roster]);
  const n = list.length;

  // Per-person colours (outfit, role marker, status ring).
  useLayoutEffect(() => {
    const col = new THREE.Color();
    for (const part of PARTS) {
      const m = meshes.current[part.k];
      if (!m) continue;
      list.forEach(({ c }, i) => {
        col.set(c[part.k]);
        for (let s = 0; s < part.per; s++) m.setColorAt(i * part.per + s, col);
      });
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [list]);

  const charOf = (k: PartKey, id: number) => list[PARTS.find((p) => p.k === k)!.per === 2 ? Math.floor(id / 2) : id];

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const t = state.clock.elapsedTime;
    const { highlight } = useFiber.getState();
    const hl = highlight && highlight.until > Date.now() ? highlight.key : null;
    let hlPos: { x: number; z: number } | null = null;
    list.forEach(({ e, sim, c }, i) => {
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
            sim.yaw = turnTo(sim.yaw, Math.atan2(-dx, -dz), dt * 8);
          }
        }
      } else if (sim.mode === "linger") {
        sim.timer -= dt;
        sim.yaw = turnTo(sim.yaw, sim.lingerYaw, dt * 3);
        if (sim.timer <= 0) {
          if (startWalk(sim, live.home)) sim.returning = true;
          else {
            sim.mode = "home";
            sim.x = live.home.x;
            sim.z = live.home.z;
          }
        }
      }
      if (sim.mode === "home") sim.yaw = turnTo(sim.yaw, live.home.yaw, dt * 4);
      const moving = sim.mode === "walk";
      sim.speed = THREE.MathUtils.damp(sim.speed, moving ? WALK_SPEED : 0, 8, dt);
      sim.sit = THREE.MathUtils.damp(sim.sit, sim.mode === "home" && !!live.workstationId ? 1 : 0, 6, dt);
      npcPos.set(e.key, { x: sim.x, z: sim.z, activity: moving ? "walking (ambient)" : sim.sit > 0.5 ? "at their desk (ambient)" : "at their spot (ambient)" });
      if (hl === e.key) hlPos = { x: sim.x, z: sim.z };

      // ---- pose ----
      sim.phase += dt * (sim.speed > 0.1 ? 2.6 + sim.speed * 1.55 : 0);
      const amp = Math.min(1, sim.speed / WALK_SPEED) * 0.5;
      const sw = Math.sin(sim.phase);
      const breathe = Math.sin(t * 1.7 + i) * 0.015;
      const onCall = live.status.tone === "violet" && sim.mode === "home";
      writeParts(
        meshes.current,
        i,
        {
          x: sim.x,
          z: sim.z,
          yaw: sim.yaw,
          bodyY: -0.42 * sim.sit + Math.abs(sw) * amp * 0.08 + breathe * 0.3,
          lLeg: sw * amp + sim.sit * 1.45,
          rLeg: -sw * amp + sim.sit * 1.45,
          lArm: -sw * amp * 0.9 + sim.sit * 0.9 + breathe,
          rArm: sw * amp * 0.9 + sim.sit * 0.9 - breathe + (onCall ? 2.3 : 0),
          rArmZ: onCall ? 0.5 : 0,
        },
        c.style,
        e.role,
      );
    });
    boundsTimer.current -= dt;
    const refreshBounds = boundsTimer.current <= 0;
    if (refreshBounds) boundsTimer.current = 0.5;
    for (const part of PARTS) {
      const m = meshes.current[part.k];
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      // Keep picking bounds current as people move (raycasts test these first).
      if (part.pick && refreshBounds) m.computeBoundingSphere();
    }
    if (beacon.current) {
      const p = hlPos as { x: number; z: number } | null;
      beacon.current.visible = !!p;
      if (p) {
        beacon.current.position.set(p.x, 6, p.z);
        beacon.current.scale.setScalar(1 + Math.sin(t * 4) * 0.08);
      }
    }
  });

  if (!n) return null;
  return (
    <group key={n}>
      {PARTS.map((part) => (
        <instancedMesh
          key={part.k}
          ref={(m) => {
            if (m) {
              meshes.current[part.k] = m;
              m.frustumCulled = false; // instances span the whole warehouse
            }
          }}
          args={[part.geo, part.mat, n * part.per]}
          onClick={
            part.pick
              ? (ev: ThreeEvent<MouseEvent>) => {
                  ev.stopPropagation();
                  if (ev.delta > 5 || document.pointerLockElement || ev.instanceId == null) return;
                  const who = charOf(part.k, ev.instanceId);
                  if (!who) return;
                  if (useWorld.getState().cameraMode === "bird") useWorld.getState().openPanel({ type: "person", key: who.e.key });
                  else walkToPerson(who.e.key);
                }
              : undefined
          }
          onPointerMove={
            part.pick
              ? (ev: ThreeEvent<PointerEvent>) => {
                  ev.stopPropagation();
                  if (document.pointerLockElement || ev.instanceId == null) return;
                  const who = charOf(part.k, ev.instanceId);
                  if (who && useFiber.getState().hoverPersonId !== who.e.key) setHover(who.e.key);
                  document.body.style.cursor = "pointer";
                }
              : undefined
          }
          onPointerOut={
            part.pick
              ? () => {
                  setHover(null);
                  document.body.style.cursor = "";
                }
              : undefined
          }
        />
      ))}
      <mesh ref={beacon} geometry={G.beacon} material={beaconMat} visible={false} />
      <Labels list={list} />
    </group>
  );
}

function turnTo(from: number, to: number, k: number) {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * Math.min(1, k);
}

export { locatePerson, personTarget };
