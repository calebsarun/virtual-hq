# Implementation status

Last updated: 15 Dec 2026 (reliability + security pass).

## Reliability and security pass (15 Dec)

- **Leaderboard identity:** sales are matched to people by `rep_id` (falls back to name), so a
  rep whose name is spelled differently on a sale is no longer listed twice. Before posting, the
  rows must add up to the feed's sales for the day or nothing is posted (`problems`); two people
  with the same name are kept apart and logged (`warnings`).
- **Leaderboard delivery:** one post at a time (overlapping calls can't double-post); Discord is
  called with `?wait=true` so success means Discord stored the message (its id is logged); one
  retry on rate limit / 5xx / network error, none on a rejected link. `src/server/chat.ts`.
- **Cron script** retries only what a retry can fix; "webhook not set", "wrong token", "numbers
  don't add up" and "link rejected" fail at once with the reason in the cron log.
- **/api/health** reports each layer separately: web, fiber feed (last success + age + error),
  leaderboard (link/token set, last run outcome, last post time). `ok:false` / `degraded` when a
  configured integration is failing. No names, numbers or secrets.
- **Command Center** now shows the fiber feed and the Discord leaderboard rows correctly (the
  integrations row used to say "Not connected" even when the feed was connected).
- **Security headers** on every response (no framing by other sites, nosniff, HSTS, referrer
  policy, permissions policy; `X-Powered-By` removed). Login throttle has a server-wide cap too,
  since the per-address limit can be dodged with a fake `X-Forwarded-For`.
- Tests: `tests/leaderboard-route.test.ts` drives the real route (token, 9 PM gate, duplicate
  skip, missing link, rate-limit retry, rejected link, preview, health).

## Live business data

- **Campus with two buildings:** the HQ and the **Fiber Warehouse** to its east (entrance on the
  HQ's east wall, warehouse entrance on its west wall). Walk, click-to-move or use the directory.
- **Fiber Warehouse** reads the fiber business's own dashboard feed on the server every minute
  (`src/server/fiber.ts`, env `FIBER_FEED_URL`, never sent to the browser or logged). Contact
  details are dropped before anything leaves the server.
  - **Pipeline floor:** five lanes (Applied, Onboarding, Training, Flyout, Selling) with one figure
    per real person standing in their stage, coloured by activity (green active, amber follow up,
    grey inactive, blue new). Hover for a name, click for their record.
  - **Lobby console:** the business overview. **Sales board:** deals today / week / month and
    installs. **Top reps** console. **Recruiter desks:** one desk per recruiter, seated by team
    deals this month. **Payouts office** and **Calls room** consoles.
  - If the feed is missing or failing, every screen says so; nothing is estimated.
- **Passcode:** when `HQ_PASSCODE` is set, every page and data route needs it (`src/proxy.ts`).
  The cookie is an HMAC, not the passcode; changing the passcode signs everyone out. Wrong tries
  are throttled.

## Real people in the world (14 Dec, master spec)

- **One character per real person** in the fiber dashboard (leaders, recruiters, reps, applicants):
  `src/domain/fiber-roster.ts` builds a roster keyed by the source record id (`fiber:<id>`), so a
  person is never duplicated and keeps their character across refreshes. Names, role, track,
  stage, reporting line (`upline_id`) and status come only from the feed; missing fields show
  "Unknown".
- **Workspaces:** leaders at desks in the glass Leadership Office, recruiters at desks ranked by
  team deals this month, everyone else standing in the lane for their stage; inactive and not-a-fit
  people on the Bench, so the whole roster is accounted for.
- **Status ring** under each character = the dashboard's status (green active, amber needs
  follow-up, grey inactive, blue new, violet on a booked call, dark unknown). Profiles show
  "Live" or "Last synced" with the time.
- **Ambient movement** (idling, stretching legs, visiting their manager, managers visiting their
  team) is life-like only and is labelled "Ambient … (not tracked)" in every profile. Inactive,
  unknown and on-call people do not wander.
- **Characters** are neutral mannequin avatars (no likeness), varied by outfit; role marker: gold
  pin (leader), green lanyard (recruiter), oak lanyard (rep).
- **People directory** (J): search by name, role, stage, workspace or manager; filter people / AI
  agents; Locate (map camera flies there and a beacon marks them), Go (walks up, profile opens).
  Walk up to anyone and press E for their profile.
- **AI agents:** none are running yet, so none are drawn; the directory says so.
- **Look:** golden-hour sky, lawn, stone walkway between buildings, hedges, trees; oak desks and
  room floors, limestone walls, warm stone corridor, forest-green warehouse accents.

## Performance pass (14 Dec)

- People, desks and plants are drawn as instanced batches (all 41 people ≈ 13 draws; every
  desk ≈ 7 draws); screen text on desks and consoles only renders up close.
- Shadows are drawn once and refreshed only when the view changes (moving things use soft blob
  shadows); point lights cut from ~14 to 3 (6 on High); sharpness capped at 1.5x; ambient
  occlusion at half resolution; no MSAA when SMAA is on.
- Auto quality: if the frame rate stays low, sharpness drops first, then the graphics preset
  steps down once (with a notice). Rendering pauses when the app is in the background.
- Measured in the test browser (software GPU): draw calls 427→251 (HQ), 723→368 (map).

## Working

- **Headquarters (Floor 1)** generated from data: Executive Command Center, AI Content Studio,
  Recruiting Department, and seven planned departments (Marketing, Sales, Customer Support,
  Finance, R&D, Administration, HR). Glass corridor walls, sliding doors that open as you approach,
  department signage, warm architectural lighting.
- **First person:** WASD/arrows, mouse look (pointer lock), sprint (Shift), jump (Space), crosshair targeting.
- **Third person:** animated avatar (idle, walk, run, jump, interaction gesture), drag-to-orbit,
  scroll zoom, wall-aware camera.
- **Bird's-eye:** whole-building overview, department labels, WASD/drag pan, scroll zoom,
  click the floor to travel there.
- **Camera switching** (1 / 2 / 3, V to cycle, M for map) with smooth transitions.
- **Click-to-move:** click the floor (third person or map) or any desk/console; the character plans a
  route around walls and furniture (A* on a navigation grid with path smoothing), walks or jogs there,
  stops at the desk facing it and opens it. Keyboard input always overrides.
- **Graphics:** ambient occlusion, bloom, local image-based reflections, SMAA, vignette, open dusk sky,
  planters. Simplified mode turns effects off.
- **Collision** with walls, glass partitions, consoles and desks.
- **Interaction:** proximity + facing targeting, floor ring and label indicator, `E` prompt;
  mouse click on objects. Opens Workstation, Department or Command Center panels.
- **Room transitions:** current department in the top bar and an "Entering …" notice.
- **2D interface:** top bar (location, live server status, clock, settings), left navigation
  (World Map, Departments, Command Center, Controls, Settings), bottom bar (camera modes,
  interaction prompt, hints), searchable directory with travel to any department or desk.
- **Settings** (saved in the browser): graphics quality (High / Balanced / Simplified), mouse
  sensitivity, invert Y, field of view, third-person distance, camera smoothing, walking speed,
  interaction indicators, character colours.
- **API:** `/api/health` (reports which services are actually connected) and `/api/world`.
- **Tests:** 14 unit tests (layout validity, wall generation, collision, targeting) and a 19-check
  browser test that drives the real app in Chrome.

## Not built yet (by design, later phases)

- AI agents, agent chat, task assignment and the task engine (Phase 3). Workstations show
  "No agent assigned" and their status lamps are grey.
- Database, authentication, multi-user roles (Phase 2 / 7). Layout is seed data in code.
- Content and recruiting pipelines with real records (Phase 4). Boards show stage names only.
- Central orchestrator (Phase 5). The Command Center panel says it is not connected.
- Top-down management mode and cinematic camera (Phase 2 / 6).
- Building editor (add rooms, floors, move workstations) (Phase 6).
- Voice input, notifications, file uploads, integrations manager (Phases 3–4).

## Known limitations

- Desktop with keyboard and mouse is the target. Phones can load the 2D panels and bird's-eye
  view, but walking needs a keyboard (touch controls are a later addition).
- Swiftshader (software WebGL) runs at low frame rates; real GPUs are smooth.

## Live layer (2026-12-14)

- **Live activity** (bottom left): today's sales, calls and new people from the fiber feed's own record dates (Eastern day), plus anything that changes between feed reads while the HQ is open (new sale, first sale, cancelled sale, stage move, new person, new call). Changes we only noticed are stamped "Seen <time>". Click an item to locate the person. Logic: `src/domain/fiber-activity.ts` (tested in `tests/fiber-activity.test.ts`).
- **Sale celebrations**: when a new sale shows up, the rep's character gets a gold spark burst and a "+1 SALE" / "FIRST SALE!" tag for 30 s, and a toast appears (`src/three/Celebrations.tsx`).
- **Floor map** (top right): rooms, every real person as a dot in their status colour, and you as an arrow. Frames the building you are in. Click a dot to open the profile, or the floor to walk there. Hide/show is remembered (`src/ui/Minimap.tsx`).
- Ceiling light fittings are hidden in bird's-eye view (they read as black bars from above).
- Browser check: `tests/e2e/live.mjs`.
