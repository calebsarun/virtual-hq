import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

export const GET = handle(() => json({ projects: repo.listProjects() }));

export const POST = handle(async (req) => {
  const b = await body<{ name: string; description?: string; aspect?: string; styleId?: string | null }>(req);
  return json({ project: repo.createProject(b) }, 201);
});
