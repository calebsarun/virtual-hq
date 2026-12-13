"use client";

import { useMemo, useState } from "react";
import { WORLD } from "@/domain/world";
import { useWorld } from "@/state/world-store";
import { travelToDepartment, travelToWorkstation } from "../actions";
import { Badge, Drawer } from "./PanelHost";

/**
 * 2D directory of the whole headquarters. Everything reachable in 3D is also
 * reachable here, so the app is usable without walking around.
 */
export function DirectoryPanel() {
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
    <Drawer eyebrow="DIRECTORY" title="Departments & workstations" wide>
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
    </Drawer>
  );
}
