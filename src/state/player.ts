import { HQ_LAYOUT } from "@/domain/world";

/**
 * Per-frame player state. Kept outside React/Zustand on purpose: it changes 60
 * times a second and only the render loop reads it. UI-relevant facts derived
 * from it (current department, targeted object) are pushed to the world store
 * only when they change.
 */
export const player = {
  x: HQ_LAYOUT.spawn.x,
  y: 0,
  z: HQ_LAYOUT.spawn.z,
  vy: 0,
  /** Camera/look yaw. 0 = looking north (-Z). Positive turns left (counter-clockwise from above). */
  yaw: HQ_LAYOUT.spawn.yaw,
  pitch: -0.25,
  /** Look targets; the rendered yaw/pitch ease towards these for fluid mouse look. */
  yawTarget: HQ_LAYOUT.spawn.yaw,
  pitchTarget: -0.25,
  /** Horizontal velocity, m/s (eased for acceleration / deceleration). */
  vx: 0,
  vz: 0,
  /** Direction the avatar body faces (third person). */
  bodyYaw: HQ_LAYOUT.spawn.yaw,
  /** Horizontal speed this frame, m/s (drives walk/run animation). */
  speed: 0,
  grounded: true,
  sprinting: false,
};

/** Bird's-eye camera focus point and zoom, also mutable per-frame state. */
export const birdView = {
  x: 0,
  z: -3,
  height: 60,
};

export const PLAYER_RADIUS = 0.35;
export const EYE_HEIGHT = 1.65;
