import { describe, expect, it } from "vitest";
import { autoAssemble } from "@/domain/studio/assemble";
import { DIRECTOR_TOOLS, runDirectorTool, type DirectorLookups, type DirectorState } from "@/domain/studio/director-tools";
import { toEdl, toOtio } from "@/domain/studio/interchange";
import { RED_TYPE_DESK_EDIT } from "@/domain/studio/packages/red-type-desk-edit";
import { assColor, atempoChain, buildRenderPlan, buildSrt, EXPORT_PROFILES } from "@/domain/studio/render-plan";
import { STYLE_TEMPLATES } from "@/domain/studio/templates";
import {
  addMediaClip,
  addTextClip,
  clipEnd,
  closeGaps,
  deleteClip,
  duplicateClip,
  emptyTimeline,
  findClip,
  moveClip,
  reorderClip,
  setTrack,
  setTransition,
  snapTime,
  splitClip,
  timelineDuration,
  trimClip,
  updateClip,
} from "@/domain/studio/timeline";
import type { Asset, MediaClip, MediaInfo, MediaMetrics, Timeline } from "@/domain/studio/types";

const media = (duration: number, extra: Partial<MediaInfo> = {}): MediaInfo => ({ duration, width: 1920, height: 1080, aspect: 16 / 9, aspectLabel: "16:9", fps: 30, videoCodec: "h264", audioCodec: "aac", hasAudio: true, hasVideo: true, bitrate: 1e6, sizeBytes: 1e6, rotation: 0, container: "mp4", ...extra });

function threeClips(): Timeline {
  let tl = emptyTimeline("9:16");
  tl = addMediaClip(tl, { trackId: "V1", assetId: "a", in: 0, out: 4 }, 10).timeline;
  tl = addMediaClip(tl, { trackId: "V1", assetId: "b", in: 2, out: 5 }, 10).timeline;
  tl = addMediaClip(tl, { trackId: "V1", assetId: "c", in: 0, out: 2 }, 10).timeline;
  return tl;
}
const v1 = (tl: Timeline) => tl.clips.filter((c): c is MediaClip => c.type === "media" && c.trackId === "V1").sort((a, b) => a.start - b.start);

describe("timeline editing", () => {
  it("appends clips end to end and measures duration", () => {
    const tl = threeClips();
    expect(v1(tl).map((c) => c.start)).toEqual([0, 4, 7]);
    expect(timelineDuration(tl)).toBe(9);
  });

  it("splits a clip into two that share the source range", () => {
    const tl = threeClips();
    const b = v1(tl)[1];
    const { timeline, left, right } = splitClip(tl, b.id, 5.5);
    const L = findClip(timeline, left) as MediaClip;
    const R = findClip(timeline, right) as MediaClip;
    expect(L.out).toBeCloseTo(3.5);
    expect(R.in).toBeCloseTo(3.5);
    expect(R.start).toBeCloseTo(5.5);
    expect(timelineDuration(timeline)).toBe(9);
  });

  it("trims with and without ripple, never past the source", () => {
    const tl = threeClips();
    const a = v1(tl)[0];
    const plain = trimClip(tl, a.id, "end", 3);
    expect(v1(plain)[1].start).toBe(4); // gap left
    const rip = trimClip(tl, a.id, "end", 3, { ripple: true });
    expect(v1(rip)[1].start).toBe(3);
    const over = trimClip(tl, a.id, "end", 50, { sourceDuration: 10 });
    expect((findClip(over, a.id) as MediaClip).out).toBe(10);
    const head = trimClip(tl, a.id, "start", -5);
    expect((findClip(head, a.id) as MediaClip).in).toBe(0);
  });

  it("overwrites on move and ripple-deletes", () => {
    const tl = threeClips();
    const [a, , c] = v1(tl);
    const moved = moveClip(tl, c.id, 1);
    // c (2s) now covers 1..3 inside a, which is split around it
    const clips = v1(moved);
    expect(clips.some((x) => x.id === c.id && x.start === 1)).toBe(true);
    expect(clips.filter((x) => x.assetId === "a").length).toBe(2);
    const del = deleteClip(tl, a.id, { ripple: true });
    expect(v1(del)[0].start).toBe(0);
    expect(timelineDuration(del)).toBe(5);
  });

  it("reorders, duplicates and closes gaps", () => {
    const tl = threeClips();
    const [a, b, c] = v1(tl);
    const re = reorderClip(tl, c.id, 0);
    expect(v1(re).map((x) => x.assetId)).toEqual(["c", "a", "b"]);
    const dup = duplicateClip(tl, b.id);
    expect(dup.clip.start).toBeCloseTo(clipEnd(c));
    const gapped = deleteClip(tl, a.id);
    expect(v1(closeGaps(gapped, "V1"))[0].start).toBe(0);
  });

  it("respects locked tracks", () => {
    const tl = setTrack(threeClips(), "V1", { locked: true });
    expect(() => moveClip(tl, v1(tl)[0].id, 3)).toThrow(/locked/);
  });

  it("clamps speed and volume, keeps transitions in range", () => {
    let tl = threeClips();
    const b = v1(tl)[1];
    tl = updateClip(tl, b.id, { speed: 9, volume: 5 });
    const nb = findClip(tl, b.id) as MediaClip;
    expect(nb.speed).toBe(4);
    expect(nb.volume).toBe(2);
    tl = setTransition(tl, b.id, "crossfade", 9);
    expect((findClip(tl, b.id) as MediaClip).transitionIn?.duration).toBe(2);
  });

  it("snaps within the threshold", () => {
    expect(snapTime(4.05, [0, 4, 9], 0.1)).toEqual({ t: 4, snapped: true });
    expect(snapTime(4.5, [0, 4, 9], 0.1).snapped).toBe(false);
  });
});

describe("render plan", () => {
  it("builds a real FFmpeg graph with transitions, speed, text and audio", () => {
    let tl = threeClips();
    const [, b] = v1(tl);
    tl = setTransition(tl, b.id, "crossfade", 0.5);
    tl = updateClip(tl, v1(tl)[2].id, { speed: 0.5 });
    tl = addTextClip(tl, { text: "Hello", start: 0, duration: 2, role: "title" }).timeline;
    const assets = Object.fromEntries(["a", "b", "c"].map((id) => [id, { path: `/m/${id}.mp4`, media: media(10) }]));
    const plan = buildRenderPlan(tl, assets, EXPORT_PROFILES[0], { output: "/o/out.mp4", assPath: "/o/t.ass", fontsDir: "/f" });
    const graph = plan.args[plan.args.indexOf("-filter_complex") + 1];
    expect(plan.duration).toBeCloseTo(11);
    expect(graph).toContain("overlay");
    expect(graph).toContain("fade=t=in");
    expect(graph).toContain("setpts=");
    expect(graph).toContain("ass=");
    expect(graph).toContain("amix");
    expect(plan.args).toContain("libx264");
    expect(plan.ass).toContain("Hello");
  });

  it("chains atempo for big speed changes and writes ASS colours as BGR", () => {
    expect(atempoChain(4)).toEqual(["atempo=2", "atempo=2"]);
    expect(atempoChain(0.25)).toEqual(["atempo=0.5", "atempo=0.5"]);
    expect(assColor("#ff0000")).toBe("&H0000FF&");
  });

  it("writes SRT captions", () => {
    const tl = addTextClip(emptyTimeline(), { text: "Line one", start: 1.5, duration: 2, role: "subtitle" }).timeline;
    expect(buildSrt(tl)).toContain("00:00:01,500 --> 00:00:03,500");
  });
});

describe("director tools", () => {
  const look: DirectorLookups = {
    assetName: (id) => `asset-${id}`,
    assetDuration: (id) => (["a", "b", "c"].includes(id) ? 10 : null),
    footage: () => [],
    references: () => [],
    referenceAnalysis: () => null,
    styles: () => [],
    style: () => null,
  };
  it("applies real operations to a draft and logs them", () => {
    const base = threeClips();
    const st: DirectorState = { base, draft: structuredClone(base), ops: [], variants: [] };
    const first = v1(base)[0];
    runDirectorTool(st, look, "trim_clip", { clipId: first.id, edge: "end", time: 2, ripple: true });
    runDirectorTool(st, look, "set_transition", { clipId: v1(st.draft)[1].id, type: "dip_black", duration: 0.4 });
    runDirectorTool(st, look, "set_clip_color", { clipId: "all", contrast: 1.2, saturation: 0.9 });
    runDirectorTool(st, look, "add_text", { text: "Title", start: 0, duration: 1.5, role: "title" });
    runDirectorTool(st, look, "save_variant", { label: "Tight", explanation: "shorter" });
    expect(st.ops.length).toBeGreaterThanOrEqual(4);
    expect(timelineDuration(st.draft)).toBe(7);
    expect(v1(st.draft).every((c) => c.color.contrast === 1.2)).toBe(true);
    expect(st.variants).toHaveLength(1);
    expect(timelineDuration(base)).toBe(9); // the base is never modified
  });
  it("refuses media that is not in the project", () => {
    const base = threeClips();
    const st: DirectorState = { base, draft: base, ops: [], variants: [] };
    expect(() => runDirectorTool(st, look, "add_clip", { assetId: "zzz", trackId: "V1", in: 0, out: 1 })).toThrow(/not available/);
  });
  it("describes every tool with a JSON schema", () => {
    for (const t of DIRECTOR_TOOLS) expect(t.input_schema.type).toBe("object");
  });
});

describe("Resolve interchange", () => {
  it("writes OTIO and a CMX3600 EDL", () => {
    const base = threeClips();
    const tl = setTransition(base, v1(base)[1].id, "crossfade", 0.5);
    const assets = Object.fromEntries(["a", "b", "c"].map((id) => [id, { name: id, fileName: `${id}.mp4`, duration: 10, fps: 30 }]));
    const otio = JSON.parse(toOtio(tl, "Test", assets));
    expect(otio.OTIO_SCHEMA).toBe("Timeline.1");
    const video = otio.tracks.children.find((t: { kind: string }) => t.kind === "Video");
    expect(video.children.filter((c: { OTIO_SCHEMA: string }) => c.OTIO_SCHEMA === "Clip.1" || c.OTIO_SCHEMA === "Clip.2").length).toBe(3);
    const edl = toEdl(tl, "Test", assets);
    expect(edl).toMatch(/^TITLE: Test/);
    expect(edl).toContain("001  ");
  });
});

describe("auto-assemble", () => {
  it("cuts the best windows to the style's rhythm and skips repeats", () => {
    const asset = (id: string): Asset => ({ id, kind: "footage", name: id, status: "ready", projectId: "p", sourceUrl: null, platform: "upload", description: "", tags: [], favorite: false, archived: false, originalFile: `${id}.mp4`, media: media(20), analysisStatus: "none", createdAt: "", updatedAt: "", rightsConfirmed: true });
    const metrics = (seed: number): MediaMetrics => ({
      scenes: [{ start: 0, end: 20, score: 1 }],
      shotCount: 1,
      averageShotLength: 20,
      cutsPerMinute: 3,
      perSecond: Array.from({ length: 20 }, (_, t) => ({ t, brightness: 0.45 + ((t * seed) % 5) / 50, saturation: 0.4, motion: 0.05, sharpness: 0.8 })),
      averages: { brightness: 0.5, saturation: 0.4, motion: 0.05, sharpness: 0.8, contrast: 0.5 },
      audio: { present: true, integratedLufs: -16, loudnessRange: 5, truePeak: -1, silences: [] },
      frames: [],
      contactSheet: null,
      // file y repeats file x's pictures: those windows must be skipped as repeats
      frameHashes: Array.from({ length: 10 }, (_, i) => ({ t: i * 2, hash: (1000 + i * 4099).toString(16).padStart(16, "0") })),
      segments: [{ start: 0, end: 20 }],
      measuredAt: "",
    });
    const { timeline, decisions } = autoAssemble(
      [
        { asset: asset("x"), metrics: metrics(1), report: null },
        { asset: asset("y"), metrics: metrics(3), report: null },
      ],
      { targetDuration: 12, aspect: "9:16", style: RED_TYPE_DESK_EDIT },
    );
    expect(v1(timeline).length).toBeGreaterThan(3);
    expect(timelineDuration(timeline)).toBeLessThanOrEqual(13);
    expect(decisions.some((d) => d.includes("repeats"))).toBe(true);
  });
});

describe("styles", () => {
  it("ships package #1 complete and ten templates", () => {
    const p = RED_TYPE_DESK_EDIT.pkg!;
    expect(p.number).toBe(1);
    expect(p.shots.length).toBe(35);
    expect(p.plates.map((x) => x.id)).toContain("P1");
    expect(p.houseRules.join(" ")).toMatch(/natural colour/i);
    expect(STYLE_TEMPLATES).toHaveLength(10);
  });
});
