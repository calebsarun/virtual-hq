/**
 * Rules-based first pass ("Auto-assemble"). Deterministic and explainable: it scores windows of
 * real footage using measured metrics (sharpness, exposure, motion, silence, repeats) plus the AI
 * footage report when one exists, then cuts to the style's rhythm. It is labelled as a rules edit
 * in the UI, never as an AI edit.
 */
import { addMediaClip, addTextClip, emptyTimeline, setTransition, timelineDuration } from "./timeline";
import type { Asset, FootageClipReport, MediaMetrics, StyleBody, Timeline } from "./types";

export interface AssembleSource {
  asset: Asset;
  metrics: MediaMetrics | null;
  report: FootageClipReport | null;
}

export interface AssembleOptions {
  targetDuration: number;
  aspect: string;
  style: StyleBody | null;
  music?: Asset | null;
  title?: string | null;
}

export interface Candidate {
  assetId: string;
  start: number;
  end: number;
  score: number;
  reasons: string[];
  hash: string;
}

function hammingHex(a: string, b: string) {
  if (!a || !b) return 64;
  let n = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      n += x & 1;
      x >>= 1;
    }
  }
  return n;
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

export function scoreWindows(src: AssembleSource, windowLen: number): Candidate[] {
  const m = src.metrics;
  const dur = src.asset.media?.duration ?? 0;
  if (!m || dur < 0.3) return [];
  const out: Candidate[] = [];
  const scenes = m.scenes.length ? m.scenes : [{ start: 0, end: dur, score: 1 }];
  for (const sc of scenes) {
    const len = sc.end - sc.start;
    if (len < Math.min(0.4, windowLen)) continue;
    const w = Math.min(windowLen, len);
    // a window per scene, stepping through long scenes
    for (let s = sc.start + Math.min(0.15, len * 0.1); s + w <= sc.end + 1e-6; s += Math.max(w, 1.5)) {
      const win = { start: s, end: Math.min(sc.end, s + w) };
      const secs = m.perSecond.filter((p) => p.t + 1 > win.start && p.t < win.end);
      const avg = (f: (p: MediaMetrics["perSecond"][number]) => number | null) => {
        const v = secs.map(f).filter((x): x is number => x != null);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const reasons: string[] = [];
      let score = 0.5;
      const sharp = avg((p) => p.sharpness);
      if (sharp != null) {
        score += (sharp - 0.5) * 0.8;
        if (sharp > 0.7) reasons.push("sharp");
        if (sharp < 0.35) reasons.push("soft focus");
      }
      const bright = avg((p) => p.brightness);
      if (bright != null) {
        const exposure = 1 - Math.min(1, Math.abs(bright - 0.45) / 0.4);
        score += (exposure - 0.5) * 0.5;
        if (bright < 0.08) reasons.push("very dark");
        if (bright > 0.9) reasons.push("blown out");
      }
      const motion = avg((p) => p.motion);
      if (motion != null) {
        // some movement reads as alive; violent shake is penalised
        score += motion > 0.02 && motion < 0.5 ? 0.12 : motion >= 0.7 ? -0.15 : 0;
        if (motion >= 0.7) reasons.push("shaky");
      }
      if (m.audio.present && m.audio.silences.some((x) => x.start <= win.start && x.end >= win.end)) {
        score -= 0.05;
        reasons.push("silent");
      }
      const r = src.report;
      if (r) {
        if (r.usefulMoments.some((u) => overlaps(u, win))) {
          score += 0.3;
          reasons.push("AI: useful moment");
        }
        if (r.unusableMoments.some((u) => overlaps(u, win))) {
          score -= 0.6;
          reasons.push("AI: unusable");
        }
        if (r.brollCandidates.some((u) => overlaps(u, win))) score += 0.1;
        score += { excellent: 0.15, good: 0.08, usable: 0, poor: -0.2 }[r.quality] ?? 0;
      }
      const near = m.frameHashes.reduce<{ t: number; hash: string } | null>((best, h) => (!best || Math.abs(h.t - (win.start + win.end) / 2) < Math.abs(best.t - (win.start + win.end) / 2) ? h : best), null);
      out.push({ assetId: src.asset.id, start: round(win.start), end: round(win.end), score: round(score), reasons, hash: near?.hash ?? "" });
    }
  }
  return out;
}

export function autoAssemble(sources: AssembleSource[], opts: AssembleOptions): { timeline: Timeline; decisions: string[] } {
  const style = opts.style;
  const asl = Math.max(0.3, style?.editing.averageShotLength ?? 2.5);
  const windowLen = Math.max(0.5, asl);
  const decisions: string[] = [];
  let tl = emptyTimeline(opts.aspect);
  tl = { ...tl, styleId: null };
  const all = sources.flatMap((s) => scoreWindows(s, windowLen));
  if (!all.length) return { timeline: tl, decisions: ["No analysed footage to assemble. Upload footage and wait for it to finish processing."] };

  // drop repeats: near-identical frames from different windows (same shot recorded twice)
  const ranked = [...all].sort((a, b) => b.score - a.score);
  const picked: Candidate[] = [];
  let total = 0;
  for (const c of ranked) {
    if (c.score < 0.2) continue;
    if (picked.some((p) => p.assetId === c.assetId && overlaps(p, c))) continue;
    // the same picture in a different file = the same shot uploaded or recorded twice
    if (c.hash && picked.some((p) => p.assetId !== c.assetId && p.hash && hammingHex(p.hash, c.hash) <= 5)) {
      decisions.push(`Skipped ${c.start.toFixed(1)}s in a clip: it repeats a shot already used.`);
      continue;
    }
    picked.push(c);
    total += c.end - c.start;
    if (total >= opts.targetDuration) break;
  }

  // opening: AI opening candidate if any, else the best-scoring window
  const opening = (() => {
    for (const s of sources) {
      const o = s.report?.openingCandidate;
      if (o) {
        const match = picked.find((p) => p.assetId === s.asset.id && overlaps(p, o));
        if (match) return match;
      }
    }
    return [...picked].sort((a, b) => b.score - a.score)[0];
  })();
  const closing = (() => {
    for (const s of sources) {
      const o = s.report?.closingCandidate;
      if (o) {
        const match = picked.find((p) => p !== opening && p.assetId === s.asset.id && overlaps(p, o));
        if (match) return match;
      }
    }
    return null;
  })();
  const order = new Map(sources.map((s, i) => [s.asset.id, i]));
  const middle = picked.filter((p) => p !== opening && p !== closing).sort((a, b) => (order.get(a.assetId)! - order.get(b.assetId)!) || a.start - b.start);
  const sequence = [opening, ...middle, ...(closing ? [closing] : [])].filter(Boolean) as Candidate[];

  const transition = style?.editing.transition ?? "cut";
  const color = style?.editing.colorPreset;
  let t = 0;
  sequence.forEach((c, i) => {
    const remaining = opts.targetDuration - t;
    if (remaining < 0.25) return;
    const len = Math.min(c.end - c.start, remaining);
    const r = addMediaClip(tl, { assetId: c.assetId, trackId: "V1", start: t, in: c.start, out: c.start + len, color, note: `Score ${c.score.toFixed(2)}${c.reasons.length ? ` (${c.reasons.join(", ")})` : ""}` });
    tl = r.timeline;
    if (i > 0 && transition !== "cut") tl = setTransition(tl, r.clip.id, transition, Math.min(0.6, len / 3));
    t += len;
  });
  decisions.unshift(
    `Opened on the strongest window (score ${opening?.score.toFixed(2)}).`,
    `Cut ${sequence.length} shots to the ${style ? `"${style.name}"` : "default"} rhythm (about ${asl.toFixed(1)} s a shot), transitions: ${transition}.`,
  );
  if (color) decisions.push("Applied the style's colour preset to every clip.");
  if (opts.music?.media) {
    const dur = timelineDuration(tl);
    const r = addMediaClip(tl, { assetId: opts.music.id, trackId: "M1", start: 0, in: 0, out: Math.min(opts.music.media.duration, dur), volume: 0.7 });
    tl = r.timeline;
    tl = { ...tl, clips: tl.clips.map((c) => (c.id === r.clip.id && c.type === "media" ? { ...c, fadeOut: Math.min(1.5, dur / 4) } : c)) };
    decisions.push(`Placed "${opts.music.name}" on the music track at 70% with a fade-out.`);
  }
  if (opts.title) {
    tl = addTextClip(tl, { text: opts.title, start: 0.2, duration: Math.min(2.5, Math.max(1, timelineDuration(tl) / 4)), role: "title", position: "center" }).timeline;
    decisions.push("Added the project title over the opening.");
  }
  return { timeline: tl, decisions };
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}
