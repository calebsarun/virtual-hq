"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clamp, clipEnd, setAspect, timelineDuration } from "@/domain/studio/timeline";
import type { ColorAdjust, EffectClip, MediaClip, TextClip, Timeline } from "@/domain/studio/types";
import type { AssetV } from "./api";
import { useStudio } from "./store";
import { IconBtn, timecode } from "./ui";

/**
 * Program monitor. Plays the timeline itself (not a pre-render): every clip is a real <video>
 * element on its proxy file, kept in sync with a master clock. Gaps play as black, transitions,
 * grades, fades and text are drawn live. CSS grading is a close preview of the FFmpeg grade used
 * for export (labelled as such).
 */
export function cssFilter(c: ColorAdjust | undefined) {
  if (!c) return "";
  const parts: string[] = [];
  if (Math.abs(c.brightness) > 0.001) parts.push(`brightness(${(1 + c.brightness * 1.6).toFixed(3)})`);
  if (Math.abs(c.contrast - 1) > 0.001) parts.push(`contrast(${c.contrast.toFixed(3)})`);
  if (Math.abs(c.saturation - 1) > 0.001) parts.push(`saturate(${c.saturation.toFixed(3)})`);
  if (Math.abs(c.temperature) > 1) {
    const k = clamp(c.temperature / 2500, -1, 1);
    if (k > 0) parts.push(`sepia(${(k * 0.32).toFixed(3)})`, `saturate(${(1 + k * 0.15).toFixed(3)})`);
    else parts.push(`hue-rotate(${(k * -12).toFixed(1)}deg)`, `saturate(${(1 + k * 0.1).toFixed(3)})`, `brightness(${(1 + k * -0.02).toFixed(3)})`);
  }
  return parts.join(" ");
}

interface Layer {
  clip: MediaClip;
  ext: number; // visible past its end (outgoing crossfade/wipe)
  z: number;
  visual: boolean;
}

function layersFor(tl: Timeline): Layer[] {
  const out: Layer[] = [];
  tl.tracks.forEach((track, ti) => {
    if (!["video", "audio", "music", "voiceover"].includes(track.kind)) return;
    const clips = tl.clips.filter((c): c is MediaClip => c.type === "media" && c.trackId === track.id).sort((a, b) => a.start - b.start);
    clips.forEach((c, i) => {
      const next = clips[i + 1];
      let ext = 0;
      if (next?.transitionIn && ["crossfade", "wipe_left", "slide_up"].includes(next.transitionIn.type) && Math.abs(next.start - clipEnd(c)) < 0.05) ext = next.transitionIn.duration;
      out.push({ clip: c, ext, z: ti * 1000 + i, visual: track.kind === "video" && !track.hidden });
    });
  });
  return out;
}

function prevAdjacent(tl: Timeline, c: MediaClip) {
  return tl.clips.some((x) => x.type === "media" && x.trackId === c.trackId && x.id !== c.id && Math.abs(clipEnd(x) - c.start) < 0.05);
}

export function Monitor({ assets }: { assets: AssetV[] }) {
  const tl = useStudio((s) => s.timeline);
  const playhead = useStudio((s) => s.playhead);
  const playing = useStudio((s) => s.playing);
  const rate = useStudio((s) => s.rate);
  const compare = useStudio((s) => s.compare);
  const compareRef = useStudio((s) => s.compareRef);
  const bypass = useStudio((s) => s.bypassGrade);
  const preview = useStudio((s) => s.preview);
  const set = useStudio((s) => s.set);
  const apply = useStudio((s) => s.apply);
  const stageRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLVideoElement>());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  // fit the frame in the stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !tl) return;
    const fit = () => {
      const pad = 16;
      const W = el.clientWidth / (compare === "reference" ? 2 : 1) - pad * 2;
      const H = el.clientHeight - pad * 2;
      const a = tl.width / tl.height;
      const w = Math.max(10, Math.min(W, H * a));
      setBox({ w, h: w / a });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tl?.width, tl?.height, compare, tl]);

  const layers = useMemo(() => (tl ? layersFor(tl) : []), [tl]);
  const duration = tl ? timelineDuration(tl) : 0;
  // keep elements only for clips near the playhead (plus everything for short timelines)
  const mounted = layers.filter((l) => duration < 90 || (l.clip.start - 8 < playhead && clipEnd(l.clip) + l.ext + 3 > playhead));

  // master clock
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const s = useStudio.getState();
      const dt = ((now - last) / 1000) * s.rate;
      last = now;
      const d = s.timeline ? timelineDuration(s.timeline) : 0;
      const t = s.playhead + dt;
      if (t >= d) {
        s.setPlayhead(d);
        s.setPlaying(false);
        return;
      }
      useStudio.setState({ playhead: t });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // sync media elements to the clock
  useEffect(() => {
    if (!tl) return;
    const trackMap = new Map(tl.tracks.map((t) => [t.id, t]));
    for (const l of mounted) {
      const el = els.current.get(l.clip.id);
      if (!el) continue;
      const c = l.clip;
      const end = clipEnd(c) + l.ext;
      const active = playhead >= c.start - 0.001 && playhead < end;
      const desired = c.in + (playhead - c.start) * c.speed;
      const track = trackMap.get(c.trackId);
      if (active) {
        const local = playhead - c.start;
        const dur = clipEnd(c) - c.start;
        let gain = 1;
        if (c.fadeIn > 0 && local < c.fadeIn) gain *= local / c.fadeIn;
        if (c.fadeOut > 0 && local > dur - c.fadeOut) gain *= Math.max(0, (dur - local) / c.fadeOut);
        if (l.ext > 0 && local > dur) gain *= Math.max(0, 1 - (local - dur) / l.ext);
        const vol = c.volume * (track?.volume ?? 1) * gain;
        el.muted = Boolean(track?.muted) || vol <= 0.001;
        el.volume = clamp(vol, 0, 1);
        el.playbackRate = clamp(c.speed * rate, 0.0625, 16);
        if (playing) {
          if (Math.abs(el.currentTime - desired) > 0.3) el.currentTime = desired;
          if (el.paused) void el.play().catch(() => {});
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - desired) > 1 / 60) el.currentTime = desired;
        }
      } else {
        if (!el.paused) el.pause();
        if (c.start > playhead && c.start - playhead < 4 && Math.abs(el.currentTime - c.in) > 0.1) el.currentTime = c.in;
      }
    }
  }, [playhead, playing, rate, tl, mounted]);

  // before/after: draw the ungraded top layer on the left half
  useEffect(() => {
    if (compare !== "split" || !canvasRef.current) return;
    const cv = canvasRef.current;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const vis = mounted.filter((l) => l.visual && playhead >= l.clip.start && playhead < clipEnd(l.clip) + l.ext).sort((a, b) => b.z - a.z)[0];
    const el = vis ? els.current.get(vis.clip.id) : null;
    cv.width = Math.round(box.w);
    cv.height = Math.round(box.h);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, cv.width, cv.height);
    if (el && el.videoWidth) {
      const s = Math.max(cv.width / el.videoWidth, cv.height / el.videoHeight);
      const w = el.videoWidth * s;
      const h = el.videoHeight * s;
      try {
        ctx.drawImage(el, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
      } catch {
        /* not decodable yet */
      }
    }
  });

  if (!tl) return <div className="mon" />;

  const fx = tl.clips.filter((c): c is EffectClip => c.type === "effect" && playhead >= c.start && playhead < clipEnd(c) && !tl.tracks.find((t) => t.id === c.trackId)?.hidden);
  const frameFilter = bypass ? "" : fx.filter((e) => e.effect === "grade").map((e) => cssFilter(e.color)).join(" ") + fx.filter((e) => e.effect === "blur").map((e) => ` blur(${(e.amount * 12 * box.h) / 1080}px)`).join("");
  const letterbox = fx.find((e) => e.effect === "letterbox");
  const bar = letterbox ? Math.max(0, (box.h - Math.min(box.h, box.w / clamp(letterbox.amount, 1.5, 3))) / 2) : 0;
  const texts = tl.clips.filter((c): c is TextClip => c.type === "text" && playhead >= c.start && playhead < clipEnd(c) && !tl.tracks.find((t) => t.id === c.trackId)?.hidden);

  // dip overlays
  let dip = { o: 0, color: "#000" };
  for (const l of layers) {
    const c = l.clip;
    const tr = c.transitionIn;
    if (!l.visual || !tr || (tr.type !== "dip_black" && tr.type !== "dip_white") || !prevAdjacent(tl, c)) continue;
    const h = tr.duration / 2;
    const d = playhead - c.start;
    const o = d >= -h && d < 0 ? (d + h) / h : d >= 0 && d < h ? 1 - d / h : 0;
    if (o > dip.o) dip = { o, color: tr.type === "dip_black" ? "#000" : "#fff" };
  }

  const refAsset = compareRef ? assetMap.get(compareRef) : null;
  const references = assets.filter((a) => a.kind === "reference" && a.urls.play);

  return (
    <div className="mon" ref={rootRef}>
      <div className="mon-stage" ref={stageRef} onDoubleClick={() => rootRef.current?.requestFullscreen?.()}>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <div className="mon-frame" style={{ width: box.w, height: box.h }} data-testid="program-frame">
            <div style={{ position: "absolute", inset: 0, filter: frameFilter || undefined }}>
              {mounted.map((l) => {
                const c = l.clip;
                const a = assetMap.get(c.assetId);
                const src = a?.urls.play;
                const end = clipEnd(c) + l.ext;
                const active = playhead >= c.start - 0.001 && playhead < end;
                const local = playhead - c.start;
                const dur = clipEnd(c) - c.start;
                let opacity = active && l.visual ? 1 : 0;
                let transform = "";
                const tr = c.transitionIn;
                if (active && tr && prevAdjacent(tl, c) && local < tr.duration) {
                  const p = clamp(local / tr.duration, 0, 1);
                  if (tr.type === "crossfade") opacity *= p;
                  if (tr.type === "wipe_left") transform = `translateX(${(1 - p) * 100}%)`;
                  if (tr.type === "slide_up") transform = `translateY(${(1 - p) * 100}%)`;
                }
                if (c.fadeIn > 0 && local < c.fadeIn) opacity *= clamp(local / c.fadeIn, 0, 1);
                if (c.fadeOut > 0 && local > dur - c.fadeOut && local <= dur) opacity *= clamp((dur - local) / c.fadeOut, 0, 1);
                return (
                  <div key={c.id} style={{ position: "absolute", inset: 0, opacity, transform, zIndex: l.z, visibility: active && l.visual ? "visible" : "hidden" }}>
                    {src && (
                      <video
                        ref={(el) => {
                          if (el) els.current.set(c.id, el);
                          else els.current.delete(c.id);
                        }}
                        src={src}
                        preload="auto"
                        playsInline
                        crossOrigin="anonymous"
                        style={{ filter: bypass ? undefined : cssFilter(c.color) || undefined }}
                        data-clip={c.id}
                      />
                    )}
                    {!bypass && c.color.vignette > 0.01 && <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at center, transparent ${Math.round(70 - c.color.vignette * 35)}%, rgba(0,0,0,${(0.35 + c.color.vignette * 0.5).toFixed(2)}) 100%)` }} />}
                  </div>
                );
              })}
            </div>
            {dip.o > 0 && <div style={{ position: "absolute", inset: 0, background: dip.color, opacity: dip.o, zIndex: 90000 }} />}
            {bar > 0 && (
              <>
                <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: bar, background: "#000", zIndex: 90001 }} />
                <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: bar, background: "#000", zIndex: 90001 }} />
              </>
            )}
            {texts.map((t) => {
              const local = playhead - t.start;
              let o = 1;
              if (t.fadeIn > 0 && local < t.fadeIn) o = local / t.fadeIn;
              if (t.fadeOut > 0 && local > t.duration - t.fadeOut) o = Math.min(o, (t.duration - local) / t.fadeOut);
              const size = (t.size / 100) * box.h;
              const pos: React.CSSProperties =
                t.position === "top" ? { top: "8%" } : t.position === "bottom" ? { bottom: "10%" } : t.position === "lower_third" ? { bottom: "18%", textAlign: "left" } : { top: "50%", transform: "translateY(-50%)" };
              return (
                <div key={t.id} className="mon-text" style={{ ...pos, zIndex: 90002, opacity: o, fontSize: size, fontWeight: t.weight === "bold" ? 700 : 400, color: t.color, textShadow: t.background ? "none" : "0 1px 3px rgba(0,0,0,.7)" }}>
                  <span style={t.background ? { background: "rgba(0,0,0,.6)", padding: `${size * 0.12}px ${size * 0.3}px`, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" } : undefined}>{t.text}</span>
                </div>
              );
            })}
            {compare === "split" && (
              <>
                <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", clipPath: "inset(0 50% 0 0)", zIndex: 90003 }} />
                <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: 1, background: "rgba(255,255,255,.6)", zIndex: 90004 }} />
                <span className="st-badge st-badge-muted" style={{ position: "absolute", left: 6, top: 6, zIndex: 90005 }}>
                  BEFORE (ungraded)
                </span>
                <span className="st-badge st-badge-accent" style={{ position: "absolute", right: 6, top: 6, zIndex: 90005 }}>
                  AFTER
                </span>
              </>
            )}
            {!tl.clips.length && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--tx3)", fontSize: 12, textAlign: "center", padding: 20 }}>Drag footage from the media pool onto the timeline,<br />or ask the director to build a first edit.</div>}
          </div>
          {compare === "reference" && (
            <div style={{ width: box.w, display: "flex", flexDirection: "column", gap: 6 }}>
              <select className="st-input" value={compareRef ?? ""} onChange={(e) => set({ compareRef: e.target.value || null })}>
                <option value="">Choose a reference…</option>
                {references.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <div className="mon-frame" style={{ width: box.w, height: box.h }}>
                {refAsset?.urls.play ? <video src={refAsset.urls.play} controls playsInline style={{ objectFit: "contain" }} /> : <div style={{ display: "grid", placeItems: "center", height: "100%", color: "var(--tx3)" }}>{references.length ? "Pick a reference to compare" : "No processed references in this project"}</div>}
              </div>
            </div>
          )}
        </div>
        {preview && (
          <div style={{ position: "absolute", top: 8, left: "50%", transform: "translateX(-50%)", zIndex: 5 }}>
            <span className="st-badge st-badge-accent">PREVIEWING: {preview.label}</span>
          </div>
        )}
      </div>
      <div className="mon-bar">
        <IconBtn icon="toStart" label="Go to start (Home)" onClick={() => useStudio.getState().setPlayhead(0)} />
        <IconBtn icon="stepBack" label="Back one frame (←)" onClick={() => useStudio.getState().setPlayhead(playhead - 1 / tl.fps)} />
        <IconBtn icon={playing ? "pause" : "play"} label={playing ? "Pause (Space)" : "Play (Space)"} onClick={() => togglePlay()} data-testid="play" />
        <IconBtn icon="stepFwd" label="Forward one frame (→)" onClick={() => useStudio.getState().setPlayhead(playhead + 1 / tl.fps)} />
        <IconBtn icon="toEnd" label="Go to end (End)" onClick={() => useStudio.getState().setPlayhead(duration)} />
        <span className="mon-tc st-mono" data-testid="timecode">
          {timecode(playhead, tl.fps)}
        </span>
        <span className="st-mono" style={{ color: "var(--tx3)" }}>
          / {timecode(duration, tl.fps)}
        </span>
        <div style={{ flex: 1 }} />
        <select className="st-input" style={{ width: 70 }} value={rate} onChange={(e) => set({ rate: Number(e.target.value) })} title="Playback speed">
          {[0.25, 0.5, 1, 1.5, 2].map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </select>
        <select
          className="st-input"
          style={{ width: 92 }}
          value={["9:16", "16:9", "1:1", "4:5", "2.39:1"].includes(tl.aspectLabel) ? tl.aspectLabel : "custom"}
          onChange={(e) => {
            if (e.target.value === "custom") {
              const v = prompt("Custom frame size, e.g. 1440x1800", `${tl.width}x${tl.height}`);
              const m = v && /^(\d+)\s*[x×]\s*(\d+)$/.exec(v.trim());
              if (m) apply((t) => setAspect(t, `${m[1]}x${m[2]}`, { width: Number(m[1]), height: Number(m[2]) }));
            } else apply((t) => setAspect(t, e.target.value));
          }}
          title="Aspect ratio"
          data-testid="aspect"
        >
          <option value="9:16">9:16</option>
          <option value="16:9">16:9</option>
          <option value="1:1">1:1</option>
          <option value="4:5">4:5</option>
          <option value="2.39:1">2.39:1</option>
          <option value="custom">Custom…</option>
        </select>
        <span className="st-mono" style={{ color: "var(--tx3)", fontSize: 11, padding: "0 6px" }} title="Output resolution">
          {tl.width}×{tl.height} · {tl.fps}fps
        </span>
        <select className="st-input" style={{ width: 118 }} value={compare} onChange={(e) => set({ compare: e.target.value as "off" | "split" | "reference" })} title="Compare">
          <option value="off">No compare</option>
          <option value="split">Before / after</option>
          <option value="reference">Vs reference</option>
        </select>
        <IconBtn icon="brush" label="Bypass grade (A/B)" active={bypass} onClick={() => set({ bypassGrade: !bypass })} />
        <IconBtn icon="expand" label="Fullscreen" onClick={() => rootRef.current?.requestFullscreen?.()} />
      </div>
    </div>
  );
}

export function togglePlay() {
  const s = useStudio.getState();
  if (!s.timeline) return;
  const d = timelineDuration(s.timeline);
  if (!s.playing && s.playhead >= d - 0.01) s.setPlayhead(0);
  s.setPlaying(!s.playing);
}
