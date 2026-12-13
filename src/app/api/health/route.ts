import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Reports what is actually connected. Services that do not exist yet are reported
 * as "not_configured" rather than pretending to be healthy.
 */
export function GET() {
  return NextResponse.json({
    status: "ok",
    time: new Date().toISOString(),
    phase: 1,
    services: {
      web: "ok",
      database: process.env.DATABASE_URL ? "configured" : "not_configured",
      ai: "not_configured",
      integrations: "not_configured",
    },
  });
}
