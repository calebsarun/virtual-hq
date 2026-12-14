import { buildColliders, buildDoors, buildWalls } from "./geometry";
import { HQ_LAYOUT } from "./hq-layout";
import { buildInteractables } from "./interaction";
import { buildProps, propColliders } from "./props";
import type { WorldLayout } from "./types";

export * from "./types";
export * from "./geometry";
export * from "./collision";
export * from "./interaction";
export * from "./navigation";
export * from "./props";
export { HQ_LAYOUT, HQ_BUILDING } from "./hq-layout";
export * from "./fiber-layout";

/** Everything the 3D engine needs, derived once from a layout definition. */
export function compileWorld(layout: WorldLayout) {
  const walls = buildWalls(layout);
  const props = buildProps(layout);
  return {
    layout,
    walls,
    props,
    doors: buildDoors(layout),
    colliders: [...buildColliders(layout, walls), ...propColliders(props)],
    interactables: buildInteractables(layout),
  };
}

export type CompiledWorld = ReturnType<typeof compileWorld>;

export const WORLD = compileWorld(HQ_LAYOUT);
