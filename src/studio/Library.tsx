"use client";

import { useMemo, useState } from "react";
import type { AssetKind } from "@/domain/studio/types";
import { patch, post, type AssetV } from "./api";
import { type LibrarySection, useStudio } from "./store";
import { ASSET_MIME } from "./TimelineView";
import { uploadFile, type UploadProgress } from "./upload";
import { Badge, Btn, Icon, IconBtn, PanelHead, Progress, ago, secs } from "./ui";

const SECTIONS: { group: string; items: { id: LibrarySection; label: string; icon: string }[] }[] = [
  {
    group: "Projects",
    items: [
      { id: "projects:all", label: "All projects", icon: "folder" },
      { id: "projects:active", label: "Active projects", icon: "film" },
      { id: "projects:recent", label: "Recent projects", icon: "retry" },
      { id: "projects:archived", label: "Archived projects", icon: "archive" },
    ],
  },
  {
    group: "Media",
    items: [
      { id: "media:footage", label: "Uploaded footage", icon: "video" },
      { id: "media:reference", label: "Reference videos", icon: "vault" },
      { id: "media:generated", label: "Generated videos", icon: "spark" },
      { id: "media:export", label: "Exported videos", icon: "export" },
      { id: "media:audio", label: "Audio library", icon: "audio" },
      { id: "media:brand", label: "Brand assets", icon: "grid" },
    ],
  },
  {
    group: "Styles",
    items: [
      { id: "styles:saved", label: "Saved cinematic styles", icon: "brush" },
      { id: "styles:prompts", label: "Prompt library", icon: "book" },
    ],
  },
];

const KIND_OF: Partial<Record<LibrarySection, AssetKind>> = {
  "media:footage": "footage",
  "media:reference": "reference",
  "media:generated": "generated",
  "media:export": "export",
  "media:audio": "audio",
  "media:brand": "brand",
};

export function statusText(a: AssetV) {
  switch (a.status) {
    case "uploading":
      return "Uploading";
    case "awaiting_file":
      return "Waiting for the file";
    case "processing":
      return "Processing";
    case "ready":
      return a.analysisStatus === "analyzing" || a.analysisStatus === "queued" ? "Analysing" : a.analysisStatus === "done" ? "Analysed" : "Ready";
    case "failed":
      return "Failed";
    default:
      return a.status;
  }
}

export function UploadDialog({ kind, projectId, existing, onClose }: { kind: AssetKind; projectId: string | null; existing?: AssetV | null; onClose: () => void }) {
  const [k, setK] = useState<AssetKind>(existing?.kind ?? kind);
  const [files, setFiles] = useState<File[]>([]);
  const [rights, setRights] = useState(false);
  const [desc, setDesc] = useState("");
  const [progress, setProgress] = useState<Record<string, UploadProgress>>({});
  const [busy, setBusy] = useState(false);
  const flash = useStudio((s) => s.flash);
  const start = async () => {
    setBusy(true);
    try {
      for (const f of files) {
        await uploadFile(f, { kind: k, projectId: existing ? existing.projectId : projectId, description: desc, existingAssetId: existing?.id ?? null, sourceUrl: existing?.sourceUrl ?? null, onProgress: (p) => setProgress((x) => ({ ...x, [f.name]: p })) });
      }
      flash(`${files.length} file${files.length === 1 ? "" : "s"} uploaded. Processing starts now.`);
      await useStudio.getState().loadAssets();
      void useStudio.getState().refreshProject();
      onClose();
    } catch (e) {
      flash((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="st-modal-back" onClick={busy ? undefined : onClose}>
      <div className="st-modal" style={{ width: 480 }} onClick={(e) => e.stopPropagation()}>
        <PanelHead title={existing ? `Upload the file for "${existing.name}"` : "Upload media"}>
          <IconBtn icon="close" label="Close" onClick={onClose} disabled={busy} />
        </PanelHead>
        <div style={{ padding: 14, display: "grid", gap: 10 }}>
          {!existing && (
            <select className="st-input" value={k} onChange={(e) => setK(e.target.value as AssetKind)}>
              <option value="footage">Footage (my own clips)</option>
              <option value="reference">Reference video (style inspiration)</option>
              <option value="audio">Audio / music</option>
              <option value="brand">Brand asset (logo, image)</option>
              <option value="generated">Generated video (from an AI generator)</option>
            </select>
          )}
          <label
            className="st-card"
            style={{ padding: 18, textAlign: "center", borderStyle: "dashed", cursor: "pointer", color: "var(--tx2)" }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              setFiles(Array.from(e.dataTransfer.files));
            }}
          >
            <input type="file" multiple={!existing} hidden accept="video/*,audio/*,image/*,.mov,.mkv,.mts" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} data-testid="upload-input" />
            <Icon name="upload" size={20} />
            <div style={{ marginTop: 6 }}>{files.length ? files.map((f) => f.name).join(", ") : "Drop files here or click to choose"}</div>
            <div style={{ fontSize: 10.5, color: "var(--tx3)", marginTop: 4 }}>MP4, MOV, MKV, WebM, MP3, WAV, M4A, PNG, JPG. Large files resume if the connection drops.</div>
          </label>
          {!existing && <input className="st-input" placeholder="Description (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} />}
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", color: "var(--tx2)", lineHeight: 1.5 }}>
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} data-testid="rights" />
            <span>I own this media or have permission to use it. (Reference videos are kept privately for study; originals are stored read-only and never changed.)</span>
          </label>
          {Object.values(progress).map((p) => (
            <div key={p.name} style={{ display: "grid", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--tx2)" }}>
                <span>{p.name}</span>
                <span>{p.state === "retrying" ? "Connection dropped, resuming…" : `${Math.round((p.sent / p.size) * 100)}%`}</span>
              </div>
              <Progress value={p.sent / p.size} tone={p.state === "failed" ? "bad" : "accent"} />
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
            <Btn kind="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Btn>
            <Btn kind="primary" disabled={!files.length || !rights || busy} onClick={() => void start()} data-testid="upload-start">
              {busy ? "Uploading…" : "Upload"}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AssetRow({ a, onOpen, compact }: { a: AssetV; onOpen?: () => void; compact?: boolean }) {
  const playable = a.status === "ready" && a.media && a.kind !== "export";
  return (
    <div
      className="st-row"
      draggable={Boolean(playable)}
      onDragStart={(e) => {
        e.dataTransfer.setData(ASSET_MIME, a.id);
        e.dataTransfer.effectAllowed = "copy";
      }}
      onDoubleClick={onOpen}
      style={{ padding: "4px 8px", gap: 8, cursor: playable ? "grab" : "default" }}
      title={playable ? "Drag onto the timeline" : statusText(a)}
      data-asset={a.id}
    >
      <div className="st-thumb" style={{ width: compact ? 44 : 56, height: compact ? 25 : 32, borderRadius: 3, flex: "none", backgroundImage: a.urls.thumb ? `url(${a.urls.thumb})` : undefined, display: "grid", placeItems: "center", color: "var(--tx3)" }}>
        {!a.urls.thumb && <Icon name={a.kind === "audio" ? "audio" : "video"} size={14} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: "var(--tx)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {a.favorite && <span style={{ color: "var(--acc)" }}>★ </span>}
          {a.name}
        </div>
        <div style={{ color: "var(--tx3)", fontSize: 10.5, display: "flex", gap: 6 }}>
          {a.media ? (
            <span>
              {secs(a.media.duration)} · {a.media.hasVideo ? `${a.media.aspectLabel}` : "audio"}
            </span>
          ) : (
            <span>{a.platform !== "upload" ? a.platform : ""}</span>
          )}
          <span style={{ color: a.status === "failed" ? "var(--bad)" : a.status === "ready" ? "var(--tx3)" : "var(--warn)" }}>{statusText(a)}</span>
        </div>
      </div>
    </div>
  );
}

export function Library() {
  const state = useStudio((s) => s.state);
  const section = useStudio((s) => s.section);
  const assets = useStudio((s) => s.assets);
  const projectId = useStudio((s) => s.projectId);
  const { setSection, openProject, setTab, loadState, flash } = useStudio.getState();
  const [q, setQ] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [scope, setScope] = useState<"project" | "all">("all");
  const [collection, setCollection] = useState("");
  const [upload, setUpload] = useState<AssetKind | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [name, setName] = useState("");
  const bundle = useStudio((s) => s.bundle);
  const projectAssetIds = useMemo(() => new Set(bundle?.assets.map((a) => a.id) ?? []), [bundle]);

  const kind = KIND_OF[section];
  const list = useMemo(() => {
    let l = assets.filter((a) => (kind ? a.kind === kind : false));
    if (scope === "project") l = l.filter((a) => projectAssetIds.has(a.id));
    if (favOnly) l = l.filter((a) => a.favorite);
    if (collection) l = l.filter((a) => a.collections.includes(collection));
    if (q) {
      const s = q.toLowerCase();
      l = l.filter((a) => [a.name, a.description, ...a.tags, a.platform].join(" ").toLowerCase().includes(s));
    }
    return l;
  }, [assets, kind, scope, favOnly, collection, q, projectAssetIds]);

  const projects = useMemo(() => {
    let p = state?.projects ?? [];
    if (section === "projects:active") p = p.filter((x) => x.status === "active");
    if (section === "projects:archived") p = p.filter((x) => x.status === "archived");
    else p = p.filter((x) => x.status !== "archived");
    if (section === "projects:recent") p = [...p].sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(0, 8);
    if (q) p = p.filter((x) => x.name.toLowerCase().includes(q.toLowerCase()));
    return p;
  }, [state, section, q]);

  const styles = useMemo(() => {
    let s = (state?.styles ?? []).filter((x) => !x.archived);
    if (section === "styles:saved") s = s.filter((x) => !x.isTemplate);
    if (favOnly) s = s.filter((x) => x.favorite);
    if (q) s = s.filter((x) => [x.body.name, x.body.category, ...x.body.tags].join(" ").toLowerCase().includes(q.toLowerCase()));
    return s;
  }, [state, section, favOnly, q]);

  const createProject = async () => {
    if (!name.trim()) return;
    const r = await post<{ project: { id: string } }>("/api/studio/projects", { name: name.trim(), aspect: "9:16" });
    setName("");
    setNewProject(false);
    await loadState();
    await openProject(r.project.id);
    setTab("edit");
  };

  const counts = (id: LibrarySection) => {
    const k = KIND_OF[id];
    if (k) return assets.filter((a) => a.kind === k).length;
    if (id.startsWith("projects")) return null;
    return null;
  };

  return (
    <div style={{ display: "grid", gridTemplateRows: "auto auto 1fr", minHeight: 0, height: "100%" }} data-testid="library">
      <div style={{ padding: 8, display: "flex", gap: 6, borderBottom: "1px solid var(--line)" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <span style={{ position: "absolute", left: 7, top: 5, color: "var(--tx3)" }}>
            <Icon name="search" size={14} />
          </span>
          <input className="st-input" style={{ paddingLeft: 26 }} placeholder="Search library" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <IconBtn icon={favOnly ? "starFill" : "star"} label="Favourites only" active={favOnly} onClick={() => setFavOnly(!favOnly)} />
        <IconBtn icon="upload" label="Upload media" onClick={() => setUpload(kind && kind !== "export" ? kind : "footage")} data-testid="library-upload" />
      </div>
      <div className="st-scroll" style={{ maxHeight: "44vh", overflowX: "hidden", borderBottom: "1px solid var(--line)", padding: "4px 4px 8px" }}>
        {SECTIONS.map((g) => (
          <div key={g.group}>
            <div className="st-label" style={{ padding: "8px 8px 4px" }}>
              {g.group}
            </div>
            {g.items.map((it) => (
              <div key={it.id} className={`st-row ${section === it.id ? "is-on" : ""}`} onClick={() => setSection(it.id)} style={{ padding: "4px 8px" }} data-section={it.id}>
                <Icon name={it.icon} size={14} />
                <span style={{ flex: 1 }}>{it.label}</span>
                <span style={{ color: "var(--tx3)", fontSize: 10.5 }}>{counts(it.id) ?? ""}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="st-scroll" style={{ padding: 4, minHeight: 0, overflowX: "hidden" }}>
        {section.startsWith("projects") && (
          <>
            <div style={{ padding: 4 }}>
              {newProject ? (
                <div style={{ display: "flex", gap: 4 }}>
                  <input className="st-input" autoFocus placeholder="Project name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void createProject()} data-testid="new-project-name" />
                  <Btn kind="primary" onClick={() => void createProject()}>
                    Create
                  </Btn>
                </div>
              ) : (
                <Btn onClick={() => setNewProject(true)} style={{ width: "100%" }} data-testid="new-project">
                  + New project
                </Btn>
              )}
            </div>
            {projects.map((p) => (
              <div key={p.id} className={`st-row ${p.id === projectId ? "is-on" : ""}`} onClick={() => void openProject(p.id).then(() => setTab("edit"))} style={{ padding: "5px 8px" }}>
                <Icon name="film" size={14} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: "var(--tx)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
                  <div style={{ color: "var(--tx3)", fontSize: 10.5 }}>Edited {ago(p.updatedAt)}</div>
                </div>
                <IconBtn
                  icon="copy"
                  label="Duplicate project"
                  onClick={async (e) => {
                    e.stopPropagation();
                    await post(`/api/studio/projects/${p.id}`, { action: "duplicate" });
                    flash("Project duplicated");
                    void loadState();
                  }}
                />
                <IconBtn
                  icon="archive"
                  label={p.status === "archived" ? "Restore project" : "Archive project"}
                  onClick={async (e) => {
                    e.stopPropagation();
                    await patch(`/api/studio/projects/${p.id}`, { status: p.status === "archived" ? "active" : "archived" });
                    void loadState();
                  }}
                />
              </div>
            ))}
          </>
        )}
        {kind && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, padding: 4 }}>
              <select className="st-input" value={scope} onChange={(e) => setScope(e.target.value as "project" | "all")}>
                <option value="all">All media</option>
                <option value="project">This project</option>
              </select>
              <select className="st-input" value={collection} onChange={(e) => setCollection(e.target.value)}>
                <option value="">Any collection</option>
                {state?.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {!list.length && <div style={{ padding: 12, color: "var(--tx3)", lineHeight: 1.6 }}>{kind === "export" ? "Finished exports appear here." : "Nothing here yet. Upload with the button above, or drop files anywhere on this panel."}</div>}
            <div
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes("Files")) e.preventDefault();
              }}
              onDrop={(e) => {
                if (!e.dataTransfer.files.length) return;
                e.preventDefault();
                setUpload(kind === "export" ? "footage" : kind);
              }}
              style={{ minHeight: 80 }}
            >
              {list.map((a) => (
                <AssetRow
                  key={a.id}
                  a={a}
                  onOpen={() => {
                    if (a.kind === "reference") {
                      useStudio.setState({ focusAsset: a.id });
                      setTab("references");
                    } else if (a.kind === "footage" || a.kind === "generated") {
                      useStudio.setState({ focusAsset: a.id });
                      setTab("footage");
                    }
                  }}
                />
              ))}
            </div>
          </>
        )}
        {section.startsWith("styles") && (
          <>
            {styles.map((s) => (
              <div
                key={s.id}
                className="st-row"
                onClick={() => {
                  useStudio.setState({ focusStyle: s.id });
                  setTab("styles");
                }}
                style={{ padding: "5px 8px" }}
              >
                <Icon name={s.body.pkg ? "spark" : "brush"} size={14} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: "var(--tx)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {s.favorite && <span style={{ color: "var(--acc)" }}>★ </span>}
                    {s.body.name}
                  </div>
                  <div style={{ color: "var(--tx3)", fontSize: 10.5 }}>
                    {s.body.category} · v{s.currentVersion}
                  </div>
                </div>
                {s.body.pkg && <Badge tone="accent">#{s.body.pkg.number}</Badge>}
              </div>
            ))}
          </>
        )}
      </div>
      {upload && <UploadDialog kind={upload} projectId={projectId} onClose={() => setUpload(null)} />}
    </div>
  );
}
