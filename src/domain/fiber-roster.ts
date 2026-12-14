/**
 * The fiber business's roster as it exists in the world: one entry per real person in
 * the dashboard feed (leaders, recruiters, reps and applicants), each with a stable key
 * tied to the source record, a workspace, reporting lines and a status taken only from
 * the feed. Pure and deterministic: the same feed always gives the same roster.
 *
 * Nothing here is invented. Fields the feed does not have are left undefined and shown
 * as "Unknown".
 */
import { rankRecruiters, type FiberCall, type FiberData, type FiberPerson, type FiberRecruiter } from "./fiber";
import { FIBER_STAGES, LEADER_DESK_X, laneRect } from "./world/fiber-layout";
import { findWorkstation, workstationWorld, approachPoint } from "./world/geometry";
import type { WorldLayout } from "./world/types";

export type RosterRole = "leader" | "recruiter" | "rep";

export interface RosterStatus {
  /** What the dashboard says, in plain words. */
  label: string;
  tone: "green" | "amber" | "grey" | "blue" | "violet" | "unknown";
  /** Detail behind the label, e.g. the call time. */
  detail?: string;
}

export interface RosterEntry {
  /** Stable identity: source + record id. Never reused for a different person. */
  key: string;
  source: "fiber-dashboard";
  sourceId: string;
  /** Workforce type. The fiber feed only contains people; AI agents come from the agent system. */
  kind: "human";
  role: RosterRole;
  name: string;
  /** Title in the dashboard's own terms (role + track); no invented job titles. */
  title: string;
  stage?: string;
  stageLabel?: string;
  zoneId: string;
  zoneName: string;
  /** Workstation this person is assigned to, if they have a desk. */
  workstationId?: string;
  /** Home spot on the floor (their desk chair or their place in a lane). */
  home: { x: number; z: number; yaw: number };
  managerKey?: string;
  managerName?: string;
  reportKeys: string[];
  status: RosterStatus;
  person?: FiberPerson;
  recruiter?: FiberRecruiter;
  /** Calls this person is booked on (as host or recruit), soonest first. */
  calls: FiberCall[];
}

export const STATUS_COLOR: Record<RosterStatus["tone"], string> = {
  green: "#4ade80",
  amber: "#f5b942",
  grey: "#6b7280",
  blue: "#60a5fa",
  violet: "#b48cff",
  unknown: "#3b3b40",
};

export const STAGE_LABEL: Record<string, string> = {
  ...Object.fromEntries(FIBER_STAGES.map((s) => [s.key, s.label])),
  inactive: "Inactive",
  not_fit: "Not a fit",
};

const CALL_WINDOW_MS = 45 * 60_000;

function key(id: string | number) {
  return `fiber:${id}`;
}

function statusFor(p: FiberPerson | undefined, calls: FiberCall[], now: number): RosterStatus {
  const live = calls.find((c) => {
    const t = Date.parse(c.start);
    return c.status !== "cancelled" && c.status !== "canceled" && t <= now && now < t + CALL_WINDOW_MS;
  });
  if (live) {
    const time = new Date(live.start).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return { label: "On a booked call", tone: "violet", detail: `Call booked for ${time}` };
  }
  if (!p) return { label: "Unknown", tone: "unknown", detail: "The dashboard doesn't report activity for this person" };
  const quiet = p.days_quiet != null ? `${p.days_quiet} days since last activity` : undefined;
  switch (p.activity) {
    case "active":
      return { label: "Active", tone: "green", detail: quiet };
    case "follow_up":
      return { label: "Needs follow-up", tone: "amber", detail: quiet };
    case "inactive":
      return { label: "Inactive", tone: "grey", detail: quiet };
    case "new":
      return { label: "New", tone: "blue", detail: quiet };
    default:
      return { label: "Unknown", tone: "unknown", detail: "No activity recorded in the dashboard" };
  }
}

function title(role: RosterRole, p?: FiberPerson) {
  if (role === "leader") return "Leader (owner / manager)";
  const base = role === "recruiter" ? "Recruiter" : "Rep";
  return p?.track_name ? `${base} · ${p.track_name}` : base;
}

/** Evenly spaced standing spots inside a rectangle, front row first. */
function grid(rect: { minX: number; maxX: number; minZ: number; maxZ: number }, spacing: number, k: number, front: "maxZ" | "minZ" = "maxZ") {
  const cols = Math.max(1, Math.floor((rect.maxX - rect.minX - 0.8) / spacing));
  const x0 = (rect.minX + rect.maxX) / 2 - ((cols - 1) * spacing) / 2;
  const row = Math.floor(k / cols);
  const z = front === "maxZ" ? rect.maxZ - 0.6 - row * spacing : rect.minZ + 0.6 + row * spacing;
  return { x: x0 + (k % cols) * spacing, z };
}

export const LANE_SPACING = 1.3;

/** Spots for n people centred in a lane (leaving the far end for the lane's floor marker). */
function laneSpot(i: number, k: number, n: number) {
  const r = laneRect(i);
  const usable = { minX: r.minX, maxX: r.maxX, minZ: r.minZ + 3.2, maxZ: r.maxZ - 0.6 };
  const cols = Math.max(1, Math.floor((usable.maxX - usable.minX - 0.8) / LANE_SPACING));
  const rows = Math.ceil(n / cols);
  const maxRows = Math.max(1, Math.floor((usable.maxZ - usable.minZ) / LANE_SPACING) + 1);
  const cz = (usable.minZ + usable.maxZ) / 2;
  const front = Math.min(usable.maxZ, cz + ((Math.min(rows, maxRows) - 1) * LANE_SPACING) / 2);
  const row = Math.floor(k / cols);
  // Last (partial) row is centred too.
  const inRow = row === rows - 1 ? n - row * cols : cols;
  const x0 = (r.minX + r.maxX) / 2 - ((inRow - 1) * LANE_SPACING) / 2;
  return { x: x0 + (k % cols) * LANE_SPACING, z: front - row * LANE_SPACING };
}

export function buildRoster(layout: WorldLayout, d: FiberData, now = Date.now()): RosterEntry[] {
  const out: RosterEntry[] = [];
  const seen = new Set<string>();
  const peopleById = new Map(d.people.map((p) => [String(p.id), p]));

  const callsFor = (id: string, name: string) =>
    d.calls
      .filter((c) => String(c.recruit_id ?? "") === id || (!!c.host && c.host === name))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  const deskSpot = (wsId: string) => {
    const f = findWorkstation(layout, wsId);
    if (!f) return null;
    const a = approachPoint(f.dept, f.ws);
    const w = workstationWorld(f.dept, f.ws);
    // Chair sits between the desk and the approach point.
    return { x: (a.x + w.x) / 2, z: (a.z + w.z) / 2, yaw: a.yaw, zoneId: f.dept.id, zoneName: f.dept.name };
  };

  // Leaders: desks in the Leadership Office, in feed order.
  const leadership = layout.departments.find((x) => x.id === "fiber-leadership");
  d.leaders.forEach((l, i) => {
    const id = String(l.id);
    if (seen.has(id)) return;
    seen.add(id);
    const wsId = i < LEADER_DESK_X.length ? `fiber.leader.${i}` : undefined;
    const spot = (wsId && deskSpot(wsId)) || (leadership ? { ...grid(leadership.rect, 1.2, i - LEADER_DESK_X.length, "minZ"), yaw: 0, zoneId: leadership.id, zoneName: leadership.name } : null);
    if (!spot) return;
    const p = peopleById.get(id);
    out.push({
      key: key(id), source: "fiber-dashboard", sourceId: id, kind: "human", role: "leader", name: l.name, title: title("leader"),
      zoneId: spot.zoneId, zoneName: spot.zoneName, workstationId: wsId, home: { x: spot.x, z: spot.z, yaw: spot.yaw },
      reportKeys: [], status: statusFor(p, callsFor(id, l.name), now), person: p, calls: callsFor(id, l.name),
    });
  });

  // Recruiters: desks by rank (same order as the recruiter desk consoles).
  const recruitersZone = layout.departments.find((x) => x.id === "fiber-recruiters")!;
  const deskCount = recruitersZone.workstations.length;
  rankRecruiters(d.recruiters).forEach((r, rank) => {
    const id = String(r.id);
    if (seen.has(id)) return;
    seen.add(id);
    const wsId = rank < deskCount ? `fiber.recruiter.${rank}` : undefined;
    const spot = (wsId && deskSpot(wsId)) || { ...grid(recruitersZone.rect, 1.2, rank - deskCount, "minZ"), yaw: 0, zoneId: recruitersZone.id, zoneName: recruitersZone.name };
    const p = peopleById.get(id);
    out.push({
      key: key(id), source: "fiber-dashboard", sourceId: id, kind: "human", role: "recruiter", name: r.name, title: title("recruiter", p),
      stage: p?.stage, stageLabel: p ? STAGE_LABEL[p.stage] ?? p.stage : undefined,
      zoneId: spot.zoneId, zoneName: spot.zoneName, workstationId: wsId, home: { x: spot.x, z: spot.z, yaw: spot.yaw },
      reportKeys: [], status: statusFor(p, callsFor(id, r.name), now), person: p, recruiter: r, calls: callsFor(id, r.name),
    });
  });

  // Everyone else stands in the lane for their stage (or on the bench).
  const bench = layout.departments.find((x) => x.id === "fiber-bench")!;
  const laneCount = new Map<string, number>();
  const laneTotal = new Map<string, number>();
  const rest = d.people
    .filter((p) => !seen.has(String(p.id)))
    .sort((a, b) => (a.days_quiet ?? 9999) - (b.days_quiet ?? 9999) || a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id)));
  for (const p of rest) laneTotal.set(p.stage, (laneTotal.get(p.stage) ?? 0) + 1);
  for (const p of rest) {
    const id = String(p.id);
    if (seen.has(id)) continue;
    seen.add(id);
    const lane = FIBER_STAGES.findIndex((s) => s.key === p.stage);
    const k = laneCount.get(lane < 0 ? "bench" : p.stage) ?? 0;
    laneCount.set(lane < 0 ? "bench" : p.stage, k + 1);
    const spot = lane >= 0 ? laneSpot(lane, k, laneTotal.get(p.stage) ?? 1) : grid({ ...bench.rect, minZ: bench.rect.minZ + 1.4 }, 1.1, k, "minZ");
    const pipeline = layout.departments.find((x) => x.id === "fiber-pipeline")!;
    out.push({
      key: key(id), source: "fiber-dashboard", sourceId: id, kind: "human", role: p.role === "recruiter" ? "recruiter" : "rep", name: p.name,
      title: title(p.role === "recruiter" ? "recruiter" : "rep", p), stage: p.stage, stageLabel: STAGE_LABEL[p.stage] ?? p.stage,
      zoneId: lane >= 0 ? pipeline.id : bench.id, zoneName: lane >= 0 ? `${pipeline.name} · ${FIBER_STAGES[lane].label}` : bench.name,
      home: { x: spot.x, z: spot.z, yaw: lane >= 0 ? 0 : Math.PI }, reportKeys: [], status: statusFor(p, callsFor(id, p.name), now), person: p,
      calls: callsFor(id, p.name),
    });
  }

  // Reporting lines: upline_id points to a person or a leader.
  const byKey = new Map(out.map((e) => [e.key, e]));
  for (const e of out) {
    const up = e.person?.upline_id;
    if (up == null || up === "") continue;
    const m = byKey.get(key(up));
    if (m && m.key !== e.key) {
      e.managerKey = m.key;
      e.managerName = m.name;
      m.reportKeys.push(e.key);
    } else if (e.person?.upline_name) {
      e.managerName = e.person.upline_name;
    }
  }
  return out;
}

export function rosterSearch(entries: RosterEntry[], q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return entries;
  return entries.filter((e) => `${e.name} ${e.title} ${e.zoneName} ${e.stageLabel ?? ""} ${e.managerName ?? ""}`.toLowerCase().includes(s));
}
