"use client";

import { useEffect, useState } from "react";
import { WORLD } from "@/domain/world";
import { useWorld } from "@/state/world-store";
import { travelToDepartment, travelToWorkstation } from "../actions";
import { Badge, Button, Drawer, NotYet, Row, Section } from "./PanelHost";

type Health = {
  status: string;
  services: {
    web: string;
    database: string;
    ai: string;
    integrations?: {
      fiber?: string;
      fiberDetail?: { lastSuccessAt: string | null };
      leaderboard?: { chatLink: string; lastRun: { at: string; outcome: string } | null; lastPostedAt: string | null };
    };
  };
};

const ago = (iso: string | null | undefined) => {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 90 ? `${s}s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

function StateBadge({ v }: { v: string | undefined }) {
  if (v === "ok" || v === "connected") return <Badge tone="green">{v === "ok" ? "Online" : "Connected"}</Badge>;
  if (v === "configured") return <Badge tone="green">Configured</Badge>;
  if (v === "error") return <Badge tone="red">Failing</Badge>;
  return <Badge tone="muted">Not connected</Badge>;
}

const SERVICE_LABEL: Record<string, string> = {
  web: "Web server",
  database: "Database",
  ai: "AI model providers",
  integrations: "Integrations",
};

export function CommandCenterPanel() {
  const openPanel = useWorld((s) => s.openPanel);
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setHealth)
      .catch(() => setFailed(true));
  }, []);

  const depts = WORLD.layout.departments;
  return (
    <Drawer eyebrow="EXECUTIVE COMMAND CENTER" title="Headquarters overview" wide>
      <Section title="Central AI orchestrator">
        <NotYet>
          Not connected yet. The orchestrator that takes objectives like &ldquo;make 30 short videos this week&rdquo; and delegates them to agents
          is built in Phase 5, after the agents (Phase 3) and workflows (Phase 4) it depends on.
        </NotYet>
      </Section>

      <Section title="System status">
        {failed && <p className="text-red-300">Could not reach the server.</p>}
        {!health && !failed && <p className="text-white/45">Checking…</p>}
        {health && (
          <>
            {(["web", "database", "ai"] as const).map((k) => (
              <Row key={k} k={SERVICE_LABEL[k]} v={<StateBadge v={health.services[k]} />} />
            ))}
            <Row
              k={`Fiber dashboard feed${health.services.integrations?.fiberDetail?.lastSuccessAt ? ` · ${ago(health.services.integrations.fiberDetail.lastSuccessAt)}` : ""}`}
              v={<StateBadge v={health.services.integrations?.fiber} />}
            />
            <Row
              k="Daily Discord leaderboard"
              v={(() => {
                const lb = health.services.integrations?.leaderboard;
                if (!lb) return <Badge tone="muted">Unknown</Badge>;
                if (lb.chatLink !== "set") return <Badge tone="muted">Discord not linked</Badge>;
                if (lb.lastRun?.outcome === "failed" || lb.lastRun?.outcome === "blocked") return <Badge tone="red">Last run failed</Badge>;
                if (lb.lastPostedAt) return <Badge tone="green">Posted {ago(lb.lastPostedAt)}</Badge>;
                return <Badge tone="muted">Waiting for 9 PM</Badge>;
              })()}
            />
          </>
        )}
      </Section>

      <Section title={`Departments (${depts.length})`}>
        <ul className="divide-y divide-white/5">
          {depts.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2">
              <button type="button" className="flex items-center gap-2.5 text-left hover:text-gold" onClick={() => openPanel({ type: "department", id: d.id })}>
                <span className="h-2 w-2 rounded-full" style={{ background: d.accent }} />
                <span>
                  <span className="block font-medium">{d.name}</span>
                  <span className="block text-xs text-white/45">
                    {d.workstations.filter((w) => w.kind === "desk").length} workstations · 0 agents
                  </span>
                </span>
              </button>
              <span className="flex shrink-0 items-center gap-3">
                {d.status === "planned" ? <Badge tone="muted">Planned</Badge> : <Badge tone="gold">Active space</Badge>}
                <button type="button" className="text-xs text-white/50 hover:text-gold" onClick={() => travelToDepartment(d.id)}>
                  Go →
                </button>
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Button onClick={() => travelToWorkstation("executive.command-console")}>Walk to the main console</Button>
    </Drawer>
  );
}
