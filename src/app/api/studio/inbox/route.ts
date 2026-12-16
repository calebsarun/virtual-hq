import type { AssetKind } from "@/domain/studio/types";
import { inboxToken } from "@/server/studio/config";
import { fail, handle, json } from "@/server/studio/http";
import { safeEqual } from "@/server/auth";
import { importLink, receiveWholeFile } from "@/server/studio/uploads";

export const dynamic = "force-dynamic";

/**
 * "Send to Studio" inbox for the iPhone share sheet / Shortcuts, authorised by STUDIO_INBOX_TOKEN
 * (Authorization: Bearer <token>). POST a video file as the body (name in ?name=, original link in
 * ?url=), or POST JSON {"url": "..."} to save a link.
 */
export const POST = handle(async (req) => {
  const token = inboxToken();
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return fail("The inbox is off. Set STUDIO_INBOX_TOKEN on the server to turn it on.", 403);
  if (!safeEqual(given, token)) return fail("Wrong inbox token", 401);
  const p = new URL(req.url).searchParams;
  const kind = ((p.get("kind") as AssetKind) || "reference") as AssetKind;
  const tags = (p.get("tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const b = (await req.json()) as { url?: string; note?: string };
    if (!b.url) return fail("Send a url");
    return json({ asset: importLink({ url: b.url, kind, description: b.note, tags, rightsConfirmed: true }) }, 201);
  }
  if (!req.body) return fail("Send the video file as the request body");
  const name = p.get("name") || `shared-${Date.now()}.mp4`;
  const asset = await receiveWholeFile({ name, kind, sourceUrl: p.get("url"), description: p.get("note") ?? "", tags, rightsConfirmed: true }, req.body);
  return json({ asset }, 201);
});
