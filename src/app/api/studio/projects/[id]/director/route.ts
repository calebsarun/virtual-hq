import { aiConfigured } from "@/server/studio/config";
import { body, fail, handle, json } from "@/server/studio/http";
import { enqueue } from "@/server/studio/jobs";
import * as repo from "@/server/studio/repo";

export const dynamic = "force-dynamic";

/** Send a request to the AI director. Runs as a background job; the reply arrives as a message. */
export const POST = handle<{ id: string }>(async (req, { id }) => {
  const b = await body<{ message: string; playhead?: number; selection?: string[] }>(req);
  if (!b.message?.trim()) return fail("Write a request first");
  const project = repo.getProject(id);
  if (!project) throw new Error("Project not found");
  const msg = repo.addMessage({ projectId: id, role: "user", text: b.message.trim() });
  if (!aiConfigured()) {
    const reply = repo.addMessage({ projectId: id, role: "system", text: "The AI director is not connected yet: the server needs an ANTHROPIC_API_KEY. Nothing was changed. The rules-based Auto-assemble works without it." });
    return json({ message: msg, reply, job: null });
  }
  const job = enqueue("director", { title: `Director: ${b.message.trim().slice(0, 70)}`, projectId: id, payload: { projectId: id, message: b.message.trim(), playhead: b.playhead ?? 0, selection: b.selection ?? [], messageId: msg.id } });
  repo.updateMessage(msg.id, { jobId: job.id });
  return json({ message: msg, job }, 202);
});
