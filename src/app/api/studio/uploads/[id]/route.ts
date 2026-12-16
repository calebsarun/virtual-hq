import { handle, json } from "@/server/studio/http";
import { appendChunk, getUpload } from "@/server/studio/uploads";

export const dynamic = "force-dynamic";

/** How much of the upload arrived (resume from here). */
export const GET = handle<{ id: string }>((_req, { id }) => {
  const up = getUpload(id);
  if (!up) throw new Error("Upload not found");
  return json({ received: up.received, size: up.size, assetId: up.assetId });
});

export const PUT = handle<{ id: string }>(async (req, { id }) => {
  const offset = Number(new URL(req.url).searchParams.get("offset") ?? -1);
  return json(await appendChunk(id, offset, req.body));
});
