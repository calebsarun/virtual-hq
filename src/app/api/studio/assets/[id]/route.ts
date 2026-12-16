import { aiConfigured } from "@/server/studio/config";
import { body, handle, json } from "@/server/studio/http";
import { enqueue } from "@/server/studio/jobs";
import * as repo from "@/server/studio/repo";
import { assetView } from "@/server/studio/views";

export const dynamic = "force-dynamic";

export const GET = handle<{ id: string }>((_req, { id }) => {
  const a = repo.getAsset(id);
  if (!a) throw new Error("Asset not found");
  const metrics = repo.getMetrics(id);
  return json({ asset: assetView(a), metrics, analyses: repo.listAnalyses(id), framesBase: `/api/studio/media/${id}/frame/` });
});

export const PATCH = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<Record<string, unknown>>(req);
  const patch: Record<string, unknown> = {};
  for (const k of ["name", "description", "tags", "favorite", "archived", "projectId", "kind"] as const) if (k in b) patch[k] = b[k];
  if ("kind" in patch && !["reference", "footage", "audio", "brand", "generated"].includes(String(patch.kind))) throw new Error("Bad kind");
  if (Array.isArray(b.collections)) {
    const want = new Set(b.collections as string[]);
    for (const c of repo.listCollections()) repo.setInCollection(c.id, id, want.has(c.id));
  }
  return json({ asset: assetView(repo.updateAsset(id, patch)) });
});

/** Actions: measure again, analyse (or re-analyse with an instruction), make a style from the latest analysis. */
export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ action: string; instruction?: string; name?: string }>(req);
  const a = repo.getAsset(id);
  if (!a) throw new Error("Asset not found");
  if (b.action === "measure") return json({ job: enqueue("measure", { title: `Measure ${a.name}`, assetId: id, projectId: a.projectId }) }, 202);
  if (b.action === "analyze") {
    if (!aiConfigured()) throw new Error("AI analysis needs ANTHROPIC_API_KEY on the server");
    if (!repo.getMetrics(id)) throw new Error("This video has not been measured yet");
    const type = a.kind === "reference" ? "analyze_reference" : "analyze_footage";
    repo.updateAsset(id, { analysisStatus: "queued" });
    return json({ job: enqueue(type, { title: `${a.kind === "reference" ? "Re-analyse reference" : "Analyse footage"}: ${a.name}`, assetId: id, projectId: a.projectId, payload: { instruction: b.instruction ?? "", makeStyle: false } }) }, 202);
  }
  if (b.action === "make_style") {
    if (!aiConfigured()) throw new Error("Style generation needs ANTHROPIC_API_KEY on the server");
    return json({ job: enqueue("generate_style", { title: `Create style from ${a.name}`, assetId: id, projectId: a.projectId, payload: { name: b.name } }) }, 202);
  }
  throw new Error("Unknown action");
});
