import { describe, expect, it } from "vitest";
import feed from "./fixtures/fiber-feed.json";
import { peopleInStage, rankRecruiters, total, trimFeed, upcomingCalls } from "@/domain/fiber";
import { headline } from "@/three/FiberWorld";

describe("fiber feed", () => {
  const d = trimFeed(feed);
  it("drops contact details", () => {
    expect(d.people.every((p) => !("email" in p) && !("phone" in p))).toBe(true);
    expect(d.people.length).toBe(feed.people.length);
  });
  it("rejects a feed without a summary", () => {
    expect(() => trimFeed({ people: [] })).toThrow();
  });
  it("puts each person in their real stage", () => {
    expect(peopleInStage(d.people, "applied").length).toBe(feed.summary.by_stage.applied);
    expect(peopleInStage(d.people, "maintain").every((p) => p.stage === "maintain")).toBe(true);
  });
  it("seats recruiters by team deals this month", () => {
    expect(rankRecruiters(d.recruiters).map((r) => r.id)).toEqual([16, 1]);
  });
  it("console headlines come straight from the feed", () => {
    expect(headline(d, "fiber:sales").value).toBe("2");
    expect(headline(d, "fiber:recruiter:0").value).toBe("Test Person 16");
    expect(headline(d, "fiber:recruiter:5").value).toBe("No recruiter");
    expect(headline(undefined, "fiber:sales").value).toBe("—");
  });
  it("sums payouts and filters calls", () => {
    expect(total({ a: 1, b: 2 })).toBe(3);
    expect(total(undefined)).toBeUndefined();
    expect(upcomingCalls(d.calls).length).toBe(1);
  });
});

import { buildRoster } from "@/domain/fiber-roster";
import { HQ_LAYOUT } from "@/domain/world";

describe("fiber roster", () => {
  const d = trimFeed(feed);
  const r = buildRoster(HQ_LAYOUT, d, Date.parse("2026-12-14T00:10:00Z"));
  it("one entry per real person, no duplicates", () => {
    const ids = new Set([...d.people.map((p) => String(p.id)), ...d.leaders.map((l) => String(l.id))]);
    expect(r.length).toBe(ids.size);
    expect(new Set(r.map((e) => e.key)).size).toBe(r.length);
  });
  it("seats leaders and recruiters at desks, everyone else in their stage", () => {
    expect(r.find((e) => e.key === "fiber:L1")?.workstationId).toBe("fiber.leader.0");
    expect(r.find((e) => e.key === "fiber:16")?.workstationId).toBe("fiber.recruiter.0");
    const applicant = r.find((e) => e.person?.stage === "applied" && e.role === "rep")!;
    expect(applicant.zoneId).toBe("fiber-pipeline");
    expect(r.find((e) => e.person?.stage === "inactive")?.zoneId).toBe("fiber-bench");
  });
  it("reporting lines come from upline_id", () => {
    const leader = r.find((e) => e.key === "fiber:L1")!;
    expect(r.find((e) => e.key === "fiber:16")?.managerKey).toBe("fiber:L1");
    expect(leader.reportKeys).toContain("fiber:1");
  });
  it("status comes only from the feed (booked call → on a call)", () => {
    expect(r.find((e) => e.key === "fiber:3")?.status.label).toBe("On a booked call");
    expect(r.find((e) => e.key === "fiber:L1")?.status.label).toBe("Unknown");
  });
  it("every home spot is inside the warehouse", () => {
    const b = HQ_LAYOUT.buildings.find((x) => x.id === "fiber")!.bounds;
    expect(r.every((e) => e.home.x > b.minX && e.home.x < b.maxX && e.home.z > b.minZ && e.home.z < b.maxZ)).toBe(true);
  });
});
