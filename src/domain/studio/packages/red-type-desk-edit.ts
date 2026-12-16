import type { StyleBody } from "../types";

/**
 * Style package #1, "Red Type Desk Edit". Curated by Mantis on 2026-12-16 from a frame-by-frame
 * watch (6 fps) of the reference reel plus a vidIQ watch. Estimates in the source are marked "est.".
 * This is shipped with the app so the package exists on every install; the studio seeds it into
 * the Prompt Vault as a template and never overwrites a user's edited version.
 */
const S = (start: number, end: number, shot: string, framing: string, light: string, motion: string, text: string, cut: string, inverted = false) => ({ start, end, shot, framing, light, motion, text, cut, inverted });

export const RED_TYPE_DESK_EDIT: StyleBody = {
  name: "Red Type Desk Edit",
  category: "High-Energy Social Media",
  description:
    "13.5 s motivational desk-setup edit: a stutter hook, a black-and-white talking middle with red kinetic words wrapped around the subject, then a colour montage on a hard beat drop. About half of the look happens in the edit, not the camera.",
  masterPrompt: `A 13.5-second vertical 9:16 cinematic motivational edit about a young self-taught video creator who refuses to consider failure. Real-camera look, shot on a full-frame mirrorless camera at night in a small home studio, plus one overcast outdoor shot. Fast montage, 40+ cuts, every frame photographic and physically real, no CGI look.

CHARACTER (same person in every shot): South Asian man, early 20s, short dark wavy hair, clean-shaven, slim build, plain black crew-neck T-shirt. Shown mostly from behind or in silhouette; face only in macro eye shots and one profile.

LOCATION: dark bedroom editing studio. White mesh ergonomic office chair with a tall slatted backrest. Desk with two monitors glowing white, a PC tower with three glowing red ring fans, white mechanical keyboard with blue underglow, over-ear headphones with a gold-rimmed cup, an analog red alarm clock, a warm cylinder desk lamp, a beige-shade floor lamp at the left, a boom-arm microphone, a small green plant, a paperback book about money psychology, a glass of water. Wall of small framed posters. Desk top covered in printed photo cards (moodboard of film stills and portraits).

LOOK: low-key, high contrast, deep crushed blacks with no lifted shadows, soft highlight roll-off. Practical lights only: monitor spill, red PC fan glow, warm tungsten lamp, cyan keyboard LEDs. Macro and product shots in colour (amber vs cyan, red accents). Story shots (eye, back-of-chair, outdoor) in near-monochrome desaturated black and white with a faint warm-sepia tint. Fine film grain, slight halation around lights, natural lens bloom. Shallow depth of field, 35mm, 50mm and 100mm macro looks.

TIMELINE:
0.0-2.2s HOOK STUTTER: rapid 0.1-0.3s flashes. Extreme close-up of a half-closed eye (B&W, static). Top-down dark desk still life: book, headphones, alarm clock. Blurred keyboard glow. Open book pages. Hand writing in a notebook. Headphones macro with gold rim light. Low-angle backlit keyboard with blue underglow. Overhead printed photo cards on white desk. A hand reaching against a dark background.
2.2-3.0s MACRO EYE: 100mm macro, eye fills the frame, brown iris, eyelid slowly lifts from closed to wide open and stares straight into lens, catchlight window in the pupil, very slow push-in, B&W with warm sepia cast.
3.0-5.6s BACK-OF-CHAIR: locked-off shot from directly behind the man at shoulder height, 35mm, chair backrest centered in the lower frame, his head silhouetted against two bright white monitors, red fan rings soft in the background right. He sits still, tiny head movement. Fully B&W; leave clean space left, right and above his head for titles.
5.6-6.9s OUTDOOR RELEASE: overcast pale sky, dark treeline at the bottom of frame, camera low behind him at waist height, 50mm. He spreads his arms wide then lifts both fists straight overhead, smooth deliberate motion, slight handheld drift. Desaturated, nearly white sky, figure in dark silhouette.
6.9-7.4s Quick ghosted dissolve into the overhead photo-card moodboard on a white desk.
7.4-13.2s DROP MONTAGE IN COLOUR, cuts every 0.15-0.4s on the beat: overhead moodboard prints; top-down dark desk still life with warm red light; monitor waking up to a black screen; open book beside the plant with the keyboard soft behind; whip-pan smear across the keyboard and red fans; wide desk with red fan rings and alarm clock; the man holding his head in both hands in front of an editing timeline, lit by a warm lamp; the man at the desk in a dark room, silhouette, floor lamp on the left; profile close-up as he snaps his head sharply toward the camera, handheld, posters and boom mic behind him; low-angle keyboard against a glowing warm lamp, blue LEDs; hands typing on a white keyboard, wristwatch, red light; overhead moodboard prints again.
13.2-13.5s END: an open hand reaching up into a flat white sky, fingers spread, slow upward motion, then cut to black.

CAMERA: mostly locked-off or slow slider moves (push-ins and lateral slides of 2-5 cm per second), one handheld whip-pan, one handheld head-turn follow. Natural 180-degree-shutter motion blur. Focus breathing on macro shots.

SOUND: 0-2.2s chopped stutter of the drop sound, each burst on a flash frame with dead silence between. 2.2-3.0s silence and a soft breath. 3.0-7.3s an interview: a calm female interviewer asks what he will do if his dream fails; a calm, low male voice answers that failure never even crosses his mind; faint ambient pad under it. 7.4s heavy hit into a dark, distorted 808 phonk-trap beat (about 130-140 BPM, felt half-time), sustained detuned synth lead. Two full-stop dropouts of about 0.15s at 9.8s and 12.3s. Mechanical keyboard clacks and whooshes on whip cuts. Ends on the beat at 13.4s.

QUALITY: photorealistic, physically accurate light falloff and reflections, real skin texture and pores in macro, legible but unbranded book and screen surfaces, stable geometry of keyboard keys and chair slats, consistent character, no flicker, no morphing, natural motion blur, no generated text.

AVOID: on-screen text, captions, subtitles, logos, watermarks, brand names, plastic skin, waxy CGI, warped keyboards, melting fingers, extra fingers, morphing faces, flicker, colour shifts between shots, oversharpening, HDR look, stock-footage look, teal-orange LUT look, lifted blacks, random scene changes, slow-motion unless stated.`,
  shotInstructions: [
    { label: "Hook stutter", duration: 2.2, instruction: "Machine-gun stutter of 0.1-0.3 s flashes (eye, desk still life, keyboard, book, headphones, moodboard, reaching hand), half inverted on AI plates only. Chopped audio burst on each flash, dead silence between." },
    { label: "Macro eye", duration: 0.8, instruction: "Eye opens from closed to wide and stares into the lens. The 'waking up' beat." },
    { label: "Back of chair", duration: 2.6, instruction: "Locked-off from behind at shoulder height, head silhouetted against monitors. Voice question plays; words appear one at a time." },
    { label: "Outdoor release", duration: 1.3, instruction: "Low behind him outdoors, arms spread then fists overhead. The answer lands here; big word goes behind his body." },
    { label: "Dissolve", duration: 0.5, instruction: "0.3 s ghosted cross-dissolve into the overhead moodboard." },
    { label: "Drop montage", duration: 5.8, instruction: "Colour returns on a heavy hit. Cuts every 0.15-0.4 s on the beat; one whip-pan, one white matte wipe, two 0.15 s audio dropouts with 'Ok-' / 'ay' stamps." },
    { label: "Reaching hand", duration: 0.3, instruction: "Open hand reaching into white sky, cut on the last beat. Mirrors the opening hand so the reel loops." },
  ],
  camera:
    "Almost entirely locked-off or very slow slider moves; energy comes from the cutting. Two exceptions: one handheld whip-pan smear (8.45 s) and one handheld follow of a fast head turn (11.45 s). Low camera heights: desk level for gear, waist level outdoors, shoulder level behind the chair. Lens look (est.): 100mm macro for the eye, 85mm headphones, 50mm books and outdoors, 35mm room and keyboard. Shallow depth of field on product shots with creamy LED bokeh. Natural 180-degree shutter blur, no artificial speed ramps.",
  lighting:
    "All practical and motivated. Monitors key the back-of-chair shot (subject in pure silhouette). Red PC fan rings and cyan keyboard LEDs as accents. Warm tungsten desk lamp and a beige floor lamp are the only warm key. Eye: soft top-front key with a window catchlight. Outdoors: flat overcast backlight. High contrast (est. 8:1 or more); shadows fall off hard to black.",
  colorGrade:
    "Two grades used as storytelling: the story section (eye, chair, outdoor) is desaturated black and white with a faint warm-sepia lift; the drop montage is colour, amber tungsten against cyan LEDs with red accents. Red (about #E3121B, est.) is reserved for the type. Crushed blacks, soft highlight clipping, light film grain. HOUSE RULE: on your own footage keep natural colour (no B&W grade, no invert flashes); B&W and invert flashes apply only to AI-generated plates.",
  motion:
    "Subject motion is real and weighted: the eyelid lift is slow and natural, arms-up is smooth and deliberate, the head turn is a sharp snap with blur. Nothing floats. About 45 cuts in 13.5 s, average shot 0.3 s; the only long holds are the eye (0.8 s), the chair (2.6 s) and the outdoor shot (1.3 s), which carry the spoken line.",
  transitions:
    "Hard cuts on beats and syllables; one ghosted dissolve (outdoor into moodboard, about 0.3 s); one white paper-shape matte wipe; inverted flash frames as impact transitions (AI plates only); one whip-pan smear. Structure: stutter hook, slow story, fast payoff. Ends on a reaching hand that mirrors the opening so the reel loops.",
  soundDesign:
    "0-2.3 s gated stutter: loud bursts (about -7 dB) alternating with near-silence every 0.1-0.3 s, one burst per picture flash. 2.3-3.0 s near-silence and a breath. 3.0-7.3 s a hushed two-voice interview over a quiet pad; on-screen words follow the speech. 7.4 s the drop: dark phonk/trap, distorted 808, detuned lead, est. 130-140 BPM half-time, about -12 to -15 dB. Full-stop 0.15 s dropouts at 9.8 s and 12.3 s between 'Ok-' and 'ay'. Short fade 13.0-13.45 s. The original music and voices are copyrighted: record your own lines and use an original beat.",
  editing: {
    averageShotLength: 0.3,
    pacing: "frenetic",
    transition: "cut",
    colorPreset: { brightness: -0.03, contrast: 1.18, saturation: 1.0, temperature: 0, vignette: 0.25 },
  },
  recommendedDuration: 13.5,
  recommendedAspect: "9:16",
  compatibleGenerators: ["Veo 3.1", "Kling 3.0", "Sora 2"],
  negativePrompt:
    "text, letters, captions, subtitles, logos, brand names, watermarks, readable book titles, cheap CGI, plastic or waxy skin, beauty filter, oversharpening, HDR look, teal-orange LUT, lifted or milky blacks, colour flicker, exposure flicker, morphing face, changing hairstyle or clothes, warped keyboard, uneven or melting keys, bent chair slats, extra or missing fingers, fused hands, floating objects, impossible camera moves, random scene changes, sudden zooms, slow motion, timelapse, cartoon, anime, 3D render, stock-footage look, drone shot",
  tags: ["motivational", "desk setup", "kinetic type", "red type", "beat drop", "stutter hook", "b&w story", "phonk", "9:16"],
  pkg: {
    slug: "red-type-desk-edit",
    number: 1,
    referenceUrl: "https://www.instagram.com/reel/DbuFz6KPmM5",
    creator: "@imdebjiiit",
    observed: "13.55 s, 1280x720 at 30 fps (the downloaded master is 16:9; Instagram shows it cropped vertical), 'Original audio', 97,288 likes on 2026-12-16. Every subject is centre-framed, so a 9:16 recreation crops cleanly.",
    headline:
      "About half of what makes this reel look cinematic happens in the edit, not the camera: negative flash frames, stutter-gated audio, red type that goes behind the subject, grunge overlays and a hard drop at 7.4 s. Generate clean shots with AI, then do those effects in the edit. Never ask a generator to render the words.",
    acts: [
      { start: 0, end: 3.0, name: "The hook (tension)", purpose: "Machine-gun stutter of 0.1-0.3 s flashes, half inverted, chopped audio with dead silence between bursts. Ends on a macro eye slowly opening: the 'waking up' beat." },
      { start: 3.0, end: 7.4, name: "The question and the answer (story)", purpose: "Black and white, almost no movement. An interviewer asks what he will do if the dream fails; the answer is that failure never enters his mind. Words appear one at a time in red, wrapped around his head. The answer lands on the only outdoor shot, arms flung up." },
      { start: 7.4, end: 13.5, name: "The drop (payoff)", purpose: "Colour returns with a heavy beat. Rapid desk, book, keyboard and studio shots cut on the beat, two hard audio dropouts, a red blackletter 'Ok- / ay' stamp, and a final hand reaching into white sky." },
    ],
    houseRules: [
      "On your own footage: natural colour, no black-and-white grade.",
      "No invert (negative) flashes on your own clips; they apply only to AI-generated plates.",
      "White text unless you approve the red.",
      "Never ask a video generator to render words; add all type in the edit.",
    ],
    shots: [
      S(0.0, 0.13, "Eye, half-closed, looking down", "ECU, straight on, static, ~100mm macro", "B&W, soft top key", "Still", "none", "Hard cut"),
      S(0.13, 0.27, "Same eye, INV", "same", "Negative", "Still", "none", "Hard cut", true),
      S(0.27, 0.47, "Eye again", "same", "B&W", "Still", "none", "Hard cut"),
      S(0.47, 0.63, "Desk still life: money-psychology book, headphones, alarm clock", "High angle ~45°, 35mm, shallow DoF", "Dark, warm practical, crushed blacks", "Still", "none", "Hard cut"),
      S(0.63, 0.73, "Keyboard and monitors, INV, motion-blurred", "Low angle, whip blur", "Negative, near-white", "Smear", "none", "Hard cut", true),
      S(0.73, 0.93, "Keyboard with green and blue LEDs, monitor glare", "Low angle, 35mm", "Dark with blown monitor", "Smear settling", "none", "Hard cut"),
      S(0.93, 1.23, "Open book, then hand writing on paper, both INV", "Top-down, 50mm", "Negative, cyan tint", "Pen moves", "none", "Hard cut", true),
      S(1.23, 1.4, "Headphones macro, gold rim", "Low 45°, ~85mm, f/2-ish", "Cool slate + gold rim light", "Slow slide (est.)", "none", "Hard cut"),
      S(1.4, 1.6, "Mechanical keyboard backlit, blue underglow", "Desk-level, 35mm", "Cyan LEDs, warm lamp behind", "Slow slide", "none", "Hard cut"),
      S(1.6, 1.8, "Printed photo-card moodboard on white desk", "Overhead, 35mm", "Bright, neutral", "Still", "none", "Hard cut"),
      S(1.8, 2.15, "Hand reaching up, INV (bright hand on black)", "Medium, low angle", "Negative", "Hand rises", "none", "Hard cut", true),
      S(2.15, 2.95, "Eye opens from closed to wide, stares into lens", "ECU macro, iris centred, slow push-in", "B&W with warm sepia cast, window catchlight", "Eyelid lifts over ~0.6 s", "none", "Hard cut on first word"),
      S(3.0, 5.63, "Man from behind in white mesh chair facing two bright monitors, red fan rings right", "Medium wide, shoulder height, dead centre, locked off, ~35mm", "B&W, monitors blown white, head in silhouette", "Almost none", "Red words one by one: 'and what do you plan to do' / 'if this whole' / 'DREAM' (huge) 'of yours' / 'Doesn't' (huge) 'work out'", "Hard cut"),
      S(5.63, 6.9, "Same man outdoors from behind, overcast sky, treeline", "Medium, low at waist height, ~50mm, slight handheld", "Desaturated, sky near white", "Arms spread wide, then both fists overhead", "'it doesn't even enter my' then 'Consciousness' (full-width red blackletter, partly behind his body)", "Ghosted dissolve ~0.3 s"),
      S(6.9, 7.4, "Moodboard prints under the fading outdoor shot", "Overhead", "Colour returns", "Still", "'Consciousness' holds", "Hard cut on drop"),
      S(7.4, 7.6, "Overhead moodboard prints", "Overhead", "Neutral colour", "Still", "none", "Hard cut"),
      S(7.6, 7.75, "Keyboard, INV, orange keycaps", "Low angle", "Negative", "Still", "none", "Hard cut", true),
      S(7.75, 8.1, "Desk still life (book, headphones, clock) then same INV in cyan", "High angle", "Warm red, then negative", "Still", "none", "Hard cut", true),
      S(8.1, 8.3, "Black monitor with taskbar icons (screen waking)", "Straight on", "Black, tiny colour icons", "Still", "none", "Hard cut"),
      S(8.3, 8.45, "Open book, plant leaf foreground, keyboard soft behind", "High angle, 50mm, shallow DoF", "Warm tungsten page, cyan behind", "Slow drift", "none", "Whip"),
      S(8.45, 8.75, "Keyboard and red light, heavy smear", "Whip pan", "Red streaks", "Fast whip", "none", "Hard cut"),
      S(8.75, 8.95, "Wide desk: monitors, red fan rings, alarm clock", "Desk level, 35mm", "Red, cyan, warm", "Slow slide", "none", "Hard cut"),
      S(8.95, 9.15, "Man holding his head in both hands at an editing timeline", "Medium, side-front, low light", "Warm lamp, dark room", "Still, stressed", "none", "White matte wipe"),
      S(9.15, 9.3, "Irregular white paper-like shape covers the frame", "Overlay", "Pure white", "Shape flips across", "none", "Hard cut"),
      S(9.3, 9.8, "Man at desk from behind-side, red ring PC", "Medium wide, ~35mm", "Dark, red rings", "Still", "'Ok-' red blackletter, semi-transparent", "Audio gap, cut"),
      S(9.8, 10.2, "Editing-software splash screen on monitor, blurred", "Close, slight angle", "Dark, red", "Slow push", "'ay' red blackletter", "Hard cut"),
      S(10.2, 10.4, "Keyboard, INV", "Low", "Negative", "Still", "none", "Hard cut", true),
      S(10.4, 10.75, "Keyboard against a glowing warm cylinder lamp, blue LEDs", "Desk-level, 35mm, flare", "Amber vs cyan", "Lateral slide", "none", "Hard cut"),
      S(10.75, 11.45, "Wide dark room: floor lamp left, man silhouetted at desk; one INV flash at ~11.2", "Wide, static", "Low key, warm lamp", "Still", "none", "Hard cut"),
      S(11.45, 11.75, "Profile close-up, head snaps toward camera, posters and boom mic behind", "MCU, handheld follow, ~35mm", "Soft front key", "Fast head turn, motion blur", "none", "Grunge crossfade"),
      S(11.75, 12.1, "Full-frame green grunge wall texture", "Overlay", "Olive green, dirty", "Still", "'Ok-' red stencil-like", "Hard cut"),
      S(12.1, 12.3, "Desk still life (book, glass) under grunge texture", "High angle", "Green-tinted", "Still", "none", "Audio gap, cut"),
      S(12.3, 12.6, "Low-angle keyboard and lamp again", "Desk-level", "Amber vs cyan", "Still", "'ay' red blackletter", "Hard cut"),
      S(12.6, 13.15, "Moodboard prints / hands typing on white keyboard with wristwatch / prints", "Overhead and close", "Neutral, then red-lit", "Typing", "none", "Hard cut"),
      S(13.15, 13.45, "Open hand reaching up into flat white sky", "Medium, low angle", "Near-white, desaturated", "Hand rises slowly", "none", "Cut to end"),
    ],
    typography: [
      "Small words: lowercase red serif, about 3% of frame height, one word per spoken word, scattered on one line at head height (left, centre and right of the head).",
      "Big words: 'DREAM' and 'Doesn't' in a heavy bold sans, red, about 25% of frame width; where it crosses his head it becomes a dark fill with a red outline, so it reads as behind him.",
      "'Consciousness': full-width red blackletter (Old English style) with the same behind-the-body outline effect.",
      "Script accents: 'of', 'yours', 'work', 'out' in small red italic or script.",
      "'Ok-' / 'ay': red blackletter, slightly transparent, split across two shots and timed to the two audio dropouts.",
      "Recreate with a person cut-out above the text (CapCut Remove background on a duplicate layer, or After Effects Roto Brush).",
    ],
    editingNotes: [
      "About 45 cuts in 13.5 s; average shot 0.3 s. Long holds only on the eye (0.8 s), chair (2.6 s) and outdoor (1.3 s).",
      "Stutter hook, slow story, fast payoff: the slow middle makes the drop hit harder.",
      "Hard cuts on beats and syllables; one 0.3 s ghosted dissolve; one white paper-shape matte wipe; one whip-pan smear.",
      "Inverted flash frames as impact transitions: 9 flashes, each 1-3 frames (AI plates only per house rules).",
      "Grunge overlay: olive-green scratched wall texture fades over the montage at 11.7-12.3 s.",
      "Ends on a reaching hand; the opening has an inverted reaching hand, so the reel loops.",
    ],
    soundNotes: [
      "0-2.3 s gated stutter: bursts around -7 dB alternating with -40 to -50 dB every 0.1-0.3 s, each burst on a picture flash.",
      "2.3-3.0 s near-silence and a breath.",
      "3.0-7.3 s two-voice interview (female question, calm male answer) over a quiet pad; words on screen follow the speech.",
      "7.4 s the drop: dark phonk / trap, distorted 808, detuned lead, est. 130-140 BPM half-time, about -12 to -15 dB.",
      "9.8 s and 12.3 s: full-stop 0.15 s dropouts between 'Ok-' and 'ay'. 13.0-13.45 s short fade out.",
      "Recreate, don't copy: record your own lines (e.g. 'And if this whole dream never works out, what's plan B?' / 'Plan B never even crosses my mind.') and use an original beat with keyboard clacks and a whoosh on the whip.",
    ],
    styleAnchor:
      "Photoreal footage from a full-frame cinema camera, 9:16 vertical, night, small dark bedroom editing studio. Practical light only: white monitor glow, red PC fan rings, cyan keyboard LEDs, warm tungsten desk lamp. Crushed true blacks, soft highlight roll-off, fine film grain, slight halation, shallow depth of field, natural 180-degree shutter motion blur. Same young South Asian man in every shot: early 20s, short dark wavy hair, clean-shaven, slim, black crew-neck T-shirt. No text, no logos, no captions, no watermark.",
    plates: [
      { id: "P1", name: "Macro eye", duration: 4, usedAt: "0.0 and 2.2 s", prompt: "Extreme macro close-up of one brown eye filling the whole frame, 100mm macro lens, iris centred. Starts fully closed, eyelid slowly lifts over 1.5 seconds to wide open and stares straight into the lens. Window-shaped catchlight in the pupil, every lash and skin pore sharp, focus falls off within millimetres. Very slow push-in. Soft top-front key, deep shadow around the socket. Graded black and white with a faint warm sepia tint. No blinking after it opens." },
      { id: "P2", name: "Desk still life", duration: 4, usedAt: "hook and montage", prompt: "High-angle 45-degree shot of a dark desk corner: a paperback book about the psychology of money (cover unbranded, title unreadable), over-ear headphones lying flat, a red analog twin-bell alarm clock, a glass of water. 35mm lens, shallow focus on the book. Warm low tungsten side light, deep black background. Very slow clockwise slider orbit, about 3 cm per second. Nothing else moves." },
      { id: "P3", name: "Headphones macro", duration: 4, usedAt: "hook", prompt: "Low 45-degree close-up of dark matte over-ear headphones resting on the desk, 85mm lens at wide aperture. A thin gold rim light traces the edge of the ear cup. Behind, a white mechanical keyboard with blue underglow dissolves into round bokeh. Slow lateral slider move to the right. Cool slate shadows, warm gold highlight." },
      { id: "P4", name: "Keyboard hero", duration: 6, usedAt: "hook and montage", prompt: "Camera skimming at desk level just above white mechanical keycaps, 35mm lens, keycaps sharp in the foreground. Cyan LED underglow spills from beneath the keys. Behind the keyboard a glowing warm cylinder lamp creates a soft amber flare and rim light on the key edges; two monitors and red fan rings blur in the far background. Slow lateral dolly left to right. Every key straight, evenly spaced, no warping." },
      { id: "P5", name: "Moodboard overhead", duration: 4, usedAt: "hook, dissolve, montage", prompt: "Straight overhead shot of a white desk covered in neatly scattered printed photo cards: moody black-and-white film stills, portraits, dark posters, a few small contact-sheet strips. 35mm lens, everything in focus. Soft even daylight-balanced light. Very slow push down toward the cards. No readable words on any card." },
      { id: "P6", name: "Book and hand", duration: 6, usedAt: "hook and montage", prompt: "High-angle close-up of an open paperback book on the desk, a green plant leaf in the top-left foreground, a white keyboard with cyan LEDs blurred top-right. 50mm lens, focus on the page, text too soft to read. Warm tungsten desk lamp on the page. A hand enters and writes a few lines in a small notebook beside the book with a black pen. Slow drift across the page." },
      { id: "P7", name: "Back of chair (story shot)", duration: 8, usedAt: "3.0-5.63 s (the most important plate)", prompt: "Locked-off medium-wide shot from directly behind the man at shoulder height, perfectly centred. He sits in a white mesh ergonomic chair with a tall slatted backrest that fills the lower third of the frame. His head is a dark silhouette against two bright white monitors showing editing software. A PC tower with three glowing red ring fans sits soft to the right, shelves in the dark background. He sits almost still, one small head tilt. Generous empty space left, right and above his head. 35mm lens. Graded fully black and white, high contrast, monitors clipping to white." },
      { id: "P8", name: "Outdoor release", duration: 6, usedAt: "5.63-6.9 s", prompt: "Outdoors under a flat overcast sky, camera low at waist height directly behind the man, 50mm lens. A dark line of trees runs along the bottom of the frame, the sky is pale and almost white. He slowly spreads both arms wide, holds, then raises both fists straight overhead in a powerful, deliberate motion. Slight natural handheld drift. Desaturated, nearly black-and-white, his body a dark silhouette. Arms and hands anatomically correct throughout." },
      { id: "P9", name: "Stress at the edit", duration: 6, usedAt: "8.95 s", prompt: "Medium side-front shot in the dark studio: the man sits at the desk holding his head in both hands, elbows on the desk, staring at an editing timeline on the monitor. A warm cylinder lamp lights one side of his face, the rest falls to black. Red fan rings glow behind. Static camera, 35mm. Then he lets out a breath and slowly lowers his hands." },
      { id: "P10", name: "Wide room silhouette", duration: 6, usedAt: "9.3 and 10.75 s", prompt: "Wide static shot of the dark bedroom studio at night. A beige-shade floor lamp glows warm on the left. The man sits at the desk in silhouette, back three-quarters to camera, typing. Monitors and three red ring fans are the only other light. Deep black shadows, 28-35mm lens, nothing moves except his hands." },
      { id: "P11", name: "Head snap", duration: 4, usedAt: "11.45 s", prompt: "Medium close-up profile of the man in front of a wall of small framed posters and a boom-arm microphone. He sharply snaps his head to look straight into the camera; handheld camera follows the turn with natural motion blur, then settles. Soft frontal key, moody falloff, natural skin texture, shallow focus on his eyes." },
      { id: "P12", name: "Typing hands", duration: 4, usedAt: "12.6 s", prompt: "Close-up of two hands typing fast on a white mechanical keyboard, a black wristwatch on the left wrist, lit by red glow from the PC fans and a little cyan from the LEDs. 50mm lens, shallow focus on the fingers. Static camera. Five fingers on each hand, natural key travel." },
      { id: "P13", name: "Reaching hand (ending)", duration: 4, usedAt: "1.8 s (inverted) and 13.15 s", prompt: "Low-angle medium shot of one open hand and forearm reaching up into a flat, bright white overcast sky, fingers spread. The hand rises slowly and steadily, as if reaching for something just out of frame. Desaturated, almost black-and-white. Natural anatomy, five fingers." },
    ],
    assembly: [
      "0.00-2.20: P1 (0.13 s), P1 inverted, P1, P2, P4 inverted + blurred, P4, P6 inverted, P3, P4, P5, P13 inverted. Each 3-6 frames, chopped audio burst on each.",
      "2.20-3.00: P1 eye opening (best 0.8 s).",
      "3.00-5.63: P7, add the red words to the voice.",
      "5.63-6.90: P8 from arms spread to fists up; add 'Consciousness' behind his body at about 6.8 s.",
      "6.90-7.40: 0.3 s cross-dissolve into P5.",
      "7.40-13.15: drop montage, cuts on beat: P5, P4 inv, P2, P2 inv, screen wake, P6, whip smear, P4 wide, P9, white matte wipe, P10 with 'Ok-', splash screen with 'ay', P4 inv, P4, P10 (one inverted frame), P11, grunge texture with 'Ok-', P2 under grunge, P4 with 'ay', P5, P12, P5.",
      "13.15-13.45: P13, cut on the last beat.",
      "Shoot for real rather than generate: the monitor waking to a taskbar and the editing-software splash screen (screen-record your own computer, 2 s each).",
    ],
    generators: [
      { name: "Veo 3.1", clipLength: "4, 6 or 8 s, native 9:16, native audio", bestUse: "Best realism for macro, eye and product plates", consistency: "Ingredients: up to 3 reference images; first and last frame" },
      { name: "Kling 3.0", clipLength: "Up to 15 s, multi-shot in one generation, native audio", bestUse: "Whole 13.5 s in one pass from the master prompt, or the people plates", consistency: "Reference image or element for the man and the studio" },
      { name: "Sora 2", clipLength: "Per your access", bestUse: "Only with API or partner access (OpenAI shut the Sora app in March 2026)", consistency: "Image input as first frame" },
    ],
    editEffects: [
      { name: "Inverted flash", how: "Duplicate the clip, Effects or Adjust > Invert, trim to 2-4 frames. AI plates only." },
      { name: "Text behind subject", how: "Put the text layer between the clip and a duplicate with Remove background; show only an outline of the text where it overlaps, or lower the cut-out to about 70% opacity." },
      { name: "Audio stutter", how: "Chop the drop sound into 0.1-0.3 s bursts aligned to each flash cut, silence between." },
      { name: "White matte wipe", how: "Irregular white paper-like shape flips across the frame for about 0.15 s." },
      { name: "Grunge overlay", how: "Olive-green scratched wall texture faded over the montage at 11.7-12.3 s." },
    ],
    checklist: [
      "Same man in every shot: hair, black T-shirt, build (use the reference stills every time)",
      "Same chair, desk, keyboard, red fan rings and lamps across all studio plates",
      "Story shots (P1, P7, P8, P13) graded B&W; montage in colour; no other grade changes",
      "Blacks crushed equally in every plate; no shot brighter or flatter than its neighbours",
      "Keyboard keys, fingers and chair slats stay straight with no warping (scrub frame by frame)",
      "No generated text anywhere; all words added in the edit",
      "Big words go behind his head or body; small words follow the voice word by word",
      "9 inverted flash frames, each 1-3 frames, on beats (AI plates only)",
      "Audio: stutter bursts match flash cuts in 0-2.2 s; silence 2.2-3.0 s; drop exactly on the 7.4 s cut; two 0.15 s dropouts between 'Ok-' and 'ay'",
      "Final reaching hand mirrors the inverted hand at 1.8 s so the reel loops",
      "Export 1080x1920, 30 fps, high bitrate",
    ],
    sources: [
      "Reference reel: instagram.com/reel/DbuFz6KPmM5 by @imdebjiiit, watched from the downloaded file plus a vidIQ watch",
      "Veo 3.1 in the Gemini API (Google) and Veo 3.1 Ingredients to Video (Google)",
      "Kling VIDEO 3.0 guide (Kling)",
      "OpenAI to discontinue Sora video app (Axios, 2026-03-24)",
    ],
  },
};

export const STYLE_PACKAGES: StyleBody[] = [RED_TYPE_DESK_EDIT];
