import "server-only";
import { STYLE_PACKAGES } from "@/domain/studio/packages/red-type-desk-edit";
import { DEFAULT_COLLECTIONS, STYLE_TEMPLATES } from "@/domain/studio/templates";
import { emptyTimeline, normalizeTimeline } from "@/domain/studio/timeline";
import type { Analysis, Asset, Collection, ExportRecord, MediaMetrics, Project, Style, StyleBody, StyleVersion, Timeline, TimelineVersion } from "@/domain/studio/types";
import { all, getDb, id, now, one, run, tx } from "./db";

// ---------------------------------------------------------------- seed

let seeded = false;
export function ensureSeed() {
  if (seeded) return;
  seeded = true;
  const done = getDb().prepare("SELECT value FROM meta WHERE key = 'seed_v1'").get();
  if (!done) {
    tx(() => {
      for (const body of STYLE_TEMPLATES) createStyle(body, { isTemplate: true, author: "template", note: "Starter template" });
      for (const name of DEFAULT_COLLECTIONS) createCollection(name, "references");
      run("INSERT INTO meta (key, value) VALUES ('seed_v1', ?)", now());
    });
  }
  // Curated style packages: add any that are missing (never overwrite a user's edits).
  for (const body of STYLE_PACKAGES) {
    const key = `pkg_${body.pkg?.slug}`;
    if (!getDb().prepare("SELECT value FROM meta WHERE key = ?").get(key)) {
      tx(() => {
        const s = createStyle(body, { isTemplate: false, author: "template", note: `Style package #${body.pkg?.number} (curated)` });
        run("UPDATE styles SET data = ? WHERE id = ?", JSON.stringify({ ...s, favorite: true }), s.id);
        run("INSERT INTO meta (key, value) VALUES (?, ?)", key, s.id);
      });
    }
  }
}

// ---------------------------------------------------------------- projects

export function createProject(input: { name: string; description?: string; aspect?: string; styleId?: string | null }): Project {
  const t = now();
  const p: Project = { id: id("prj"), name: input.name.trim() || "Untitled project", description: input.description ?? "", status: "active", styleId: input.styleId ?? null, notes: "", ui: null, createdAt: t, updatedAt: t, openedAt: t };
  tx(() => {
    run("INSERT INTO projects (id, data, updated_at) VALUES (?, ?, ?)", p.id, JSON.stringify(p), t);
    const tl = { ...emptyTimeline(input.aspect ?? "9:16"), styleId: p.styleId };
    run("INSERT INTO timelines (project_id, data, revision, updated_at) VALUES (?, ?, 0, ?)", p.id, JSON.stringify(tl), t);
  });
  return p;
}

export const getProject = (pid: string) => one<Project>("SELECT data FROM projects WHERE id = ?", pid);
export const listProjects = () => all<Project>("SELECT data FROM projects ORDER BY updated_at DESC");

export function updateProject(pid: string, patch: Partial<Project>): Project {
  const p = getProject(pid);
  if (!p) throw new Error("Project not found");
  const next = { ...p, ...patch, id: p.id, updatedAt: now() };
  run("UPDATE projects SET data = ?, updated_at = ? WHERE id = ?", JSON.stringify(next), next.updatedAt, pid);
  return next;
}

export function duplicateProject(pid: string): Project {
  const p = getProject(pid);
  if (!p) throw new Error("Project not found");
  const copy = createProject({ name: `${p.name} (copy)`, description: p.description, styleId: p.styleId });
  const { timeline } = getTimeline(pid);
  saveTimeline(copy.id, timeline);
  // footage and references are shared: the copy links the same assets (and their immutable originals)
  for (const a of listAssets({ projectId: pid })) linkAsset(copy.id, a.id);
  return copy;
}

// ---------------------------------------------------------------- assets

export function createAsset(input: Partial<Asset> & Pick<Asset, "kind" | "name">): Asset {
  const t = now();
  const a: Asset = {
    id: id("ast"),
    kind: input.kind,
    name: input.name,
    status: input.status ?? "uploading",
    error: null,
    projectId: input.projectId ?? null,
    sourceUrl: input.sourceUrl ?? null,
    platform: input.platform ?? "upload",
    description: input.description ?? "",
    tags: input.tags ?? [],
    favorite: false,
    archived: false,
    originalFile: input.originalFile ?? null,
    media: input.media ?? null,
    analysisStatus: "none",
    createdAt: t,
    updatedAt: t,
    rightsConfirmed: input.rightsConfirmed ?? false,
    generatedBy: input.generatedBy ?? null,
  };
  run("INSERT INTO assets (id, kind, project_id, data, created_at) VALUES (?, ?, ?, ?, ?)", a.id, a.kind, a.projectId, JSON.stringify(a), t);
  return a;
}

export const getAsset = (aid: string) => one<Asset>("SELECT data FROM assets WHERE id = ?", aid);

export function updateAsset(aid: string, patch: Partial<Asset>): Asset {
  const a = getAsset(aid);
  if (!a) throw new Error("Asset not found");
  const next: Asset = { ...a, ...patch, id: a.id, updatedAt: now() };
  run("UPDATE assets SET data = ?, kind = ?, project_id = ? WHERE id = ?", JSON.stringify(next), next.kind, next.projectId, aid);
  return next;
}

/** Use a library asset in a project without moving or copying it. */
export function linkAsset(pid: string, aid: string) {
  run("INSERT OR IGNORE INTO project_assets (project_id, asset_id) VALUES (?, ?)", pid, aid);
}

export interface AssetFilter {
  kind?: string;
  projectId?: string;
  q?: string;
  tag?: string;
  favorite?: boolean;
  archived?: boolean;
  collectionId?: string;
}

export function listAssets(f: AssetFilter = {}): Asset[] {
  let rows = all<Asset>("SELECT data FROM assets ORDER BY created_at DESC");
  if (f.kind) rows = rows.filter((a) => a.kind === f.kind);
  if (f.projectId) {
    const linked = new Set(all<{ asset_id: string }>("SELECT json_object('asset_id', asset_id) AS data FROM project_assets WHERE project_id = ?", f.projectId).map((r) => r.asset_id));
    rows = rows.filter((a) => a.projectId === f.projectId || linked.has(a.id));
  }
  if (f.favorite) rows = rows.filter((a) => a.favorite);
  rows = rows.filter((a) => (f.archived ? a.archived : !a.archived));
  if (f.tag) rows = rows.filter((a) => a.tags.includes(f.tag!));
  if (f.collectionId) {
    const ids = new Set(collectionItems(f.collectionId));
    rows = rows.filter((a) => ids.has(a.id));
  }
  if (f.q) {
    const q = f.q.toLowerCase();
    rows = rows.filter((a) => [a.name, a.description, a.sourceUrl ?? "", a.platform, ...a.tags].join(" ").toLowerCase().includes(q));
  }
  return rows;
}

export const getMetrics = (aid: string) => one<MediaMetrics>("SELECT data FROM metrics WHERE asset_id = ?", aid);
export function setMetrics(aid: string, m: MediaMetrics) {
  run("INSERT INTO metrics (asset_id, data) VALUES (?, ?) ON CONFLICT(asset_id) DO UPDATE SET data = excluded.data", aid, JSON.stringify(m));
}

// ---------------------------------------------------------------- analyses

export function addAnalysis(input: Omit<Analysis, "id" | "version" | "createdAt">): Analysis {
  const row = getDb().prepare("SELECT MAX(version) AS v FROM analyses WHERE asset_id = ?").get(input.assetId) as { v: number | null };
  const a: Analysis = { ...input, id: id("ana"), version: (row.v ?? 0) + 1, createdAt: now() };
  run("INSERT INTO analyses (id, asset_id, version, data) VALUES (?, ?, ?, ?)", a.id, a.assetId, a.version, JSON.stringify(a));
  return a;
}
export const listAnalyses = (aid: string) => all<Analysis>("SELECT data FROM analyses WHERE asset_id = ? ORDER BY version DESC", aid);
export const latestAnalysis = (aid: string) => one<Analysis>("SELECT data FROM analyses WHERE asset_id = ? AND json_extract(data, '$.status') = 'done' ORDER BY version DESC LIMIT 1", aid);

// ---------------------------------------------------------------- styles (Prompt Vault)

export function createStyle(body: StyleBody, meta: { isTemplate?: boolean; author?: StyleVersion["author"]; note?: string; sourceAssetIds?: string[]; thumbnailAssetId?: string | null; combination?: Style["combination"] } = {}): Style {
  const t = now();
  const s: Style = {
    id: id("sty"),
    currentVersion: 1,
    favorite: false,
    isTemplate: meta.isTemplate ?? false,
    archived: false,
    thumbnailAssetId: meta.thumbnailAssetId ?? meta.sourceAssetIds?.[0] ?? null,
    sourceAssetIds: meta.sourceAssetIds ?? [],
    combination: meta.combination ?? null,
    createdAt: t,
    updatedAt: t,
    body,
  };
  const v: StyleVersion = { styleId: s.id, version: 1, body, note: meta.note ?? "Created", author: meta.author ?? "user", createdAt: t };
  run("INSERT INTO styles (id, data, updated_at) VALUES (?, ?, ?)", s.id, JSON.stringify(s), t);
  run("INSERT INTO style_versions (style_id, version, data) VALUES (?, ?, ?)", s.id, 1, JSON.stringify(v));
  return s;
}

export const getStyle = (sid: string) => one<Style>("SELECT data FROM styles WHERE id = ?", sid);
export const listStyles = () => all<Style>("SELECT data FROM styles ORDER BY updated_at DESC");
export const styleVersions = (sid: string) => all<StyleVersion>("SELECT data FROM style_versions WHERE style_id = ? ORDER BY version DESC", sid);
export const styleVersion = (sid: string, v: number) => one<StyleVersion>("SELECT data FROM style_versions WHERE style_id = ? AND version = ?", sid, v);

/** Editing a style never destroys the original: it appends a version and moves the pointer. */
export function updateStyleBody(sid: string, body: StyleBody, note: string, author: StyleVersion["author"] = "user"): Style {
  return tx(() => {
    const s = getStyle(sid);
    if (!s) throw new Error("Style not found");
    const version = s.currentVersion + 1;
    const t = now();
    run("INSERT INTO style_versions (style_id, version, data) VALUES (?, ?, ?)", sid, version, JSON.stringify({ styleId: sid, version, body, note, author, createdAt: t } satisfies StyleVersion));
    const next: Style = { ...s, body, currentVersion: version, updatedAt: t, isTemplate: false };
    run("UPDATE styles SET data = ?, updated_at = ? WHERE id = ?", JSON.stringify(next), t, sid);
    return next;
  });
}

export function updateStyleMeta(sid: string, patch: Partial<Pick<Style, "favorite" | "archived" | "thumbnailAssetId">>): Style {
  const s = getStyle(sid);
  if (!s) throw new Error("Style not found");
  const next = { ...s, ...patch };
  run("UPDATE styles SET data = ? WHERE id = ?", JSON.stringify(next), sid);
  return next;
}

export function duplicateStyle(sid: string): Style {
  const s = getStyle(sid);
  if (!s) throw new Error("Style not found");
  return createStyle({ ...structuredClone(s.body), name: `${s.body.name} (copy)` }, { note: `Duplicated from "${s.body.name}" v${s.currentVersion}`, sourceAssetIds: s.sourceAssetIds, thumbnailAssetId: s.thumbnailAssetId, combination: s.combination });
}

// ---------------------------------------------------------------- collections

export function createCollection(name: string, kind: Collection["kind"] = "references"): Collection {
  const c: Collection = { id: id("col"), name, kind, createdAt: now() };
  run("INSERT INTO collections (id, data) VALUES (?, ?)", c.id, JSON.stringify(c));
  return c;
}
export const listCollections = () => all<Collection>("SELECT data FROM collections ORDER BY json_extract(data, '$.name')");
export function collectionItems(cid: string): string[] {
  return (getDb().prepare("SELECT item_id FROM collection_items WHERE collection_id = ?").all(cid) as { item_id: string }[]).map((r) => r.item_id);
}
export function itemCollections(itemId: string): string[] {
  return (getDb().prepare("SELECT collection_id FROM collection_items WHERE item_id = ?").all(itemId) as { collection_id: string }[]).map((r) => r.collection_id);
}
export function setInCollection(cid: string, itemId: string, on: boolean) {
  if (on) run("INSERT OR IGNORE INTO collection_items (collection_id, item_id) VALUES (?, ?)", cid, itemId);
  else run("DELETE FROM collection_items WHERE collection_id = ? AND item_id = ?", cid, itemId);
}

// ---------------------------------------------------------------- timelines

export function getTimeline(pid: string): { timeline: Timeline; revision: number; updatedAt: string } {
  const r = getDb().prepare("SELECT data, revision, updated_at FROM timelines WHERE project_id = ?").get(pid) as { data: string; revision: number; updated_at: string } | undefined;
  if (!r) throw new Error("Project not found");
  return { timeline: JSON.parse(r.data) as Timeline, revision: r.revision, updatedAt: r.updated_at };
}

export class ConflictError extends Error {}

/** Autosave. With `expectedRevision`, a stale write (another tab) is refused instead of clobbering. */
export function saveTimeline(pid: string, tl: Timeline, expectedRevision?: number): number {
  const clean = normalizeTimeline(tl);
  return tx(() => {
    const cur = getDb().prepare("SELECT revision FROM timelines WHERE project_id = ?").get(pid) as { revision: number } | undefined;
    if (!cur) throw new Error("Project not found");
    if (expectedRevision != null && cur.revision !== expectedRevision) throw new ConflictError(`Timeline changed elsewhere (revision ${cur.revision})`);
    const rev = cur.revision + 1;
    const t = now();
    run("UPDATE timelines SET data = ?, revision = ?, updated_at = ? WHERE project_id = ?", JSON.stringify(clean), rev, t, pid);
    run("UPDATE projects SET updated_at = ? WHERE id = ?", t, pid);
    // anything used on the timeline becomes part of the project (shared, not copied)
    for (const aid of new Set(clean.clips.flatMap((c) => (c.type === "media" ? [c.assetId] : [])))) linkAsset(pid, aid);
    return rev;
  });
}

export function saveVersion(pid: string, tl: Timeline, meta: Pick<TimelineVersion, "label" | "source"> & { status?: TimelineVersion["status"]; explanation?: string | null }): TimelineVersion {
  const row = getDb().prepare("SELECT MAX(number) AS n FROM timeline_versions WHERE project_id = ?").get(pid) as { n: number | null };
  const v: TimelineVersion = { id: id("ver"), projectId: pid, number: (row.n ?? 0) + 1, label: meta.label, source: meta.source, status: meta.status ?? "saved", createdAt: now(), explanation: meta.explanation ?? null };
  run("INSERT INTO timeline_versions (id, project_id, number, meta, data) VALUES (?, ?, ?, ?, ?)", v.id, pid, v.number, JSON.stringify(v), JSON.stringify(normalizeTimeline(tl)));
  return v;
}

export function listVersions(pid: string): TimelineVersion[] {
  return (getDb().prepare("SELECT meta FROM timeline_versions WHERE project_id = ? ORDER BY number DESC").all(pid) as { meta: string }[]).map((r) => JSON.parse(r.meta));
}

export function getVersion(vid: string): { meta: TimelineVersion; timeline: Timeline } | null {
  const r = getDb().prepare("SELECT meta, data FROM timeline_versions WHERE id = ?").get(vid) as { meta: string; data: string } | undefined;
  return r ? { meta: JSON.parse(r.meta), timeline: JSON.parse(r.data) } : null;
}

export function setVersionStatus(vid: string, status: TimelineVersion["status"]) {
  const v = getVersion(vid);
  if (!v) throw new Error("Version not found");
  run("UPDATE timeline_versions SET meta = ? WHERE id = ?", JSON.stringify({ ...v.meta, status }), vid);
}

// ---------------------------------------------------------------- exports

export function createExport(e: ExportRecord) {
  run("INSERT INTO exports (id, project_id, created_at, data) VALUES (?, ?, ?, ?)", e.id, e.projectId, e.createdAt, JSON.stringify(e));
  return e;
}
export const getExport = (eid: string) => one<ExportRecord>("SELECT data FROM exports WHERE id = ?", eid);
export function updateExport(eid: string, patch: Partial<ExportRecord>) {
  const e = getExport(eid);
  if (!e) throw new Error("Export not found");
  const next = { ...e, ...patch };
  run("UPDATE exports SET data = ? WHERE id = ?", JSON.stringify(next), eid);
  return next;
}
export const listExports = (pid?: string) => (pid ? all<ExportRecord>("SELECT data FROM exports WHERE project_id = ? ORDER BY created_at DESC", pid) : all<ExportRecord>("SELECT data FROM exports ORDER BY created_at DESC"));

// ---------------------------------------------------------------- director conversation

export interface DirectorMessage {
  id: string;
  projectId: string;
  role: "user" | "director" | "system";
  text: string;
  createdAt: string;
  jobId?: string | null;
  proposalVersionId?: string | null;
  operations?: string[];
  variants?: string[];
}

export function addMessage(m: Omit<DirectorMessage, "id" | "createdAt">): DirectorMessage {
  const msg: DirectorMessage = { ...m, id: id("msg"), createdAt: now() };
  run("INSERT INTO messages (id, project_id, created_at, data) VALUES (?, ?, ?, ?)", msg.id, msg.projectId, msg.createdAt, JSON.stringify(msg));
  return msg;
}
export const listMessages = (pid: string) => all<DirectorMessage>("SELECT data FROM messages WHERE project_id = ? ORDER BY created_at ASC", pid);
export function updateMessage(mid: string, patch: Partial<DirectorMessage>) {
  const m = one<DirectorMessage>("SELECT data FROM messages WHERE id = ?", mid);
  if (!m) return;
  run("UPDATE messages SET data = ? WHERE id = ?", JSON.stringify({ ...m, ...patch }), mid);
}
