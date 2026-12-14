# Implementation status

Last updated: 14 Dec 2026 (campus + live Fiber Warehouse).

## Live business data (new)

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
