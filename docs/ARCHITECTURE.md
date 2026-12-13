# Virtual HQ — Technical Architecture

Virtual HQ is a 3D business operating system: a navigable headquarters where each
department, workstation and (from Phase 3) AI agent is a real object backed by real data.

## Starting point

There was no existing codebase. This repository was created for the project, so there
was nothing to preserve or migrate. The stack below follows the brief's recommendations.

| Layer | Choice | Why |
| --- | --- | --- |
| App framework | Next.js 16 (App Router) + React 19 + TypeScript (strict) | One deployable for UI and API routes; server-only code keeps credentials off the client. |
| 3D | Three.js via React Three Fiber 9 + Drei | Declarative scene that shares components and state with the 2D UI. |
| Client state | Zustand | Tiny, no providers, readable from the render loop without re-rendering React. |
| Styling | Tailwind CSS 4 | Consistent design tokens for the overlay. |
| Tests | Vitest (unit) + Playwright driving Chrome (end-to-end) | Pure domain logic is unit tested; the real app is driven in a browser. |
| Planned: database | PostgreSQL (Supabase or Render Postgres) | Relational schema with tenant isolation; realtime subscriptions. |
| Planned: jobs | Background queue / Render Workflows | Durable agent task execution with retries and limits. |

## Module boundaries

```
src/
  domain/        Pure TypeScript. No React, no Three.js. Unit tested.
    world/       Layout types, HQ seed layout, wall/door/collider generation,
                 2D collision, interaction targeting.
    pipelines.ts Workflow stage definitions (content, recruiting, task lifecycle).
  state/         Client state.
    world-store  Zustand: camera mode, current department, targeted object, open panel, teleports.
    settings     Zustand + localStorage: camera, movement, graphics, character.
    player.ts    Mutable per-frame player state (position, look, speed). Not React state.
  three/         3D engine. Reads domain + state, never business logic.
    Scene        Canvas, lights, quality presets, pointer/mouse handling.
    Building     Floors, walls, sliding doors, signage, map labels, lighting.
    Workstations Desk / command console / department console components (data-driven).
    Displays     Wall displays whose content is computed from real data.
    Avatar       Procedurally animated character (idle / walk / run / jump / interact).
    PlayerController  Movement, collision, jumping, all camera modes, targeting.
  ui/            2D interface (works without the 3D world).
    TopBar, SideNav, BottomBar, Toast, panels/*
  app/           Next.js routes: page, /api/health, /api/world.
```

Rules that keep it modular:

1. **The 3D world is generated from data.** `WorldLayout` (departments, rooms, doors,
   workstations) is the single source of truth. Walls, door gaps, colliders, map labels and
   interactables are all derived from it by `compileWorld()`. Adding a department is a data
   change, not a scene change. In Phase 2 the layout moves into the database.
2. **Domain code is framework-free.** Collision, geometry and targeting are plain functions
   with unit tests, so they can also run on the server (e.g. to validate admin edits).
3. **Per-frame state stays out of React.** The render loop writes `player`; React only hears
   about meaningful changes (entered a department, targeted a new object).
4. **Every 3D interaction has a 2D equivalent.** The Directory and Command Center panels can
   reach every department and workstation without walking.
5. **Nothing pretends.** Counts on displays are computed from data. Services that don't
   exist yet report `not_configured` (`/api/health`). Features not built yet are described as
   such in their panels instead of showing dead buttons.

## Decisions

- **Custom 2D collision instead of a physics engine.** The building is axis-aligned walls and
  rectangular furniture, so circle-vs-box collision on the floor plane is exact, deterministic,
  testable in Node, and costs microseconds. Sub-stepping prevents tunnelling at sprint speed.
  A physics engine (Rapier) can be added later for dynamic objects without changing the layout model.
- **Procedural avatar.** Built from primitives with animation driven by real movement state.
  The controller only writes `player`, so a rigged glTF character can replace it later.
- **Camera transitions.** Every mode computes a desired camera position and look target; the
  camera eases toward them, which gives smooth switches between first person, third person
  and bird's-eye. Third-person uses wall raycasts plus a "same room" constraint so the camera
  never clips through walls or doorways.
- **Quality presets** (High / Balanced / Simplified) change pixel ratio, shadows and the number
  of dynamic lights.
- **Fonts are bundled** (`public/fonts`) so 3D text renders without any CDN.

## Coordinate system

Metres. +X east, +Z south, +Y up. Yaw 0 looks north (−Z). Workstation `rotation` 0 means
the user faces north when using it.

## Data model (planned, Phase 2–3)

Relational schema with `organization_id` on every tenant-owned row and row-level security:

- organizations, businesses, users, memberships, roles, permissions
- floors, departments (layout rect, doors, status), workstations (position, kind)
- agents, agent_versions (instructions, model provider/model, tools, knowledge, memory,
  permission level), agent_metrics
- tasks (parent_id, department_id, assigned_agent_id, status, priority, deadline,
  input/expected output, depth), task_events (execution history), executions, approvals
- conversations, messages
- knowledge_documents, files, document_assignments
- integrations, credential_refs (secrets stay server-side), activity_log, notifications

The 3D scene will subscribe to task/agent events and reflect real state (agent status lamps,
production board columns, alerts) — never random animation.

## AI layer (planned, Phase 3+)

A provider-independent adapter (`ModelProvider` interface: chat, tool calls, structured output)
with per-agent configuration and fallbacks; a task engine with the lifecycle
`CREATED → QUEUED → ASSIGNED → RUNNING → REVIEW → APPROVED → COMPLETED` (+ FAILED, BLOCKED,
CANCELLED, NEEDS_REVISION), limits on time, retries, delegation depth, tool calls and token
budget, approvals for consequential actions, and an emergency stop.
