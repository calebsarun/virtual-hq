"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { WORLD } from "@/domain/world";

/** Architectural planters: dark stone pot with layered foliage. Instanced for speed. */
export function Props() {
  const plants = WORLD.props.filter((p) => p.kind === "plant");
  const { pot, soil, leaves, leafMat, potMat, soilMat } = useMemo(() => {
    return {
      pot: new THREE.CylinderGeometry(0.3, 0.24, 0.6, 24),
      soil: new THREE.CylinderGeometry(0.28, 0.28, 0.02, 24),
      leaves: new THREE.IcosahedronGeometry(0.32, 1),
      potMat: new THREE.MeshStandardMaterial({ color: "#2a2a2e", roughness: 0.55, metalness: 0.3 }),
      soilMat: new THREE.MeshStandardMaterial({ color: "#1a1612", roughness: 1 }),
      leafMat: new THREE.MeshStandardMaterial({ color: "#34472f", roughness: 0.8, flatShading: true }),
    };
  }, []);
  return (
    <>
      {plants.map((p) => (
        <group key={p.id} position={[p.x, 0, p.z]} scale={p.scale}>
          <mesh geometry={pot} material={potMat} position-y={0.3} castShadow receiveShadow />
          <mesh geometry={soil} material={soilMat} position-y={0.6} />
          {[
            [0, 0.95, 0, 1],
            [0.12, 1.25, 0.05, 0.8],
            [-0.1, 1.2, -0.08, 0.75],
            [0.02, 1.5, 0.02, 0.55],
          ].map(([x, y, z, s], i) => (
            <mesh key={i} geometry={leaves} material={leafMat} position={[x, y, z]} scale={s} rotation={[i, i * 1.3, 0]} castShadow />
          ))}
          <mesh position-y={0.75} material={potMat}>
            <cylinderGeometry args={[0.02, 0.025, 0.4, 6]} />
          </mesh>
        </group>
      ))}
    </>
  );
}
