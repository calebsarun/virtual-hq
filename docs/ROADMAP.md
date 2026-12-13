# Roadmap

Each phase ends with working, tested software.

| Phase | Deliverable | Status |
| --- | --- | --- |
| 1. Foundation & world | Navigable 3D HQ: first/third-person and bird's-eye cameras, collision, jumping, sprint, interactive workstations, UI overlay, settings, 2D directory | **Done** |
| 2. Departments | Database (Postgres) with tenant isolation; layout, departments and workstations loaded from it; department dashboards; top-down management view; auth | Next |
| 3. AI workforce | Model adapter layer, agent configs & versions, agent chat, task assignment, task engine with lifecycle and limits, live agent status in the world | Planned |
| 4. Business workflows | Content production pipeline, recruiting pipeline, dependencies, approvals, integration manager | Planned |
| 5. Central command | Orchestrator: natural-language objectives → tasks → delegation → reporting | Planned |
| 6. Advanced simulation | Agent avatars & animations, cinematic camera, building editor (add rooms/floors, move workstations), more departments | Planned |
| 7. Production readiness | Roles & permissions, audit log, rate limits, monitoring, backups, deployment, CI | Planned |

## Phase 2 plan (next)

1. Postgres schema + migrations (organizations, businesses, departments, workstations, users, roles).
2. Seed from `src/domain/world/hq-layout.ts`; serve the layout from `/api/world` out of the database.
3. Authentication and organization scoping on every API route.
4. Department dashboards (Executive, Content Studio, Recruiting) as 2D panels and in-world displays.
5. Top-down management map (orthographic) with department workloads once tasks exist.
6. Deploy to Render (web service + Postgres).
