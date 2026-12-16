import "server-only";
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { agentById } from "@/domain/studio/agents";
import { clamp } from "@/domain/studio/timeline";
import type { AiInputs, Asset, FootageClipReport, MediaMetrics, ReferenceAnalysis, StyleBody } from "@/domain/studio/types";
import { AI_MODEL, aiConfigured } from "./config";
import { enqueue, registerHandler, type JobContext } from "./jobs";
import * as repo from "./repo";
import { framesDir } from "./storage";

/**
 * Claude integration. Claude cannot watch video files directly, so every call is built from what
 * the media pipeline produced: timestamped stills, a contact sheet and measured metrics. The
 * prompt says exactly what was provided, and every stored result records those inputs.
 */
let client: Anthropic | null = null;
export function claude(): Anthropic {
  if (!aiConfigured()) throw new Error("AI is not connected: set ANTHROPIC_API_KEY on the server");
  client ??= new Anthropic();
  return client;
}

export const FALLBACK = { betas: ["server-side-fallback-2026-07-01"] as string[], fallbacks: "default" as const };

// ---------------------------------------------------------------- schemas

const Shot = z.object({ start: z.number(), end: z.number(), description: z.string(), shotSize: z.string(), cameraMovement: z.string(), lens: z.string(), purpose: z.string() });

export const ReferenceAnalysisSchema = z.object({
  summary: z.string(),
  shots: z.array(Shot),
  camera: z.string(),
  lensAndFraming: z.string(),
  lighting: z.string(),
  colorGrade: z.string(),
  motion: z.string(),
  editingRhythm: z.string(),
  transitions: z.string(),
  audio: z.string(),
  emotionalTone: z.string(),
  storyStructure: z.string(),
  productionStyle: z.string(),
  generationRecommendations: z.string(),
  blueprint: z.string(),
  confidenceNotes: z.string(),
});

const SegmentNotesSchema = z.object({ summary: z.string(), shots: z.array(Shot), visualNotes: z.string() });

const Range = z.object({ start: z.number(), end: z.number(), note: z.string() });
export const FootageReportSchema = z.object({
  summary: z.string(),
  subjects: z.array(z.string()),
  cameraMovement: z.string(),
  lighting: z.string(),
  composition: z.string(),
  focusQuality: z.string(),
  audioQuality: z.string(),
  quality: z.enum(["excellent", "good", "usable", "poor"]),
  suggestedUsage: z.string(),
  suggestedStyle: z.string(),
  usefulMoments: z.array(Range),
  unusableMoments: z.array(z.object({ start: z.number(), end: z.number(), reason: z.string() })),
  brollCandidates: z.array(Range),
  openingCandidate: z.object({ start: z.number(), end: z.number(), reason: z.string() }).nullable(),
  closingCandidate: z.object({ start: z.number(), end: z.number(), reason: z.string() }).nullable(),
});

const Transition = z.enum(["cut", "crossfade", "dip_black", "dip_white", "wipe_left", "slide_up"]);
export const StyleBodySchema = z.object({
  name: z.string(),
  description: z.string(),
  category: z.string(),
  masterPrompt: z.string(),
  shotInstructions: z.array(z.object({ label: z.string(), duration: z.number(), instruction: z.string() })),
  camera: z.string(),
  lighting: z.string(),
  colorGrade: z.string(),
  motion: z.string(),
  transitions: z.string(),
  soundDesign: z.string(),
  editing: z.object({
    averageShotLength: z.number(),
    pacing: z.enum(["slow", "measured", "fast", "frenetic"]),
    transition: Transition,
    colorPreset: z.object({ brightness: z.number(), contrast: z.number(), saturation: z.number(), temperature: z.number(), vignette: z.number() }),
  }),
  recommendedDuration: z.number(),
  recommendedAspect: z.string(),
  compatibleGenerators: z.array(z.string()),
  negativePrompt: z.string(),
  tags: z.array(z.string()),
});

export function cleanStyleBody(b: z.infer<typeof StyleBodySchema>): StyleBody {
  const c = b.editing.colorPreset;
  return {
    ...b,
    editing: {
      ...b.editing,
      averageShotLength: clamp(b.editing.averageShotLength, 0.1, 30),
      colorPreset: { brightness: clamp(c.brightness, -0.3, 0.3), contrast: clamp(c.contrast, 0.6, 1.6), saturation: clamp(c.saturation, 0, 2), temperature: clamp(c.temperature, -2500, 2500), vignette: clamp(c.vignette, 0, 1) },
    },
    recommendedDuration: clamp(b.recommendedDuration, 3, 600),
    pkg: null,
  };
}

// ---------------------------------------------------------------- helpers

type ImageBlock = Anthropic.Beta.BetaImageBlockParam;
type TextBlock = Anthropic.Beta.BetaTextBlockParam;

function img(file: string): ImageBlock {
  return { type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(file).toString("base64") } };
}

export function metricsText(m: MediaMetrics, duration: number) {
  const scenes = m.scenes.slice(0, 120).map((s) => `${s.start.toFixed(2)}-${s.end.toFixed(2)}`).join(", ");
  const curve = m.perSecond
    .filter((_, i, arr) => arr.length <= 40 || i % Math.ceil(arr.length / 40) === 0)
    .map((p) => `${p.t}s b=${p.brightness.toFixed(2)} s=${p.saturation.toFixed(2)} m=${p.motion.toFixed(2)}${p.sharpness != null ? ` f=${p.sharpness.toFixed(2)}` : ""}`)
    .join("; ");
  const a = m.audio;
  return [
    `Duration: ${duration.toFixed(2)} s.`,
    `Detected shots (scene-change detection, may miss soft dissolves): ${m.shotCount}; average shot ${m.averageShotLength.toFixed(2)} s; ${m.cutsPerMinute.toFixed(1)} cuts per minute.`,
    `Shot boundaries (s): ${scenes}${m.scenes.length > 120 ? " …" : ""}.`,
    `Average brightness ${m.averages.brightness.toFixed(2)} (0 black, 1 white), saturation ${m.averages.saturation.toFixed(2)}, motion ${m.averages.motion.toFixed(2)}, contrast ${m.averages.contrast.toFixed(2)}${m.averages.sharpness != null ? `, sharpness ${m.averages.sharpness.toFixed(2)}` : ""}.`,
    `Per-second samples (b=brightness, s=saturation, m=motion, f=sharpness): ${curve}.`,
    a.present
      ? `Audio (measured, not heard): integrated loudness ${a.integratedLufs ?? "?"} LUFS, loudness range ${a.loudnessRange ?? "?"} LU, true peak ${a.truePeak ?? "?"} dBFS; silences: ${a.silences.map((s) => `${s.start.toFixed(1)}-${s.end.toFixed(1)}s`).join(", ") || "none"}.`
      : "The file has no audio track.",
  ].join("\n");
}

const HONESTY = `You are given still frames sampled from the video (each labelled with its timestamp) and numeric measurements made with FFmpeg. You did not watch the video and you cannot hear its audio. Describe only what the frames and measurements support; for anything between frames (exact camera moves, transitions, timing) give your best estimate and mark it "(est.)". For audio, use only the measurements; do not invent music, dialogue or sound effects. Times are in seconds.`;

function frameBlocks(a: Asset, m: MediaMetrics, range?: { start: number; end: number }): { blocks: (ImageBlock | TextBlock)[]; times: number[] } {
  const dir = framesDir(a.id);
  const frames = m.frames.filter((f) => !range || (f.t >= range.start && f.t < range.end + 0.01));
  const blocks: (ImageBlock | TextBlock)[] = [];
  for (const f of frames) {
    const file = path.join(dir, f.file);
    if (!fs.existsSync(file)) continue;
    blocks.push({ type: "text", text: `Frame at ${f.t.toFixed(2)} s:` }, img(file));
  }
  return { blocks, times: frames.map((f) => f.t) };
}

async function structured<T extends z.ZodType>(schema: T, system: string, content: (ImageBlock | TextBlock)[], maxTokens = 16000): Promise<z.infer<T>> {
  const res = await claude().beta.messages.parse({
    model: AI_MODEL,
    max_tokens: maxTokens,
    ...FALLBACK,
    output_config: { effort: "high", format: zodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content }],
  } as Parameters<Anthropic["beta"]["messages"]["parse"]>[0]);
  if (res.stop_reason === "refusal") throw new Error("Claude declined this request");
  if (res.stop_reason === "max_tokens") throw new Error("The analysis was cut off (too long); try again");
  const parsed = (res as unknown as { parsed_output: z.infer<T> | null }).parsed_output;
  if (!parsed) throw new Error("Claude returned an answer that did not match the expected format");
  return parsed;
}

// ---------------------------------------------------------------- reference analysis

export async function analyzeReference(a: Asset, m: MediaMetrics, ctx?: Pick<JobContext, "progress">, extraInstruction = ""): Promise<{ result: ReferenceAnalysis; inputs: AiInputs }> {
  const agent = agentById("video-analyst")!;
  const system = `${agent.instructions}\n\n${HONESTY}`;
  const duration = a.media?.duration ?? 0;
  const allTimes: number[] = [];
  let segmentNotes = "";
  if (m.segments.length > 1) {
    for (let i = 0; i < m.segments.length; i++) {
      const seg = m.segments[i];
      ctx?.progress(0.1 + (0.6 * i) / m.segments.length, `Analysing segment ${i + 1} of ${m.segments.length}`);
      const { blocks, times } = frameBlocks(a, m, seg);
      allTimes.push(...times);
      const notes = await structured(SegmentNotesSchema, system, [
        { type: "text", text: `This is segment ${i + 1} of ${m.segments.length} (${seg.start.toFixed(1)}-${seg.end.toFixed(1)} s) of a reference video. Break down the shots in this segment and note the visual language.` },
        ...blocks,
        { type: "text", text: metricsText({ ...m, scenes: m.scenes.filter((s) => s.end > seg.start && s.start < seg.end) }, duration) },
      ]);
      segmentNotes += `\nSegment ${i + 1} (${seg.start.toFixed(1)}-${seg.end.toFixed(1)} s): ${notes.summary}\nShots: ${notes.shots.map((s) => `${s.start.toFixed(1)}-${s.end.toFixed(1)} ${s.description} [${s.shotSize}; ${s.cameraMovement}; ${s.lens}]`).join(" | ")}\nVisual notes: ${notes.visualNotes}\n`;
    }
  }
  ctx?.progress(0.75, "Writing the production blueprint");
  const content: (ImageBlock | TextBlock)[] = [{ type: "text", text: `Reverse-engineer this reference video ("${a.name}"${a.sourceUrl ? `, from ${a.sourceUrl}` : ""}) into a complete production blueprint someone could use to recreate its style with different subject matter.` }];
  const sheet = m.contactSheet ? path.join(framesDir(a.id), m.contactSheet) : null;
  if (sheet && fs.existsSync(sheet)) content.push({ type: "text", text: `Contact sheet (frames in time order, left to right, top to bottom, at: ${m.frames.slice(0, 30).map((f) => f.t.toFixed(1)).join(", ")} s):` }, img(sheet));
  if (m.segments.length === 1) {
    const { blocks, times } = frameBlocks(a, m);
    allTimes.push(...times);
    content.push(...blocks);
  } else {
    content.push({ type: "text", text: `Segment-by-segment notes from the full-resolution frames:${segmentNotes}` });
  }
  content.push({ type: "text", text: metricsText(m, duration) });
  if (a.description) content.push({ type: "text", text: `The user's note about this reference: ${a.description}` });
  if (extraInstruction) content.push({ type: "text", text: `Extra instruction: ${extraInstruction}` });
  content.push({ type: "text", text: "Fill every field. 'shots' is the timestamped shot breakdown. 'blueprint' is a step-by-step production plan (shots to capture, how to light, how to cut, how to grade, how to mix). 'generationRecommendations' covers how to get this look from AI video generators. 'confidenceNotes' lists what you could not determine from stills and metrics." });
  const result = await structured(ReferenceAnalysisSchema, system, content, 32000);
  return {
    result,
    inputs: { model: AI_MODEL, frames: [...new Set(allTimes)], contactSheet: Boolean(sheet), metrics: true, transcript: false, audioHeard: false, segments: m.segments.length, note: "Claude saw sampled still frames and FFmpeg measurements, not the moving video or its sound." },
  };
}

export async function analyzeFootage(a: Asset, m: MediaMetrics, ctx?: Pick<JobContext, "progress">): Promise<{ result: FootageClipReport; inputs: AiInputs }> {
  const agent = agentById("video-analyst")!;
  ctx?.progress(0.2, "Reviewing frames");
  const content: (ImageBlock | TextBlock)[] = [
    { type: "text", text: `Review this piece of the user's own footage ("${a.name}") before editing. Build an inventory entry: what is in it, how good it is, and which time ranges are worth using.` },
  ];
  const { blocks, times } = frameBlocks(a, m);
  content.push(...blocks, { type: "text", text: metricsText(m, a.media?.duration ?? 0) });
  content.push({ type: "text", text: "Use the measured sharpness (f), brightness and motion to judge focus, exposure and shake. Time ranges must lie within the clip. Mark moments unusable only for a concrete reason (out of focus, blown out, camera bump, lens cap). Opening and closing candidates are the best first and last shots in this clip, or null." });
  const result = await structured(FootageReportSchema, `${agent.instructions}\n\n${HONESTY}`, content);
  const dur = a.media?.duration ?? 0;
  const fix = <T extends { start: number; end: number }>(r: T): T => ({ ...r, start: clamp(r.start, 0, dur), end: clamp(r.end, 0, dur) });
  return {
    result: {
      ...result,
      usefulMoments: result.usefulMoments.map(fix).filter((r) => r.end > r.start),
      unusableMoments: result.unusableMoments.map(fix).filter((r) => r.end > r.start),
      brollCandidates: result.brollCandidates.map(fix).filter((r) => r.end > r.start),
      openingCandidate: result.openingCandidate ? fix(result.openingCandidate) : null,
      closingCandidate: result.closingCandidate ? fix(result.closingCandidate) : null,
    },
    inputs: { model: AI_MODEL, frames: times, contactSheet: false, metrics: true, transcript: false, audioHeard: false, segments: 1, note: "Claude saw sampled still frames and FFmpeg measurements, not the moving video or its sound." },
  };
}

export async function styleFromAnalysis(a: Asset, analysis: ReferenceAnalysis, m: MediaMetrics | null, name?: string): Promise<StyleBody> {
  const agent = agentById("prompt-engineer")!;
  const body = await structured(StyleBodySchema, agent.instructions, [
    { type: "text", text: `Turn this reference analysis into a reusable cinematic style for the Prompt Vault${name ? ` named "${name}"` : ""}.` },
    { type: "text", text: JSON.stringify(analysis) },
    { type: "text", text: m ? `Measured: average shot ${m.averageShotLength.toFixed(2)} s, ${m.cutsPerMinute.toFixed(1)} cuts/min, brightness ${m.averages.brightness}, saturation ${m.averages.saturation}. Source aspect ${a.media?.aspectLabel}, duration ${a.media?.duration} s.` : "" },
    {
      type: "text",
      text: "masterPrompt: one paste-ready generator prompt (no on-screen text). shotInstructions: shot-by-shot recipe with durations in seconds. editing: values the editor applies (averageShotLength in seconds; colorPreset brightness -0.3..0.3, contrast 0.6..1.6, saturation 0..2, temperature in Kelvin shift -2500..2500 (positive = warmer), vignette 0..1). compatibleGenerators from: Veo 3.1, Kling 3.0, Runway, Sora 2. negativePrompt: comma-separated things to avoid.",
    },
  ]);
  return cleanStyleBody(body);
}

export async function combineStyles(sources: { asset: Asset; analysis: ReferenceAnalysis; aspects: string[] }[], name: string, notes: string): Promise<{ body: StyleBody; conflicts: { between: string; resolution: string }[] }> {
  const agent = agentById("creative-director")!;
  const out = await structured(
    z.object({ style: StyleBodySchema, conflicts: z.array(z.object({ between: z.string(), resolution: z.string() })) }),
    agent.instructions,
    [
      { type: "text", text: `Combine these references into ONE unified production blueprint and save it as a style named "${name}". Take from each reference only the aspects assigned to it.` },
      ...sources.map((s, i): TextBlock => ({ type: "text", text: `Reference ${i + 1} "${s.asset.name}" — use its: ${s.aspects.join(", ")}.\nAnalysis: ${JSON.stringify(s.analysis)}` })),
      { type: "text", text: `${notes ? `Direction from the user: ${notes}\n` : ""}Where the chosen aspects conflict (for example handheld energy with locked-off symmetry, or a slow dissolve rhythm with frenetic cutting), decide deliberately and record each decision in 'conflicts'. The result must be internally consistent.` },
    ],
    32000,
  );
  return { body: cleanStyleBody(out.style), conflicts: out.conflicts };
}

// ---------------------------------------------------------------- job handlers

async function analyzeReferenceJob(ctx: JobContext) {
  const a = repo.getAsset(ctx.job.assetId!);
  const m = a && repo.getMetrics(a.id);
  if (!a || !m) throw new Error("Measure the video first");
  repo.updateAsset(a.id, { analysisStatus: "analyzing" });
  try {
    const { result, inputs } = await analyzeReference(a, m, ctx, String(ctx.job.payload.instruction ?? ""));
    const an = repo.addAnalysis({ assetId: a.id, kind: "reference", status: "done", result, inputs, edited: false });
    repo.updateAsset(a.id, { analysisStatus: "done" });
    if (ctx.job.payload.makeStyle !== false) enqueue("generate_style", { title: `Create style from ${a.name}`, assetId: a.id, projectId: a.projectId, payload: { analysisId: an.id } });
    return { summary: `${result.shots.length} shots analysed from ${inputs.frames.length} frames`, analysisId: an.id };
  } catch (e) {
    repo.updateAsset(a.id, { analysisStatus: "failed" });
    repo.addAnalysis({ assetId: a.id, kind: "reference", status: "failed", result: null, inputs: null, edited: false, error: (e as Error).message });
    throw e;
  }
}

async function analyzeFootageJob(ctx: JobContext) {
  const a = repo.getAsset(ctx.job.assetId!);
  const m = a && repo.getMetrics(a.id);
  if (!a || !m) throw new Error("Measure the footage first");
  repo.updateAsset(a.id, { analysisStatus: "analyzing" });
  try {
    const { result, inputs } = await analyzeFootage(a, m, ctx);
    const an = repo.addAnalysis({ assetId: a.id, kind: "footage", status: "done", result, inputs, edited: false });
    repo.updateAsset(a.id, { analysisStatus: "done" });
    return { summary: `${result.quality} · ${result.usefulMoments.length} useful moments`, analysisId: an.id };
  } catch (e) {
    repo.updateAsset(a.id, { analysisStatus: "failed" });
    throw e;
  }
}

async function generateStyleJob(ctx: JobContext) {
  const a = repo.getAsset(ctx.job.assetId!);
  if (!a) throw new Error("Reference missing");
  const an = repo.latestAnalysis(a.id);
  if (!an?.result || an.kind !== "reference") throw new Error("Analyse the reference first");
  const body = await styleFromAnalysis(a, an.result as ReferenceAnalysis, repo.getMetrics(a.id), ctx.job.payload.name as string | undefined);
  const s = repo.createStyle(body, { author: "ai", note: `Generated from "${a.name}" analysis v${an.version}`, sourceAssetIds: [a.id] });
  return { summary: `Saved style "${body.name}" to the Prompt Vault`, styleId: s.id };
}

async function combineJob(ctx: JobContext) {
  const { sources, name, notes } = ctx.job.payload as { sources: { assetId: string; aspects: string[] }[]; name: string; notes?: string };
  const full = sources.map((s) => {
    const asset = repo.getAsset(s.assetId);
    const an = repo.latestAnalysis(s.assetId);
    if (!asset || !an?.result || an.kind !== "reference") throw new Error(`Reference ${asset?.name ?? s.assetId} has no analysis yet`);
    return { asset, analysis: an.result as ReferenceAnalysis, aspects: s.aspects };
  });
  const { body, conflicts } = await combineStyles(full, name, notes ?? "");
  const st = repo.createStyle(
    { ...body, description: `${body.description}\n\nConflict decisions:\n${conflicts.map((c) => `• ${c.between}: ${c.resolution}`).join("\n")}` },
    { author: "ai", note: `Combined from ${full.length} references`, sourceAssetIds: sources.map((s) => s.assetId), combination: sources },
  );
  return { summary: `Saved combined style "${body.name}"`, styleId: st.id, conflicts };
}

let registered = false;
export function registerAi() {
  if (registered) return;
  registered = true;
  registerHandler("analyze_reference", analyzeReferenceJob);
  registerHandler("analyze_footage", analyzeFootageJob);
  registerHandler("generate_style", generateStyleJob);
  registerHandler("combine_styles", combineJob);
}
