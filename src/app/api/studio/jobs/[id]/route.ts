import { body, handle, json } from "@/server/studio/http";
import { cancelJob, getJob, retryJob } from "@/server/studio/jobs";

export const dynamic = "force-dynamic";

export const GET = handle<{ id: string }>((_req, { id }) => {
  const j = getJob(id);
  if (!j) throw new Error("Job not found");
  return json({ job: j });
});

export const POST = handle<{ id: string }>(async (req, { id }) => {
  const { action } = await body<{ action: "cancel" | "retry" }>(req);
  return json({ job: action === "cancel" ? cancelJob(id) : retryJob(id) });
});
