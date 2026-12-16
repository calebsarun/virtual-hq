import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ itemId: string; on: boolean }>(req);
  repo.setInCollection(id, b.itemId, Boolean(b.on));
  return json({ items: repo.collectionItems(id) });
});
