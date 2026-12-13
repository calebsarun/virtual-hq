import { WORLD, buildNavGrid, type NavGrid, type Vec2 } from "@/domain/world";
import { PLAYER_RADIUS } from "./player";

let grid: NavGrid | null = null;

/** The walkable grid, built once on first use (~tens of ms). */
export function navGrid(): NavGrid {
  if (!grid) grid = buildNavGrid(WORLD.layout.bounds, WORLD.colliders, PLAYER_RADIUS);
  return grid;
}

/** The player's current route, read by the path marker renderer. */
export const route = {
  active: false,
  points: [] as Vec2[],
  index: 0,
  goal: null as Vec2 | null,
};
