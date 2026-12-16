/**
 * Timeline interchange for finishing in DaVinci Resolve (or Premiere / Final Cut):
 * - OpenTimelineIO (.otio JSON): every video and audio track, gaps, speed, crossfades, markers.
 *   Resolve 18.5+ imports it via File > Import > Timeline.
 * - CMX3600 EDL: the main video track only, universally supported fallback.
 * Media paths point at the original files by name so Resolve can relink to the downloaded originals.
 */
import { clipDuration, clipEnd } from "./timeline";
import type { MediaClip, TextClip, Timeline } from "./types";

type RT = { OTIO_SCHEMA: "RationalTime.1"; rate: number; value: number };
const rt = (sec: number, rate: number): RT => ({ OTIO_SCHEMA: "RationalTime.1", rate, value: Math.round(sec * rate) });
const range = (start: number, dur: number, rate: number) => ({ OTIO_SCHEMA: "TimeRange.1", start_time: rt(start, rate), duration: rt(dur, rate) });

export interface InterchangeAsset {
  name: string;
  fileName: string; // original file name as downloaded
  duration: number;
  fps: number;
}

export function toOtio(tl: Timeline, name: string, assets: Record<string, InterchangeAsset>, mediaRoot = "media"): string {
  const rate = tl.fps;
  const trackKind = (k: string) => (k === "video" ? "Video" : "Audio");
  const tracks = tl.tracks
    .filter((t) => ["video", "audio", "music", "voiceover"].includes(t.kind))
    .map((t) => {
      const clips = tl.clips.filter((c): c is MediaClip => c.type === "media" && c.trackId === t.id).sort((a, b) => a.start - b.start);
      const children: unknown[] = [];
      let cursor = 0;
      for (const c of clips) {
        const a = assets[c.assetId];
        if (!a) continue;
        if (c.start > cursor + 1 / rate) {
          children.push({ OTIO_SCHEMA: "Gap.1", name: "", source_range: range(0, c.start - cursor, rate), effects: [], markers: [], metadata: {} });
        }
        if (c.transitionIn && c.transitionIn.type !== "cut" && children.length && t.kind === "video") {
          children.push({
            OTIO_SCHEMA: "Transition.1",
            name: c.transitionIn.type,
            transition_type: "SMPTE_Dissolve",
            in_offset: rt(0, rate),
            out_offset: rt(c.transitionIn.duration, rate),
            metadata: { studio: { type: c.transitionIn.type } },
          });
        }
        const effects = Math.abs(c.speed - 1) > 1e-3 ? [{ OTIO_SCHEMA: "LinearTimeWarp.1", name: "speed", effect_name: "LinearTimeWarp", time_scalar: c.speed, metadata: {} }] : [];
        children.push({
          OTIO_SCHEMA: "Clip.1",
          name: a.name,
          source_range: range(c.in, clipDuration(c), rate),
          media_reference: {
            OTIO_SCHEMA: "ExternalReference.1",
            name: a.fileName,
            target_url: `${mediaRoot}/${a.fileName}`,
            available_range: range(0, a.duration, rate),
            metadata: {},
          },
          effects,
          markers: [],
          metadata: { studio: { clipId: c.id, volume: c.volume, color: c.color, note: c.note ?? null } },
        });
        cursor = clipEnd(c);
      }
      return { OTIO_SCHEMA: "Track.1", name: t.name, kind: trackKind(t.kind), source_range: null, children, effects: [], markers: [], metadata: { studio: { trackId: t.id, muted: t.muted } } };
    });
  const texts = tl.clips.filter((c): c is TextClip => c.type === "text");
  const markers = [
    ...tl.markers.map((m) => ({ OTIO_SCHEMA: "Marker.2", name: m.label || "Marker", marked_range: range(m.t, 0, rate), color: "RED", comment: "", metadata: {} })),
    ...texts.map((c) => ({ OTIO_SCHEMA: "Marker.2", name: `TEXT: ${c.text}`, marked_range: range(c.start, c.duration, rate), color: "YELLOW", comment: `${c.role} at ${c.position}`, metadata: { studio: c } })),
  ];
  const doc = {
    OTIO_SCHEMA: "Timeline.1",
    name,
    global_start_time: null,
    tracks: { OTIO_SCHEMA: "Stack.1", name: "tracks", source_range: null, children: tracks, effects: [], markers, metadata: {} },
    metadata: { studio: { width: tl.width, height: tl.height, fps: tl.fps, aspect: tl.aspectLabel } },
  };
  return JSON.stringify(doc, null, 2);
}

function tc(sec: number, fps: number) {
  const f = Math.round(sec * fps);
  const fr = f % fps;
  const s = Math.floor(f / fps);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}:${p(fr)}`;
}

export function toEdl(tl: Timeline, title: string, assets: Record<string, InterchangeAsset>): string {
  const fps = Math.round(tl.fps);
  const v1 = tl.clips.filter((c): c is MediaClip => c.type === "media" && c.trackId === (tl.tracks.find((t) => t.kind === "video")?.id ?? "V1")).sort((a, b) => a.start - b.start);
  const lines = [`TITLE: ${title.replace(/[^\w .-]/g, "").slice(0, 60) || "Timeline"}`, "FCM: NON-DROP FRAME", ""];
  const REC = 3600; // record starts at 01:00:00:00
  v1.forEach((c, i) => {
    const a = assets[c.assetId];
    const n = String(i + 1).padStart(3, "0");
    const reel = "AX";
    lines.push(`${n}  ${reel.padEnd(8)} V     C        ${tc(c.in, fps)} ${tc(c.out, fps)} ${tc(REC + c.start, fps)} ${tc(REC + clipEnd(c), fps)}`);
    if (Math.abs(c.speed - 1) > 1e-3) lines.push(`M2   ${reel.padEnd(8)} ${(fps * c.speed).toFixed(1).padStart(5, "0")}    ${tc(c.in, fps)}`);
    lines.push(`* FROM CLIP NAME: ${a?.fileName ?? c.assetId}`);
    if (c.transitionIn && c.transitionIn.type !== "cut") lines.push(`* TRANSITION IN: ${c.transitionIn.type} ${c.transitionIn.duration.toFixed(2)}s`);
    lines.push("");
  });
  return lines.join("\n");
}

/** A script to run in DaVinci Resolve's console (Workspace > Console > Py3) to import media and the timeline. */
export function resolveImportScript(projectName: string): string {
  return `# Run inside DaVinci Resolve: Workspace > Console > Py3, then paste this script.
# Put this file next to the downloaded "media" folder and "timeline.otio".
import os
here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
resolve = app.GetResolve()  # noqa: F821 (provided by Resolve)
pm = resolve.GetProjectManager()
project = pm.GetCurrentProject() or pm.CreateProject(${JSON.stringify(projectName)})
pool = project.GetMediaPool()
media_dir = os.path.join(here, "media")
files = [os.path.join(media_dir, f) for f in sorted(os.listdir(media_dir))]
pool.ImportMedia(files)
timeline = pool.ImportTimelineFromFile(os.path.join(here, "timeline.otio"), {"timelineName": ${JSON.stringify(projectName)}, "importSourceClips": False, "sourceClipsPath": media_dir})
print("Imported timeline:", timeline.GetName() if timeline else "FAILED (use File > Import > Timeline instead)")
`;
}
