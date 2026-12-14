"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { WORLD } from "@/domain/world";
import { noiseTexture } from "./textures";

/**
 * Campus grounds: lawn, a stone walkway between the buildings, clipped hedges along the
 * facades and trees around the edge. Purely visual and placed deterministically, so it
 * never moves between visits. Kept outside the walkable footprint where it would block.
 */
const lawn = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, map: noiseTexture("#2f4a2b", "#3a5a33", 0.5, 60) });
const stone = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8, map: noiseTexture("#8c857a", "#9a9387", 0.35, 6) });
const hedgeMat = new THREE.MeshStandardMaterial({ color: "#244a2a", roughness: 0.9 });
const trunkMat = new THREE.MeshStandardMaterial({ color: "#4a3626", roughness: 0.9 });
const leafMats = ["#2c5a34", "#35663a", "#3f6f3a", "#2a4f33"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true }));
const trunkGeo = new THREE.CylinderGeometry(0.13, 0.2, 3.2, 8);
trunkGeo.translate(0, 1.6, 0);
const crownGeo = new THREE.IcosahedronGeometry(1.4, 1);
const boxGeo = new THREE.BoxGeometry(1, 1, 1);

function seeded(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function Trees({ spots }: { spots: Array<{ x: number; z: number; s: number; v: number }> }) {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<Array<THREE.InstancedMesh | null>>([]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, 0, t.z), q, new THREE.Vector3(t.s, t.s, t.s));
      trunks.current?.setMatrixAt(i, m);
    });
    if (trunks.current) trunks.current.instanceMatrix.needsUpdate = true;
    leafMats.forEach((_, k) => {
      const mesh = crowns.current[k];
      if (!mesh) return;
      let n = 0;
      spots.forEach((t, i) => {
        if (t.v !== k) return;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i);
        // Two-tier crown: a broad lower mass and a smaller top, so trees read as trees.
        m.compose(new THREE.Vector3(t.x, 2.7 * t.s + 0.5, t.z), q, new THREE.Vector3(t.s * 1.15, t.s, t.s * 1.15));
        mesh.setMatrixAt(n++, m);
        m.compose(new THREE.Vector3(t.x + 0.2 * t.s, 4.0 * t.s + 0.5, t.z - 0.15 * t.s), q, new THREE.Vector3(t.s * 0.72, t.s * 0.8, t.s * 0.72));
        mesh.setMatrixAt(n++, m);
      });
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }, [spots]);
  return (
    <>
      <instancedMesh ref={trunks} args={[trunkGeo, trunkMat, spots.length]} castShadow />
      {leafMats.map((mat, k) => (
        <instancedMesh
          key={k}
          ref={(r) => {
            crowns.current[k] = r;
          }}
          args={[crownGeo, mat, spots.length * 2]}
          castShadow
        />
      ))}
    </>
  );
}

export function Landscape() {
  const { trees, hedges, path } = useMemo(() => {
    const L = WORLD.layout;
    const hq = L.buildings.find((b) => b.id === "hq")!.bounds;
    const wh = L.buildings.find((b) => b.id === "fiber")!.bounds;
    // Walkway: HQ east entrance (z≈0) to the warehouse west entrance.
    const doorZ = (b: typeof hq, offset: number) => (b.minZ + b.maxZ) / 2 + offset;
    const path = { x0: hq.maxX, x1: wh.minX, z: doorZ(hq, 3), w: 4.4 };
    const trees: Array<{ x: number; z: number; s: number; v: number }> = [];
    let k = 0;
    const add = (x: number, z: number) => trees.push({ x, z, s: 0.8 + seeded(++k) * 0.6, v: Math.floor(seeded(k + 99) * 4) });
    // Rows north and south of the campus, and a small grove between the buildings.
    for (let x = L.bounds.minX - 4; x <= L.bounds.maxX + 4; x += 7) {
      add(x + seeded(x) * 2, L.bounds.minZ - 6 - seeded(x + 1) * 3);
      add(x + seeded(x + 2) * 2, L.bounds.maxZ + 6 + seeded(x + 3) * 3);
    }
    for (const z of [-22, -15, -8, 9, 15]) add(46 + seeded(z) * 1.5, z);
    // Hedges along both long facades of each building (outside the walls).
    const hedges: Array<{ x: number; z: number; w: number }> = [];
    for (const b of [hq, wh]) {
      hedges.push({ x: (b.minX + b.maxX) / 2, z: b.minZ - 1.2, w: b.maxX - b.minX - 4 });
      hedges.push({ x: (b.minX + b.maxX) / 2, z: b.maxZ + 1.2, w: b.maxX - b.minX - 4 });
    }
    return { trees, hedges, path };
  }, []);
  const L = WORLD.layout.bounds;
  return (
    <group>
      <mesh material={lawn} geometry={boxGeo} position={[(L.minX + L.maxX) / 2, -0.11, (L.minZ + L.maxZ) / 2]} scale={[L.maxX - L.minX + 120, 0.1, L.maxZ - L.minZ + 120]} receiveShadow />
      <mesh material={stone} geometry={boxGeo} position={[(path.x0 + path.x1) / 2, -0.02, path.z]} scale={[path.x1 - path.x0, 0.02, path.w]} receiveShadow />
      {/* Stone edging along the walkway */}
      {[-1, 1].map((s) => (
        <mesh key={s} material={hedgeMat} geometry={boxGeo} position={[(path.x0 + path.x1) / 2, 0.25, path.z + s * (path.w / 2 + 0.6)]} scale={[path.x1 - path.x0 - 2, 0.5, 0.6]} castShadow />
      ))}
      {hedges.map((h, i) => (
        <mesh key={i} material={hedgeMat} geometry={boxGeo} position={[h.x, 0.45, h.z]} scale={[h.w, 0.9, 1]} castShadow receiveShadow />
      ))}
      <Trees spots={trees} />
    </group>
  );
}
