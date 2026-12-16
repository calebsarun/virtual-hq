"use client";

import { LockedNote } from "./Plan";
import { useEffect, useRef, useState } from "react";
import { get, post, type DirectorMessage } from "./api";
import { useStudio } from "./store";
import { Badge, Btn, Progress, Spinner, ago } from "./ui";

const QUICK = [
  "Build a first edit from all the footage in this project using the project style.",
  "Make the opening stronger: start on the best-looking shot.",
  "Tighten the pacing to match the reference.",
  "Remove shaky, blurry or repeated shots.",
  "Give me three alternative versions with different openings.",
  "Add titles and subtitles where they help the story.",
  "Make the colour grade warmer and more cinematic.",
];

export async function previewVersion(versionId: string, label: string) {
  const r = await get<{ meta: unknown; timeline: import("@/domain/studio/types").Timeline }>(`/api/studio/versions/${versionId}`);
  useStudio.getState().enterPreview({ versionId, label, timeline: r.timeline });
}

export async function decideVersion(versionId: string, action: "approve" | "reject" | "restore") {
  const s = useStudio.getState();
  if (action !== "reject") {
    const { flushSave } = await import("./store");
    await flushSave();
  }
  const r = await post<{ ok: boolean; revision?: number; timeline?: import("@/domain/studio/types").Timeline }>(`/api/studio/versions/${versionId}`, { action });
  if (s.preview) useStudio.setState({ timeline: s.preview.saved, preview: null });
  if (r.timeline && r.revision) {
    const cur = useStudio.getState().timeline;
    useStudio.setState({ timeline: r.timeline, revision: r.revision, undo: cur ? [...useStudio.getState().undo, cur] : [], redo: [], saveState: "saved" });
  }
  s.flash(action === "approve" ? "Approved. The edit is now on your timeline (the previous one is kept as a version)." : action === "restore" ? "Version restored. The previous timeline was kept." : "Proposal rejected. Nothing changed.");
  await s.refreshProject();
}

export function Director() {
  const bundle = useStudio((s) => s.bundle);
  const state = useStudio((s) => s.state);
  const preview = useStudio((s) => s.preview);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const messages = bundle?.messages ?? [];
  const jobs = bundle?.jobs ?? [];
  const active = jobs.filter((j) => (j.type === "director" || j.type === "auto_assemble") && (j.status === "queued" || j.status === "running"));

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length, active.length]);

  if (!bundle) return null;
  const aiOk = state?.health.ai.status === "connected";

  const send = async (msg: string) => {
    if (!msg.trim()) return;
    setBusy(true);
    try {
      const s = useStudio.getState();
      const { flushSave } = await import("./store");
      await flushSave();
      await post(`/api/studio/projects/${bundle.project.id}/director`, { message: msg, playhead: s.playhead, selection: s.selection });
      setText("");
      await s.refreshProject();
    } catch (e) {
      useStudio.getState().flash((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const assemble = async () => {
    const s = useStudio.getState();
    try {
      await post(`/api/studio/projects/${bundle.project.id}/assemble`, { styleId: bundle.project.styleId, aspect: s.timeline?.aspectLabel });
      s.flash("Auto-assemble started. The result arrives as a proposal to review.");
      await s.refreshProject();
    } catch (e) {
      s.flash((e as Error).message, "error");
    }
  };

  const versionStatus = (id: string) => bundle.versions.find((v) => v.id === id)?.status;

  return (
    <div style={{ display: "grid", gridTemplateRows: "auto 1fr auto", minHeight: 0, height: "100%" }} data-testid="director">
      <div className="st-section" style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <Badge tone={aiOk ? "ok" : "warn"}>{aiOk ? `Claude · ${state?.health.ai.model}` : "AI not connected"}</Badge>
        <div style={{ flex: 1 }} />
        <Btn kind="ghost" onClick={assemble} title="Rules-based first pass: picks the sharpest, best-exposed moments and cuts them to the style's rhythm. Works without AI." data-testid="auto-assemble">
          Auto-assemble
        </Btn>
      </div>
      <div ref={listRef} className="st-scroll" style={{ padding: 10, display: "grid", gap: 10, alignContent: "start" }}>
        {!messages.length && (
          <div style={{ color: "var(--tx3)", lineHeight: 1.6 }}>
            Ask for an edit in plain words. The director reads this project&apos;s footage reports, references, style and timeline, then makes real edits on a copy. You preview the copy and approve it before it replaces your timeline.
            {!aiOk && <LockedNote what="The Creative Director" />}
          </div>
        )}
        {messages.map((m) => (
          <Message key={m.id} m={m} versionStatus={versionStatus} previewing={preview?.versionId} />
        ))}
        {active.map((j) => (
          <div key={j.id} className="st-card" style={{ padding: 8, display: "grid", gap: 6 }}>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <Spinner />
              <span style={{ color: "var(--tx2)" }}>{j.detail || j.title}</span>
            </div>
            <Progress value={j.progress} />
          </div>
        ))}
      </div>
      <div style={{ borderTop: "1px solid var(--line)", padding: 8, display: "grid", gap: 6 }}>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {QUICK.slice(0, 4).map((q) => (
            <button key={q} type="button" className="st-badge st-badge-muted" style={{ cursor: "pointer", border: "none" }} onClick={() => setText(q)} title={q}>
              {q.split(":")[0].slice(0, 34)}
              {q.length > 34 ? "…" : ""}
            </button>
          ))}
        </div>
        <textarea
          className="st-input"
          rows={3}
          placeholder="e.g. Cut this to 15 seconds for Reels, open on the drone shot, warm grade"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send(text);
          }}
          data-testid="director-input"
        />
        <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
          <span style={{ color: "var(--tx3)", fontSize: 10.5, alignSelf: "center", marginRight: "auto" }}>⌘↵ to send</span>
          <Btn kind="primary" disabled={busy || !text.trim()} onClick={() => void send(text)} data-testid="director-send">
            Send
          </Btn>
        </div>
      </div>
    </div>
  );
}

function Message({ m, versionStatus, previewing }: { m: DirectorMessage; versionStatus: (id: string) => string | undefined; previewing?: string }) {
  const [open, setOpen] = useState(false);
  const who = m.role === "user" ? "You" : m.role === "director" ? "Creative Director" : "Studio";
  const st = m.proposalVersionId ? versionStatus(m.proposalVersionId) : undefined;
  return (
    <div style={{ display: "grid", gap: 4, justifyItems: m.role === "user" ? "end" : "start" }}>
      <div style={{ fontSize: 10.5, color: "var(--tx3)" }}>
        {who} · {ago(m.createdAt)}
      </div>
      <div className="st-prose" style={{ background: m.role === "user" ? "var(--bg4)" : "var(--bg2)", border: "1px solid var(--line)", borderRadius: 6, padding: "7px 9px", maxWidth: "100%", fontSize: 12 }}>
        {m.text}
      </div>
      {!!m.operations?.length && (
        <div style={{ width: "100%" }}>
          <button type="button" className="st-btn st-btn-ghost" style={{ height: 22 }} onClick={() => setOpen(!open)}>
            {open ? "Hide" : "Show"} {m.operations.length} timeline operations
          </button>
          {open && (
            <ol className="st-mono" style={{ margin: "4px 0 0 16px", color: "var(--tx2)", fontSize: 10.5, lineHeight: 1.6 }}>
              {m.operations.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ol>
          )}
        </div>
      )}
      {m.proposalVersionId && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {st === "proposed" ? (
            <>
              <Btn onClick={() => void previewVersion(m.proposalVersionId!, "Proposed edit")} className={previewing === m.proposalVersionId ? "is-on" : ""} data-testid="proposal-preview">
                Preview
              </Btn>
              <Btn kind="primary" onClick={() => void decideVersion(m.proposalVersionId!, "approve")} data-testid="proposal-approve">
                Approve
              </Btn>
              <Btn kind="ghost" onClick={() => void decideVersion(m.proposalVersionId!, "reject")}>
                Reject
              </Btn>
            </>
          ) : (
            <Badge tone={st === "rejected" ? "muted" : "ok"}>{st === "rejected" ? "Rejected" : "Approved"}</Badge>
          )}
        </div>
      )}
      {!!m.variants?.length && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {m.variants.map((v, i) => (
            <Btn key={v} kind="ghost" onClick={() => void previewVersion(v, `Variant ${i + 1}`)}>
              Variant {i + 1}
              {versionStatus(v) === "saved" ? " ✓" : ""}
            </Btn>
          ))}
        </div>
      )}
    </div>
  );
}
