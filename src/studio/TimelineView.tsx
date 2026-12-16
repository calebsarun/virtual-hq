"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  addEffectClip,
  addMarker,
  addMediaClip,
  addTextClip,
  addTrack,
  clipDuration,
  clipEnd,
  closeGaps,
  deleteClip,
  duplicateClip,
  findClip,
  moveClip,
  removeMarker,
  setTrack,
  setTransition,
  snapCandidates,
  snapTime,
  splitClip,
  timelineDuration,
  trackAccepts,
  trimClip,
} from "@/domain/studio/timeline";
import type { Clip, MediaClip, Timeline, Track, TrackKind } from "@/domain/studio/types";
import type { AssetV } from "./api";
import { useStudio } from "./store";
import { IconBtn, timecode } from "./ui";

const LANE_H: Record<TrackKind, number> = { video: 56, audio: 40, music: 40, voiceover: 40, text: 30, effects: 26, transitions: 26 };
const COLORS: Record<TrackKind, string> = { video: "var(--clip-v)", audio: "var(--clip-a)", music: "var(--clip-m)", voiceover: "var(--clip-vo)", text: "var(--clip-t)", effects: "var(--clip-fx)", transitions: "transparent" };
export const ASSET_MIME = "application/x-studio-asset";

interface Drag {
  kind: "move" | "trim-start" | "trim-end";
  clipId: string;
  x0: number;
  y0: number;
  start0: number;
  end0: number;
  dt: number;
  trackId: string;
  moved: boolean;
  snapAt: number | null;
}

const peaksCache = new Map<string, Promise<number[]>>();
function loadPeaks(url: string) {
  let p = peaksCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []);
    peaksCache.set(url, p);
  }
  return p;
}

function Wave({ url, clip, width, height }: { url: string; clip: MediaClip; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let off = false;
    void loadPeaks(url).then((peaks) => {
      const cv = ref.current;
      if (off || !cv || !peaks.length) return;
      const w = Math.max(1, Math.min(4000, Math.round(width)));
      cv.width = w;
      cv.height = height;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, height);
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      const span = (clip.out - clip.in) * 50;
      for (let x = 0; x < w; x++) {
        const i0 = Math.floor(clip.in * 50 + (x / w) * span);
        const i1 = Math.max(i0 + 1, Math.floor(clip.in * 50 + ((x + 1) / w) * span));
        let m = 0;
        for (let i = i0; i < i1 && i < peaks.length; i++) m = Math.max(m, peaks[i]);
        const h = Math.max(1, m * (height - 4) * Math.min(1.5, clip.volume));
        ctx.fillRect(x, (height - h) / 2, 1, h);
      }
    });
    return () => {
      off = true;
    };
  }, [url, clip.in, clip.out, clip.volume, width, height]);
  return <canvas ref={ref} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}

export function TimelineView({ assets }: { assets: AssetV[] }) {
  const tl = useStudio((s) => s.timeline);
  const playhead = useStudio((s) => s.playhead);
  const zoom = useStudio((s) => s.zoom);
  const selection = useStudio((s) => s.selection);
  const snap = useStudio((s) => s.snap);
  const ripple = useStudio((s) => s.ripple);
  const tool = useStudio((s) => s.tool);
  const undoN = useStudio((s) => s.undo.length);
  const redoN = useStudio((s) => s.redo.length);
  const preview = useStudio((s) => s.preview);
  const { apply, set, select, setPlayhead, doUndo, doRedo, flash } = useStudio.getState();
  const lanesRef = useRef<HTMLDivElement>(null);
  const headsRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [dropHint, setDropHint] = useState<{ trackId: string; t: number } | null>(null);
  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  // keep the playhead in view while playing
  useEffect(() => {
    const el = lanesRef.current;
    if (!el) return;
    const x = playhead * zoom;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - 80);
  }, [playhead, zoom]);

  if (!tl) return <div className="tl-root" />;
  const duration = timelineDuration(tl);
  const width = Math.max((duration + 30) * zoom, (lanesRef.current?.clientWidth ?? 800) + 200);
  const tracks = tl.tracks;
  const srcDur = (c: Clip) => (c.type === "media" ? assetMap.get(c.assetId)?.media?.duration : undefined);

  const timeAt = (clientX: number) => {
    const el = lanesRef.current!;
    const r = el.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + el.scrollLeft) / zoom);
  };
  const trackAtY = (clientY: number): Track | null => {
    const el = lanesRef.current!;
    const r = el.getBoundingClientRect();
    let y = clientY - r.top + el.scrollTop - 24;
    for (const t of tracks) {
      const h = LANE_H[t.kind];
      if (y < h) return t;
      y -= h;
    }
    return null;
  };

  const snapT = (t: number, exclude?: string) => {
    if (!snap) return { t, snapped: false };
    return snapTime(t, snapCandidates(tl, playhead, exclude), 8 / zoom);
  };

  // ---------- clip drag / trim ----------
  const onClipDown = (e: React.PointerEvent, c: Clip, kind: Drag["kind"]) => {
    e.stopPropagation();
    if (e.button !== 0 || preview) return;
    if (tool === "blade" && kind === "move") {
      const at = snapT(timeAt(e.clientX)).t;
      apply((t) => splitClip(t, c.id, at).timeline);
      return;
    }
    const multi = e.shiftKey || e.metaKey || e.ctrlKey;
    if (multi) select(selection.includes(c.id) ? selection.filter((x) => x !== c.id) : [...selection, c.id]);
    else if (!selection.includes(c.id)) select([c.id]);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ kind, clipId: c.id, x0: e.clientX, y0: e.clientY, start0: c.start, end0: clipEnd(c), dt: 0, trackId: c.trackId, moved: false, snapAt: null });
  };
  const onClipMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const dx = (e.clientX - drag.x0) / zoom;
    if (!drag.moved && Math.abs(e.clientX - drag.x0) < 3 && Math.abs(e.clientY - drag.y0) < 3) return;
    let dt = dx;
    let snapAt: number | null = null;
    if (drag.kind === "move") {
      const s1 = snapT(drag.start0 + dx, drag.clipId);
      const s2 = snapT(drag.end0 + dx, drag.clipId);
      if (s1.snapped) {
        dt = s1.t - drag.start0;
        snapAt = s1.t;
      } else if (s2.snapped) {
        dt = s2.t - drag.end0;
        snapAt = s2.t;
      }
      dt = Math.max(-drag.start0, dt);
      const c = findClip(tl, drag.clipId);
      const over = trackAtY(e.clientY);
      const trackId = over && c && trackAccepts(over.kind, c) && !over.locked ? over.id : drag.trackId;
      setDrag({ ...drag, dt, snapAt, trackId, moved: true });
    } else {
      const base = drag.kind === "trim-start" ? drag.start0 : drag.end0;
      const s = snapT(base + dx, drag.clipId);
      if (s.snapped) {
        dt = s.t - base;
        snapAt = s.t;
      }
      setDrag({ ...drag, dt, snapAt, moved: true });
    }
  };
  const onClipUp = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved) return;
    const c = findClip(tl, d.clipId);
    if (!c) return;
    if (d.kind === "move") {
      if (Math.abs(d.dt) < 1e-3 && d.trackId === c.trackId) return;
      // move every selected clip on the same track by the same amount
      const ids = selection.includes(c.id) && d.trackId === c.trackId ? selection : [c.id];
      apply((t) => {
        let next = t;
        const order = [...ids].sort((a, b) => ((findClip(t, b)?.start ?? 0) - (findClip(t, a)?.start ?? 0)) * Math.sign(d.dt || 1));
        for (const id of order) {
          const x = findClip(next, id);
          if (!x) continue;
          next = moveClip(next, id, x.start + d.dt, id === c.id ? d.trackId : x.trackId, { ripple });
        }
        return next;
      });
    } else {
      const edge = d.kind === "trim-start" ? "start" : "end";
      const time = (edge === "start" ? d.start0 : d.end0) + d.dt;
      apply((t) => trimClip(t, c.id, edge, time, { ripple, sourceDuration: srcDur(c) }));
    }
  };

  // ---------- ruler scrub ----------
  const onRulerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setScrubbing(true);
    useStudio.getState().setPlaying(false);
    setPlayhead(snapT(timeAt(e.clientX)).t);
  };
  const onRulerMove = (e: React.PointerEvent) => {
    if (scrubbing) setPlayhead(timeAt(e.clientX));
  };

  // ---------- drop from library ----------
  const onDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(ASSET_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const tr = trackAtY(e.clientY);
    setDropHint(tr ? { trackId: tr.id, t: snapT(timeAt(e.clientX)).t } : null);
  };
  const onDrop = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData(ASSET_MIME);
    setDropHint(null);
    if (!id) return;
    e.preventDefault();
    const a = assetMap.get(id);
    if (!a?.media) return flash("This file is still processing.", "error");
    let tr = trackAtY(e.clientY);
    const wantsVideo = a.media.hasVideo && a.kind !== "audio";
    if (!tr || !["video", "audio", "music", "voiceover"].includes(tr.kind)) tr = tracks.find((t) => t.kind === (wantsVideo ? "video" : "music")) ?? null;
    if (!tr) return;
    if (wantsVideo === false && tr.kind === "video") tr = tracks.find((t) => t.kind === "music") ?? tr;
    const start = snapT(timeAt(e.clientX)).t;
    const trackId = tr.id;
    const insert = e.altKey || ripple;
    const out = Math.min(a.media.duration, wantsVideo ? Math.min(a.media.duration, 8) : a.media.duration);
    apply((t) => addMediaClip(t, { trackId, assetId: a.id, start, in: 0, out, mode: insert ? "insert" : "overwrite", label: a.name }, a.media!.duration).timeline);
  };

  // ---------- toolbar actions ----------
  const sel = selection.map((id) => findClip(tl, id)).filter(Boolean) as Clip[];
  const splitAtPlayhead = () => {
    const targets = sel.length ? sel : tl.clips.filter((c) => c.start < playhead && clipEnd(c) > playhead && !tracks.find((t) => t.id === c.trackId)?.locked);
    const hits = targets.filter((c) => c.start < playhead - 0.01 && clipEnd(c) > playhead + 0.01);
    if (!hits.length) return flash("Nothing under the playhead to split.");
    apply((t) => hits.reduce((acc, c) => splitClip(acc, c.id, playhead).timeline, t));
  };
  const del = (rip: boolean) => {
    if (!sel.length) return;
    apply((t) => sel.reduce((acc, c) => (findClip(acc, c.id) ? deleteClip(acc, c.id, { ripple: rip }) : acc), t));
    select([]);
  };
  const dup = () => {
    if (!sel.length) return;
    let ids: string[] = [];
    apply((t) =>
      sel.reduce((acc, c) => {
        const r = duplicateClip(acc, c.id);
        ids = [...ids, r.clip.id];
        return r.timeline;
      }, t),
    );
    select(ids);
  };
  const addText = () => {
    let id = "";
    apply((t) => {
      const r = addTextClip(t, { text: "Title", start: playhead, duration: 2.5, role: "title" });
      id = r.clip.id;
      return r.timeline;
    });
    if (id) select([id]);
  };
  const addFx = (effect: "grade" | "letterbox" | "blur") => {
    let id = "";
    apply((t) => {
      const r = addEffectClip(t, { start: playhead, duration: Math.max(2, Math.min(6, duration - playhead || 4)), effect, ...(effect === "grade" ? { color: { contrast: 1.1, saturation: 1.05, brightness: 0, temperature: 0, vignette: 0.15 } } : {}) });
      id = r.clip.id;
      return r.timeline;
    });
    if (id) select([id]);
  };
  const fit = () => {
    const w = lanesRef.current?.clientWidth ?? 800;
    set({ zoom: Math.max(4, Math.min(400, (w - 60) / Math.max(5, duration))) });
  };

  // ruler ticks
  const step = zoom > 150 ? 0.5 : zoom > 60 ? 1 : zoom > 25 ? 2 : zoom > 10 ? 5 : zoom > 4 ? 15 : 30;
  const ticks: number[] = [];
  for (let t = 0; t <= width / zoom; t += step) ticks.push(t);

  // drag ghost geometry
  const ghost = (c: Clip) => {
    let s = c.start;
    let e = clipEnd(c);
    let trackId = c.trackId;
    if (drag && (drag.clipId === c.id || (drag.kind === "move" && selection.includes(c.id) && drag.trackId === findClip(tl, drag.clipId)?.trackId))) {
      if (drag.kind === "move") {
        s += drag.dt;
        e += drag.dt;
        if (drag.clipId === c.id) trackId = drag.trackId;
      } else if (drag.clipId === c.id && drag.kind === "trim-start") s = Math.min(e - 0.04, s + drag.dt);
      else if (drag.clipId === c.id) e = Math.max(s + 0.04, e + drag.dt);
    }
    return { s, e, trackId };
  };

  const videoTrackForTransitions = tracks.find((t) => t.kind === "video");

  return (
    <div className="tl-root" data-testid="timeline">
      <div className="tl-toolbar">
        <IconBtn icon="cursor" label="Select (V)" active={tool === "select"} onClick={() => set({ tool: "select" })} />
        <IconBtn icon="blade" label="Blade: click a clip to cut it (B)" active={tool === "blade"} onClick={() => set({ tool: "blade" })} data-testid="tool-blade" />
        <span className="tl-sep" />
        <IconBtn icon="undo" label="Undo (⌘Z)" disabled={!undoN} onClick={doUndo} data-testid="undo" />
        <IconBtn icon="redo" label="Redo (⇧⌘Z)" disabled={!redoN} onClick={doRedo} />
        <span className="tl-sep" />
        <IconBtn icon="split" label="Split at playhead (S)" onClick={splitAtPlayhead} data-testid="split" />
        <IconBtn icon="copy" label="Duplicate (⌘D)" disabled={!sel.length} onClick={dup} />
        <IconBtn icon="trash" label="Delete (⌫), ripple delete (⇧⌫)" disabled={!sel.length} onClick={() => del(ripple)} data-testid="delete" />
        <IconBtn icon="marker" label="Add marker (M)" onClick={() => apply((t) => addMarker(t, playhead))} />
        <span className="tl-sep" />
        <IconBtn icon="text" label="Add title at playhead (T)" onClick={addText} data-testid="add-title" />
        <IconBtn icon="brush" label="Add grade adjustment layer" onClick={() => addFx("grade")} />
        <IconBtn icon="film" label="Add letterbox" onClick={() => addFx("letterbox")} />
        <span className="tl-sep" />
        <IconBtn icon="magnet" label="Snapping (N)" active={snap} onClick={() => set({ snap: !snap })} />
        <IconBtn icon="ripple" label="Ripple edits (R)" active={ripple} onClick={() => set({ ripple: !ripple })} data-testid="ripple" />
        <IconBtn icon="fit" label="Close gaps on the main video track" onClick={() => videoTrackForTransitions && apply((t) => closeGaps(t, videoTrackForTransitions.id))} />
        <div style={{ flex: 1 }} />
        <select
          className="st-input"
          style={{ width: 110, height: 22 }}
          value=""
          onChange={(e) => {
            if (e.target.value) apply((t) => addTrack(t, e.target.value as TrackKind));
            e.target.value = "";
          }}
          title="Add a track"
        >
          <option value="">+ Track</option>
          <option value="video">Video</option>
          <option value="audio">Audio</option>
          <option value="music">Music</option>
          <option value="voiceover">Voiceover</option>
          <option value="text">Text</option>
          <option value="effects">Effects</option>
        </select>
        <IconBtn icon="zoomOut" label="Zoom out (-)" onClick={() => set({ zoom: Math.max(4, zoom / 1.4) })} />
        <IconBtn icon="zoomIn" label="Zoom in (+)" onClick={() => set({ zoom: Math.min(400, zoom * 1.4) })} />
        <IconBtn icon="expand" label="Zoom to fit" onClick={fit} />
      </div>
      <div className="tl-body">
        <div className="tl-heads" ref={headsRef}>
          <div style={{ height: 24, borderBottom: "1px solid var(--line)", display: "flex", alignItems: "center", padding: "0 8px", color: "var(--tx3)" }} className="st-mono">
            {timecode(playhead, tl.fps)}
          </div>
          {tracks.map((t) => (
            <div key={t.id} className="tl-head" style={{ height: LANE_H[t.kind] }}>
              <span style={{ flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }} title={`${t.name} (${t.kind})`}>
{t.name}
              </span>
              {t.kind !== "transitions" && (
                <>
                  {["audio", "music", "voiceover", "video"].includes(t.kind) && <IconBtn icon={t.muted ? "mute" : "speaker"} label={t.muted ? "Unmute" : "Mute"} active={t.muted} onClick={() => apply((x) => setTrack(x, t.id, { muted: !t.muted }))} />}
                  {["video", "text", "effects"].includes(t.kind) && <IconBtn icon={t.hidden ? "eyeOff" : "eye"} label={t.hidden ? "Show" : "Hide"} active={t.hidden} onClick={() => apply((x) => setTrack(x, t.id, { hidden: !t.hidden }))} />}
                  <IconBtn icon={t.locked ? "lock" : "unlock"} label={t.locked ? "Unlock" : "Lock"} active={t.locked} onClick={() => apply((x) => setTrack(x, t.id, { locked: !t.locked }))} />
                </>
              )}
            </div>
          ))}
        </div>
        <div
          className="tl-lanes"
          ref={lanesRef}
          onScroll={(e) => {
            if (headsRef.current) headsRef.current.scrollTop = (e.target as HTMLElement).scrollTop;
          }}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              set({ zoom: Math.min(400, Math.max(4, zoom * (e.deltaY > 0 ? 0.9 : 1.1))) });
            }
          }}
          onDragOver={onDragOver}
          onDragLeave={() => setDropHint(null)}
          onDrop={onDrop}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("tl-lane")) {
              select([]);
              setPlayhead(timeAt(e.clientX));
            }
          }}
        >
          <div style={{ width, position: "relative" }}>
            <div className="tl-ruler" onPointerDown={onRulerDown} onPointerMove={onRulerMove} onPointerUp={() => setScrubbing(false)} data-testid="ruler">
              {ticks.map((t) => (
                <div key={t} style={{ position: "absolute", left: t * zoom, top: 0, bottom: 0, borderLeft: "1px solid #2c2e33", paddingLeft: 3, fontSize: 9.5, color: "var(--tx3)" }} className="st-mono">
                  {Number.isInteger(t) && (step >= 1 || t % 1 === 0) ? (t >= 60 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : `${t}s`) : ""}
                </div>
              ))}
              {tl.markers.map((m) => (
                <div
                  key={m.id}
                  title={`${m.label || "Marker"} at ${m.t.toFixed(2)}s (double-click to remove)`}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    apply((t) => removeMarker(t, m.id));
                  }}
                  style={{ position: "absolute", left: m.t * zoom - 5, bottom: 0, width: 10, height: 10, background: m.color, clipPath: "polygon(0 0,100% 0,100% 60%,50% 100%,0 60%)", cursor: "pointer" }}
                />
              ))}
            </div>
            {tracks.map((t) => {
              const h = LANE_H[t.kind];
              if (t.kind === "transitions") {
                const vclips = videoTrackForTransitions ? (tl.clips.filter((c) => c.type === "media" && c.trackId === videoTrackForTransitions.id) as MediaClip[]).sort((a, b) => a.start - b.start) : [];
                return (
                  <div key={t.id} className="tl-lane" style={{ height: h }}>
                    {vclips.map((c, i) => {
                      const prev = vclips[i - 1];
                      if (!prev || Math.abs(clipEnd(prev) - c.start) > 0.05) return null;
                      if (c.transitionIn) {
                        const w = Math.max(14, c.transitionIn.duration * zoom);
                        return (
                          <div key={c.id} className="tl-tr" style={{ left: c.start * zoom - w / 2, width: w }} title={`${c.transitionIn.type.replace("_", " ")} ${c.transitionIn.duration}s, click to edit`} onClick={() => select([c.id])}>
                            {w > 40 ? c.transitionIn.type.replace("_", " ") : ""}
                          </div>
                        );
                      }
                      return (
                        <div key={c.id} className="tl-cutadd" style={{ left: c.start * zoom }} title="Cut. Click to add a 0.5s cross dissolve" onClick={() => apply((x) => setTransition(x, c.id, "crossfade", 0.5))} data-testid="add-transition">
                          +
                        </div>
                      );
                    })}
                  </div>
                );
              }
              const clips = tl.clips.filter((c) => ghost(c).trackId === t.id);
              return (
                <div key={t.id} className={`tl-lane ${t.locked ? "is-locked" : ""}`} style={{ height: h, opacity: t.hidden ? 0.45 : 1 }} data-track={t.id}>
                  {dropHint?.trackId === t.id && <div className="tl-snapline" style={{ left: dropHint.t * zoom }} />}
                  {clips.map((c) => {
                    const g = ghost(c);
                    const left = g.s * zoom;
                    const w = Math.max(3, (g.e - g.s) * zoom);
                    const a = c.type === "media" ? assetMap.get(c.assetId) : null;
                    const isSel = selection.includes(c.id);
                    const name = c.type === "media" ? (c.label || a?.name || "Clip") + (c.speed !== 1 ? ` · ${c.speed}×` : "") : c.type === "text" ? c.text : c.effect === "grade" ? "Grade" : c.effect === "letterbox" ? `Letterbox ${c.amount}:1` : "Blur";
                    const srcD = a?.media?.duration ?? 0;
                    const stripW = c.type === "media" && srcD ? (srcD / c.speed) * zoom : 0;
                    return (
                      <div
                        key={c.id}
                        className={`tl-clip ${isSel ? "is-sel" : ""}`}
                        style={{ left, width: w, background: COLORS[t.kind], cursor: tool === "blade" ? "crosshair" : undefined, opacity: drag?.clipId === c.id && drag.moved ? 0.85 : 1 }}
                        onPointerDown={(e) => onClipDown(e, c, "move")}
                        onPointerMove={onClipMove}
                        onPointerUp={onClipUp}
                        onDoubleClick={() => setPlayhead(c.start)}
                        data-clip={c.id}
                        title={`${name}\n${c.start.toFixed(2)}s → ${clipEnd(c).toFixed(2)}s (${clipDuration(c).toFixed(2)}s)`}
                      >
                        {c.type === "media" && t.kind === "video" && a?.urls.strip && <div className="tl-strip" style={{ backgroundImage: `url(${a.urls.strip})`, backgroundSize: `${stripW}px 100%`, backgroundPosition: `${(-c.in / c.speed) * zoom}px 0` }} />}
                        {c.type === "media" && t.kind !== "video" && a?.urls.peaks && <Wave url={a.urls.peaks} clip={c} width={w} height={h - 6} />}
                        {c.type === "media" && c.fadeIn > 0 && <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: c.fadeIn * zoom, background: "linear-gradient(90deg, rgba(0,0,0,.55), transparent)", pointerEvents: "none" }} />}
                        {c.type === "media" && c.fadeOut > 0 && <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: c.fadeOut * zoom, background: "linear-gradient(270deg, rgba(0,0,0,.55), transparent)", pointerEvents: "none" }} />}
                        <div className="tl-name">{name}</div>
                        {!t.locked && tool === "select" && (
                          <>
                            <div className="tl-edge" style={{ left: 0 }} onPointerDown={(e) => onClipDown(e, c, "trim-start")} onPointerMove={onClipMove} onPointerUp={onClipUp} />
                            <div className="tl-edge" style={{ right: 0 }} onPointerDown={(e) => onClipDown(e, c, "trim-end")} onPointerMove={onClipMove} onPointerUp={onClipUp} />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {drag?.snapAt != null && <div className="tl-snapline" style={{ left: drag.snapAt * zoom }} />}
            <div className="tl-playhead" style={{ left: playhead * zoom }} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Editor keyboard shortcuts (ignored while typing in a field). */
export function useEditorKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement)?.isContentEditable) return;
      const s = useStudio.getState();
      if (s.tab !== "edit" || !s.timeline) return;
      const tl: Timeline = s.timeline;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const sel = s.selection.map((id) => findClip(tl, id)).filter(Boolean) as Clip[];
      if (k === " ") {
        e.preventDefault();
        const d = timelineDuration(tl);
        if (!s.playing && s.playhead >= d - 0.01) s.setPlayhead(0);
        s.setPlaying(!s.playing);
      } else if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) s.doRedo();
        else s.doUndo();
      } else if (mod && k === "y") {
        e.preventDefault();
        s.doRedo();
      } else if (mod && k === "d") {
        e.preventDefault();
        if (sel.length) s.apply((t) => sel.reduce((acc, c) => duplicateClip(acc, c.id).timeline, t));
      } else if (k === "arrowleft") {
        e.preventDefault();
        s.setPlaying(false);
        s.setPlayhead(s.playhead - (e.shiftKey ? 1 : 1 / tl.fps));
      } else if (k === "arrowright") {
        e.preventDefault();
        s.setPlaying(false);
        s.setPlayhead(s.playhead + (e.shiftKey ? 1 : 1 / tl.fps));
      } else if (k === "home") s.setPlayhead(0);
      else if (k === "end") s.setPlayhead(timelineDuration(tl));
      else if (k === "delete" || k === "backspace") {
        if (!sel.length) return;
        e.preventDefault();
        const rip = e.shiftKey || s.ripple;
        s.apply((t) => sel.reduce((acc, c) => (findClip(acc, c.id) ? deleteClip(acc, c.id, { ripple: rip }) : acc), t));
        s.select([]);
      } else if (!mod && k === "s") {
        const ph = s.playhead;
        const targets = sel.length ? sel : tl.clips.filter((c) => !tl.tracks.find((t) => t.id === c.trackId)?.locked);
        const hits = targets.filter((c) => c.start < ph - 0.01 && clipEnd(c) > ph + 0.01);
        if (hits.length) s.apply((t) => hits.reduce((acc, c) => splitClip(acc, c.id, ph).timeline, t));
      } else if (!mod && k === "m") s.apply((t) => addMarker(t, s.playhead));
      else if (!mod && k === "b") s.set({ tool: "blade" });
      else if (!mod && k === "v") s.set({ tool: "select" });
      else if (!mod && k === "n") s.set({ snap: !s.snap });
      else if (!mod && k === "r") s.set({ ripple: !s.ripple });
      else if (!mod && (k === "=" || k === "+")) s.set({ zoom: Math.min(400, s.zoom * 1.4) });
      else if (!mod && k === "-") s.set({ zoom: Math.max(4, s.zoom / 1.4) });
      else if (!mod && k === "k") s.setPlaying(false);
      else if (!mod && k === "l") {
        s.set({ rate: s.playing && s.rate < 4 ? s.rate * 2 : 1 });
        s.setPlaying(true);
      } else if (!mod && k === "j") s.setPlayhead(s.playhead - 2);
      else if (k === "escape") {
        s.select([]);
        s.set({ tool: "select" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
