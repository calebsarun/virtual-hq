import { NextResponse } from "next/server";
import { HQ_LAYOUT } from "@/domain/world/hq-layout";

/** Serves the headquarters definition. Phase 2 reads this from the database. */
export function GET() {
  return NextResponse.json(HQ_LAYOUT);
}
