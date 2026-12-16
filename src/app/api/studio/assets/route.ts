import type { AssetKind } from "@/domain/studio/types";
import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";
import { importLink } from "@/server/studio/uploads";
import { assetView } from "@/server/studio/views";

export const dynamic = "force-dynamic";

export const GET = handle((req) => {
  const p = new URL(req.url).searchParams;
  const list = repo.listAssets({
    kind: p.get("kind") ?? undefined,
    projectId: p.get("projectId") ?? undefined,
    q: p.get("q") ?? undefined,
    tag: p.get("tag") ?? undefined,
    favorite: p.get("favorite") === "1",
    archived: p.get("archived") === "1",
    collectionId: p.get("collectionId") ?? undefined,
  });
  return json({ assets: list.map(assetView) });
});

/** Save a link (direct video links download; social links wait for the file). */
export const POST = handle(async (req) => {
  const b = await body<{ url: string; kind?: AssetKind; projectId?: string | null; description?: string; tags?: string[]; name?: string; rightsConfirmed?: boolean }>(req);
  const asset = importLink({ url: b.url, kind: b.kind ?? "reference", projectId: b.projectId ?? null, description: b.description, tags: b.tags, name: b.name, rightsConfirmed: Boolean(b.rightsConfirmed) });
  return json({ asset: assetView(asset) }, 201);
});
