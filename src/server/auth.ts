/**
 * Passcode gate. The app is reachable on a public URL and shows real business data,
 * so every page and data route requires a session cookie when HQ_PASSCODE is set.
 *
 * The cookie holds an HMAC of a fixed label keyed by the passcode, never the passcode
 * itself. Changing HQ_PASSCODE on the server signs everyone out.
 */
export const SESSION_COOKIE = "vhq_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 180; // 180 days

export function passcodeConfigured() {
  return Boolean(process.env.HQ_PASSCODE);
}

async function hmacHex(key: string, message: string) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sessionToken(passcode = process.env.HQ_PASSCODE ?? "") {
  return hmacHex(passcode, "virtual-hq-session-v1");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isValidSession(cookieValue: string | undefined) {
  if (!passcodeConfigured()) return true;
  if (!cookieValue) return false;
  return safeEqual(cookieValue, await sessionToken());
}
