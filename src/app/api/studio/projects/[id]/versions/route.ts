import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

export const GET = handle<{ id: string }>((_req, { id }) => json({ versions: repo.listVersions(id) }));

/** Save the current timeline as a named version. */
export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ label?: string }>(req);
  const { timeline } = repo.getTimeline(id);
  return json({ version: repo.saveVersion(id, timeline, { label: b.label?.trim() || "Saved version", source: "manual" }) }, 201);
});
