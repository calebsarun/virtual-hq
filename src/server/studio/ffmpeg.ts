import "server-only";
import { spawn } from "node:child_process";
import { ffmpegPath, ffprobePath } from "./config";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  signal?: AbortSignal;
  onStdoutLine?: (line: string) => void;
  /** Collect stdout as raw bytes (for PCM / raw frames). */
  binary?: boolean;
  timeoutMs?: number;
}

export class CancelledError extends Error {
  constructor() {
    super("Cancelled");
  }
}

function runBin(bin: string, args: string[], opts: RunOptions = {}): Promise<RunResult & { bytes?: Buffer }> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new CancelledError());
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    let lineBuf = "";
    let killedForCancel = false;
    const onAbort = () => {
      killedForCancel = true;
      child.kill("SIGKILL");
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = opts.timeoutMs ? setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs) : null;
    child.stdout.on("data", (d: Buffer) => {
      out.push(d);
      if (opts.onStdoutLine) {
        lineBuf += d.toString("utf8");
        let i;
        while ((i = lineBuf.indexOf("\n")) >= 0) {
          opts.onStdoutLine(lineBuf.slice(0, i).trim());
          lineBuf = lineBuf.slice(i + 1);
        }
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      err += d.toString("utf8");
      if (err.length > 2_000_000) err = err.slice(-1_000_000);
    });
    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      if (killedForCancel) return reject(new CancelledError());
      const bytes = Buffer.concat(out);
      resolve({ code: code ?? -1, stdout: opts.binary ? "" : bytes.toString("utf8"), stderr: err, bytes: opts.binary ? bytes : undefined });
    });
  });
}

export async function ffmpeg(args: string[], opts: RunOptions = {}) {
  const r = await runBin(ffmpegPath(), args, opts);
  if (r.code !== 0) throw new Error(`FFmpeg failed (${r.code}): ${lastLines(r.stderr)}`);
  return r;
}

/** Like ffmpeg() but returns the result even when the exit code is non-zero (analysis filters). */
export function ffmpegRaw(args: string[], opts: RunOptions = {}) {
  return runBin(ffmpegPath(), args, opts);
}

export async function ffprobe(args: string[]) {
  const r = await runBin(ffprobePath(), args, { timeoutMs: 60_000 });
  if (r.code !== 0) throw new Error(`Could not read this file as media: ${lastLines(r.stderr)}`);
  return r.stdout;
}

export function lastLines(s: string, n = 4) {
  return s.trim().split("\n").slice(-n).join(" | ").slice(0, 600);
}
