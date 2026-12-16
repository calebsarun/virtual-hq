import "server-only";
import { agentById, agentForJob } from "@/domain/studio/agents";
import type { Job, JobStage, JobType } from "@/domain/studio/types";
import { all, id, logActivity, now, one, run } from "./db";
import { CancelledError } from "./ffmpeg";

/**
 * Durable production queue. Jobs live in SQLite, so a restart (deploy, crash, instance sleep)
 * picks them back up: anything that was running is re-queued on boot, up to 3 attempts.
 * Heavy media work runs one at a time; AI calls run two at a time; nothing blocks the web server.
 */
export interface JobContext {
  job: Job;
  signal: AbortSignal;
  progress: (p: number, detail?: string, stage?: JobStage) => void;
}
type Handler = (ctx: JobContext) => Promise<Record<string, unknown> | void>;

const handlers = new Map<JobType, Handler>();
const LANES: Record<string, { types: JobType[]; concurrency: number }> = {
  media: { types: ["ingest", "measure", "render", "auto_assemble"], concurrency: 1 },
  ai: { types: ["analyze_reference", "analyze_footage", "generate_style", "combine_styles", "director"], concurrency: 2 },
  net: { types: ["import_url", "generate_video"], concurrency: 2 },
};
const running = new Map<string, AbortController>();
const MAX_ATTEMPTS = 3;

export function registerHandler(type: JobType, h: Handler) {
  handlers.set(type, h);
}

const STAGE_FOR: Record<JobType, JobStage> = {
  ingest: "processing",
  measure: "analyzing",
  import_url: "awaiting_import",
  analyze_reference: "analyzing",
  analyze_footage: "analyzing",
  generate_style: "prompt_generation",
  combine_styles: "prompt_generation",
  director: "editing",
  auto_assemble: "editing",
  render: "rendering",
  generate_video: "processing",
};

export function enqueue(type: JobType, input: { title: string; projectId?: string | null; assetId?: string | null; payload?: Record<string, unknown>; cancelable?: boolean; agent?: string }): Job {
  const job: Job = {
    id: id("job"),
    type,
    stage: STAGE_FOR[type],
    status: "queued",
    agent: input.agent ?? agentForJob(type).id,
    projectId: input.projectId ?? null,
    assetId: input.assetId ?? null,
    title: input.title,
    progress: 0,
    detail: "Waiting in queue",
    payload: input.payload ?? {},
    result: null,
    error: null,
    attempts: 0,
    cancelable: input.cancelable ?? true,
    createdAt: now(),
    startedAt: null,
    finishedAt: null,
  };
  run("INSERT INTO jobs (id, status, type, created_at, data) VALUES (?, ?, ?, ?, ?)", job.id, job.status, job.type, job.createdAt, JSON.stringify(job));
  setTimeout(tick, 10);
  return job;
}

export const getJob = (jid: string) => one<Job>("SELECT data FROM jobs WHERE id = ?", jid);

export function listJobs(opts: { projectId?: string; limit?: number; active?: boolean } = {}): Job[] {
  let rows = all<Job>("SELECT data FROM jobs ORDER BY created_at DESC LIMIT ?", opts.limit ?? 200);
  if (opts.projectId) rows = rows.filter((j) => j.projectId === opts.projectId);
  if (opts.active) rows = rows.filter((j) => j.status === "queued" || j.status === "running" || j.status === "waiting");
  return rows;
}

export function updateJob(jid: string, patch: Partial<Job>): Job {
  const j = getJob(jid);
  if (!j) throw new Error("Job not found");
  const next = { ...j, ...patch };
  run("UPDATE jobs SET data = ?, status = ? WHERE id = ?", JSON.stringify(next), next.status, jid);
  return next;
}

export function cancelJob(jid: string): Job {
  const j = getJob(jid);
  if (!j) throw new Error("Job not found");
  if (!j.cancelable) throw new Error("This job cannot be cancelled safely");
  if (j.status === "queued" || j.status === "waiting") return updateJob(jid, { status: "cancelled", stage: "cancelled", detail: "Cancelled", finishedAt: now() });
  if (j.status === "running") {
    running.get(jid)?.abort();
    return updateJob(jid, { detail: "Cancelling…" });
  }
  return j;
}

export function retryJob(jid: string): Job {
  const j = getJob(jid);
  if (!j) throw new Error("Job not found");
  if (j.status !== "failed" && j.status !== "cancelled") throw new Error("Only failed or cancelled jobs can be retried");
  const next = updateJob(jid, { status: "queued", stage: STAGE_FOR[j.type], error: null, progress: 0, detail: "Retrying", attempts: 0, finishedAt: null });
  setTimeout(tick, 10);
  return next;
}

let recovered = false;
function recover() {
  if (recovered) return;
  recovered = true;
  for (const j of all<Job>("SELECT data FROM jobs WHERE status = 'running'")) {
    if (j.attempts >= MAX_ATTEMPTS) updateJob(j.id, { status: "failed", stage: "failed", error: "Interrupted too many times", finishedAt: now() });
    else updateJob(j.id, { status: "queued", detail: "Resuming after a restart" });
  }
}

function laneOf(type: JobType) {
  return Object.entries(LANES).find(([, l]) => l.types.includes(type))?.[0] ?? "media";
}

let ticking = false;
export async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    recover();
    const queued = all<Job>("SELECT data FROM jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 100");
    const busy: Record<string, number> = {};
    for (const jid of running.keys()) {
      const j = getJob(jid);
      if (j) busy[laneOf(j.type)] = (busy[laneOf(j.type)] ?? 0) + 1;
    }
    for (const j of queued) {
      const lane = laneOf(j.type);
      if ((busy[lane] ?? 0) >= LANES[lane].concurrency) continue;
      if (!handlers.has(j.type)) continue;
      busy[lane] = (busy[lane] ?? 0) + 1;
      void execute(j);
    }
  } finally {
    ticking = false;
  }
}

async function execute(j: Job) {
  const ac = new AbortController();
  running.set(j.id, ac);
  const agent = agentById(j.agent);
  updateJob(j.id, { status: "running", startedAt: now(), attempts: j.attempts + 1, detail: "Started" });
  logActivity(j.agent, `${agent?.name ?? j.agent} started: ${j.title}`, j.projectId, j.id);
  let lastWrite = 0;
  const ctx: JobContext = {
    job: j,
    signal: ac.signal,
    progress: (p, detail, stage) => {
      const t = Date.now();
      if (t - lastWrite < 400 && p < 1 && !stage) return;
      lastWrite = t;
      updateJob(j.id, { progress: Math.max(0, Math.min(1, p)), ...(detail ? { detail } : {}), ...(stage ? { stage } : {}) });
    },
  };
  try {
    const result = (await handlers.get(j.type)!(ctx)) ?? {};
    const cur = getJob(j.id)!;
    const waiting = cur.status === "waiting" || (result as { awaitingReview?: boolean }).awaitingReview;
    updateJob(j.id, {
      status: waiting ? "waiting" : "done",
      stage: waiting ? "awaiting_review" : "completed",
      progress: 1,
      result,
      detail: (result as { summary?: string }).summary ?? (waiting ? "Awaiting your review" : "Done"),
      finishedAt: now(),
    });
    logActivity(j.agent, `${agent?.name ?? j.agent} ${waiting ? "is waiting for your review" : "finished"}: ${j.title}`, j.projectId, j.id);
  } catch (e) {
    if (e instanceof CancelledError || ac.signal.aborted) {
      updateJob(j.id, { status: "cancelled", stage: "cancelled", detail: "Cancelled", finishedAt: now() });
      logActivity(j.agent, `Cancelled: ${j.title}`, j.projectId, j.id);
    } else {
      const msg = e instanceof Error ? e.message : String(e);
      updateJob(j.id, { status: "failed", stage: "failed", error: msg, detail: "Failed", finishedAt: now() });
      logActivity(j.agent, `Failed: ${j.title} (${msg.slice(0, 160)})`, j.projectId, j.id);
    }
  } finally {
    running.delete(j.id);
    setTimeout(tick, 10);
  }
}

let started = false;
export function startWorker() {
  if (started) return;
  started = true;
  recover();
  setInterval(() => void tick(), 1500).unref?.();
  void tick();
}

/** Mark a job as finished-but-waiting (e.g. an AI proposal awaiting approval). */
export function markWaiting(jid: string) {
  updateJob(jid, { status: "waiting", stage: "awaiting_review" });
}

/** Resolve a waiting job once the user approves or rejects. */
export function resolveWaiting(jid: string, outcome: "approved" | "rejected") {
  const j = getJob(jid);
  if (!j || j.status !== "waiting") return;
  updateJob(jid, { status: "done", stage: "completed", detail: outcome === "approved" ? "Approved" : "Rejected", finishedAt: now() });
}
