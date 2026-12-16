import type { Collection } from "@/domain/studio/types";
import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

export const GET = handle(() => json({ collections: repo.listCollections() }));
export const POST = handle(async (req) => {
  const b = await body<{ name: string; kind?: Collection["kind"] }>(req);
  if (!b.name?.trim()) throw new Error("Name the collection");
  return json({ collection: repo.createCollection(b.name.trim(), b.kind ?? "references") }, 201);
});
