import { describe, expect, it } from "vitest";
import {
  HQ_LAYOUT,
  WORLD,
  approachPoint,
  departmentAt,
  isBlocked,
  moveWithCollision,
  pickInteractable,
  rectContains,
  resolveCircleBox,
  solidIntervals,
  workstationCollider,
  workstationWorld,
} from "@/domain/world";

const R = 0.35;

describe("layout data", () => {
  it("has unique department and workstation ids", () => {
    const deptIds = HQ_LAYOUT.departments.map((d) => d.id);
    expect(new Set(deptIds).size).toBe(deptIds.length);
    const wsIds = HQ_LAYOUT.departments.flatMap((d) => d.workstations.map((w) => w.id));
    expect(new Set(wsIds).size).toBe(wsIds.length);
  });

  it("includes the required departments", () => {
    const ids = HQ_LAYOUT.departments.map((d) => d.id);
    for (const id of ["executive", "content-studio", "recruiting", "marketing", "sales", "support", "finance", "rnd", "admin", "hr"]) {
      expect(ids).toContain(id);
    }
  });

  it("keeps every room inside its building and rooms do not overlap", () => {
    const ds = HQ_LAYOUT.departments;
    for (const d of ds) {
      const b = HQ_LAYOUT.buildings.find((x) => x.id === d.buildingId)!.bounds;
      expect(d.rect.minX).toBeGreaterThan(b.minX);
      expect(d.rect.maxX).toBeLessThan(b.maxX);
      expect(d.rect.minZ).toBeGreaterThan(b.minZ);
      expect(d.rect.maxZ).toBeLessThan(b.maxZ);
    }
    for (let i = 0; i < ds.length; i++)
      for (let j = i + 1; j < ds.length; j++) {
        const a = ds[i].rect;
        const c = ds[j].rect;
        const overlap = a.minX < c.maxX && a.maxX > c.minX && a.minZ < c.maxZ && a.maxZ > c.minZ;
        expect(overlap, `${ds[i].id} overlaps ${ds[j].id}`).toBe(false);
      }
  });

  it("places every workstation and its approach point inside its room, reachable", () => {
    for (const d of HQ_LAYOUT.departments) {
      for (const ws of d.workstations) {
        const p = workstationWorld(d, ws);
        expect(rectContains(d.rect, p.x, p.z), ws.id).toBe(true);
        const a = approachPoint(d, ws);
        expect(rectContains(d.rect, a.x, a.z), `${ws.id} approach`).toBe(true);
        expect(isBlocked(a, R, WORLD.colliders), `${ws.id} approach blocked`).toBe(false);
      }
    }
  });

  it("spawns the player in free space in the corridor", () => {
    const s = HQ_LAYOUT.spawn;
    expect(departmentAt(HQ_LAYOUT, s.x, s.z)).toBeNull();
    expect(isBlocked(s, R, WORLD.colliders)).toBe(false);
  });
});

describe("wall generation", () => {
  it("leaves gaps for doors", () => {
    expect(solidIntervals(-5, 5, 0, [{ side: "south", offset: 0, width: 2 }])).toEqual([
      [-5, -1],
      [1, 5],
    ]);
    expect(solidIntervals(0, 10, 5, [])).toEqual([[0, 10]]);
  });

  it("creates one door placement per door and glass on door walls", () => {
    const doorCount =
      HQ_LAYOUT.departments.reduce((n, d) => n + d.doors.length, 0) + HQ_LAYOUT.buildings.reduce((n, b) => n + b.doors.length, 0);
    expect(WORLD.doors.length).toBe(doorCount);
    const execSouth = WORLD.walls.filter((w) => w.id.startsWith("executive.south"));
    expect(execSouth.length).toBe(2);
    expect(execSouth.every((w) => w.material === "glass")).toBe(true);
  });

  it("rotated desks swap their footprint", () => {
    const exec = HQ_LAYOUT.departments.find((d) => d.id === "executive")!;
    const side = exec.workstations.find((w) => w.id === "executive.performance")!;
    const c = workstationCollider(exec, side);
    expect(c.maxZ - c.minZ).toBeGreaterThan(c.maxX - c.minX);
  });
});

describe("collision", () => {
  const box = { id: "b", minX: 0, maxX: 1, minZ: 0, maxZ: 1 };

  it("pushes a circle out of a box", () => {
    const r = resolveCircleBox({ x: -0.2, z: 0.5 }, R, box)!;
    expect(r.x).toBeCloseTo(-R);
    expect(resolveCircleBox({ x: -1, z: 0.5 }, R, box)).toBeNull();
  });

  it("walks out of the HQ's east entrance and is stopped by the far warehouse wall", () => {
    const start = { x: 0, z: 0 };
    const end = moveWithCollision(start, { x: 300, z: 0 }, R, WORLD.colliders);
    const fiber = HQ_LAYOUT.buildings.find((b) => b.id === "fiber")!;
    expect(end.x).toBeLessThan(fiber.bounds.maxX);
    expect(end.x).toBeGreaterThan(fiber.bounds.maxX - 1);
  });

  it("stops the player at a solid exterior wall", () => {
    const hq = HQ_LAYOUT.buildings.find((b) => b.id === "hq")!;
    const end = moveWithCollision({ x: 0, z: 0 }, { x: -300, z: 0 }, R, WORLD.colliders);
    expect(end.x).toBeGreaterThan(hq.bounds.minX);
    expect(end.x).toBeLessThan(hq.bounds.minX + 1);
  });

  it("does not let the player walk through a glass wall", () => {
    // Standing in the corridor in front of the Content Studio's solid glass, walking north.
    const end = moveWithCollision({ x: -32, z: -2 }, { x: 0, z: -5 }, R, WORLD.colliders);
    expect(end.z).toBeGreaterThan(-4);
  });

  it("lets the player walk through a doorway", () => {
    const end = moveWithCollision({ x: 0, z: 2 }, { x: 0, z: -8 }, R, WORLD.colliders);
    expect(end.z).toBeLessThan(-4);
    expect(departmentAt(HQ_LAYOUT, end.x, end.z)?.id).toBe("executive");
  });
});

describe("interaction", () => {
  it("picks the workstation in front of the player", () => {
    const studio = HQ_LAYOUT.departments.find((d) => d.id === "content-studio")!;
    const ws = studio.workstations.find((w) => w.id === "content.scriptwriter")!;
    const a = approachPoint(studio, ws);
    const hit = pickInteractable(WORLD.interactables, a, { x: 0, z: -1 });
    expect(hit?.id).toBe("content.scriptwriter");
    // Facing away: nothing is targeted.
    expect(pickInteractable(WORLD.interactables, a, { x: 0, z: 1 })?.id).not.toBe("content.scriptwriter");
  });

  it("finds nothing in the empty corridor", () => {
    expect(pickInteractable(WORLD.interactables, HQ_LAYOUT.spawn, { x: 1, z: 0 })).toBeNull();
  });
});

import { buildNavGrid, findPath, lineOfSight, pathLength } from "@/domain/world";

describe("navigation", () => {
  const grid = buildNavGrid(HQ_LAYOUT.bounds, WORLD.colliders, R);

  it("finds a path from the corridor to every workstation without crossing walls", () => {
    for (const d of HQ_LAYOUT.departments) {
      for (const ws of d.workstations) {
        const goal = approachPoint(d, ws);
        const path = findPath(grid, HQ_LAYOUT.spawn, goal);
        expect(path, ws.id).not.toBeNull();
        // Every leg is a clear straight line.
        let prev = { x: HQ_LAYOUT.spawn.x, z: HQ_LAYOUT.spawn.z };
        for (const p of path!) {
          expect(lineOfSight(grid, prev, p), `${ws.id} leg`).toBe(true);
          prev = p;
        }
        const last = path![path!.length - 1];
        expect(Math.hypot(last.x - goal.x, last.z - goal.z)).toBeLessThan(0.5);
      }
    }
  });

  it("routes from the HQ to the Fiber warehouse through both entrances", () => {
    const path = findPath(grid, HQ_LAYOUT.spawn, { x: 80, z: -8 })!;
    expect(path).not.toBeNull();
    expect(departmentAt(HQ_LAYOUT, path[path.length - 1].x, path[path.length - 1].z)?.id).toBe("fiber-pipeline");
  });

  it("routes through the door rather than through the glass", () => {
    // From the corridor in front of the Content Studio's glass to inside the studio.
    const from = { x: -32, z: -2 };
    const to = { x: -32, z: -8 };
    const path = findPath(grid, from, to)!;
    expect(path.length).toBeGreaterThan(1);
    // The door is at x = -25.5; the detour must be much longer than the straight 6 m.
    expect(pathLength(from, path)).toBeGreaterThan(12);
  });

  it("walks straight when nothing is in the way", () => {
    const path = findPath(grid, { x: -10, z: 0 }, { x: 10, z: 0 })!;
    expect(path.length).toBe(1);
  });

  it("returns null for points outside the building", () => {
    expect(findPath(grid, HQ_LAYOUT.spawn, { x: 0, z: -60 })).toBeNull();
  });
});
