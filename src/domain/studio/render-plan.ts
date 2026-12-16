/**
 * Turns a timeline into one FFmpeg command. Pure and deterministic, so it is unit tested; the
 * server runs the command and reports real progress.
 *
 * Composition model (mirrors the browser preview):
 * - A black canvas of the timeline's length is the bottom layer.
 * - Every visible video clip is decoded from its source range, retimed, scaled to fill the frame,
 *   graded, faded, shifted to its timeline position and overlaid. Later tracks sit on top.
 * - Crossfades extend the outgoing clip into the incoming one (using real source handles when the
 *   source has them, otherwise holding the last frame) and fade the incoming clip's alpha in.
 * - Adjustment clips (FX track) apply their grade to everything under them for their time range.
 * - Text clips are written to an ASS subtitle script and burned in with libass.
 * - Every audible clip is trimmed, retimed, faded, delayed to its position and mixed.
 */
import { clamp, clipDuration, clipEnd, timelineDuration } from "./timeline";
import type { ColorAdjust, EffectClip, ExportProfile, MediaClip, MediaInfo, TextClip, Timeline } from "./types";

export interface RenderAsset {
  path: string;
  media: MediaInfo;
  isImage?: boolean;
}

export interface RenderPlanOptions {
  output: string;
  assPath: string | null; // where the caller will write `ass` (null when there is no text)
  fontsDir: string;
  /** Render only a range (used for short previews of an edit). */
  range?: { start: number; end: number };
  burnCaptions?: boolean;
  threads?: number;
}

export interface RenderPlan {
  args: string[];
  duration: number;
  ass: string | null;
  srt: string | null;
  inputs: number;
  warnings: string[];
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

export function colorFilters(c: ColorAdjust | undefined, enable?: string): string[] {
  if (!c) return [];
  const out: string[] = [];
  const en = enable ? `:enable='${enable}'` : "";
  if (Math.abs(c.brightness) > 0.001 || Math.abs(c.contrast - 1) > 0.001 || Math.abs(c.saturation - 1) > 0.001) {
    out.push(`eq=brightness=${f(clamp(c.brightness, -1, 1))}:contrast=${f(clamp(c.contrast, 0.3, 3))}:saturation=${f(clamp(c.saturation, 0, 3))}${en}`);
  }
  if (Math.abs(c.temperature) > 1) {
    // colortemperature simulates the light's colour temperature: a lower value looks warmer.
    const k = clamp(6500 - c.temperature, 1000, 40000);
    out.push(`colortemperature=temperature=${Math.round(k)}:mix=0.6${en}`);
  }
  if (c.vignette > 0.01) out.push(`vignette=angle=${f((clamp(c.vignette, 0, 1) * Math.PI) / 3)}${en}`);
  return out;
}

export function atempoChain(speed: number): string[] {
  const out: string[] = [];
  let s = clamp(speed, 0.25, 4);
  while (s > 2.0001) {
    out.push("atempo=2");
    s /= 2;
  }
  while (s < 0.4999) {
    out.push("atempo=0.5");
    s /= 0.5;
  }
  if (Math.abs(s - 1) > 0.0001) out.push(`atempo=${f(s)}`);
  return out;
}

/** ASS colour override value (&HBBGGRR&) from #rrggbb. */
export function assColor(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex) ?? ["", "ffffff"];
  const rr = m[1].slice(0, 2);
  const gg = m[1].slice(2, 4);
  const bb = m[1].slice(4, 6);
  return `&H${bb}${gg}${rr}&`.toUpperCase();
}

function assTime(t: number) {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

function assEscape(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\r?\n/g, "\\N");
}

/** ASS script for every text clip on visible text tracks. */
export function buildAss(tl: Timeline, offset = 0, includeSubtitles = true): string | null {
  const visible = new Set(tl.tracks.filter((t) => t.kind === "text" && !t.hidden).map((t) => t.id));
  const texts = tl.clips.filter((c): c is TextClip => c.type === "text" && visible.has(c.trackId) && (includeSubtitles || c.role !== "subtitle"));
  if (!texts.length) return null;
  const W = tl.width;
  const H = tl.height;
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Inter,${Math.round(H * 0.05)},&H00FFFFFF,&H00FFFFFF,&H64000000,&H8C000000,0,0,0,0,100,100,0,0,1,2,0,5,${Math.round(W * 0.06)},${Math.round(W * 0.06)},${Math.round(H * 0.06)},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  for (const c of texts.sort((a, b) => a.start - b.start)) {
    const align = { top: 8, center: 5, bottom: 2, lower_third: 1 }[c.position];
    const marginV = c.position === "lower_third" ? Math.round(H * 0.18) : c.position === "bottom" ? Math.round(H * 0.1) : Math.round(H * 0.08);
    const size = Math.round((clamp(c.size, 1, 30) / 100) * H);
    const tags = [
      `\\an${align}`,
      `\\fs${size}`,
      `\\b${c.weight === "bold" ? 1 : 0}`,
      `\\1c${assColor(c.color)}`,
      c.background ? `\\bord${Math.round(size * 0.35)}\\3c&H000000&\\3a&H60&\\shad0` : `\\bord${Math.max(1, Math.round(size * 0.04))}\\3c&H000000&\\3a&H90&\\shad0`,
      `\\fad(${Math.round(c.fadeIn * 1000)},${Math.round(c.fadeOut * 1000)})`,
    ];
    // Boxed captions use a thick translucent outline (BorderStyle 3 is style-wide in ASS).
    lines.push(`Dialogue: 0,${assTime(c.start - offset)},${assTime(clipEnd(c) - offset)},Default,,0,0,${marginV},,{${tags.join("")}}${assEscape(c.text)}`);
  }
  return lines.join("\n") + "\n";
}

function srtTime(t: number) {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
}

export function buildSrt(tl: Timeline): string | null {
  const subs = tl.clips.filter((c): c is TextClip => c.type === "text" && c.role !== "title").sort((a, b) => a.start - b.start);
  if (!subs.length) return null;
  return subs.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(clipEnd(c))}\n${c.text}\n`).join("\n");
}

export function codecArgs(p: ExportProfile, threads?: number): string[] {
  const k = Math.round(p.videoBitrateK);
  const common = threads ? ["-threads", String(threads)] : [];
  if (p.codec === "prores") return [...common, "-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-c:a", "pcm_s16le", "-ar", String(p.audioSampleRate)];
  const audio = ["-c:a", "aac", "-b:a", `${p.audioBitrateK}k`, "-ar", String(p.audioSampleRate), "-ac", "2"];
  if (p.codec === "hevc")
    return [...common, "-c:v", "libx265", "-preset", "fast", "-tag:v", "hvc1", "-b:v", `${k}k`, "-maxrate", `${Math.round(k * 1.5)}k`, "-bufsize", `${k * 2}k`, "-pix_fmt", "yuv420p", ...audio, "-movflags", "+faststart"];
  return [...common, "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "high", "-b:v", `${k}k`, "-maxrate", `${Math.round(k * 1.5)}k`, "-bufsize", `${k * 2}k`, "-pix_fmt", "yuv420p", ...audio, "-movflags", "+faststart"];
}

interface Placed {
  clip: MediaClip;
  input: number;
  srcDur: number; // seconds of source read
  extend: number; // timeline seconds added at the end for an outgoing crossfade
  pad: number; // timeline seconds of held last frame (no source handle)
  dipOut: { d: number; color: string } | null;
  trackIndex: number;
}

export function buildRenderPlan(tl: Timeline, assets: Record<string, RenderAsset>, profile: ExportProfile, opts: RenderPlanOptions): RenderPlan {
  const warnings: string[] = [];
  const full = timelineDuration(tl);
  const rangeStart = opts.range ? clamp(opts.range.start, 0, full) : 0;
  const rangeEnd = opts.range ? clamp(opts.range.end, rangeStart, full) : full;
  const D = Math.max(0.1, rangeEnd - rangeStart);
  const W = profile.width;
  const H = profile.height;
  const fps = profile.fps;

  const args: string[] = ["-y", "-hide_banner", "-nostdin", "-loglevel", "error", "-progress", "pipe:1", "-stats_period", "0.5"];
  const filters: string[] = [];
  let inputCount = 0;

  const trackIndex = new Map(tl.tracks.map((t, i) => [t.id, i]));
  const videoTracks = tl.tracks.filter((t) => t.kind === "video" && !t.hidden);
  const audioTrackKinds = new Set(["video", "audio", "music", "voiceover"]);

  // Clips that intersect the range, on visible/audible tracks with a known asset
  const media = tl.clips
    .filter((c): c is MediaClip => c.type === "media")
    .filter((c) => {
      if (!assets[c.assetId]) {
        warnings.push(`Missing media for clip ${c.id}; it is left out of the render.`);
        return false;
      }
      return clipEnd(c) > rangeStart + 0.001 && c.start < rangeEnd - 0.001;
    });

  // ---- Plan transitions on each video track
  const placed: Placed[] = [];
  const byClip = new Map<string, Placed>();
  for (const c of media) {
    const a = assets[c.assetId];
    const p: Placed = { clip: c, input: -1, srcDur: c.out - c.in, extend: 0, pad: 0, dipOut: null, trackIndex: trackIndex.get(c.trackId) ?? 0 };
    placed.push(p);
    byClip.set(c.id, p);
    if (a.isImage) p.srcDur = clipDuration(c);
  }
  for (const t of videoTracks) {
    const onTrack = placed.filter((p) => p.clip.trackId === t.id).sort((a, b) => a.clip.start - b.clip.start);
    for (let i = 1; i < onTrack.length; i++) {
      const cur = onTrack[i].clip;
      const prev = onTrack[i - 1];
      const tr = cur.transitionIn;
      if (!tr || Math.abs(clipEnd(prev.clip) - cur.start) > 0.05) continue;
      const d = clamp(tr.duration, 0.1, Math.min(2, clipDuration(cur)));
      if (tr.type === "dip_black" || tr.type === "dip_white") {
        prev.dipOut = { d: d / 2, color: tr.type === "dip_black" ? "black" : "white" };
      } else {
        const a = assets[prev.clip.assetId];
        const needSrc = d * prev.clip.speed;
        const avail = a.isImage ? needSrc : Math.max(0, a.media.duration - prev.clip.out);
        const take = Math.min(needSrc, avail);
        prev.extend = d;
        prev.srcDur += a.isImage ? d : take;
        prev.pad = a.isImage ? 0 : (needSrc - take) / prev.clip.speed;
      }
    }
  }

  // ---- Inputs
  for (const p of placed) {
    const a = assets[p.clip.assetId];
    if (a.isImage) args.push("-loop", "1", "-framerate", String(fps), "-t", f(p.srcDur + 0.1), "-i", a.path);
    else args.push("-ss", f(p.clip.in), "-t", f(p.srcDur + 0.05), "-i", a.path);
    p.input = inputCount++;
  }

  // ---- Video
  filters.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${f(D)},format=yuv420p[base0]`);
  let base = "base0";
  let n = 0;
  const visibleVideo = new Set(videoTracks.map((t) => t.id));
  const videoClips = placed
    .filter((p) => visibleVideo.has(p.clip.trackId) && assets[p.clip.assetId].media.hasVideo)
    .sort((a, b) => a.trackIndex - b.trackIndex || a.clip.start - b.clip.start);
  for (const p of videoClips) {
    const c = p.clip;
    const dur = clipDuration(c);
    const localTotal = dur + p.extend;
    const shift = c.start - rangeStart;
    const chain: string[] = [];
    chain.push(`setpts=(PTS-STARTPTS)/${f(c.speed)}`, `fps=${fps}`);
    if (p.pad > 0.001) chain.push(`tpad=stop_mode=clone:stop_duration=${f(p.pad)}`);
    chain.push(`trim=duration=${f(localTotal)}`);
    chain.push(`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, "setsar=1");
    chain.push(...colorFilters(c.color));
    // dip-to-colour transitions are opaque fades
    const tr = c.transitionIn;
    const prevAdjacent = placed.some((q) => q.clip.trackId === c.trackId && q.clip.id !== c.id && Math.abs(clipEnd(q.clip) - c.start) <= 0.05);
    if (tr && (tr.type === "dip_black" || tr.type === "dip_white") && prevAdjacent) chain.push(`fade=t=in:st=0:d=${f(tr.duration / 2)}:color=${tr.type === "dip_black" ? "black" : "white"}`);
    if (p.dipOut) chain.push(`fade=t=out:st=${f(Math.max(0, dur - p.dipOut.d))}:d=${f(p.dipOut.d)}:color=${p.dipOut.color}`);
    chain.push("format=yuva420p");
    if (tr && tr.type === "crossfade") chain.push(`fade=t=in:st=0:d=${f(tr.duration)}:alpha=1`);
    if (c.fadeIn > 0.01) chain.push(`fade=t=in:st=0:d=${f(c.fadeIn)}:alpha=1`);
    if (c.fadeOut > 0.01) chain.push(`fade=t=out:st=${f(Math.max(0, dur - c.fadeOut))}:d=${f(c.fadeOut)}:alpha=1`);
    chain.push(`setpts=PTS+${f(shift)}/TB`);
    const label = `v${n}`;
    filters.push(`[${p.input}:v]${chain.join(",")}[${label}]`);
    let x = "0";
    let y = "0";
    if (tr && (tr.type === "wipe_left" || tr.type === "slide_up") && prevAdjacent) {
      const prog = `min(1,max(0,(t-${f(shift)})/${f(tr.duration)}))`;
      if (tr.type === "wipe_left") x = `'${W}*(1-${prog})'`;
      else y = `'${H}*(1-${prog})'`;
    }
    const from = Math.max(0, shift);
    const to = shift + localTotal;
    const out = `base${++n}`;
    filters.push(`[${base}][${label}]overlay=x=${x}:y=${y}:eof_action=pass:eval=frame:enable='between(t,${f(from)},${f(to)})'[${out}]`);
    base = out;
  }

  // ---- Adjustment layers
  const fxTracks = new Set(tl.tracks.filter((t) => t.kind === "effects" && !t.hidden).map((t) => t.id));
  const fx = tl.clips.filter((c): c is EffectClip => c.type === "effect" && fxTracks.has(c.trackId));
  const post: string[] = [];
  for (const e of fx) {
    const a = Math.max(0, e.start - rangeStart);
    const b = e.start + e.duration - rangeStart;
    if (b <= 0 || a >= D) continue;
    const en = `between(t,${f(a)},${f(b)})`;
    if (e.effect === "grade") post.push(...colorFilters(e.color, en));
    if (e.effect === "letterbox") {
      const ratio = clamp(e.amount, 1.5, 3);
      const visibleH = Math.min(H, Math.round(W / ratio));
      const bar = Math.max(0, Math.round((H - visibleH) / 2));
      if (bar > 0) post.push(`drawbox=x=0:y=0:w=iw:h=${bar}:color=black:t=fill:enable='${en}'`, `drawbox=x=0:y=ih-${bar}:w=iw:h=${bar}:color=black:t=fill:enable='${en}'`);
    }
    if (e.effect === "blur") post.push(`boxblur=${Math.max(1, Math.round(clamp(e.amount, 0, 1) * 20))}:enable='${en}'`);
  }

  // ---- Text
  const ass = buildAss({ ...tl, width: W, height: H, clips: tl.clips.map((c) => (c.type === "text" ? { ...c } : c)) }, rangeStart, opts.burnCaptions !== false);
  if (ass && opts.assPath) {
    post.push(`ass=filename='${escapeFilterPath(opts.assPath)}':fontsdir='${escapeFilterPath(opts.fontsDir)}'`);
  }
  post.push("format=yuv420p");
  filters.push(`[${base}]${post.join(",")}[vout]`);

  // ---- Audio
  const audible = new Set(tl.tracks.filter((t) => audioTrackKinds.has(t.kind) && !t.muted).map((t) => t.id));
  const trackVol = new Map(tl.tracks.map((t) => [t.id, t.volume]));
  const audioParts: string[] = [];
  let ai = 0;
  for (const p of placed) {
    const c = p.clip;
    const a = assets[c.assetId];
    const vol = c.volume * (trackVol.get(c.trackId) ?? 1);
    if (!audible.has(c.trackId) || !a.media.hasAudio || a.isImage || vol < 0.001) continue;
    const dur = clipDuration(c);
    const total = dur + p.extend;
    const shift = c.start - rangeStart;
    const chain = ["aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo", "asetpts=PTS-STARTPTS", ...atempoChain(c.speed)];
    if (p.pad > 0.001) chain.push(`apad=pad_dur=${f(p.pad)}`);
    chain.push(`atrim=duration=${f(total)}`, `volume=${f(vol)}`);
    const fin = Math.max(c.fadeIn, c.transitionIn?.type === "crossfade" ? c.transitionIn.duration : 0);
    const fout = Math.max(c.fadeOut, p.extend);
    if (fin > 0.01) chain.push(`afade=t=in:st=0:d=${f(fin)}`);
    if (fout > 0.01) chain.push(`afade=t=out:st=${f(Math.max(0, total - fout))}:d=${f(fout)}`);
    if (shift < 0) chain.push(`atrim=start=${f(-shift)}`, "asetpts=PTS-STARTPTS");
    else if (shift > 0.001) chain.push(`adelay=${Math.round(shift * 1000)}:all=1`);
    const label = `a${ai++}`;
    filters.push(`[${p.input}:a]${chain.join(",")}[${label}]`);
    audioParts.push(`[${label}]`);
  }
  if (audioParts.length) {
    filters.push(`${audioParts.join("")}amix=inputs=${audioParts.length}:normalize=0:dropout_transition=0,apad=whole_dur=${f(D)},atrim=duration=${f(D)},alimiter=limit=0.97[aout]`);
  } else {
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${f(D)}[aout]`);
  }

  args.push("-filter_complex", filters.join(";\n"), "-map", "[vout]", "-map", "[aout]", "-r", String(fps), "-t", f(D));
  args.push(...codecArgs(profile, opts.threads));
  args.push(opts.output);
  return { args, duration: D, ass, srt: buildSrt(tl), inputs: inputCount, warnings };
}

/** Escape a path for use inside a single-quoted filtergraph option. */
export function escapeFilterPath(p: string) {
  return p.replace(/\\/g, "/").replace(/'/g, "'\\''").replace(/:/g, "\\:");
}

export const EXPORT_PROFILES: ExportProfile[] = [
  { id: "reels", name: "Instagram Reels", width: 1080, height: 1920, fps: 30, videoBitrateK: 8000, codec: "h264", audioBitrateK: 192, audioSampleRate: 48000, captions: "burn_in" },
  { id: "tiktok", name: "TikTok", width: 1080, height: 1920, fps: 30, videoBitrateK: 8000, codec: "h264", audioBitrateK: 192, audioSampleRate: 48000, captions: "burn_in" },
  { id: "shorts", name: "YouTube Shorts", width: 1080, height: 1920, fps: 30, videoBitrateK: 10000, codec: "h264", audioBitrateK: 192, audioSampleRate: 48000, captions: "burn_in" },
  { id: "youtube", name: "YouTube 1080p", width: 1920, height: 1080, fps: 30, videoBitrateK: 12000, codec: "h264", audioBitrateK: 256, audioSampleRate: 48000, captions: "sidecar" },
  { id: "web", name: "Website embed 720p", width: 1280, height: 720, fps: 30, videoBitrateK: 4000, codec: "h264", audioBitrateK: 128, audioSampleRate: 48000, captions: "burn_in" },
  { id: "square", name: "Feed square", width: 1080, height: 1080, fps: 30, videoBitrateK: 8000, codec: "h264", audioBitrateK: 192, audioSampleRate: 48000, captions: "burn_in" },
  { id: "master", name: "ProRes 422 HQ master", width: 1920, height: 1080, fps: 30, videoBitrateK: 0, codec: "prores", audioBitrateK: 0, audioSampleRate: 48000, captions: "none" },
];
