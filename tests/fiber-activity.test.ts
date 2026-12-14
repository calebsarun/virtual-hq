import { describe, expect, it } from "vitest";
import fixture from "./fixtures/fiber-feed.json";
import { trimFeed } from "@/domain/fiber";
import { diffFeeds, easternDay, mergeActivity, todaysActivity } from "@/domain/fiber-activity";

const base = () => trimFeed(structuredClone(fixture));

describe("fiber activity", () => {
  it("lists today's sales from record dates (Eastern day)", () => {
    const d = base();
    const now = Date.parse("2026-12-13T18:00:00Z");
    const ev = todaysActivity(d, now);
    expect(easternDay(now)).toBe("2026-12-13");
    expect(ev.some((e) => e.kind === "sale" && e.text.includes("Test Person 2") && e.key === "fiber:2")).toBe(true);
    expect(ev.every((e) => !e.noticed)).toBe(true);
  });

  it("reports nothing when the feed did not change", () => {
    expect(diffFeeds(base(), base())).toEqual([]);
  });

  it("spots a new sale, a first sale, a stage move, a new person and a new call", () => {
    const prev = base();
    const next = base();
    const p3 = next.people.find((p) => p.id === 3)!;
    p3.first_sale_at = "2026-12-14";
    next.sales.unshift({ id: 999, date: "2026-12-14", rep: p3.name, rep_id: 3, status: "pending" });
    next.sales.unshift({ id: 998, date: "2026-12-14", rep: "Test Person 2", status: "pending" });
    next.people[0].stage = next.people[0].stage === "train" ? "flyout" : "train";
    next.people.push({ id: 777, name: "Brand New", role: "rep", stage: "applied", activity: "new" });
    next.calls.push({ id: 55, start: "2026-12-15T15:00:00Z", host: "Test Person 1", recruit: "Brand New", recruit_id: 777 });
    const ev = diffFeeds(prev, next, Date.parse("2026-12-14T12:00:00Z"));
    const kinds = ev.map((e) => e.kind).sort();
    expect(kinds).toEqual(["call", "first_sale", "join", "sale", "stage"]);
    expect(ev.find((e) => e.kind === "first_sale")!.key).toBe("fiber:3");
    expect(ev.find((e) => e.kind === "sale")!.key).toBe("fiber:2");
    expect(ev.every((e) => e.noticed)).toBe(true);
  });

  it("spots a cancelled sale and never lists an event twice", () => {
    const prev = base();
    const next = base();
    next.sales[0].cancelled_at = "2026-12-14";
    const ev = diffFeeds(prev, next);
    expect(ev.map((e) => e.kind)).toEqual(["cancel"]);
    const merged = mergeActivity(mergeActivity([], ev), ev);
    expect(merged).toHaveLength(1);
  });
});
