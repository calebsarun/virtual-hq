/**
 * Timeline editing operations. Pure functions: every operation takes a timeline and returns a
 * new one, so undo/redo is a stack of snapshots and the AI director can work on a copy that the
 * user approves or rejects. No operation ever touches source media.
 */
import {
  NEUTRAL_COLOR,
  type Clip,
  type ColorAdjust,
  type EffectClip,
  type MediaClip,
  type Marker,
  type TextClip,
  type Timeline,
  type Track,
  type TrackKind,
  type TransitionType,
} from "./types";

export const EPS = 1e-4;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function uid(prefix = "c") {
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rnd}`;
}

export const ASPECTS: Record<string, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "2.39:1": { width: 1920, height: 804 },
};

export function aspectSize(label: string): { width: number; height: number } {
  if (ASPECTS[label]) return ASPECTS[label];
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(label);
  if (m) {
    const a = Number(m[1]) / Number(m[2]);
    if (a >= 1) return { width: 1920, height: even(1920 / a) };
    return { width: even(1920 * a), height: 1920 };
  }
  return ASPECTS["9:16"];
}

export function even(n: number) {
  return Math.max(2, Math.round(n / 2) * 2);
}

export function defaultTracks(): Track[] {
  const t = (id: string, kind: TrackKind, name: string): Track => ({ id, kind, name, muted: false, locked: false, hidden: false, volume: 1 });
  return [
    t("V1", "video", "V1 · Video"),
    t("V2", "video", "V2 · Overlay"),
    t("FX", "effects", "FX · Adjustment"),
    t("TR", "transitions", "Transitions"),
    t("T1", "text", "T1 · Titles"),
    t("S1", "text", "S1 · Subtitles"),
    t("A1", "audio", "A1 · Dialogue"),
    t("VO", "voiceover", "VO · Voiceover"),
    t("M1", "music", "M1 · Music"),
  ];
}

export function emptyTimeline(aspectLabel = "9:16", fps = 30): Timeline {
  const { width, height } = aspectSize(aspectLabel);
  return { fps, width, height, aspectLabel, tracks: defaultTracks(), clips: [], markers: [], styleId: null };
}

export function clipDuration(c: Clip): number {
  if (c.type === "media") return (c.out - c.in) / c.speed;
  return c.duration;
}

export function clipEnd(c: Clip): number {
  return c.start + clipDuration(c);
}

export function timelineDuration(tl: Timeline): number {
  let d = 0;
  for (const c of tl.clips) d = Math.max(d, clipEnd(c));
  return r3(d);
}

export function trackOf(tl: Timeline, id: string) {
  return tl.tracks.find((t) => t.id === id);
}

export function clipsOnTrack(tl: Timeline, trackId: string): Clip[] {
  return tl.clips.filter((c) => c.trackId === trackId).sort((a, b) => a.start - b.start);
}

export function findClip(tl: Timeline, id: string): Clip | undefined {
  return tl.clips.find((c) => c.id === id);
}

/** Which clip types a track accepts. */
export function trackAccepts(kind: TrackKind, clip: Clip): boolean {
  if (clip.type === "media") return kind === "video" || kind === "audio" || kind === "music" || kind === "voiceover";
  if (clip.type === "text") return kind === "text";
  if (clip.type === "effect") return kind === "effects";
  return false;
}

function assertEditable(tl: Timeline, trackId: string) {
  const t = trackOf(tl, trackId);
  if (!t) throw new Error(`Track ${trackId} does not exist`);
  if (t.locked) throw new Error(`Track ${t.name} is locked`);
  return t;
}

function replaceClip(tl: Timeline, clip: Clip): Timeline {
  return { ...tl, clips: tl.clips.map((c) => (c.id === clip.id ? clip : c)) };
}

/** Trim a clip so it covers only [from, to) on the timeline (used by overwrite). */
function cropTo(c: Clip, from: number, to: number): Clip | null {
  const s = Math.max(c.start, from);
  const e = Math.min(clipEnd(c), to);
  if (e - s < EPS * 10) return null;
  if (c.type === "media") {
    const inPoint = c.in + (s - c.start) * c.speed;
    const outPoint = c.in + (e - c.start) * c.speed;
    return { ...c, start: r3(s), in: r3(inPoint), out: r3(outPoint), transitionIn: s > c.start + EPS ? null : c.transitionIn };
  }
  return { ...c, start: r3(s), duration: r3(e - s) };
}

/**
 * Overwrite: clear [from, to) on a track by trimming, splitting or removing clips there.
 * `except` is the clip being placed.
 */
export function clearRange(tl: Timeline, trackId: string, from: number, to: number, except?: string): Timeline {
  const out: Clip[] = [];
  for (const c of tl.clips) {
    if (c.trackId !== trackId || c.id === except || clipEnd(c) <= from + EPS || c.start >= to - EPS) {
      out.push(c);
      continue;
    }
    const left = cropTo(c, c.start, from);
    const right = cropTo(c, to, clipEnd(c));
    if (left) out.push(left);
    if (right) out.push({ ...right, id: left ? uid("c") : c.id });
  }
  return { ...tl, clips: out };
}

/** Ripple: shift every clip on the track that starts at or after `at` by `delta` seconds. */
export function rippleShift(tl: Timeline, trackId: string, at: number, delta: number, except?: string): Timeline {
  return {
    ...tl,
    clips: tl.clips.map((c) => (c.trackId === trackId && c.id !== except && c.start >= at - EPS ? { ...c, start: r3(Math.max(0, c.start + delta)) } : c)),
  };
}

export interface MediaClipInput {
  assetId: string;
  trackId: string;
  start?: number; // default: end of track
  in: number;
  out: number;
  speed?: number;
  volume?: number;
  color?: Partial<ColorAdjust>;
  transitionIn?: { type: TransitionType; duration: number } | null;
  label?: string;
  note?: string;
  mode?: "overwrite" | "insert";
}

export function trackEnd(tl: Timeline, trackId: string) {
  return clipsOnTrack(tl, trackId).reduce((m, c) => Math.max(m, clipEnd(c)), 0);
}

export function addMediaClip(tl: Timeline, input: MediaClipInput, sourceDuration?: number): { timeline: Timeline; clip: MediaClip } {
  const track = assertEditable(tl, input.trackId);
  if (!["video", "audio", "music", "voiceover"].includes(track.kind)) throw new Error(`${track.name} does not take video or audio clips`);
  let inP = Math.max(0, input.in);
  let outP = input.out;
  if (sourceDuration != null) outP = Math.min(outP, sourceDuration);
  if (outP - inP < 0.04) throw new Error("Clip is shorter than one frame");
  const clip: MediaClip = {
    id: uid("c"),
    type: "media",
    trackId: input.trackId,
    assetId: input.assetId,
    start: r3(input.start ?? trackEnd(tl, input.trackId)),
    in: r3(inP),
    out: r3(outP),
    speed: clamp(input.speed ?? 1, 0.25, 4),
    volume: clamp(input.volume ?? 1, 0, 2),
    fadeIn: 0,
    fadeOut: 0,
    color: { ...NEUTRAL_COLOR, ...(input.color ?? {}) },
    transitionIn: input.transitionIn ?? null,
    label: input.label,
    note: input.note,
  };
  let next = tl;
  if (input.mode === "insert") next = rippleShift(next, clip.trackId, clip.start, clipDuration(clip));
  else next = clearRange(next, clip.trackId, clip.start, clipEnd(clip));
  next = { ...next, clips: [...next.clips, clip] };
  return { timeline: next, clip };
}

export function addTextClip(tl: Timeline, input: Partial<TextClip> & { text: string; start: number; duration: number; trackId?: string }): { timeline: Timeline; clip: TextClip } {
  const trackId = input.trackId ?? (input.role === "subtitle" ? "S1" : "T1");
  assertEditable(tl, trackId);
  const clip: TextClip = {
    id: uid("t"),
    type: "text",
    trackId,
    start: r3(Math.max(0, input.start)),
    duration: r3(Math.max(0.2, input.duration)),
    text: input.text,
    role: input.role ?? "title",
    position: input.position ?? (input.role === "subtitle" ? "bottom" : "center"),
    size: input.size ?? (input.role === "subtitle" ? 4.2 : 6.5),
    color: input.color ?? "#ffffff",
    weight: input.weight ?? "bold",
    background: input.background ?? input.role === "subtitle",
    fadeIn: input.fadeIn ?? 0.3,
    fadeOut: input.fadeOut ?? 0.3,
  };
  const cleared = clearRange(tl, trackId, clip.start, clip.start + clip.duration);
  return { timeline: { ...cleared, clips: [...cleared.clips, clip] }, clip };
}

export function addEffectClip(tl: Timeline, input: Partial<EffectClip> & { start: number; duration: number }): { timeline: Timeline; clip: EffectClip } {
  const trackId = input.trackId ?? "FX";
  assertEditable(tl, trackId);
  const clip: EffectClip = {
    id: uid("fx"),
    type: "effect",
    trackId,
    start: r3(input.start),
    duration: r3(Math.max(0.2, input.duration)),
    effect: input.effect ?? "grade",
    color: { ...NEUTRAL_COLOR, ...(input.color ?? {}) },
    amount: input.amount ?? (input.effect === "letterbox" ? 2.39 : 0.5),
  };
  const cleared = clearRange(tl, trackId, clip.start, clip.start + clip.duration);
  return { timeline: { ...cleared, clips: [...cleared.clips, clip] }, clip };
}

export interface MoveOptions {
  ripple?: boolean; // close the gap left behind and push clips at the destination
}

export function moveClip(tl: Timeline, id: string, newStart: number, newTrackId?: string, opts: MoveOptions = {}): Timeline {
  const c = findClip(tl, id);
  if (!c) throw new Error(`Clip ${id} not found`);
  assertEditable(tl, c.trackId);
  const trackId = newTrackId ?? c.trackId;
  const dest = assertEditable(tl, trackId);
  if (!trackAccepts(dest.kind, c)) throw new Error(`${dest.name} does not accept this clip`);
  const dur = clipDuration(c);
  const start = r3(Math.max(0, newStart));
  let next: Timeline = tl;
  if (opts.ripple) {
    // remove from old position and close the gap
    next = { ...next, clips: next.clips.filter((x) => x.id !== id) };
    next = rippleShift(next, c.trackId, clipEnd(c), -dur);
    // `start` is read in the layout after the gap closed; push everything from there
    const insertAt = start;
    next = rippleShift(next, trackId, insertAt, dur);
    const moved = { ...c, start: r3(insertAt), trackId } as Clip;
    return { ...next, clips: [...next.clips, moved] };
  }
  const moved = { ...c, start, trackId } as Clip;
  next = clearRange(next, trackId, start, start + dur, id);
  return replaceClip(next, moved);
}

/** Reorder clips on a track by position index, keeping them butted together from the first clip's start. */
export function reorderClip(tl: Timeline, id: string, toIndex: number): Timeline {
  const c = findClip(tl, id);
  if (!c) throw new Error(`Clip ${id} not found`);
  assertEditable(tl, c.trackId);
  const list = clipsOnTrack(tl, c.trackId).filter((x) => x.id !== id);
  const idx = clamp(Math.round(toIndex), 0, list.length);
  list.splice(idx, 0, c);
  let t = list.length ? Math.min(...list.map((x) => x.start)) : 0;
  const placed = new Map<string, Clip>();
  for (const x of list) {
    placed.set(x.id, { ...x, start: r3(t) } as Clip);
    t += clipDuration(x);
  }
  return { ...tl, clips: tl.clips.map((x) => placed.get(x.id) ?? x) };
}

/**
 * Trim an edge to a new timeline time. For media clips the source in/out moves with it and is
 * limited to the source length. With ripple, later clips on the track move by the change.
 */
export function trimClip(tl: Timeline, id: string, edge: "start" | "end", time: number, opts: { ripple?: boolean; sourceDuration?: number } = {}): Timeline {
  const c = findClip(tl, id);
  if (!c) throw new Error(`Clip ${id} not found`);
  assertEditable(tl, c.trackId);
  const minDur = 1 / 30;
  let updated: Clip;
  const oldEnd = clipEnd(c);
  if (c.type === "media") {
    if (edge === "start") {
      let t = Math.min(time, oldEnd - minDur);
      let newIn = c.in + (t - c.start) * c.speed;
      if (newIn < 0) {
        t -= newIn / c.speed;
        newIn = 0;
      }
      t = Math.max(0, t);
      updated = { ...c, start: r3(t), in: r3(newIn) };
    } else {
      const t = Math.max(time, c.start + minDur);
      let newOut = c.in + (t - c.start) * c.speed;
      if (opts.sourceDuration != null) newOut = Math.min(newOut, opts.sourceDuration);
      updated = { ...c, out: r3(newOut) };
    }
  } else {
    if (edge === "start") {
      const t = clamp(time, 0, oldEnd - 0.1);
      updated = { ...c, start: r3(t), duration: r3(oldEnd - t) };
    } else {
      updated = { ...c, duration: r3(Math.max(0.1, time - c.start)) };
    }
  }
  let next = replaceClip(tl, updated);
  if (opts.ripple && edge === "end") {
    const delta = clipEnd(updated) - oldEnd;
    next = rippleShift(next, c.trackId, oldEnd, delta, id);
  } else if (opts.ripple && edge === "start") {
    // ripple-trim the head: keep the clip's start and pull everything after it
    const delta = updated.start - c.start;
    const pinned = { ...updated, start: c.start } as Clip;
    next = replaceClip(next, pinned);
    next = rippleShift(next, c.trackId, oldEnd, -delta, id);
  } else {
    next = clearRange(next, updated.trackId, updated.start, clipEnd(updated), id);
  }
  return next;
}

export function splitClip(tl: Timeline, id: string, at: number): { timeline: Timeline; left: string; right: string } {
  const c = findClip(tl, id);
  if (!c) throw new Error(`Clip ${id} not found`);
  assertEditable(tl, c.trackId);
  if (at <= c.start + 0.02 || at >= clipEnd(c) - 0.02) throw new Error("Split point must be inside the clip");
  const left = cropTo(c, c.start, at)!;
  const right = { ...cropTo(c, at, clipEnd(c))!, id: uid("c") } as Clip;
  if (left.type === "media") (left as MediaClip).fadeOut = 0;
  if (right.type === "media") {
    (right as MediaClip).fadeIn = 0;
    (right as MediaClip).transitionIn = null;
  }
  const clips = tl.clips.flatMap((x) => (x.id === id ? [left, right] : [x]));
  return { timeline: { ...tl, clips }, left: left.id, right: right.id };
}

export function deleteClip(tl: Timeline, id: string, opts: { ripple?: boolean } = {}): Timeline {
  const c = findClip(tl, id);
  if (!c) throw new Error(`Clip ${id} not found`);
  assertEditable(tl, c.trackId);
  let next: Timeline = { ...tl, clips: tl.clips.filter((x) => x.id !== id) };
  if (opts.ripple) next = rippleShift(next, c.trackId, clipEnd(c), -clipDuration(c));
  return next;
}

export function duplicateClip(tl: Timeline, id: string): { timeline: Timeline; clip: Clip } {
  const c = findClip(tl, id);
  if (!c) throw new Error(`Clip ${id} not found`);
  assertEditable(tl, c.trackId);
  const copy = { ...structuredClone(c), id: uid(c.type === "text" ? "t" : c.type === "effect" ? "fx" : "c"), start: r3(trackEnd(tl, c.trackId)) } as Clip;
  return { timeline: { ...tl, clips: [...tl.clips, copy] }, clip: copy };
}

export type ClipPatch = Partial<Omit<MediaClip, "id" | "type" | "color">> &
  Partial<Omit<TextClip, "id" | "type" | "color">> &
  Partial<Omit<EffectClip, "id" | "type" | "color">> & { color?: Partial<ColorAdjust> | string };

/** Set simple properties (volume, speed, color, fades, text…). Speed changes keep the source range. */
export function updateClip(tl: Timeline, id: string, patch: ClipPatch): Timeline {
  const c = findClip(tl, id);
  if (!c) throw new Error(`Clip ${id} not found`);
  assertEditable(tl, c.trackId);
  const { color, ...rest } = patch;
  const merged = { ...c, ...rest, id: c.id, type: c.type, trackId: c.trackId } as Clip;
  if (color !== undefined) {
    if (merged.type === "text" && typeof color === "string") merged.color = color;
    else if (merged.type !== "text" && typeof color === "object") merged.color = { ...(c as MediaClip | EffectClip).color, ...color };
  }
  if (merged.type === "media") {
    merged.speed = clamp(merged.speed, 0.25, 4);
    merged.volume = clamp(merged.volume, 0, 2);
    merged.fadeIn = clamp(merged.fadeIn, 0, clipDuration(merged) / 2);
    merged.fadeOut = clamp(merged.fadeOut, 0, clipDuration(merged) / 2);
    if (merged.transitionIn) merged.transitionIn = { type: merged.transitionIn.type, duration: clamp(merged.transitionIn.duration, 0.1, 2) };
  }
  let next = replaceClip(tl, merged);
  if (clipEnd(merged) > clipEnd(c) + EPS) next = clearRange(next, merged.trackId, clipEnd(c), clipEnd(merged), merged.id);
  return next;
}

export function setTransition(tl: Timeline, clipId: string, type: TransitionType, duration = 0.5): Timeline {
  const c = findClip(tl, clipId);
  if (!c || c.type !== "media") throw new Error("Transitions go on video clips");
  return updateClip(tl, clipId, { transitionIn: type === "cut" ? null : { type, duration } });
}

export function setTrack(tl: Timeline, trackId: string, patch: Partial<Pick<Track, "muted" | "locked" | "hidden" | "volume" | "name">>): Timeline {
  if (!trackOf(tl, trackId)) throw new Error(`Track ${trackId} does not exist`);
  return { ...tl, tracks: tl.tracks.map((t) => (t.id === trackId ? { ...t, ...patch, volume: clamp(patch.volume ?? t.volume, 0, 2) } : t)) };
}

export function addTrack(tl: Timeline, kind: TrackKind): Timeline {
  const prefix = { video: "V", audio: "A", music: "M", voiceover: "VO", text: "T", effects: "FX", transitions: "TR" }[kind];
  let n = 1;
  while (tl.tracks.some((t) => t.id === `${prefix}${n}`)) n++;
  const t: Track = { id: `${prefix}${n}`, kind, name: `${prefix}${n}`, muted: false, locked: false, hidden: false, volume: 1 };
  // keep tracks of the same kind together
  const lastIdx = tl.tracks.map((x) => x.kind).lastIndexOf(kind);
  const tracks = [...tl.tracks];
  tracks.splice(lastIdx >= 0 ? lastIdx + 1 : tracks.length, 0, t);
  return { ...tl, tracks };
}

export function addMarker(tl: Timeline, t: number, label = "", color = "#d4b26a"): Timeline {
  const m: Marker = { id: uid("m"), t: r3(Math.max(0, t)), label, color };
  return { ...tl, markers: [...tl.markers, m].sort((a, b) => a.t - b.t) };
}

export function removeMarker(tl: Timeline, id: string): Timeline {
  return { ...tl, markers: tl.markers.filter((m) => m.id !== id) };
}

export function setAspect(tl: Timeline, aspectLabel: string, custom?: { width: number; height: number }): Timeline {
  const size = custom ? { width: even(custom.width), height: even(custom.height) } : aspectSize(aspectLabel);
  return { ...tl, aspectLabel, ...size };
}

/** Remove empty space between clips on a track. */
export function closeGaps(tl: Timeline, trackId: string): Timeline {
  let t = 0;
  const placed = new Map<string, Clip>();
  for (const c of clipsOnTrack(tl, trackId)) {
    placed.set(c.id, { ...c, start: r3(t) } as Clip);
    t += clipDuration(c);
  }
  return { ...tl, clips: tl.clips.map((x) => placed.get(x.id) ?? x) };
}

/** Snap a time to the nearest candidate within `threshold` seconds. */
export function snapTime(t: number, candidates: number[], threshold: number): { t: number; snapped: boolean } {
  let best = t;
  let bestD = threshold;
  for (const c of candidates) {
    const d = Math.abs(c - t);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return { t: best, snapped: best !== t };
}

export function snapCandidates(tl: Timeline, playhead: number, excludeId?: string): number[] {
  const out = [0, playhead];
  for (const c of tl.clips) {
    if (c.id === excludeId) continue;
    out.push(c.start, clipEnd(c));
  }
  for (const m of tl.markers) out.push(m.t);
  return out;
}

/** The clip visible on a track at time t (the later-starting one wins during a transition overlap). */
export function clipAt(tl: Timeline, trackId: string, t: number): Clip | undefined {
  let hit: Clip | undefined;
  for (const c of tl.clips) if (c.trackId === trackId && t >= c.start - EPS && t < clipEnd(c) - EPS) if (!hit || c.start > hit.start) hit = c;
  return hit;
}

/** Validate and repair a timeline that came from storage or from the AI. Throws on unusable input. */
export function normalizeTimeline(raw: Timeline): Timeline {
  if (!raw || !Array.isArray(raw.tracks) || !Array.isArray(raw.clips)) throw new Error("Not a timeline");
  const trackIds = new Set(raw.tracks.map((t) => t.id));
  const clips = raw.clips.filter((c) => trackIds.has(c.trackId) && (c.type !== "media" || c.out - c.in > 0.02));
  return { ...raw, fps: raw.fps || 30, markers: raw.markers ?? [], clips, styleId: raw.styleId ?? null };
}

export function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
}

/** A compact, model-friendly description of the timeline. */
export function describeTimeline(tl: Timeline, assetName: (id: string) => string = (id) => id) {
  return {
    format: `${tl.width}x${tl.height} ${tl.aspectLabel} @ ${tl.fps}fps`,
    duration: timelineDuration(tl),
    tracks: tl.tracks.map((t) => ({ id: t.id, kind: t.kind, muted: t.muted, locked: t.locked, hidden: t.hidden })),
    clips: [...tl.clips]
      .sort((a, b) => a.trackId.localeCompare(b.trackId) || a.start - b.start)
      .map((c) =>
        c.type === "media"
          ? {
              id: c.id,
              track: c.trackId,
              asset: assetName(c.assetId),
              assetId: c.assetId,
              start: r3(c.start),
              end: r3(clipEnd(c)),
              sourceIn: c.in,
              sourceOut: c.out,
              speed: c.speed,
              volume: c.volume,
              transitionIn: c.transitionIn?.type ?? "cut",
              color: c.color,
            }
          : c.type === "text"
            ? { id: c.id, track: c.trackId, text: c.text, role: c.role, start: c.start, end: r3(clipEnd(c)) }
            : { id: c.id, track: c.trackId, effect: c.effect, start: c.start, end: r3(clipEnd(c)), color: c.color },
      ),
    markers: tl.markers,
  };
}
