import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { DIRS } from "@/server/studio/config";
import { handle } from "@/server/studio/http";
import { getExport } from "@/server/studio/repo";

export const dynamic = "force-dynamic";

/** The finished file. 404 until the render has really completed. */
export const GET = handle<{ id: string }>((req, { id }) => {
  const e = getExport(id);
  if (!e || e.status !== "done" || !e.file) return new Response("Not rendered yet", { status: 404 });
  const p = new URL(req.url).searchParams;
  const file = path.join(DIRS.exports, p.get("srt") === "1" ? e.file.replace(/\.(mp4|mov)$/, ".srt") : e.file);
  if (!fs.existsSync(file)) return new Response("File missing", { status: 404 });
  const size = fs.statSync(file).size;
  const ext = path.extname(file);
  const name = `${e.filename.replace(/[^\w .-]+/g, "_")}${ext}`;
  const range = req.headers.get("range");
  const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
  const type = ext === ".srt" ? "text/plain" : ext === ".mov" ? "video/quicktime" : "video/mp4";
  const disp = p.get("download") === "1" ? `attachment; filename="${name}"` : "inline";
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = Math.min(m[2] ? Number(m[2]) : size - 1, size - 1);
    return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream, { status: 206, headers: { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1), "Content-Disposition": disp } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, { headers: { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": String(size), "Content-Disposition": disp } });
});
