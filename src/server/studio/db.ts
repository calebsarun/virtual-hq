import "server-only";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR, ensureDirs } from "./config";

/**
 * The studio database: SQLite (built into Node) on the same disk as the media. Records are stored
 * as JSON documents with a few indexed columns. One file, transactional, easy to back up.
 */
let db: DatabaseSync | null = null;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, kind TEXT NOT NULL, project_id TEXT, data TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS assets_kind ON assets(kind);
CREATE INDEX IF NOT EXISTS assets_project ON assets(project_id);
CREATE TABLE IF NOT EXISTS metrics (asset_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS analyses (id TEXT PRIMARY KEY, asset_id TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS analyses_asset ON analyses(asset_id, version);
CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS collection_items (collection_id TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (collection_id, item_id));
CREATE TABLE IF NOT EXISTS styles (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS style_versions (style_id TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (style_id, version));
CREATE TABLE IF NOT EXISTS timelines (project_id TEXT PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS timeline_versions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, number INTEGER NOT NULL, meta TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS tv_project ON timeline_versions(project_id, number);
CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, status TEXT NOT NULL, type TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, created_at);
CREATE TABLE IF NOT EXISTS exports (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS messages_project ON messages(project_id, created_at);
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, agent TEXT NOT NULL, project_id TEXT, job_id TEXT, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_assets (project_id TEXT NOT NULL, asset_id TEXT NOT NULL, PRIMARY KEY (project_id, asset_id));
CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
`;

export function getDb(): DatabaseSync {
  if (db) return db;
  ensureDirs();
  db = new DatabaseSync(path.join(DATA_DIR, "studio.sqlite"));
  db.exec(SCHEMA);
  return db;
}

export const now = () => new Date().toISOString();

export function id(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

type Row = Record<string, unknown>;

export function all<T>(sql: string, ...params: (string | number | null)[]): T[] {
  return (getDb().prepare(sql).all(...params) as Row[]).map((r) => JSON.parse(String(r.data)) as T);
}

export function one<T>(sql: string, ...params: (string | number | null)[]): T | null {
  const r = getDb().prepare(sql).get(...params) as Row | undefined;
  return r ? (JSON.parse(String(r.data)) as T) : null;
}

export function run(sql: string, ...params: (string | number | null)[]) {
  return getDb().prepare(sql).run(...params);
}

export function tx<T>(fn: () => T): T {
  const d = getDb();
  d.exec("BEGIN");
  try {
    const out = fn();
    d.exec("COMMIT");
    return out;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export function logActivity(agent: string, text: string, projectId: string | null = null, jobId: string | null = null) {
  run("INSERT INTO activity (created_at, agent, project_id, job_id, text) VALUES (?, ?, ?, ?, ?)", now(), agent, projectId, jobId, text);
}

export function recentActivity(limit = 50, projectId?: string | null) {
  const d = getDb();
  const rows = projectId
    ? d.prepare("SELECT * FROM activity WHERE project_id = ? ORDER BY id DESC LIMIT ?").all(projectId, limit)
    : d.prepare("SELECT * FROM activity ORDER BY id DESC LIMIT ?").all(limit);
  return rows as { id: number; created_at: string; agent: string; project_id: string | null; job_id: string | null; text: string }[];
}
