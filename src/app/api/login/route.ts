import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE, passcodeConfigured, safeEqual, sessionToken } from "@/server/auth";

export const dynamic = "force-dynamic";

/** Small in-memory throttle: at most 10 wrong attempts per address per 10 minutes. */
const attempts = new Map<string, { n: number; until: number }>();

export async function POST(req: Request) {
  if (!passcodeConfigured()) return NextResponse.json({ ok: true });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const now = Date.now();
  const a = attempts.get(ip);
  if (a && a.until > now && a.n >= 10) return NextResponse.json({ error: "Too many tries. Wait 10 minutes." }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { passcode?: unknown };
  const given = typeof body.passcode === "string" ? body.passcode.trim() : "";
  const expected = await sessionToken();
  if (!given || !safeEqual(await sessionToken(given), expected)) {
    const cur = a && a.until > now ? a : { n: 0, until: now + 10 * 60_000 };
    cur.n++;
    attempts.set(ip, cur);
    return NextResponse.json({ error: "Wrong passcode" }, { status: 401 });
  }
  attempts.delete(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, expected, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_MAX_AGE });
  return res;
}
