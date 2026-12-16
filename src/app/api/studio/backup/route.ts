import { handle } from "@/server/studio/http";
import { listJobs } from "@/server/studio/jobs";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

/** A JSON backup of everything except media files (projects, timelines, versions, styles, analyses). */
export const GET = handle(() => {
  const projects = repo.listProjects().map((p) => ({ project: p, timeline: repo.getTimeline(p.id).timeline, versions: repo.listVersions(p.id).map((v) => repo.getVersion(v.id)), messages: repo.listMessages(p.id), exports: repo.listExports(p.id) }));
  const assets = repo.listAssets({}).concat(repo.listAssets({ archived: true })).map((a) => ({ asset: a, metrics: repo.getMetrics(a.id), analyses: repo.listAnalyses(a.id) }));
  const styles = repo.listStyles().map((s) => ({ style: s, versions: repo.styleVersions(s.id) }));
  const doc = { exportedAt: new Date().toISOString(), format: "cinematic-studio-backup-v1", projects, assets, styles, collections: repo.listCollections(), jobs: listJobs({ limit: 500 }) };
  return new Response(JSON.stringify(doc, null, 1), { headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="studio-backup-${new Date().toISOString().slice(0, 10)}.json"` } });
});
