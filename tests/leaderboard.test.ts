import { describe, expect, it } from "vitest";
import { buildLeaderboard, weekStart, easternClock, formatLeaderboard, webhookBody } from "@/domain/leaderboard";
import type { FiberData } from "@/domain/fiber";

const base = (sales: FiberData["sales"], people: FiberData["people"]): FiberData => ({
  summary: { sales: { today: { deals: 4 }, this_week: { deals: 10 }, this_month: { deals: 30 } } } as unknown as FiberData["summary"],
  people,
  recruiters: [],
  sales,
  payouts: {},
  calls: [],
  leaders: [] as unknown as FiberData["leaders"],
});

const data = base(
  [
    { id: 1, date: "2026-12-13", rep: "Lamin" },
    { id: 2, date: "2026-12-13", rep: "Lamin", n: 1 },
    { id: 6, date: "2026-12-13", rep: "Lamin", n: 1 },
    { id: 7, date: "2026-12-13", rep: "Lamin", n: -1 },
    { id: 3, date: "2026-12-13", rep: "Ari" },
    { id: 4, date: "2026-12-13", rep: "Ari", status: "Cancelled", n: 1 },
    { id: 5, date: "2026-12-12", rep: "Bo" },
  ],
  [
    { id: 1, name: "Lamin", role: "rep", stage: "maintain", activity: "active" },
    { id: 2, name: "Ari", role: "rep", stage: "train", activity: "active" },
    { id: 3, name: "Bo", role: "rep", stage: "maintain", activity: "active" },
    { id: 4, name: "Old", role: "rep", stage: "inactive", activity: "inactive" },
    { id: 5, name: "Applicant", role: "rep", stage: "applied", activity: "new" },
  ],
);

describe("leaderboard", () => {
  it("counts today's sales per rep, skips cancelled and other days, lists the team at 0", () => {
    const lb = buildLeaderboard(data, "2026-12-13");
    expect(lb.rows).toEqual([
      { name: "Lamin", sales: 3 },
      { name: "Ari", sales: 1 },
      { name: "Bo", sales: 0 },
    ]);
    expect(lb.total).toBe(4);
    expect(lb.checkIn.map((r) => r.name)).toEqual(["Bo", "Ari"]);
  });

  it("formats a short chat message", () => {
    const text = formatLeaderboard(buildLeaderboard(data, "2026-12-13"));
    expect(text).toContain("🥇 Lamin: 3");
    expect(text).toContain("🥈 Ari: 1");
    expect(text).toContain("Bo (0), Ari (1)");
    expect(text).toContain("This week: 5 sales");
    expect(text).toContain("This month: 5 sales");
    expect(text).not.toContain("Old");
  });

  it("starts weeks on Monday", () => {
    expect(weekStart("2026-12-13")).toBe("2026-12-07");
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
  });

  it("says so when nobody sold", () => {
    const text = formatLeaderboard(buildLeaderboard(data, "2026-12-20"));
    expect(text).toContain("No sales logged today.");
  });

  it("uses Eastern time across daylight saving", () => {
    expect(easternClock(new Date("2026-12-14T02:00:00Z"))).toEqual({ date: "2026-12-13", hour: 21 });
    expect(easternClock(new Date("2026-07-15T01:00:00Z"))).toEqual({ date: "2026-07-14", hour: 21 });
  });

  it("builds Discord and Slack bodies", () => {
    expect(webhookBody("https://discord.com/api/webhooks/x", "hi")).toMatchObject({ content: "hi" });
    expect(webhookBody("https://hooks.slack.com/services/x", "hi")).toEqual({ text: "hi" });
  });
});
