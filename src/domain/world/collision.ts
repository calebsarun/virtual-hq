import type { Collider } from "./types";

/**
 * Lightweight 2D collision for a circular character on the floor plane against
 * axis-aligned boxes. The building is made of straight walls and rectangular
 * furniture, so this is exact for our geometry and far cheaper than a physics engine.
 */

export interface Vec2 {
  x: number;
  z: number;
}

/** Pushes a circle out of a single box. Returns the corrected position, or null if not overlapping. */
export function resolveCircleBox(p: Vec2, radius: number, b: Collider): Vec2 | null {
  const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
  const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) return null;

  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    const push = radius - d;
    return { x: p.x + (dx / d) * push, z: p.z + (dz / d) * push };
  }
  // Centre is inside the box: push out along the axis of least penetration.
  const left = p.x - b.minX + radius;
  const right = b.maxX - p.x + radius;
  const top = p.z - b.minZ + radius;
  const bottom = b.maxZ - p.z + radius;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: b.minX - radius, z: p.z };
  if (m === right) return { x: b.maxX + radius, z: p.z };
  if (m === top) return { x: p.x, z: b.minZ - radius };
  return { x: p.x, z: b.maxZ + radius };
}

/**
 * Moves a circle from `from` by `delta`, sliding along walls.
 * Large moves are split into sub-steps so fast movement cannot tunnel through thin walls.
 */
export function moveWithCollision(from: Vec2, delta: Vec2, radius: number, colliders: Collider[]): Vec2 {
  const dist = Math.hypot(delta.x, delta.z);
  const steps = Math.max(1, Math.ceil(dist / (radius * 0.5)));
  let p = { ...from };
  for (let s = 0; s < steps; s++) {
    p = { x: p.x + delta.x / steps, z: p.z + delta.z / steps };
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of colliders) {
        // Cheap broad-phase rejection.
        if (p.x + radius < c.minX || p.x - radius > c.maxX || p.z + radius < c.minZ || p.z - radius > c.maxZ) continue;
        const r = resolveCircleBox(p, radius, c);
        if (r) {
          p = r;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  return p;
}

/** True if a circle at `p` overlaps any collider. */
export function isBlocked(p: Vec2, radius: number, colliders: Collider[]): boolean {
  return colliders.some((c) => resolveCircleBox(p, radius, c) !== null);
}
