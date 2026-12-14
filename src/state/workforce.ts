/**
 * Where each character is drawn right now. Written by the workforce simulation every
 * frame; read by Locate, proximity targeting and the profile panel. These positions are
 * AMBIENT (life-like idle movement around a person's assigned spot), not tracked
 * locations of real people.
 */
export const npcPos = new Map<string, { x: number; z: number; activity: string }>();

export const PERSON_PREFIX = "person:";
export const personTarget = (key: string) => `${PERSON_PREFIX}${key}`;
export const isPersonTarget = (id: string | null | undefined): id is string => !!id && id.startsWith(PERSON_PREFIX);
export const personKeyOf = (id: string) => id.slice(PERSON_PREFIX.length);

/** Nearest character in front of the player within reach, for the E prompt. */
export function pickPerson(pos: { x: number; z: number }, facing: { x: number; z: number }, reach = 1.8) {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const [key, p] of npcPos) {
    const dx = p.x - pos.x;
    const dz = p.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d > reach || d < 0.01) continue;
    const dot = (dx * facing.x + dz * facing.z) / d;
    if (dot < 0.35) continue;
    const score = d * (2 - dot);
    if (score < bestScore) {
      bestScore = score;
      best = key;
    }
  }
  return best;
}
