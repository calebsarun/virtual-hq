import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { MediaInfo, MediaMetrics } from "@/domain/studio/types";
import { LIMITS } from "./config";
import { ffmpeg, ffmpegRaw, ffprobe } from "./ffmpeg";

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
export const isImageFile = (file: string) => IMAGE_EXT.has(path.extname(file).toLowerCase());

export function aspectLabel(w: number, h: number): string {
  if (!w || !h) return "unknown";
  const a = w / h;
  const known: [string, number][] = [
    ["9:16", 9 / 16],
    ["16:9", 16 / 9],
    ["1:1", 1],
    ["4:5", 4 / 5],
    ["4:3", 4 / 3],
    ["3:4", 3 / 4],
    ["2.39:1", 2.39],
    ["1.85:1", 1.85],
    ["21:9", 21 / 9],
  ];
  for (const [label, v] of known) if (Math.abs(a - v) / v < 0.025) return label;
  return `${a.toFixed(2)}:1`;
}

function parseRate(r: string | undefined): number {
  if (!r) return 0;
  const [a, b] = r.split("/").map(Number);
  return b ? a / b : a || 0;
}

export async function probe(file: string): Promise<MediaInfo> {
  const json = JSON.parse(await ffprobe(["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file])) as {
    format?: { duration?: string; bit_rate?: string; format_name?: string; size?: string };
    streams?: { codec_type: string; codec_name: string; width?: number; height?: number; avg_frame_rate?: string; r_frame_rate?: string; duration?: string; tags?: { rotate?: string }; side_data_list?: { rotation?: number }[]; disposition?: { attached_pic?: number } }[];
  };
  const streams = json.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const a = streams.find((s) => s.codec_type === "audio");
  if (!v && !a) throw new Error("No video or audio stream found in this file");
  const image = isImageFile(file);
  let rotation = Number(v?.tags?.rotate ?? 0);
  const sd = v?.side_data_list?.find((x) => typeof x.rotation === "number");
  if (sd?.rotation) rotation = -Number(sd.rotation);
  rotation = ((rotation % 360) + 360) % 360;
  let w = v?.width ?? 0;
  let h = v?.height ?? 0;
  if (rotation === 90 || rotation === 270) [w, h] = [h, w];
  const duration = image ? 0 : Number(json.format?.duration ?? v?.duration ?? 0);
  const fps = parseRate(v?.avg_frame_rate) || parseRate(v?.r_frame_rate);
  return {
    duration: Math.round(duration * 1000) / 1000,
    width: w,
    height: h,
    aspect: h ? w / h : 0,
    aspectLabel: v ? aspectLabel(w, h) : "audio",
    fps: image ? 0 : Math.round(fps * 100) / 100,
    videoCodec: v?.codec_name ?? null,
    audioCodec: a?.codec_name ?? null,
    hasAudio: Boolean(a),
    hasVideo: Boolean(v),
    bitrate: json.format?.bit_rate ? Number(json.format.bit_rate) : null,
    sizeBytes: Number(json.format?.size ?? fs.statSync(file).size),
    rotation,
    container: json.format?.format_name ?? path.extname(file).slice(1),
  };
}

/**
 * Editing proxy: short side 540 px, H.264 with a keyframe every half second so scrubbing in the
 * browser is responsive. Audio-only sources get an AAC proxy.
 */
export async function makeProxy(src: string, dst: string, media: MediaInfo, opts: { signal?: AbortSignal; onProgress?: (p: number) => void } = {}) {
  const args = ["-y", "-hide_banner", "-nostdin", "-loglevel", "error", "-progress", "pipe:1", "-i", src];
  if (media.hasVideo) {
    const portrait = media.height > media.width;
    const scale = portrait ? "scale=540:-2" : "scale=-2:540";
    const gop = Math.max(6, Math.round((media.fps || 30) / 2));
    args.push("-map", "0:v:0", "-vf", `${scale},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-g", String(gop), "-keyint_min", String(gop), "-sc_threshold", "0");
  } else {
    args.push("-vn");
  }
  if (media.hasAudio) args.push("-map", "0:a:0?", "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-ar", "48000");
  else args.push("-an");
  args.push("-movflags", "+faststart", dst);
  const total = media.duration || 1;
  await ffmpeg(args, {
    signal: opts.signal,
    onStdoutLine: (l) => {
      const m = /^out_time_us=(\d+)/.exec(l);
      if (m && opts.onProgress) opts.onProgress(Math.min(1, Number(m[1]) / 1e6 / total));
    },
  });
}

export async function makeThumb(src: string, dst: string, media: MediaInfo) {
  const at = media.duration > 2 ? Math.min(media.duration * 0.25, 5) : 0;
  const args = ["-y", "-hide_banner", "-loglevel", "error"];
  if (at > 0) args.push("-ss", at.toFixed(2));
  args.push("-i", src, "-frames:v", "1", "-vf", "scale=480:480:force_original_aspect_ratio=decrease", "-q:v", "4", dst);
  await ffmpeg(args);
}

/** A strip of 20 frames (each 160x90, cropped to fill) used to draw clips on the timeline. */
export const FILMSTRIP_FRAMES = 20;
export async function makeFilmstrip(src: string, dst: string, media: MediaInfo) {
  if (!media.hasVideo) return;
  const n = FILMSTRIP_FRAMES;
  const rate = media.duration > 0 ? n / media.duration : 1;
  const vf = media.duration > 0 ? `fps=${rate.toFixed(5)},scale=160:90:force_original_aspect_ratio=increase,crop=160:90,tile=${n}x1` : `scale=160:90:force_original_aspect_ratio=increase,crop=160:90,loop=${n - 1}:1:0,tile=${n}x1`;
  await ffmpeg(["-y", "-hide_banner", "-loglevel", "error", "-i", src, "-frames:v", "1", "-vf", vf, "-q:v", "5", dst]);
}

/** Audio peaks: 50 values per second, 0..1. */
export async function makePeaks(src: string, media: MediaInfo): Promise<number[]> {
  if (!media.hasAudio) return [];
  const r = await ffmpegRaw(["-hide_banner", "-loglevel", "error", "-i", src, "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"], { binary: true, timeoutMs: 10 * 60_000 });
  const buf = r.bytes ?? Buffer.alloc(0);
  const samples = Math.floor(buf.length / 2);
  const win = 160; // 20 ms at 8 kHz
  const out: number[] = [];
  for (let i = 0; i < samples; i += win) {
    let max = 0;
    for (let j = i; j < Math.min(samples, i + win); j++) max = Math.max(max, Math.abs(buf.readInt16LE(j * 2)));
    out.push(Math.round((max / 32768) * 1000) / 1000);
  }
  return out;
}

const num = (s: string | undefined) => (s == null ? NaN : Number(s));

/** Scene changes from FFmpeg's scene score. */
export async function detectScenes(src: string, duration: number, signal?: AbortSignal) {
  const r = await ffmpegRaw(["-hide_banner", "-nostdin", "-i", src, "-an", "-vf", "scale=320:-2,select='gt(scene,0.28)',metadata=print:file=-", "-f", "null", "-"], { signal, timeoutMs: 30 * 60_000 });
  const cuts: { t: number; score: number }[] = [];
  let pending: number | null = null;
  for (const line of r.stdout.split("\n")) {
    const m = /pts_time:([\d.]+)/.exec(line);
    if (m) pending = Number(m[1]);
    const s = /lavfi\.scene_score=([\d.]+)/.exec(line);
    if (s && pending != null) {
      cuts.push({ t: pending, score: Number(s[1]) });
      pending = null;
    }
  }
  // merge cuts closer than 0.3 s (flashes)
  const merged = cuts.filter((c, i) => i === 0 || c.t - cuts[i - 1].t > 0.3);
  const bounds = [0, ...merged.map((c) => c.t), duration];
  const scenes: MediaMetrics["scenes"] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    if (bounds[i + 1] - bounds[i] < 0.05) continue;
    scenes.push({ start: round(bounds[i]), end: round(bounds[i + 1]), score: i === 0 ? 1 : round(merged[i - 1].score) });
  }
  return scenes;
}

/** Brightness, saturation, motion, contrast and blur sampled twice a second. */
export async function signalStats(src: string, duration: number, signal?: AbortSignal) {
  const r = await ffmpegRaw(
    ["-hide_banner", "-nostdin", "-i", src, "-an", "-vf", "fps=2,scale=320:-2,signalstats,blurdetect=block_width=32:block_height=32,metadata=print:file=-", "-f", "null", "-"],
    { signal, timeoutMs: 30 * 60_000 },
  );
  type S = { t: number; yavg: number; sat: number; ydif: number; ylow: number; yhigh: number; blur: number };
  const samples: S[] = [];
  let cur: Partial<S> | null = null;
  for (const line of r.stdout.split("\n")) {
    const m = /pts_time:([\d.]+)/.exec(line);
    if (m) {
      if (cur && cur.t != null) samples.push(cur as S);
      cur = { t: Number(m[1]) };
      continue;
    }
    if (!cur) continue;
    const kv = /lavfi\.(?:signalstats\.)?(\w+)=([-\d.]+)/.exec(line);
    if (!kv) continue;
    const [, k, v] = kv;
    if (k === "YAVG") cur.yavg = Number(v);
    else if (k === "SATAVG") cur.sat = Number(v);
    else if (k === "YDIF") cur.ydif = Number(v);
    else if (k === "YLOW") cur.ylow = Number(v);
    else if (k === "YHIGH") cur.yhigh = Number(v);
    else if (k === "blur") cur.blur = Number(v);
  }
  if (cur && cur.t != null) samples.push(cur as S);
  const perSecond: MediaMetrics["perSecond"] = [];
  const secs = Math.max(1, Math.ceil(duration));
  for (let s = 0; s < secs; s++) {
    const inSec = samples.filter((x) => x.t >= s && x.t < s + 1);
    if (!inSec.length) continue;
    const avg = (f: (x: S) => number) => inSec.reduce((a, x) => a + (Number.isFinite(f(x)) ? f(x) : 0), 0) / inSec.length;
    const blur = avg((x) => x.blur);
    perSecond.push({
      t: s,
      brightness: round(avg((x) => x.yavg) / 255),
      saturation: round(Math.min(1, avg((x) => x.sat) / 100)),
      motion: round(Math.min(1, avg((x) => x.ydif) / 30)),
      sharpness: Number.isFinite(blur) && blur > 0 ? round(clamp01(1 - (blur - 2) / 10)) : null,
    });
  }
  const contrast = samples.length ? samples.reduce((a, x) => a + ((x.yhigh ?? 0) - (x.ylow ?? 0)) / 255, 0) / samples.length : 0;
  return { perSecond, contrast: round(contrast) };
}

export async function audioStats(src: string, signal?: AbortSignal) {
  const r = await ffmpegRaw(["-hide_banner", "-nostdin", "-i", src, "-vn", "-af", "silencedetect=noise=-38dB:d=0.6,ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { signal, timeoutMs: 30 * 60_000 });
  const e = r.stderr;
  const silences: { start: number; end: number }[] = [];
  let start: number | null = null;
  for (const line of e.split("\n")) {
    const s = /silence_start: ([-\d.]+)/.exec(line);
    if (s) start = Math.max(0, Number(s[1]));
    const en = /silence_end: ([-\d.]+)/.exec(line);
    if (en && start != null) {
      silences.push({ start: round(start), end: round(Number(en[1])) });
      start = null;
    }
  }
  const summary = e.slice(e.lastIndexOf("Summary:"));
  const I = /I:\s+([-\d.]+) LUFS/.exec(summary);
  const LRA = /LRA:\s+([-\d.]+) LU/.exec(summary);
  const peak = /Peak:\s+([-\d.inf]+) dBFS/.exec(summary);
  return {
    integratedLufs: I ? num(I[1]) : null,
    loudnessRange: LRA ? num(LRA[1]) : null,
    truePeak: peak && Number.isFinite(num(peak[1])) ? num(peak[1]) : null,
    silences,
  };
}

/** Timestamps for analysis stills: one per scene (its middle) plus even coverage, per segment. */
export function chooseFrameTimes(duration: number, scenes: { start: number; end: number }[], perSegment = LIMITS.framesPerSegment, segmentSeconds = LIMITS.segmentSeconds) {
  if (duration <= 0) return { times: [0], segments: [{ start: 0, end: 0 }] };
  const segments: { start: number; end: number }[] = [];
  for (let s = 0; s < duration; s += segmentSeconds) segments.push({ start: s, end: Math.min(duration, s + segmentSeconds) });
  // fold a tiny tail segment into the previous one
  if (segments.length > 1 && segments[segments.length - 1].end - segments[segments.length - 1].start < 10) {
    const tail = segments.pop()!;
    segments[segments.length - 1].end = tail.end;
  }
  const times: number[] = [];
  for (const seg of segments) {
    const len = seg.end - seg.start;
    const picks = new Set<number>();
    const mids = scenes.filter((sc) => sc.start < seg.end && sc.end > seg.start).map((sc) => (Math.max(sc.start, seg.start) + Math.min(sc.end, seg.end)) / 2);
    // longest scenes first when there are more scenes than slots
    const ranked = mids.length > perSegment ? [...mids].sort((a, b) => a - b).filter((_, i, arr) => i % Math.ceil(arr.length / perSegment) === 0) : mids;
    for (const m of ranked) picks.add(round(m));
    const even = Math.max(0, perSegment - picks.size);
    for (let i = 0; i < even; i++) picks.add(round(seg.start + ((i + 0.5) / even) * len));
    const sorted = [...picks].sort((a, b) => a - b);
    // drop near-duplicates (< 0.4 s apart)
    const kept = sorted.filter((t, i) => i === 0 || t - sorted[i - 1] > 0.4).slice(0, perSegment);
    times.push(...kept.map((t) => Math.min(t, Math.max(0, duration - 0.05))));
  }
  return { times, segments };
}

export async function extractFrame(src: string, t: number, dst: string, width = 768) {
  await ffmpeg(["-y", "-hide_banner", "-loglevel", "error", "-ss", t.toFixed(3), "-i", src, "-frames:v", "1", "-vf", `scale=${width}:-2`, "-q:v", "3", dst]);
}

/** 64-bit average hash of a frame (8x8 grey). */
export async function frameHash(src: string, t: number): Promise<string> {
  const r = await ffmpegRaw(["-hide_banner", "-loglevel", "error", "-ss", t.toFixed(3), "-i", src, "-frames:v", "1", "-vf", "scale=8:8:flags=area,format=gray", "-f", "rawvideo", "pipe:1"], { binary: true });
  const px = [...(r.bytes ?? Buffer.alloc(0))].slice(0, 64);
  if (px.length < 64) return "";
  const mean = px.reduce((a, b) => a + b, 0) / 64;
  let bits = "";
  for (const p of px) bits += p >= mean ? "1" : "0";
  return BigInt("0b" + bits).toString(16).padStart(16, "0");
}

export function hamming(a: string, b: string) {
  if (!a || !b) return 64;
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let n = 0;
  while (x) {
    n += Number(x & BigInt(1));
    x >>= BigInt(1);
  }
  return n;
}

export async function contactSheet(frameFiles: string[], dst: string) {
  if (!frameFiles.length) return null;
  const dir = path.dirname(frameFiles[0]);
  const listDir = path.join(dir, "sheet_src");
  fs.rmSync(listDir, { recursive: true, force: true });
  fs.mkdirSync(listDir, { recursive: true });
  frameFiles.slice(0, 30).forEach((f, i) => fs.copyFileSync(f, path.join(listDir, `s_${String(i).padStart(3, "0")}.jpg`)));
  const count = Math.min(30, frameFiles.length);
  const cols = Math.min(6, count);
  const rows = Math.ceil(count / cols);
  await ffmpeg(["-y", "-hide_banner", "-loglevel", "error", "-framerate", "1", "-i", path.join(listDir, "s_%03d.jpg"), "-vf", `scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2,tile=${cols}x${rows}:padding=4:color=black`, "-frames:v", "1", "-q:v", "3", dst]);
  fs.rmSync(listDir, { recursive: true, force: true });
  return dst;
}

export function round(n: number) {
  return Math.round(n * 1000) / 1000;
}
function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}
