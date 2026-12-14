import type { BuildingDef, DepartmentDef, WorkstationDef } from "./types";

/**
 * The Fiber warehouse: the fiber internet sales-recruiting business, east of the HQ.
 * Every station here shows live data from the business's own dashboard feed
 * (see src/server/fiber.ts); the layout itself is static.
 *
 *   x = 52 ───────────────────────────────── 108
 *   z=-26  ┌──────────────────────────────────┐
 *          │   Recruiting Pipeline (5 lanes)   │
 *          │ applied onboard train flyout sell │
 *   z=-3   entrance ── lobby ── main aisle ────│
 *          │ Sales floor │ Recruiter desks │Pay│
 *          │             │                 │Cal│
 *   z=20   └──────────────────────────────────┘
 */

export const FIBER_BUILDING: BuildingDef = {
  id: "fiber",
  name: "Fiber Warehouse",
  businessId: "fiber",
  style: "warehouse",
  bounds: { minX: 52, maxX: 108, minZ: -26, maxZ: 20 },
  wallHeight: 7,
  doors: [{ side: "west", offset: 3, width: 4 }],
};

/** Pipeline stages shown as lanes, in order (keys match the feed's `stage`). */
export const FIBER_STAGES = [
  { key: "applied", label: "Applied" },
  { key: "onboard", label: "Onboarding" },
  { key: "train", label: "Training" },
  { key: "flyout", label: "Flyout" },
  { key: "maintain", label: "Selling" },
] as const;

const PI = Math.PI;
export const FIBER_ACCENT = "#3f9a6a"; // deep forest green
const ACCENT = FIBER_ACCENT;

function data(id: string, label: string, role: string, dataRef: string, x: number, z: number, rotation = 0): WorkstationDef {
  return { id, label, role, kind: "data-console", dataRef, x, z, rotation };
}

const PIPE = { minX: 54, maxX: 106, minZ: -24, maxZ: -5.5 };
const LANE_W = (PIPE.maxX - PIPE.minX) / FIBER_STAGES.length;
const PIPE_CX = (PIPE.minX + PIPE.maxX) / 2;
const PIPE_CZ = (PIPE.minZ + PIPE.maxZ) / 2;

export function laneRect(i: number) {
  return { minX: PIPE.minX + i * LANE_W, maxX: PIPE.minX + (i + 1) * LANE_W, minZ: PIPE.minZ, maxZ: PIPE.maxZ - 2.6 };
}

const pipeline: DepartmentDef = {
  id: "fiber-pipeline",
  name: "Recruiting Pipeline",
  shortName: "Pipeline",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  walls: false,
  description: "Every person in the recruiting pipeline, standing in their real stage. Live from the fiber dashboard.",
  accent: ACCENT,
  rect: PIPE,
  doors: [],
  workstations: FIBER_STAGES.map((s, i) =>
    data(`fiber.stage.${s.key}`, `${s.label} lane`, `People currently in the ${s.label.toLowerCase()} stage`, `fiber:stage:${s.key}`,
      PIPE.minX + (i + 0.5) * LANE_W - PIPE_CX, PIPE.maxZ - 1.6 - PIPE_CZ),
  ),
};

const lobby: DepartmentDef = {
  id: "fiber-lobby",
  name: "Fiber Warehouse Lobby",
  shortName: "Lobby",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  walls: false,
  description: "Entrance to the fiber recruiting business. The lobby console shows the whole business at a glance.",
  accent: ACCENT,
  rect: { minX: 52.5, maxX: 60, minZ: -5, maxZ: 3.5 },
  doors: [],
  workstations: [data("fiber.overview", "Business Overview", "Head counts, sales and calls at a glance", "fiber:overview", 0.5, -2.6)],
};

const SALES = { minX: 54, maxX: 72, minZ: 5, maxZ: 11 };
const sales: DepartmentDef = {
  id: "fiber-sales",
  name: "Sales Floor",
  shortName: "Sales",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  walls: false,
  description: "Deals, installs, clawbacks and cancels, plus the top reps this month.",
  accent: ACCENT,
  rect: SALES,
  doors: [],
  workstations: [
    data("fiber.sales", "Sales Board", "Deals, installs, clawbacks and cancels", "fiber:sales", -3.5, 1, PI),
    data("fiber.leaderboard", "Top Reps", "Best reps this month", "fiber:leaderboard", 3.5, 1, PI),
  ],
};

const DESK_X = [-6.75, -2.25, 2.25, 6.75];
const DESK_Z = [-3.4, 0.6, 4.6];
const recruiters: DepartmentDef = {
  id: "fiber-recruiters",
  name: "Recruiter Desks",
  shortName: "Recruiters",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  walls: false,
  description: "One desk per recruiter, ranked by their team's deals this month. Live from the fiber dashboard.",
  accent: ACCENT,
  rect: { minX: 74, maxX: 93.5, minZ: 5, maxZ: 18.5 },
  doors: [],
  workstations: DESK_Z.flatMap((z, row) =>
    DESK_X.map((x, col) => {
      const rank = row * DESK_X.length + col;
      return { id: `fiber.recruiter.${rank}`, label: `Recruiter desk ${rank + 1}`, role: "A recruiter and their downline", kind: "desk" as const, dataRef: `fiber:recruiter:${rank}`, x, z, rotation: 0 };
    }),
  ),
};

/** Glass office for the business's leaders (the feed's `leaders`: owners and managers). */
export const LEADER_DESK_X = [-6, -2, 2, 6];
const leadership: DepartmentDef = {
  id: "fiber-leadership",
  name: "Leadership Office",
  shortName: "Leadership",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  description: "The owners and managers at the top of the fiber organisation, as listed in the dashboard.",
  accent: ACCENT,
  rect: { minX: 54, maxX: 72, minZ: 12.5, maxZ: 18.5 },
  doors: [{ side: "north", offset: 0, width: 2.4 }],
  workstations: LEADER_DESK_X.map((x, i) => ({
    id: `fiber.leader.${i}`,
    label: `Leader desk ${i + 1}`,
    role: "An owner or manager of the fiber business",
    kind: "desk" as const,
    dataRef: `fiber:leader:${i}`,
    x,
    z: 1.2,
    rotation: 0,
  })),
};

/** Where people who are inactive or were not a fit stand, so everyone in the data is somewhere. */
const bench: DepartmentDef = {
  id: "fiber-bench",
  name: "Inactive & Not a Fit",
  shortName: "Bench",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  walls: false,
  description: "People the dashboard marks inactive or not a fit. They stay visible so the whole roster is accounted for.",
  accent: "#6b7280",
  rect: { minX: 96, maxX: 106, minZ: -4.5, maxZ: 2 },
  doors: [],
  workstations: [],
};

const payouts: DepartmentDef = {
  id: "fiber-payouts",
  name: "Payouts Office",
  shortName: "Payouts",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  description: "Overrides owed and paid, this week's and last week's reconciliation, and installs still pending.",
  accent: ACCENT,
  rect: { minX: 95.5, maxX: 106, minZ: 5, maxZ: 11.5 },
  doors: [{ side: "north", offset: 0, width: 2.4 }],
  workstations: [data("fiber.payouts", "Payouts Console", "Overrides owed, paid and due this week", "fiber:payouts", 0, 0.4, PI)],
};

const calls: DepartmentDef = {
  id: "fiber-calls",
  name: "Calls Room",
  shortName: "Calls",
  status: "operational",
  businessId: "fiber",
  buildingId: "fiber",
  description: "Interviews and setup calls booked through the recruiting links.",
  accent: ACCENT,
  rect: { minX: 95.5, maxX: 106, minZ: 12.5, maxZ: 18.5 },
  doors: [{ side: "west", offset: 0, width: 2.4 }],
  workstations: [data("fiber.calls", "Calls Console", "Upcoming and recent calls", "fiber:calls", 0.6, 0, -PI / 2)],
};

export const FIBER_DEPARTMENTS: DepartmentDef[] = [lobby, pipeline, sales, leadership, recruiters, bench, payouts, calls];
