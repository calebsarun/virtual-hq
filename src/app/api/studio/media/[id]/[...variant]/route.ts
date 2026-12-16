import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { handle } from "@/server/studio/http";
import { getAsset, getMetrics } from "@/server/studio/repo";
import { assetFile, filmstripFile, framesDir, peaksFile, proxyFile, thumbFile, within } from "@/server/studio/storage";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac", ".ogg": "audio/ogg", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };

/** Serves media with HTTP range support (needed for scrubbing video in the browser). */
function sendFile(req: Request, file: string, download?: string) {
  if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
  const size = fs.statSync(file).size;
  const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  const headers: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  if (download) headers["Content-Disposition"] = `attachment; filename="${download.replace(/"/g, "")}"`;
  const range = req.headers.get("range");
  const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
  if (m) {
    let start = m[1] ? Number(m[1]) : 0;
    let end = m[2] ? Number(m[2]) : size - 1;
    if (!m[1] && m[2]) {
      start = Math.max(0, size - Number(m[2]));
      end = size - 1;
    }
    end = Math.min(end, size - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}

export const GET = handle<{ id: string; variant: string[] }>((req, { id, variant }) => {
  const a = getAsset(id);
  if (!a) throw new Error("Asset not found");
  const [v, ...rest] = variant;
  const dl = new URL(req.url).searchParams.get("download") === "1";
  switch (v) {
    case "proxy":
      return sendFile(req, proxyFile(id));
    case "original": {
      const f = assetFile(a);
      return f ? sendFile(req, f, dl ? `${a.name}${path.extname(f)}` : undefined) : new Response("No file", { status: 404 });
    }
    case "thumb":
      return sendFile(req, thumbFile(id));
    case "strip":
      return sendFile(req, filmstripFile(id));
    case "peaks":
      return sendFile(req, peaksFile(id));
    case "contact": {
      const m = getMetrics(id);
      return m?.contactSheet ? sendFile(req, path.join(framesDir(id), m.contactSheet)) : new Response("No contact sheet", { status: 404 });
    }
    case "frame":
      return sendFile(req, within(framesDir(id), rest.join("/")));
    default:
      return new Response("Unknown variant", { status: 404 });
  }
});
