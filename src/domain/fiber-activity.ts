/**
 * Live activity for the Fiber Warehouse, worked out only from the dashboard feed:
 * what happened today (from record dates) plus what changed between two feed reads
 * while the HQ was open. Nothing is guessed; a change we only noticed is stamped with
 * the time we noticed it, and says so.
 */
import type { FiberData, FiberPerson, FiberSale } from "./fiber";
import { STAGE_LABEL } from "./fiber-roster";

export type ActivityKind = "sale" | "first_sale" | "cancel" | "stage" | "join" | "call";

export interface ActivityEvent {
  /** Stable id so the same event is never listed twice. */
  id: string;
  kind: ActivityKind;
  text: string;
  /** Roster key of the person it is about, when we can tell. */
  key?: string;
  /** When it happened (record time) or when we noticed it (noticed = true). */
  at: string;
  noticed: boolean;
}

export const ACTIVITY_TZ = "America/New_York";

/** YYYY-MM-DD in Eastern time. */
export function easternDay(t: number | Date = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ACTIVITY_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

const live = (s: FiberSale) => !s.cancelled_at && s.status !== "cancelled";

function keyIndex(d: FiberData) {
  const byName = new Map<string, string>();
  for (const p of d.people) byName.set(p.name.trim().toLowerCase(), `fiber:${p.id}`);
  for (const l of d.leaders) byName.set(l.name.trim().toLowerCase(), `fiber:${l.id}`);
  return (id: unknown, name?: string | null) =>
    id != null && id !== "" ? `fiber:${id}` : name ? byName.get(name.trim().toLowerCase()) : undefined;
}

const product = (s: FiberSale) => (s.product ? ` (${s.product})` : "");

/** Today's activity straight from record dates (Eastern day), newest first. */
export function todaysActivity(d: FiberData, now = Date.now()): ActivityEvent[] {
  const today = easternDay(now);
  const key = keyIndex(d);
  const out: ActivityEvent[] = [];
  for (const s of d.sales) {
    if (!live(s) || (s.date ?? "").slice(0, 10) !== today) continue;
    out.push({ id: `sale:${s.id}`, kind: "sale", text: `${s.rep} logged a sale${product(s)}`, key: key(s.rep_id, s.rep), at: s.date, noticed: false });
  }
  for (const p of d.people) {
    if ((p.created ?? "").slice(0, 10) === today)
      out.push({ id: `join:${p.id}`, kind: "join", text: `${p.name} joined the pipeline`, key: `fiber:${p.id}`, at: p.created!, noticed: false });
  }
  for (const c of d.calls) {
    const t = Date.parse(c.start);
    if (!Number.isFinite(t) || easternDay(t) !== today || c.status === "cancelled") continue;
    const who = [c.host, c.recruit].filter(Boolean).join(" with ");
    out.push({ id: `call:${c.id}`, kind: "call", text: `Call ${t > now ? "booked" : "held"}: ${who || "details not in feed"}`, key: key(c.recruit_id, c.recruit) ?? key(null, c.host), at: c.start, noticed: false });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** What changed between two reads of the feed. */
export function diffFeeds(prev: FiberData, next: FiberData, now = Date.now()): ActivityEvent[] {
  const at = new Date(now).toISOString();
  const key = keyIndex(next);
  const out: ActivityEvent[] = [];
  const prevSales = new Map(prev.sales.map((s) => [String(s.id), s]));
  const prevPeople = new Map(prev.people.map((p) => [String(p.id), p]));
  // The feed caps sales; anything older than the oldest previous sale may be a scroll-in, not new.
  const oldest = prev.sales.reduce((m, s) => (s.date && s.date < m ? s.date : m), "9999");
  for (const s of next.sales) {
    const before = prevSales.get(String(s.id));
    if (!before) {
      if (!live(s) || (prev.sales.length >= 200 && s.date < oldest)) continue;
      const person = next.people.find((p) => `fiber:${p.id}` === key(s.rep_id, s.rep));
      const first = person && !prevPeople.get(String(person.id))?.first_sale_at && !!person.first_sale_at;
      out.push({
        id: `sale:${s.id}`,
        kind: first ? "first_sale" : "sale",
        text: first ? `${s.rep} made their first sale${product(s)}` : `${s.rep} logged a sale${product(s)}`,
        key: key(s.rep_id, s.rep),
        at,
        noticed: true,
      });
    } else if (live(before) && !live(s)) {
      out.push({ id: `cancel:${s.id}`, kind: "cancel", text: `A sale by ${s.rep} was cancelled`, key: key(s.rep_id, s.rep), at, noticed: true });
    }
  }
  for (const p of next.people) {
    const before = prevPeople.get(String(p.id));
    if (!before) {
      out.push({ id: `join:${p.id}`, kind: "join", text: `${p.name} joined the pipeline`, key: `fiber:${p.id}`, at, noticed: true });
    } else if (before.stage !== p.stage) {
      out.push({ id: `stage:${p.id}:${p.stage}`, kind: "stage", text: `${p.name} moved to ${stageName(p)}`, key: `fiber:${p.id}`, at, noticed: true });
    }
  }
  const prevCalls = new Set(prev.calls.map((c) => String(c.id)));
  for (const c of next.calls) {
    if (prevCalls.has(String(c.id)) || c.status === "cancelled") continue;
    const who = [c.host, c.recruit].filter(Boolean).join(" with ");
    out.push({ id: `call:${c.id}`, kind: "call", text: `New call booked: ${who || "details not in feed"}`, key: key(c.recruit_id, c.recruit), at, noticed: true });
  }
  return out;
}

function stageName(p: FiberPerson) {
  return STAGE_LABEL[p.stage] ?? p.stage;
}

/** Merges new events into a list (no duplicates by id), newest first, capped. */
export function mergeActivity(list: ActivityEvent[], add: ActivityEvent[], cap = 40) {
  const seen = new Set(list.map((e) => e.id));
  const fresh = add.filter((e) => !seen.has(e.id));
  return [...fresh, ...list].sort((a, b) => b.at.localeCompare(a.at)).slice(0, cap);
}
