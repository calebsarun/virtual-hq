"use client";

import { useStudio } from "./store";
import { Badge, Btn, IconBtn, PanelHead } from "./ui";

/**
 * "What you get on the free plan, and what paying unlocks". Every line is driven by the
 * server's real health report (AI key present, persistent disk present), so the moment
 * something is turned on, its line flips to "On" without a code change.
 */

type Line = { name: string; detail: string };
type Upgrade = {
  id: string;
  title: string;
  on: boolean;
  cost: string;
  unlocks: Line[];
  todayWithout: string;
  how: string[];
};

const WORKS_FREE: Line[] = [
  { name: "Timeline editing", detail: "Cuts, trims, text, transitions, colour, speed and audio on the multitrack timeline." },
  { name: "Uploads and footage reports", detail: "Shot detection, pacing, colour and loudness measurements for every clip." },
  { name: "Automatic first pass", detail: "Builds a first edit from your footage and the chosen style for you to approve." },
  { name: "Style packages", detail: "Red Type Desk Edit and every package you add, with the hover cards." },
  { name: "Exports", detail: "Real MP4 renders for Reels, TikTok and YouTube, plus the DaVinci Resolve handoff." },
];

export function upgrades(ai: boolean, disk: boolean): Upgrade[] {
  return [
    {
      id: "ai",
      title: "Claude AI",
      on: ai,
      cost: "Pay per use on your Anthropic account. Estimate: about 10 to 20 cents per minute of reference analysed or per director request.",
      unlocks: [
        { name: "AI reference analysis", detail: "Claude watches the frames of a reference and writes its editing recipe: pacing, cuts, text, grade, sound." },
        { name: "Creative Director", detail: "Ask for an edit in plain words and it makes real changes on a copy for you to approve." },
        { name: "Combine styles with Claude", detail: "Mix parts of several references into one new style." },
      ],
      todayWithout: "Measurements still run, and the automatic first pass still works, but nothing is written or edited by AI.",
      how: ["Create a key at console.anthropic.com (Settings, API Keys).", "Add it in Render, Environment, as ANTHROPIC_API_KEY, or send it to Claude in the HQ chat."],
    },
    {
      id: "disk",
      title: "Render Starter + saved media",
      on: disk,
      cost: "About $7 a month for Starter, plus about $1.25 a month for a 5 GB disk.",
      unlocks: [
        { name: "Media that stays", detail: "Uploads, projects, analyses and exports are kept on a disk and survive every update." },
        { name: "Always on", detail: "The studio no longer falls asleep after 15 idle minutes, so queued jobs keep running." },
        { name: "Faster renders", detail: "5 times the processing power of the free plan (0.5 CPU instead of 0.1)." },
      ],
      todayWithout:
        "Everything is stored on a temporary disk. It is wiped whenever the app updates or restarts, and the studio sleeps after 15 idle minutes (the first open then takes about a minute). Download exports and backups you want to keep.",
      how: ["Fix the card in Render (Billing).", "Ask Claude in the HQ chat to switch to Starter and add the disk. It takes a few minutes."],
    },
  ];
}

export function PlanButton() {
  const health = useStudio((s) => s.state?.health);
  if (!health) return null;
  const locked = upgrades(health.ai.status === "connected", health.storage.persistent).filter((u) => !u.on).length;
  return (
    <button type="button" className="st-badge st-badge-warn" style={{ border: "none", cursor: "pointer" }} onClick={() => useStudio.setState({ planOpen: true })} title="What works now and what paying unlocks" data-testid="plan-button">
      {locked ? `Free plan · ${locked === 2 ? "AI + saving locked" : "1 upgrade available"}` : "All features on"}
    </button>
  );
}

/** A small inline "locked" note used next to features that need an upgrade. */
export function LockedNote({ what }: { what: string }) {
  return (
    <div style={{ marginTop: 8, color: "var(--warn)", fontSize: 12 }} data-testid="locked-note">
      🔒 {what} is locked on the free setup.{" "}
      <button type="button" onClick={() => useStudio.setState({ planOpen: true })} style={{ background: "none", border: "none", padding: 0, color: "var(--acc)", cursor: "pointer", textDecoration: "underline", font: "inherit" }}>
        See what unlocks it
      </button>
    </div>
  );
}

export function PlanPanel() {
  const open = useStudio((s) => s.planOpen);
  const health = useStudio((s) => s.state?.health);
  if (!open || !health) return null;
  const close = () => useStudio.setState({ planOpen: false });
  const list = upgrades(health.ai.status === "connected", health.storage.persistent);
  return (
    <div className="st-modal-back" onClick={close}>
      <div className="st-modal" style={{ width: 760, maxWidth: "95vw", maxHeight: "88vh", display: "grid", gridTemplateRows: "auto 1fr" }} onClick={(e) => e.stopPropagation()} data-testid="plan-panel">
        <PanelHead title="Your plan: what works now and what paying unlocks">
          <IconBtn icon="close" label="Close" onClick={close} />
        </PanelHead>
        <div className="st-scroll" style={{ padding: 14, display: "grid", gap: 14 }}>
          <section className="st-card" style={{ padding: 12, display: "grid", gap: 6 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <b style={{ color: "var(--tx)" }}>Works now, free</b>
              <Badge tone="ok">On</Badge>
            </div>
            {WORKS_FREE.map((l) => (
              <div key={l.name} style={{ fontSize: 12 }}>
                ✓ <b style={{ color: "var(--tx)" }}>{l.name}.</b> <span style={{ color: "var(--tx2)" }}>{l.detail}</span>
              </div>
            ))}
          </section>
          {list.map((u) => (
            <section key={u.id} className="st-card" style={{ padding: 12, display: "grid", gap: 8 }} data-testid={`plan-${u.id}`}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <b style={{ color: "var(--tx)" }}>{u.on ? "" : "🔒 "}{u.title}</b>
                <Badge tone={u.on ? "ok" : "warn"}>{u.on ? "On" : "Locked"}</Badge>
              </div>
              <div style={{ fontSize: 12, color: "var(--tx2)" }}>
                <b>Cost:</b> {u.cost}
              </div>
              {u.unlocks.map((l) => (
                <div key={l.name} style={{ fontSize: 12 }}>
                  {u.on ? "✓" : "＋"} <b style={{ color: "var(--tx)" }}>{l.name}.</b> <span style={{ color: "var(--tx2)" }}>{l.detail}</span>
                </div>
              ))}
              {!u.on && (
                <>
                  <div style={{ fontSize: 12, color: "var(--warn)" }}>
                    <b>Right now:</b> {u.todayWithout}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--tx2)" }}>
                    <b>To turn it on:</b> {u.how.join(" ")}
                  </div>
                </>
              )}
            </section>
          ))}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Btn onClick={close}>Close</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
