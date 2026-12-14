"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useReducer, useRef } from "react";
import * as THREE from "three";
import { useFiber } from "@/state/fiber-store";
import { npcPos } from "@/state/workforce";
import { FONT_SEMIBOLD } from "./fonts";

const SPARKS = 36;

/** A short burst of gold sparks and a "+1 SALE" tag over someone the feed just showed making a sale. */
function Burst({ personKey, first }: { personKey: string; first: boolean }) {
  const group = useRef<THREE.Group>(null);
  const pts = useRef<THREE.Points>(null);
  const seeds = useMemo(() => Array.from({ length: SPARKS }, (_, i) => ({ a: (i / SPARKS) * Math.PI * 2, r: 0.4 + ((i * 37) % 10) / 14, s: 0.6 + ((i * 53) % 10) / 12 })), []);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    return g;
  }, []);
  const mat = useMemo(() => new THREE.PointsMaterial({ color: "#f5d78a", size: 0.09, transparent: true, depthWrite: false }), []);
  const born = useRef(-1);
  useFrame(({ clock, invalidate }) => {
    const t = clock.elapsedTime;
    if (born.current < 0) born.current = t;
    const p = npcPos.get(personKey) ?? useFiber.getState().rosterByKey.get(personKey)?.home;
    if (!p || !group.current) return;
    group.current.position.set(p.x, 0, p.z);
    const k = ((t - born.current) % 2.4) / 2.4; // repeats every 2.4 s while celebrating
    const arr = geo.attributes.position.array as Float32Array;
    seeds.forEach((sd, i) => {
      const r = sd.r * (0.3 + k * 1.4);
      arr[i * 3] = Math.cos(sd.a + t * 0.6) * r;
      arr[i * 3 + 1] = 1.9 + k * 1.6 * sd.s - k * k * 1.1;
      arr[i * 3 + 2] = Math.sin(sd.a + t * 0.6) * r;
    });
    geo.attributes.position.needsUpdate = true;
    mat.opacity = 1 - k;
    if (pts.current) pts.current.visible = true;
    invalidate();
  });
  return (
    <group ref={group}>
      <points ref={pts} geometry={geo} material={mat} />
      <Billboard position={[0, 2.75, 0]}>
        <Text font={FONT_SEMIBOLD} fontSize={0.32} color="#f5d78a" outlineWidth={0.02} outlineColor="#1a1208" anchorX="center">
          {first ? "FIRST SALE!" : "+1 SALE"}
        </Text>
      </Billboard>
    </group>
  );
}

export function Celebrations() {
  const celebrate = useFiber((s) => s.celebrate);
  const activity = useFiber((s) => s.activity);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const now = Date.now();
  const next = Math.min(...Object.values(celebrate).filter((u) => u > now), Infinity);
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const t = setTimeout(tick, next - Date.now() + 50);
    return () => clearTimeout(t);
  }, [next]);
  const keys = Object.entries(celebrate).filter(([, until]) => until > now).map(([k]) => k);
  if (!keys.length) return null;
  return (
    <>
      {keys.map((k) => (
        <Burst key={k} personKey={k} first={activity.some((e) => e.key === k && e.kind === "first_sale")} />
      ))}
    </>
  );
}
