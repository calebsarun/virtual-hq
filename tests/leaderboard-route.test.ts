import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import fixture from "./fixtures/fiber-feed.json";

vi.mock("server-only", () => ({}));

const HOOK = "https://discord.com/api/webhooks/1/abc";
const FEED = "https://feed.example/x";

type Call = { url: string; body?: string };
let calls: Call[];
let chatAnswers: Array<() => Response>;

beforeEach(() => {
  vi.resetModules();
  calls = [];
  chatAnswers = [];
  process.env.LEADERBOARD_TOKEN = "t0ken";
  process.env.FIBER_FEED_URL = FEED;
  process.env.DISCORD_WEBHOOK_URL = HOOK;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, body: init?.body as string | undefined });
      if (u.startsWith(FEED)) return new Response(JSON.stringify(fixture), { status: 200 });
      const next = chatAnswers.shift();
      return next ? next() : new Response(JSON.stringify({ id: "m1" }), { status: 200 });
    }),
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T02:30:00Z")); // 9:30 PM Eastern on Dec 13
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const req = (method: string, qs = "", token = "t0ken") =>
  new NextRequest(`http://hq.local/api/leaderboard${qs}`, { method, headers: { authorization: `Bearer ${token}` } });

async function route() {
  return import("@/app/api/leaderboard/route");
}

describe("leaderboard route", () => {
  it("refuses a wrong token", async () => {
    const { POST } = await route();
    expect((await POST(req("POST", "?scheduled=1", "nope"))).status).toBe(401);
  });

  it("posts once at 9 PM, confirms delivery, and skips a second scheduled run", async () => {
    const { POST } = await route();
    const r1 = await (await POST(req("POST", "?scheduled=1"))).json();
    expect(r1).toMatchObject({ ok: true, posted: true, date: "2026-12-13", messageId: "m1" });
    const chat = calls.filter((c) => c.url.startsWith("https://discord.com"));
    expect(chat.length).toBe(1);
    expect(chat[0].url).toContain("wait=true");
    const r2 = await (await POST(req("POST", "?scheduled=1"))).json();
    expect(r2.skipped).toBe("Already posted today");
    expect(calls.filter((c) => c.url.startsWith("https://discord.com")).length).toBe(1);
  });

  it("does nothing outside the 9 PM hour", async () => {
    vi.setSystemTime(new Date("2026-12-14T01:30:00Z")); // 8:30 PM Eastern
    const { POST } = await route();
    const r = await (await POST(req("POST", "?scheduled=1"))).json();
    expect(r.skipped).toMatch(/not 9 PM/);
    expect(calls.length).toBe(0);
  });

  it("says not_configured (no retry) when the chat link is missing", async () => {
    delete process.env.DISCORD_WEBHOOK_URL;
    const { POST } = await route();
    const res = await POST(req("POST", "?scheduled=1"));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("not_configured");
  });

  it("retries once on a rate limit and then succeeds", async () => {
    chatAnswers.push(() => new Response(JSON.stringify({ retry_after: 0.5 }), { status: 429 }));
    const { POST } = await route();
    const r = await (await POST(req("POST", "?scheduled=1"))).json();
    expect(r.posted).toBe(true);
    expect(calls.filter((c) => c.url.startsWith("https://discord.com")).length).toBe(2);
  });

  it("does not retry a rejected link and does not mark the day as posted", async () => {
    chatAnswers.push(() => new Response("{}", { status: 404 }));
    const { POST } = await route();
    const res = await POST(req("POST", "?scheduled=1"));
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe("chat_rejected");
    expect(calls.filter((c) => c.url.startsWith("https://discord.com")).length).toBe(1);
    const again = await (await POST(req("POST", "?scheduled=1"))).json();
    expect(again.posted).toBe(true);
  });

  it("previews without posting", async () => {
    const { GET } = await route();
    const r = await (await GET(req("GET", "?date=2026-12-13"))).json();
    expect(r.preview).toBe(true);
    expect(r.text).toContain("Sales Leaderboard");
    expect(r.lb.problems).toEqual([]);
    expect(calls.some((c) => c.url.startsWith("https://discord.com"))).toBe(false);
  });

  it("health reports the outcome without business numbers", async () => {
    const { POST } = await route();
    await POST(req("POST", "?scheduled=1"));
    const { GET } = await import("@/app/api/health/route");
    const h = await GET().json();
    expect(h.services.integrations.leaderboard).toMatchObject({ chatLink: "set", lastRun: { outcome: "posted" } });
    expect(JSON.stringify(h)).not.toContain("Test Person");
    expect(JSON.stringify(h)).not.toContain("webhooks");
  });
});
