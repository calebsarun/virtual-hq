import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Where the studio keeps its data. On Render this must be a persistent disk mount
 * (STUDIO_DATA_DIR=/var/data/studio); the default is a folder in the app directory, which is
 * fine for local use but is wiped on every deploy of an instance without a disk.
 */
export const DATA_DIR = path.resolve(process.env.STUDIO_DATA_DIR ?? path.join(process.cwd(), ".studio-data"));

export const DIRS = {
  originals: path.join(DATA_DIR, "originals"), // immutable source files, never modified or deleted by the system
  proxies: path.join(DATA_DIR, "proxies"), // small H.264 copies for smooth editing playback
  thumbs: path.join(DATA_DIR, "thumbs"), // poster frames and filmstrips
  frames: path.join(DATA_DIR, "frames"), // timestamped stills + contact sheets for analysis
  peaks: path.join(DATA_DIR, "peaks"), // audio waveforms
  exports: path.join(DATA_DIR, "exports"), // finished renders
  uploads: path.join(DATA_DIR, "uploads"), // partial (resumable) uploads
  tmp: path.join(DATA_DIR, "tmp"),
  backups: path.join(DATA_DIR, "backups"),
};

export function ensureDirs() {
  for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });
}

export const LIMITS = {
  maxUploadBytes: Number(process.env.STUDIO_MAX_UPLOAD_MB ?? 4096) * 1024 * 1024,
  maxUrlImportBytes: Number(process.env.STUDIO_MAX_URL_MB ?? 1024) * 1024 * 1024,
  chunkBytes: 8 * 1024 * 1024,
  /** Frames sent to the model per analysis segment, and segment length in seconds. */
  framesPerSegment: 16,
  segmentSeconds: 60,
};

export const ALLOWED_EXTENSIONS = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".mts", ".m2ts", ".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".png", ".jpg", ".jpeg", ".webp"]);

export function fontsDir() {
  return path.join(process.cwd(), "public", "fonts");
}

export function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const p = require("ffmpeg-static") as string | null;
  if (!p) throw new Error("FFmpeg is not available on this server");
  return p;
}

export function ffprobePath(): string {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require("ffprobe-static") as { path: string }).path;
}

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export const AI_MODEL = process.env.STUDIO_MODEL || "claude-opus-5-5";

/** Token for the "send to studio" inbox (iPhone share sheet, Shortcuts). Unset = inbox off. */
export function inboxToken() {
  return process.env.STUDIO_INBOX_TOKEN || "";
}

export function persistentStorage() {
  return Boolean(process.env.STUDIO_DATA_DIR);
}
