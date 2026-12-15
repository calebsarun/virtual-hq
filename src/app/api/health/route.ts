import { NextResponse } from "next/server";
import { passcodeConfigured } from "@/server/auth";
import { fiberHealthDetail } from "@/server/fiber";
import { leaderboardHealth } from "@/server/leaderboard-log";

export const dynamic = "force-dynamic";

const startedAt = new Date().toISOString();

/**
 * Public health check (used by Render and by Office Live). Reports what is actually
 * connected, separately for each layer, and never pretends something is healthy:
 *   web          - this server answered (always "ok" if you can read this)
 *   fiber        - state of the last real fetch of the fiber feed (cached up to 60 s)
 *   leaderboard  - whether the chat link and token are set, and the last run's outcome
 *   database     - not used yet ("not_configured")
 * No business numbers, names or secrets are included.
 * `ok` is false when a configured integration is failing.
 */
export function GET() {
  const fiber = fiberHealthDetail();
  const lb = leaderboardHealth();
  const degraded = fiber.state === "error" || lb.lastRun?.outcome === "failed" || lb.lastRun?.outcome === "blocked";
  return NextResponse.json(
    {
      status: degraded ? "degraded" : "ok",
      ok: !degraded,
      time: new Date().toISOString(),
      startedAt,
      version: (process.env.RENDER_GIT_COMMIT ?? "dev").slice(0, 7),
      phase: 2,
      access: passcodeConfigured() ? "passcode" : "open",
      services: {
        web: "ok",
        database: process.env.DATABASE_URL ? "configured" : "not_configured",
        ai: "not_configured",
        integrations: {
          fiber: fiber.state,
          fiberDetail: { lastSuccessAt: fiber.lastSuccessAt, ageSeconds: fiber.ageSeconds, error: fiber.lastError },
          leaderboard: {
            chatLink: lb.configured ? "set" : "missing",
            token: lb.token ? "set" : "missing",
            lastRun: lb.lastRun ? { at: lb.lastRun.at, date: lb.lastRun.date, outcome: lb.lastRun.outcome } : null,
            lastPostedAt: lb.lastPosted?.at ?? null,
          },
        },
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}
