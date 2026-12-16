"use client";

import { PlanButton, PlanPanel } from "./Plan";
import { useEffect, useState } from "react";
import { patch, post } from "./api";
import { decideVersion, Director } from "./Director";
import { Inspector } from "./Inspector";
import { Library } from "./Library";
import { Monitor } from "./Monitor";
import { ExportCenter, FootageInventory, Queue, Team } from "./Panels";
import { PromptVault, StyleHoverCard, useHover } from "./PromptVault";
import { ReferenceVault } from "./ReferenceVault";
import { flushSave, type Tab, useStudio } from "./store";
import { TimelineView, useEditorKeys } from "./TimelineView";
import { Badge, Btn, Icon, Spinner, ago } from "./ui";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "edit", label: "Edit", icon: "film" },
  { id: "references", label: "Reference Vault", icon: "vault" },
  { id: "styles", label: "Prompt Vault", icon: "book" },
  { id: "footage", label: "Footage", icon: "video" },
  { id: "queue", label: "Queue", icon: "queue" },
  { id: "export", label: "Export", icon: "export" },
  { id: "team", label: "Team", icon: "team" },
];

function SaveIndicator() {
  const st = useStudio((s) => s.saveState);
  const err = useStudio((s) => s.saveError);
  const savedAt = useStudio((s) => s.savedAt);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 15000);
    return () => clearInterval(t);
  }, []);
  if (st === "saving") return <span style={{ color: "var(--tx3)" }}>Saving…</span>;
  if (st === "dirty") return <span style={{ color: "var(--tx3)" }}>Unsaved changes</span>;
  if (st === "error") return <span style={{ color: "var(--bad)" }} title={err ?? ""}>Not saved, retrying</span>;
  if (st === "conflict")
    return (
      <span style={{ color: "var(--warn)" }} title={err ?? ""}>
        Changed in another window.{" "}
        <button type="button" className="st-btn st-btn-ghost" style={{ height: 20 }} onClick={() => location.reload()}>
          Reload
        </button>
      </span>
    );
  return (
    <span style={{ color: "var(--tx3)" }} data-testid="saved">
      Saved {savedAt ? ago(savedAt) : ""}
    </span>
  );
}

function StyleChip() {
  const bundle = useStudio((s) => s.bundle);
  const state = useStudio((s) => s.state);
  const { hover, bind, clear } = useHover();
  const style = state?.styles.find((s) => s.id === bundle?.project.styleId);
  const [open, setOpen] = useState(false);
  const packages = (state?.styles ?? []).filter((s) => s.body.pkg && !s.archived);
  if (!bundle) return null;
  const choose = async (id: string | null) => {
    await flushSave(); // the server updates the timeline's style, so send local edits first
    await patch(`/api/studio/projects/${bundle.project.id}`, { styleId: id });
    setOpen(false);
    clear();
    await useStudio.getState().loadState();
    await useStudio.getState().refreshProject();
  };
  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className="st-btn"
        style={{ height: 26, gap: 6, borderColor: style?.body.pkg ? "rgba(212,178,106,.45)" : undefined }}
        onClick={() => setOpen(!open)}
        {...(style ? bind(style) : {})}
        data-testid="style-chip"
      >
        <Icon name={style?.body.pkg ? "spark" : "brush"} size={14} />
        {style ? style.body.name : "No style"}
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <div className="st-card" style={{ position: "absolute", top: 30, left: 0, width: 300, zIndex: 50, padding: 6, maxHeight: 420, overflow: "auto", background: "var(--bg2)", boxShadow: "0 20px 50px rgba(0,0,0,.6)" }} onMouseLeave={clear}>
          <div className="st-label" style={{ padding: "4px 6px" }}>
            Style packages
          </div>
          {packages.map((s) => (
            <div key={s.id} className={`st-row ${s.id === style?.id ? "is-on" : ""}`} onClick={() => void choose(s.id)} {...bind(s)} style={{ padding: "5px 8px" }}>
              <Badge tone="accent">#{s.body.pkg!.number}</Badge> {s.body.name}
            </div>
          ))}
          <div className="st-label" style={{ padding: "8px 6px 4px" }}>
            Other styles
          </div>
          {(state?.styles ?? [])
            .filter((s) => !s.body.pkg && !s.archived)
            .map((s) => (
              <div key={s.id} className={`st-row ${s.id === style?.id ? "is-on" : ""}`} onClick={() => void choose(s.id)} {...bind(s)} style={{ padding: "4px 8px" }}>
                {s.body.name}
              </div>
            ))}
          <div style={{ display: "flex", gap: 6, padding: 6, borderTop: "1px solid var(--line)", marginTop: 6 }}>
            {style && (
              <Btn
                kind="ghost"
                onClick={() => {
                  useStudio.setState({ focusStyle: style.id });
                  useStudio.getState().setTab("styles");
                  setOpen(false);
                  clear();
                }}
              >
                Open style
              </Btn>
            )}
            {style && (
              <Btn kind="ghost" onClick={() => void choose(null)}>
                Remove
              </Btn>
            )}
          </div>
        </div>
      )}
      {hover && <StyleHoverCard s={hover.s} x={hover.x} y={hover.y} />}
    </div>
  );
}

function PreviewBar() {
  const preview = useStudio((s) => s.preview);
  const bundle = useStudio((s) => s.bundle);
  if (!preview || !bundle) return null;
  const v = bundle.versions.find((x) => x.id === preview.versionId);
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 10px", background: "rgba(212,178,106,.1)", borderBottom: "1px solid rgba(212,178,106,.35)" }} data-testid="preview-bar">
      <Icon name="eye" size={14} />
      <span style={{ color: "var(--tx)" }}>
        Previewing <b>{preview.label}</b>. Your timeline is untouched until you approve.
      </span>
      {v?.explanation && (
        <span style={{ color: "var(--tx3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }} title={v.explanation}>
          {v.explanation}
        </span>
      )}
      <div style={{ flex: v?.explanation ? undefined : 1 }} />
      {v?.status === "proposed" ? (
        <>
          <Btn kind="primary" onClick={() => void decideVersion(preview.versionId, "approve")} data-testid="preview-approve">
            Approve
          </Btn>
          <Btn kind="ghost" onClick={() => void decideVersion(preview.versionId, "reject")}>
            Reject
          </Btn>
        </>
      ) : (
        <Btn onClick={() => void decideVersion(preview.versionId, "restore")}>Restore this version</Btn>
      )}
      <Btn kind="ghost" onClick={() => useStudio.getState().exitPreview()} data-testid="preview-exit">
        Back to my timeline
      </Btn>
    </div>
  );
}

function Editor() {
  const assets = useStudio((s) => s.assets);
  const right = useStudio((s) => s.rightPanel);
  const set = useStudio((s) => s.set);
  const [tlH, setTlH] = useState(300);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "264px 1fr 340px", gridTemplateRows: `1fr 4px ${tlH}px`, minHeight: 0, height: "100%" }}>
      <div className="st-panel" style={{ gridRow: "1 / 4", borderRight: "1px solid var(--line)", minHeight: 0 }}>
        <Library />
      </div>
      <div style={{ display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0 }}>
        <PreviewBar />
        <div style={{ flex: 1, minHeight: 0, display: "grid" }}>
          <Monitor assets={assets} />
        </div>
      </div>
      <div className="st-panel" style={{ borderLeft: "1px solid var(--line)", display: "grid", gridTemplateRows: "auto 1fr", minHeight: 0 }}>
        <div style={{ display: "flex", borderBottom: "1px solid var(--line)" }}>
          {(["director", "inspector"] as const).map((p) => (
            <button key={p} type="button" className={`st-tab ${right === p ? "is-on" : ""}`} style={{ flex: 1, height: 32, borderRadius: 0 }} onClick={() => set({ rightPanel: p })} data-testid={`panel-${p}`}>
              {p === "director" ? "AI Director" : "Inspector"}
            </button>
          ))}
        </div>
        <div className="st-scroll" style={{ minHeight: 0 }}>
          {right === "director" ? <Director /> : <Inspector assets={assets} />}
        </div>
      </div>
      <div
        style={{ gridColumn: "2 / 4", cursor: "row-resize", background: "var(--line)" }}
        onPointerDown={(e) => {
          const y0 = e.clientY;
          const h0 = tlH;
          const move = (ev: PointerEvent) => setTlH(Math.max(160, Math.min(window.innerHeight - 260, h0 - (ev.clientY - y0))));
          const up = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }}
      />
      <div style={{ gridColumn: "2 / 4", minHeight: 0, minWidth: 0, display: "grid" }}>
        <TimelineView assets={assets} />
      </div>
    </div>
  );
}

export function StudioApp() {
  const state = useStudio((s) => s.state);
  const bundle = useStudio((s) => s.bundle);
  const tab = useStudio((s) => s.tab);
  const toast = useStudio((s) => s.toast);
  const { setTab } = useStudio.getState();
  const [boot, setBoot] = useState<"loading" | "ready" | "error">("loading");
  const [bootErr, setBootErr] = useState("");
  const [renaming, setRenaming] = useState(false);
  useEditorKeys();

  useEffect(() => {
    (async () => {
      try {
        const s = useStudio.getState();
        await Promise.all([s.loadState(), s.loadAssets()]);
        const st = useStudio.getState().state!;
        let pid: string | null = null;
        try {
          pid = localStorage.getItem("studio:lastProject");
        } catch {
          /* ignore */
        }
        const active = st.projects.filter((p) => p.status !== "archived");
        if (!pid || !st.projects.some((p) => p.id === pid)) pid = [...active].sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0]?.id ?? null;
        if (!pid) {
          const r = await post<{ project: { id: string } }>("/api/studio/projects", { name: "My first project", aspect: "9:16" });
          pid = r.project.id;
          await s.loadState();
        }
        await s.openProject(pid);
        setBoot("ready");
      } catch (e) {
        setBootErr((e as Error).message);
        setBoot("error");
      }
    })();
  }, []);

  // live updates: project (jobs, messages, proposals), library and team state
  useEffect(() => {
    if (boot !== "ready") return;
    let n = 0;
    const t = setInterval(() => {
      const s = useStudio.getState();
      if (document.hidden) return;
      n++;
      void s.refreshProject().catch(() => {});
      if (n % 2 === 0) void s.loadAssets().catch(() => {});
      if (n % 5 === 0) void s.loadState().catch(() => {});
    }, 2500);
    return () => clearInterval(t);
  }, [boot]);

  if (boot === "loading")
    return (
      <div className="studio" style={{ display: "grid", placeItems: "center" }}>
        <Spinner />
      </div>
    );
  if (boot === "error")
    return (
      <div className="studio" style={{ display: "grid", placeItems: "center" }}>
        <div style={{ textAlign: "center", lineHeight: 1.6 }}>
          <div style={{ color: "var(--bad)" }}>The studio could not start: {bootErr}</div>
          <Btn onClick={() => location.reload()}>Try again</Btn>
        </div>
      </div>
    );

  const activeJobs = bundle?.jobs.filter((j) => j.status === "running" || j.status === "queued").length ?? 0;
  const persistent = state?.health.storage.persistent;
  return (
    <div className="studio" data-testid="studio">
      <header className="st-top">
        <a href="/" className="st-brand" title="Back to the HQ" style={{ textDecoration: "none" }}>
          <Icon name="back" size={14} /> HQ
        </a>
        <span style={{ fontWeight: 600, letterSpacing: "0.08em", fontSize: 11, color: "var(--acc)" }}>CINEMATIC STUDIO</span>
        <span style={{ width: 1, height: 18, background: "var(--line2)" }} />
        {bundle &&
          (renaming ? (
            <input
              className="st-input"
              autoFocus
              defaultValue={bundle.project.name}
              style={{ width: 220, height: 24 }}
              onBlur={async (e) => {
                setRenaming(false);
                if (e.target.value.trim() && e.target.value !== bundle.project.name) {
                  await patch(`/api/studio/projects/${bundle.project.id}`, { name: e.target.value.trim() });
                  void useStudio.getState().refreshProject();
                  void useStudio.getState().loadState();
                }
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
          ) : (
            <span style={{ color: "var(--tx)", fontWeight: 500, cursor: "text" }} onDoubleClick={() => setRenaming(true)} title="Double-click to rename" data-testid="project-name">
              {bundle.project.name}
            </span>
          ))}
        <StyleChip />
        <nav className="st-tabs" style={{ marginLeft: 8 }}>
          {TABS.map((t) => (
            <button key={t.id} type="button" className={`st-tab ${tab === t.id ? "is-on" : ""}`} onClick={() => setTab(t.id)} data-tab={t.id}>
              <Icon name={t.icon} size={14} /> {t.label}
              {t.id === "queue" && activeJobs > 0 && <span className="st-count">{activeJobs}</span>}
            </button>
          ))}
        </nav>
        <div style={{ flex: 1 }} />
        <PlanButton />
        {!persistent && (
          <span style={{ cursor: "pointer" }} onClick={() => useStudio.setState({ planOpen: true })} title="Media and projects are on a temporary disk and are wiped when the app updates or restarts. Click to see how to keep them.">
            <Badge tone="warn">Temporary storage</Badge>
          </span>
        )}
        <span style={{ cursor: "pointer" }} onClick={() => useStudio.setState({ planOpen: true })} title={state?.health.ai.status === "connected" ? `AI connected (${state.health.ai.model})` : "AI is locked. Click to see what it unlocks."}>
          <Badge tone={state?.health.ai.status === "connected" ? "ok" : "warn"}>{state?.health.ai.status === "connected" ? "AI on" : "AI off"}</Badge>
        </span>
        <SaveIndicator />
        <a className="st-iconbtn" href="/api/studio/backup" title="Download a backup of all projects, styles and analyses (JSON)">
          <Icon name="download" size={15} />
        </a>
      </header>
      <main style={{ minHeight: 0, minWidth: 0, overflow: "hidden" }}>
        {tab === "edit" && <Editor />}
        {tab === "references" && <ReferenceVault />}
        {tab === "styles" && <PromptVault />}
        {tab === "footage" && <FootageInventory />}
        {tab === "queue" && <Queue />}
        {tab === "export" && <ExportCenter />}
        {tab === "team" && <Team />}
      </main>
      <PlanPanel />
      {toast && (
        <div className={`st-toast ${toast.tone === "error" ? "is-error" : ""}`} onClick={() => useStudio.setState({ toast: null })} data-testid="toast">
          {toast.text}
        </div>
      )}
    </div>
  );
}
