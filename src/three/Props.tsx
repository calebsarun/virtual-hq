"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { WORLD } from "@/domain/world";

const LEAVES: Array<[number, number, number, number]> = [
  [0, 0.95, 0, 1],
  [0.12, 1.25, 0.05, 0.8],
  [-0.1, 1.2, -0.08, 0.75],
  [0.02, 1.5, 0.02, 0.55],
];

/** Architectural planters: dark stone pot with layered foliage. Instanced: four draws for every plant. */
export function Props() {
  const plants = WORLD.props.filter((p) => p.kind === "plant");
  const g = useMemo(
    () => ({
      pot: new THREE.CylinderGeometry(0.3, 0.24, 0.6, 16),
      soil: new THREE.CylinderGeometry(0.28, 0.28, 0.02, 16),
      leaves: new THREE.IcosahedronGeometry(0.32, 1),
      stem: new THREE.CylinderGeometry(0.02, 0.025, 0.4, 6),
      potMat: new THREE.MeshStandardMaterial({ color: "#2a2a2e", roughness: 0.55, metalness: 0.3 }),
      soilMat: new THREE.MeshStandardMaterial({ color: "#1a1612", roughness: 1 }),
      leafMat: new THREE.MeshStandardMaterial({ color: "#34472f", roughness: 0.8, flatShading: true }),
    }),
    [],
  );
  const pot = useRef<THREE.InstancedMesh>(null);
  const soil = useRef<THREE.InstancedMesh>(null);
  const stem = useRef<THREE.InstancedMesh>(null);
  const leaves = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const base = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    plants.forEach((p, i) => {
      base.compose(v.set(p.x, 0, p.z), q.identity(), s.setScalar(p.scale));
      pot.current?.setMatrixAt(i, m.makeTranslation(0, 0.3, 0).premultiply(base));
      soil.current?.setMatrixAt(i, m.makeTranslation(0, 0.6, 0).premultiply(base));
      stem.current?.setMatrixAt(i, m.makeTranslation(0, 0.75, 0).premultiply(base));
      LEAVES.forEach(([x, y, z, sc], k) => {
        m.compose(v.set(x, y, z), q.setFromEuler(e.set(k, k * 1.3, 0)), s.setScalar(sc)).premultiply(base);
        leaves.current?.setMatrixAt(i * LEAVES.length + k, m);
      });
    });
    for (const r of [pot, soil, stem, leaves]) {
      if (!r.current) continue;
      r.current.instanceMatrix.needsUpdate = true;
      r.current.computeBoundingSphere();
    }
  }, [plants]);
  if (!plants.length) return null;
  return (
    <>
      <instancedMesh ref={pot} args={[g.pot, g.potMat, plants.length]} castShadow receiveShadow />
      <instancedMesh ref={soil} args={[g.soil, g.soilMat, plants.length]} />
      <instancedMesh ref={stem} args={[g.stem, g.potMat, plants.length]} />
      <instancedMesh ref={leaves} args={[g.leaves, g.leafMat, plants.length * LEAVES.length]} castShadow />
    </>
  );
}
