/**
 * The AI director's tools. Each tool is a real timeline operation applied to a draft copy of the
 * project's timeline. Nothing here touches source media, and nothing is applied to the project
 * until the user approves the proposal. Pure (data access is injected), so it is unit tested.
 */
import {
  addEffectClip,
  addMarker,
  addMediaClip,
  addTextClip,
  clamp,
  clipsOnTrack,
  deleteClip,
  describeTimeline,
  findClip,
  moveClip,
  reorderClip,
  setTrack,
  setTransition,
  splitClip,
  trimClip,
  updateClip,
} from "./timeline";
import type { ColorAdjust, MediaClip, Timeline, TransitionType } from "./types";

export interface DirectorLookups {
  assetName: (id: string) => string;
  assetDuration: (id: string) => number | null; // null = not in this project / not ready
  footage: () => unknown;
  references: () => unknown;
  referenceAnalysis: (id: string) => unknown;
  styles: () => unknown;
  style: (id: string) => unknown;
}

export interface DirectorState {
  base: Timeline;
  draft: Timeline;
  ops: string[];
  variants: { label: string; explanation: string; timeline: Timeline }[];
}

type Schema = { type: "object"; properties: Record<string, unknown>; required?: string[] };
export interface ToolDef {
  name: string;
  description: string;
  input_schema: Schema;
}

const num = { type: "number" };
const str = { type: "string" };
const bool = { type: "boolean" };
const TRANSITIONS: TransitionType[] = ["cut", "crossfade", "dip_black", "dip_white", "wipe_left", "slide_up"];

export const DIRECTOR_TOOLS: ToolDef[] = [
  { name: "get_timeline", description: "Read the current draft timeline: tracks, clips (ids, source ranges, timeline positions), markers.", input_schema: { type: "object", properties: {} } },
  { name: "get_footage_inventory", description: "List the project's uploaded footage with durations, measured quality metrics and the AI footage report (useful/unusable moments, opening/closing candidates).", input_schema: { type: "object", properties: {} } },
  { name: "list_references", description: "List the project's and library's reference videos with analysis status.", input_schema: { type: "object", properties: {} } },
  { name: "get_reference_analysis", description: "Read the full cinematic analysis of a reference video.", input_schema: { type: "object", properties: { assetId: str }, required: ["assetId"] } },
  { name: "list_styles", description: "List saved cinematic styles in the Prompt Vault.", input_schema: { type: "object", properties: {} } },
  { name: "get_style", description: "Read one saved style, including its editing parameters (average shot length, transition, colour preset) and shot instructions.", input_schema: { type: "object", properties: { styleId: str }, required: ["styleId"] } },
  {
    name: "add_clip",
    description: "Place a range of a footage/audio asset on a track. start defaults to the end of the track. mode 'insert' pushes later clips; 'overwrite' (default) replaces what is there.",
    input_schema: { type: "object", properties: { assetId: str, trackId: str, start: num, in: num, out: num, speed: num, volume: num, mode: { type: "string", enum: ["overwrite", "insert"] }, note: str }, required: ["assetId", "trackId", "in", "out"] },
  },
  { name: "move_clip", description: "Move a clip to a new start time and/or track. ripple=true closes the gap it leaves and pushes clips at the destination.", input_schema: { type: "object", properties: { clipId: str, start: num, trackId: str, ripple: bool }, required: ["clipId", "start"] } },
  { name: "trim_clip", description: "Move a clip's start or end edge to a timeline time. ripple=true shifts later clips by the change.", input_schema: { type: "object", properties: { clipId: str, edge: { type: "string", enum: ["start", "end"] }, time: num, ripple: bool }, required: ["clipId", "edge", "time"] } },
  { name: "split_clip", description: "Split a clip into two at a timeline time.", input_schema: { type: "object", properties: { clipId: str, at: num }, required: ["clipId", "at"] } },
  { name: "delete_clip", description: "Remove a clip from the timeline (the source file is untouched). ripple=true closes the gap.", input_schema: { type: "object", properties: { clipId: str, ripple: bool }, required: ["clipId"] } },
  { name: "reorder_clip", description: "Move a clip to a position index on its track; clips are laid end to end.", input_schema: { type: "object", properties: { clipId: str, index: num }, required: ["clipId", "index"] } },
  { name: "set_transition", description: `Set the transition into a video clip from the clip before it. Types: ${TRANSITIONS.join(", ")}.`, input_schema: { type: "object", properties: { clipId: str, type: { type: "string", enum: TRANSITIONS }, duration: num }, required: ["clipId", "type"] } },
  { name: "set_clip_speed", description: "Change playback speed (0.25-4). Below 1 is slow motion; only use it where the footage has enough frames/motion to support it.", input_schema: { type: "object", properties: { clipId: str, speed: num }, required: ["clipId", "speed"] } },
  { name: "set_clip_volume", description: "Set a clip's volume (0-2) and optional fades in seconds.", input_schema: { type: "object", properties: { clipId: str, volume: num, fadeIn: num, fadeOut: num }, required: ["clipId"] } },
  {
    name: "set_clip_color",
    description: "Grade a video clip, or every video clip when clipId is 'all'. brightness -0.3..0.3, contrast 0.6..1.6, saturation 0..2, temperature Kelvin shift -2500..2500 (positive = warmer), vignette 0..1.",
    input_schema: { type: "object", properties: { clipId: str, brightness: num, contrast: num, saturation: num, temperature: num, vignette: num }, required: ["clipId"] },
  },
  {
    name: "add_adjustment",
    description: "Add an adjustment layer on the FX track over a time range: effect 'grade' (uses the colour values), 'letterbox' (amount = aspect ratio, e.g. 2.39) or 'blur' (amount 0..1).",
    input_schema: { type: "object", properties: { start: num, duration: num, effect: { type: "string", enum: ["grade", "letterbox", "blur"] }, amount: num, brightness: num, contrast: num, saturation: num, temperature: num, vignette: num }, required: ["start", "duration", "effect"] },
  },
  { name: "add_text", description: "Add a title, caption or subtitle.", input_schema: { type: "object", properties: { text: str, start: num, duration: num, role: { type: "string", enum: ["title", "subtitle", "caption"] }, position: { type: "string", enum: ["top", "center", "bottom", "lower_third"] }, color: str }, required: ["text", "start", "duration"] } },
  { name: "add_marker", description: "Add a timeline marker with a note (e.g. 'missing shot: close-up of hands').", input_schema: { type: "object", properties: { t: num, label: str }, required: ["t", "label"] } },
  { name: "set_track", description: "Mute/unmute a track or set its volume.", input_schema: { type: "object", properties: { trackId: str, muted: bool, volume: num }, required: ["trackId"] } },
  {
    name: "rebuild_track",
    description: "Replace everything on a video or audio track with a new sequence of source ranges laid end to end from time 0. Use this to build a complete edit in one step.",
    input_schema: {
      type: "object",
      properties: {
        trackId: str,
        clips: { type: "array", items: { type: "object", properties: { assetId: str, in: num, out: num, speed: num, transition: { type: "string", enum: TRANSITIONS }, note: str }, required: ["assetId", "in", "out"] } },
      },
      required: ["trackId", "clips"],
    },
  },
  { name: "save_variant", description: "Save the current draft as a named alternative version for the user to compare (e.g. a 30-second cut or a different opening). Then call reset_draft to start the next variant from the original.", input_schema: { type: "object", properties: { label: str, explanation: str }, required: ["label", "explanation"] } },
  { name: "reset_draft", description: "Throw away draft changes and start again from the project's current timeline.", input_schema: { type: "object", properties: {} } },
];

const COLOR_KEYS: (keyof ColorAdjust)[] = ["brightness", "contrast", "saturation", "temperature", "vignette"];
function colorFrom(input: Record<string, unknown>): Partial<ColorAdjust> {
  const out: Partial<ColorAdjust> = {};
  const lim: Record<keyof ColorAdjust, [number, number]> = { brightness: [-0.3, 0.3], contrast: [0.6, 1.6], saturation: [0, 2], temperature: [-2500, 2500], vignette: [0, 1] };
  for (const k of COLOR_KEYS) if (typeof input[k] === "number") out[k] = clamp(input[k] as number, ...lim[k]);
  return out;
}

const n = (v: unknown, d?: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const s = (v: unknown) => (typeof v === "string" ? v : "");

/** Run one tool. Returns a JSON-able result for the model; throws a readable error on bad input. */
export function runDirectorTool(state: DirectorState, look: DirectorLookups, name: string, input: Record<string, unknown>): unknown {
  const tl = state.draft;
  const label = (id: string) => {
    const c = findClip(tl, id) ?? findClip(state.base, id);
    return c?.type === "media" ? `"${look.assetName(c.assetId)}" clip` : c?.type === "text" ? `text "${c.text}"` : "clip";
  };
  const requireAsset = (assetId: string) => {
    const d = look.assetDuration(assetId);
    if (d == null) throw new Error(`Asset ${assetId} is not available in this project`);
    return d;
  };
  switch (name) {
    case "get_timeline":
      return describeTimeline(tl, look.assetName);
    case "get_footage_inventory":
      return look.footage();
    case "list_references":
      return look.references();
    case "get_reference_analysis":
      return look.referenceAnalysis(s(input.assetId)) ?? { error: "No analysis for that asset" };
    case "list_styles":
      return look.styles();
    case "get_style":
      return look.style(s(input.styleId)) ?? { error: "Style not found" };
    case "add_clip": {
      const dur = requireAsset(s(input.assetId));
      const r = addMediaClip(tl, { assetId: s(input.assetId), trackId: s(input.trackId) || "V1", start: n(input.start), in: n(input.in, 0)!, out: n(input.out, dur)!, speed: n(input.speed), volume: n(input.volume), mode: input.mode === "insert" ? "insert" : "overwrite", note: s(input.note) || undefined }, dur);
      state.draft = r.timeline;
      state.ops.push(`Added ${look.assetName(r.clip.assetId)} ${r.clip.in.toFixed(1)}-${r.clip.out.toFixed(1)}s at ${r.clip.start.toFixed(1)}s on ${r.clip.trackId}${input.note ? ` (${s(input.note)})` : ""}`);
      return { clipId: r.clip.id, start: r.clip.start, end: r.clip.start + (r.clip.out - r.clip.in) / r.clip.speed };
    }
    case "move_clip":
      state.draft = moveClip(tl, s(input.clipId), n(input.start, 0)!, s(input.trackId) || undefined, { ripple: Boolean(input.ripple) });
      state.ops.push(`Moved ${label(s(input.clipId))} to ${n(input.start, 0)!.toFixed(1)}s`);
      return { ok: true };
    case "trim_clip": {
      const c = findClip(tl, s(input.clipId));
      const sd = c?.type === "media" ? look.assetDuration(c.assetId) ?? undefined : undefined;
      state.draft = trimClip(tl, s(input.clipId), input.edge === "start" ? "start" : "end", n(input.time, 0)!, { ripple: Boolean(input.ripple), sourceDuration: sd });
      state.ops.push(`Trimmed the ${input.edge} of ${label(s(input.clipId))} to ${n(input.time, 0)!.toFixed(1)}s${input.ripple ? " (ripple)" : ""}`);
      return { ok: true };
    }
    case "split_clip": {
      const r = splitClip(tl, s(input.clipId), n(input.at, 0)!);
      state.draft = r.timeline;
      state.ops.push(`Split ${label(s(input.clipId))} at ${n(input.at, 0)!.toFixed(1)}s`);
      return { left: r.left, right: r.right };
    }
    case "delete_clip": {
      const what = label(s(input.clipId));
      state.draft = deleteClip(tl, s(input.clipId), { ripple: Boolean(input.ripple) });
      state.ops.push(`Removed ${what}${input.ripple ? " and closed the gap" : ""}`);
      return { ok: true };
    }
    case "reorder_clip":
      state.draft = reorderClip(tl, s(input.clipId), n(input.index, 0)!);
      state.ops.push(`Moved ${label(s(input.clipId))} to position ${n(input.index, 0)! + 1}`);
      return { ok: true };
    case "set_transition": {
      const type = TRANSITIONS.includes(input.type as TransitionType) ? (input.type as TransitionType) : "cut";
      state.draft = setTransition(tl, s(input.clipId), type, clamp(n(input.duration, 0.5)!, 0.1, 2));
      state.ops.push(`Transition into ${label(s(input.clipId))}: ${type}`);
      return { ok: true };
    }
    case "set_clip_speed": {
      const c = findClip(tl, s(input.clipId));
      if (!c || c.type !== "media") throw new Error("Speed applies to video/audio clips");
      state.draft = updateClip(tl, c.id, { speed: clamp(n(input.speed, 1)!, 0.25, 4) });
      state.ops.push(`Speed of ${label(c.id)} set to ${clamp(n(input.speed, 1)!, 0.25, 4)}x`);
      return { ok: true };
    }
    case "set_clip_volume": {
      const patch: { volume?: number; fadeIn?: number; fadeOut?: number } = {};
      if (n(input.volume) != null) patch.volume = clamp(n(input.volume)!, 0, 2);
      if (n(input.fadeIn) != null) patch.fadeIn = n(input.fadeIn)!;
      if (n(input.fadeOut) != null) patch.fadeOut = n(input.fadeOut)!;
      state.draft = updateClip(tl, s(input.clipId), patch);
      state.ops.push(`Audio of ${label(s(input.clipId))}: ${Object.entries(patch).map(([k, v]) => `${k} ${v}`).join(", ")}`);
      return { ok: true };
    }
    case "set_clip_color": {
      const color = colorFrom(input);
      if (s(input.clipId) === "all") {
        let next = tl;
        const vids = tl.tracks.filter((t) => t.kind === "video" && !t.locked).flatMap((t) => clipsOnTrack(tl, t.id)).filter((c) => c.type === "media");
        for (const c of vids) next = updateClip(next, c.id, { color });
        state.draft = next;
        state.ops.push(`Graded all ${vids.length} video clips: ${JSON.stringify(color)}`);
      } else {
        state.draft = updateClip(tl, s(input.clipId), { color });
        state.ops.push(`Graded ${label(s(input.clipId))}: ${JSON.stringify(color)}`);
      }
      return { ok: true };
    }
    case "add_adjustment": {
      const effect = (["grade", "letterbox", "blur"].includes(s(input.effect)) ? s(input.effect) : "grade") as "grade" | "letterbox" | "blur";
      const r = addEffectClip(tl, { start: n(input.start, 0)!, duration: n(input.duration, 1)!, effect, amount: n(input.amount), color: colorFrom(input) as ColorAdjust });
      state.draft = r.timeline;
      state.ops.push(`Added ${effect} adjustment ${r.clip.start.toFixed(1)}-${(r.clip.start + r.clip.duration).toFixed(1)}s`);
      return { clipId: r.clip.id };
    }
    case "add_text": {
      const role = (["title", "subtitle", "caption"].includes(s(input.role)) ? s(input.role) : "title") as "title" | "subtitle" | "caption";
      const position = (["top", "center", "bottom", "lower_third"].includes(s(input.position)) ? s(input.position) : undefined) as "top" | "center" | "bottom" | "lower_third" | undefined;
      const r = addTextClip(tl, { text: s(input.text), start: n(input.start, 0)!, duration: n(input.duration, 2)!, role, position, color: /^#[0-9a-f]{6}$/i.test(s(input.color)) ? s(input.color) : undefined });
      state.draft = r.timeline;
      state.ops.push(`Added ${role} "${r.clip.text}" at ${r.clip.start.toFixed(1)}s`);
      return { clipId: r.clip.id };
    }
    case "add_marker":
      state.draft = addMarker(tl, n(input.t, 0)!, s(input.label));
      state.ops.push(`Marker at ${n(input.t, 0)!.toFixed(1)}s: ${s(input.label)}`);
      return { ok: true };
    case "set_track": {
      const patch: { muted?: boolean; volume?: number } = {};
      if (typeof input.muted === "boolean") patch.muted = input.muted;
      if (n(input.volume) != null) patch.volume = n(input.volume)!;
      state.draft = setTrack(tl, s(input.trackId), patch);
      state.ops.push(`Track ${s(input.trackId)}: ${JSON.stringify(patch)}`);
      return { ok: true };
    }
    case "rebuild_track": {
      const trackId = s(input.trackId) || "V1";
      const items = Array.isArray(input.clips) ? (input.clips as Record<string, unknown>[]) : [];
      if (!items.length) throw new Error("rebuild_track needs at least one clip");
      let next: Timeline = { ...tl, clips: tl.clips.filter((c) => c.trackId !== trackId) };
      let t = 0;
      for (const it of items) {
        const dur = requireAsset(s(it.assetId));
        const r = addMediaClip(next, { assetId: s(it.assetId), trackId, start: t, in: n(it.in, 0)!, out: n(it.out, dur)!, speed: n(it.speed), note: s(it.note) || undefined }, dur);
        next = r.timeline;
        const tr = s(it.transition) as TransitionType;
        if (t > 0 && TRANSITIONS.includes(tr) && tr !== "cut") next = setTransition(next, r.clip.id, tr, 0.5);
        t = r.clip.start + (r.clip.out - r.clip.in) / r.clip.speed;
      }
      state.draft = next;
      state.ops.push(`Rebuilt ${trackId} with ${items.length} clips (${t.toFixed(1)}s)`);
      return { duration: t, clips: clipsOnTrack(next, trackId).map((c) => c.id) };
    }
    case "save_variant":
      state.variants.push({ label: s(input.label) || `Variant ${state.variants.length + 1}`, explanation: s(input.explanation), timeline: structuredClone(state.draft) });
      state.ops.push(`Saved variant "${s(input.label)}"`);
      return { saved: state.variants.length };
    case "reset_draft":
      state.draft = structuredClone(state.base);
      return { ok: true };
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}
