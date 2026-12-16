import { body, handle, json } from "@/server/studio/http";
import { enqueue } from "@/server/studio/jobs";

export const dynamic = "force-dynamic";

/** Rules-based first pass from measured footage quality and the style's rhythm (no AI). */
export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ targetDuration?: number; styleId?: string | null; aspect?: string; assetIds?: string[]; title?: string | null }>(req);
  const job = enqueue("auto_assemble", { title: "Auto-assemble first pass", projectId: id, payload: { projectId: id, ...b } });
  return json({ job }, 202);
});
