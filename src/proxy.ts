import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isValidSession } from "@/server/auth";

/** Paths that must work before signing in (the login screen, app icons, health check). */
const PUBLIC = [/^\/login$/, /^\/api\/studio\/inbox$/, /^\/api\/login$/, /^\/api\/health$/, /^\/api\/leaderboard$/, /^\/manifest\.webmanifest$/, /^\/icons\//, /^\/fonts\//, /^\/apple-icon/, /^\/icon\.svg$/, /^\/favicon/];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  if (await isValidSession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
