"use client";

import { num } from "@/domain/fiber";
import { useFiber } from "@/state/fiber-store";
import { useWorld } from "@/state/world-store";
import { STATUS_COLOR } from "@/three/Workforce";
import { locatePerson, travelToWorkstation, walkToPerson } from "../actions";
import { ago, day, FiberShell, when } from "./FiberPanel";
import { Badge, Button, Row, Section } from "./PanelHost";

const U = <span className="text-white/35">Unknown</span>;

/** A real person's profile, straight from the dashboard record behind their character. */
export function PersonPanelBody({ personKey }: { personKey: string }) {
  const e = useFiber((s) => s.rosterByKey.get(personKey));
  const byKey = useFiber((s) => s.rosterByKey);
  const result = useFiber((s) => s.result);
  const open = useWorld((s) => s.openPanel);
  if (!e) return <p className="text-white/45">This person is no longer in the dashboard data.</p>;
  const p = e.person;
  const fresh = result.status === "connected";
  const synced = "fetchedAt" in result ? result.fetchedAt : undefined;
  const link = (k: string, name: string) => (
    <button type="button" className="text-gold hover:underline" onClick={() => open({ type: "person", key: k })}>
      {name}
    </button>
  );
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <span className="h-3 w-3 rounded-full" style={{ background: STATUS_COLOR[e.status.tone] }} />
        <div className="flex-1">
          <div className="text-base font-semibold" data-testid="person-name">
            {e.name}
          </div>
          <div className="text-xs text-white/55">{e.title}</div>
        </div>
        <Badge tone="neutral">Human</Badge>
      </div>

      <Section title="Status">
        <Row k="Dashboard status" v={e.status.label} />
        {e.status.detail && <Row k="Detail" v={<span className="text-xs">{e.status.detail}</span>} />}
        <Row k="Source" v={fresh ? <Badge tone="green">Live · {ago(synced)}</Badge> : <Badge tone="gold">Last synced {synced ? ago(synced) : "never"}</Badge>} />
        <Row k="Position in the world" v={<span className="text-xs text-white/55">Ambient movement around their spot (not tracked)</span>} />
      </Section>

      <Section title="Organisation">
        <Row k="Workspace" v={e.zoneName} />
        <Row k="Desk" v={e.workstationId ? "Assigned desk" : "Standing spot"} />
        <Row k="Reports to" v={e.managerKey ? link(e.managerKey, e.managerName ?? "") : e.managerName ?? U} />
        <Row k="Direct reports" v={num(e.reportKeys.length)} />
        {e.stageLabel && <Row k="Pipeline stage" v={e.stageLabel} />}
        <Row k="Joined" v={p?.created ? day(p.created) : U} />
        <Row k="City" v={p?.city || U} />
        <Row k="Source" v={p?.source || U} />
        {p?.level ? <Row k="Level" v={String(p.level)} /> : null}
        {p?.steps_total ? <Row k="Onboarding steps" v={`${p.steps_done ?? 0} of ${p.steps_total}`} /> : null}
        {p?.flyout_date ? <Row k="Flyout" v={day(p.flyout_date)} /> : null}
      </Section>

      {e.recruiter && (
        <Section title="Team (recruiter)">
          <Row k="Direct / downline" v={`${num(e.recruiter.direct)} / ${num(e.recruiter.downline)}`} />
          <Row k="Selling" v={num(e.recruiter.selling)} />
          <Row k="New this week / month" v={`${num(e.recruiter.new_this_week)} / ${num(e.recruiter.new_this_month)}`} />
          <Row k="Team deals (month / all time)" v={`${num(e.recruiter.team_deals_this_month)} / ${num(e.recruiter.team_deals)}`} />
        </Section>
      )}

      {p && (
        <Section title="Sales">
          <Row k="Deals (this month)" v={`${num(p.deals)} (${num(p.deals_this_month)})`} />
          <Row k="Installs" v={num(p.installs)} />
          <Row k="Clawbacks / cancelled" v={`${num(p.clawbacks)} / ${num(p.cancelled)}`} />
          <Row k="Last sale" v={p.last_sale ? day(p.last_sale) : U} />
        </Section>
      )}

      {e.calls.length > 0 && (
        <Section title="Booked calls">
          {e.calls.slice(-5).map((c) => (
            <Row key={c.id} k={<span className="text-xs">{when(c.start)}</span>} v={<span className="text-xs">{c.status ?? "booked"}</span>} />
          ))}
        </Section>
      )}

      {e.reportKeys.length > 0 && (
        <Section title={`Direct reports (${e.reportKeys.length})`}>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {e.reportKeys.map((k) => {
              const r = byKey.get(k);
              return r ? <span key={k}>{link(k, r.name)}</span> : null;
            })}
          </div>
        </Section>
      )}

      <div className="flex flex-wrap gap-2">
        <Button primary onClick={() => locatePerson(e.key)}>
          Locate
        </Button>
        <Button onClick={() => walkToPerson(e.key)}>Walk to them</Button>
        {e.workstationId && <Button onClick={() => travelToWorkstation(e.workstationId!, { interact: true })}>Go to their desk</Button>}
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-white/35">
        From the fiber dashboard, record {e.sourceId}. Appearance is a neutral avatar, not a likeness. Contact details are never loaded.
      </p>
    </>
  );
}

export function PersonPanel({ personKey }: { personKey: string }) {
  return <FiberShell title="Profile" eyebrow="FIBER · PERSON">{() => <PersonPanelBody personKey={personKey} />}</FiberShell>;
}
