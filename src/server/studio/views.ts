import "server-only";
import fs from "node:fs";
import { STUDIO_AGENTS } from "@/domain/studio/agents";
import type { Asset, Style } from "@/domain/studio/types";
import { aiConfigured, AI_MODEL, DATA_DIR, inboxToken, persistentStorage } from "./config";
import { recentActivity } from "./db";
import { listJobs } from "./jobs";
import * as repo from "./repo";
import { filmstripFile, peaksFile, proxyFile, thumbFile } from "./storage";

/** Asset as sent to the browser: adds URLs for its media variants. */
export function assetView(a: Asset) {
  const base = `/api/studio/media/${a.id}`;
  return {
    ...a,
    urls: {
      play: a.status === "ready" ? (fs.existsSync(proxyFile(a.id)) ? `${base}/proxy` : `${base}/original`) : null,
      original: a.originalFile ? `${base}/original` : null,
      thumb: fs.existsSync(thumbFile(a.id)) ? `${base}/thumb` : null,
      strip: fs.existsSync(filmstripFile(a.id)) ? `${base}/strip` : null,
      peaks: fs.existsSync(peaksFile(a.id)) ? `${base}/peaks` : null,
    },
    collections: repo.itemCollections(a.id),
  };
}

export function styleView(s: Style) {
  const thumb = s.thumbnailAssetId ? repo.getAsset(s.thumbnailAssetId) : null;
  return { ...s, thumb: thumb && fs.existsSync(thumbFile(thumb.id)) ? `/api/studio/media/${thumb.id}/thumb` : null, collections: repo.itemCollections(s.id) };
}

export function health() {
  return {
    ai: aiConfigured() ? { status: "connected", model: AI_MODEL } : { status: "not_configured", model: AI_MODEL, fix: "Add ANTHROPIC_API_KEY to the server's environment" },
    storage: { persistent: persistentStorage(), dataDir: persistentStorage() ? DATA_DIR : "(app folder: wiped on redeploy)" },
    inbox: inboxToken() ? "on" : "off",
    generators: generatorStatus(),
  };
}

export function generatorStatus() {
  const g = (name: string, env: string, caps: string[]) => ({ name, env, connected: Boolean(process.env[env]), capabilities: caps });
  return [
    g("Veo 3.1 (Google)", "GEMINI_API_KEY", ["text to video", "image to video", "reference images", "extend"]),
    g("Kling 3.0", "KLING_API_KEY", ["text to video", "image to video", "multi-shot"]),
    g("Runway", "RUNWAY_API_KEY", ["text to video", "image to video", "video to video"]),
    g("Sora 2 (OpenAI)", "OPENAI_API_KEY", ["text to video", "image to video"]),
  ];
}

/** Live state of each agent, computed from the jobs it is actually handling. */
export function agentStates() {
  const jobs = listJobs({ limit: 300 });
  const activity = recentActivity(60);
  return STUDIO_AGENTS.map((a) => {
    const mine = jobs.filter((j) => j.agent === a.id);
    const runningJob = mine.find((j) => j.status === "running");
    const queued = mine.filter((j) => j.status === "queued").length;
    const waiting = mine.filter((j) => j.status === "waiting").length;
    const done = mine.filter((j) => j.status === "done").length;
    return {
      id: a.id,
      name: a.name,
      responsibility: a.responsibility,
      tools: a.tools,
      permissions: a.permissions,
      hqDesk: a.hqDesk ?? null,
      state: runningJob ? "working" : waiting ? "awaiting_review" : queued ? "queued" : "idle",
      current: runningJob ? { id: runningJob.id, title: runningJob.title, progress: runningJob.progress, detail: runningJob.detail, projectId: runningJob.projectId } : null,
      queued,
      waiting,
      completed: done,
      lastActivity: activity.find((x) => x.agent === a.id) ?? null,
    };
  });
}
