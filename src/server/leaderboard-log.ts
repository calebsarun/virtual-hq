import "server-only";

/**
 * What the leaderboard did most recently, for /api/health and the logs. In memory only:
 * the free server restarts when it sleeps, so this is "since the server woke up".
 */
export interface LeaderboardRun {
  at: string;
  date: string;
  outcome: "posted" | "skipped" | "failed" | "blocked";
  detail: string;
  messageId?: string;
}

let last: LeaderboardRun | null = null;
let lastPosted: LeaderboardRun | null = null;

export function recordRun(run: Omit<LeaderboardRun, "at">) {
  last = { at: new Date().toISOString(), ...run };
  if (run.outcome === "posted") lastPosted = last;
  const line = `[leaderboard] ${run.outcome} for ${run.date}: ${run.detail}`;
  if (run.outcome === "failed" || run.outcome === "blocked") console.error(line);
  else console.log(line);
}

export function leaderboardHealth() {
  return {
    configured: Boolean(process.env.DISCORD_WEBHOOK_URL),
    token: Boolean(process.env.LEADERBOARD_TOKEN),
    lastRun: last,
    lastPosted,
  };
}

export function postedToday(date: string) {
  return lastPosted?.date === date;
}
