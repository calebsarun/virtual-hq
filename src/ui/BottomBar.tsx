"use client";

import { WORLD, findWorkstation } from "@/domain/world";
import { CAMERA_MODES, useWorld } from "@/state/world-store";
import { useFiber } from "@/state/fiber-store";
import { isPersonTarget, personKeyOf } from "@/state/workforce";
import { openInteractable, releasePointer } from "./actions";

function actionLabel(kind: string) {
  if (kind === "command-console") return "Open Command Center";
  if (kind === "department-console") return "Department overview";
  return "Use workstation";
}

function InteractionPrompt() {
  const targetId = useWorld((s) => s.targetId);
  const panel = useWorld((s) => s.panel);
  const person = useFiber((st) => (isPersonTarget(targetId) ? st.rosterByKey.get(personKeyOf(targetId)) : undefined));
  if (!targetId || panel) return null;
  if (person)
    return (
      <button
        type="button"
        onClick={() => openInteractable(targetId)}
        className="pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-2.5 text-left glass hover:border-gold/40"
        data-testid="interaction-prompt"
      >
        <span className="kbd">E</span>
        <span>
          <span className="block text-sm font-medium">{person.name}</span>
          <span className="block text-xs text-white/50">View profile · {person.title}</span>
        </span>
      </button>
    );
  const found = findWorkstation(WORLD.layout, targetId);
  if (!found) return null;
  return (
    <button
      type="button"
      onClick={() => openInteractable(targetId)}
      className="pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-2.5 text-left glass hover:border-gold/40"
      data-testid="interaction-prompt"
    >
      <span className="kbd">E</span>
      <span>
        <span className="block text-sm font-medium">{found.ws.label}</span>
        <span className="block text-xs text-white/50">{actionLabel(found.ws.kind)}</span>
      </span>
    </button>
  );
}

function hint(mode: string) {
  if (mode === "first") return "WASD move · Click then move mouse to look · E interact";
  if (mode === "third") return "WASD move · Drag to look · Click to walk · Scroll to zoom";
  return "WASD or drag to pan · Scroll to zoom · Click the floor to travel";
}

export function BottomBar() {
  const mode = useWorld((s) => s.cameraMode);
  const setMode = useWorld((s) => s.setCameraMode);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3">
      <InteractionPrompt />
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl p-1.5 glass">
        {CAMERA_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              if (m.id !== "first") releasePointer();
              setMode(m.id);
            }}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition ${mode === m.id ? "bg-gold/15 text-gold" : "text-white/60 hover:bg-white/5 hover:text-white"}`}
            data-testid={`camera-${m.id}`}
          >
            <span className="text-[10px] text-white/35">{m.key}</span>
            {m.label}
          </button>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-white/10 md:block" />
        <span className="hidden px-2 text-xs text-white/45 md:block">{hint(mode)}</span>
        <button
          type="button"
          onClick={() => {
            releasePointer();
            useWorld.getState().openPanel({ type: "controls" });
          }}
          className="rounded-lg px-2 py-1.5 text-xs text-white/50 hover:bg-white/5 hover:text-white"
        >
          All controls
        </button>
      </div>
    </div>
  );
}
