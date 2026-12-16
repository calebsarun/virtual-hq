import { body, handle, json } from "@/server/studio/http";
import { listJobs } from "@/server/studio/jobs";
import * as repo from "@/server/studio/repo";
import { assetView } from "@/server/studio/views";

export const dynamic = "force-dynamic";

export const GET = handle<{ id: string }>((_req, { id }) => {
  const project = repo.getProject(id);
  if (!project) throw new Error("Project not found");
  const { timeline, revision, updatedAt } = repo.getTimeline(id);
  return json({
    project,
    timeline,
    revision,
    savedAt: updatedAt,
    assets: repo.listAssets({ projectId: id }).map(assetView),
    versions: repo.listVersions(id),
    messages: repo.listMessages(id),
    exports: repo.listExports(id),
    jobs: listJobs({ projectId: id, limit: 50 }),
  });
});

export const PATCH = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<Record<string, unknown>>(req);
  const allowed = ["name", "description", "status", "styleId", "notes", "ui"] as const;
  const patch: Record<string, unknown> = {};
  for (const k of allowed) if (k in b) patch[k] = b[k];
  if ("ui" in patch) patch.openedAt = new Date().toISOString();
  const project = repo.updateProject(id, patch);
  if ("styleId" in b) {
    const { timeline, revision } = repo.getTimeline(id);
    repo.saveTimeline(id, { ...timeline, styleId: (b.styleId as string | null) ?? null }, revision);
  }
  return json({ project });
});

export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ action: string }>(req);
  if (b.action === "duplicate") return json({ project: repo.duplicateProject(id) }, 201);
  throw new Error("Unknown action");
});
