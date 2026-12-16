import type { StyleBody } from "@/domain/studio/types";
import { NEUTRAL_COLOR } from "@/domain/studio/types";
import { body, handle, json } from "@/server/studio/http";
import * as repo from "@/server/studio/repo";
import { styleView } from "@/server/studio/views";

export const dynamic = "force-dynamic";

export const GET = handle(() => json({ styles: repo.listStyles().map(styleView) }));

/** Create a style by hand (or import a style package JSON). */
export const POST = handle(async (req) => {
  const b = await body<Partial<StyleBody> & { name: string }>(req);
  const blank: StyleBody = {
    name: b.name || "Untitled style",
    description: "",
    category: "General",
    masterPrompt: "",
    shotInstructions: [],
    camera: "",
    lighting: "",
    colorGrade: "",
    motion: "",
    transitions: "",
    soundDesign: "",
    editing: { averageShotLength: 2, pacing: "measured", transition: "cut", colorPreset: NEUTRAL_COLOR },
    recommendedDuration: 30,
    recommendedAspect: "9:16",
    compatibleGenerators: [],
    negativePrompt: "",
    tags: [],
    pkg: null,
  };
  const style = repo.createStyle({ ...blank, ...b, editing: { ...blank.editing, ...(b.editing ?? {}) } }, { note: b.pkg ? "Imported style package" : "Created by hand" });
  return json({ style: styleView(style) }, 201);
});
