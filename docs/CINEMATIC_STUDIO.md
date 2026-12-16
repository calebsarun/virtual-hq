# Cinematic Studio

An AI-assisted video production environment inside Virtual HQ, at **`/studio`** (also linked from
the Content Studio room in the HQ: open the department panel, "Open Cinematic Studio").

Reference → analysis → saved style → footage upload → style chosen → AI or rules edit proposed →
editor review → render and export, all on real media.

## What is in it

| Area | What it does |
| --- | --- |
| **Editor** | Media pool (left), program monitor (centre), AI Director / Inspector (right), multitrack timeline (bottom). Plays the timeline itself from per-file 540p proxies, so edits show instantly. |
| **Timeline** | Tracks: V1, V2 (overlay), FX (adjustment layers), Transitions, T1 titles, S1 subtitles, A1 dialogue, VO voiceover, M1 music; add more. Drag from the media pool, move (across tracks), trim edges, split (S or blade), ripple mode, delete / ripple delete, duplicate, reorder, close gaps, mute / lock / hide tracks, markers (M), zoom (+/-, ctrl-wheel, fit), snapping, undo / redo (200 steps). Autosaves with a revision check so two windows never silently overwrite each other. |
| **Monitor** | Play / pause, frame step, J/K/L, speed, fullscreen, aspect (9:16, 16:9, 1:1, 4:5, 2.39:1, custom), output resolution, before / after split (ungraded vs graded), reference side by side, grade bypass. Transitions, fades, grades, letterbox and text are drawn live; the grade is a close CSS preview of the FFmpeg grade used for export. |
| **Reference Vault** | Upload or paste links. Instagram, TikTok, YouTube, Vimeo, X and Facebook links are saved and wait for the file (those platforms do not allow downloads; nothing is scraped). Direct video links download (private addresses refused). Each reference: thumbnail, source, platform, date, duration, aspect, resolution, codecs, description, tags, collections, analysis status. Tabs: Analysis, Measured, What the AI saw, Versions (compare), Edit (saves a new version). Combine two or more references into a new style. |
| **Prompt Vault** | Style packages first (hover for the preview card, click for the full package), then your styles, then 10 templates. Each style: master prompt, shot-by-shot instructions, camera, lighting, colour, motion, transitions, sound, editing rhythm, duration, aspect, generators, negative prompt, tags, collections, favourites, versions (never overwritten; restore any), duplicate, archive, apply to the current project or a new one. Style chip in the editor's top bar shows and switches the project's style with the same hover card. |
| **Footage** | Inventory of your clips with measured quality and (with AI) the Video Analyst's report: subjects, camera, lighting, composition, focus, audio, quality, useful / unusable moments, b-roll, opening and closing candidates. |
| **AI Director** | Chat with Claude. It works through real timeline tools (add, move, trim, split, delete, reorder, transitions, speed, volume, grade, adjustment layers, titles, markers, rebuild a track, save variants) on a copy. You preview the copy and approve or reject it; approving keeps the previous timeline as a version. Source files are never touched. |
| **Auto-assemble** | Rules-based first pass that works without AI: scores every shot window on measured sharpness, exposure, motion, silence (plus the AI report when present), skips the same picture uploaded twice, opens on the strongest shot, cuts to the style's rhythm, adds music at 70% with a fade and an optional title. Arrives as a proposal. |
| **Queue** | Every background job with stage (Awaiting import, Processing, Analysing, Prompt generation, Editing, Awaiting review, Rendering, Completed, Failed, Cancelled), agent, progress, cancel and retry. Jobs survive a restart. |
| **Export** | Reels, TikTok, Shorts, YouTube 1080p, web 720p, square, ProRes master, or custom size / fps / codec (H.264, HEVC, ProRes) / bitrates / sample rate / captions (burn-in, .srt sidecar, none) / file name / which version. Real progress from FFmpeg; marked done only after the file exists and QC (ffprobe, black frames, silence, duration) has read it. Watch the final render, download it. DaVinci Resolve handoff: .otio, .edl and an import script. |
| **Team** | The 8 production agents with their real state (working only while their job runs), tools, permissions and activity. The HQ's Content Studio panel shows the same live team. |

## Engine choice

| Option | Verdict |
| --- | --- |
| DaVinci Resolve only | Best finishing tools, but its scripting API needs a desktop running Resolve (Studio for external scripting), cannot run on the server, and cannot be driven reliably from a web app. |
| Browser only (WebCodecs / ffmpeg.wasm) | Works offline but slow and memory-hungry for 1080p+, fragile on phones, and the AI cannot render without the user's browser open. |
| **Hybrid (chosen)** | Browser editor for instant preview on proxies; **server-side FFmpeg** for every render, so exports are frame-accurate, run in the background and are checked by QC; **Resolve optional** via OTIO / EDL plus an import script for colour finishing on a desktop. |

## Honesty rules built in

- Claude sees **sampled frames and FFmpeg measurements only**. It does not hear audio. Every
  analysis stores exactly what was sent (frame times, contact sheet, metrics, segments) and the
  "What the AI saw" tab shows those frames. Sound statements come from loudness / silence numbers.
- Without `ANTHROPIC_API_KEY` the studio says so; measurements, editing, auto-assemble and export
  all still work.
- Agents only show as working while a real job of theirs is running.
- No fake footage, no placeholder media; generator providers (Veo, Kling, Runway, Sora) show
  "not connected" until a key and an adapter exist.

## Storage and safety

- `STUDIO_DATA_DIR` (default `./.studio-data`): `originals/` (made read-only, never modified or
  deleted by the app), `proxies/`, `thumbs/`, `frames/`, `peaks/`, `exports/`, `uploads/`
  (resumable chunked uploads), `tmp/`, and `studio.db` (SQLite, WAL).
- Uploads: rights confirmation required, extension allow-list, size limit, chunks checked by
  offset so a dropped connection resumes. Archive hides an item; nothing deletes footage.
- API keys stay on the server; the browser never sees them.
- Backup: top-bar download button (`/api/studio/backup`) gives a JSON of all projects, timelines,
  versions, styles and analyses. Media files are backed up by copying `STUDIO_DATA_DIR`.

## Environment variables

| Variable | Needed for |
| --- | --- |
| `ANTHROPIC_API_KEY` | AI analysis, style generation and combining, the AI Director. Model: `claude-opus-5-5` (override with `STUDIO_MODEL`). |
| `STUDIO_DATA_DIR` | Where media and the database live. **On Render this must be a persistent disk** (e.g. `/var/data/studio`); the free plan's disk is wiped on every deploy. |
| `STUDIO_INBOX_TOKEN` | Turns on the "send to studio" inbox (below). |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Optional: use system FFmpeg instead of the bundled binaries. |
| `GEMINI_API_KEY`, `KLING_API_KEY`, `RUNWAY_API_KEY`, `OPENAI_API_KEY` | Shown as connected in the studio; generator adapters are the next step. |

## iPhone "Send to Studio" (Shortcuts)

1. Set `STUDIO_INBOX_TOKEN` on the server.
2. Shortcuts → new shortcut → "Receive Media from Share Sheet".
3. "Get Contents of URL": `https://<your-app>/api/studio/inbox?kind=reference&name=clip.mp4`,
   method POST, header `Authorization: Bearer <token>`, request body File = Shortcut Input.
4. Share any saved video to the shortcut. For a link only, send JSON `{"url": "..."}` instead.

## Tests

- `npx vitest run tests/studio.test.ts`: timeline operations, render plan, director tools,
  Resolve interchange, auto-assemble, package #1.
- `scripts/fetch-test-media.sh <dir>` downloads two short Creative Commons sample videos and makes
  a music file and a portrait clip from them.
- `tests/integration/studio-api.mjs`: the whole pipeline against a running server with real files
  (upload with a dropped chunk, processing, read-only originals, range requests, Instagram link →
  file, auto-assemble → approve, edit + revision conflict, style versions, director honesty, real
  render checked with ffprobe, cancel / retry, OTIO / EDL / Resolve script, duplicate, inbox,
  backup).
- `tests/e2e/studio.mjs`: the same in Chrome through the UI (upload, drag to timeline, playback of
  real frames, split / undo / redo, trim, transition, title, compare, aspect, package hover and
  apply, Reference Vault, export and watching the render, queue, team, reload).
