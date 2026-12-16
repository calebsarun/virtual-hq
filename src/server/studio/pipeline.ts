import "server-only";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline as streamPipeline } from "node:stream/promises";
import { autoAssemble } from "@/domain/studio/assemble";
import { buildRenderPlan, type RenderAsset } from "@/domain/studio/render-plan";
import type { Asset, ExportRecord, FootageClipReport, MediaMetrics, Platform } from "@/domain/studio/types";
import { aiConfigured, DIRS, fontsDir, LIMITS } from "./config";
import { id, logActivity, now } from "./db";
import { ffmpeg, ffmpegRaw } from "./ffmpeg";
import { enqueue, registerHandler, type JobContext } from "./jobs";
import { audioStats, chooseFrameTimes, contactSheet, detectScenes, extractFrame, frameHash, isImageFile, makeFilmstrip, makePeaks, makeProxy, makeThumb, probe, signalStats } from "./media";
import * as repo from "./repo";
import { assetFile, checkExtension, filmstripFile, framesDir, peaksFile, protectOriginal, proxyFile, safeName, thumbFile } from "./storage";

// ---------------------------------------------------------------- platforms

const PLATFORM_HOSTS: [RegExp, Platform][] = [
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)vimeo\.com$/, "vimeo"],
  [/(^|\.)(x\.com|twitter\.com)$/, "x"],
  [/(^|\.)(facebook\.com|fb\.watch)$/, "facebook"],
];

export function detectPlatform(url: string): Platform {
  try {
    const host = new URL(url).hostname.toLowerCase();
    for (const [re, p] of PLATFORM_HOSTS) if (re.test(host)) return p;
    return "direct";
  } catch {
    return "other";
  }
}

/**
 * Links are fetched by the server, so refuse anything that points inside the server's own network
 * (localhost, private ranges, cloud metadata addresses).
 */
export async function assertPublicUrl(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Only web links are supported");
  const { lookup } = await import("node:dns/promises");
  const addrs = await lookup(u.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error("That address could not be found");
  for (const { address } of addrs) if (isPrivateAddress(address)) throw new Error("That link points to a private network address");
}

export function isPrivateAddress(ip: string) {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
    const [a, b] = v4.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const x = ip.toLowerCase();
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80");
}

/** Platforms whose terms do not allow downloading posts through their website. */
export const NO_DIRECT_IMPORT: Platform[] = ["instagram", "tiktok", "youtube", "vimeo", "x", "facebook"];

// ---------------------------------------------------------------- ingest

async function ingest(ctx: JobContext) {
  const a = repo.getAsset(ctx.job.assetId!);
  if (!a) throw new Error("Asset is gone");
  const file = assetFile(a);
  if (!file || !fs.existsSync(file)) throw new Error("The uploaded file is missing");
  repo.updateAsset(a.id, { status: "processing", error: null });
  ctx.progress(0.02, "Reading file");
  let media;
  try {
    media = await probe(file);
  } catch (e) {
    repo.updateAsset(a.id, { status: "failed", error: (e as Error).message });
    throw e;
  }
  if (media.hasVideo && (media.width < 16 || media.height < 16)) throw new Error("Video is too small to use");
  protectOriginal(file);
  repo.updateAsset(a.id, { media });
  const image = isImageFile(file);
  if (!image) {
    ctx.progress(0.05, "Making editing proxy");
    await makeProxy(file, proxyFile(a.id), media, { signal: ctx.signal, onProgress: (p) => ctx.progress(0.05 + p * 0.7, `Making editing proxy ${Math.round(p * 100)}%`) });
  }
  ctx.progress(0.78, "Thumbnails and filmstrip");
  if (media.hasVideo) {
    await makeThumb(file, thumbFile(a.id), media);
    await makeFilmstrip(image ? file : proxyFile(a.id), filmstripFile(a.id), media);
  }
  if (media.hasAudio) {
    ctx.progress(0.9, "Waveform");
    fs.writeFileSync(peaksFile(a.id), JSON.stringify(await makePeaks(proxyFile(a.id), media)));
  }
  const ready = repo.updateAsset(a.id, { status: "ready" });
  if (media.hasVideo && !image && ["reference", "footage", "generated"].includes(ready.kind)) {
    repo.updateAsset(a.id, { analysisStatus: "queued" });
    enqueue("measure", { title: `Measure ${a.name}`, assetId: a.id, projectId: a.projectId });
  }
  return { summary: `${media.width}x${media.height} ${media.duration.toFixed(1)}s ready`, media };
}

// ---------------------------------------------------------------- measure (deterministic analysis)

export async function measureAsset(a: Asset, ctx?: Pick<JobContext, "progress" | "signal">): Promise<MediaMetrics> {
  const src = fs.existsSync(proxyFile(a.id)) ? proxyFile(a.id) : assetFile(a)!;
  const media = a.media!;
  const dur = media.duration;
  const p = ctx?.progress ?? (() => {});
  p(0.05, "Detecting scene changes");
  const scenes = await detectScenes(src, dur, ctx?.signal);
  p(0.3, "Measuring light, colour, motion and focus");
  const stats = await signalStats(src, dur, ctx?.signal);
  p(0.55, "Measuring audio");
  const audio = media.hasAudio ? await audioStats(src, ctx?.signal) : { integratedLufs: null, loudnessRange: null, truePeak: null, silences: [] };
  p(0.7, "Extracting analysis frames");
  const { times, segments } = chooseFrameTimes(dur, scenes);
  const dir = framesDir(a.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const frames: MediaMetrics["frames"] = [];
  const hashes: MediaMetrics["frameHashes"] = [];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    const file = `f_${String(i).padStart(3, "0")}.jpg`;
    await extractFrame(src, t, path.join(dir, file));
    frames.push({ t, file });
    hashes.push({ t, hash: await frameHash(src, t) });
    p(0.7 + (0.25 * (i + 1)) / times.length, `Frame ${i + 1} of ${times.length}`);
  }
  const sheet = await contactSheet(frames.map((f) => path.join(dir, f.file)), path.join(dir, "contact.jpg"));
  const avg = (k: "brightness" | "saturation" | "motion") => (stats.perSecond.length ? stats.perSecond.reduce((s, x) => s + x[k], 0) / stats.perSecond.length : 0);
  const sharp = stats.perSecond.map((x) => x.sharpness).filter((x): x is number => x != null);
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return {
    scenes,
    shotCount: scenes.length,
    averageShotLength: scenes.length ? r(dur / scenes.length) : r(dur),
    cutsPerMinute: dur > 0 ? r(((scenes.length - 1) / dur) * 60) : 0,
    perSecond: stats.perSecond,
    averages: { brightness: r(avg("brightness")), saturation: r(avg("saturation")), motion: r(avg("motion")), sharpness: sharp.length ? r(sharp.reduce((a, b) => a + b, 0) / sharp.length) : null, contrast: stats.contrast },
    audio: { present: media.hasAudio, ...audio },
    frames,
    contactSheet: sheet ? "contact.jpg" : null,
    frameHashes: hashes,
    segments,
    measuredAt: now(),
  };
}

async function measure(ctx: JobContext) {
  const a = repo.getAsset(ctx.job.assetId!);
  if (!a?.media) throw new Error("Asset is not ready");
  repo.updateAsset(a.id, { analysisStatus: "metrics" });
  const m = await measureAsset(a, ctx);
  repo.setMetrics(a.id, m);
  const nextType = a.kind === "reference" ? "analyze_reference" : a.kind === "footage" ? "analyze_footage" : null;
  if (nextType && aiConfigured()) {
    repo.updateAsset(a.id, { analysisStatus: "queued" });
    enqueue(nextType, { title: `${a.kind === "reference" ? "Analyse reference" : "Analyse footage"}: ${a.name}`, assetId: a.id, projectId: a.projectId });
  } else {
    repo.updateAsset(a.id, { analysisStatus: nextType ? "needs_ai_key" : "done" });
  }
  return { summary: `${m.shotCount} shots, ${m.frames.length} frames sampled${nextType && !aiConfigured() ? "; AI analysis needs an Anthropic API key" : ""}` };
}

// ---------------------------------------------------------------- URL import

async function importUrl(ctx: JobContext) {
  const a = repo.getAsset(ctx.job.assetId!);
  if (!a?.sourceUrl) throw new Error("No link to import");
  const platform = detectPlatform(a.sourceUrl);
  if (NO_DIRECT_IMPORT.includes(platform)) {
    repo.updateAsset(a.id, { status: "awaiting_file", platform });
    return { summary: `Saved the ${platform} link. ${platform} doesn't allow downloads through its site, so upload the video file (one you're allowed to use) to finish.` };
  }
  ctx.progress(0.05, "Downloading");
  await assertPublicUrl(a.sourceUrl);
  const res = await fetch(a.sourceUrl, { signal: ctx.signal, redirect: "manual" });
  if (res.status >= 300 && res.status < 400) throw new Error("The link redirects elsewhere. Paste the final video link, or upload the file.");
  if (!res.ok || !res.body) throw new Error(`The link returned HTTP ${res.status}`);
  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!/^(video|audio|image)\//.test(type) && !type.includes("octet-stream")) {
    repo.updateAsset(a.id, { status: "awaiting_file" });
    return { summary: "That link is a web page, not a video file. The link is saved; upload the file to finish." };
  }
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > LIMITS.maxUrlImportBytes) throw new Error("File is larger than the import limit");
  const urlName = safeName(decodeURIComponent(new URL(a.sourceUrl).pathname.split("/").pop() || "download"));
  const ext = path.extname(urlName) || (type.includes("quicktime") ? ".mov" : type.includes("webm") ? ".webm" : type.startsWith("audio") ? ".mp3" : ".mp4");
  checkExtension(`x${ext}`);
  const fileName = `${a.id}${ext.toLowerCase()}`;
  const dst = path.join(DIRS.originals, fileName);
  let received = 0;
  const body = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
  body.on("data", (c: Buffer) => {
    received += c.length;
    if (received > LIMITS.maxUrlImportBytes) body.destroy(new Error("File is larger than the import limit"));
    if (len) ctx.progress(0.05 + 0.9 * (received / len), `Downloading ${Math.round((received / len) * 100)}%`);
  });
  await streamPipeline(body, fs.createWriteStream(dst));
  repo.updateAsset(a.id, { originalFile: fileName, status: "processing", platform });
  enqueue("ingest", { title: `Process ${a.name}`, assetId: a.id, projectId: a.projectId });
  return { summary: `Downloaded ${(received / 1e6).toFixed(1)} MB` };
}

// ---------------------------------------------------------------- render + QC

function renderAssets(ids: string[]): Record<string, RenderAsset> {
  const out: Record<string, RenderAsset> = {};
  for (const aid of new Set(ids)) {
    const a = repo.getAsset(aid);
    const file = a ? assetFile(a) : null;
    if (a?.media && file && fs.existsSync(file)) out[aid] = { path: file, media: a.media, isImage: isImageFile(file) };
  }
  return out;
}

export async function qualityCheck(file: string, expectedDuration: number) {
  const media = await probe(file);
  const issues: string[] = [];
  if (!media.hasVideo) issues.push("No video stream in the output");
  if (Math.abs(media.duration - expectedDuration) > 0.6) issues.push(`Duration is ${media.duration.toFixed(2)}s, expected ${expectedDuration.toFixed(2)}s`);
  const r = await ffmpegRaw(["-hide_banner", "-nostdin", "-i", file, "-vf", "scale=320:-2,blackdetect=d=0.5:pix_th=0.08", "-af", "silencedetect=noise=-50dB:d=1.5", "-f", "null", "-"], { timeoutMs: 10 * 60_000 });
  const blacks = [...r.stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => ({ start: Number(m[1]), end: Number(m[2]) }));
  const silences = [...r.stderr.matchAll(/silence_start: ([\d.]+)/g)].length;
  if (blacks.length) issues.push(`${blacks.length} black section(s) of 0.5 s or more: ${blacks.map((b) => `${b.start.toFixed(1)}-${b.end.toFixed(1)}s`).join(", ")}`);
  if (media.hasAudio && silences) issues.push(`${silences} silent stretch(es) of 1.5 s or more`);
  return { media, issues, blacks };
}

async function render(ctx: JobContext) {
  const exp = repo.getExport(String(ctx.job.payload.exportId));
  if (!exp) throw new Error("Export record missing");
  const project = repo.getProject(exp.projectId);
  const tl = exp.versionId ? repo.getVersion(exp.versionId)?.timeline : repo.getTimeline(exp.projectId).timeline;
  if (!tl) throw new Error("Timeline not found");
  const mediaIds = tl.clips.filter((c) => c.type === "media").map((c) => (c as { assetId: string }).assetId);
  const assets = renderAssets(mediaIds);
  const file = `${exp.id}_${safeName(exp.filename).replace(/\.(mp4|mov)$/i, "")}.${exp.profile.codec === "prores" ? "mov" : "mp4"}`;
  const out = path.join(DIRS.exports, file);
  const tmpOut = path.join(DIRS.tmp, `${exp.id}.partial.${exp.profile.codec === "prores" ? "mov" : "mp4"}`);
  const assPath = path.join(DIRS.tmp, `${exp.id}.ass`);
  const plan = buildRenderPlan(tl, assets, exp.profile, { output: tmpOut, assPath, fontsDir: fontsDir(), burnCaptions: exp.profile.captions === "burn_in", threads: 2 });
  if (plan.ass) fs.writeFileSync(assPath, plan.ass);
  if (plan.duration < 0.2 || !tl.clips.length) throw new Error("The timeline is empty");
  repo.updateExport(exp.id, { status: "rendering", progress: 0 });
  ctx.progress(0.01, "Rendering", "rendering");
  try {
    await ffmpeg(plan.args, {
      signal: ctx.signal,
      onStdoutLine: (l) => {
        const m = /^out_time_us=(\d+)/.exec(l);
        if (m) {
          const p = Math.min(0.97, Number(m[1]) / 1e6 / plan.duration);
          ctx.progress(p * 0.92, `Rendering ${Math.round(p * 100)}%`);
          repo.updateExport(exp.id, { progress: p });
        }
      },
    });
  } catch (e) {
    fs.rmSync(tmpOut, { force: true });
    repo.updateExport(exp.id, { status: ctx.signal.aborted ? "cancelled" : "failed", error: (e as Error).message });
    throw e;
  }
  ctx.progress(0.94, "Quality control: checking the file");
  const qc = await qualityCheck(tmpOut, plan.duration);
  fs.renameSync(tmpOut, out);
  if (plan.srt && exp.profile.captions === "sidecar") fs.writeFileSync(out.replace(/\.(mp4|mov)$/, ".srt"), plan.srt);
  const size = fs.statSync(out).size;
  const asset = repo.createAsset({ kind: "export", name: exp.filename, status: "ready", projectId: exp.projectId, originalFile: file, media: qc.media, rightsConfirmed: true, description: `${exp.profile.name} export` });
  await makeThumb(out, thumbFile(asset.id), qc.media);
  repo.updateExport(exp.id, { status: "done", progress: 1, file, sizeBytes: size, duration: qc.media.duration, finishedAt: now(), error: null });
  logActivity("quality-control", `QC on "${exp.filename}": ${qc.issues.length ? qc.issues.join("; ") : "no problems found"}`, exp.projectId, ctx.job.id);
  return { summary: `Exported ${qc.media.width}x${qc.media.height}, ${qc.media.duration.toFixed(1)}s, ${(size / 1e6).toFixed(1)} MB`, exportId: exp.id, qcIssues: qc.issues, warnings: plan.warnings, project: project?.name };
}

export function queueExport(projectId: string, profile: ExportRecord["profile"], filename: string, versionId: string | null = null): ExportRecord {
  const eid = id("exp");
  const job = enqueue("render", { title: `Render "${filename}" (${profile.name})`, projectId, payload: { exportId: eid } });
  return repo.createExport({ id: eid, projectId, versionId, profile, filename, status: "queued", progress: 0, file: null, sizeBytes: null, duration: null, error: null, jobId: job.id, createdAt: now(), finishedAt: null });
}

// ---------------------------------------------------------------- auto assemble (rules)

async function assemble(ctx: JobContext) {
  const { projectId, targetDuration, styleId, aspect, assetIds, title } = ctx.job.payload as { projectId: string; targetDuration?: number; styleId?: string | null; aspect?: string; assetIds?: string[]; title?: string | null };
  const project = repo.getProject(projectId);
  if (!project) throw new Error("Project not found");
  const style = styleId ? repo.getStyle(styleId) : project.styleId ? repo.getStyle(project.styleId) : null;
  const footage = repo.listAssets({ projectId, kind: "footage" }).filter((a) => a.status === "ready" && (!assetIds?.length || assetIds.includes(a.id)));
  const sources = footage.map((a) => {
    const an = repo.latestAnalysis(a.id);
    return { asset: a, metrics: repo.getMetrics(a.id), report: an?.kind === "footage" ? (an.result as FootageClipReport) : null };
  });
  const music = repo.listAssets({ projectId, kind: "audio" }).find((a) => a.status === "ready" && a.rightsConfirmed) ?? null;
  const cur = repo.getTimeline(projectId).timeline;
  const { timeline, decisions } = autoAssemble(sources, { targetDuration: targetDuration ?? style?.body.recommendedDuration ?? 30, aspect: aspect ?? cur.aspectLabel, style: style?.body ?? null, music, title: title ?? null });
  const proposal = { ...timeline, styleId: style?.id ?? null };
  const v = repo.saveVersion(projectId, proposal, { label: `Rules first pass${style ? ` · ${style.body.name}` : ""}`, source: "rules", status: "proposed", explanation: decisions.join("\n") });
  repo.addMessage({ projectId, role: "system", text: `Rules-based first pass ready (no AI used): ${decisions.join(" ")}`, jobId: ctx.job.id, proposalVersionId: v.id, operations: decisions });
  return { summary: `First pass with ${proposal.clips.length} clips is ready for review`, versionId: v.id, awaitingReview: true };
}

let registered = false;
export function registerPipeline() {
  if (registered) return;
  registered = true;
  registerHandler("ingest", ingest);
  registerHandler("measure", measure);
  registerHandler("import_url", importUrl);
  registerHandler("render", render);
  registerHandler("auto_assemble", assemble);
}

