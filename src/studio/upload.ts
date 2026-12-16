"use client";

import type { AssetKind } from "@/domain/studio/types";
import { api, post, type AssetV } from "./api";

export interface UploadProgress {
  name: string;
  sent: number;
  size: number;
  state: "uploading" | "retrying" | "done" | "failed";
  error?: string;
  assetId?: string;
}

/**
 * Resumable chunked upload. On a network error it asks the server how much arrived and resumes
 * from there (up to 8 retries with backoff), so a dropped connection never restarts a big file.
 */
export async function uploadFile(file: File, opts: { kind: AssetKind; projectId?: string | null; sourceUrl?: string | null; description?: string; existingAssetId?: string | null; onProgress: (p: UploadProgress) => void }): Promise<AssetV> {
  const start = await post<{ uploadId: string; chunkSize: number; asset: AssetV }>("/api/studio/uploads", {
    name: file.name,
    size: file.size,
    kind: opts.kind,
    projectId: opts.projectId ?? null,
    rightsConfirmed: true,
    sourceUrl: opts.sourceUrl ?? null,
    description: opts.description ?? "",
    existingAssetId: opts.existingAssetId ?? null,
  });
  const { uploadId, chunkSize, asset } = start;
  let offset = 0;
  let failures = 0;
  while (offset < file.size) {
    const chunk = file.slice(offset, Math.min(file.size, offset + chunkSize));
    try {
      const r = await api<{ received: number; done: boolean }>(`/api/studio/uploads/${uploadId}?offset=${offset}`, { method: "PUT", body: chunk, headers: { "Content-Type": "application/octet-stream" } });
      offset = r.received;
      failures = 0;
      opts.onProgress({ name: file.name, sent: offset, size: file.size, state: r.done ? "done" : "uploading", assetId: asset.id });
    } catch (e) {
      failures++;
      if (failures > 8) {
        opts.onProgress({ name: file.name, sent: offset, size: file.size, state: "failed", error: (e as Error).message, assetId: asset.id });
        throw e;
      }
      opts.onProgress({ name: file.name, sent: offset, size: file.size, state: "retrying", error: (e as Error).message, assetId: asset.id });
      await new Promise((r) => setTimeout(r, Math.min(15000, 500 * 2 ** failures)));
      try {
        const s = await api<{ received: number }>(`/api/studio/uploads/${uploadId}`);
        offset = s.received;
      } catch {
        /* keep the offset we had */
      }
    }
  }
  return asset;
}
