import type { Collider, WorldLayout } from "./types";

/** Static decorative props generated from the layout (they still collide). */
export interface PropDef {
  id: string;
  kind: "plant";
  x: number;
  z: number;
  scale: number;
}

const PLANT_HALF = 0.35;

export function buildProps(layout: WorldLayout): PropDef[] {
  const out: PropDef[] = [];
  for (const d of layout.departments) {
    if (d.status !== "operational" || d.walls === false || d.buildingId !== "hq") continue;
    const inset = 1.1;
    const corners = [
      [d.rect.minX + inset, d.rect.minZ + inset],
      [d.rect.maxX - inset, d.rect.minZ + inset],
      [d.rect.minX + inset, d.rect.maxZ - inset],
      [d.rect.maxX - inset, d.rect.maxZ - inset],
    ];
    corners.forEach(([x, z], i) => out.push({ id: `${d.id}.plant.${i}`, kind: "plant", x, z, scale: 1 + (i % 2) * 0.15 }));
  }
  const b = layout.buildings.find((x) => x.id === "hq")!.bounds;
  for (const [i, x] of [b.minX + 1.1].entries()) {
    for (const [j, z] of [-2.6, 2.6].entries()) out.push({ id: `corridor.plant.${i}${j}`, kind: "plant", x, z, scale: 1.2 });
  }
  return out;
}

export function propColliders(props: PropDef[]): Collider[] {
  return props.map((p) => ({ id: p.id, minX: p.x - PLANT_HALF, maxX: p.x + PLANT_HALF, minZ: p.z - PLANT_HALF, maxZ: p.z + PLANT_HALF }));
}
