"use client";

import { useEffect, useRef, useState } from "react";
import { WORLD, buildingAt, type Rect } from "@/domain/world";
import { STATUS_COLOR } from "@/domain/fiber-roster";
import { useFiber } from "@/state/fiber-store";
import { npcPos, personTarget } from "@/state/workforce";
import { player } from "@/state/player";
import { useWorld } from "@/state/world-store";
import { openInteractable } from "./actions";

const W = 240;
const H = 150;
const STORE_KEY = "vhq.minimap";

/** Frames the building you are in, or the whole campus when you are outside. */
function frameFor(x: number, z: number): Rect {
  const b = buildingAt(WORLD.layout, x, z);
  const r = b ? b.bounds : WORLD.layout.bounds;
  const pad = b ? 2 : 0;
  return { minX: r.minX - pad, maxX: r.maxX + pad, minZ: r.minZ - pad, maxZ: r.maxZ + pad };
}

function fit(r: Rect) {
  const s = Math.min(W / (r.maxX - r.minX), H / (r.maxZ - r.minZ));
  const ox = (W - (r.maxX - r.minX) * s) / 2 - r.minX * s;
  const oz = (H - (r.maxZ - r.minZ) * s) / 2 - r.minZ * s;
  return { s, ox, oz };
}

/**
 * Live floor map: rooms and zones, every real person as a dot in their status colour,
 * and you. Click a dot to open their profile, or the floor to walk there.
 */
export function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const panel = useWorld((s) => s.panel);
  const mode = useWorld((s) => s.cameraMode);
  const [open, setOpen] = useState(true);
  const view = useRef(fit(WORLD.layout.bounds));

  useEffect(() => {
    if (localStorage.getItem(STORE_KEY) === "off") setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const g = cv.getContext("2d")!;
    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 120 || document.hidden) return;
      last = t;
      const v = (view.current = fit(frameFor(player.x, player.z)));
      const X = (x: number) => x * v.s + v.ox;
      const Z = (z: number) => z * v.s + v.oz;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      for (const b of WORLD.layout.buildings) {
        g.fillStyle = "rgba(255,255,255,0.05)";
        g.strokeStyle = "rgba(255,255,255,0.35)";
        g.lineWidth = 1;
        const r = b.bounds;
        g.fillRect(X(r.minX), Z(r.minZ), (r.maxX - r.minX) * v.s, (r.maxZ - r.minZ) * v.s);
        g.strokeRect(X(r.minX) + 0.5, Z(r.minZ) + 0.5, (r.maxX - r.minX) * v.s, (r.maxZ - r.minZ) * v.s);
      }
      g.font = "600 8px ui-sans-serif, system-ui";
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const d of WORLD.layout.departments) {
        const r = d.rect;
        const w = (r.maxX - r.minX) * v.s;
        const h = (r.maxZ - r.minZ) * v.s;
        g.globalAlpha = d.status === "operational" ? 0.28 : 0.12;
        g.fillStyle = d.accent;
        g.fillRect(X(r.minX), Z(r.minZ), w, h);
        g.globalAlpha = 1;
        if (w > 34 && h > 12) {
          g.fillStyle = "rgba(255,255,255,0.55)";
          g.fillText(d.shortName.toUpperCase().slice(0, Math.floor(w / 5.5)), X(r.minX) + w / 2, Z(r.minZ) + Math.min(h / 2, 7));
        }
      }
      const f = useFiber.getState();
      const now = Date.now();
      const pulse = 0.5 + 0.5 * Math.sin(t / 180);
      for (const e of f.roster) {
        const p = npcPos.get(e.key) ?? e.home;
        const x = X(p.x);
        const z = Z(p.z);
        if (x < -4 || x > W + 4 || z < -4 || z > H + 4) continue;
        const party = (f.celebrate[e.key] ?? 0) > now;
        const lit = f.highlight?.key === e.key && f.highlight.until > now;
        if (party || lit) {
          g.beginPath();
          g.arc(x, z, 4 + pulse * 3, 0, Math.PI * 2);
          g.strokeStyle = party ? "#d4b26a" : "#ffffff";
          g.lineWidth = 1.5;
          g.stroke();
        }
        g.beginPath();
        g.arc(x, z, e.role === "rep" ? 1.9 : 2.5, 0, Math.PI * 2);
        g.fillStyle = STATUS_COLOR[e.status.tone];
        g.fill();
      }
      // You: a gold arrow pointing where you face (yaw 0 = north).
      g.save();
      g.translate(X(player.x), Z(player.z));
      g.rotate(-(mode === "first" ? player.yaw : player.bodyYaw));
      g.beginPath();
      g.moveTo(0, -6);
      g.lineTo(4, 4);
      g.lineTo(0, 2);
      g.lineTo(-4, 4);
      g.closePath();
      g.fillStyle = "#d4b26a";
      g.strokeStyle = "#07070a";
      g.lineWidth = 1;
      g.fill();
      g.stroke();
      g.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [open, mode]);

  const onClick = (ev: React.MouseEvent<HTMLCanvasElement>) => {
    const box = ev.currentTarget.getBoundingClientRect();
    const px = ev.clientX - box.left;
    const pz = ev.clientY - box.top;
    const v = view.current;
    const wx = (px - v.ox) / v.s;
    const wz = (pz - v.oz) / v.s;
    const f = useFiber.getState();
    let best: string | null = null;
    let bestD = 7 / v.s; // 7 px
    for (const e of f.roster) {
      const p = npcPos.get(e.key) ?? e.home;
      const d = Math.hypot(p.x - wx, p.z - wz);
      if (d < bestD) {
        bestD = d;
        best = e.key;
      }
    }
    if (best) {
      openInteractable(personTarget(best));
      return;
    }
    useWorld.getState().navigateTo(wx, wz);
  };

  if (panel) return null;
  const toggle = (v: boolean) => {
    setOpen(v);
    localStorage.setItem(STORE_KEY, v ? "on" : "off");
  };
  if (!open)
    return (
      <button type="button" onClick={() => toggle(true)} className="pointer-events-auto absolute right-3 top-[4.25rem] rounded-xl px-3 py-1.5 text-xs text-white/70 glass hover:text-white" data-testid="minimap-show">
        Show map
      </button>
    );
  return (
    <div className="pointer-events-auto absolute right-3 top-[4.25rem] hidden overflow-hidden rounded-xl border border-white/10 bg-[#0b0b0f]/85 backdrop-blur sm:block" data-testid="minimap">
      <canvas ref={ref} onClick={onClick} style={{ width: W, height: H }} className="block cursor-pointer" aria-label="Live floor map. Click a person to open their profile, or the floor to walk there." />
      <button type="button" onClick={() => toggle(false)} aria-label="Hide map" className="absolute right-1 top-1 rounded-md px-1.5 text-xs leading-5 text-white/50 hover:bg-white/10 hover:text-white">
        ×
      </button>
    </div>
  );
}
