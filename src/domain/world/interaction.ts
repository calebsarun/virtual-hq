import { approachPoint, workstationWorld } from "./geometry";
import type { WorldLayout } from "./types";

export interface Interactable {
  id: string;
  departmentId: string;
  /** World position of the object. */
  x: number;
  z: number;
  /** Max distance from which it can be used. */
  range: number;
}

export function buildInteractables(layout: WorldLayout): Interactable[] {
  return layout.departments.flatMap((dept) =>
    dept.workstations.map((ws) => {
      const p = workstationWorld(dept, ws);
      const a = approachPoint(dept, ws);
      // Range covers the approach point plus some slack.
      const range = Math.hypot(a.x - p.x, a.z - p.z) + 1.1;
      return { id: ws.id, departmentId: dept.id, x: p.x, z: p.z, range };
    }),
  );
}

/**
 * Picks the interactable the user is most plausibly targeting.
 * When a facing direction is given (first/third person), objects behind the user are ignored
 * and objects closer to the view direction are preferred.
 */
export function pickInteractable(
  items: Interactable[],
  pos: { x: number; z: number },
  facing: { x: number; z: number } | null,
): Interactable | null {
  let best: Interactable | null = null;
  let bestScore = Infinity;
  for (const it of items) {
    const dx = it.x - pos.x;
    const dz = it.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d > it.range) continue;
    let score = d;
    if (facing && d > 0.01) {
      const dot = (dx * facing.x + dz * facing.z) / d;
      if (dot < 0.2) continue;
      score = d * (2 - dot);
    }
    if (score < bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return best;
}
