/**
 * Daily team sales leaderboard built from the fiber dashboard feed. Pure functions only:
 * every number comes straight from the feed's sales list; nothing is estimated.
 */
import type { FiberData, FiberSale } from "@/domain/fiber";

export const LEADERBOARD_TZ = "America/New_York";

/** Stages that count as "on the team" for the leaderboard (people in them show up even with 0 sales). */
export const DEFAULT_TEAM_STAGES = ["onboard", "train", "flyout", "maintain"];

/** Calendar date (YYYY-MM-DD) and hour (0-23) in Eastern time for an instant. */
export function easternClock(at: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LEADERBOARD_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/**
 * Same rule the feed uses for its own "deals" totals: `n` is +1 for a sale and -1 for a
 * clawback, and rows with status "Cancelled" don't count.
 */
function isDeal(s: FiberSale) {
  if (typeof s.n === "number" && s.n <= 0) return false;
  return !/^cancel/i.test(s.status ?? "");
}

export interface LeaderboardRow {
  name: string;
  sales: number;
}

export interface Leaderboard {
  date: string;
  total: number;
  /** Everyone on the team plus anyone who sold today, most sales first. */
  rows: LeaderboardRow[];
  /** People with 0 or 1 sales today (the "check in on" list). */
  checkIn: LeaderboardRow[];
  /** The feed's own count for today, for cross-checking. */
  feedTodayDeals?: number;
  /** Problems found while checking the numbers; the board is not posted while this is non-empty. */
  problems: string[];
  /** Things worth a look that don't stop the post (e.g. two people with the same name). */
  warnings: string[];
  week?: number;
  month?: number;
}

/** Monday (YYYY-MM-DD) of the week that holds `date`. */
export function weekStart(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function buildLeaderboard(data: FiberData, date: string, teamStages: string[] = DEFAULT_TEAM_STAGES): Leaderboard {
  // Week and month totals come from the sales rows on Eastern dates. The feed's own summary
  // uses the server's UTC day, which has already rolled over by 9 PM Eastern.
  const monday = weekStart(date);
  const monthStart = `${date.slice(0, 7)}-01`;
  let week = 0;
  let month = 0;
  for (const s of data.sales) {
    if (typeof s.date !== "string" || !isDeal(s)) continue;
    const day = s.date.slice(0, 10);
    if (day > date) continue;
    if (day >= monday) week++;
    if (day >= monthStart) month++;
  }
  // Identity: a sale belongs to its rep_id when the feed gives one (names can repeat or be
  // spelled differently on a sale), otherwise to the trimmed name. Team members are keyed the
  // same way, so a person who sold today is never listed twice.
  const stages = new Set(teamStages);
  const byId = new Map<string, FiberData["people"][number]>();
  for (const p of data.people) if (p.id !== undefined && p.id !== null) byId.set(String(p.id), p);
  const keyOf = (id: unknown, name: string) => (id !== undefined && id !== null && byId.has(String(id)) ? `id:${id}` : `name:${name.trim().toLowerCase()}`);
  const counts = new Map<string, { name: string; sales: number }>();
  const nameKeys = new Map<string, string>();
  for (const p of data.people) {
    if (!p.name) continue;
    nameKeys.set(p.name.trim().toLowerCase(), keyOf(p.id, p.name));
  }
  for (const s of data.sales) {
    if (!s.rep || typeof s.date !== "string" || s.date.slice(0, 10) !== date || !isDeal(s)) continue;
    let key = keyOf(s.rep_id, s.rep);
    // A sale without a usable rep_id still lands on the roster entry with the same name.
    if (key.startsWith("name:")) key = nameKeys.get(s.rep.trim().toLowerCase()) ?? key;
    const person = key.startsWith("id:") ? byId.get(key.slice(3)) : undefined;
    const cur = counts.get(key) ?? { name: (person?.name ?? s.rep).trim(), sales: 0 };
    cur.sales++;
    counts.set(key, cur);
  }
  for (const p of data.people) {
    if (!p.name || !stages.has(String(p.stage))) continue;
    const key = keyOf(p.id, p.name);
    if (!counts.has(key)) counts.set(key, { name: p.name.trim(), sales: 0 });
  }
  const rows = [...counts.values()].map(({ name, sales }) => ({ name, sales })).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  const sum = data.summary?.sales;
  const todayDeals = data.sales.filter((s) => s.rep && typeof s.date === "string" && s.date.slice(0, 10) === date && isDeal(s)).length;
  // The feed lists at most 200 sales, newest first; if the oldest one is still inside the
  // month we can't be sure the month total is complete, so leave it out.
  const oldest = data.sales.reduce<string | null>((m, s) => (typeof s.date === "string" && (!m || s.date < m) ? s.date.slice(0, 10) : m), null);
  const capped = data.sales.length >= 200 && oldest !== null;
  const total = rows.reduce((t, r) => t + r.sales, 0);
  const problems: string[] = [];
  const warnings: string[] = [];
  if (total !== todayDeals) problems.push(`Rows add up to ${total} but the feed has ${todayDeals} sales on ${date}`);
  const seen = new Set<string>();
  for (const r of rows) {
    const n = r.name.toLowerCase();
    if (seen.has(n)) warnings.push(`Two different people are named "${r.name}"`);
    seen.add(n);
  }
  return {
    date,
    total,
    problems,
    warnings,
    rows,
    checkIn: rows.filter((r) => r.sales <= 1).sort((a, b) => a.sales - b.sales || a.name.localeCompare(b.name)),
    feedTodayDeals: sum?.today?.deals,
    week: capped && oldest! >= monday ? undefined : week,
    month: capped && oldest! >= monthStart ? undefined : month,
  };
}

const MEDALS = ["🥇", "🥈", "🥉"];
const MAX_CHARS = 1900; // Discord allows 2000 per message

function prettyDate(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

function plural(n: number) {
  return `${n} sale${n === 1 ? "" : "s"}`;
}

/** The chat message. Plain text with light Discord/Slack-friendly markdown. */
export function formatLeaderboard(lb: Leaderboard) {
  const lines: string[] = [];
  lines.push(`🏆 **Sales Leaderboard · ${prettyDate(lb.date)}**`);
  lines.push(`Team today: **${plural(lb.total)}**`);
  lines.push("");
  const sellers = lb.rows.filter((r) => r.sales > 0);
  if (sellers.length === 0) {
    lines.push("No sales logged today.");
  } else {
    sellers.forEach((r, i) => lines.push(`${MEDALS[i] ?? `${i + 1}.`} ${r.name}: ${r.sales}`));
  }
  if (lb.checkIn.length) {
    lines.push("");
    lines.push("📞 **Check in (0 to 1 sales today):**");
    lines.push(lb.checkIn.map((r) => `${r.name} (${r.sales})`).join(", "));
  }
  const extra: string[] = [];
  if (typeof lb.week === "number") extra.push(`This week: ${plural(lb.week)}`);
  if (typeof lb.month === "number") extra.push(`This month: ${plural(lb.month)}`);
  if (extra.length) {
    lines.push("");
    lines.push(extra.join(" · "));
  }
  let text = lines.join("\n");
  if (text.length > MAX_CHARS) text = `${text.slice(0, MAX_CHARS - 1)}…`;
  return text;
}

/** Request body for a chat webhook (Discord by default, Slack if the link is a Slack one). */
export function webhookBody(url: string, text: string) {
  if (/hooks\.slack\.com/.test(url)) return { text };
  return { content: text, allowed_mentions: { parse: [] as string[] } };
}
