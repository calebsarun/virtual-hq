import { FIBER_BUILDING, FIBER_DEPARTMENTS } from "./fiber-layout";
import type { BuildingDef, DepartmentDef, WorkstationDef, WorldLayout } from "./types";

/**
 * The initial headquarters layout (Floor 1).
 *
 * This is seed data. In Phase 2 it moves into the database and this file becomes
 * the default used to seed a new organisation.
 *
 *            z = -26  ─────────────── exterior wall ───────────────
 *   north    │ Content Studio │ Executive Command │ Recruiting   │
 *   wing     │                │      Center       │              │
 *            z = -4   ──door──────────door─────────────door──────
 *                               main corridor (spawn)
 *            z = +4   ──door──door──door──door──door──door──door──
 *   south    │ Mkt │ Sales │ Support │ Finance │ R&D │ Admin │ HR │
 *   wing     z = +18
 */

const PI = Math.PI;

function desk(id: string, label: string, role: string, x: number, z: number, rotation = 0): WorkstationDef {
  return { id, label, role, kind: "desk", x, z, rotation };
}

function deptConsole(deptId: string, x: number, z: number): WorkstationDef {
  return {
    id: `${deptId}.console`,
    label: "Department Console",
    role: "Department overview, workflows and analytics",
    kind: "department-console",
    x,
    z,
    rotation: 0,
  };
}

const executive: DepartmentDef = {
  id: "executive",
  name: "Executive Command Center",
  shortName: "Command",
  status: "operational",
  businessId: "hq",
  buildingId: "hq",
  description:
    "The central control room. The main command console is where you will talk to the central AI orchestrator and see the whole organisation at once.",
  accent: "#d4b26a",
  rect: { minX: -11, maxX: 11, minZ: -24, maxZ: -4 },
  doors: [{ side: "south", offset: 0, width: 4 }],
  workstations: [
    {
      id: "executive.command-console",
      label: "Main Command Console",
      role: "Central AI orchestrator: objectives, delegation and company-wide status",
      kind: "command-console",
      x: 0,
      z: -1,
      rotation: 0,
    },
    desk("executive.performance", "Business Performance", "Revenue and operational analytics across businesses", -8, -5, PI / 2),
    desk("executive.departments", "Department Status", "Live status of every department", -8, 1, PI / 2),
    desk("executive.workforce", "AI Workforce Overview", "Every agent, its assignment and workload", 8, -5, -PI / 2),
    desk("executive.alerts", "Alerts & Activity Feed", "System alerts and business-wide activity", 8, 1, -PI / 2),
    deptConsole("executive", 4.5, 7.5),
  ],
};

const contentStudio: DepartmentDef = {
  id: "content-studio",
  name: "AI Content Studio",
  shortName: "Content",
  status: "operational",
  businessId: "content",
  buildingId: "hq",
  description:
    "Professional creative production: research, strategy, scripting, editing, design, publishing and analytics for short-form content.",
  accent: "#e8e2d4",
  rect: { minX: -38, maxX: -13, minZ: -24, maxZ: -4 },
  doors: [{ side: "south", offset: 0, width: 3 }],
  workstations: [
    desk("content.creative-director", "Creative Director", "Creative direction, brand identity and quality control", -9, -6),
    desk("content.strategist", "Content Strategist", "Audience research, trends and content calendars", -3, -6),
    desk("content.video-research", "Video Research", "Finds source material and promising moments", 3, -6),
    desk("content.clipping", "Video Clipping", "Hooks, highlight extraction and short-form edits", 9, -6),
    desk("content.scriptwriter", "Scriptwriter", "Short-form and ad scripts, hooks and calls to action", -9, 0),
    desk("content.graphic-designer", "Graphic Designer", "Thumbnails, social graphics and brand systems", -3, 0),
    desk("content.social-media", "Social Media Manager", "Scheduling, publishing and community", 3, 0),
    desk("content.analytics", "Analytics Specialist", "Views, engagement, retention and optimisation", 9, 0),
    deptConsole("content-studio", 4, 7.5),
  ],
};

const recruiting: DepartmentDef = {
  id: "recruiting",
  name: "Recruiting Department",
  shortName: "Recruiting",
  status: "operational",
  businessId: "recruiting",
  buildingId: "hq",
  description:
    "Recruitment operations centre: lead research, candidate sourcing, outreach, interview scheduling and recruiting analytics.",
  accent: "#b8c4cf",
  rect: { minX: 13, maxX: 38, minZ: -24, maxZ: -4 },
  doors: [{ side: "south", offset: 0, width: 3 }],
  workstations: [
    desk("recruiting.director", "Recruitment Director", "Recruiting strategy, workloads and recruiter performance", -7, -6),
    desk("recruiting.lead-research", "Lead Research", "Prospect and company research, contact enrichment", 0, -6),
    desk("recruiting.sourcer", "Candidate Sourcer", "Candidate discovery, qualification and fit scoring", 7, -6),
    desk("recruiting.outreach", "Outreach Specialist", "Personalised outreach and follow-up sequences", -7, 0),
    desk("recruiting.interviews", "Interview Coordinator", "Interview scheduling and confirmations", 0, 0),
    desk("recruiting.analyst", "Recruiting Analyst", "Pipeline KPIs, conversion rates and reports", 7, 0),
    deptConsole("recruiting", 4, 7.5),
  ],
};

const PLANNED: Array<[string, string, string, string]> = [
  ["marketing", "Marketing", "Marketing", "Brand, campaigns and paid acquisition"],
  ["sales", "Sales", "Sales", "Pipeline, deals and revenue"],
  ["support", "Customer Support", "Support", "Tickets, customer conversations and satisfaction"],
  ["finance", "Finance", "Finance", "Revenue, expenses, AI usage cost and reporting"],
  ["rnd", "Research & Development", "R&D", "New products, experiments and research"],
  ["admin", "Administration", "Admin", "Operations, documents and company admin"],
  ["hr", "Human Resources", "HR", "People, policies and onboarding"],
];

const ROOM_W = 10;
const GAP = 1;
const plannedDepartments: DepartmentDef[] = PLANNED.map(([id, name, shortName, description], i) => {
  const minX = -38 + i * (ROOM_W + GAP);
  return {
    id,
    name,
    shortName,
    status: "planned",
    businessId: "hq",
    buildingId: "hq",
    description: `${description}. Planned department: the space is reserved and ready to be configured.`,
    accent: "#7a7a80",
    rect: { minX, maxX: minX + ROOM_W, minZ: 4, maxZ: 18 },
    doors: [{ side: "north", offset: 0, width: 2.4 }],
    workstations: [
      { ...deptConsole(id, 3, -4.5), rotation: PI },
      desk(`${id}.desk-1`, "Open Workstation", "Unassigned seat for a future specialist", -2.5, 3, PI),
      desk(`${id}.desk-2`, "Open Workstation", "Unassigned seat for a future specialist", 2.5, 3, PI),
    ],
  };
});

export const HQ_BUILDING: BuildingDef = {
  id: "hq",
  name: "Headquarters",
  businessId: "hq",
  style: "office",
  bounds: { minX: -40, maxX: 40, minZ: -26, maxZ: 20 },
  wallHeight: 4.5,
  // East entrance at the end of the main corridor leads out to the Fiber warehouse.
  doors: [{ side: "east", offset: 3, width: 4 }],
};

export const HQ_LAYOUT: WorldLayout = {
  id: "campus",
  name: "Virtual HQ",
  bounds: { minX: -44, maxX: 112, minZ: -30, maxZ: 24 },
  wallHeight: 4,
  buildings: [HQ_BUILDING, FIBER_BUILDING],
  spawn: { x: 0, z: -0.5, yaw: 0 },
  businesses: [
    { id: "hq", name: "Headquarters" },
    { id: "content", name: "Content Studio" },
    { id: "recruiting", name: "Recruiting" },
    { id: "fiber", name: "Fiber recruiting" },
  ],
  departments: [executive, contentStudio, recruiting, ...plannedDepartments, ...FIBER_DEPARTMENTS],
};
