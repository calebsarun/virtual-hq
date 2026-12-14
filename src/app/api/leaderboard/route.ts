import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getFiber } from "@/server/fiber";
import { DEFAULT_TEAM_STAGES, buildLeaderboard, easternClock, formatLeaderboard, webhookBody } from "@/domain/leaderboard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily sales leaderboard for the team chat.
 *
 * Not behind the HQ passcode (see src/proxy.ts); instead every call needs
 * `Authorization: Bearer <LEADERBOARD_TOKEN>`.
 *
 *   GET                    -> preview: the message and the numbers, nothing is posted
 *   POST                   -> post to the chat now (for tests)
 *   POST ?scheduled=1      -> post only if it is the 9 PM hour in Eastern time and today's
 *                             board was not posted yet. A Render cron job calls this at both
 *                             01:00 and 02:00 UTC so it lands at 9 PM through daylight saving.
 */
let lastPostedDate: string | null = null;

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

async function board() {
  const fiber = await getFiber();
  if (fiber.status !== "connected") {
    return { error: fiber.status === "error" ? fiber.error : "Fiber feed is not configured" } as const;
  }
  const { date, hour } = easternClock();
  const lb = buildLeaderboard(fiber.data, date, teamStages());
  return { lb, text: formatLeaderboard(lb), hour, fetchedAt: fiber.fetchedAt } as const;
}

const noStore = { headers: { "cache-control": "no-store" } };

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Not allowed" }, { status: 401, ...noStore });
  const b = await board();
  if ("error" in b) return NextResponse.json({ ok: false, error: b.error }, { status: 502, ...noStore });
  return NextResponse.json({ ok: true, preview: true, ...b }, noStore);
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Not allowed" }, { status: 401, ...noStore });
  const scheduled = req.nextUrl.searchParams.get("scheduled") === "1";
  const { date, hour } = easternClock();
  if (scheduled && hour !== 21) return NextResponse.json({ ok: true, skipped: `It is ${hour}:00 in Eastern time, not 9 PM` }, noStore);
  if (scheduled && lastPostedDate === date) return NextResponse.json({ ok: true, skipped: "Already posted today" }, noStore);

  const hook = process.env.DISCORD_WEBHOOK_URL;
  if (!hook) return NextResponse.json({ ok: false, error: "DISCORD_WEBHOOK_URL is not set" }, { status: 500, ...noStore });

  const b = await board();
  if ("error" in b) {
    console.error(`[leaderboard] not posted: ${b.error}`);
    return NextResponse.json({ ok: false, error: b.error }, { status: 502, ...noStore });
  }
  if (typeof b.lb.feedTodayDeals === "number" && b.lb.feedTodayDeals !== b.lb.total) {
    console.warn(`[leaderboard] count check: rows add up to ${b.lb.total}, feed summary says ${b.lb.feedTodayDeals}`);
  }
  const res = await fetch(hook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(webhookBody(hook, b.text)),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error(`[leaderboard] chat answered ${res.status}`);
    return NextResponse.json({ ok: false, error: `Chat answered ${res.status}` }, { status: 502, ...noStore });
  }
  if (scheduled) lastPostedDate = date;
  console.log(`[leaderboard] posted for ${date}: ${b.lb.total} sales, ${b.lb.rows.length} people`);
  return NextResponse.json({ ok: true, posted: true, date, total: b.lb.total }, noStore);
}
