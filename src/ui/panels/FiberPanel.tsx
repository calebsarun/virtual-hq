"use client";

import type { ReactNode } from "react";
import {
  money,
  num,
  peopleInStage,
  rankRecruiters,
  total,
  upcomingCalls,
  type FiberData,
  type FiberPayoutWeek,
  type FiberPerson,
  type SalesWindow,
} from "@/domain/fiber";
import { FIBER_STAGES } from "@/domain/world";
import { useFiber } from "@/state/fiber-store";
import { useWorld } from "@/state/world-store";
import { travelToWorkstation } from "../actions";
import { Badge, Button, Drawer, NotYet, Row, Section } from "./PanelHost";

const ACTIVITY: Record<string, { label: string; color: string }> = {
  active: { label: "Active", color: "#4ade80" },
  follow_up: { label: "Follow up", color: "#f5b942" },
  inactive: { label: "Inactive", color: "#6b7280" },
  new: { label: "New", color: "#60a5fa" },
};

export function activityColor(a: string) {
  return ACTIVITY[a]?.color ?? "#9ca3af";
}

function Dot({ activity }: { activity: string }) {
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: activityColor(activity) }} />;
}

function ago(iso?: string) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

function when(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function day(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Wraps every fiber panel: shows where the numbers come from and how fresh they are. */
function FiberShell({ title, eyebrow, children, wide }: { title: string; eyebrow?: string; children: (d: FiberData) => ReactNode; wide?: boolean }) {
  const result = useFiber((s) => s.result);
  return (
    <Drawer eyebrow={eyebrow ?? "FIBER WAREHOUSE"} title={title} wide={wide}>
      <div className="mb-4 flex items-center gap-2 text-xs text-white/50" data-testid="fiber-status">
        {result.status === "connected" && (
          <>
            <Badge tone="green">Live</Badge> Fiber dashboard · updated {ago(result.fetchedAt)}
          </>
        )}
        {result.status === "loading" && <Badge tone="muted">Connecting…</Badge>}
        {result.status === "not_configured" && <Badge tone="muted">Not connected</Badge>}
        {result.status === "error" && (
          <>
            <Badge tone="gold">Feed problem</Badge> {result.error}
            {result.fetchedAt ? ` · showing data from ${ago(result.fetchedAt)}` : ""}
          </>
        )}
      </div>
      {"data" in result && result.data ? (
        children(result.data)
      ) : result.status === "not_configured" ? (
        <NotYet>The fiber dashboard feed is not connected on the server yet, so there is nothing to show. No numbers are made up.</NotYet>
      ) : result.status === "error" ? (
        <NotYet>The dashboard feed could not be read, so there is nothing to show yet. It retries every minute.</NotYet>
      ) : (
        <NotYet>Loading live data…</NotYet>
      )}
    </Drawer>
  );
}

function PersonRow({ p, extra }: { p: FiberPerson; extra?: ReactNode }) {
  const open = useWorld((s) => s.openPanel);
  return (
    <button
      type="button"
      onClick={() => open({ type: "fiber-person", id: String(p.id) })}
      className="flex w-full items-center gap-2.5 border-b border-white/5 py-2 text-left last:border-0 hover:bg-white/[0.03]"
    >
      <Dot activity={p.activity} />
      <span className="flex-1 truncate">{p.name}</span>
      <span className="text-xs text-white/45">{extra}</span>
    </button>
  );
}

function SalesTable({ s }: { s: FiberData["summary"]["sales"] }) {
  const cols: Array<[string, SalesWindow | undefined]> = [
    ["Today", s?.today],
    ["Week", s?.this_week],
    ["Month", s?.this_month],
    ["All time", s?.all_time],
  ];
  const rows: Array<[string, keyof SalesWindow]> = [
    ["Deals", "deals"],
    ["Installs", "installs"],
    ["Clawbacks", "clawbacks"],
    ["Cancelled", "cancelled"],
  ];
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-[11px] text-white/40">
          <th />
          {cols.map(([c]) => (
            <th key={c} className="pb-1 text-right font-medium">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, k]) => (
          <tr key={k} className="border-t border-white/5">
            <td className="py-1.5 text-white/55">{label}</td>
            {cols.map(([c, w]) => (
              <td key={c} className="py-1.5 text-right tabular-nums">
                {num(w?.[k])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Overview() {
  return (
    <FiberShell title="Business overview" wide>
      {(d) => {
        const s = d.summary;
        return (
          <>
            <Section title="People">
              <Row k="In the system" v={num(s.people)} />
              <Row k="Applicants waiting" v={num(s.applicants_waiting)} />
              <Row k="On the team" v={num(s.on_team)} />
              <Row k="Recruiters / reps" v={`${num(s.recruiters)} / ${num(s.reps)}`} />
              <Row k="Selling reps" v={num(s.selling_reps)} />
              <Row k="New this week / month" v={`${num(s.new_this_week)} / ${num(s.new_this_month)}`} />
            </Section>
            <Section title="Pipeline">
              {FIBER_STAGES.map((st) => (
                <Row key={st.key} k={st.label} v={num(s.by_stage?.[st.key])} />
              ))}
              <Row k="Inactive / not a fit" v={`${num(s.by_stage?.inactive)} / ${num(s.by_stage?.not_fit)}`} />
            </Section>
            <Section title="Sales">
              <SalesTable s={s.sales} />
              <div className="mt-2">
                <Row k="Waiting on install" v={num(s.waiting_on_install)} />
              </div>
            </Section>
            <Section title="Calls">
              <Row k="Upcoming" v={num(s.calls_upcoming)} />
              <Row k="This week" v={num(s.calls_this_week)} />
            </Section>
          </>
        );
      }}
    </FiberShell>
  );
}

function Stage({ stageKey }: { stageKey: string }) {
  const label = FIBER_STAGES.find((s) => s.key === stageKey)?.label ?? stageKey;
  return (
    <FiberShell title={`${label} lane`}>
      {(d) => {
        const list = peopleInStage(d.people, stageKey);
        return (
          <Section title={`${list.length} ${list.length === 1 ? "person" : "people"}`}>
            {list.length === 0 && <p className="text-white/45">Nobody is in this stage right now.</p>}
            {list.map((p) => (
              <PersonRow
                key={p.id}
                p={p}
                extra={p.days_quiet != null ? `${p.days_quiet}d quiet` : p.steps_total ? `${p.steps_done ?? 0}/${p.steps_total} steps` : ""}
              />
            ))}
          </Section>
        );
      }}
    </FiberShell>
  );
}

function Sales() {
  return (
    <FiberShell title="Sales board" wide>
      {(d) => (
        <>
          <Section title="Totals">
            <SalesTable s={d.summary.sales} />
          </Section>
          <Section title="Latest sales">
            {d.sales.length === 0 && <p className="text-white/45">No sales in the feed.</p>}
            {[...d.sales]
              .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
              .slice(0, 25)
              .map((s) => (
                <Row
                  key={s.id}
                  k={
                    <span>
                      {s.rep} <span className="text-white/35">· {day(s.date)}</span>
                    </span>
                  }
                  v={<Badge tone={s.status === "installed" ? "green" : s.status === "cancelled" || s.status === "clawback" ? "muted" : "neutral"}>{s.status ?? "—"}</Badge>}
                />
              ))}
          </Section>
        </>
      )}
    </FiberShell>
  );
}

function Leaderboard() {
  return (
    <FiberShell title="Top reps this month">
      {(d) => (
        <Section title="Deals this month">
          {d.summary.top_reps_this_month?.length ? (
            d.summary.top_reps_this_month.map((r, i) => <Row key={r.name} k={`${i + 1}. ${r.name}`} v={num(r.deals)} />)
          ) : (
            <p className="text-white/45">No deals this month yet.</p>
          )}
        </Section>
      )}
    </FiberShell>
  );
}

function Recruiter({ rank }: { rank: number }) {
  return (
    <FiberShell title={`Recruiter desk ${rank + 1}`}>
      {(d) => {
        const r = rankRecruiters(d.recruiters)[rank];
        if (!r) return <p className="text-white/45">No recruiter for this desk. Desks fill in rank order as recruiters join.</p>;
        const team = d.people.filter((p) => String(p.upline_id) === String(r.id));
        return (
          <>
            <Section title={r.name}>
              <Row k="Rank" v={`#${rank + 1} by team deals this month`} />
              <Row k="Activity" v={r.activity ?? "—"} />
              <Row k="Direct / downline" v={`${num(r.direct)} / ${num(r.downline)}`} />
              <Row k="Selling" v={num(r.selling)} />
              <Row k="New this week / month" v={`${num(r.new_this_week)} / ${num(r.new_this_month)}`} />
              <Row k="Team deals this month" v={num(r.team_deals_this_month)} />
              <Row k="Team deals all time" v={num(r.team_deals)} />
              {r.upline_name && <Row k="Upline" v={r.upline_name} />}
            </Section>
            <Section title={`Direct team (${team.length})`}>
              {team.map((p) => (
                <PersonRow key={p.id} p={p} extra={FIBER_STAGES.find((s) => s.key === p.stage)?.label ?? p.stage} />
              ))}
            </Section>
          </>
        );
      }}
    </FiberShell>
  );
}

function Week({ title, w }: { title: string; w?: FiberPayoutWeek }) {
  if (!w) return null;
  return (
    <Section title={`${title}${w.week ? ` · ${w.week}` : ""}`}>
      <Row k="Deals due" v={num(w.deals_due)} />
      <Row k="Clawbacks due" v={num(w.clawbacks_due)} />
      {w.totals && Object.entries(w.totals).map(([k, v]) => <Row key={k} k={k} v={money(v)} />)}
    </Section>
  );
}

function Payouts() {
  return (
    <FiberShell title="Payouts office">
      {(d) => {
        const p = d.payouts;
        return (
          <>
            <Week title="This week" w={p.this_week} />
            <Week title="Last week" w={p.last_week} />
            <Section title="Overall">
              <Row k="Waiting on install" v={`${num(p.waiting_on_install?.count)} deals · ${money(total(p.waiting_on_install?.owed))}`} />
              <Row k="Owed all time" v={money(total(p.owed_all_time))} />
              <Row k="Paid all time" v={money(total(p.paid_all_time))} />
            </Section>
            {d.summary.overrides_due_this_week && (
              <Section title="Overrides due this week">
                {Object.entries(d.summary.overrides_due_this_week).map(([k, v]) => (
                  <Row key={k} k={k} v={money(v)} />
                ))}
              </Section>
            )}
            {p.plan?.rule && <p className="text-xs leading-relaxed text-white/45">Plan: {p.plan.rule}</p>}
          </>
        );
      }}
    </FiberShell>
  );
}

function Calls() {
  return (
    <FiberShell title="Calls room">
      {(d) => {
        const list = upcomingCalls(d.calls);
        return (
          <>
            <Section title="Summary">
              <Row k="Upcoming" v={num(d.summary.calls_upcoming)} />
              <Row k="This week" v={num(d.summary.calls_this_week)} />
            </Section>
            <Section title="Next calls">
              {list.length === 0 && <p className="text-white/45">No calls booked.</p>}
              {list.slice(0, 30).map((c) => (
                <Row
                  key={c.id}
                  k={
                    <span>
                      {c.recruit ?? "—"} <span className="text-white/35">· {c.host ?? "no host"}</span>
                    </span>
                  }
                  v={<span className="text-xs">{when(c.start)}</span>}
                />
              ))}
            </Section>
          </>
        );
      }}
    </FiberShell>
  );
}

export function FiberPanel({ dataRef, wsId }: { dataRef: string; wsId: string }) {
  const [, kind, arg] = dataRef.split(":");
  const body = (() => {
    switch (kind) {
      case "overview":
        return <Overview />;
      case "stage":
        return <Stage stageKey={arg} />;
      case "sales":
        return <Sales />;
      case "leaderboard":
        return <Leaderboard />;
      case "recruiter":
        return <Recruiter rank={Number(arg)} />;
      case "payouts":
        return <Payouts />;
      case "calls":
        return <Calls />;
      default:
        return null;
    }
  })();
  void wsId;
  return body;
}

export function FiberPersonPanel({ id }: { id: string }) {
  return (
    <FiberShell title="Person" eyebrow="FIBER · PERSON">
      {(d) => {
        const p = d.people.find((x) => String(x.id) === id);
        if (!p) return <p className="text-white/45">This person is no longer in the feed.</p>;
        const stage = FIBER_STAGES.find((s) => s.key === p.stage);
        return (
          <>
            <Section title={p.name}>
              <Row k="Role" v={p.role === "recruiter" ? "Recruiter" : "Rep"} />
              <Row k="Stage" v={stage?.label ?? p.stage} />
              <Row
                k="Activity"
                v={
                  <span className="inline-flex items-center gap-1.5">
                    <Dot activity={p.activity} /> {ACTIVITY[p.activity]?.label ?? p.activity}
                  </span>
                }
              />
              {p.days_quiet != null && <Row k="Days quiet" v={num(p.days_quiet)} />}
              {p.track_name && <Row k="Track" v={p.track_name} />}
              {p.upline_name && <Row k="Upline" v={p.upline_name} />}
              {p.city && <Row k="City" v={p.city} />}
              {p.source && <Row k="Source" v={p.source} />}
              <Row k="Joined" v={day(p.created)} />
              {p.steps_total ? <Row k="Onboarding steps" v={`${p.steps_done ?? 0} of ${p.steps_total}`} /> : null}
              {p.flyout_date && <Row k="Flyout" v={day(p.flyout_date)} />}
            </Section>
            <Section title="Sales">
              <Row k="Deals (this month)" v={`${num(p.deals)} (${num(p.deals_this_month)})`} />
              <Row k="Installs" v={num(p.installs)} />
              <Row k="Clawbacks / cancelled" v={`${num(p.clawbacks)} / ${num(p.cancelled)}`} />
              <Row k="First sale" v={day(p.first_sale_at)} />
              <Row k="Last sale" v={day(p.last_sale)} />
            </Section>
            {stage && (
              <div className="flex gap-2">
                <Button onClick={() => travelToWorkstation(`fiber.stage.${stage.key}`, { interact: true })}>Walk to {stage.label} lane</Button>
              </div>
            )}
          </>
        );
      }}
    </FiberShell>
  );
}
