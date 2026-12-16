import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Asset, AssetKind, Platform } from "@/domain/studio/types";
import { DIRS, LIMITS } from "./config";
import { id, now, one, run } from "./db";
import { enqueue } from "./jobs";
import { detectPlatform, NO_DIRECT_IMPORT } from "./pipeline";
import * as repo from "./repo";
import { checkExtension, safeName } from "./storage";

/**
 * Resumable uploads. The browser sends 8 MB chunks with their byte offset; the server appends
 * only when the offset matches what it already has, so a dropped connection resumes from the last
 * good byte (GET the upload to see `received`). Finished files move into originals and are queued
 * for processing.
 */
export interface UploadSession {
  id: string;
  assetId: string;
  name: string;
  size: number;
  received: number;
  file: string;
  createdAt: string;
}

export interface NewUpload {
  name: string;
  size: number;
  kind: AssetKind;
  projectId?: string | null;
  rightsConfirmed: boolean;
  sourceUrl?: string | null;
  description?: string;
  tags?: string[];
  existingAssetId?: string | null; // attach the file to a saved link ("awaiting_file")
}

const KINDS: AssetKind[] = ["reference", "footage", "audio", "brand", "generated"];

export function startUpload(input: NewUpload): { upload: UploadSession; asset: Asset } {
  if (!input.rightsConfirmed) throw new Error("Confirm that you have the right to use this file");
  if (!KINDS.includes(input.kind)) throw new Error("Unknown library section");
  const name = safeName(input.name);
  checkExtension(name);
  if (!(input.size > 0)) throw new Error("Empty file");
  if (input.size > LIMITS.maxUploadBytes) throw new Error(`File is larger than ${Math.round(LIMITS.maxUploadBytes / 1024 / 1024)} MB`);
  let asset: Asset;
  if (input.existingAssetId) {
    const ex = repo.getAsset(input.existingAssetId);
    if (!ex) throw new Error("Asset not found");
    if (ex.originalFile) throw new Error("This item already has a file; originals are never replaced");
    asset = repo.updateAsset(ex.id, { status: "uploading", rightsConfirmed: true });
  } else {
    const platform: Platform = input.sourceUrl ? detectPlatform(input.sourceUrl) : "upload";
    asset = repo.createAsset({ kind: input.kind, name: name.replace(/\.[^.]+$/, ""), status: "uploading", projectId: input.projectId ?? null, sourceUrl: input.sourceUrl ?? null, platform, description: input.description ?? "", tags: input.tags ?? [], rightsConfirmed: true });
  }
  const up: UploadSession = { id: id("upl"), assetId: asset.id, name, size: input.size, received: 0, file: path.join(DIRS.uploads, `${asset.id}${path.extname(name).toLowerCase()}`), createdAt: now() };
  fs.writeFileSync(up.file, "");
  run("INSERT INTO uploads (id, data, updated_at) VALUES (?, ?, ?)", up.id, JSON.stringify(up), now());
  return { upload: up, asset };
}

export function getUpload(uid: string): UploadSession | null {
  const up = one<UploadSession>("SELECT data FROM uploads WHERE id = ?", uid);
  if (!up) return null;
  // the file on disk is the source of truth for how much arrived
  const received = fs.existsSync(up.file) ? fs.statSync(up.file).size : 0;
  return { ...up, received };
}

export async function appendChunk(uid: string, offset: number, body: ReadableStream<Uint8Array> | null): Promise<{ received: number; done: boolean; assetId: string }> {
  const up = getUpload(uid);
  if (!up) throw new Error("Upload not found");
  if (!body) throw new Error("Empty chunk");
  if (offset !== up.received) return { received: up.received, done: false, assetId: up.assetId }; // client resumes from here
  const ws = fs.createWriteStream(up.file, { flags: "a" });
  let n = 0;
  const src = Readable.fromWeb(body as import("node:stream/web").ReadableStream);
  src.on("data", (c: Buffer) => {
    n += c.length;
    if (n > LIMITS.chunkBytes * 2 || up.received + n > up.size) src.destroy(new Error("Chunk is larger than expected"));
  });
  await pipeline(src, ws);
  const received = fs.statSync(up.file).size;
  run("UPDATE uploads SET updated_at = ? WHERE id = ?", now(), uid);
  if (received === up.size) {
    finishUpload(up);
    return { received, done: true, assetId: up.assetId };
  }
  return { received, done: false, assetId: up.assetId };
}

function finishUpload(up: UploadSession) {
  const fileName = path.basename(up.file);
  const dst = path.join(DIRS.originals, fileName);
  fs.renameSync(up.file, dst);
  run("DELETE FROM uploads WHERE id = ?", up.id);
  const a = repo.updateAsset(up.assetId, { originalFile: fileName, status: "processing" });
  enqueue("ingest", { title: `Process ${a.name}`, assetId: a.id, projectId: a.projectId });
}

/** One-shot streamed upload (iPhone share sheet / Shortcuts inbox). */
export async function receiveWholeFile(input: Omit<NewUpload, "size"> & { size?: number }, body: ReadableStream<Uint8Array>): Promise<Asset> {
  const name = safeName(input.name);
  checkExtension(name);
  const platform: Platform = input.sourceUrl ? detectPlatform(input.sourceUrl) : "upload";
  const asset = repo.createAsset({ kind: input.kind, name: name.replace(/\.[^.]+$/, ""), status: "uploading", projectId: input.projectId ?? null, sourceUrl: input.sourceUrl ?? null, platform, description: input.description ?? "", tags: input.tags ?? [], rightsConfirmed: input.rightsConfirmed });
  const fileName = `${asset.id}${path.extname(name).toLowerCase()}`;
  const tmp = path.join(DIRS.uploads, fileName);
  let n = 0;
  const src = Readable.fromWeb(body as import("node:stream/web").ReadableStream);
  src.on("data", (c: Buffer) => {
    n += c.length;
    if (n > LIMITS.maxUploadBytes) src.destroy(new Error("File too large"));
  });
  try {
    await pipeline(src, fs.createWriteStream(tmp));
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    repo.updateAsset(asset.id, { status: "failed", error: (e as Error).message });
    throw e;
  }
  if (n === 0) {
    fs.rmSync(tmp, { force: true });
    repo.updateAsset(asset.id, { status: "failed", error: "Empty file" });
    throw new Error("Empty file");
  }
  fs.renameSync(tmp, path.join(DIRS.originals, fileName));
  const a = repo.updateAsset(asset.id, { originalFile: fileName, status: "processing" });
  enqueue("ingest", { title: `Process ${a.name}`, assetId: a.id, projectId: a.projectId });
  return a;
}

/** Save a link. Direct media links are downloaded; social links are saved and wait for a file. */
export function importLink(input: { url: string; kind: AssetKind; projectId?: string | null; description?: string; tags?: string[]; name?: string; rightsConfirmed: boolean }): Asset {
  let u: URL;
  try {
    u = new URL(input.url);
  } catch {
    throw new Error("That is not a valid link");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Only web links are supported");
  const platform = detectPlatform(input.url);
  // platforms that do not allow downloads: keep the link, ask for the file (no scraping)
  const waits = NO_DIRECT_IMPORT.includes(platform);
  const asset = repo.createAsset({ kind: input.kind, name: input.name?.trim() || `${platform === "direct" ? u.hostname : platform} ${u.pathname.split("/").filter(Boolean).pop() ?? ""}`.trim(), status: waits ? "awaiting_file" : "uploading", projectId: input.projectId ?? null, sourceUrl: input.url, platform, description: input.description ?? "", tags: input.tags ?? [], rightsConfirmed: input.rightsConfirmed });
  if (!waits) enqueue("import_url", { title: `Import link: ${input.url.slice(0, 80)}`, assetId: asset.id, projectId: asset.projectId });
  return asset;
}
