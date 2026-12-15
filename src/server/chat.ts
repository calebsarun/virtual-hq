import "server-only";

/**
 * Posts one message to a chat webhook (Discord or Slack) and confirms delivery.
 *
 * - Discord links get `?wait=true`, so a success means Discord stored the message and we get
 *   its id back (recorded as proof of delivery).
 * - A 429 (rate limited) is retried once after the wait Discord asks for (capped at 10 s).
 * - Network errors and 5xx are retried once after 3 s. 4xx other than 429 are not retried:
 *   they mean the link is wrong or was deleted, and retrying would not help.
 * The webhook link is a secret and is never logged.
 */
export type ChatResult = { ok: true; messageId?: string } | { ok: false; status?: number; error: string; retryable: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function withWait(url: string) {
  if (!/discord(app)?\.com\/api\/webhooks\//.test(url)) return url;
  const u = new URL(url);
  u.searchParams.set("wait", "true");
  return u.toString();
}

async function once(url: string, body: unknown): Promise<ChatResult & { retryAfterMs?: number }> {
  let res: Response;
  try {
    res = await fetch(withWait(url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    const timeout = e instanceof Error && e.name === "TimeoutError";
    return { ok: false, error: timeout ? "Chat did not answer in 15 s" : "Could not reach the chat", retryable: true };
  }
  if (res.ok) {
    const j = (await res.json().catch(() => null)) as { id?: unknown } | null;
    return { ok: true, messageId: j && typeof j.id === "string" ? j.id : undefined };
  }
  if (res.status === 429) {
    const j = (await res.json().catch(() => null)) as { retry_after?: unknown } | null;
    const sec = j && typeof j.retry_after === "number" ? j.retry_after : Number(res.headers.get("retry-after") ?? 2);
    return { ok: false, status: 429, error: "Chat rate limit", retryable: true, retryAfterMs: Math.min(10_000, Math.max(500, sec * 1000)) };
  }
  return { ok: false, status: res.status, error: `Chat answered ${res.status}`, retryable: res.status >= 500 };
}

export async function postToChat(url: string, body: unknown): Promise<ChatResult> {
  const first = await once(url, body);
  if (first.ok || !first.retryable) return first;
  await sleep(first.retryAfterMs ?? 3_000);
  const second = await once(url, body);
  if (second.ok) return second;
  return { ok: false, status: second.status, error: second.error, retryable: second.retryable };
}
