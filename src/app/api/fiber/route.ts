import { NextResponse } from "next/server";
import { getFiber } from "@/server/fiber";

export const dynamic = "force-dynamic";

/** Live fiber business data for the warehouse. Requires the HQ passcode (see src/proxy.ts). */
export async function GET() {
  const result = await getFiber();
  return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
}
