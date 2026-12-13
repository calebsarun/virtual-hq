"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { route } from "@/state/nav";
import { player } from "@/state/player";

const MAX_DOTS = 60;
const ringMat = new THREE.MeshBasicMaterial({ color: "#d4b26a", transparent: true, opacity: 0.9, depthWrite: false });
const dotMat = new THREE.MeshBasicMaterial({ color: "#d4b26a", transparent: true, opacity: 0.55, depthWrite: false });
const dummy = new THREE.Object3D();

/** Destination ring and a dotted trail along the remaining click-to-move route. */
export function NavMarker() {
  const ring = useRef<THREE.Mesh>(null);
  const dots = useRef<THREE.InstancedMesh>(null);
  useFrame(({ clock }) => {
    const active = route.active && route.goal;
    if (ring.current) {
      ring.current.visible = !!active;
      if (active) {
        const s = 1 + Math.sin(clock.elapsedTime * 5) * 0.08;
        ring.current.position.set(route.goal!.x, 0.02, route.goal!.z);
        ring.current.scale.setScalar(s);
      }
    }
    const im = dots.current;
    if (!im) return;
    let n = 0;
    if (active) {
      // Dots every 0.7 m from the character along the remaining waypoints.
      let px = player.x;
      let pz = player.z;
      let carry = 0.7;
      for (let i = route.index; i < route.points.length && n < MAX_DOTS; i++) {
        const q = route.points[i];
        const len = Math.hypot(q.x - px, q.z - pz);
        let t = carry;
        while (t < len - 0.5 && n < MAX_DOTS) {
          dummy.position.set(px + ((q.x - px) * t) / len, 0.02, pz + ((q.z - pz) * t) / len);
          dummy.updateMatrix();
          im.setMatrixAt(n++, dummy.matrix);
          t += 0.7;
        }
        carry = t - len;
        px = q.x;
        pz = q.z;
      }
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <mesh ref={ring} material={ringMat} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.32, 0.4, 48]} />
      </mesh>
      <instancedMesh ref={dots} args={[undefined, undefined, MAX_DOTS]} material={dotMat} rotation-x={0}>
        <cylinderGeometry args={[0.05, 0.05, 0.005, 12]} />
      </instancedMesh>
    </>
  );
}
