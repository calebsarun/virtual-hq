import type { Timeline } from "@/domain/studio/types";
import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

/** Autosave. Refuses a stale revision (409) so two tabs cannot silently overwrite each other. */
export const PUT = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ timeline: Timeline; revision?: number }>(req);
  const revision = repo.saveTimeline(id, b.timeline, b.revision);
  return json({ revision, savedAt: new Date().toISOString() });
});
