"use client";

import { useEffect, useMemo, useState } from "react";
import type { ExportProfile, Job } from "@/domain/studio/types";
import { get, post, type AgentState, type AssetV } from "./api";
import { statusText } from "./Library";
import { AssetDetailPane } from "./ReferenceVault";
import { useStudio } from "./store";
import { Badge, Btn, Empty, Icon, PanelHead, Progress, Spinner, ago, bytes, secs } from "./ui";

const STAGE_LABEL: Record<string, string> = {
  awaiting_import: "Awaiting import",
  processing: "Processing",
  analyzing: "Analysing",
  prompt_generation: "Prompt generation",
  editing: "Editing",
  awaiting_review: "Awaiting review",
  rendering: "Rendering",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

function usePoll<T>(url: string | null, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    if (!url) return;
    let off = false;
    const tick = () =>
      get<T>(url)
        .then((d) => !off && setData(d))
        .catch(() => {});
    void tick();
    const t = setInterval(tick, ms);
    return () => {
      off = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ms, ...deps]);
  return data;
}

// ------------------------------------------------------------------ footage inventory

export function FootageInventory() {
  const assets = useStudio((s) => s.assets);
  const bundle = useStudio((s) => s.bundle);
  const focus = useStudio((s) => s.focusAsset);
  const [sel, setSel] = useState<string | null>(null);
  const [scope, setScope] = useState<"project" | "all">("all");
  const [kind, setKind] = useState<"footage" | "generated" | "audio" | "brand">("footage");
  useEffect(() => {
    if (focus) {
      setSel(focus);
      useStudio.setState({ focusAsset: null });
    }
  }, [focus]);
  const ids = useMemo(() => new Set(bundle?.assets.map((a) => a.id) ?? []), [bundle]);
  const list = assets.filter((a) => a.kind === kind && (scope === "all" || ids.has(a.id)));
  const total = list.reduce((s, a) => s + (a.media?.duration ?? 0), 0);
  return (
    <div style={{ display: "grid", gridTemplateColumns: sel ? "minmax(340px, 440px) 1fr" : "1fr", minHeight: 0, height: "100%" }} data-testid="footage">
      <div style={{ display: "grid", gridTemplateRows: "auto auto 1fr", minHeight: 0, borderRight: "1px solid var(--line)" }}>
        <PanelHead title="Footage inventory" />
        <div style={{ padding: 10, display: "flex", gap: 6, borderBottom: "1px solid var(--line)", alignItems: "center" }}>
          <select className="st-input" style={{ width: 150 }} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="footage">My footage</option>
            <option value="generated">Generated clips</option>
            <option value="audio">Audio</option>
            <option value="brand">Brand assets</option>
          </select>
          <select className="st-input" style={{ width: 140 }} value={scope} onChange={(e) => setScope(e.target.value as "project" | "all")}>
            <option value="all">Whole library</option>
            <option value="project">This project</option>
          </select>
          <span style={{ color: "var(--tx3)", marginLeft: "auto" }}>
            {list.length} files · {secs(total)}
          </span>
        </div>
        <div className="st-scroll" style={{ padding: 10, display: "grid", gridTemplateColumns: sel ? "1fr" : "repeat(auto-fill, minmax(230px, 1fr))", gap: 8, alignContent: "start" }}>
          {!list.length && <Empty title="No files here">Upload footage from the media pool on the left. Each file is measured for sharpness, exposure, motion, shots and loudness, then (with AI connected) reviewed by the Video Analyst.</Empty>}
          {list.map((a) => (
            <FootageCard key={a.id} a={a} selected={sel === a.id} onClick={() => setSel(a.id)} />
          ))}
        </div>
      </div>
      {sel && <AssetDetailPane key={sel} id={sel} onClose={() => setSel(null)} />}
    </div>
  );
}

function FootageCard({ a, selected, onClick }: { a: AssetV; selected: boolean; onClick: () => void }) {
  return (
    <div className="st-card" style={{ cursor: "pointer", overflow: "hidden", borderColor: selected ? "var(--acc)" : undefined }} onClick={onClick}>
      <div className="st-thumb" style={{ aspectRatio: "16/9", backgroundImage: a.urls.strip ? `url(${a.urls.strip})` : a.urls.thumb ? `url(${a.urls.thumb})` : undefined, backgroundSize: a.urls.strip ? "auto 100%" : "cover", backgroundPosition: "left center", display: "grid", placeItems: "center", color: "var(--tx3)" }}>
        {!a.urls.thumb && (a.status === "ready" ? <Icon name="audio" /> : <Spinner />)}
      </div>
      <div style={{ padding: 8 }}>
        <div style={{ color: "var(--tx)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.name}</div>
        <div style={{ color: "var(--tx3)", fontSize: 10.5, display: "flex", gap: 6, marginTop: 2, flexWrap: "wrap" }}>
          {a.media && <span>{secs(a.media.duration)}</span>}
          {a.media?.hasVideo && (
            <span>
              {a.media.width}×{a.media.height} {a.media.fps}fps
            </span>
          )}
          <span style={{ color: a.status === "failed" ? "var(--bad)" : a.analysisStatus === "done" ? "var(--ok)" : "var(--tx3)" }}>{statusText(a)}</span>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ production queue

export function JobRow({ j, roster }: { j: Job; roster: Record<string, string> }) {
  const flash = useStudio((s) => s.flash);
  const act = async (action: "cancel" | "retry") => {
    try {
      await post(`/api/studio/jobs/${j.id}`, { action });
    } catch (e) {
      flash((e as Error).message, "error");
    }
  };
  const tone = j.status === "failed" ? "bad" : j.status === "done" ? "ok" : j.status === "waiting" ? "info" : j.status === "running" ? "accent" : "muted";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 150px 130px 170px 120px", gap: 10, alignItems: "center", padding: "8px 12px", borderBottom: "1px solid var(--line)" }} data-job={j.id}>
      <div style={{ minWidth: 0 }}>
        <div style={{ color: "var(--tx)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{j.title}</div>
        <div style={{ color: j.error ? "var(--bad)" : "var(--tx3)", fontSize: 10.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={j.error ?? j.detail}>
          {j.error ?? (j.result && typeof j.result.summary === "string" ? j.result.summary : j.detail)}
        </div>
      </div>
      <div style={{ color: "var(--tx2)" }}>{roster[j.agent] ?? j.agent}</div>
      <div>
        <Badge tone={tone}>{STAGE_LABEL[j.stage] ?? j.stage}</Badge>
      </div>
      <div>{j.status === "running" || j.status === "queued" ? <Progress value={j.progress} /> : <span style={{ color: "var(--tx3)", fontSize: 10.5 }}>{ago(j.finishedAt ?? j.createdAt)}</span>}</div>
      <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
        {(j.status === "queued" || j.status === "running" || j.status === "waiting") && j.cancelable && (
          <Btn kind="ghost" onClick={() => void act("cancel")}>
            Cancel
          </Btn>
        )}
        {(j.status === "failed" || j.status === "cancelled") && (
          <Btn kind="ghost" onClick={() => void act("retry")}>
            Retry
          </Btn>
        )}
      </div>
    </div>
  );
}

export function Queue() {
  const state = useStudio((s) => s.state);
  const projectId = useStudio((s) => s.projectId);
  const [onlyProject, setOnlyProject] = useState(false);
  const data = usePoll<{ jobs: Job[] }>(`/api/studio/jobs?limit=200${onlyProject && projectId ? `&projectId=${projectId}` : ""}`, 2000, [onlyProject]);
  const roster = Object.fromEntries((state?.roster ?? []).map((r) => [r.id, r.name]));
  const jobs = data?.jobs ?? [];
  const active = jobs.filter((j) => j.status === "running" || j.status === "queued" || j.status === "waiting");
  const done = jobs.filter((j) => !active.includes(j));
  return (
    <div style={{ display: "grid", gridTemplateRows: "auto 1fr", minHeight: 0, height: "100%" }} data-testid="queue">
      <PanelHead title={`Production queue · ${active.length} active`}>
        <label style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--tx2)", textTransform: "none", letterSpacing: 0 }}>
          <input type="checkbox" checked={onlyProject} onChange={(e) => setOnlyProject(e.target.checked)} /> This project only
        </label>
      </PanelHead>
      <div className="st-scroll" style={{ minHeight: 0 }}>
        {!jobs.length && <Empty title="Nothing in the queue">Uploads, analysis, edits and renders run here in the background. You can keep working while they run.</Empty>}
        {!!active.length && (
          <div className="st-label" style={{ padding: "10px 12px 4px" }}>
            Active
          </div>
        )}
        {active.map((j) => (
          <JobRow key={j.id} j={j} roster={roster} />
        ))}
        {!!done.length && (
          <div className="st-label" style={{ padding: "14px 12px 4px" }}>
            History
          </div>
        )}
        {done.map((j) => (
          <JobRow key={j.id} j={j} roster={roster} />
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ export center

export function ExportCenter() {
  const state = useStudio((s) => s.state);
  const bundle = useStudio((s) => s.bundle);
  const tl = useStudio((s) => s.timeline);
  const flash = useStudio((s) => s.flash);
  const pid = bundle?.project.id ?? null;
  const data = usePoll<{ exports: import("@/domain/studio/types").ExportRecord[] }>(pid ? `/api/studio/projects/${pid}/export` : null, 2000);
  const jobs = usePoll<{ jobs: Job[] }>(pid ? `/api/studio/jobs?projectId=${pid}&limit=100` : null, 4000);
  const profiles = state?.profiles ?? [];
  const matchId = tl ? (tl.width < tl.height ? "reels" : tl.width === tl.height ? "square" : "youtube") : "reels";
  const [profileId, setProfileId] = useState<string>(matchId);
  const base = profiles.find((p) => p.id === profileId) ?? profiles[0];
  const [custom, setCustom] = useState<Partial<ExportProfile>>({});
  const [filename, setFilename] = useState("");
  const [versionId, setVersionId] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => setCustom({}), [profileId]);
  if (!bundle || !base) return <Empty title="Open a project to export" />;
  const prof = { ...base, ...custom } as ExportProfile;
  const exports = data?.exports ?? bundle.exports;
  const jobById = new Map((jobs?.jobs ?? []).map((j) => [j.id, j]));
  const field = (k: keyof ExportProfile, label: string, opts?: (string | number)[]) => (
    <label style={{ display: "grid", gap: 4 }}>
      <span className="st-label">{label}</span>
      {opts ? (
        <select className="st-input" value={String(prof[k])} onChange={(e) => setCustom({ ...custom, [k]: typeof prof[k] === "number" ? Number(e.target.value) : e.target.value })}>
          {opts.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input className="st-input" type="number" value={Number(prof[k])} onChange={(e) => setCustom({ ...custom, [k]: Number(e.target.value) })} />
      )}
    </label>
  );
  const start = async () => {
    try {
      const { flushSave } = await import("./store");
      await flushSave();
      await post(`/api/studio/projects/${bundle.project.id}/export`, { profile: { ...prof, id: Object.keys(custom).length ? "custom" : prof.id, name: Object.keys(custom).length ? `Custom ${prof.width}x${prof.height}` : prof.name }, filename, versionId: versionId || null });
      flash("Render queued. It shows as done only after FFmpeg finishes and QC checks the file.");
    } catch (e) {
      flash((e as Error).message, "error");
    }
  };
  const mismatch = tl && Math.abs(tl.width / tl.height - prof.width / prof.height) > 0.02;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "380px 1fr", minHeight: 0, height: "100%" }} data-testid="export-center">
      <div style={{ borderRight: "1px solid var(--line)", display: "grid", gridTemplateRows: "auto 1fr", minHeight: 0 }}>
        <PanelHead title="Export settings" />
        <div className="st-scroll" style={{ padding: 14, display: "grid", gap: 12, alignContent: "start" }}>
          <div style={{ display: "grid", gap: 4 }}>
            {profiles.map((p) => (
              <div key={p.id} className={`st-row ${profileId === p.id ? "is-on" : ""}`} onClick={() => setProfileId(p.id)} style={{ padding: "6px 8px" }} data-profile={p.id}>
                <span style={{ flex: 1, color: "var(--tx)" }}>{p.name}</span>
                <span style={{ color: "var(--tx3)" }} className="st-mono">
                  {p.width}×{p.height}
                </span>
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {field("width", "Width")}
            {field("height", "Height")}
            {field("fps", "Frame rate", [24, 25, 30, 50, 60])}
            {field("codec", "Codec", ["h264", "hevc", "prores"])}
            {prof.codec !== "prores" && field("videoBitrateK", "Video kbps")}
            {prof.codec !== "prores" && field("audioBitrateK", "Audio kbps", [128, 192, 256, 320])}
            {field("audioSampleRate", "Sample rate", [44100, 48000])}
            {field("captions", "Captions", ["burn_in", "sidecar", "none"])}
          </div>
          {mismatch && <div style={{ color: "var(--warn)", lineHeight: 1.5 }}>The timeline is {tl?.aspectLabel}. This size has a different shape, so the picture is fitted inside it with black bars.</div>}
          <label style={{ display: "grid", gap: 4 }}>
            <span className="st-label">File name</span>
            <input className="st-input" placeholder={`${bundle.project.name} ${prof.name}`} value={filename} onChange={(e) => setFilename(e.target.value)} />
          </label>
          <label style={{ display: "grid", gap: 4 }}>
            <span className="st-label">What to render</span>
            <select className="st-input" value={versionId} onChange={(e) => setVersionId(e.target.value)}>
              <option value="">Current timeline</option>
              {bundle.versions
                .filter((v) => v.status !== "rejected")
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.number} {v.label}
                  </option>
                ))}
            </select>
          </label>
          <Btn kind="primary" onClick={() => void start()} disabled={!tl?.clips.length} data-testid="export-start">
            Render
          </Btn>
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12, display: "grid", gap: 6 }}>
            <div className="st-label">Finish in DaVinci Resolve (optional)</div>
            <p style={{ color: "var(--tx3)", lineHeight: 1.5 }}>Download the timeline and the import script. In Resolve, run the script from Workspace → Console (Py3) and pick the folder with your original files. Text clips arrive as markers.</p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <a className="st-btn" href={`/api/studio/projects/${bundle.project.id}/interchange?format=otio`}>
                Timeline (.otio)
              </a>
              <a className="st-btn" href={`/api/studio/projects/${bundle.project.id}/interchange?format=edl`}>
                EDL
              </a>
              <a className="st-btn" href={`/api/studio/projects/${bundle.project.id}/interchange?format=resolve`}>
                Import script
              </a>
            </div>
          </div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateRows: "auto 1fr", minHeight: 0 }}>
        <PanelHead title="Renders" />
        <div className="st-scroll" style={{ padding: 14, display: "grid", gap: 10, alignContent: "start" }}>
          {!exports.length && <Empty title="No renders yet">Pick a format and press Render. Finished files appear here with a preview and a download button.</Empty>}
          {exports.map((e) => {
            const j = jobById.get(e.jobId);
            const issues = (j?.result?.qcIssues as string[] | undefined) ?? [];
            const warnings = (j?.result?.warnings as string[] | undefined) ?? [];
            return (
              <div key={e.id} className="st-card" style={{ padding: 12, display: "grid", gap: 8 }} data-export={e.id}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <b style={{ color: "var(--tx)", flex: 1 }}>{e.filename}</b>
                  <Badge tone={e.status === "done" ? "ok" : e.status === "failed" ? "bad" : "accent"}>{e.status === "done" ? "Done" : e.status === "rendering" ? "Rendering" : e.status === "queued" ? "Queued" : e.status === "failed" ? "Failed" : "Cancelled"}</Badge>
                </div>
                <div style={{ color: "var(--tx3)" }}>
                  {e.profile.name} · {e.profile.width}×{e.profile.height} · {e.profile.fps}fps · {e.profile.codec}
                  {e.status === "done" && ` · ${secs(e.duration ?? 0)} · ${bytes(e.sizeBytes)}`} · {ago(e.createdAt)}
                </div>
                {(e.status === "rendering" || e.status === "queued") && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <div style={{ flex: 1 }}>
                      <Progress value={e.progress} />
                    </div>
                    <span className="st-mono" style={{ color: "var(--tx2)" }}>
                      {Math.round(e.progress * 100)}%
                    </span>
                    {j && (
                      <Btn kind="ghost" onClick={() => void post(`/api/studio/jobs/${j.id}`, { action: "cancel" })}>
                        Cancel
                      </Btn>
                    )}
                  </div>
                )}
                {e.status === "failed" && <div style={{ color: "var(--bad)" }}>{e.error}</div>}
                {e.status === "done" && (
                  <>
                    <div style={{ color: issues.length ? "var(--warn)" : "var(--ok)" }}>Quality check: {issues.length ? issues.join("; ") : "no problems found (duration, resolution, black frames, silence)"}</div>
                    {!!warnings.length && <div style={{ color: "var(--tx3)" }}>Notes: {warnings.join("; ")}</div>}
                    {playing === e.id ? (
                      <video src={`/api/studio/exports/${e.id}/file`} controls autoPlay playsInline style={{ maxWidth: "100%", maxHeight: 520, background: "#000", borderRadius: 4, justifySelf: "start" }} data-testid="export-preview" />
                    ) : (
                      <div>
                        <Btn onClick={() => setPlaying(e.id)}>Watch final render</Btn>
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 6 }}>
                      <a className="st-btn st-btn-primary" href={`/api/studio/exports/${e.id}/file?download=1`} data-testid="export-download">
                        Download
                      </a>
                      {e.profile.captions === "sidecar" && (
                        <a className="st-btn" href={`/api/studio/exports/${e.id}/file?srt=1&download=1`}>
                          Captions (.srt)
                        </a>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ team

export function Team() {
  const data = usePoll<{ agents: AgentState[]; activity: { created_at: string; agent: string; text: string }[]; active: Job[] }>("/api/studio/agents", 3000);
  const state = useStudio((s) => s.state);
  const roster = Object.fromEntries((state?.roster ?? []).map((r) => [r.id, r.name]));
  if (!data) return <div style={{ padding: 20 }}><Spinner /></div>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", minHeight: 0, height: "100%" }} data-testid="team">
      <div className="st-scroll" style={{ padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 10, alignContent: "start" }}>
        {data.agents.map((a) => (
          <div key={a.id} className="st-card" style={{ padding: 12, display: "grid", gap: 8 }} data-agent={a.id}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ width: 8, height: 8, borderRadius: 8, background: a.state === "working" ? "var(--ok)" : a.state === "awaiting_review" ? "var(--info)" : a.state === "queued" ? "var(--warn)" : "var(--tx3)" }} />
              <b style={{ color: "var(--tx)", flex: 1 }}>{a.name}</b>
              <span style={{ color: "var(--tx3)" }}>{a.state === "working" ? "Working" : a.state === "awaiting_review" ? "Waiting for your review" : a.state === "queued" ? `${a.queued} queued` : "Idle"}</span>
            </div>
            <div style={{ color: "var(--tx2)", lineHeight: 1.5 }}>{a.responsibility}</div>
            {a.current && (
              <div style={{ display: "grid", gap: 4 }}>
                <div style={{ color: "var(--tx)" }}>{a.current.title}</div>
                <div style={{ color: "var(--tx3)", fontSize: 10.5 }}>{a.current.detail}</div>
                <Progress value={a.current.progress} />
              </div>
            )}
            <div style={{ color: "var(--tx3)", fontSize: 10.5 }}>
              {a.completed} jobs done{a.lastActivity ? ` · last: ${a.lastActivity.text.slice(0, 90)} (${ago(a.lastActivity.created_at)})` : ""}
            </div>
            <details>
              <summary style={{ color: "var(--tx3)", cursor: "pointer", fontSize: 10.5 }}>Tools and permissions</summary>
              <div style={{ marginTop: 6, color: "var(--tx2)", lineHeight: 1.5, fontSize: 11 }}>
                <div>
                  <b>Tools:</b> {a.tools.join(", ")}
                </div>
                <div>
                  <b>Permissions:</b> {a.permissions.join("; ")}
                </div>
                {a.hqDesk && (
                  <div>
                    <b>HQ desk:</b> {a.hqDesk}
                  </div>
                )}
              </div>
            </details>
          </div>
        ))}
      </div>
      <div style={{ borderLeft: "1px solid var(--line)", display: "grid", gridTemplateRows: "auto 1fr", minHeight: 0 }}>
        <PanelHead title="Activity" />
        <div className="st-scroll" style={{ padding: 10, display: "grid", gap: 8, alignContent: "start" }}>
          {!data.activity.length && <div style={{ color: "var(--tx3)" }}>No activity yet.</div>}
          {data.activity.map((x, i) => (
            <div key={i} style={{ lineHeight: 1.45 }}>
              <div style={{ color: "var(--tx3)", fontSize: 10.5 }}>
                {roster[x.agent] ?? x.agent} · {ago(x.created_at)}
              </div>
              <div style={{ color: "var(--tx2)" }}>{x.text}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
