import { EXPORT_PROFILES } from "@/domain/studio/render-plan";
import type { ExportProfile } from "@/domain/studio/types";
import { clamp, even } from "@/domain/studio/timeline";
import { body, handle, json } from "@/server/studio/http";
import { queueExport } from "@/server/studio/pipeline";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

export const GET = handle<{ id: string }>((_req, { id }) => json({ exports: repo.listExports(id), profiles: EXPORT_PROFILES }));

/** Queue a real render. The export only shows as done after FFmpeg finishes and QC reads the file. */
export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ profile: Partial<ExportProfile> & { id: string }; filename?: string; versionId?: string | null }>(req);
  const base = EXPORT_PROFILES.find((p) => p.id === b.profile.id) ?? EXPORT_PROFILES[0];
  const p = { ...base, ...b.profile };
  const profile: ExportProfile = {
    id: p.id,
    name: p.name,
    width: even(clamp(Number(p.width), 128, 3840)),
    height: even(clamp(Number(p.height), 128, 3840)),
    fps: clamp(Number(p.fps), 12, 60),
    videoBitrateK: clamp(Number(p.videoBitrateK), 500, 80000),
    codec: (["h264", "hevc", "prores"].includes(p.codec) ? p.codec : "h264") as ExportProfile["codec"],
    audioBitrateK: clamp(Number(p.audioBitrateK), 64, 320),
    audioSampleRate: [44100, 48000].includes(Number(p.audioSampleRate)) ? Number(p.audioSampleRate) : 48000,
    captions: (["none", "burn_in", "sidecar"].includes(p.captions) ? p.captions : "burn_in") as ExportProfile["captions"],
  };
  const project = repo.getProject(id);
  if (!project) throw new Error("Project not found");
  const filename = (b.filename?.trim() || `${project.name} ${profile.name}`).slice(0, 100);
  return json({ export: queueExport(id, profile, filename, b.versionId ?? null) }, 202);
});
