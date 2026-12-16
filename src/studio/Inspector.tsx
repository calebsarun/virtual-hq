"use client";

import { useState } from "react";
import { clipDuration, clipEnd, findClip, setTransition, trimClip, updateClip } from "@/domain/studio/timeline";
import { NEUTRAL_COLOR, type ColorAdjust, type EffectClip, type MediaClip, type TextClip, type TransitionType } from "@/domain/studio/types";
import { post, type AssetV } from "./api";
import { useStudio } from "./store";
import { Badge, Btn, NumField, PanelHead, Slider, ago } from "./ui";

function ColorControls({ color, onChange }: { color: ColorAdjust; onChange: (c: Partial<ColorAdjust>) => void }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <Slider label="Exposure" value={color.brightness} min={-0.5} max={0.5} onChange={(v) => onChange({ brightness: v })} format={(v) => (v >= 0 ? "+" : "") + v.toFixed(2)} />
      <Slider label="Contrast" value={color.contrast} min={0.5} max={1.8} onChange={(v) => onChange({ contrast: v })} />
      <Slider label="Saturation" value={color.saturation} min={0} max={2} onChange={(v) => onChange({ saturation: v })} />
      <Slider label="Temperature" value={color.temperature} min={-3000} max={3000} step={50} onChange={(v) => onChange({ temperature: v })} format={(v) => `${v > 0 ? "+" : ""}${Math.round(v)}K`} />
      <Slider label="Vignette" value={color.vignette} min={0} max={1} onChange={(v) => onChange({ vignette: v })} />
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Btn kind="ghost" onClick={() => onChange(NEUTRAL_COLOR)}>
          Reset grade
        </Btn>
      </div>
    </div>
  );
}

export function Inspector({ assets }: { assets: AssetV[] }) {
  const tl = useStudio((s) => s.timeline);
  const selection = useStudio((s) => s.selection);
  const apply = useStudio((s) => s.apply);
  if (!tl) return null;
  const clip = selection.length === 1 ? findClip(tl, selection[0]) : undefined;
  if (selection.length > 1)
    return (
      <div className="st-section">
        <div className="st-label">{selection.length} clips selected</div>
        <p style={{ color: "var(--tx3)", marginTop: 6 }}>Drag to move them together, or press Delete. Select a single clip to edit its settings.</p>
      </div>
    );
  if (!clip) return <ProjectInspector />;
  const up = (p: Parameters<typeof updateClip>[2]) => apply((t) => updateClip(t, clip.id, p));
  return (
    <div style={{ display: "grid" }} data-testid="inspector">
      <div className="st-section" style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Badge tone="accent">{clip.type === "media" ? "Clip" : clip.type === "text" ? "Text" : "Adjustment"}</Badge>
          <span style={{ color: "var(--tx3)" }}>{clip.trackId}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <NumField label="Start" value={clip.start} suffix="s" onChange={(v) => apply((t) => updateClip(t, clip.id, { start: Math.max(0, v) }))} />
          <NumField
            label="Duration"
            value={clipDuration(clip)}
            suffix="s"
            onChange={(v) => {
              const a = clip.type === "media" ? assets.find((x) => x.id === clip.assetId) : null;
              apply((t) => trimClip(t, clip.id, "end", clip.start + Math.max(0.05, v), { sourceDuration: a?.media?.duration }));
            }}
          />
        </div>
      </div>
      {clip.type === "media" && <MediaInspector clip={clip} asset={assets.find((a) => a.id === clip.assetId)} up={up} />}
      {clip.type === "text" && <TextInspector clip={clip} up={up} />}
      {clip.type === "effect" && <EffectInspector clip={clip} up={up} />}
    </div>
  );
}

function MediaInspector({ clip, asset, up }: { clip: MediaClip; asset?: AssetV; up: (p: Parameters<typeof updateClip>[2]) => void }) {
  const apply = useStudio((s) => s.apply);
  const isVideo = clip.trackId.startsWith("V");
  return (
    <>
      <div className="st-section">
        <dl className="st-kv">
          <dt>Source</dt>
          <dd>{asset?.name ?? "Missing file"}</dd>
          <dt>Source range</dt>
          <dd className="st-mono">
            {clip.in.toFixed(2)}s → {clip.out.toFixed(2)}s
          </dd>
          <dt>On timeline</dt>
          <dd className="st-mono">
            {clip.start.toFixed(2)}s → {clipEnd(clip).toFixed(2)}s
          </dd>
          {asset?.media && (
            <>
              <dt>File</dt>
              <dd>
                {asset.media.width}×{asset.media.height} · {asset.media.fps}fps · {asset.media.videoCodec ?? "audio"}
              </dd>
            </>
          )}
        </dl>
        <p style={{ color: "var(--tx3)", marginTop: 8, fontSize: 11 }}>Edits never touch the original file. The original stays read-only in storage.</p>
      </div>
      <div className="st-section" style={{ display: "grid", gap: 8 }}>
        <div className="st-label">Speed and audio</div>
        <Slider label="Speed" value={clip.speed} min={0.25} max={4} step={0.05} onChange={(v) => up({ speed: v })} format={(v) => `${v.toFixed(2)}×`} />
        <Slider label="Volume" value={clip.volume} min={0} max={2} onChange={(v) => up({ volume: v })} format={(v) => `${Math.round(v * 100)}%`} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <NumField label="Fade in" value={clip.fadeIn} suffix="s" step={0.1} onChange={(v) => up({ fadeIn: Math.max(0, v) })} />
          <NumField label="Fade out" value={clip.fadeOut} suffix="s" step={0.1} onChange={(v) => up({ fadeOut: Math.max(0, v) })} />
        </div>
      </div>
      {isVideo && (
        <div className="st-section" style={{ display: "grid", gap: 8 }}>
          <div className="st-label">Transition into this clip</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 90px", gap: 6 }}>
            <select className="st-input" value={clip.transitionIn?.type ?? "cut"} onChange={(e) => apply((t) => setTransition(t, clip.id, e.target.value as TransitionType, clip.transitionIn?.duration ?? 0.5))} data-testid="transition-type">
              <option value="cut">Cut</option>
              <option value="crossfade">Cross dissolve</option>
              <option value="dip_black">Dip to black</option>
              <option value="dip_white">Dip to white</option>
              <option value="wipe_left">Wipe left</option>
              <option value="slide_up">Slide up</option>
            </select>
            <NumField label="" value={clip.transitionIn?.duration ?? 0} step={0.1} suffix="s" onChange={(v) => clip.transitionIn && apply((t) => setTransition(t, clip.id, clip.transitionIn!.type, Math.max(0.1, Math.min(2, v))))} />
          </div>
        </div>
      )}
      {isVideo && (
        <div className="st-section">
          <div className="st-label" style={{ marginBottom: 6 }}>
            Clip grade
          </div>
          <ColorControls color={clip.color} onChange={(c) => up({ color: c })} />
        </div>
      )}
      <div className="st-section" style={{ display: "grid", gap: 6 }}>
        <div className="st-label">Note</div>
        <textarea className="st-input" rows={2} value={clip.note ?? ""} placeholder="Why this shot is here" onChange={(e) => up({ note: e.target.value })} />
      </div>
    </>
  );
}

function TextInspector({ clip, up }: { clip: TextClip; up: (p: Parameters<typeof updateClip>[2]) => void }) {
  return (
    <div className="st-section" style={{ display: "grid", gap: 8 }}>
      <textarea className="st-input" rows={3} value={clip.text} onChange={(e) => up({ text: e.target.value })} data-testid="text-input" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <select className="st-input" value={clip.role} onChange={(e) => up({ role: e.target.value as TextClip["role"] })}>
          <option value="title">Title</option>
          <option value="subtitle">Subtitle</option>
          <option value="caption">Caption</option>
        </select>
        <select className="st-input" value={clip.position} onChange={(e) => up({ position: e.target.value as TextClip["position"] })}>
          <option value="top">Top</option>
          <option value="center">Center</option>
          <option value="lower_third">Lower third</option>
          <option value="bottom">Bottom</option>
        </select>
      </div>
      <Slider label="Size" value={clip.size} min={2} max={16} step={0.1} onChange={(v) => up({ size: v })} format={(v) => `${v.toFixed(1)}%`} />
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="color" value={clip.color} onChange={(e) => up({ color: e.target.value })} style={{ width: 36, height: 24, background: "none", border: "1px solid var(--line2)" }} title="Text colour" />
        <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" checked={clip.weight === "bold"} onChange={(e) => up({ weight: e.target.checked ? "bold" : "regular" })} /> Bold
        </label>
        <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" checked={clip.background} onChange={(e) => up({ background: e.target.checked })} /> Box
        </label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <NumField label="Fade in" value={clip.fadeIn} suffix="s" step={0.1} onChange={(v) => up({ fadeIn: Math.max(0, v) })} />
        <NumField label="Fade out" value={clip.fadeOut} suffix="s" step={0.1} onChange={(v) => up({ fadeOut: Math.max(0, v) })} />
      </div>
    </div>
  );
}

function EffectInspector({ clip, up }: { clip: EffectClip; up: (p: Parameters<typeof updateClip>[2]) => void }) {
  return (
    <div className="st-section" style={{ display: "grid", gap: 8 }}>
      <select className="st-input" value={clip.effect} onChange={(e) => up({ effect: e.target.value as EffectClip["effect"], amount: e.target.value === "letterbox" ? 2.39 : 0.5 })}>
        <option value="grade">Grade (adjustment layer)</option>
        <option value="letterbox">Letterbox</option>
        <option value="blur">Blur</option>
      </select>
      {clip.effect === "grade" && <ColorControls color={clip.color} onChange={(c) => up({ color: c })} />}
      {clip.effect === "letterbox" && <Slider label="Ratio" value={clip.amount} min={1.5} max={2.76} onChange={(v) => up({ amount: v })} format={(v) => `${v.toFixed(2)}:1`} />}
      {clip.effect === "blur" && <Slider label="Strength" value={clip.amount} min={0.05} max={1} onChange={(v) => up({ amount: v })} />}
      <p style={{ color: "var(--tx3)", fontSize: 11 }}>Applies to everything underneath for its length. The preview is a close match; the export uses FFmpeg filters.</p>
    </div>
  );
}

function ProjectInspector() {
  const bundle = useStudio((s) => s.bundle);
  const state = useStudio((s) => s.state);
  const refreshProject = useStudio((s) => s.refreshProject);
  const flash = useStudio((s) => s.flash);
  const enterPreview = useStudio((s) => s.enterPreview);
  const [label, setLabel] = useState("");
  if (!bundle || !state) return null;
  const p = bundle.project;
  const style = state.styles.find((s) => s.id === p.styleId);
  return (
    <div>
      <div className="st-section" style={{ display: "grid", gap: 6 }}>
        <div className="st-label">Project</div>
        <div style={{ fontSize: 14, color: "var(--tx)" }}>{p.name}</div>
        <dl className="st-kv">
          <dt>Style</dt>
          <dd>{style ? style.body.name : "None"}</dd>
          <dt>Created</dt>
          <dd>{new Date(p.createdAt).toLocaleString()}</dd>
        </dl>
        <p style={{ color: "var(--tx3)", fontSize: 11 }}>Select a clip to edit it. Every change saves automatically.</p>
      </div>
      <PanelHead title="Versions" />
      <div className="st-section" style={{ display: "grid", gap: 6 }}>
        <div style={{ display: "flex", gap: 6 }}>
          <input className="st-input" placeholder="Name this version" value={label} onChange={(e) => setLabel(e.target.value)} />
          <Btn
            onClick={async () => {
              await useStudio.getState().set({});
              const { flushSave } = await import("./store");
              await flushSave();
              await post(`/api/studio/projects/${p.id}/versions`, { label });
              setLabel("");
              flash("Version saved");
              void refreshProject();
            }}
          >
            Save
          </Btn>
        </div>
        {bundle.versions.slice(0, 30).map((v) => (
          <div key={v.id} className="st-row" style={{ padding: "4px 6px" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: "var(--tx)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                v{v.number} {v.label}
              </div>
              <div style={{ color: "var(--tx3)", fontSize: 10.5 }}>
                {v.source.replace("_", " ")} · {v.status} · {ago(v.createdAt)}
              </div>
            </div>
            <Btn
              kind="ghost"
              onClick={async () => {
                const r = await fetch(`/api/studio/versions/${v.id}`).then((x) => x.json());
                enterPreview({ versionId: v.id, label: `v${v.number} ${v.label}`, timeline: r.timeline });
              }}
            >
              View
            </Btn>
          </div>
        ))}
      </div>
    </div>
  );
}
