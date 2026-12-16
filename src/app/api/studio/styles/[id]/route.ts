import type { StyleBody } from "@/domain/studio/types";
import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";
import { styleView } from "@/server/studio/views";

export const dynamic = "force-dynamic";

export const GET = handle<{ id: string }>((_req, { id }) => {
  const s = repo.getStyle(id);
  if (!s) throw new Error("Style not found");
  return json({ style: styleView(s), versions: repo.styleVersions(id) });
});

/** Edit: always a new version; earlier versions stay intact. */
export const PUT = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ body: StyleBody; note?: string }>(req);
  return json({ style: styleView(repo.updateStyleBody(id, b.body, b.note?.trim() || "Edited")) });
});

export const PATCH = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ favorite?: boolean; archived?: boolean; collections?: string[] }>(req);
  const patch: { favorite?: boolean; archived?: boolean } = {};
  if (typeof b.favorite === "boolean") patch.favorite = b.favorite;
  if (typeof b.archived === "boolean") patch.archived = b.archived;
  if (Array.isArray(b.collections)) {
    const want = new Set(b.collections);
    for (const c of repo.listCollections()) repo.setInCollection(c.id, id, want.has(c.id));
  }
  return json({ style: styleView(repo.updateStyleMeta(id, patch)) });
});

/** duplicate | restore (make an old version current, as a new version) | apply (to a project) */
export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ action: string; version?: number; projectId?: string }>(req);
  if (b.action === "duplicate") return json({ style: styleView(repo.duplicateStyle(id)) }, 201);
  if (b.action === "restore") {
    const v = repo.styleVersion(id, Number(b.version));
    if (!v) throw new Error("Version not found");
    return json({ style: styleView(repo.updateStyleBody(id, v.body, `Restored v${v.version}`)) });
  }
  if (b.action === "apply") {
    const s = repo.getStyle(id);
    if (!s) throw new Error("Style not found");
    let projectId = b.projectId;
    if (!projectId) projectId = repo.createProject({ name: `${s.body.name} project`, aspect: s.body.recommendedAspect, styleId: id }).id;
    else {
      repo.updateProject(projectId, { styleId: id });
      const { timeline, revision } = repo.getTimeline(projectId);
      repo.saveTimeline(projectId, { ...timeline, styleId: id }, revision);
    }
    return json({ projectId });
  }
  throw new Error("Unknown action");
});
