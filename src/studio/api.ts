"use client";

import type { Analysis, Asset, Collection, ExportProfile, ExportRecord, Job, MediaMetrics, Project, Style, StyleVersion, Timeline, TimelineVersion } from "@/domain/studio/types";

export type AssetV = Asset & { urls: { play: string | null; original: string | null; thumb: string | null; strip: string | null; peaks: string | null }; collections: string[] };
export type StyleV = Style & { thumb: string | null; collections: string[] };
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
export interface AgentState {
  id: string;
  name: string;
  responsibility: string;
  tools: string[];
  permissions: string[];
  hqDesk: string | null;
  state: "working" | "awaiting_review" | "queued" | "idle";
  current: { id: string; title: string; progress: number; detail: string; projectId: string | null } | null;
  queued: number;
  waiting: number;
  completed: number;
  lastActivity: { created_at: string; text: string } | null;
}
export interface Health {
  ai: { status: string; model: string; fix?: string };
  storage: { persistent: boolean; dataDir: string };
  inbox: string;
  generators: { name: string; env: string; connected: boolean; capabilities: string[] }[];
}
export interface StudioState {
  projects: Project[];
  styles: StyleV[];
  collections: Collection[];
  agents: AgentState[];
  roster: { id: string; name: string }[];
  profiles: ExportProfile[];
  health: Health;
}
export interface ProjectBundle {
  project: Project;
  timeline: Timeline;
  revision: number;
  savedAt: string;
  assets: AssetV[];
  versions: TimelineVersion[];
  messages: DirectorMessage[];
  exports: ExportRecord[];
  jobs: Job[];
}
export interface AssetDetail {
  asset: AssetV;
  metrics: MediaMetrics | null;
  analyses: Analysis[];
  framesBase: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

export const get = <T>(url: string) => api<T>(url);
export const post = <T>(url: string, json: unknown) => api<T>(url, { method: "POST", json });
export const put = <T>(url: string, json: unknown) => api<T>(url, { method: "PUT", json });
export const patch = <T>(url: string, json: unknown) => api<T>(url, { method: "PATCH", json });

export type { Analysis, Asset, Collection, ExportProfile, ExportRecord, Job, MediaMetrics, Project, Style, StyleVersion, Timeline, TimelineVersion };
