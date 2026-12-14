"use client";

import { useMemo, useState } from "react";
import { rosterSearch } from "@/domain/fiber-roster";
import { useFiber } from "@/state/fiber-store";
import { STATUS_COLOR } from "@/three/Workforce";
import { WORLD } from "@/domain/world";
import { useWorld } from "@/state/world-store";
import { locatePerson, travelToDepartment, travelToWorkstation, walkToPerson } from "../actions";
import { Badge, Drawer } from "./PanelHost";

/**
 * 2D directory of the whole headquarters. Everything reachable in 3D is also
 * reachable here, so the app is usable without walking around.
 */
function PlacesDirectory() {
  const openPanel = useWorld((s) => s.openPanel);
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const groups = useMemo(() => {
    return WORLD.layout.businesses
      .map((b) => ({
        business: b,
        depts: WORLD.layout.departments
          .filter((d) => d.businessId === b.id)
          .map((d) => ({
            dept: d,
            stations: d.workstations.filter(
              (w) => w.kind !== "department-console" && (!query || `${w.label} ${w.role}`.toLowerCase().includes(query)),
            ),
          }))
          .filter(({ dept, stations }) => !query || stations.length > 0 || dept.name.toLowerCase().includes(query)),
      }))
      .filter((g) => g.depts.length > 0);
  }, [query]);

  return (
    <>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search departments or workstations…"
        className="mb-4 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-gold/50"
      />
      {groups.length === 0 && <p className="text-white/45">Nothing matches &ldquo;{q}&rdquo;.</p>}
      {groups.map(({ business, depts }) => (
        <section key={business.id} className="mb-5">
          <h3 className="mb-2 text-[11px] font-semibold tracking-[0.2em] text-white/40">{business.name.toUpperCase()}</h3>
          <div className="space-y-2">
            {depts.map(({ dept, stations }) => (
              <div key={dept.id} className="rounded-xl border border-white/8 p-3">
                <div className="flex items-center justify-between gap-3">
                  <button type="button" className="flex items-center gap-2 text-left font-medium hover:text-gold" onClick={() => openPanel({ type: "department", id: dept.id })}>
                    <span className="h-2 w-2 rounded-full" style={{ background: dept.accent }} />
                    {dept.name}
                  </button>
                  <span className="flex items-center gap-3">
                    {dept.status === "planned" && <Badge tone="muted">Planned</Badge>}
                    <button type="button" className="text-xs text-white/50 hover:text-gold" onClick={() => travelToDepartment(dept.id)}>
                      Go →
                    </button>
                  </span>
                </div>
                {stations.length > 0 && dept.status === "operational" && (
                  <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {stations.map((w) => (
                      <li key={w.id}>
                        <button
                          type="button"
                          onClick={() => travelToWorkstation(w.id)}
                          className="w-full rounded-md px-2 py-1 text-left text-xs text-white/65 hover:bg-white/5 hover:text-white"
                          title={w.role}
                        >
                          {w.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

type Filter = "all" | "humans" | "ai";

/** Everyone in the company: real people from the dashboard, and AI agents once they exist. */
function PeopleDirectory() {
  const roster = useFiber((st) => st.roster);
  const result = useFiber((st) => st.result);
  const openPanel = useWorld((st) => st.openPanel);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const list = useMemo(() => (filter === "ai" ? [] : rosterSearch(roster, q)), [roster, q, filter]);
  const roleOrder = { leader: 0, recruiter: 1, rep: 2 } as const;
  const sorted = [...list].sort((a, b) => roleOrder[a.role] - roleOrder[b.role] || a.name.localeCompare(b.name));
  return (
    <>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search name, role, stage, workspace or manager…"
        className="mb-3 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-gold/50"
        data-testid="people-search"
      />
      <div className="mb-4 flex gap-1.5 text-xs">
        {(
          [
            ["all", `All (${roster.length})`],
            ["humans", `People (${roster.length})`],
            ["ai", "AI agents (0)"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-full border px-3 py-1 ${filter === k ? "border-gold/50 text-gold" : "border-white/10 text-white/55 hover:text-white"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {filter === "ai" && (
        <p className="rounded-lg border border-dashed border-white/12 px-3 py-2.5 text-xs leading-relaxed text-white/50">
          No AI agents are running yet, so none are shown. Each agent will appear here with its own desk once it is built and connected.
        </p>
      )}
      {filter !== "ai" && roster.length === 0 && (
        <p className="text-white/45">{result.status === "loading" ? "Loading people…" : "No people data: the fiber dashboard isn't connected."}</p>
      )}
      {filter !== "ai" && roster.length > 0 && sorted.length === 0 && <p className="text-white/45">Nobody matches &ldquo;{q}&rdquo;.</p>}
      <ul className="space-y-1" data-testid="people-list">
        {sorted.map((e) => (
          <li key={e.key} className="flex items-center gap-2.5 rounded-lg border border-white/5 px-3 py-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[e.status.tone] }} title={e.status.label} />
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openPanel({ type: "person", key: e.key })}>
              <span className="block truncate text-sm">{e.name}</span>
              <span className="block truncate text-[11px] text-white/45">
                {e.title} · {e.zoneName}
                {e.managerName ? ` · reports to ${e.managerName}` : ""}
              </span>
            </button>
            <button type="button" className="text-xs text-gold hover:underline" onClick={() => locatePerson(e.key)} aria-label={`Locate ${e.name}`}>
              Locate
            </button>
            <button type="button" className="text-xs text-white/50 hover:text-gold" onClick={() => walkToPerson(e.key)}>
              Go →
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function DirectoryPanel() {
  const [tab, setTab] = useState<"people" | "places">("people");
  return (
    <Drawer eyebrow="DIRECTORY" title={tab === "people" ? "People" : "Departments & workstations"} wide>
      <div className="mb-4 flex gap-1 rounded-lg border border-white/8 p-1 text-sm">
        {(["people", "places"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`flex-1 rounded-md py-1.5 ${tab === t ? "bg-white/8 text-white" : "text-white/50 hover:text-white"}`}
          >
            {t === "people" ? "People" : "Places"}
          </button>
        ))}
      </div>
      {tab === "people" ? <PeopleDirectory /> : <PlacesDirectory />}
    </Drawer>
  );
}
