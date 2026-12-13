"use client";

import { Drawer, Section } from "./PanelHost";

const GROUPS: Array<[string, Array<[string, string]>]> = [
  [
    "Movement",
    [
      ["W A S D / Arrows", "Walk"],
      ["Shift", "Sprint"],
      ["Space", "Jump"],
      ["Mouse", "Look (click first in first-person)"],
      ["Drag", "Orbit camera (third person) / pan map"],
      ["Scroll", "Zoom (third person and map)"],
    ],
  ],
  [
    "Cameras",
    [
      ["1", "First person"],
      ["2", "Third person"],
      ["3 or M", "Bird's-eye map"],
      ["V", "Cycle cameras"],
    ],
  ],
  [
    "Interface",
    [
      ["E or Enter", "Use the highlighted workstation"],
      ["Click", "Open a workstation (third person / map)"],
      ["C", "Command Center"],
      ["J", "Departments directory"],
      ["?", "This list"],
      ["Esc", "Close panel / release mouse"],
    ],
  ],
];

export function ControlsPanel() {
  return (
    <Drawer eyebrow="HELP" title="Controls">
      {GROUPS.map(([title, rows]) => (
        <Section key={title} title={title}>
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 border-b border-white/5 py-2 last:border-0">
              <span className="font-medium text-white/90">{k}</span>
              <span className="text-right text-white/55">{v}</span>
            </div>
          ))}
        </Section>
      ))}
    </Drawer>
  );
}
