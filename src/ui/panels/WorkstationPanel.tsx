"use client";

import { WORLD, findWorkstation } from "@/domain/world";
import { useWorld } from "@/state/world-store";
import { travelToWorkstation } from "../actions";
import { Badge, Button, Drawer, NotYet, Row, Section } from "./PanelHost";

export function WorkstationPanel({ id }: { id: string }) {
  const openPanel = useWorld((s) => s.openPanel);
  const found = findWorkstation(WORLD.layout, id);
  if (!found) return null;
  const { dept, ws } = found;
  return (
    <Drawer eyebrow={dept.name.toUpperCase()} title={ws.label}>
      <Section title="Workstation">
        <Row k="Responsibility" v={<span className="max-w-[15rem] text-white/85">{ws.role}</span>} />
        <Row k="Department" v={dept.name} />
        <Row k="Status" v={<Badge tone="muted">No agent assigned</Badge>} />
        <Row k="Station ID" v={<code className="text-xs text-white/50">{ws.id}</code>} />
      </Section>
      <Section title="AI agent">
        <NotYet>
          This seat is ready for its specialist agent. Agents, their chat, task assignment and performance tracking are built in Phase 3, and this
          panel will show them here.
        </NotYet>
      </Section>
      <div className="flex flex-wrap gap-2">
        <Button primary onClick={() => travelToWorkstation(ws.id)}>
          Go to this desk
        </Button>
        <Button onClick={() => openPanel({ type: "department", id: dept.id })}>Department overview</Button>
      </div>
    </Drawer>
  );
}
