import { resolveImportScript, toEdl, toOtio, type InterchangeAsset } from "@/domain/studio/interchange";
import { handle } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

/** Download the timeline for DaVinci Resolve: .otio (all tracks), .edl (main video) or the import script. */
export const GET = handle<{ id: string }>((req, { id }) => {
  const format = new URL(req.url).searchParams.get("format") ?? "otio";
  const project = repo.getProject(id);
  if (!project) throw new Error("Project not found");
  const { timeline } = repo.getTimeline(id);
  const assets: Record<string, InterchangeAsset> = {};
  for (const a of repo.listAssets({ projectId: id })) if (a.media && a.originalFile) assets[a.id] = { name: a.name, fileName: a.originalFile, duration: a.media.duration, fps: a.media.fps };
  const slug = project.name.replace(/[^\w-]+/g, "_").slice(0, 50) || "timeline";
  const [content, file, type] =
    format === "edl" ? [toEdl(timeline, project.name, assets), `${slug}.edl`, "text/plain"] : format === "resolve" ? [resolveImportScript(project.name), "resolve_import.py", "text/x-python"] : [toOtio(timeline, project.name, assets), "timeline.otio", "application/json"];
  return new Response(content, { headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${file}"` } });
});
