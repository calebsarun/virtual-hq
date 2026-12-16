"use client";

import { useEffect, useState } from "react";
import { Badge, Section } from "./PanelHost";

interface TeamData {
  agents: { id: string; name: string; state: "working" | "awaiting_review" | "queued" | "idle"; current: { title: string; progress: number } | null; completed: number }[];
  active: { id: string; title: string }[];
}

/** Live state of the Cinematic Studio production team, read from the studio's own job queue. */
export function useStudioTeam() {
  const [data, setData] = useState<TeamData | null>(null);
  useEffect(() => {
    let off = false;
    const load = () =>
      fetch("/api/studio/agents", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !off && d && setData(d))
        .catch(() => {});
    void load();
    const t = setInterval(load, 5000);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, []);
  return data;
}

export function StudioTeamSection() {
  const team = useStudioTeam();
  return (
    <Section title="Cinematic Studio team (live)">
      {!team && <p className="text-xs text-white/45">Loading…</p>}
      <ul className="divide-y divide-white/5">
        {team?.agents.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span>{a.name}</span>
            <span className="text-right text-xs text-white/55">
              {a.state === "working" && a.current ? (
                <>
                  <Badge tone="green">Working</Badge> <span className="ml-1">{a.current.title.slice(0, 40)}</span>
                </>
              ) : a.state === "awaiting_review" ? (
                <Badge tone="gold">Waiting for review</Badge>
              ) : a.state === "queued" ? (
                <Badge tone="neutral">Queued</Badge>
              ) : (
                <Badge tone="muted">Idle · {a.completed} done</Badge>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-white/45">States come from real jobs in the studio queue. An agent shows as working only while its job is running.</p>
    </Section>
  );
}
