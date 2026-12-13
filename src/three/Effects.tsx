"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import type { GraphicsQuality } from "@/state/settings-store";

/**
 * Image-based lighting for reflections. The environment is built locally from a few
 * soft "light panels" (no downloaded HDR), giving metal, glass and the polished floor
 * believable warm reflections.
 */
export function StudioEnvironment() {
  return (
    <Environment resolution={256} frames={1} environmentIntensity={0.45}>
      <color attach="background" args={["#0a0a0d"]} />
      <Lightformer form="rect" intensity={2.2} color="#ffe2b8" position={[0, 6, -8]} scale={[12, 1.2, 1]} />
      <Lightformer form="rect" intensity={1.6} color="#ffffff" position={[-10, 5, 0]} rotation-y={Math.PI / 2} scale={[10, 1, 1]} />
      <Lightformer form="rect" intensity={1.6} color="#ffffff" position={[10, 5, 0]} rotation-y={-Math.PI / 2} scale={[10, 1, 1]} />
      <Lightformer form="ring" intensity={1.2} color="#d4b26a" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={4} />
      <Lightformer form="rect" intensity={0.6} color="#9fb2c8" position={[0, 2, 10]} rotation-y={Math.PI} scale={[16, 3, 1]} />
    </Environment>
  );
}

/**
 * Post-processing: ambient occlusion grounds furniture and corners, gentle bloom makes
 * light strips and screens glow, SMAA smooths edges. Scaled down by quality preset and
 * switched off entirely in Simplified mode.
 */
export function Effects({ quality }: { quality: GraphicsQuality }) {
  if (quality === "performance") return null;
  const high = quality === "high";
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <N8AO aoRadius={1.1} distanceFalloff={0.6} intensity={high ? 2.4 : 2} quality={high ? "high" : "medium"} halfRes={!high} />
      <Bloom mipmapBlur intensity={high ? 0.55 : 0.4} luminanceThreshold={0.82} luminanceSmoothing={0.2} />
      <Vignette offset={0.32} darkness={0.55} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
    </EffectComposer>
  );
}
