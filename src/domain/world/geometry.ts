import type {
  Collider,
  DepartmentDef,
  Door,
  DoorPlacement,
  Rect,
  Side,
  WallSegment,
  WorkstationDef,
  WorldLayout,
} from "./types";

export const WALL_THICKNESS = 0.2;
/** Footprint of a desk workstation (local, before rotation): width along X, depth along Z. */
export const DESK_SIZE = { w: 1.8, d: 0.9 };
export const CONSOLE_RADIUS = { "command-console": 1.6, "department-console": 0.55 } as const;
/** How far in front of a workstation the user stands to use it. */
export const APPROACH_DISTANCE = 1.3;

export function rectCenter(r: Rect) {
  return { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
}

export function rectContains(r: Rect, x: number, z: number) {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

/**
 * Splits one side of a rectangle into wall segments, leaving gaps for doors.
 * Returns the [start, end] intervals along the wall's own axis that are solid.
 */
export function solidIntervals(start: number, end: number, center: number, doors: Door[]): Array<[number, number]> {
  const gaps = doors
    .map((d) => [center + d.offset - d.width / 2, center + d.offset + d.width / 2] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let cursor = start;
  for (const [g0, g1] of gaps) {
    if (g0 > cursor) out.push([cursor, Math.min(g0, end)]);
    cursor = Math.max(cursor, g1);
  }
  if (cursor < end) out.push([cursor, end]);
  return out.filter(([a, b]) => b - a > 0.01);
}

function sideWalls(dept: DepartmentDef, side: Side, height: number): WallSegment[] {
  const { rect } = dept;
  const doors = dept.doors.filter((d) => d.side === side);
  const c = rectCenter(rect);
  const horizontal = side === "north" || side === "south";
  const fixed = side === "north" ? rect.minZ : side === "south" ? rect.maxZ : side === "west" ? rect.minX : rect.maxX;
  const [start, end] = horizontal ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ];
  const intervals = solidIntervals(start, end, horizontal ? c.x : c.z, doors);
  // Walls with a door face the corridor and are glass; the rest are solid partitions.
  const material = doors.length > 0 ? "glass" : "solid";
  return intervals.map(([a, b], i) => {
    const mid = (a + b) / 2;
    const len = b - a;
    return horizontal
      ? { id: `${dept.id}.${side}.${i}`, cx: mid, cz: fixed, sx: len, sz: WALL_THICKNESS, height, material, departmentId: dept.id }
      : { id: `${dept.id}.${side}.${i}`, cx: fixed, cz: mid, sx: WALL_THICKNESS, sz: len, height, material, departmentId: dept.id };
  });
}

export function buildWalls(layout: WorldLayout): WallSegment[] {
  const h = layout.wallHeight;
  const walls: WallSegment[] = [];
  for (const dept of layout.departments) {
    for (const side of ["north", "south", "east", "west"] as const) walls.push(...sideWalls(dept, side, h));
  }
  const b = layout.bounds;
  const eh = h + 0.5;
  const t = WALL_THICKNESS * 2;
  walls.push(
    { id: "exterior.north", cx: (b.minX + b.maxX) / 2, cz: b.minZ, sx: b.maxX - b.minX + t, sz: t, height: eh, material: "exterior" },
    { id: "exterior.south", cx: (b.minX + b.maxX) / 2, cz: b.maxZ, sx: b.maxX - b.minX + t, sz: t, height: eh, material: "exterior" },
    { id: "exterior.west", cx: b.minX, cz: (b.minZ + b.maxZ) / 2, sx: t, sz: b.maxZ - b.minZ, height: eh, material: "exterior" },
    { id: "exterior.east", cx: b.maxX, cz: (b.minZ + b.maxZ) / 2, sx: t, sz: b.maxZ - b.minZ, height: eh, material: "exterior" },
  );
  return walls;
}

export function buildDoors(layout: WorldLayout): DoorPlacement[] {
  const out: DoorPlacement[] = [];
  for (const dept of layout.departments) {
    const c = rectCenter(dept.rect);
    dept.doors.forEach((d, i) => {
      const horizontal = d.side === "north" || d.side === "south";
      const fixed = d.side === "north" ? dept.rect.minZ : d.side === "south" ? dept.rect.maxZ : d.side === "west" ? dept.rect.minX : dept.rect.maxX;
      out.push({
        id: `${dept.id}.door.${i}`,
        departmentId: dept.id,
        cx: horizontal ? c.x + d.offset : fixed,
        cz: horizontal ? fixed : c.z + d.offset,
        width: d.width,
        axis: horizontal ? "x" : "z",
        side: d.side,
      });
    });
  }
  return out;
}

/** World-space placement of a workstation. */
export function workstationWorld(dept: DepartmentDef, ws: WorkstationDef) {
  const c = rectCenter(dept.rect);
  return { x: c.x + ws.x, z: c.z + ws.z, rotation: ws.rotation };
}

/** Direction the user faces when using a workstation (unit vector on the floor). */
export function workstationFacing(rotation: number) {
  return { x: -Math.sin(rotation), z: -Math.cos(rotation) };
}

/** Where the user should stand to use a workstation, and the yaw to face it. */
export function approachPoint(dept: DepartmentDef, ws: WorkstationDef) {
  const p = workstationWorld(dept, ws);
  const f = workstationFacing(ws.rotation);
  const dist = ws.kind === "command-console" ? CONSOLE_RADIUS["command-console"] + 1.1 : APPROACH_DISTANCE;
  return { x: p.x - f.x * dist, z: p.z - f.z * dist, yaw: ws.rotation };
}

/** Axis-aligned collider footprint of a workstation in world space. */
export function workstationCollider(dept: DepartmentDef, ws: WorkstationDef): Collider {
  const p = workstationWorld(dept, ws);
  if (ws.kind !== "desk") {
    const r = CONSOLE_RADIUS[ws.kind];
    return { id: ws.id, minX: p.x - r, maxX: p.x + r, minZ: p.z - r, maxZ: p.z + r };
  }
  // Rotations are multiples of 90°, so the footprint stays axis-aligned.
  const quarter = Math.round(ws.rotation / (Math.PI / 2));
  const swap = Math.abs(quarter) % 2 === 1;
  const hw = (swap ? DESK_SIZE.d : DESK_SIZE.w) / 2;
  const hd = (swap ? DESK_SIZE.w : DESK_SIZE.d) / 2;
  return { id: ws.id, minX: p.x - hw, maxX: p.x + hw, minZ: p.z - hd, maxZ: p.z + hd };
}

export function buildColliders(layout: WorldLayout, walls = buildWalls(layout)): Collider[] {
  const colliders: Collider[] = walls.map((w) => ({
    id: w.id,
    minX: w.cx - w.sx / 2,
    maxX: w.cx + w.sx / 2,
    minZ: w.cz - w.sz / 2,
    maxZ: w.cz + w.sz / 2,
  }));
  for (const dept of layout.departments) {
    for (const ws of dept.workstations) colliders.push(workstationCollider(dept, ws));
  }
  return colliders;
}

/** Which department (if any) contains the given floor point. */
export function departmentAt(layout: WorldLayout, x: number, z: number): DepartmentDef | null {
  return layout.departments.find((d) => rectContains(d.rect, x, z)) ?? null;
}

export function findWorkstation(layout: WorldLayout, id: string) {
  for (const dept of layout.departments) {
    const ws = dept.workstations.find((w) => w.id === id);
    if (ws) return { dept, ws };
  }
  return null;
}

/** Outward unit normal of a room side. */
export function sideNormal(side: Side) {
  switch (side) {
    case "north":
      return { x: 0, z: -1 };
    case "south":
      return { x: 0, z: 1 };
    case "east":
      return { x: 1, z: 0 };
    case "west":
      return { x: -1, z: 0 };
  }
}
