"use client";

import { useSettings, type GraphicsQuality, type Settings } from "@/state/settings-store";
import { travelToSpawn } from "../actions";
import { useInstallPrompt } from "../useInstallPrompt";
import { Button, Drawer, Section } from "./PanelHost";

function Slider({ label, k, min, max, step, format }: { label: string; k: keyof Settings; min: number; max: number; step: number; format?: (v: number) => string }) {
  const value = useSettings((s) => s[k]) as number;
  const set = useSettings((s) => s.set);
  return (
    <label className="mb-3 block">
      <span className="mb-1 flex justify-between text-white/65">
        {label}
        <span className="tabular-nums text-white/90">{format ? format(value) : value}</span>
      </span>
      <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => set(k, Number(e.target.value) as never)} />
    </label>
  );
}

function Toggle({ label, k }: { label: string; k: keyof Settings }) {
  const value = useSettings((s) => s[k]) as boolean;
  const set = useSettings((s) => s.set);
  return (
    <label className="mb-3 flex cursor-pointer items-center justify-between">
      <span className="text-white/65">{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => set(k, e.target.checked as never)} className="h-4 w-4 accent-[#d4b26a]" />
    </label>
  );
}

function ColorField({ label, k }: { label: string; k: keyof Settings }) {
  const value = useSettings((s) => s[k]) as string;
  const set = useSettings((s) => s.set);
  return (
    <label className="flex flex-col items-center gap-1.5 text-xs text-white/60">
      <input type="color" value={value} onChange={(e) => set(k, e.target.value as never)} className="h-9 w-12 cursor-pointer rounded border border-white/10 bg-transparent" />
      {label}
    </label>
  );
}

const QUALITIES: Array<{ id: GraphicsQuality; label: string; note: string }> = [
  { id: "high", label: "High", note: "Sharp shadows, full resolution" },
  { id: "balanced", label: "Balanced", note: "Recommended" },
  { id: "performance", label: "Simplified", note: "For older computers" },
];

function InstallSection() {
  const { installed, canPrompt, install } = useInstallPrompt();
  return (
    <Section title="App">
      {installed ? (
        <p className="text-white/60">Running as an installed app.</p>
      ) : canPrompt ? (
        <Button primary onClick={install}>
          Install Virtual HQ on this computer
        </Button>
      ) : (
        <p className="text-xs leading-relaxed text-white/55">
          To install: in Chrome or Edge, click the install icon at the right end of the address bar. In Safari on Mac, choose File → Add to Dock.
        </p>
      )}
    </Section>
  );
}

export function SettingsPanel() {
  const graphics = useSettings((s) => s.graphics);
  const set = useSettings((s) => s.set);
  const reset = useSettings((s) => s.reset);
  return (
    <Drawer eyebrow="SETTINGS" title="World settings">
      <Section title="Graphics">
        <div className="grid grid-cols-3 gap-2">
          {QUALITIES.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => set("graphics", q.id)}
              className={`rounded-lg border px-2 py-2 text-left transition ${graphics === q.id ? "border-gold/60 bg-gold/10" : "border-white/10 hover:bg-white/5"}`}
            >
              <span className="block text-sm font-medium">{q.label}</span>
              <span className="block text-[11px] leading-tight text-white/45">{q.note}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Camera">
        <Slider label="Mouse sensitivity" k="mouseSensitivity" min={0.2} max={3} step={0.1} format={(v) => v.toFixed(1)} />
        <Slider label="Field of view" k="fov" min={50} max={100} step={1} format={(v) => `${v}°`} />
        <Slider label="Third-person distance" k="cameraDistance" min={1.6} max={12} step={0.1} format={(v) => `${v.toFixed(1)} m`} />
        <Slider label="Camera smoothing" k="cameraSmoothing" min={0} max={0.95} step={0.05} format={(v) => (v === 0 ? "Off" : v.toFixed(2))} />
        <Toggle label="Invert vertical look" k="invertY" />
      </Section>
      <Section title="Movement">
        <Slider label="Walking speed" k="moveSpeed" min={1.5} max={7} step={0.1} format={(v) => `${v.toFixed(1)} m/s`} />
        <Toggle label="Show interaction indicators" k="showInteractionIndicators" />
      </Section>
      <Section title="Character">
        <div className="flex gap-4">
          <ColorField label="Outfit" k="avatarBody" />
          <ColorField label="Accent" k="avatarAccent" />
          <ColorField label="Skin" k="avatarSkin" />
        </div>
      </Section>
      <InstallSection />
      <div className="flex flex-wrap gap-2">
        <Button onClick={travelToSpawn}>Return to lobby</Button>
        <Button onClick={reset}>Reset to defaults</Button>
      </div>
      <p className="mt-4 text-xs text-white/40">Settings are saved in this browser.</p>
    </Drawer>
  );
}
