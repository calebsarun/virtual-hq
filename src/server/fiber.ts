import "server-only";
import { trimFeed, type FiberData, type FiberStatus } from "@/domain/fiber";

/**
 * Reads the fiber business's dashboard feed on the server. The feed link is a secret
 * (it works like a password), so it only ever lives in the FIBER_FEED_URL environment
 * variable on the server; it is never sent to the browser or written to logs.
 *
 * The feed allows 1200 requests an hour; we cache for 60 s, so at most 60 an hour no
 * matter how many people have the HQ open.
 */
const TTL_MS = 60_000;
const TIMEOUT_MS = 10_000;

let cache: { at: number; data: FiberData } | null = null;
let lastError: string | null = null;
let inflight: Promise<FiberStatus> | null = null;

export function fiberConfigured() {
  return Boolean(process.env.FIBER_FEED_URL);
}

async function fetchFeed(url: string): Promise<FiberStatus> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`Feed answered ${res.status}`);
    const data = trimFeed(await res.json());
    cache = { at: Date.now(), data };
    if (lastError) console.log("[fiber] feed recovered");
    lastError = null;
    console.log(`[fiber] feed ok: ${data.people.length} people, ${data.recruiters.length} recruiters, ${data.sales.length} sales, ${data.calls.length} calls`);
    return { status: "connected", fetchedAt: new Date(cache.at).toISOString(), data };
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? "Feed timed out" : e.message) : "Feed failed";
    lastError = msg;
    console.error(`[fiber] feed error: ${msg}`);
    return cache ? { status: "error", error: msg, fetchedAt: new Date(cache.at).toISOString(), data: cache.data } : { status: "error", error: msg };
  }
}

export async function getFiber(): Promise<FiberStatus> {
  const url = process.env.FIBER_FEED_URL;
  if (!url) return { status: "not_configured" };
  if (cache && Date.now() - cache.at < TTL_MS) return { status: "connected", fetchedAt: new Date(cache.at).toISOString(), data: cache.data };
  inflight ??= fetchFeed(url).finally(() => {
    inflight = null;
  });
  return inflight;
}

export function fiberHealth() {
  if (!fiberConfigured()) return "not_configured";
  if (lastError) return "error";
  return cache ? "connected" : "configured";
}

/** Health detail without any business data: state, when the feed last answered, and its age. */
export function fiberHealthDetail() {
  const at = cache ? new Date(cache.at).toISOString() : null;
  return { state: fiberHealth(), lastSuccessAt: at, ageSeconds: cache ? Math.round((Date.now() - cache.at) / 1000) : null, lastError };
}
