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
