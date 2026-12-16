import { handle, json } from "@/server/studio/http";
import { listJobs } from "@/server/studio/jobs";

export const dynamic = "force-dynamic";

export const GET = handle((req) => {
  const p = new URL(req.url).searchParams;
  return json({ jobs: listJobs({ projectId: p.get("projectId") ?? undefined, limit: Number(p.get("limit") ?? 150) }) });
});
