# Roadmap

Each phase ends with working, tested software.

| Phase | Deliverable | Status |
| --- | --- | --- |
| 1. Foundation & world | Navigable 3D HQ: first/third-person and bird's-eye cameras, collision, jumping, sprint, interactive workstations, UI overlay, settings, 2D directory | **Done** |
| 2. Departments | Database (Postgres) with tenant isolation; layout, departments and workstations loaded from it; department dashboards; top-down management view; auth | Next |
| 3. AI workforce | Model adapter layer, agent configs & versions, agent chat, task assignment, task engine with lifecycle and limits, live agent status in the world | Planned |
| 4a. Cinematic Studio | Video production environment for the Content Studio: vaults, editor, AI director, queue, export, Resolve handoff ([details](CINEMATIC_STUDIO.md)). Next: generator adapters (Veo, Kling, Runway, Sora) and posting to Instagram | **Done (first release)** |
| 4. Business workflows | Content production pipeline, recruiting pipeline, dependencies, approvals, integration manager | Planned |
| 5. Central command | Orchestrator: natural-language objectives → tasks → delegation → reporting | Planned |
| 6. Advanced simulation | Agent avatars & animations, cinematic camera, building editor (add rooms/floors, move workstations), more departments | Planned |
| 7. Production readiness | Roles & permissions, audit log, rate limits, monitoring, backups, deployment, CI | Planned |

## Immersive world upgrade (Mantis's spec, 13 Dec)

Folded into the phases above, in the order Mantis set:

1. Rendering quality: ambient occlusion, bloom, reflections, anti-aliasing, open sky, planters — **done**
2. Reliable first/third-person movement: acceleration, fluid look, head bob, turn lean, over-the-shoulder camera, drag-to-look fallback where mouse capture is unavailable — **done**
3. Click-to-move: A* pathfinding around walls and furniture, walk (jog for long routes), stop at the desk, open it on arrival; directory "Go" walks instead of teleporting — **done**
4. Agents as persistent characters with identities and role-specific animations — Phase 3 (needs the agent records from the database)
5. Individual agent behaviours driven by their real task state (working at desk, walking to a meeting, waiting for approval) — Phase 3–4
6. Contextual agent interactions (profile, assignments, chat) — Phase 3
7. CEO command and delegation (direct, point-and-command, global command bar) — Phase 3 + 5
8. Agent movement tied to real assignments — Phase 4
9. Departments connected through shared workflows (Marketing ↔ Content ↔ Recruiting ↔ Operations) — Phase 4
10. Live company status (active agents, tasks, approvals, bottlenecks) from real data — Phase 4–5

Rule kept throughout: agents only move or change status because a real task changed. No simulated activity.

## Live businesses (14 Dec)

1. Fiber Warehouse on the dashboard feed: **done**.
2. TicketPalm warehouse on the Social database: next, needs a read-only database login (waiting on Mantis's OK).

## Phase 2 plan (next)

1. Postgres schema + migrations (organizations, businesses, departments, workstations, users, roles).
2. Seed from `src/domain/world/hq-layout.ts`; serve the layout from `/api/world` out of the database.
3. Authentication and organization scoping on every API route.
4. Department dashboards (Executive, Content Studio, Recruiting) as 2D panels and in-world displays.
5. Top-down management map (orthographic) with department workloads once tasks exist.
6. Deploy to Render (web service + Postgres).
