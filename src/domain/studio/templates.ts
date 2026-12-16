import { NEUTRAL_COLOR, type StyleBody, type TransitionType } from "./types";

/**
 * Starter templates for the Prompt Vault. These are hand-written starting points, labelled as
 * templates in the UI; they are not derived from any reference video. Duplicate one to make it yours.
 */
function t(
  name: string,
  category: string,
  description: string,
  look: { camera: string; lighting: string; color: string; motion: string; transitions: string; sound: string },
  edit: { asl: number; pacing: StyleBody["editing"]["pacing"]; transition: TransitionType; color: Partial<typeof NEUTRAL_COLOR> },
  duration: number,
  aspect: string,
  tags: string[],
): StyleBody {
  return {
    name,
    category,
    description,
    masterPrompt: `${description} Camera: ${look.camera} Lighting: ${look.lighting} Colour: ${look.color} Motion: ${look.motion} Editing: ${look.transitions}`,
    shotInstructions: [
      { label: "Opening", duration: Math.max(1, edit.asl * 2), instruction: "Strongest, most graphic image first; establish place and tone within the first second." },
      { label: "Build", duration: Math.max(2, duration * 0.6), instruction: "Alternate wide context with close detail; keep the subject's motion continuous across cuts." },
      { label: "Close", duration: Math.max(1, edit.asl * 2), instruction: "End on a held, resolved image that can loop back to the opening." },
    ],
    camera: look.camera,
    lighting: look.lighting,
    colorGrade: look.color,
    motion: look.motion,
    transitions: look.transitions,
    soundDesign: look.sound,
    editing: { averageShotLength: edit.asl, pacing: edit.pacing, transition: edit.transition, colorPreset: { ...NEUTRAL_COLOR, ...edit.color } },
    recommendedDuration: duration,
    recommendedAspect: aspect,
    compatibleGenerators: ["Veo 3.1", "Kling 3.0", "Runway"],
    negativePrompt: "text, captions, logos, watermarks, warped geometry, extra fingers, morphing faces, flicker, plastic skin, oversharpening, HDR look, stock-footage look",
    tags,
    pkg: null,
  };
}

export const STYLE_TEMPLATES: StyleBody[] = [
  t("Luxury Documentary", "Luxury Cinematic", "Quiet, observational luxury documentary: slow reveals, natural textures, measured narration.",
    { camera: "Slow gimbal push-ins and lateral slides, 35mm and 85mm, eye level.", lighting: "Soft window light and warm practicals, gentle falloff.", color: "Warm neutral, soft contrast, rich skin tones, gentle highlight roll-off.", motion: "Unhurried subject motion, occasional 50% slow motion on details.", transitions: "Mostly cuts on motion, slow crossfades between chapters.", sound: "Room tone, close foley on textures, sparse piano or strings under narration." },
    { asl: 3.2, pacing: "slow", transition: "crossfade", color: { contrast: 1.05, saturation: 0.95, temperature: 400, vignette: 0.2 } }, 60, "16:9", ["luxury", "documentary", "slow"]),
  t("Cinematic Founder Story", "Founder Storytelling", "Personal founder story: intimate interview, b-roll of the work, rising emotional arc.",
    { camera: "Locked-off interview at 50mm with a slow push; handheld b-roll at 35mm.", lighting: "Single soft key at 45 degrees, negative fill, warm practical in the background.", color: "Low-saturation, warm midtones, cool shadows.", motion: "Real working moments: hands, screens, walking.", transitions: "Cuts on the spoken beat, J-cuts into b-roll.", sound: "Clean voice, subtle score that swells on the turning point." },
    { asl: 2.4, pacing: "measured", transition: "cut", color: { contrast: 1.08, saturation: 0.9, temperature: 250, vignette: 0.25 } }, 45, "9:16", ["founder", "interview", "story"]),
  t("High-End Commercial", "Product Commercials", "Polished commercial: hero product moments, precise motion, premium finish.",
    { camera: "Motion-control style slides and orbits, macro details, 50-100mm.", lighting: "Hard rim lights with soft fill, controlled reflections.", color: "Clean, high contrast, saturated brand accents.", motion: "Precise, deliberate product motion; speed ramps on reveals.", transitions: "Match cuts on shape and motion, quick whip transitions.", sound: "Designed whooshes and hits on every cut, punchy music." },
    { asl: 1.2, pacing: "fast", transition: "cut", color: { contrast: 1.15, saturation: 1.12 } }, 30, "9:16", ["commercial", "product", "premium"]),
  t("Dark Moody Cinematography", "Documentary", "Low-key, moody visual language with deep shadows and pools of light.",
    { camera: "Slow push-ins, static wides, 35mm.", lighting: "Single motivated source, hard falloff to black.", color: "Crushed blacks, desaturated, cool shadows with warm highlights.", motion: "Minimal; silhouettes and slow gestures.", transitions: "Hard cuts and dips to black between sections.", sound: "Low drones, sparse sound design, silence used as punctuation." },
    { asl: 2.8, pacing: "slow", transition: "dip_black", color: { brightness: -0.06, contrast: 1.2, saturation: 0.75, temperature: -200, vignette: 0.45 } }, 30, "9:16", ["dark", "moody", "low-key"]),
  t("Futuristic Technology", "AI Technology", "Sleek tech aesthetic: clean geometry, screens, light trails.",
    { camera: "Smooth dolly moves, symmetric framing, 24-35mm.", lighting: "Cool LED practicals, edge light, screen glow.", color: "Teal and cyan with neutral whites, high clarity.", motion: "Smooth, continuous movement; UI and light motion.", transitions: "Slide and wipe transitions aligned to motion direction.", sound: "Synth pulses, digital textures, risers into reveals." },
    { asl: 1.6, pacing: "fast", transition: "wipe_left", color: { contrast: 1.1, saturation: 1.05, temperature: -600 } }, 30, "16:9", ["tech", "futuristic", "ai"]),
  t("Fast-Paced Viral Edit", "High-Energy Social Media", "Hook in the first half-second, cuts on every beat, constant visual change.",
    { camera: "Handheld energy, punch-ins, varied angles.", lighting: "Bright and contrasty.", color: "Punchy, saturated, high contrast.", motion: "Constant motion and speed ramps.", transitions: "Hard cuts on beat, occasional flash frames.", sound: "Trending-style beat, hits and risers synced to cuts." },
    { asl: 0.6, pacing: "frenetic", transition: "cut", color: { contrast: 1.15, saturation: 1.2 } }, 15, "9:16", ["viral", "fast", "beat"]),
  t("Architectural Film", "Real Estate", "Geometry-led architectural film: lines, light and space.",
    { camera: "Slow slides along lines, symmetric one-point perspective, 24mm.", lighting: "Natural daylight, golden hour exteriors.", color: "Neutral, clean whites, natural materials.", motion: "Very slow, steady moves; people as scale.", transitions: "Cuts on geometry, slow crossfades.", sound: "Ambient space, minimal piano." },
    { asl: 3.5, pacing: "slow", transition: "crossfade", color: { contrast: 1.05, saturation: 0.95 } }, 45, "16:9", ["architecture", "space", "slow"]),
  t("Luxury Real Estate", "Real Estate", "Premium property tour: grand entrances, details, lifestyle moments.",
    { camera: "Gimbal walk-throughs, drone establishing shots, 24-35mm.", lighting: "Bright, airy daylight with practicals on.", color: "Warm whites, lifted but clean shadows, rich greens.", motion: "Smooth forward movement through doorways.", transitions: "Move-through cuts and crossfades.", sound: "Elegant upbeat music, soft ambience." },
    { asl: 2.2, pacing: "measured", transition: "crossfade", color: { brightness: 0.03, contrast: 1.05, saturation: 1.05, temperature: 300 } }, 45, "9:16", ["real estate", "luxury", "tour"]),
  t("Minimalist Product Commercial", "Product Commercials", "One product, clean backgrounds, considered motion.",
    { camera: "Static and slow turntable, 85-100mm macro.", lighting: "Large soft source, clean gradient background.", color: "Neutral, clean, subtle contrast.", motion: "Slow rotations and reveals.", transitions: "Cuts and gentle crossfades.", sound: "Minimal tones, tactile foley." },
    { asl: 2.0, pacing: "measured", transition: "crossfade", color: { contrast: 1.05, saturation: 0.95 } }, 20, "1:1", ["minimal", "product"]),
  t("Cinematic Drone Film", "Travel", "Sweeping aerial film: scale, landscape and reveals.",
    { camera: "Slow aerial push, reveals over ridges, top-down passes.", lighting: "Golden hour and blue hour.", color: "Warm highlights, deep blues, rich contrast.", motion: "Constant smooth aerial motion.", transitions: "Crossfades and match cuts on horizon lines.", sound: "Epic score, wind ambience." },
    { asl: 3.0, pacing: "slow", transition: "crossfade", color: { contrast: 1.1, saturation: 1.1, temperature: 300 } }, 45, "16:9", ["drone", "travel", "aerial"]),
];

export const DEFAULT_COLLECTIONS = ["Luxury Cinematic", "Real Estate", "Business Marketing", "Documentary", "High-Energy Social Media", "Product Commercials", "AI Technology", "Travel", "Founder Storytelling", "Fashion Films"];
