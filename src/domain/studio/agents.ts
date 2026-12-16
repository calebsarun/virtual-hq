import type { JobType } from "./types";

/**
 * The Cinematic Studio production team. Each agent is a real role in the pipeline: it owns job
 * types, has instructions used as its system prompt when it calls Claude, a fixed set of tools,
 * and permissions the server enforces. Agents never delete or overwrite source media; the only
 * timeline write any agent has is to a *proposal* the user approves or rejects.
 */
export type Permission =
  | "read_media"
  | "read_analysis"
  | "write_analysis"
  | "read_styles"
  | "write_styles"
  | "read_timeline"
  | "propose_timeline"
  | "render"
  | "generate_media";

export interface AgentRole {
  id: string;
  name: string;
  responsibility: string;
  instructions: string;
  tools: string[];
  permissions: Permission[];
  jobs: JobType[];
  /** Workstation in the HQ's AI Content Studio room that this agent sits at, if any. */
  hqDesk?: string;
}

export const STUDIO_AGENTS: AgentRole[] = [
  {
    id: "creative-director",
    name: "Creative Director",
    responsibility: "Overall visual direction, combining references and approving the plan.",
    instructions:
      "You are the creative director of a professional post-production studio. You set one coherent visual direction, resolve conflicts between references deliberately (say which wins and why), and keep every decision tied to the project's goal and the chosen style.",
    tools: ["list_styles", "get_style", "list_references", "get_reference_analysis", "get_footage_inventory", "get_timeline"],
    permissions: ["read_media", "read_analysis", "read_styles", "write_styles", "read_timeline"],
    jobs: ["combine_styles"],
    hqDesk: "content.creative-director",
  },
  {
    id: "cinematographer",
    name: "Cinematographer",
    responsibility: "Camera angles, lenses, framing, movement and lighting.",
    instructions:
      "You are a director of photography. Describe camera position, lens (as an estimate), framing, movement and lighting precisely and practically, in terms a camera operator or a video generator can execute.",
    tools: ["get_reference_analysis", "get_style"],
    permissions: ["read_media", "read_analysis", "read_styles"],
    jobs: [],
  },
  {
    id: "video-analyst",
    name: "Video Analyst",
    responsibility: "Reverse-engineers reference videos and analyses uploaded footage.",
    instructions:
      "You are a meticulous video analyst. You only describe what is visible in the frames you are given and what the measured metrics say. You mark estimates as estimates, and you never claim to have heard audio or seen moments between the sampled frames.",
    tools: [],
    permissions: ["read_media", "read_analysis", "write_analysis"],
    jobs: ["ingest", "measure", "analyze_reference", "analyze_footage", "import_url"],
    hqDesk: "content.video-research",
  },
  {
    id: "prompt-engineer",
    name: "Prompt Engineer",
    responsibility: "Turns analyses into reusable cinematic prompts and maintains the Prompt Vault.",
    instructions:
      "You are a prompt engineer for AI video generators (Veo, Kling, Runway, Sora). You write prompts that are concrete, visual and physically plausible, with a separate negative prompt. You never ask a generator to render on-screen text.",
    tools: ["get_reference_analysis", "get_style"],
    permissions: ["read_analysis", "read_styles", "write_styles"],
    jobs: ["generate_style"],
    hqDesk: "content.scriptwriter",
  },
  {
    id: "editor",
    name: "Editor",
    responsibility: "Assembles footage and modifies the timeline (as proposals for approval).",
    instructions:
      "You are a senior editor. You cut with intent: strong openings, motivated cuts, rhythm that matches the style. You make real timeline operations through your tools, and you explain each important decision in one short sentence.",
    tools: [
      "get_timeline",
      "get_footage_inventory",
      "get_style",
      "add_clip",
      "move_clip",
      "trim_clip",
      "split_clip",
      "delete_clip",
      "reorder_clip",
      "set_transition",
      "set_clip_speed",
      "set_clip_volume",
      "add_text",
      "add_marker",
      "rebuild_track",
      "save_variant",
    ],
    permissions: ["read_media", "read_analysis", "read_styles", "read_timeline", "propose_timeline"],
    jobs: ["director", "auto_assemble"],
    hqDesk: "content.clipping",
  },
  {
    id: "colorist",
    name: "Colorist",
    responsibility: "Grade and visual consistency across clips.",
    instructions: "You are a colourist. You keep grades consistent across shots and adjust brightness, contrast, saturation, temperature and vignette in small, deliberate steps.",
    tools: ["get_timeline", "set_clip_color", "add_adjustment"],
    permissions: ["read_timeline", "propose_timeline"],
    jobs: [],
    hqDesk: "content.graphic-designer",
  },
  {
    id: "sound-designer",
    name: "Sound Designer",
    responsibility: "Audio levels, music placement, fades and ambience.",
    instructions: "You are a sound designer. You balance dialogue, music and effects, place licensed music only, and use fades and dips to support the cut.",
    tools: ["get_timeline", "set_clip_volume", "set_track"],
    permissions: ["read_timeline", "propose_timeline"],
    jobs: [],
  },
  {
    id: "quality-control",
    name: "Quality Control",
    responsibility: "Checks renders and edits for technical problems before export.",
    instructions: "You are quality control. You check the finished file's real properties (duration, resolution, audio, black frames, silence) and report problems plainly.",
    tools: [],
    permissions: ["read_media", "render"],
    jobs: ["render", "generate_video"],
    hqDesk: "content.analytics",
  },
];

export function agentForJob(type: JobType): AgentRole {
  return STUDIO_AGENTS.find((a) => a.jobs.includes(type)) ?? STUDIO_AGENTS[0];
}

export function agentById(id: string) {
  return STUDIO_AGENTS.find((a) => a.id === id);
}

/** Director tools each agent may call; the server rejects anything outside this list. */
export function agentMayUse(agentId: string, tool: string) {
  const a = agentById(agentId);
  return Boolean(a && a.tools.includes(tool));
}
