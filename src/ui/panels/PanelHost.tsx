"use client";

import type { ReactNode } from "react";
import { useWorld } from "@/state/world-store";
import { Icon } from "../Icon";
import { CommandCenterPanel } from "./CommandCenterPanel";
import { ControlsPanel } from "./ControlsPanel";
import { DepartmentPanel } from "./DepartmentPanel";
import { DirectoryPanel } from "./DirectoryPanel";
import { FiberPanel } from "./FiberPanel";
import { PersonPanel } from "./PersonPanel";
import { SettingsPanel } from "./SettingsPanel";
import { WorkstationPanel } from "./WorkstationPanel";

export function Drawer({ title, eyebrow, children, wide }: { title: string; eyebrow?: string; children: ReactNode; wide?: boolean }) {
  const close = useWorld((s) => s.closePanel);
  return (
    <aside
      className={`pointer-events-auto absolute bottom-[4.5rem] right-3 top-[4.25rem] flex w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl glass ${wide ? "sm:w-[34rem]" : "sm:w-[26rem]"}`}
      role="dialog"
      aria-label={title}
      data-testid="panel"
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/5 px-5 py-4">
        <div>
          {eyebrow && <div className="text-[11px] font-semibold tracking-[0.22em] text-gold">{eyebrow}</div>}
          <h2 className="mt-0.5 text-lg font-semibold">{title}</h2>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-white">
          <Icon name="close" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4 text-sm">{children}</div>
    </aside>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 text-[11px] font-semibold tracking-[0.2em] text-white/40">{title.toUpperCase()}</h3>
      {children}
    </section>
  );
}

export function Row({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 py-2 last:border-0">
      <span className="text-white/55">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "gold" | "green" | "muted" | "red" }) {
  const cls = {
    neutral: "border-white/15 text-white/75",
    gold: "border-gold/40 text-gold",
    green: "border-emerald-400/40 text-emerald-300",
    muted: "border-white/10 text-white/45",
    red: "border-red-400/40 text-red-300",
  }[tone];
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>;
}

export function Button({ children, onClick, primary }: { children: ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-2 text-sm font-medium transition ${primary ? "bg-gold text-black hover:bg-[#e2c47f]" : "border border-white/12 text-white/80 hover:bg-white/5"}`}
    >
      {children}
    </button>
  );
}

/** A plain statement of what is not built yet, so nothing pretends to work. */
export function NotYet({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-white/12 px-3 py-2.5 text-xs leading-relaxed text-white/50">{children}</p>;
}

export function PanelHost() {
  const panel = useWorld((s) => s.panel);
  if (!panel) return null;
  switch (panel.type) {
    case "workstation":
      return <WorkstationPanel id={panel.id} />;
    case "department":
      return <DepartmentPanel id={panel.id} />;
    case "command-center":
      return <CommandCenterPanel />;
    case "directory":
      return <DirectoryPanel />;
    case "settings":
      return <SettingsPanel />;
    case "controls":
      return <ControlsPanel />;
    case "fiber":
      return <FiberPanel dataRef={panel.ref} wsId={panel.wsId} />;
    case "person":
      return <PersonPanel personKey={panel.key} />;
  }
}
