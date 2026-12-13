import { buildColliders, buildDoors, buildWalls } from "./geometry";
import { HQ_LAYOUT } from "./hq-layout";
import { buildInteractables } from "./interaction";
import type { WorldLayout } from "./types";

export * from "./types";
export * from "./geometry";
export * from "./collision";
export * from "./interaction";
export { HQ_LAYOUT } from "./hq-layout";

/** Everything the 3D engine needs, derived once from a layout definition. */
export function compileWorld(layout: WorldLayout) {
  const walls = buildWalls(layout);
  return {
    layout,
    walls,
    doors: buildDoors(layout),
    colliders: buildColliders(layout, walls),
    interactables: buildInteractables(layout),
  };
}

export type CompiledWorld = ReturnType<typeof compileWorld>;

export const WORLD = compileWorld(HQ_LAYOUT);
