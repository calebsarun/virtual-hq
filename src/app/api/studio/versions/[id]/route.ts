import { body, handle, json } from "@/server/studio/http";
import { resolveWaiting } from "@/server/studio/jobs";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

export const GET = handle<{ id: string }>((_req, { id }) => {
  const v = repo.getVersion(id);
  if (!v) throw new Error("Version not found");
  return json(v);
});

/**
 * approve: the proposal becomes the project's timeline (the previous timeline is kept as a version first).
 * reject: the proposal is marked rejected; nothing changes.
 * restore: go back to any saved version (the current one is kept first).
 */
export const POST = handle<{ id: string }>(async (req, { id }) => {
  const { action } = await body<{ action: "approve" | "reject" | "restore" }>(req);
  const v = repo.getVersion(id);
  if (!v) throw new Error("Version not found");
  const pid = v.meta.projectId;
  const jobFor = repo.listMessages(pid).find((m) => m.proposalVersionId === id || m.variants?.includes(id))?.jobId;
  if (action === "reject") {
    repo.setVersionStatus(id, "rejected");
    if (jobFor) resolveWaiting(jobFor, "rejected");
    return json({ ok: true });
  }
  const cur = repo.getTimeline(pid);
  repo.saveVersion(pid, cur.timeline, { label: action === "approve" ? `Before: ${v.meta.label}` : "Before restore", source: "autosave" });
  const revision = repo.saveTimeline(pid, v.timeline);
  if (action === "approve") {
    repo.setVersionStatus(id, "saved");
    if (jobFor) resolveWaiting(jobFor, "approved");
  }
  return json({ ok: true, revision, timeline: v.timeline });
});
