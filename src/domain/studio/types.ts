/**
 * Cinematic Studio data model. Pure types shared by the server, the API and the editor UI.
 *
 * Rules the model encodes:
 * - Original media is immutable. Edits live in timelines that point at source ranges.
 * - Every AI result is stored with the inputs it was actually given (`inputs`), so the UI can
 *   show exactly what the model saw (frames, metrics) and never implies it watched more.
 * - Saved styles (the Prompt Vault) are versioned: editing creates a new version.
 */

export type AssetKind = "reference" | "footage" | "audio" | "brand" | "generated" | "export";

export type AssetStatus =
  | "awaiting_file" // a link was saved but the platform does not allow direct import; upload the file
  | "uploading"
  | "processing" // probe, proxy, thumbnails, waveform
  | "ready"
  | "failed";

export type Platform = "instagram" | "tiktok" | "youtube" | "vimeo" | "x" | "facebook" | "direct" | "upload" | "other";

export interface MediaInfo {
  duration: number; // seconds
  width: number;
  height: number;
  /** Width / height after rotation metadata is applied. */
  aspect: number;
  aspectLabel: string; // "9:16", "16:9", "1:1", "4:5", or "1.85:1"
  fps: number;
  videoCodec: string | null;
  audioCodec: string | null;
  hasAudio: boolean;
  hasVideo: boolean;
  bitrate: number | null;
  sizeBytes: number;
  rotation: number;
  container: string;
}

export interface Asset {
  id: string;
  kind: AssetKind;
  name: string;
  status: AssetStatus;
  error?: string | null;
  projectId: string | null; // the project it belongs to (references can also be shared)
  sourceUrl: string | null;
  platform: Platform;
  description: string;
  tags: string[];
  favorite: boolean;
  archived: boolean;
  originalFile: string | null; // file name inside the originals folder
  media: MediaInfo | null;
  /** Analysis state for the AI pipeline. */
  analysisStatus: "none" | "queued" | "metrics" | "analyzing" | "done" | "failed" | "needs_ai_key";
  createdAt: string;
  updatedAt: string;
  /** Rights note recorded at import: the user confirms they may use the file. */
  rightsConfirmed: boolean;
  generatedBy?: { provider: string; jobId: string; prompt: string } | null;
}

export interface Collection {
  id: string;
  name: string;
  kind: "references" | "footage" | "styles" | "general";
  createdAt: string;
}

/** Deterministic measurements made with FFmpeg. No model involved. */
export interface MediaMetrics {
  scenes: { start: number; end: number; score: number }[];
  shotCount: number;
  averageShotLength: number;
  cutsPerMinute: number;
  /** One sample per second. Brightness / saturation 0..1, motion 0..1 (frame difference). */
  perSecond: { t: number; brightness: number; saturation: number; motion: number; sharpness: number | null }[];
  averages: { brightness: number; saturation: number; motion: number; sharpness: number | null; contrast: number };
  audio: {
    present: boolean;
    integratedLufs: number | null;
    loudnessRange: number | null;
    truePeak: number | null;
    silences: { start: number; end: number }[];
  };
  /** Timestamped stills used for AI analysis and the contact sheet. */
  frames: { t: number; file: string }[];
  contactSheet: string | null;
  /** 64-bit average hashes of sampled frames, used to find repeated footage. */
  frameHashes: { t: number; hash: string }[];
  segments: { start: number; end: number }[]; // analysis segments for long media
  measuredAt: string;
}

/** What was actually sent to the model, stored with every AI result. */
export interface AiInputs {
  model: string;
  frames: number[]; // timestamps of the frames the model saw
  contactSheet: boolean;
  metrics: boolean;
  transcript: boolean;
  audioHeard: false; // Claude does not receive audio; audio facts come from measured metrics only
  segments: number;
  note: string;
}

export interface ShotBreakdownItem {
  start: number;
  end: number;
  description: string;
  shotSize: string;
  cameraMovement: string;
  lens: string;
  purpose: string;
}

export interface ReferenceAnalysis {
  summary: string;
  shots: ShotBreakdownItem[];
  camera: string;
  lensAndFraming: string;
  lighting: string;
  colorGrade: string;
  motion: string;
  editingRhythm: string;
  transitions: string;
  audio: string;
  emotionalTone: string;
  storyStructure: string;
  productionStyle: string;
  generationRecommendations: string;
  blueprint: string;
  confidenceNotes: string;
}

export interface FootageClipReport {
  summary: string;
  subjects: string[];
  cameraMovement: string;
  lighting: string;
  composition: string;
  focusQuality: string;
  audioQuality: string;
  quality: "excellent" | "good" | "usable" | "poor";
  suggestedUsage: string;
  suggestedStyle: string;
  usefulMoments: { start: number; end: number; note: string }[];
  unusableMoments: { start: number; end: number; reason: string }[];
  brollCandidates: { start: number; end: number; note: string }[];
  openingCandidate: { start: number; end: number; reason: string } | null;
  closingCandidate: { start: number; end: number; reason: string } | null;
}

export interface Analysis {
  id: string;
  assetId: string;
  version: number;
  kind: "reference" | "footage";
  status: "done" | "failed";
  result: ReferenceAnalysis | FootageClipReport | null;
  inputs: AiInputs | null;
  edited: boolean; // true when the user edited the text by hand
  error?: string | null;
  createdAt: string;
}

/** A Prompt Vault entry body. Every edit is stored as a new immutable version. */
export interface StyleBody {
  name: string;
  description: string;
  category: string;
  masterPrompt: string;
  shotInstructions: { label: string; duration: number; instruction: string }[];
  camera: string;
  lighting: string;
  colorGrade: string;
  motion: string;
  transitions: string;
  soundDesign: string;
  editing: { averageShotLength: number; pacing: "slow" | "measured" | "fast" | "frenetic"; transition: TransitionType; colorPreset: ColorAdjust };
  recommendedDuration: number;
  recommendedAspect: string;
  compatibleGenerators: string[];
  negativePrompt: string;
  tags: string[];
  /** A full style package (deep breakdown, plates, assembly order). Present on curated packages. */
  pkg?: StylePackage | null;
}

/**
 * A style package: the complete, reusable creative brief distilled from one reference.
 * Curated packages (made by hand or by a long analysis) carry all of this; quick AI styles carry
 * only the StyleBody fields.
 */
export interface StylePackage {
  slug: string;
  number: number;
  referenceUrl: string;
  creator: string;
  observed: string; // facts about the source file
  headline: string; // the big lesson in one or two sentences
  acts: { start: number; end: number; name: string; purpose: string }[];
  houseRules: string[]; // rules that win on the user's own footage
  shots: { start: number; end: number; shot: string; framing: string; light: string; motion: string; text: string; cut: string; inverted?: boolean }[];
  typography: string[];
  editingNotes: string[];
  soundNotes: string[];
  styleAnchor: string; // paste at the start of every generator prompt
  plates: { id: string; name: string; duration: number; prompt: string; usedAt: string }[];
  assembly: string[];
  generators: { name: string; clipLength: string; bestUse: string; consistency: string }[];
  editEffects: { name: string; how: string }[];
  checklist: string[];
  sources: string[];
}

export interface Style {
  id: string;
  currentVersion: number;
  favorite: boolean;
  isTemplate: boolean;
  archived: boolean;
  thumbnailAssetId: string | null;
  sourceAssetIds: string[]; // references it came from
  combination: { assetId: string; aspects: string[] }[] | null;
  createdAt: string;
  updatedAt: string;
  body: StyleBody; // the current version's body
}

export interface StyleVersion {
  styleId: string;
  version: number;
  body: StyleBody;
  note: string;
  author: "user" | "ai" | "template";
  createdAt: string;
}

// ---------------------------------------------------------------- Timeline

export type TrackKind = "video" | "audio" | "music" | "voiceover" | "text" | "effects" | "transitions";

export type TransitionType = "cut" | "crossfade" | "dip_black" | "dip_white" | "wipe_left" | "slide_up";

export interface ColorAdjust {
  brightness: number; // -1..1, 0 = none
  contrast: number; // 0.5..2, 1 = none
  saturation: number; // 0..3, 1 = none
  temperature: number; // Kelvin shift, -3000..3000, 0 = none (positive = warmer)
  vignette: number; // 0..1
}

export const NEUTRAL_COLOR: ColorAdjust = { brightness: 0, contrast: 1, saturation: 1, temperature: 0, vignette: 0 };

export interface MediaClip {
  id: string;
  type: "media";
  trackId: string;
  assetId: string;
  start: number; // timeline seconds
  in: number; // source seconds
  out: number; // source seconds (exclusive)
  speed: number; // 0.25..4
  volume: number; // 0..2
  fadeIn: number;
  fadeOut: number;
  color: ColorAdjust;
  /** Transition INTO this clip from whatever is before it on the same track. */
  transitionIn: { type: TransitionType; duration: number } | null;
  label?: string;
  /** Short, readable reason an AI or rule placed this clip here. */
  note?: string;
}

export interface TextClip {
  id: string;
  type: "text";
  trackId: string;
  start: number;
  duration: number;
  text: string;
  role: "title" | "subtitle" | "caption";
  position: "top" | "center" | "bottom" | "lower_third";
  size: number; // percent of output height, e.g. 6
  color: string; // #rrggbb
  weight: "regular" | "bold";
  background: boolean;
  fadeIn: number;
  fadeOut: number;
}

/** An adjustment layer: a grade applied to everything under it between start and start+duration. */
export interface EffectClip {
  id: string;
  type: "effect";
  trackId: string;
  start: number;
  duration: number;
  effect: "grade" | "letterbox" | "blur";
  color: ColorAdjust;
  amount: number; // letterbox ratio / blur strength
}

export type Clip = MediaClip | TextClip | EffectClip;

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  muted: boolean;
  locked: boolean;
  hidden: boolean;
  volume: number;
}

export interface Marker {
  id: string;
  t: number;
  label: string;
  color: string;
}

export interface Timeline {
  fps: number;
  width: number;
  height: number;
  aspectLabel: string;
  tracks: Track[];
  clips: Clip[];
  markers: Marker[];
  styleId: string | null;
}

export interface TimelineVersion {
  id: string;
  projectId: string;
  number: number;
  label: string;
  source: "autosave" | "manual" | "ai_proposal" | "ai_applied" | "rules" | "restore";
  status: "saved" | "proposed" | "rejected";
  createdAt: string;
  explanation?: string | null;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: "active" | "archived";
  styleId: string | null;
  notes: string;
  ui: { playhead: number; zoom: number; tab: string; selected: string[] } | null;
  createdAt: string;
  updatedAt: string;
  openedAt: string;
}

// ---------------------------------------------------------------- Jobs

export type JobType =
  | "ingest"
  | "measure"
  | "analyze_reference"
  | "analyze_footage"
  | "generate_style"
  | "combine_styles"
  | "director"
  | "auto_assemble"
  | "render"
  | "generate_video"
  | "import_url";

export type JobStage =
  | "awaiting_import"
  | "processing"
  | "analyzing"
  | "prompt_generation"
  | "editing"
  | "awaiting_review"
  | "rendering"
  | "completed"
  | "failed"
  | "cancelled";

export interface Job {
  id: string;
  type: JobType;
  stage: JobStage;
  status: "queued" | "running" | "done" | "failed" | "cancelled" | "waiting";
  agent: string; // agent role id handling it
  projectId: string | null;
  assetId: string | null;
  title: string;
  progress: number; // 0..1
  detail: string;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  attempts: number;
  cancelable: boolean;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ExportProfile {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  videoBitrateK: number;
  codec: "h264" | "hevc" | "prores";
  audioBitrateK: number;
  audioSampleRate: number;
  captions: "none" | "burn_in" | "sidecar";
}

export interface ExportRecord {
  id: string;
  projectId: string;
  versionId: string | null;
  profile: ExportProfile;
  filename: string;
  status: "queued" | "rendering" | "done" | "failed" | "cancelled";
  progress: number;
  file: string | null;
  sizeBytes: number | null;
  duration: number | null;
  error: string | null;
  jobId: string;
  createdAt: string;
  finishedAt: string | null;
}
