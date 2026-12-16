import { STUDIO_AGENTS } from "@/domain/studio/agents";
import { EXPORT_PROFILES } from "@/domain/studio/render-plan";
import { handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";
import { agentStates, health, styleView } from "@/server/studio/views";

export const dynamic = "force-dynamic";

/** Everything the studio needs on first load. */
export const GET = handle(() =>
  json({
    projects: repo.listProjects(),
    styles: repo.listStyles().map(styleView),
    collections: repo.listCollections(),
    agents: agentStates(),
    roster: STUDIO_AGENTS.map((a) => ({ id: a.id, name: a.name })),
    profiles: EXPORT_PROFILES,
    health: health(),
  }),
);
