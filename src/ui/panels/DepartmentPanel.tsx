"use client";

import { WORLD } from "@/domain/world";
import { CONTENT_PIPELINE, RECRUITING_PIPELINE } from "@/domain/pipelines";
import { useWorld } from "@/state/world-store";
import { travelToDepartment, travelToWorkstation } from "../actions";
import { Badge, Button, Drawer, NotYet, Row, Section } from "./PanelHost";
import { StudioTeamSection, useStudioTeam } from "./StudioTeam";

const PIPELINES: Record<string, readonly string[]> = {
  "content-studio": CONTENT_PIPELINE,
  recruiting: RECRUITING_PIPELINE,
};

export function DepartmentPanel({ id }: { id: string }) {
  const openPanel = useWorld((s) => s.openPanel);
  const dept = WORLD.layout.departments.find((d) => d.id === id);
  if (!dept) return null;
  const business = WORLD.layout.businesses.find((b) => b.id === dept.businessId);
  const desks = dept.workstations.filter((w) => w.kind !== "department-console");
  const pipeline = PIPELINES[dept.id];
  const isStudio = dept.id === "content-studio";

  return (
    <Drawer eyebrow="DEPARTMENT" title={dept.name} wide>
      <p className="mb-4 leading-relaxed text-white/70">{dept.description}</p>
      <Section title="Overview">
        <Row k="Status" v={dept.status === "operational" ? <Badge tone="green">Operational space</Badge> : <Badge tone="muted">Planned</Badge>} />
        <Row k="Business" v={business?.name ?? "—"} />
        <Row k="Workstations" v={desks.length} />
        <Row k="AI agents assigned" v={isStudio ? <StudioAgentCount /> : 0} />
      </Section>

      {isStudio && <StudioTeamSection />}

      {pipeline && !isStudio && (
        <Section title="Workflow stages">
          <ol className="grid grid-cols-2 gap-1.5">
            {pipeline.map((s, i) => (
              <li key={s} className="rounded-md border border-white/8 px-2.5 py-1.5 text-xs text-white/75">
                <span className="mr-1.5 text-white/35">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="mt-2">
            <NotYet>Tasks and live counts for each stage arrive with the task engine (Phase 3) and department workflows (Phase 4).</NotYet>
          </div>
        </Section>
      )}

      <Section title="Workstations">
        <ul className="divide-y divide-white/5">
          {desks.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 py-2">
              <button type="button" className="text-left hover:text-gold" onClick={() => openPanel({ type: "workstation", id: w.id })}>
                <span className="block font-medium">{w.label}</span>
                <span className="block text-xs text-white/45">{w.role}</span>
              </button>
              <button type="button" className="shrink-0 text-xs text-white/50 hover:text-gold" onClick={() => travelToWorkstation(w.id)}>
                Go →
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <div className="flex flex-wrap gap-2">
        {isStudio && (
          <Button primary onClick={() => window.open("/studio", "_self")}>
            Open Cinematic Studio
          </Button>
        )}
        <Button primary={!isStudio} onClick={() => travelToDepartment(dept.id)}>
          Walk to entrance
        </Button>
      </div>
    </Drawer>
  );
}

function StudioAgentCount() {
  const team = useStudioTeam();
  return <>{team ? team.agents.length : "…"}</>;
}
