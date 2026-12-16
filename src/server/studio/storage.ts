import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Asset } from "@/domain/studio/types";
import { ALLOWED_EXTENSIONS, DIRS } from "./config";

export function safeName(name: string) {
  const base = path.basename(name).replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, " ").trim();
  return base.slice(-120) || "file";
}

export function checkExtension(name: string) {
  const ext = path.extname(name).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) throw new Error(`File type ${ext || "(none)"} is not supported. Use MP4, MOV, WEBM, MKV, audio (MP3, WAV, M4A) or images (PNG, JPG).`);
  return ext;
}

/** Absolute path of an asset's master file (originals are never modified; exports live in their own folder). */
export function assetFile(a: Asset): string | null {
  if (!a.originalFile) return null;
  return a.kind === "export" ? path.join(DIRS.exports, a.originalFile) : path.join(DIRS.originals, a.originalFile);
}

export const proxyFile = (aid: string) => path.join(DIRS.proxies, `${aid}.mp4`);
export const thumbFile = (aid: string) => path.join(DIRS.thumbs, `${aid}.jpg`);
export const filmstripFile = (aid: string) => path.join(DIRS.thumbs, `${aid}_strip.jpg`);
export const peaksFile = (aid: string) => path.join(DIRS.peaks, `${aid}.json`);
export const framesDir = (aid: string) => path.join(DIRS.frames, aid);

/** The file the editor plays: the proxy if one exists, otherwise the original. */
export function playableFile(a: Asset): string | null {
  const p = proxyFile(a.id);
  if (fs.existsSync(p)) return p;
  return assetFile(a);
}

/** Lock an original so nothing (including this app) can overwrite it by accident. */
export function protectOriginal(file: string) {
  try {
    fs.chmodSync(file, 0o444);
  } catch {
    /* best effort */
  }
}

/** Resolve a path under a root, refusing anything that escapes it. */
export function within(root: string, rel: string) {
  const p = path.resolve(root, rel);
  if (!p.startsWith(path.resolve(root) + path.sep)) throw new Error("Bad path");
  return p;
}
