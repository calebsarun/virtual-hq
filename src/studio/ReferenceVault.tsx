"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Analysis, FootageClipReport, ReferenceAnalysis } from "@/domain/studio/types";
import { get, patch, post, put, type AssetDetail, type AssetV } from "./api";
import { statusText, UploadDialog } from "./Library";
import { useStudio } from "./store";
import { Badge, Btn, Empty, Icon, IconBtn, PanelHead, Spinner, ago, bytes, secs } from "./ui";

export const ANALYSIS_FIELDS: { key: keyof ReferenceAnalysis; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "camera", label: "Camera movement" },
  { key: "lensAndFraming", label: "Lens and framing" },
  { key: "lighting", label: "Lighting" },
  { key: "colorGrade", label: "Colour grade" },
  { key: "motion", label: "Subject and visual motion" },
  { key: "editingRhythm", label: "Editing rhythm" },
  { key: "transitions", label: "Transitions" },
  { key: "audio", label: "Music, sound design and voice" },
  { key: "emotionalTone", label: "Emotional tone" },
  { key: "storyStructure", label: "Story structure" },
  { key: "productionStyle", label: "Production style" },
  { key: "generationRecommendations", label: "Recommendations for recreating it" },
  { key: "blueprint", label: "Production blueprint" },
  { key: "confidenceNotes", label: "What the model could not tell" },
];
const FOOTAGE_FIELDS: { key: keyof FootageClipReport; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "cameraMovement", label: "Camera movement" },
  { key: "lighting", label: "Lighting" },
  { key: "composition", label: "Composition" },
  { key: "focusQuality", label: "Focus and sharpness" },
  { key: "audioQuality", label: "Audio" },
  { key: "suggestedUsage", label: "Suggested use" },
  { key: "suggestedStyle", label: "Suggested style" },
];
const ASPECTS = ["camera movement", "lens and framing", "lighting", "colour grade", "subject motion", "editing rhythm", "transitions", "music and sound", "emotional tone", "story structure", "production style"];

export function useAssetDetail(id: string | null) {
  const [d, setD] = useState<AssetDetail | null>(null);
  const load = useCallback(async () => {
    if (!id) return setD(null);
    try {
      setD(await get<AssetDetail>(`/api/studio/assets/${id}`));
    } catch {
      setD(null);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  // poll while something is happening
  useEffect(() => {
    if (!d) return;
    const busy = d.asset.status === "processing" || d.asset.status === "uploading" || d.asset.analysisStatus === "queued" || d.asset.analysisStatus === "analyzing" || d.asset.analysisStatus === "metrics";
    if (!busy) return;
    const t = setInterval(() => void load(), 2500);
    return () => clearInterval(t);
  }, [d, load]);
  return { d, reload: load };
}

export function AssetMeta({ a }: { a: AssetV }) {
  const m = a.media;
  return (
    <dl className="st-kv">
      <dt>Status</dt>
      <dd>
        {statusText(a)}
        {a.error ? ` · ${a.error}` : ""}
      </dd>
      {a.sourceUrl && (
        <>
          <dt>Source</dt>
          <dd>
            <a href={a.sourceUrl} target="_blank" rel="noreferrer" style={{ color: "var(--acc)" }}>
              {a.sourceUrl}
            </a>
          </dd>
        </>
      )}
      <dt>Platform</dt>
      <dd>{a.platform}</dd>
      <dt>Added</dt>
      <dd>{new Date(a.createdAt).toLocaleString()}</dd>
      {m && (
        <>
          <dt>Duration</dt>
          <dd>{secs(m.duration)}</dd>
          <dt>Aspect</dt>
          <dd>{m.hasVideo ? m.aspectLabel : "audio only"}</dd>
          <dt>Resolution</dt>
          <dd>{m.hasVideo ? `${m.width}×${m.height} · ${m.fps}fps` : "–"}</dd>
          <dt>Codecs</dt>
          <dd>
            {m.videoCodec ?? "–"} / {m.audioCodec ?? "no audio"}
          </dd>
          <dt>Size</dt>
          <dd>{bytes(m.sizeBytes)}</dd>
        </>
      )}
      <dt>AI analysis</dt>
      <dd>{{ none: "Not started", queued: "Queued", metrics: "Measuring", analyzing: "Analysing", done: "Done", failed: "Failed", needs_ai_key: "Measured only (AI not connected)" }[a.analysisStatus] ?? a.analysisStatus}</dd>
    </dl>
  );
}

function TagEditor({ a, onSaved }: { a: AssetV; onSaved: () => void }) {
  const [desc, setDesc] = useState(a.description);
  const [tags, setTags] = useState(a.tags.join(", "));
  useEffect(() => {
    setDesc(a.description);
    setTags(a.tags.join(", "));
  }, [a.id, a.description, a.tags]);
  const dirty = desc !== a.description || tags !== a.tags.join(", ");
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <textarea className="st-input" rows={2} placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
      <input className="st-input" placeholder="Tags, comma separated" value={tags} onChange={(e) => setTags(e.target.value)} />
      {dirty && (
        <Btn
          onClick={async () => {
            await patch(`/api/studio/assets/${a.id}`, { description: desc, tags: tags.split(",").map((t) => t.trim()).filter(Boolean) });
            onSaved();
          }}
        >
          Save details
        </Btn>
      )}
    </div>
  );
}

export function CollectionPicker({ itemId, current, kind, onChange }: { itemId: string; current: string[]; kind: "references" | "footage" | "styles"; onChange: () => void }) {
  const state = useStudio((s) => s.state);
  const [adding, setAdding] = useState("");
  const cols = (state?.collections ?? []).filter((c) => c.kind === kind || c.kind === "general");
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
      {cols.map((c) => {
        const on = current.includes(c.id);
        return (
          <button
            key={c.id}
            type="button"
            className={`st-badge ${on ? "st-badge-accent" : "st-badge-muted"}`}
            style={{ cursor: "pointer", border: "none" }}
            onClick={async () => {
              await post(`/api/studio/collections/${c.id}`, { itemId, on: !on });
              onChange();
            }}
          >
            {on ? "✓ " : ""}
            {c.name}
          </button>
        );
      })}
      <input
        className="st-input"
        style={{ width: 130, height: 20 }}
        placeholder="+ New collection"
        value={adding}
        onChange={(e) => setAdding(e.target.value)}
        onKeyDown={async (e) => {
          if (e.key !== "Enter" || !adding.trim()) return;
          const r = await post<{ collection: { id: string } }>("/api/studio/collections", { name: adding.trim(), kind });
          await post(`/api/studio/collections/${r.collection.id}`, { itemId, on: true });
          setAdding("");
          await useStudio.getState().loadState();
          onChange();
        }}
      />
    </div>
  );
}

export function AnalysisView({ an, frames, framesBase, kind }: { an: Analysis; frames?: { t: number; file: string }[]; framesBase: string; kind: "reference" | "footage" }) {
  if (an.status === "failed") return <div style={{ color: "var(--bad)" }}>Analysis failed: {an.error}</div>;
  const r = an.result as unknown as Record<string, unknown>;
  const fields = kind === "reference" ? ANALYSIS_FIELDS : FOOTAGE_FIELDS;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {fields.map((f) =>
        r?.[f.key as string] ? (
          <div key={String(f.key)}>
            <div className="st-label" style={{ marginBottom: 4 }}>
              {f.label}
            </div>
            <div className="st-prose">{String(r[f.key as string])}</div>
          </div>
        ) : null,
      )}
      {kind === "reference" && Array.isArray(r.shots) && (
        <div>
          <div className="st-label" style={{ marginBottom: 6 }}>
            Shot-by-shot breakdown
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
            <thead>
              <tr style={{ color: "var(--tx3)", textAlign: "left" }}>
                <th style={{ padding: 4, width: 90 }}>Time</th>
                <th style={{ padding: 4 }}>Shot</th>
                <th style={{ padding: 4 }}>Size / move / lens</th>
                <th style={{ padding: 4 }}>Purpose</th>
              </tr>
            </thead>
            <tbody>
              {(r.shots as ReferenceAnalysis["shots"]).map((s, i) => {
                const fr = frames?.reduce<{ t: number; file: string } | null>((best, f) => (f.t >= s.start - 0.01 && f.t <= s.end + 0.01 && (!best || Math.abs(f.t - (s.start + s.end) / 2) < Math.abs(best.t - (s.start + s.end) / 2)) ? f : best), null);
                return (
                  <tr key={i} style={{ borderTop: "1px solid var(--line)", verticalAlign: "top" }}>
                    <td style={{ padding: 4 }} className="st-mono">
                      {s.start.toFixed(1)}–{s.end.toFixed(1)}s
                      {fr && <div className="st-thumb" style={{ width: 80, height: 45, marginTop: 4, backgroundImage: `url(${framesBase}${fr.file})` }} />}
                    </td>
                    <td style={{ padding: 4, color: "var(--tx)" }}>{s.description}</td>
                    <td style={{ padding: 4, color: "var(--tx2)" }}>
                      {s.shotSize} · {s.cameraMovement} · {s.lens}
                    </td>
                    <td style={{ padding: 4, color: "var(--tx2)" }}>{s.purpose}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {kind === "footage" && (
        <>
          {(["usefulMoments", "unusableMoments", "brollCandidates"] as const).map((k) =>
            Array.isArray(r[k]) && (r[k] as unknown[]).length ? (
              <div key={k}>
                <div className="st-label" style={{ marginBottom: 4 }}>
                  {k === "usefulMoments" ? "Useful moments" : k === "unusableMoments" ? "Unusable moments" : "B-roll candidates"}
                </div>
                {(r[k] as { start: number; end: number; note?: string; reason?: string }[]).map((m, i) => (
                  <div key={i} style={{ color: "var(--tx2)" }}>
                    <span className="st-mono">
                      {m.start.toFixed(1)}–{m.end.toFixed(1)}s
                    </span>{" "}
                    {m.note ?? m.reason}
                  </div>
                ))}
              </div>
            ) : null,
          )}
        </>
      )}
    </div>
  );
}

function AiInputsNote({ an }: { an: Analysis }) {
  if (!an.inputs) return null;
  return (
    <div className="st-card" style={{ padding: 10, color: "var(--tx2)", lineHeight: 1.55, fontSize: 11.5 }}>
      <b style={{ color: "var(--tx)" }}>What the model actually received:</b> {an.inputs.frames.length} still frames
      {an.inputs.contactSheet ? " and a contact sheet" : ""}
      {an.inputs.metrics ? ", FFmpeg measurements (shot cuts, brightness, motion, loudness, silences)" : ""}
      {an.inputs.segments > 1 ? `, in ${an.inputs.segments} segments` : ""}. It did not hear the audio{an.inputs.transcript ? "" : " and had no transcript"}; anything it says about sound comes from the measurements. Model: {an.inputs.model}. {an.inputs.note}
    </div>
  );
}

function EditAnalysis({ an, assetId, onSaved }: { an: Analysis; assetId: string; onSaved: () => void }) {
  const fields = an.kind === "reference" ? ANALYSIS_FIELDS : FOOTAGE_FIELDS;
  const r = an.result as unknown as Record<string, unknown>;
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, String(r?.[f.key as string] ?? "")])));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <p style={{ color: "var(--tx3)" }}>Saving creates a new version marked as edited. The model&apos;s original stays in the version list.</p>
      {fields.map((f) => (
        <label key={String(f.key)} style={{ display: "grid", gap: 4 }}>
          <span className="st-label">{f.label}</span>
          <textarea className="st-input" rows={f.key === "blueprint" ? 8 : 3} value={vals[f.key as string]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
        </label>
      ))}
      <Btn
        kind="primary"
        onClick={async () => {
          await put(`/api/studio/assets/${assetId}/analysis`, { result: vals });
          useStudio.getState().flash("Saved as a new version");
          onSaved();
        }}
      >
        Save as new version
      </Btn>
    </div>
  );
}

function Compare({ analyses }: { analyses: Analysis[] }) {
  const ok = analyses.filter((a) => a.status === "done");
  const [l, setL] = useState(ok[1]?.version ?? ok[0]?.version);
  const [r, setR] = useState(ok[0]?.version);
  if (ok.length < 2) return <Empty title="Only one version so far">Re-analyse or edit the analysis to create another version to compare.</Empty>;
  const A = ok.find((a) => a.version === l)!;
  const B = ok.find((a) => a.version === r)!;
  const fields = A.kind === "reference" ? ANALYSIS_FIELDS : FOOTAGE_FIELDS;
  const sel = (v: number | undefined, set: (n: number) => void) => (
    <select className="st-input" value={v} onChange={(e) => set(Number(e.target.value))}>
      {ok.map((a) => (
        <option key={a.version} value={a.version}>
          v{a.version} {a.edited ? "(edited)" : ""} · {new Date(a.createdAt).toLocaleString()}
        </option>
      ))}
    </select>
  );
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {sel(l, setL)}
        {sel(r, setR)}
      </div>
      {fields.map((f) => {
        const a = String((A.result as unknown as Record<string, unknown>)?.[f.key as string] ?? "");
        const b = String((B.result as unknown as Record<string, unknown>)?.[f.key as string] ?? "");
        return (
          <div key={String(f.key)} style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
            <div className="st-label" style={{ marginBottom: 4 }}>
              {f.label} {a !== b && <Badge tone="warn">changed</Badge>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="st-prose" style={{ color: a !== b ? "var(--tx2)" : "var(--tx3)" }}>{a}</div>
              <div className="st-prose" style={{ color: a !== b ? "var(--tx)" : "var(--tx3)" }}>{b}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MeasuredView({ d }: { d: AssetDetail }) {
  const m = d.metrics;
  if (!m) return <Empty title="Not measured yet">Measuring runs automatically after upload.</Empty>;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <dl className="st-kv">
        <dt>Shots detected</dt>
        <dd>{m.shotCount}</dd>
        <dt>Average shot</dt>
        <dd>{secs(m.averageShotLength)}</dd>
        <dt>Cuts per minute</dt>
        <dd>{m.cutsPerMinute.toFixed(1)}</dd>
        <dt>Brightness</dt>
        <dd>{(m.averages.brightness * 100).toFixed(0)}%</dd>
        <dt>Saturation</dt>
        <dd>{(m.averages.saturation * 100).toFixed(0)}%</dd>
        <dt>Motion</dt>
        <dd>{(m.averages.motion * 100).toFixed(1)}%</dd>
        <dt>Contrast</dt>
        <dd>{(m.averages.contrast * 100).toFixed(0)}%</dd>
        <dt>Loudness</dt>
        <dd>{m.audio.present ? `${m.audio.integratedLufs?.toFixed(1) ?? "?"} LUFS · range ${m.audio.loudnessRange?.toFixed(1) ?? "?"} LU` : "no audio"}</dd>
        <dt>Silences</dt>
        <dd>{m.audio.silences.length ? m.audio.silences.map((s) => `${s.start.toFixed(1)}–${s.end.toFixed(1)}s`).join(", ") : "none"}</dd>
      </dl>
      <div>
        <div className="st-label" style={{ marginBottom: 6 }}>
          Brightness (gold) and motion (blue) per second, cuts in red
        </div>
        <svg viewBox={`0 0 ${Math.max(1, m.perSecond.length)} 40`} preserveAspectRatio="none" style={{ width: "100%", height: 70, background: "var(--bg2)", borderRadius: 4 }}>
          <polyline fill="none" stroke="var(--acc)" strokeWidth={0.6} vectorEffect="non-scaling-stroke" points={m.perSecond.map((p, i) => `${i},${40 - p.brightness * 38}`).join(" ")} />
          <polyline fill="none" stroke="var(--info)" strokeWidth={0.6} vectorEffect="non-scaling-stroke" points={m.perSecond.map((p, i) => `${i},${40 - Math.min(1, p.motion * 4) * 38}`).join(" ")} />
          {m.scenes.slice(1).map((s, i) => (
            <line key={i} x1={s.start} x2={s.start} y1={0} y2={40} stroke="var(--play)" strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.6} />
          ))}
        </svg>
      </div>
    </div>
  );
}

function FramesView({ d, an }: { d: AssetDetail; an: Analysis | undefined }) {
  const m = d.metrics;
  if (!m) return <Empty title="No frames yet" />;
  const seen = new Set(an?.inputs?.frames.map((t) => t.toFixed(2)) ?? []);
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {an ? <AiInputsNote an={an} /> : <div style={{ color: "var(--tx3)" }}>These are the frames picked for AI analysis (one per shot, more for long shots). No AI has looked at them yet.</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6 }}>
        {m.frames.map((f) => (
          <div key={f.file} style={{ position: "relative" }}>
            <img src={`${d.framesBase}${f.file}`} alt={`Frame at ${f.t.toFixed(1)}s`} style={{ width: "100%", display: "block", borderRadius: 3, outline: seen.has(f.t.toFixed(2)) ? "1px solid var(--acc)" : undefined }} loading="lazy" />
            <span className="st-badge st-badge-muted st-mono" style={{ position: "absolute", left: 4, bottom: 4 }}>
              {f.t.toFixed(1)}s
            </span>
          </div>
        ))}
      </div>
      {m.contactSheet && (
        <div>
          <div className="st-label" style={{ marginBottom: 6 }}>
            Contact sheet
          </div>
          <img src={`/api/studio/media/${d.asset.id}/contact`} alt="Contact sheet" style={{ width: "100%", borderRadius: 4 }} />
        </div>
      )}
    </div>
  );
}

export function AssetDetailPane({ id, onClose }: { id: string; onClose?: () => void }) {
  const { d, reload } = useAssetDetail(id);
  const state = useStudio((s) => s.state);
  const [tab, setTab] = useState<"analysis" | "measured" | "frames" | "versions" | "edit">("analysis");
  const [instruction, setInstruction] = useState("");
  const [uploadFor, setUploadFor] = useState(false);
  const flash = useStudio((s) => s.flash);
  if (!d) return <div style={{ padding: 20 }}><Spinner /></div>;
  const a = d.asset;
  const latest = d.analyses.find((x) => x.status === "done");
  const kind = a.kind === "reference" ? "reference" : "footage";
  const aiOk = state?.health.ai.status === "connected";
  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    try {
      await post(`/api/studio/assets/${a.id}`, { action, ...extra });
      flash(action === "make_style" ? "Creating a style from this analysis. It will appear in the Prompt Vault." : "Started. Progress shows in the queue.");
      await reload();
      await useStudio.getState().loadAssets();
    } catch (e) {
      flash((e as Error).message, "error");
    }
  };
  return (
    <div style={{ display: "grid", gridTemplateRows: "auto 1fr", minHeight: 0, height: "100%" }} data-testid="asset-detail">
      <PanelHead
        title={
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {a.name} <Badge tone={a.status === "ready" ? "ok" : a.status === "failed" ? "bad" : "warn"}>{statusText(a)}</Badge>
          </span>
        }
      >
        <IconBtn
          icon={a.favorite ? "starFill" : "star"}
          label="Favourite"
          active={a.favorite}
          onClick={async () => {
            await patch(`/api/studio/assets/${a.id}`, { favorite: !a.favorite });
            void reload();
            void useStudio.getState().loadAssets();
          }}
        />
        <IconBtn
          icon="archive"
          label={a.archived ? "Restore from archive" : "Archive (the file is kept)"}
          onClick={async () => {
            await patch(`/api/studio/assets/${a.id}`, { archived: !a.archived });
            void useStudio.getState().loadAssets();
            onClose?.();
          }}
        />
        {onClose && <IconBtn icon="close" label="Close" onClick={onClose} />}
      </PanelHead>
      <div className="st-scroll" style={{ minHeight: 0 }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 340px) 1fr", gap: 16, padding: 14 }}>
          <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
            {a.urls.play ? (
              <video src={a.urls.play} controls playsInline style={{ width: "100%", maxHeight: 420, background: "#000", borderRadius: 4 }} poster={a.urls.thumb ?? undefined} />
            ) : (
              <div className="st-thumb" style={{ aspectRatio: "16/9", borderRadius: 4, backgroundImage: a.urls.thumb ? `url(${a.urls.thumb})` : undefined, display: "grid", placeItems: "center", color: "var(--tx3)" }}>
                {!a.urls.thumb && (a.status === "awaiting_file" ? "No file yet" : <Spinner />)}
              </div>
            )}
            {a.status === "awaiting_file" && (
              <div className="st-card" style={{ padding: 10, lineHeight: 1.55, color: "var(--tx2)" }}>
                {a.platform === "instagram" || a.platform === "tiktok" || a.platform === "facebook" || a.platform === "x" ? `${a.platform[0].toUpperCase()}${a.platform.slice(1)} does not allow other apps to download its videos, so the link is saved but the video itself is needed. ` : "This link could not be downloaded directly. "}
                Save the video on your phone (or screen-record it) and upload it here. It attaches to this reference.
                <div style={{ marginTop: 8 }}>
                  <Btn kind="primary" onClick={() => setUploadFor(true)} data-testid="attach-file">
                    Upload the video file
                  </Btn>
                </div>
              </div>
            )}
            <AssetMeta a={a} />
            <TagEditor a={a} onSaved={() => void reload()} />
            <CollectionPicker itemId={a.id} current={a.collections} kind={kind === "reference" ? "references" : "footage"} onChange={() => void reload()} />
            {a.urls.original && (
              <a className="st-btn st-btn-ghost" href={`${a.urls.original}?download=1`} style={{ textDecoration: "none" }}>
                <Icon name="download" size={14} /> Download original
              </a>
            )}
          </div>
          <div style={{ minWidth: 0, display: "grid", gap: 10, alignContent: "start" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {(["analysis", "measured", "frames", "versions", "edit"] as const).map((t) => (
                <button key={t} type="button" className={`st-tab ${tab === t ? "is-on" : ""}`} onClick={() => setTab(t)} style={{ height: 26 }}>
                  {t === "analysis" ? "Analysis" : t === "measured" ? "Measured" : t === "frames" ? "What the AI saw" : t === "versions" ? `Versions (${d.analyses.length})` : "Edit"}
                </button>
              ))}
            </div>
            {a.status === "ready" && (
              <div className="st-card" style={{ padding: 10, display: "grid", gap: 6 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {a.analysisStatus === "analyzing" || a.analysisStatus === "queued" || a.analysisStatus === "metrics" ? (
                    <span style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--tx2)" }}>
                      <Spinner /> {a.analysisStatus === "metrics" ? "Measuring the video…" : "Claude is analysing the frames…"}
                    </span>
                  ) : (
                    <>
                      <input className="st-input" style={{ flex: 1, minWidth: 180 }} placeholder={latest ? "Optional: what to look at again (e.g. focus on the transitions)" : "Optional: anything to focus on"} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
                      <Btn kind="primary" disabled={!aiOk} onClick={() => void act("analyze", { instruction })} title={aiOk ? "" : state?.health.ai.fix} data-testid="analyze">
                        {latest ? "Re-analyse" : "Analyse"}
                      </Btn>
                      {kind === "reference" && latest && (
                        <Btn disabled={!aiOk} onClick={() => void act("make_style")}>
                          Make a style from this
                        </Btn>
                      )}
                      <Btn kind="ghost" onClick={() => void act("measure")}>
                        Measure again
                      </Btn>
                    </>
                  )}
                </div>
                {!aiOk && <div style={{ color: "var(--warn)", fontSize: 11 }}>AI analysis is off: {state?.health.ai.fix}. Measurements (shots, pacing, colour, loudness) still run.</div>}
              </div>
            )}
            {tab === "analysis" && (latest ? <><AiInputsNote an={latest} /><AnalysisView an={latest} frames={d.metrics?.frames} framesBase={d.framesBase} kind={kind} /></> : <Empty title="No AI analysis yet">{a.status === "ready" ? "Press Analyse. Measurements are already in the Measured tab." : "It runs after the file is processed."}</Empty>)}
            {tab === "measured" && <MeasuredView d={d} />}
            {tab === "frames" && <FramesView d={d} an={latest} />}
            {tab === "versions" && (
              <div style={{ display: "grid", gap: 10 }}>
                {d.analyses.map((x) => (
                  <div key={x.id} style={{ color: "var(--tx2)" }}>
                    v{x.version} · {x.status} {x.edited ? "· edited by hand" : ""} · {ago(x.createdAt)}
                  </div>
                ))}
                <Compare analyses={d.analyses} />
              </div>
            )}
            {tab === "edit" && (latest ? <EditAnalysis key={latest.id} an={latest} assetId={a.id} onSaved={() => void reload()} /> : <Empty title="Nothing to edit yet" />)}
          </div>
        </div>
      </div>
      {uploadFor && (
        <UploadDialog
          kind={a.kind}
          projectId={a.projectId}
          existing={a}
          onClose={() => {
            setUploadFor(false);
            void reload();
          }}
        />
      )}
    </div>
  );
}

function CombineModal({ refs, onClose }: { refs: AssetV[]; onClose: () => void }) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const flash = useStudio((s) => s.flash);
  const projectId = useStudio((s) => s.projectId);
  const sources = Object.entries(picked).filter(([, v]) => v.length);
  return (
    <div className="st-modal-back" onClick={onClose}>
      <div className="st-modal" style={{ width: 720, maxHeight: "85vh", display: "grid", gridTemplateRows: "auto 1fr auto" }} onClick={(e) => e.stopPropagation()}>
        <PanelHead title="Combine references into a new style">
          <IconBtn icon="close" label="Close" onClick={onClose} />
        </PanelHead>
        <div className="st-scroll" style={{ padding: 14, display: "grid", gap: 12 }}>
          <p style={{ color: "var(--tx2)" }}>Choose what to take from each analysed reference. Claude resolves conflicts (for example handheld energy against locked-off symmetry) and saves the result as a new style in the Prompt Vault.</p>
          {refs.map((r) => (
            <div key={r.id} className="st-card" style={{ padding: 10, display: "grid", gap: 6 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div className="st-thumb" style={{ width: 64, height: 36, borderRadius: 3, backgroundImage: r.urls.thumb ? `url(${r.urls.thumb})` : undefined }} />
                <b style={{ color: "var(--tx)" }}>{r.name}</b>
              </div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {ASPECTS.map((asp) => {
                  const on = picked[r.id]?.includes(asp);
                  return (
                    <button key={asp} type="button" className={`st-badge ${on ? "st-badge-accent" : "st-badge-muted"}`} style={{ border: "none", cursor: "pointer" }} onClick={() => setPicked({ ...picked, [r.id]: on ? picked[r.id].filter((x) => x !== asp) : [...(picked[r.id] ?? []), asp] })}>
                      {asp}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <input className="st-input" placeholder="Name for the new style" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea className="st-input" rows={2} placeholder="Direction (optional), e.g. keep it under 20 seconds, warmer than the references" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div style={{ padding: 10, display: "flex", justifyContent: "flex-end", gap: 6, borderTop: "1px solid var(--line)" }}>
          <Btn kind="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn
            kind="primary"
            disabled={sources.length < 2 || !name.trim()}
            onClick={async () => {
              try {
                await post("/api/studio/styles/combine", { sources: sources.map(([assetId, aspects]) => ({ assetId, aspects })), name: name.trim(), notes, projectId });
                flash("Combining. The new style appears in the Prompt Vault when it is ready.");
                onClose();
              } catch (e) {
                flash((e as Error).message, "error");
              }
            }}
          >
            Combine {sources.length} references
          </Btn>
        </div>
      </div>
    </div>
  );
}

export function ReferenceVault() {
  const assets = useStudio((s) => s.assets);
  const state = useStudio((s) => s.state);
  const focus = useStudio((s) => s.focusAsset);
  const projectId = useStudio((s) => s.projectId);
  const flash = useStudio((s) => s.flash);
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [col, setCol] = useState("");
  const [link, setLink] = useState("");
  const [rights, setRights] = useState(false);
  const [upload, setUpload] = useState(false);
  const [combine, setCombine] = useState(false);
  useEffect(() => {
    if (focus) {
      setSel(focus);
      useStudio.setState({ focusAsset: null });
    }
  }, [focus]);
  const refs = useMemo(() => {
    let l = assets.filter((a) => a.kind === "reference");
    if (col) l = l.filter((a) => a.collections.includes(col));
    if (q) l = l.filter((a) => [a.name, a.description, a.platform, a.sourceUrl ?? "", ...a.tags].join(" ").toLowerCase().includes(q.toLowerCase()));
    return l;
  }, [assets, col, q]);
  const cols = (state?.collections ?? []).filter((c) => c.kind === "references");

  const saveLink = async () => {
    try {
      const r = await post<{ asset: AssetV }>("/api/studio/assets", { url: link.trim(), kind: "reference", projectId, rightsConfirmed: rights });
      setLink("");
      await useStudio.getState().loadAssets();
      setSel(r.asset.id);
      flash(r.asset.status === "awaiting_file" ? "Link saved. This platform needs the video file itself: upload it on the right." : "Link saved. Downloading and processing now.");
    } catch (e) {
      flash((e as Error).message, "error");
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: sel ? "minmax(320px, 420px) 1fr" : "1fr", minHeight: 0, height: "100%" }} data-testid="reference-vault">
      <div style={{ display: "grid", gridTemplateRows: "auto auto 1fr", minHeight: 0, borderRight: "1px solid var(--line)" }}>
        <PanelHead title="Reference Vault">
          <Btn kind="ghost" onClick={() => setCombine(true)} disabled={refs.filter((r) => r.analysisStatus === "done").length < 2} title="Needs two analysed references">
            Combine styles
          </Btn>
          <Btn kind="primary" onClick={() => setUpload(true)} data-testid="ref-upload">
            Upload
          </Btn>
        </PanelHead>
        <div style={{ padding: 10, display: "grid", gap: 6, borderBottom: "1px solid var(--line)" }}>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="st-input" placeholder="Paste a link (Instagram, TikTok, YouTube, Vimeo or a direct video URL)" value={link} onChange={(e) => setLink(e.target.value)} data-testid="ref-link" />
            <Btn disabled={!link.trim() || !rights} onClick={() => void saveLink()} data-testid="ref-link-save">
              Save
            </Btn>
          </div>
          <label style={{ display: "flex", gap: 6, color: "var(--tx3)", fontSize: 11 }}>
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} data-testid="ref-link-rights" /> I may use this video for private study
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <input className="st-input" placeholder="Search references" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="st-input" value={col} onChange={(e) => setCol(e.target.value)} style={{ width: 170 }}>
              <option value="">All collections</option>
              {cols.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="st-scroll" style={{ padding: 10, display: "grid", gridTemplateColumns: sel ? "1fr" : "repeat(auto-fill, minmax(220px, 1fr))", gap: 8, alignContent: "start" }}>
          {!refs.length && <Empty title="No references yet">Paste a link or upload a video you want to learn from. Instagram and TikTok links are saved, then you add the video file (those platforms block downloads).</Empty>}
          {refs.map((r) => (
            <div key={r.id} className="st-card" style={{ cursor: "pointer", overflow: "hidden", borderColor: sel === r.id ? "var(--acc)" : undefined, display: sel ? "flex" : "block", gap: 8 }} onClick={() => setSel(r.id)} data-ref={r.id}>
              <div className="st-thumb" style={{ width: sel ? 96 : "100%", aspectRatio: sel ? "16/10" : "16/9", backgroundImage: r.urls.thumb ? `url(${r.urls.thumb})` : undefined, display: "grid", placeItems: "center", color: "var(--tx3)", flex: "none" }}>
                {!r.urls.thumb && <Icon name="vault" size={18} />}
              </div>
              <div style={{ padding: 8, minWidth: 0 }}>
                <div style={{ color: "var(--tx)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {r.favorite && <span style={{ color: "var(--acc)" }}>★ </span>}
                  {r.name}
                </div>
                <div style={{ color: "var(--tx3)", fontSize: 10.5, display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                  <span>{r.platform}</span>
                  {r.media && <span>{secs(r.media.duration)}</span>}
                  {r.media?.hasVideo && <span>{r.media.aspectLabel}</span>}
                  <span style={{ color: r.analysisStatus === "done" ? "var(--ok)" : r.status === "failed" ? "var(--bad)" : "var(--warn)" }}>{statusText(r)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {sel && <AssetDetailPane key={sel} id={sel} onClose={() => setSel(null)} />}
      {upload && <UploadDialog kind="reference" projectId={projectId} onClose={() => setUpload(false)} />}
      {combine && <CombineModal refs={refs.filter((r) => r.analysisStatus === "done")} onClose={() => setCombine(false)} />}
    </div>
  );
}
