import { recentActivity } from "@/server/studio/db";
import { handle, json } from "@/server/studio/http";
import { listJobs } from "@/server/studio/jobs";
import { agentStates } from "@/server/studio/views";

export const dynamic = "force-dynamic";

/** Live production team status (used by the studio and by the HQ's Content Studio room). */
export const GET = handle(() => json({ agents: agentStates(), activity: recentActivity(40), active: listJobs({ active: true }) }));
