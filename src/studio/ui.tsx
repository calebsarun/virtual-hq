"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

/** Icons: 1.5px strokes on a 16px grid, drawn for this app. */
const P: Record<string, ReactNode> = {
  play: <path d="M5 3.5v9l7-4.5z" fill="currentColor" stroke="none" />,
  pause: (
    <g fill="currentColor" stroke="none">
      <rect x="4" y="3.5" width="2.6" height="9" rx="0.5" />
      <rect x="9.4" y="3.5" width="2.6" height="9" rx="0.5" />
    </g>
  ),
  stepBack: <path d="M11 4v8L6 8zM4.5 4v8" />,
  stepFwd: <path d="M5 4v8l5-4zM11.5 4v8" />,
  toStart: <path d="M12 4v8L7 8zM4 4v8" />,
  toEnd: <path d="M4 4v8l5-4zM12 4v8" />,
  expand: <path d="M3 6V3h3M13 6V3h-3M3 10v3h3M13 10v3h-3" />,
  undo: <path d="M5.5 4 3 6.5 5.5 9M3 6.5h6.5a3.5 3.5 0 0 1 0 7H7" />,
  redo: <path d="M10.5 4 13 6.5 10.5 9M13 6.5H6.5a3.5 3.5 0 0 0 0 7H9" />,
  blade: <path d="M4 12 12 4M9.5 3.5l3 3M3 13l1.5-1.5" />,
  cursor: <path d="M4 3l8 5-3.5.8L7 12.5z" />,
  magnet: <path d="M4 3v5a4 4 0 0 0 8 0V3M4 6h2.5M9.5 6H12M6.5 3v5a1.5 1.5 0 0 0 3 0V3" />,
  ripple: <path d="M2 8h4M10 8h4M6 5v6M10 5v6M2 8l1.5-1.5M2 8l1.5 1.5M14 8l-1.5-1.5M14 8l-1.5 1.5" />,
  split: <path d="M8 2v12M5 5H3v6h2M11 5h2v6h-2" />,
  trash: <path d="M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8l.6-8.5" />,
  copy: <path d="M5.5 5.5h7v7h-7zM3.5 10.5v-7h7" />,
  marker: <path d="M5 2.5h6v8L8 13l-3-2.5z" />,
  zoomIn: <path d="M7 3.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM9.6 9.6 13 13M5.5 7h3M7 5.5v3" />,
  zoomOut: <path d="M7 3.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM9.6 9.6 13 13M5.5 7h3" />,
  fit: <path d="M2.5 8h11M2.5 8l2-2M2.5 8l2 2M13.5 8l-2-2M13.5 8l-2 2" />,
  eye: <path d="M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM8 6.3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z" />,
  eyeOff: <path d="M2.5 2.5l11 11M6.4 4.1A6 6 0 0 1 8 3.8C12 3.8 14.2 8 14.2 8a10 10 0 0 1-1.7 2.2M10.6 11.6A6 6 0 0 1 8 12.2C4 12.2 1.8 8 1.8 8a10 10 0 0 1 2.4-2.8" />,
  lock: <path d="M4.5 7.5h7v5.5h-7zM6 7.5V5.5a2 2 0 0 1 4 0v2" />,
  unlock: <path d="M4.5 7.5h7v5.5h-7zM6 7.5V5.5a2 2 0 0 1 3.9-.6" />,
  speaker: <path d="M3 6.3h2.2L8.5 3.5v9L5.2 9.7H3zM10.5 6a2.8 2.8 0 0 1 0 4M12 4.5a5 5 0 0 1 0 7" />,
  mute: <path d="M3 6.3h2.2L8.5 3.5v9L5.2 9.7H3zM10.5 6.2l3.3 3.6M13.8 6.2l-3.3 3.6" />,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  search: <path d="M7 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM10 10l3.5 3.5" />,
  upload: <path d="M8 10.5V3M5 6l3-3 3 3M3 10.5v2.5h10v-2.5" />,
  link: <path d="M6.8 9.2a2.5 2.5 0 0 0 3.5 0l2.2-2.2a2.5 2.5 0 0 0-3.5-3.5l-.8.8M9.2 6.8a2.5 2.5 0 0 0-3.5 0L3.5 9a2.5 2.5 0 0 0 3.5 3.5l.8-.8" />,
  star: <path d="M8 2.8l1.6 3.3 3.6.5-2.6 2.5.6 3.6L8 11l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" />,
  starFill: <path d="M8 2.8l1.6 3.3 3.6.5-2.6 2.5.6 3.6L8 11l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="currentColor" />,
  folder: <path d="M2.5 4.5h4l1.2 1.3h5.8v6.7h-11z" />,
  film: <path d="M3 3h10v10H3zM5.5 3v10M10.5 3v10M3 5.5h2.5M3 8h2.5M3 10.5h2.5M10.5 5.5H13M10.5 8H13M10.5 10.5H13" />,
  video: <path d="M2.5 4.5h8v7h-8zM10.5 7l3-2v6l-3-2" />,
  audio: <path d="M6 11.5V4l6.5-1.5V10M6 11.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM12.5 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z" />,
  text: <path d="M3.5 4V3h9v1M8 3v10M6.3 13h3.4" />,
  fx: <path d="M3 13l2.5-10M2.5 6.5h4M9 6l4 5M13 6l-4 5" />,
  transition: <path d="M2.5 4h5v8h-5zM8.5 4h5v8h-5zM6 8h4" />,
  spark: <path d="M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2" />,
  wand: <path d="M3 13l7-7M9 3.5V2M12.5 7H14M11.5 4.5l1-1M9.5 5.5l1 1" />,
  brush: <path d="M10.5 2.5l3 3-5.5 5.5-3-3zM5 8.5c-1.5 0-2.5 1-2.5 2.5V13.5H5c1.5 0 2.5-1 2.5-2.5" />,
  queue: <path d="M3 4h10M3 8h10M3 12h6" />,
  export: <path d="M8 2.5v7M5 5.5l3-3 3 3M3 9v4.5h10V9" />,
  team: <path d="M6 7.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM2.5 13c0-2 1.6-3.5 3.5-3.5S9.5 11 9.5 13M11 7.2a1.7 1.7 0 1 0 0-3.4M11.5 9.6c1.3.3 2 1.6 2 3.4" />,
  vault: <path d="M2.5 3h11v10h-11zM8 8m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 6V4.5M13.5 6v4" />,
  book: <path d="M3 3.5h4a1.5 1.5 0 0 1 1 .5v9a1.5 1.5 0 0 0-1-.5H3zM13 3.5H9a1.5 1.5 0 0 0-1 .5v9a1.5 1.5 0 0 1 1-.5h4z" />,
  grid: <path d="M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z" />,
  chevron: <path d="M6 4l4 4-4 4" />,
  chevronDown: <path d="M4 6l4 4 4-4" />,
  check: <path d="M3.5 8.5l3 3 6-7" />,
  retry: <path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2M12.5 3v2.5H10" />,
  stop: <path d="M4.5 4.5h7v7h-7z" />,
  compare: <path d="M8 2.5v11M3 4.5h3.5v7H3zM9.5 4.5H13v7H9.5z" />,
  back: <path d="M10 4L6 8l4 4" />,
  home: <path d="M2.5 7.5L8 3l5.5 4.5M4 6.5V13h8V6.5" />,
  download: <path d="M8 2.5V10M5 7l3 3 3-3M3 12.5h10" />,
  info: <path d="M8 2.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM8 7v4M8 5.2v.1" />,
  archive: <path d="M2.5 3.5h11v3h-11zM3.5 6.5V13h9V6.5M6.5 9h3" />,
};

export function Icon({ name, size = 16, className = "" }: { name: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {P[name] ?? P.info}
    </svg>
  );
}

export function IconBtn({ icon, label, active, className = "", size = 16, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; active?: boolean; size?: number }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} className={`st-iconbtn ${active ? "is-on" : ""} ${className}`} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

export function Btn({ children, kind = "default", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "default" | "primary" | "ghost" | "danger" }) {
  return (
    <button type="button" className={`st-btn st-btn-${kind} ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "accent" | "ok" | "warn" | "bad" | "info" }) {
  return <span className={`st-badge st-badge-${tone}`}>{children}</span>;
}

export function Progress({ value, tone = "accent" }: { value: number; tone?: "accent" | "ok" | "bad" }) {
  return (
    <div className="st-progress">
      <div className={`st-progress-bar st-progress-${tone}`} style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </div>
  );
}

export function PanelHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="st-panelhead">
      <span>{title}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step = 0.01, onChange, format }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <label className="st-slider">
      <span className="st-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={() => onChange((min + max) / 2 === value ? value : value)} />
      <span className="st-val">{format ? format(value) : value.toFixed(2)}</span>
    </label>
  );
}

export function NumField({ label, value, onChange, step = 0.01, min, max, suffix }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string }) {
  return (
    <label className="st-num">
      <span className="st-label">{label}</span>
      <input
        type="number"
        value={Number.isFinite(value) ? Math.round(value * 1000) / 1000 : 0}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
      />
      {suffix && <span className="st-suffix">{suffix}</span>}
    </label>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="st-empty">
      <div className="st-empty-title">{title}</div>
      {children && <div className="st-empty-body">{children}</div>}
    </div>
  );
}

export function Spinner() {
  return <span className="st-spinner" aria-label="Working" />;
}

export function timecode(t: number, fps = 30) {
  const total = Math.max(0, Math.round(t * fps));
  const f = total % fps;
  const s = Math.floor(total / fps);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}:${p(f)}`;
}

export function secs(t: number) {
  if (!Number.isFinite(t)) return "–";
  if (t < 60) return `${t.toFixed(t < 10 ? 2 : 1)}s`;
  const m = Math.floor(t / 60);
  return `${m}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
}

export function bytes(n: number | null | undefined) {
  if (!n) return "–";
  if (n < 1e6) return `${(n / 1e3).toFixed(0)} KB`;
  if (n < 1e9) return `${(n / 1e6).toFixed(1)} MB`;
  return `${(n / 1e9).toFixed(2)} GB`;
}

export function ago(iso: string | null | undefined) {
  if (!iso) return "";
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 10) return "just now";
  if (d < 60) return `${Math.round(d)}s ago`;
  if (d < 3600) return `${Math.round(d / 60)}m ago`;
  if (d < 86400) return `${Math.round(d / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
