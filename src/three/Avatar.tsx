"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { player } from "@/state/player";
import { useSettings } from "@/state/settings-store";
import { useWorld } from "@/state/world-store";

/**
 * The operator's avatar: a stylised, procedurally animated figure.
 * Animation is driven by real movement state (speed, grounded, interactions),
 * blending idle → walk → run. Colours come from the character settings.
 *
 * Phase 6 can swap this for a rigged glTF character without touching the controller,
 * because the controller only writes to `player` and this component only reads it.
 */
export function Avatar() {
  const mode = useWorld((s) => s.cameraMode);
  const body = useSettings((s) => s.avatarBody);
  const accent = useSettings((s) => s.avatarAccent);
  const skin = useSettings((s) => s.avatarSkin);

  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: body, roughness: 0.6, metalness: 0.2 }),
      accent: new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.5 }),
      skin: new THREE.MeshStandardMaterial({ color: skin, roughness: 0.7 }),
      dark: new THREE.MeshStandardMaterial({ color: "#0b0b0d", roughness: 0.5 }),
      marker: new THREE.MeshBasicMaterial({ color: accent }),
    }),
    [body, accent, skin],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const lLeg = useRef<THREE.Group>(null);
  const rLeg = useRef<THREE.Group>(null);
  const lArm = useRef<THREE.Group>(null);
  const rArm = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Mesh>(null);
  const phase = useRef(0);
  const amp = useRef(0);
  const gesture = useRef(0);
  const lastInteract = useRef(useWorld.getState().interactSeq);
  const lastYaw = useRef(player.bodyYaw);
  const lean = useRef(0);

  useFrame((state, dt) => {
    const g = root.current;
    if (!g) return;
    g.position.set(player.x, player.y, player.z);
    g.rotation.y = player.bodyYaw;

    const seq = useWorld.getState().interactSeq;
    if (seq !== lastInteract.current) {
      lastInteract.current = seq;
      gesture.current = 1;
    }
    gesture.current = Math.max(0, gesture.current - dt * 1.4);

    const running = player.speed > 4;
    const targetAmp = player.speed < 0.15 ? 0 : running ? 0.85 : 0.5;
    amp.current = THREE.MathUtils.damp(amp.current, targetAmp, 10, dt);
    phase.current += dt * (player.speed < 0.15 ? 0 : 2.6 + player.speed * 1.55);
    const s = Math.sin(phase.current);
    const t = state.clock.elapsedTime;

    const air = player.grounded ? 0 : 1;
    if (lLeg.current) lLeg.current.rotation.x = s * amp.current + air * 0.5;
    if (rLeg.current) rLeg.current.rotation.x = -s * amp.current + air * -0.3;
    if (lArm.current) lArm.current.rotation.x = -s * amp.current * 0.9 + Math.sin(t * 1.8) * 0.03;
    // Right arm swings while moving and raises forward for the interaction gesture.
    const wave = Math.sin(Math.min(gesture.current, 1) * Math.PI);
    if (rArm.current) rArm.current.rotation.x = s * amp.current * 0.9 - Math.sin(t * 1.8) * 0.03 + wave * 1.25;
    // Lean into turns, proportional to turn rate and speed.
    let turn = player.bodyYaw - lastYaw.current;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    lastYaw.current = player.bodyYaw;
    const turnRate = dt > 0 ? turn / dt : 0;
    lean.current = THREE.MathUtils.damp(lean.current, THREE.MathUtils.clamp(-turnRate * player.speed * 0.012, -0.18, 0.18), 8, dt);
    if (torso.current) {
      torso.current.position.y = Math.abs(s) * amp.current * 0.05 + Math.sin(t * 2) * 0.006;
      torso.current.rotation.x = THREE.MathUtils.damp(torso.current.rotation.x, running ? 0.14 : amp.current * 0.08, 6, dt);
      torso.current.rotation.z = lean.current;
    }
    if (marker.current) {
      marker.current.visible = useWorld.getState().cameraMode === "bird";
      marker.current.position.y = 2.6 + Math.sin(t * 3) * 0.15;
      marker.current.rotation.y = t;
    }
  });

  return (
    <group ref={root} visible={mode !== "first"}>
      <group ref={torso}>
        {/* Legs (pivot at hips) */}
        <group ref={lLeg} position={[-0.1, 0.92, 0]}>
          <mesh material={mats.body} position={[0, -0.42, 0]}>
            <capsuleGeometry args={[0.075, 0.68, 6, 12]} />
          </mesh>
          <mesh material={mats.dark} position={[0, -0.88, -0.05]}>
            <boxGeometry args={[0.12, 0.07, 0.26]} />
          </mesh>
        </group>
        <group ref={rLeg} position={[0.1, 0.92, 0]}>
          <mesh material={mats.body} position={[0, -0.42, 0]}>
            <capsuleGeometry args={[0.075, 0.68, 6, 12]} />
          </mesh>
          <mesh material={mats.dark} position={[0, -0.88, -0.05]}>
            <boxGeometry args={[0.12, 0.07, 0.26]} />
          </mesh>
        </group>
        {/* Torso */}
        <mesh material={mats.body} position={[0, 1.22, 0]}>
          <capsuleGeometry args={[0.19, 0.38, 6, 16]} />
        </mesh>
        <mesh material={mats.accent} position={[0, 1.36, -0.17]}>
          <boxGeometry args={[0.22, 0.025, 0.03]} />
        </mesh>
        {/* Arms (pivot at shoulders) */}
        <group ref={lArm} position={[-0.27, 1.43, 0]}>
          <mesh material={mats.body} position={[0, -0.3, 0]}>
            <capsuleGeometry args={[0.058, 0.5, 6, 12]} />
          </mesh>
          <mesh material={mats.skin} position={[0, -0.62, 0]}>
            <sphereGeometry args={[0.055, 12, 12]} />
          </mesh>
        </group>
        <group ref={rArm} position={[0.27, 1.43, 0]}>
          <mesh material={mats.body} position={[0, -0.3, 0]}>
            <capsuleGeometry args={[0.058, 0.5, 6, 12]} />
          </mesh>
          <mesh material={mats.skin} position={[0, -0.62, 0]}>
            <sphereGeometry args={[0.055, 12, 12]} />
          </mesh>
        </group>
        {/* Head */}
        <mesh material={mats.skin} position={[0, 1.55, 0]}>
          <cylinderGeometry args={[0.05, 0.06, 0.08, 12]} />
        </mesh>
        <mesh material={mats.skin} position={[0, 1.68, 0]}>
          <sphereGeometry args={[0.12, 24, 24]} />
        </mesh>
        <mesh material={mats.dark} position={[0, 1.71, -0.085]}>
          <boxGeometry args={[0.17, 0.045, 0.06]} />
        </mesh>
      </group>
      {/* Soft contact shadow (shadows are baked once, so moving things use a blob) */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.01} renderOrder={1}>
        <circleGeometry args={[0.42, 24]} />
        <meshBasicMaterial color="#000" transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <mesh ref={marker} material={mats.marker} rotation-x={Math.PI}>
        <coneGeometry args={[0.35, 0.7, 4]} />
      </mesh>
    </group>
  );
}
