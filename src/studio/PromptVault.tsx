"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { StyleBody, StylePackage, StyleVersion } from "@/domain/studio/types";
import { get, patch, post, put, type StyleV } from "./api";
import { CollectionPicker } from "./ReferenceVault";
import { flushSave, useStudio } from "./store";
import { Badge, Btn, Empty, Icon, IconBtn, PanelHead, ago, copyText } from "./ui";

const TEXT_FIELDS: { key: keyof StyleBody; label: string; rows: number }[] = [
  { key: "description", label: "Description", rows: 2 },
  { key: "masterPrompt", label: "Master prompt", rows: 12 },
  { key: "camera", label: "Camera instructions", rows: 3 },
  { key: "lighting", label: "Lighting instructions", rows: 3 },
  { key: "colorGrade", label: "Colour grading", rows: 3 },
  { key: "motion", label: "Motion", rows: 2 },
  { key: "transitions", label: "Transitions", rows: 2 },
  { key: "soundDesign", label: "Sound design", rows: 3 },
  { key: "negativePrompt", label: "Negative prompt", rows: 3 },
];

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Btn
      kind="ghost"
      onClick={async (e) => {
        e.stopPropagation();
        if (await copyText(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }
      }}
    >
      {done ? "Copied" : label}
    </Btn>
  );
}

/** The floating preview shown when hovering a style or package. */
export function StyleHoverCard({ s, x, y }: { s: StyleV; x: number; y: number }) {
  const b = s.body;
  const p = b.pkg;
  const left = Math.min(x + 18, (typeof window !== "undefined" ? window.innerWidth : 1600) - 380);
  const top = Math.min(y + 12, (typeof window !== "undefined" ? window.innerHeight : 900) - 420);
  return (
    <div className="st-hover" style={{ left, top }} data-testid="style-hover">
      <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {p && <Badge tone="accent">Package #{p.number}</Badge>}
          <span style={{ color: "var(--tx3)", fontSize: 10.5 }}>{b.category}</span>
        </div>
        <div style={{ fontSize: 15, color: "var(--tx)", marginTop: 6, fontWeight: 600 }}>{b.name}</div>
        <div style={{ color: "var(--tx2)", marginTop: 4, lineHeight: 1.5 }}>{p?.headline ?? b.description}</div>
      </div>
      <div style={{ padding: "10px 14px", display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 10, color: "var(--tx2)" }} className="st-mono">
          <span>{b.recommendedDuration}s</span>
          <span>{b.recommendedAspect}</span>
          <span>ASL {b.editing.averageShotLength}s</span>
          <span>{b.editing.pacing}</span>
        </div>
        {p && (
          <>
            <div style={{ display: "flex", height: 16, borderRadius: 3, overflow: "hidden", border: "1px solid var(--line2)" }}>
              {p.acts.map((a, i) => (
                <div key={i} title={`${a.name}: ${a.start}–${a.end}s`} style={{ flex: a.end - a.start, background: i % 2 ? "#3a2a2a" : "#5a2626", color: "#f3dede", fontSize: 9, display: "grid", placeItems: "center", overflow: "hidden", whiteSpace: "nowrap" }}>
                  {a.name}
                </div>
              ))}
            </div>
            <div>
              <div className="st-label" style={{ marginBottom: 3 }}>
                House rules on your footage
              </div>
              {p.houseRules.slice(0, 4).map((r, i) => (
                <div key={i} style={{ color: "var(--tx)", lineHeight: 1.45 }}>
                  · {r}
                </div>
              ))}
            </div>
            <div style={{ color: "var(--tx3)", fontSize: 10.5 }}>
              {p.shots.length} shots · {p.plates.length} AI plates · {p.checklist.length}-point checklist
            </div>
          </>
        )}
        {!p && b.tags.length > 0 && <div style={{ color: "var(--tx3)" }}>{b.tags.slice(0, 8).join(" · ")}</div>}
        <div style={{ color: "var(--acc)", fontSize: 10.5 }}>Click to open the full {p ? "package" : "style"}</div>
      </div>
    </div>
  );
}

export function useHover() {
  const [h, setH] = useState<{ s: StyleV; x: number; y: number } | null>(null);
  const bind = (s: StyleV) => ({
    onMouseEnter: (e: React.MouseEvent) => setH({ s, x: e.clientX, y: e.clientY }),
    onMouseMove: (e: React.MouseEvent) => setH({ s, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setH(null),
  });
  return { hover: h, bind, clear: () => setH(null) };
}

function StyleCard({ s, onOpen, bind, selected }: { s: StyleV; onOpen: () => void; bind: ReturnType<ReturnType<typeof useHover>["bind"]>; selected: boolean }) {
  const p = s.body.pkg;
  return (
    <div className="st-card" style={{ cursor: "pointer", overflow: "hidden", borderColor: selected ? "var(--acc)" : p ? "rgba(212,178,106,.35)" : undefined }} onClick={onOpen} {...bind} data-style={s.id} data-testid={p ? `package-${p.slug}` : undefined}>
      <div className="st-thumb" style={{ height: 86, backgroundImage: s.thumb ? `url(${s.thumb})` : undefined, background: s.thumb ? undefined : p ? "linear-gradient(135deg,#1a1012,#3b1416 60%,#0d0d0f)" : "var(--bg3)", display: "grid", placeItems: "center" }}>
        {p ? (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.01em", color: "#e23b3b", lineHeight: 1 }}>{s.body.name.split(" ").slice(0, 2).join(" ").toUpperCase()}</div>
            <div style={{ fontSize: 9, color: "#bbb", letterSpacing: "0.3em", marginTop: 4 }}>STYLE PACKAGE #{p.number}</div>
          </div>
        ) : (
          !s.thumb && <Icon name="brush" size={20} className="" />
        )}
      </div>
      <div style={{ padding: 9 }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span style={{ color: "var(--tx)", fontWeight: 600, flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.body.name}</span>
          {s.favorite && <span style={{ color: "var(--acc)" }}>★</span>}
        </div>
        <div style={{ color: "var(--tx3)", fontSize: 10.5, marginTop: 3, display: "flex", gap: 6 }}>
          <span>{s.body.category}</span>
          <span>v{s.currentVersion}</span>
          {s.isTemplate && <span>template</span>}
          {s.combination && <span>combined</span>}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children, copy }: { title: string; children: React.ReactNode; copy?: string }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <div className="st-label" style={{ flex: 1 }}>
          {title}
        </div>
        {copy && <Copy text={copy} />}
      </div>
      {children}
    </div>
  );
}

function PackageView({ p }: { p: StylePackage }) {
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="st-card" style={{ padding: 12, lineHeight: 1.6 }}>
        <div style={{ color: "var(--tx)", fontSize: 13 }}>{p.headline}</div>
        <div style={{ color: "var(--tx3)", marginTop: 6, fontSize: 11 }}>
          Reference: <a href={p.referenceUrl} target="_blank" rel="noreferrer" style={{ color: "var(--acc)" }}>{p.referenceUrl}</a> by {p.creator}. {p.observed}
        </div>
      </div>
      <Section title="House rules (these win on your own footage)">
        {p.houseRules.map((r, i) => (
          <div key={i} style={{ color: "var(--tx)", lineHeight: 1.5 }}>
            {i + 1}. {r}
          </div>
        ))}
      </Section>
      <Section title="Structure">
        <div style={{ display: "flex", height: 28, borderRadius: 4, overflow: "hidden", border: "1px solid var(--line2)" }}>
          {p.acts.map((a, i) => (
            <div key={i} style={{ flex: a.end - a.start, background: i % 2 ? "#3a2a2a" : "#5a2626", color: "#f3dede", fontSize: 10, display: "grid", placeItems: "center", overflow: "hidden" }} title={a.purpose}>
              {a.name} {a.start}–{a.end}s
            </div>
          ))}
        </div>
        {p.acts.map((a, i) => (
          <div key={i} style={{ color: "var(--tx2)" }}>
            <b style={{ color: "var(--tx)" }}>{a.name}</b> ({a.start}–{a.end}s): {a.purpose}
          </div>
        ))}
      </Section>
      <Section title={`Shot list (${p.shots.length} shots)`}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ color: "var(--tx3)", textAlign: "left" }}>
                {["Time", "Shot", "Framing", "Light / colour", "Motion", "Text", "Cut"].map((h) => (
                  <th key={h} style={{ padding: "4px 6px", whiteSpace: "nowrap" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.shots.map((s, i) => (
                <tr key={i} style={{ borderTop: "1px solid var(--line)", verticalAlign: "top", background: s.inverted ? "rgba(229,72,77,.06)" : undefined }}>
                  <td style={{ padding: "4px 6px", whiteSpace: "nowrap" }} className="st-mono">
                    {s.start.toFixed(2)}–{s.end.toFixed(2)}
                  </td>
                  <td style={{ padding: "4px 6px", color: "var(--tx)" }}>
                    {s.shot}
                    {s.inverted && <Badge tone="bad">invert</Badge>}
                  </td>
                  <td style={{ padding: "4px 6px", color: "var(--tx2)" }}>{s.framing}</td>
                  <td style={{ padding: "4px 6px", color: "var(--tx2)" }}>{s.light}</td>
                  <td style={{ padding: "4px 6px", color: "var(--tx2)" }}>{s.motion}</td>
                  <td style={{ padding: "4px 6px", color: "#e86a6a" }}>{s.text}</td>
                  <td style={{ padding: "4px 6px", color: "var(--tx2)" }}>{s.cut}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Typography">
        {p.typography.map((t, i) => (
          <div key={i} style={{ color: "var(--tx2)", lineHeight: 1.5 }}>
            · {t}
          </div>
        ))}
      </Section>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <Section title="Editing">
          {p.editingNotes.map((t, i) => (
            <div key={i} style={{ color: "var(--tx2)", lineHeight: 1.5 }}>
              · {t}
            </div>
          ))}
        </Section>
        <Section title="Sound">
          {p.soundNotes.map((t, i) => (
            <div key={i} style={{ color: "var(--tx2)", lineHeight: 1.5 }}>
              · {t}
            </div>
          ))}
        </Section>
      </div>
      <Section title="Style anchor (paste at the start of every generator prompt)" copy={p.styleAnchor}>
        <div className="st-prose st-card" style={{ padding: 10 }}>
          {p.styleAnchor}
        </div>
      </Section>
      <Section title={`AI plates (${p.plates.length})`}>
        {p.plates.map((pl) => (
          <div key={pl.id} className="st-card" style={{ padding: 10, display: "grid", gap: 6 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Badge tone="accent">{pl.id}</Badge>
              <b style={{ color: "var(--tx)", flex: 1 }}>{pl.name}</b>
              <span style={{ color: "var(--tx3)" }}>
                {pl.duration}s · used at {pl.usedAt}
              </span>
              <Copy text={`${p.styleAnchor}\n\n${pl.prompt}`} label="Copy with anchor" />
            </div>
            <div className="st-prose" style={{ color: "var(--tx2)" }}>
              {pl.prompt}
            </div>
          </div>
        ))}
      </Section>
      <Section title="Assembly">
        {p.assembly.map((t, i) => (
          <div key={i} style={{ color: "var(--tx2)", lineHeight: 1.5 }}>
            {i + 1}. {t}
          </div>
        ))}
      </Section>
      <Section title="Generators">
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <tbody>
            {p.generators.map((g) => (
              <tr key={g.name} style={{ borderTop: "1px solid var(--line)", verticalAlign: "top" }}>
                <td style={{ padding: 4, color: "var(--tx)", whiteSpace: "nowrap" }}>{g.name}</td>
                <td style={{ padding: 4, color: "var(--tx2)" }}>{g.clipLength}</td>
                <td style={{ padding: 4, color: "var(--tx2)" }}>{g.bestUse}</td>
                <td style={{ padding: 4, color: "var(--tx2)" }}>{g.consistency}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section title="Edit effects">
        {p.editEffects.map((e) => (
          <div key={e.name} style={{ color: "var(--tx2)", lineHeight: 1.5 }}>
            <b style={{ color: "var(--tx)" }}>{e.name}:</b> {e.how}
          </div>
        ))}
      </Section>
      <Section title="Checklist before export">
        {p.checklist.map((t, i) => (
          <label key={i} style={{ display: "flex", gap: 6, color: "var(--tx2)", lineHeight: 1.5 }}>
            <input type="checkbox" /> {t}
          </label>
        ))}
      </Section>
      <Section title="Sources">
        {p.sources.map((t, i) => (
          <div key={i} style={{ color: "var(--tx3)" }}>
            {t}
          </div>
        ))}
      </Section>
    </div>
  );
}

function EditStyle({ s, onSaved }: { s: StyleV; onSaved: () => void }) {
  const [b, setB] = useState<StyleBody>(s.body);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState(s.body.tags.join(", "));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <p style={{ color: "var(--tx3)" }}>Saving adds version {s.currentVersion + 1}. Every earlier version stays and can be restored.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="st-label">Name</span>
          <input className="st-input" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="st-label">Category</span>
          <input className="st-input" value={b.category} onChange={(e) => setB({ ...b, category: e.target.value })} />
        </label>
      </div>
      {TEXT_FIELDS.map((f) => (
        <label key={String(f.key)} style={{ display: "grid", gap: 4 }}>
          <span className="st-label">{f.label}</span>
          <textarea className="st-input" rows={f.rows} value={String(b[f.key] ?? "")} onChange={(e) => setB({ ...b, [f.key]: e.target.value })} />
        </label>
      ))}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="st-label">Duration (s)</span>
          <input className="st-input" type="number" value={b.recommendedDuration} onChange={(e) => setB({ ...b, recommendedDuration: Number(e.target.value) })} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="st-label">Aspect</span>
          <select className="st-input" value={b.recommendedAspect} onChange={(e) => setB({ ...b, recommendedAspect: e.target.value })}>
            {["9:16", "16:9", "1:1", "4:5", "2.39:1"].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="st-label">Avg shot (s)</span>
          <input className="st-input" type="number" step={0.1} value={b.editing.averageShotLength} onChange={(e) => setB({ ...b, editing: { ...b.editing, averageShotLength: Number(e.target.value) } })} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="st-label">Default transition</span>
          <select className="st-input" value={b.editing.transition} onChange={(e) => setB({ ...b, editing: { ...b.editing, transition: e.target.value as StyleBody["editing"]["transition"] } })}>
            {["cut", "crossfade", "dip_black", "dip_white", "wipe_left", "slide_up"].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
      </div>
      <label style={{ display: "grid", gap: 4 }}>
        <span className="st-label">Tags</span>
        <input className="st-input" value={tags} onChange={(e) => setTags(e.target.value)} />
      </label>
      <input className="st-input" placeholder="What changed (version note)" value={note} onChange={(e) => setNote(e.target.value)} />
      <Btn
        kind="primary"
        onClick={async () => {
          await put(`/api/studio/styles/${s.id}`, { body: { ...b, tags: tags.split(",").map((t) => t.trim()).filter(Boolean) }, note: note || "Edited" });
          useStudio.getState().flash(`Saved as version ${s.currentVersion + 1}`);
          onSaved();
        }}
        data-testid="style-save"
      >
        Save as version {s.currentVersion + 1}
      </Btn>
    </div>
  );
}

function Versions({ s, versions, onChange }: { s: StyleV; versions: StyleVersion[]; onChange: () => void }) {
  const [a, setA] = useState(versions[1]?.version ?? versions[0]?.version);
  const [b, setB] = useState(versions[0]?.version);
  const A = versions.find((v) => v.version === a);
  const B = versions.find((v) => v.version === b);
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {versions.map((v) => (
        <div key={v.version} className="st-row" style={{ padding: "5px 6px" }}>
          <span style={{ flex: 1 }}>
            <b style={{ color: "var(--tx)" }}>v{v.version}</b> {v.note} · {v.author} · {ago(v.createdAt)} {v.version === s.currentVersion && <Badge tone="ok">current</Badge>}
          </span>
          {v.version !== s.currentVersion && (
            <Btn
              kind="ghost"
              onClick={async () => {
                await post(`/api/studio/styles/${s.id}`, { action: "restore", version: v.version });
                onChange();
              }}
            >
              Restore
            </Btn>
          )}
        </div>
      ))}
      {versions.length > 1 && A && B && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[
              [a, setA],
              [b, setB],
            ].map(([val, set], i) => (
              <select key={i} className="st-input" value={val as number} onChange={(e) => (set as (n: number) => void)(Number(e.target.value))}>
                {versions.map((v) => (
                  <option key={v.version} value={v.version}>
                    v{v.version} {v.note}
                  </option>
                ))}
              </select>
            ))}
          </div>
          {[{ key: "name", label: "Name" }, ...TEXT_FIELDS].map((f) => {
            const x = String(A.body[f.key as keyof StyleBody] ?? "");
            const y = String(B.body[f.key as keyof StyleBody] ?? "");
            if (x === y) return null;
            return (
              <div key={String(f.key)} style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                <div className="st-label" style={{ marginBottom: 4 }}>
                  {f.label}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div className="st-prose" style={{ color: "var(--tx2)" }}>{x}</div>
                  <div className="st-prose">{y}</div>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

export function StyleDetail({ id, onClose }: { id: string; onClose?: () => void }) {
  const [data, setData] = useState<{ style: StyleV; versions: StyleVersion[] } | null>(null);
  const [tab, setTab] = useState<"overview" | "package" | "versions" | "edit">("overview");
  const projectId = useStudio((s) => s.projectId);
  const { flash, loadState, openProject, setTab: setMainTab } = useStudio.getState();
  const load = async () => {
    setData(await get(`/api/studio/styles/${id}`));
    void loadState();
  };
  useEffect(() => {
    void get<{ style: StyleV; versions: StyleVersion[] }>(`/api/studio/styles/${id}`).then((d) => {
      setData(d);
      if (d.style.body.pkg) setTab("package");
    });
  }, [id]);
  if (!data) return null;
  const s = data.style;
  const b = s.body;
  const applyTo = async (pid?: string) => {
    await flushSave();
    const r = await post<{ projectId: string }>(`/api/studio/styles/${s.id}`, { action: "apply", projectId: pid });
    await loadState();
    await openProject(r.projectId);
    setMainTab("edit");
    flash(pid ? `"${b.name}" is now this project's style. The director and auto-assemble follow it.` : `New project created with "${b.name}".`);
  };
  return (
    <div style={{ display: "grid", gridTemplateRows: "auto auto 1fr", minHeight: 0, height: "100%" }} data-testid="style-detail">
      <PanelHead
        title={
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {b.pkg && <Badge tone="accent">Package #{b.pkg.number}</Badge>}
            {b.name} <span style={{ color: "var(--tx3)" }}>v{s.currentVersion}</span>
          </span>
        }
      >
        <IconBtn
          icon={s.favorite ? "starFill" : "star"}
          label="Favourite"
          active={s.favorite}
          onClick={async () => {
            await patch(`/api/studio/styles/${s.id}`, { favorite: !s.favorite });
            void load();
          }}
        />
        <IconBtn
          icon="copy"
          label="Duplicate"
          onClick={async () => {
            await post(`/api/studio/styles/${s.id}`, { action: "duplicate" });
            flash("Duplicated");
            void loadState();
          }}
        />
        <IconBtn
          icon="archive"
          label={s.archived ? "Restore" : "Archive"}
          onClick={async () => {
            await patch(`/api/studio/styles/${s.id}`, { archived: !s.archived });
            void load();
          }}
        />
        {onClose && <IconBtn icon="close" label="Close" onClick={onClose} />}
      </PanelHead>
      <div style={{ padding: "8px 14px", display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--line)", alignItems: "center" }}>
        {projectId && (
          <Btn kind="primary" onClick={() => void applyTo(projectId)} data-testid="style-apply">
            Use in current project
          </Btn>
        )}
        <Btn onClick={() => void applyTo()}>New project with this style</Btn>
        <Copy text={b.masterPrompt} label="Copy master prompt" />
        <div style={{ flex: 1 }} />
        {(["overview", ...(b.pkg ? ["package"] : []), "versions", "edit"] as const).map((t) => (
          <button key={t} type="button" className={`st-tab ${tab === t ? "is-on" : ""}`} style={{ height: 26 }} onClick={() => setTab(t as typeof tab)}>
            {t === "overview" ? "Prompt" : t === "package" ? "Package" : t === "versions" ? `Versions (${data.versions.length})` : "Edit"}
          </button>
        ))}
      </div>
      <div className="st-scroll" style={{ padding: 14, minHeight: 0 }}>
        {tab === "overview" && (
          <div style={{ display: "grid", gap: 16 }}>
            <div style={{ color: "var(--tx2)", lineHeight: 1.6 }}>{b.description}</div>
            <dl className="st-kv">
              <dt>Category</dt>
              <dd>{b.category}</dd>
              <dt>Duration</dt>
              <dd>{b.recommendedDuration}s</dd>
              <dt>Aspect</dt>
              <dd>{b.recommendedAspect}</dd>
              <dt>Editing</dt>
              <dd>
                {b.editing.pacing}, average shot {b.editing.averageShotLength}s, {b.editing.transition.replace("_", " ")}
              </dd>
              <dt>Generators</dt>
              <dd>{b.compatibleGenerators.join(", ") || "–"}</dd>
              <dt>Tags</dt>
              <dd>{b.tags.join(", ") || "–"}</dd>
              <dt>Collections</dt>
              <dd>
                <CollectionPicker itemId={s.id} current={s.collections} kind="styles" onChange={() => void load()} />
              </dd>
            </dl>
            <Section title="Master prompt" copy={b.masterPrompt}>
              <div className="st-prose st-card" style={{ padding: 10 }}>
                {b.masterPrompt || "–"}
              </div>
            </Section>
            {!!b.shotInstructions.length && (
              <Section title="Shot-by-shot instructions">
                {b.shotInstructions.map((x, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, lineHeight: 1.5 }}>
                    <span className="st-mono" style={{ color: "var(--tx3)", width: 46, flex: "none" }}>
                      {x.duration}s
                    </span>
                    <span>
                      <b style={{ color: "var(--tx)" }}>{x.label}:</b> <span style={{ color: "var(--tx2)" }}>{x.instruction}</span>
                    </span>
                  </div>
                ))}
              </Section>
            )}
            {TEXT_FIELDS.filter((f) => !["description", "masterPrompt"].includes(f.key)).map((f) =>
              b[f.key] ? (
                <Section key={String(f.key)} title={f.label} copy={f.key === "negativePrompt" ? String(b[f.key]) : undefined}>
                  <div className="st-prose" style={{ color: "var(--tx2)" }}>
                    {String(b[f.key])}
                  </div>
                </Section>
              ) : null,
            )}
          </div>
        )}
        {tab === "package" && b.pkg && <PackageView p={b.pkg} />}
        {tab === "versions" && <Versions s={s} versions={data.versions} onChange={() => void load()} />}
        {tab === "edit" && (
          <EditStyle
            key={s.currentVersion}
            s={s}
            onSaved={() => {
              void load();
              setTab("overview");
            }}
          />
        )}
      </div>
    </div>
  );
}

function NewStyleModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [json, setJson] = useState("");
  const flash = useStudio((s) => s.flash);
  const create = async () => {
    try {
      let body: Partial<StyleBody> & { name: string } = { name: name.trim() };
      if (json.trim()) {
        const parsed = JSON.parse(json);
        body = { ...parsed, name: name.trim() || parsed.name || "Imported style" };
      }
      const r = await post<{ style: StyleV }>("/api/studio/styles", body);
      await useStudio.getState().loadState();
      useStudio.setState({ focusStyle: r.style.id });
      onClose();
    } catch (e) {
      flash(e instanceof SyntaxError ? "That JSON could not be read" : (e as Error).message, "error");
    }
  };
  return (
    <div className="st-modal-back" onClick={onClose}>
      <div className="st-modal" style={{ width: 560 }} onClick={(e) => e.stopPropagation()}>
        <PanelHead title="New style">
          <IconBtn icon="close" label="Close" onClick={onClose} />
        </PanelHead>
        <div style={{ padding: 14, display: "grid", gap: 10 }}>
          <input className="st-input" placeholder="Style name" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea className="st-input" rows={6} placeholder="Optional: paste a style package JSON to import it" value={json} onChange={(e) => setJson(e.target.value)} />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
            <Btn kind="ghost" onClick={onClose}>
              Cancel
            </Btn>
            <Btn kind="primary" disabled={!name.trim() && !json.trim()} onClick={() => void create()}>
              Create
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PromptVault() {
  const state = useStudio((s) => s.state);
  const focus = useStudio((s) => s.focusStyle);
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [fav, setFav] = useState(false);
  const [archived, setArchived] = useState(false);
  const [col, setCol] = useState("");
  const [creating, setCreating] = useState(false);
  const { hover, bind, clear } = useHover();
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) {
      setSel(focus);
      useStudio.setState({ focusStyle: null });
    }
  }, [focus]);
  const styles = useMemo(() => {
    let l = (state?.styles ?? []).filter((s) => (archived ? s.archived : !s.archived));
    if (fav) l = l.filter((s) => s.favorite);
    if (cat) l = l.filter((s) => s.body.category === cat);
    if (col) l = l.filter((s) => s.collections.includes(col));
    if (q) l = l.filter((s) => [s.body.name, s.body.category, s.body.description, ...s.body.tags].join(" ").toLowerCase().includes(q.toLowerCase()));
    return l;
  }, [state, q, cat, fav, archived, col]);
  const packages = styles.filter((s) => s.body.pkg).sort((a, b) => (a.body.pkg!.number ?? 0) - (b.body.pkg!.number ?? 0));
  const mine = styles.filter((s) => !s.body.pkg && !s.isTemplate);
  const templates = styles.filter((s) => !s.body.pkg && s.isTemplate);
  const cats = [...new Set((state?.styles ?? []).map((s) => s.body.category))].sort();
  const open = (id: string) => {
    clear();
    setSel(id);
  };
  const grid = (title: string, list: StyleV[], hint?: string) =>
    list.length ? (
      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
          <div className="st-label">{title}</div>
          {hint && <span style={{ color: "var(--tx3)", fontSize: 10.5 }}>{hint}</span>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: sel ? "1fr 1fr" : "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
          {list.map((s) => (
            <StyleCard key={s.id} s={s} onOpen={() => open(s.id)} bind={bind(s)} selected={sel === s.id} />
          ))}
        </div>
      </div>
    ) : null;
  return (
    <div style={{ display: "grid", gridTemplateColumns: sel ? "minmax(380px, 460px) 1fr" : "1fr", minHeight: 0, height: "100%" }} data-testid="prompt-vault">
      <div style={{ display: "grid", gridTemplateRows: "auto auto 1fr", minHeight: 0, borderRight: "1px solid var(--line)" }}>
        <PanelHead title="Prompt Vault">
          <Btn kind="primary" onClick={() => setCreating(true)}>
            New style
          </Btn>
        </PanelHead>
        <div style={{ padding: 10, display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--line)" }}>
          <input className="st-input" style={{ flex: 1, minWidth: 140 }} placeholder="Search styles, prompts, tags" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="st-input" style={{ width: 150 }} value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All categories</option>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select className="st-input" style={{ width: 150 }} value={col} onChange={(e) => setCol(e.target.value)}>
            <option value="">All collections</option>
            {(state?.collections ?? [])
              .filter((c) => c.kind === "styles" || c.kind === "general")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <IconBtn icon={fav ? "starFill" : "star"} label="Favourites only" active={fav} onClick={() => setFav(!fav)} />
          <IconBtn icon="archive" label="Show archived" active={archived} onClick={() => setArchived(!archived)} />
        </div>
        <div ref={scrollRef} className="st-scroll" style={{ padding: 12, display: "grid", gap: 18, alignContent: "start" }} onScroll={clear}>
          {grid("Style packages", packages, "Hover to preview, click to open. More packages slot in here as they arrive.")}
          {grid("My styles", mine)}
          {grid("Templates", templates)}
          {!styles.length && <Empty title="No styles match" />}
        </div>
      </div>
      {sel && <StyleDetail key={sel} id={sel} onClose={() => setSel(null)} />}
      {hover && <StyleHoverCard s={hover.s} x={hover.x} y={hover.y} />}
      {creating && <NewStyleModal onClose={() => setCreating(false)} />}
    </div>
  );
}
