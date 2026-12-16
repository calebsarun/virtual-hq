#!/usr/bin/env node
/**
 * End-to-end test of the Cinematic Studio API with real video files.
 *
 *   STUDIO_DATA_DIR=/tmp/studio-test STUDIO_INBOX_TOKEN=testtoken123 npx next start -p 3100
 *   BASE=http://localhost:3100 MEDIA=/path/to/testmedia node tests/integration/studio-api.mjs
 *
 * MEDIA must hold big_buck_bunny.mp4, echo-hereweare.mp4 and gen/bunny-music.mp3 (see
 * scripts/fetch-test-media.sh). Every step checks real output: ffprobe on the rendered file,
 * byte ranges, OTIO JSON, etc. Exits non-zero on the first failure.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BASE = process.env.BASE ?? "http://localhost:3100";
const MEDIA = process.env.MEDIA ?? "/home/claude/testmedia";
const INBOX = process.env.STUDIO_INBOX_TOKEN ?? "testtoken123";
const ffprobe = process.env.FFPROBE_PATH ?? require("ffprobe-static").path;

let step = 0;
const log = (...a) => console.log(`[${String(++step).padStart(2, "0")}]`, ...a);
function assert(c, msg) {
  if (!c) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}
async function api(method, url, body, headers = {}) {
  const res = await fetch(BASE + url, { method, headers: { ...(body && !(body instanceof Uint8Array) ? { "Content-Type": "application/json" } : {}), ...headers }, body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}
const ok = async (method, url, body) => {
  const r = await api(method, url, body);
  assert(r.status < 300, `${method} ${url} -> ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
  return r.data;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function upload(file, kind, projectId, { interrupt = false, existingAssetId = null } = {}) {
  const buf = fs.readFileSync(file);
  const start = await ok("POST", "/api/studio/uploads", { name: path.basename(file), size: buf.length, kind, projectId, rightsConfirmed: true, existingAssetId });
  const { uploadId, chunkSize } = start;
  let offset = 0;
  let interrupted = false;
  while (offset < buf.length) {
    if (interrupt && !interrupted && offset > 0) {
      // send a chunk at the wrong offset (as if a previous request was lost) and resume from the server's count
      const bad = await api("PUT", `/api/studio/uploads/${uploadId}?offset=${offset + 5}`, new Uint8Array(buf.subarray(offset, offset + 10)), { "Content-Type": "application/octet-stream" });
      assert(bad.status < 300 && bad.data.received === offset, "a chunk at the wrong offset is ignored and the server says where to resume");
      const st = await ok("GET", `/api/studio/uploads/${uploadId}`);
      assert(st.received === offset, `resume point should be ${offset}, got ${st.received}`);
      interrupted = true;
    }
    const chunk = buf.subarray(offset, Math.min(buf.length, offset + Math.min(chunkSize, 400_000)));
    const r = await api("PUT", `/api/studio/uploads/${uploadId}?offset=${offset}`, new Uint8Array(chunk), { "Content-Type": "application/octet-stream" });
    assert(r.status < 300, `chunk upload failed ${r.status} ${JSON.stringify(r.data)}`);
    offset = r.data.received;
  }
  return start.asset;
}

async function waitAsset(id, pred, label, ms = 240_000) {
  const t0 = Date.now();
  for (;;) {
    const d = await ok("GET", `/api/studio/assets/${id}`);
    if (pred(d)) return d;
    if (d.asset.status === "failed") assert(false, `${label} failed: ${d.asset.error}`);
    assert(Date.now() - t0 < ms, `timeout waiting for ${label} (status ${d.asset.status})`);
    await sleep(1000);
  }
}
async function waitJob(id, statuses, label, ms = 300_000) {
  const t0 = Date.now();
  for (;;) {
    const { job } = await ok("GET", `/api/studio/jobs/${id}`);
    if (statuses.includes(job.status)) return job;
    if (job.status === "failed") assert(false, `${label} failed: ${job.error}`);
    assert(Date.now() - t0 < ms, `timeout waiting for ${label} (${job.status} ${job.stage} ${job.detail})`);
    await sleep(1000);
  }
}
function probe(file) {
  return JSON.parse(execFileSync(ffprobe, ["-v", "error", "-show_format", "-show_streams", "-of", "json", file]).toString());
}

// ------------------------------------------------------------------------------------------
const t0 = Date.now();
const state = await ok("GET", "/api/studio/state");
const pkg = state.styles.find((s) => s.body.pkg?.slug === "red-type-desk-edit");
assert(pkg, "style package #1 must be seeded");
assert(pkg.body.pkg.plates.length >= 10 && pkg.body.pkg.shots.length >= 30, "package must carry its plates and shot list");
log("State loaded; package #1 present with", pkg.body.pkg.shots.length, "shots and", pkg.body.pkg.plates.length, "plates");

const { project } = await ok("POST", "/api/studio/projects", { name: "E2E real footage", aspect: "9:16" });
log("Project", project.id);

const bunny = await upload(path.join(MEDIA, "big_buck_bunny.mp4"), "footage", project.id, { interrupt: true });
const echo = await upload(path.join(MEDIA, "echo-hereweare.mp4"), "footage", project.id);
const music = await upload(path.join(MEDIA, "gen/bunny-music.mp3"), "audio", project.id);
const ref = await upload(path.join(MEDIA, "gen/bunny-portrait.mp4"), "reference", project.id);
log("Uploaded 4 files (one with a dropped chunk that resumed)");

const refusedRights = await api("POST", "/api/studio/uploads", { name: "x.mp4", size: 10, kind: "footage", rightsConfirmed: false });
assert(refusedRights.status === 400, "upload without rights confirmation must be refused");
const badExt = await api("POST", "/api/studio/uploads", { name: "evil.exe", size: 10, kind: "footage", rightsConfirmed: true });
assert(badExt.status === 400, "an .exe must be refused");
log("Upload validation refuses missing rights and bad file types");

for (const [a, label] of [
  [bunny, "bunny"],
  [echo, "echo"],
  [music, "music"],
  [ref, "reference"],
]) {
  const d = await waitAsset(a.id, (x) => x.asset.status === "ready" && (label === "music" || (x.metrics && x.asset.analysisStatus !== "queued")), label);
  if (label !== "music") {
    assert(d.metrics.frames.length > 0 && d.metrics.perSecond.length > 0, `${label}: frames and per-second metrics`);
    assert(d.asset.urls.thumb && d.asset.urls.strip && d.asset.urls.play.endsWith("/proxy"), `${label}: proxy, thumb, filmstrip`);
  }
  if (label === "music") {
    assert(d.asset.urls.peaks && d.asset.urls.play, "music: playable with a waveform");
    log(`music: ready, ${d.asset.media.duration.toFixed(1)}s audio with waveform`);
    continue;
  }
  log(`${label}: ready, ${d.asset.media.duration.toFixed(1)}s ${d.asset.media.width}x${d.asset.media.height}, ${d.metrics.shotCount} shots, ASL ${d.metrics.averageShotLength.toFixed(2)}s, LUFS ${d.metrics.audio.integratedLufs}, AI: ${d.asset.analysisStatus}`);
}

// originals are immutable on disk
const dataDir = process.env.STUDIO_DATA_DIR ?? "/tmp/studio-test";
const origDir = path.join(dataDir, "originals");
const origFiles = fs.readdirSync(origDir);
assert(origFiles.length >= 4, "originals stored");
for (const f of origFiles) assert((fs.statSync(path.join(origDir, f)).mode & 0o222) === 0, `original ${f} must be read-only`);
const srcSize = fs.statSync(path.join(MEDIA, "big_buck_bunny.mp4")).size;
assert(origFiles.some((f) => fs.statSync(path.join(origDir, f)).size === srcSize), "original byte-identical size");
log("Originals stored read-only and complete");

// range requests on proxy (needed for scrubbing)
const range = await fetch(`${BASE}/api/studio/media/${bunny.id}/proxy`, { headers: { Range: "bytes=1000-1999" } });
assert(range.status === 206 && (await range.arrayBuffer()).byteLength === 1000, "proxy range request");
log("Proxy serves byte ranges (206)");

// social link: saved, waits for the file, then the file attaches
const ig = await ok("POST", "/api/studio/assets", { url: "https://www.instagram.com/reel/DbuFz6KPmM5/", kind: "reference", projectId: project.id, rightsConfirmed: true });
assert(ig.asset.status === "awaiting_file" && ig.asset.platform === "instagram", "Instagram link must wait for the file (no scraping)");
await upload(path.join(MEDIA, "gen/bunny-portrait.mp4"), "reference", project.id, { existingAssetId: ig.asset.id });
const igReady = await waitAsset(ig.asset.id, (x) => x.asset.status === "ready", "instagram attach");
assert(igReady.asset.sourceUrl.includes("instagram.com"), "keeps the source link");
log("Instagram link saved as awaiting_file, then the uploaded file attached to it");

// auto-assemble (rules) -> proposal -> approve
const asm = await ok("POST", `/api/studio/projects/${project.id}/assemble`, { targetDuration: 20, styleId: null, aspect: "9:16", title: "E2E TEST" });
const asmJob = await waitJob(asm.job.id, ["waiting", "done"], "auto-assemble");
let bundle = await ok("GET", `/api/studio/projects/${project.id}`);
const proposal = bundle.versions.find((v) => v.status === "proposed");
assert(proposal, "auto-assemble must leave a proposal, not change the timeline");
assert(bundle.timeline.clips.length === 0, "the timeline stays untouched until approval");
const pv = await ok("GET", `/api/studio/versions/${proposal.id}`);
const vclips = pv.timeline.clips.filter((c) => c.type === "media" && c.trackId === "V1");
assert(vclips.length >= 3, "proposal has several video clips");
assert(pv.timeline.clips.some((c) => c.type === "media" && c.trackId === "M1"), "proposal has music");
log(`Auto-assemble proposal: ${vclips.length} video clips, job status ${asmJob.status}`);
const approved = await ok("POST", `/api/studio/versions/${proposal.id}`, { action: "approve" });
bundle = await ok("GET", `/api/studio/projects/${project.id}`);
assert(bundle.timeline.clips.length === pv.timeline.clips.length, "approved timeline in place");
assert(bundle.versions.some((v) => v.label.startsWith("Before:")), "previous timeline kept as a version");
log("Approved; previous timeline kept as a version");

// edit: add a crossfade, a title and a grade layer; save with the right revision
const tl = bundle.timeline;
const second = tl.clips.filter((c) => c.type === "media" && c.trackId === "V1").sort((a, b) => a.start - b.start)[1];
second.transitionIn = { type: "crossfade", duration: 0.5 };
tl.clips.push({ id: "t_e2e", type: "text", trackId: "S1", start: 1, duration: 2.5, text: "Subtitle from the E2E test", role: "subtitle", position: "bottom", size: 4.2, color: "#ffffff", weight: "bold", background: true, fadeIn: 0.2, fadeOut: 0.2 });
tl.clips.push({ id: "fx_e2e", type: "effect", trackId: "FX", start: 0, duration: 4, effect: "grade", color: { brightness: 0.02, contrast: 1.15, saturation: 0.8, temperature: 600, vignette: 0.3 }, amount: 0.5 });
const saved = await ok("PUT", `/api/studio/projects/${project.id}/timeline`, { timeline: tl, revision: approved.revision });
const stale = await api("PUT", `/api/studio/projects/${project.id}/timeline`, { timeline: tl, revision: approved.revision });
assert(stale.status === 409, "a stale revision must be refused (no silent overwrite)");
log(`Timeline edited and autosaved (revision ${saved.revision}); stale save refused with 409`);

// style: apply package, edit -> v2, restore v1
await ok("POST", `/api/studio/styles/${pkg.id}`, { action: "apply", projectId: project.id });
const edited = await ok("PUT", `/api/studio/styles/${pkg.id}`, { body: { ...pkg.body, description: pkg.body.description + " (edited in test)" }, note: "E2E edit" });
assert(edited.style.currentVersion === 2, "edit creates version 2");
const restored = await ok("POST", `/api/studio/styles/${pkg.id}`, { action: "restore", version: 1 });
assert(restored.style.currentVersion === 3 && restored.style.body.description === pkg.body.description, "restore makes v1 current as v3");
const versions = await ok("GET", `/api/studio/styles/${pkg.id}`);
assert(versions.versions.length === 3 && versions.versions.find((v) => v.version === 1).body.description === pkg.body.description, "original version intact");
log("Package applied to project; edited (v2) and restored (v3) with v1 intact");

// director without an API key must say so and change nothing
const before = (await ok("GET", `/api/studio/projects/${project.id}`)).revision;
const dir = await ok("POST", `/api/studio/projects/${project.id}/director`, { message: "Make it punchier" });
if (!dir.job) {
  const after = await ok("GET", `/api/studio/projects/${project.id}`);
  assert(after.revision === before, "director without AI must not touch the timeline");
  assert(after.messages.some((m) => m.role === "system" && m.text.includes("ANTHROPIC_API_KEY")), "explains that AI is not connected");
  log("Director without AI key: honest message, no change");
} else {
  const j = await waitJob(dir.job.id, ["waiting", "done"], "director", 600_000);
  log("Director job finished:", j.status, j.detail);
}

// export: real render, then QC with ffprobe
const exp = await ok("POST", `/api/studio/projects/${project.id}/export`, { profile: { id: "reels", width: 540, height: 960, videoBitrateK: 3000 }, filename: "E2E reel" });
const notYet = await api("GET", `/api/studio/exports/${exp.export.id}/file`);
assert(notYet.status === 404, "file must not be served before the render finishes");
const rj = await waitJob(exp.export.jobId, ["done"], "render", 600_000);
const exports = await ok("GET", `/api/studio/projects/${project.id}/export`);
const done = exports.exports.find((e) => e.id === exp.export.id);
assert(done.status === "done" && done.file, "export marked done only with a file");
const outFile = path.join(dataDir, "exports", done.file);
const info = probe(outFile);
const v = info.streams.find((s) => s.codec_type === "video");
const a = info.streams.find((s) => s.codec_type === "audio");
assert(v.width === 540 && v.height === 960, `rendered size ${v.width}x${v.height}`);
assert(a && a.codec_name === "aac", "rendered audio");
const timelineDur = Math.max(...tl.clips.map((c) => c.start + (c.type === "media" ? (c.out - c.in) / c.speed : c.duration)));
assert(Math.abs(Number(info.format.duration) - timelineDur) < 0.6, `duration ${info.format.duration} vs timeline ${timelineDur}`);
const dl = await fetch(`${BASE}/api/studio/exports/${exp.export.id}/file?download=1`);
assert(dl.ok && (dl.headers.get("content-disposition") ?? "").includes("attachment"), "download works");
log(`Rendered ${v.width}x${v.height} ${v.codec_name}/${a.codec_name} ${Number(info.format.duration).toFixed(2)}s in ${((new Date(rj.finishedAt) - new Date(rj.startedAt)) / 1000).toFixed(1)}s; QC: ${JSON.stringify(rj.result.qcIssues)}`);
execFileSync(require("ffmpeg-static"), ["-y", "-loglevel", "error", "-ss", "1.5", "-i", outFile, "-frames:v", "1", "/tmp/e2e-frame.jpg"]);
log("Saved a frame of the render to /tmp/e2e-frame.jpg");

// cancel + retry on a render
const exp2 = await ok("POST", `/api/studio/projects/${project.id}/export`, { profile: { id: "youtube" }, filename: "E2E cancel" });
await sleep(300);
await ok("POST", `/api/studio/jobs/${exp2.export.jobId}`, { action: "cancel" });
const cj = await waitJob(exp2.export.jobId, ["cancelled"], "cancel");
assert(cj.status === "cancelled", "render can be cancelled");
const retried = await ok("POST", `/api/studio/jobs/${exp2.export.jobId}`, { action: "retry" });
assert(retried.job.status === "queued", "retry re-queues");
await ok("POST", `/api/studio/jobs/${exp2.export.jobId}`, { action: "cancel" });
log("Render cancelled, retried, cancelled again");

// Resolve handoff
const otio = await ok("GET", `/api/studio/projects/${project.id}/interchange?format=otio`);
assert(otio.OTIO_SCHEMA === "Timeline.1" && otio.tracks.children.length >= 2, "OTIO timeline");
const edl = await api("GET", `/api/studio/projects/${project.id}/interchange?format=edl`);
assert(typeof edl.data === "string" && edl.data.startsWith("TITLE:") && edl.data.includes("001  "), "EDL events");
const script = await api("GET", `/api/studio/projects/${project.id}/interchange?format=resolve`);
assert(String(script.data).includes("ImportTimelineFromFile"), "Resolve import script");
fs.writeFileSync("/tmp/e2e.otio", JSON.stringify(otio));
log("OTIO, EDL and Resolve import script generated");

// duplicate project keeps media linked
const dup = await ok("POST", `/api/studio/projects/${project.id}`, { action: "duplicate" });
const dupB = await ok("GET", `/api/studio/projects/${dup.project.id}`);
assert(dupB.timeline.clips.length === tl.clips.length && dupB.assets.length >= 4, "duplicate keeps timeline and linked media");
log("Project duplicated with its timeline and media");

// inbox (iPhone share sheet)
const noAuth = await api("POST", "/api/studio/inbox", { url: "https://example.com/v.mp4" });
assert(noAuth.status === 401 || noAuth.status === 403, "inbox requires the token");
const inbox = await fetch(`${BASE}/api/studio/inbox?name=phone-clip.mp4&kind=footage`, { method: "POST", headers: { Authorization: `Bearer ${INBOX}`, "Content-Type": "video/mp4" }, body: fs.readFileSync(path.join(MEDIA, "echo-hereweare.mp4")) });
assert(inbox.status === 201, `inbox upload ${inbox.status}`);
const inboxAsset = (await inbox.json()).asset;
await waitAsset(inboxAsset.id, (x) => x.asset.status === "ready", "inbox clip");
log("Inbox accepted a file with the token and refused without it");

// backup
const backup = await ok("GET", "/api/studio/backup");
assert(backup.format === "cinematic-studio-backup-v1" && backup.projects.length >= 2 && backup.styles.length >= 11, "backup contents");
log("Backup JSON has", backup.projects.length, "projects,", backup.assets.length, "assets,", backup.styles.length, "styles");

const agents = await ok("GET", "/api/studio/agents");
assert(agents.agents.length === 8, "8 agents");
assert(agents.activity.some((x) => x.agent === "quality-control"), "QC logged its check");
log("Team:", agents.agents.map((x) => `${x.name}=${x.completed}`).join(", "));

console.log(`\nALL STUDIO API CHECKS PASSED in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
