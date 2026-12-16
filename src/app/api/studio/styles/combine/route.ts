import { aiConfigured } from "@/server/studio/config";
import { body, handle, json } from "@/server/studio/http";
import { enqueue } from "@/server/studio/jobs";

export const dynamic = "force-dynamic";

/** Combine aspects of several analysed references into one new style (Creative Director). */
export const POST = handle(async (req) => {
  const b = await body<{ sources: { assetId: string; aspects: string[] }[]; name: string; notes?: string; projectId?: string | null }>(req);
  if (!aiConfigured()) throw new Error("Combining styles needs ANTHROPIC_API_KEY on the server");
  if (!b.sources?.length || b.sources.length < 2) throw new Error("Pick at least two references");
  if (b.sources.some((s) => !s.aspects?.length)) throw new Error("Choose what to take from each reference");
  const job = enqueue("combine_styles", { title: `Combine ${b.sources.length} references into "${b.name}"`, projectId: b.projectId ?? null, payload: { sources: b.sources, name: b.name || "Combined style", notes: b.notes ?? "" } });
  return json({ job }, 202);
});
