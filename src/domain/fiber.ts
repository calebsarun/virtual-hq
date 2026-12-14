/**
 * Types for the fiber business's dashboard feed (served by the business's own
 * dashboard server) plus pure helpers used by the warehouse. Field names match the
 * feed exactly; nothing here is invented or estimated.
 */
export type FiberStage = "applied" | "onboard" | "train" | "flyout" | "maintain" | "inactive" | "not_fit";
export type FiberActivity = "active" | "follow_up" | "inactive" | "new";

export interface SalesWindow {
  deals: number;
  clawbacks: number;
  installs: number;
  cancelled: number;
  override_net?: number;
}

export interface FiberSummary {
  people: number;
  applicants_waiting: number;
  on_team: number;
  recruiters: number;
  reps: number;
  by_stage: Partial<Record<FiberStage, number>>;
  by_track?: Record<string, number>;
  by_activity?: Partial<Record<FiberActivity, number>>;
  selling_reps: number;
  new_this_week: number;
  new_this_month: number;
  sales: { today: SalesWindow; this_week: SalesWindow; this_month: SalesWindow; all_time: SalesWindow };
  waiting_on_install: number;
  overrides_due_this_week?: Record<string, number>;
  calls_upcoming: number;
  calls_this_week: number;
  top_reps_this_month: Array<{ name: string; deals: number }>;
}

export interface FiberPerson {
  id: string | number;
  name: string;
  role: "rep" | "recruiter" | string;
  track?: string;
  track_name?: string;
  stage: FiberStage | string;
  activity: FiberActivity | string;
  days_quiet?: number | null;
  upline_id?: string | number | null;
  upline_name?: string | null;
  city?: string | null;
  source?: string | null;
  created?: string | null;
  steps_done?: number;
  steps_total?: number;
  first_sale_at?: string | null;
  last_sale?: string | null;
  deals?: number;
  installs?: number;
  clawbacks?: number;
  cancelled?: number;
  deals_this_month?: number;
  flyout_date?: string | null;
  level?: string | number | null;
}

export interface FiberRecruiter {
  id: string | number;
  name: string;
  activity?: string;
  upline_name?: string | null;
  created?: string | null;
  direct: number;
  downline: number;
  selling: number;
  new_this_week: number;
  new_this_month: number;
  team_deals_this_month: number;
  team_deals: number;
}

export interface FiberSale {
  id: string | number;
  ref?: string | null;
  date: string;
  rep_id?: string | number | null;
  rep: string;
  type?: string;
  n?: number;
  status?: string;
  product?: string | null;
  install_date?: string | null;
  cancelled_at?: string | null;
  checked_by_manager?: boolean;
  override_due?: string | null;
  override_total?: number | null;
}

export interface FiberPayoutWeek {
  week?: string;
  end?: string;
  deals_due?: number;
  clawbacks_due?: number;
  totals?: Record<string, number>;
}

export interface FiberPayouts {
  plan?: { in_person_rate?: number; remote_rate?: number; payees?: string[]; rule?: string };
  this_week?: FiberPayoutWeek;
  last_week?: FiberPayoutWeek;
  waiting_on_install?: { count?: number; owed?: Record<string, number> | number };
  owed_all_time?: Record<string, number> | number;
  paid_all_time?: Record<string, number> | number;
}

export interface FiberCall {
  id: string | number;
  start: string;
  status?: string;
  track?: string;
  host?: string | null;
  recruit?: string | null;
  recruit_id?: string | number | null;
}

export interface FiberLeader {
  id: string | number;
  name: string;
}

export interface FiberData {
  business?: string;
  generated_at?: string;
  summary: FiberSummary;
  people: FiberPerson[];
  recruiters: FiberRecruiter[];
  sales: FiberSale[];
  payouts: FiberPayouts;
  calls: FiberCall[];
  leaders: FiberLeader[];
}

export type FiberStatus =
  | { status: "connected"; fetchedAt: string; data: FiberData }
  | { status: "not_configured" }
  | { status: "error"; error: string; fetchedAt?: string; data?: FiberData };

/** Drops contact details and anything not shown in the warehouse. */
export function trimFeed(raw: unknown): FiberData {
  const r = (raw ?? {}) as Record<string, unknown>;
  const arr = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
  const people = arr<Record<string, unknown>>(r.people).map((p) => {
    const { email: _e, phone: _p, ...rest } = p;
    void _e;
    void _p;
    return rest as unknown as FiberPerson;
  });
  if (!r.summary || typeof r.summary !== "object") throw new Error("Feed has no summary section");
  return {
    business: typeof r.business === "string" ? r.business : undefined,
    generated_at: typeof r.generated_at === "string" ? r.generated_at : undefined,
    summary: r.summary as FiberSummary,
    people,
    recruiters: arr<FiberRecruiter>(r.recruiters),
    sales: arr<FiberSale>(r.sales).slice(0, 200),
    payouts: (r.payouts ?? {}) as FiberPayouts,
    calls: arr<FiberCall>(r.calls),
    leaders: arr<FiberLeader>(r.leaders).filter((l) => l && l.id != null && l.name),
  };
}

/** People standing in a pipeline lane, most recently active first. */
export function peopleInStage(people: FiberPerson[], stage: string) {
  return people
    .filter((p) => p.stage === stage)
    .sort((a, b) => (a.days_quiet ?? 9999) - (b.days_quiet ?? 9999) || a.name.localeCompare(b.name));
}

/** Recruiters ranked for desk seating: team deals this month, then all time, then downline. */
export function rankRecruiters(recruiters: FiberRecruiter[]) {
  return [...recruiters].sort(
    (a, b) => b.team_deals_this_month - a.team_deals_this_month || b.team_deals - a.team_deals || b.downline - a.downline || a.name.localeCompare(b.name),
  );
}

/** Upcoming calls, soonest first. */
export function upcomingCalls(calls: FiberCall[], now = Date.now()) {
  return calls.filter((c) => Date.parse(c.start) >= now - 60 * 60_000).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

/** Formats a number, or "—" when the feed did not include it. */
export function num(v: unknown) {
  return typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("en-US") : "—";
}

export function money(v: unknown) {
  return typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "—";
}

/** Sums a payee→amount map, or returns the number as is. */
export function total(v: Record<string, number> | number | undefined) {
  if (typeof v === "number") return v;
  if (!v) return undefined;
  return Object.values(v).reduce((s, x) => s + (typeof x === "number" ? x : 0), 0);
}
