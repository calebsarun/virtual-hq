import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getFiber } from "@/server/fiber";
import { postToChat } from "@/server/chat";
import { postedToday, recordRun } from "@/server/leaderboard-log";
import { DEFAULT_TEAM_STAGES, buildLeaderboard, easternClock, formatLeaderboard, webhookBody } from "@/domain/leaderboard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily sales leaderboard for the team chat.
 *
 * Not behind the HQ passcode (see src/proxy.ts); instead every call needs
 * `Authorization: Bearer <LEADERBOARD_TOKEN>`.
 *
 *   GET [?date=YYYY-MM-DD] -> preview: the message and the numbers, nothing is posted
 *   POST                   -> post to the chat now (for tests)
 *   POST ?scheduled=1      -> post only if it is the 9 PM hour in Eastern time and today's
 *                             board was not posted yet. A Render cron job calls this at both
 *                             01:00 and 02:00 UTC so it lands at 9 PM through daylight saving.
 */
/** One post at a time, so two overlapping calls can never both post. */
let inflight: Promise<NextResponse> | null = null;

function authorized(req: NextRequest) {
  const want = process.env.LEADERBOARD_TOKEN;
  if (!want) return false;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

function teamStages() {
  const raw = process.env.LEADERBOARD_STAGES;
  return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : DEFAULT_TEAM_STAGES;
}

async function board(day?: string) {
  const fiber = await getFiber();
  if (fiber.status !== "connected") {
    return { error: fiber.status === "error" ? fiber.error : "Fiber feed is not configured" } as const;
  }
  const now = easternClock();
  const date = day ?? now.date;
  const hour = now.hour;
  const lb = buildLeaderboard(fiber.data, date, teamStages());
  return { lb, text: formatLeaderboard(lb), hour, fetchedAt: fiber.fetchedAt } as const;
}

const noStore = { headers: { "cache-control": "no-store" } };

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Not allowed" }, { status: 401, ...noStore });
  const day = req.nextUrl.searchParams.get("date");
  const b = await board(day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined);
  if ("error" in b) return NextResponse.json({ ok: false, error: b.error }, { status: 502, ...noStore });
  return NextResponse.json({ ok: true, preview: true, ...b }, noStore);
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Not allowed" }, { status: 401, ...noStore });
  const scheduled = req.nextUrl.searchParams.get("scheduled") === "1";
  if (inflight) {
    if (scheduled) return NextResponse.json({ ok: true, skipped: "A post is already in progress" }, noStore);
    return NextResponse.json({ ok: false, error: "A post is already in progress" }, { status: 409, ...noStore });
  }
  inflight = post(scheduled).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function post(scheduled: boolean) {
  const { date, hour } = easternClock();
  if (scheduled && hour !== 21) return NextResponse.json({ ok: true, skipped: `It is ${hour}:00 in Eastern time, not 9 PM` }, noStore);
  if (scheduled && postedToday(date)) return NextResponse.json({ ok: true, skipped: "Already posted today" }, noStore);

  const hook = process.env.DISCORD_WEBHOOK_URL;
  if (!hook) {
    recordRun({ date, outcome: "blocked", detail: "DISCORD_WEBHOOK_URL is not set" });
    // `code` tells scripts/post-leaderboard.sh not to retry: only a person can fix this.
    return NextResponse.json({ ok: false, code: "not_configured", error: "DISCORD_WEBHOOK_URL is not set" }, { status: 503, ...noStore });
  }

  const b = await board();
  if ("error" in b) {
    recordRun({ date, outcome: "failed", detail: `feed: ${b.error}` });
    return NextResponse.json({ ok: false, error: b.error }, { status: 502, ...noStore });
  }
  if (b.lb.warnings.length) console.warn(`[leaderboard] warnings for ${date}: ${b.lb.warnings.join("; ")}`);
  if (b.lb.problems.length) {
    recordRun({ date, outcome: "blocked", detail: `numbers did not check out: ${b.lb.problems.join("; ")}` });
    return NextResponse.json({ ok: false, code: "invalid_numbers", error: "The numbers did not check out", problems: b.lb.problems }, { status: 500, ...noStore });
  }
  const sent = await postToChat(hook, webhookBody(hook, b.text));
  if (!sent.ok) {
    recordRun({ date, outcome: "failed", detail: sent.error });
    return NextResponse.json({ ok: false, code: sent.retryable ? "chat_unavailable" : "chat_rejected", error: sent.error }, { status: 502, ...noStore });
  }
  recordRun({ date, outcome: "posted", detail: `${b.lb.total} sales, ${b.lb.rows.length} people${sent.messageId ? `, message ${sent.messageId}` : ""}`, messageId: sent.messageId });
  return NextResponse.json({ ok: true, posted: true, date, total: b.lb.total, messageId: sent.messageId }, noStore);
}
