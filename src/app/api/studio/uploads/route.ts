import { LIMITS } from "@/server/studio/config";
import { body, handle, json } from "@/server/studio/http";
import { startUpload, type NewUpload } from "@/server/studio/uploads";
import { assetView } from "@/server/studio/views";

export const dynamic = "force-dynamic";

/** Start a resumable upload. Then PUT chunks to /api/studio/uploads/{id}?offset=N. */
export const POST = handle(async (req) => {
  const b = await body<NewUpload>(req);
  const { upload, asset } = startUpload(b);
  return json({ uploadId: upload.id, chunkSize: LIMITS.chunkBytes, received: 0, asset: assetView(asset) }, 201);
});
