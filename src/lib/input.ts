"use client";

/**
 * Global keyboard state for the render loop. Keys are tracked by `KeyboardEvent.code`
 * so movement works on any keyboard layout. Typing in inputs is ignored.
 */
const pressed = new Set<string>();
let mouseDX = 0;
let mouseDY = 0;
let wheel = 0;
let installed = false;

function isTyping(e: Event) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
}

export function installInput() {
  if (installed || typeof window === "undefined") return () => {};
  installed = true;
  const down = (e: KeyboardEvent) => {
    if (isTyping(e)) return;
    pressed.add(e.code);
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) e.preventDefault();
  };
  const up = (e: KeyboardEvent) => pressed.delete(e.code);
  const blur = () => pressed.clear();
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  return () => {
    installed = false;
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
  };
}

export const input = {
  isDown: (code: string) => pressed.has(code),
  addMouse(dx: number, dy: number) {
    mouseDX += dx;
    mouseDY += dy;
  },
  addWheel(dy: number) {
    wheel += dy;
  },
  /** Returns and clears accumulated mouse movement since the last frame. */
  takeMouse() {
    const r = { dx: mouseDX, dy: mouseDY };
    mouseDX = 0;
    mouseDY = 0;
    return r;
  },
  takeWheel() {
    const w = wheel;
    wheel = 0;
    return w;
  },
  /** Forward/right movement axes in [-1, 1] from WASD / arrow keys. */
  moveAxes() {
    const f = (pressed.has("KeyW") || pressed.has("ArrowUp") ? 1 : 0) - (pressed.has("KeyS") || pressed.has("ArrowDown") ? 1 : 0);
    const r = (pressed.has("KeyD") || pressed.has("ArrowRight") ? 1 : 0) - (pressed.has("KeyA") || pressed.has("ArrowLeft") ? 1 : 0);
    return { f, r };
  },
};
