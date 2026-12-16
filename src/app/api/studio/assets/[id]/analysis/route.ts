import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

/** Hand-edit an analysis: saved as a new version (marked edited) so the original stays comparable. */
export const PUT = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ result: Record<string, unknown> }>(req);
  const prev = repo.latestAnalysis(id);
  if (!prev?.result) throw new Error("There is no analysis to edit yet");
  const merged = { ...prev.result, ...b.result } as typeof prev.result;
  const a = repo.addAnalysis({ assetId: id, kind: prev.kind, status: "done", result: merged, inputs: prev.inputs, edited: true });
  return json({ analysis: a });
});
