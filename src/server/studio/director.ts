import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { agentById } from "@/domain/studio/agents";
import { DIRECTOR_TOOLS, runDirectorTool, type DirectorLookups, type DirectorState } from "@/domain/studio/director-tools";
import { timelineDuration } from "@/domain/studio/timeline";
import type { FootageClipReport, ReferenceAnalysis } from "@/domain/studio/types";
import { claude, FALLBACK } from "./ai";
import { AI_MODEL } from "./config";
import { registerHandler, type JobContext } from "./jobs";
import * as repo from "./repo";

/**
 * The AI editing director: a Claude tool-use loop over real timeline operations on a draft copy.
 * The result is saved as a proposal (plus any named variants); the project's timeline only
 * changes when the user approves.
 */
export function lookupsFor(projectId: string): DirectorLookups {
  const assets = repo.listAssets({ projectId });
  const byId = new Map(assets.map((a) => [a.id, a]));
  return {
    assetName: (id) => byId.get(id)?.name ?? id,
    assetDuration: (id) => {
      const a = byId.get(id);
      return a && a.status === "ready" && a.media ? a.media.duration : null;
    },
    footage: () =>
      assets
        .filter((a) => (a.kind === "footage" || a.kind === "generated" || a.kind === "audio") && a.status === "ready")
        .map((a) => {
          const m = repo.getMetrics(a.id);
          const an = repo.latestAnalysis(a.id);
          const rep = an?.kind === "footage" ? (an.result as FootageClipReport) : null;
          return {
            assetId: a.id,
            name: a.name,
            kind: a.kind,
            duration: a.media?.duration,
            resolution: `${a.media?.width}x${a.media?.height}`,
            fps: a.media?.fps,
            hasAudio: a.media?.hasAudio,
            measured: m ? { shots: m.scenes.map((s) => [s.start, s.end]), averages: m.averages, loudnessLufs: m.audio.integratedLufs, silences: m.audio.silences } : "not measured yet",
            aiReport: rep ?? "no AI footage report",
            note: a.description || undefined,
          };
        }),
    references: () =>
      repo
        .listAssets({ kind: "reference" })
        .slice(0, 40)
        .map((a) => ({ assetId: a.id, name: a.name, platform: a.platform, analysis: a.analysisStatus, inThisProject: a.projectId === projectId })),
    referenceAnalysis: (id) => {
      const an = repo.latestAnalysis(id);
      return an?.kind === "reference" ? (an.result as ReferenceAnalysis) : null;
    },
    styles: () => repo.listStyles().filter((s) => !s.archived).map((s) => ({ styleId: s.id, name: s.body.name, category: s.body.category, description: s.body.description.slice(0, 200) })),
    style: (id) => {
      const s = repo.getStyle(id);
      if (!s) return null;
      const { pkg, ...rest } = s.body;
      return { styleId: s.id, ...rest, packageSummary: pkg ? { headline: pkg.headline, acts: pkg.acts, houseRules: pkg.houseRules, assembly: pkg.assembly, editingNotes: pkg.editingNotes } : null };
    },
  };
}

function systemPrompt(projectName: string, styleLine: string) {
  const editor = agentById("editor")!;
  const colorist = agentById("colorist")!;
  const sound = agentById("sound-designer")!;
  return `You are the AI editing director of a professional post-production studio, working with three specialists whose skills you have: Editor (${editor.instructions}) Colorist (${colorist.instructions}) Sound designer (${sound.instructions})

You are working on the project "${projectName}". ${styleLine}

How you work:
- Inspect before you edit: read the timeline and footage inventory (and the style, if one applies) before changing anything.
- Every change is a real operation on a draft. The user will review your proposal and approve or reject it, so make the edit complete and coherent.
- Never invent assets or time ranges: only use assetIds from the inventory, with in/out inside each asset's duration.
- Use measured data honestly: you know footage only from measurements and the AI footage report (which came from sampled frames), not from watching it.
- Slow motion only where footage supports it (motion present, enough frame rate). Music only from audio assets in the project.
- For "alternative versions", build each one, save_variant, then reset_draft before the next.
- If shots are missing for the brief, add a marker describing the missing shot instead of faking it.
- Finish with a short plain-English summary for the user: what you changed and why (one line per important decision), and anything you could not do.`;
}

async function directorJob(ctx: JobContext) {
  const { projectId, message, playhead, selection, messageId } = ctx.job.payload as { projectId: string; message: string; playhead?: number; selection?: string[]; messageId?: string };
  const project = repo.getProject(projectId);
  if (!project) throw new Error("Project not found");
  const base = repo.getTimeline(projectId).timeline;
  const style = project.styleId ? repo.getStyle(project.styleId) : null;
  const look = lookupsFor(projectId);
  const state: DirectorState = { base, draft: structuredClone(base), ops: [], variants: [] };

  const history = repo
    .listMessages(projectId)
    .filter((m) => m.id !== messageId && m.role !== "system")
    .slice(-8)
    .map((m) => `${m.role === "user" ? "User" : "Director"}: ${m.text}`)
    .join("\n");
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: `${history ? `Earlier in this conversation:\n${history}\n\n` : ""}Current state: timeline ${timelineDuration(base).toFixed(1)}s, ${base.clips.length} clips, format ${base.aspectLabel}. Playhead at ${(playhead ?? 0).toFixed(2)}s.${selection?.length ? ` Selected clips: ${selection.join(", ")}.` : ""}\n\nRequest: ${message}`,
    },
  ];
  const tools = DIRECTOR_TOOLS.map((t) => ({ ...t })) as Anthropic.Beta.BetaTool[];
  let finalText = "";
  for (let turn = 0; turn < 30; turn++) {
    if (ctx.signal.aborted) throw new Error("Cancelled");
    ctx.progress(Math.min(0.9, 0.05 + turn * 0.04), turn === 0 ? "Reading the project" : `Editing (${state.ops.length} changes so far)`);
    const res = await claude().beta.messages.create(
      {
        model: AI_MODEL,
        max_tokens: 16000,
        ...FALLBACK,
        output_config: { effort: "high" },
        system: systemPrompt(project.name, style ? `The project's selected style is "${style.body.name}" (styleId ${style.id}).` : "No style is selected for this project."),
        tools,
        messages,
      } as Anthropic.Beta.MessageCreateParamsNonStreaming,
      { signal: ctx.signal },
    );
    if (res.stop_reason === "refusal") throw new Error("Claude declined this request");
    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
    if (text) finalText = text;
    if (res.stop_reason !== "tool_use" || !uses.length) break;
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = uses.map((u) => {
      try {
        const out = runDirectorTool(state, look, u.name, (u.input ?? {}) as Record<string, unknown>);
        return { type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out ?? { ok: true }) };
      } catch (e) {
        return { type: "tool_result", tool_use_id: u.id, is_error: true, content: (e as Error).message };
      }
    });
    messages.push({ role: "user", content: results });
  }

  const changed = JSON.stringify(state.draft) !== JSON.stringify(base);
  const variantVersions = state.variants.map((v) => repo.saveVersion(projectId, v.timeline, { label: v.label, source: "ai_proposal", status: "proposed", explanation: v.explanation }));
  const proposal = changed ? repo.saveVersion(projectId, state.draft, { label: `AI edit: ${message.slice(0, 60)}`, source: "ai_proposal", status: "proposed", explanation: finalText }) : null;
  repo.addMessage({
    projectId,
    role: "director",
    text: finalText || (changed ? "I prepared an edit for you to review." : "I looked at the project but made no changes."),
    jobId: ctx.job.id,
    proposalVersionId: proposal?.id ?? null,
    operations: state.ops,
    variants: variantVersions.map((v) => v.id),
  });
  return { summary: proposal || variantVersions.length ? `Proposal ready: ${state.ops.length} changes${variantVersions.length ? `, ${variantVersions.length} variants` : ""}` : "Answered without changes", awaitingReview: Boolean(proposal || variantVersions.length), versionId: proposal?.id ?? null };
}

let registered = false;
export function registerDirector() {
  if (registered) return;
  registered = true;
  registerHandler("director", directorJob);
}
