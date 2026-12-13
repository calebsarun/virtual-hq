"use client";

import { useWorld, type Panel } from "@/state/world-store";
import { releasePointer } from "./actions";
import { Icon } from "./Icon";

type Item = { id: string; label: string; icon: string; shortcut: string; run: () => void; active: (p: Panel, mode: string) => boolean };

/**
 * Left navigation. Only features that work in the current phase are listed here;
 * Agents, Tasks, Analytics, Automation and Files are added as their phases land.
 */
export function SideNav() {
  const panel = useWorld((s) => s.panel);
  const mode = useWorld((s) => s.cameraMode);
  const s = useWorld.getState;

  const toggle = (p: Exclude<Panel, null>) => {
    releasePointer();
    const cur = s().panel;
    s().openPanel(cur?.type === p.type ? null : p);
  };

  const items: Item[] = [
    {
      id: "map",
      label: "World Map",
      icon: "map",
      shortcut: "M",
      run: () => {
        releasePointer();
        s().closePanel();
        s().setCameraMode("bird");
      },
      active: (_p, m) => m === "bird",
    },
    { id: "departments", label: "Departments", icon: "building", shortcut: "J", run: () => toggle({ type: "directory" }), active: (p) => p?.type === "directory" || p?.type === "department" },
    { id: "command", label: "Command Center", icon: "command", shortcut: "C", run: () => toggle({ type: "command-center" }), active: (p) => p?.type === "command-center" },
    { id: "controls", label: "Controls", icon: "keyboard", shortcut: "?", run: () => toggle({ type: "controls" }), active: (p) => p?.type === "controls" },
    { id: "settings", label: "Settings", icon: "settings", shortcut: "", run: () => toggle({ type: "settings" }), active: (p) => p?.type === "settings" },
  ];

  return (
    <nav className="pointer-events-auto absolute left-3 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded-xl p-1.5 glass" aria-label="Main">
      {items.map((it) => {
        const on = it.active(panel, mode);
        return (
          <button
            key={it.id}
            type="button"
            onClick={it.run}
            className={`group relative grid h-10 w-10 place-items-center rounded-lg transition ${on ? "bg-gold/15 text-gold" : "text-white/60 hover:bg-white/5 hover:text-white"}`}
            aria-label={it.label}
          >
            <Icon name={it.icon} />
            <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-md px-2.5 py-1 text-xs text-white opacity-0 transition group-hover:opacity-100 glass">
              {it.label}
              {it.shortcut && <span className="ml-2 text-white/40">{it.shortcut}</span>}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
