// Browser smoke test: drives the real app in Chrome (software WebGL) and checks
// movement, collision, camera modes, interaction and 2D navigation.
// Usage: node tests/e2e/smoke.mjs [baseUrl] [screenshotDir]
import { chromium } from "playwright";
import fs from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const shots = process.argv[3] ?? "screenshots";
fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
};
const P = () => page.evaluate(() => ({ ...window.__VHQ__.player }));
const S = () => page.evaluate(() => { const s = window.__VHQ__.world.getState(); return { mode: s.cameraMode, dept: s.currentDepartmentId, target: s.targetId, panel: s.panel }; });
const hold = async (key, ms) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); };
// Holds a key until a condition on the player/world state is true (frame-rate independent).
const holdUntil = async (key, fn, arg, timeout = 20000) => {
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 50 });
  } catch {}
  await page.keyboard.up(key);
};
const teleport = (x, z, yaw = 0) => page.evaluate(([x, z, yaw]) => window.__VHQ__.world.getState().requestTeleport(x, z, yaw), [x, z, yaw]);

// Software WebGL is slow; run the mechanics checks in Simplified graphics and take
// the full-quality screenshots at the end.
await page.addInitScript(() => {
  if (!sessionStorage.getItem("vhq.e2e")) {
    sessionStorage.setItem("vhq.e2e", "1");
    localStorage.setItem("vhq.noAutoQuality", "1");
    localStorage.setItem("vhq.settings.v1", JSON.stringify({ state: { graphics: "performance" }, version: 0 }));
  }
});
// Passcode gate (set E2E_PASSCODE when the server has HQ_PASSCODE).
if (process.env.E2E_PASSCODE) {
  const anon = await fetch(`${base}/api/fiber`);
  check("data API refuses visitors without the passcode", anon.status === 401, `status ${anon.status}`);
  await page.goto(base, { waitUntil: "load" });
  check("redirects to the login screen", page.url().endsWith("/login"), page.url());
  await page.getByLabel("Passcode").fill("wrong-code");
  await page.getByRole("button", { name: "Enter HQ" }).click();
  await page.getByText("Wrong passcode").waitFor({ timeout: 5000 }).catch(() => {});
  check("rejects a wrong passcode", await page.getByText("Wrong passcode").isVisible());
  await page.getByLabel("Passcode").fill(process.env.E2E_PASSCODE);
  await page.getByRole("button", { name: "Enter HQ" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 10000 });
  errors.length = 0; // the wrong-passcode 401 is expected
}
await page.goto(base, { waitUntil: "load" });
await page.waitForSelector("canvas", { timeout: 30000 });
await page.waitForFunction(() => !!window.__VHQ__);
await page.waitForTimeout(5000);
await page.screenshot({ path: `${shots}/01-third-person-spawn.png` });

const s0 = await S();
check("starts in third person in the corridor", s0.mode === "third" && s0.dept === null, JSON.stringify(s0));

// Walk north through the Executive Command Center door.
await page.mouse.move(720, 450);
await holdUntil("w", () => window.__VHQ__.world.getState().currentDepartmentId === "executive");
await page.waitForTimeout(300);
let s = await S(); let p = await P();
check("walks through the door into the Executive Command Center", s.dept === "executive", `z=${p.z.toFixed(2)}`);
const loc = await page.textContent('[data-testid="current-location"]');
check("top bar shows the current department", loc?.includes("Executive Command Center"), loc);

// Keep walking: the main console must block the way (collision with furniture).
await holdUntil("w", () => window.__VHQ__.player.speed < 0.05 && window.__VHQ__.player.z < -10, null, 15000);
p = await P(); s = await S();
check("command console blocks movement", p.z > -13.15 && p.z < -12.5, `z=${p.z.toFixed(2)}`);
check("command console is targeted when in front of it", s.target === "executive.command-console", String(s.target));
await page.waitForTimeout(400);
await page.screenshot({ path: `${shots}/02-command-console-prompt.png` });
check("interaction prompt visible", await page.isVisible('[data-testid="interaction-prompt"]'));

await page.keyboard.press("e");
await page.waitForTimeout(400);
s = await S();
check("E opens the Command Center panel", s.panel?.type === "command-center", JSON.stringify(s.panel));
await page.waitForTimeout(600);
await page.screenshot({ path: `${shots}/03-command-center-panel.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
check("Esc closes the panel", (await S()).panel === null);

// Exterior wall collision: sprint west down the corridor (the east end is the entrance).
await teleport(0, 0, Math.PI / 2); // yaw 90° faces west
await page.waitForTimeout(300);
await page.keyboard.down("Shift");
await holdUntil("w", () => window.__VHQ__.player.x < -38 && window.__VHQ__.player.speed < 0.05, null, 40000);
await page.keyboard.up("Shift");
p = await P();
check("exterior wall stops the player", p.x > -40 && p.x < -38, `x=${p.x.toFixed(2)}`);

// Glass wall collision from the corridor.
await teleport(-32, -1.5, 0);
await page.waitForTimeout(300);
await holdUntil("w", () => window.__VHQ__.player.speed < 0.05 && window.__VHQ__.player.z < -2.5, null, 10000);
p = await P();
check("glass wall stops the player", p.z > -4, `z=${p.z.toFixed(2)}`);

// Jump.
await page.keyboard.down("Space");
await page.waitForTimeout(150);
p = await P();
await page.keyboard.up("Space");
check("space jumps", p.y > 0.2, `y=${p.y.toFixed(2)}`);
await page.waitForTimeout(800);

// First person.
await page.keyboard.press("1");
await teleport(-25.5, -11, 0);
await page.waitForTimeout(1500);
check("1 switches to first person", (await S()).mode === "first");
await page.screenshot({ path: `${shots}/04-first-person-content-studio.png` });

// Bird's-eye.
await page.keyboard.press("3");
await page.waitForTimeout(1800);
check("3 switches to bird's-eye", (await S()).mode === "bird");
await page.screenshot({ path: `${shots}/05-birds-eye.png` });

// Click-to-move: click the centre of the map; the character walks there (no teleport).
const before = await P();
await page.mouse.click(720, 450);
await page.waitForTimeout(300);
const navStarted = await page.evaluate(() => !!window.__VHQ__.world.getState().navGoal);
check("clicking the map starts a walk", navStarted);
await page.waitForTimeout(1500);
const mid = await P();
check("character is walking (not teleported)", mid.speed > 0.5 && Math.hypot(mid.x - before.x, mid.z - before.z) < 25, `speed=${mid.speed.toFixed(2)}`);
await page.waitForFunction(() => window.__VHQ__.world.getState().navGoal === null, null, { timeout: 120000 }).catch(() => {});
const after = await P();
check("character arrives at the clicked spot", Math.hypot(after.x - 0, after.z - -3) < 1.5, `${after.x.toFixed(1)},${after.z.toFixed(1)}`);
await page.screenshot({ path: `${shots}/05b-birds-eye-after-walk.png` });
await page.keyboard.press("Escape");

// 2D directory travel (works without using the 3D world).
await page.keyboard.press("2");
await page.keyboard.press("j");
await page.waitForTimeout(300);
await page.screenshot({ path: `${shots}/06-directory.png` });
await page.getByRole("button", { name: "Places" }).click();
await page.getByRole("button", { name: "Scriptwriter" }).click();
await page.waitForTimeout(1000);
const walking = await P();
check("directory 'go' walks there", walking.speed > 0.5, `speed=${walking.speed.toFixed(2)}`);
await page.waitForFunction(() => window.__VHQ__.world.getState().targetId === "content.scriptwriter" && window.__VHQ__.player.speed < 0.05, null, { timeout: 120000 }).catch(() => {});
s = await S();
check("directory travels to a workstation", s.dept === "content-studio" && s.target === "content.scriptwriter", JSON.stringify(s));
await page.screenshot({ path: `${shots}/07-third-person-desk.png` });
await page.keyboard.press("e");
await page.waitForTimeout(500);
check("E opens the workstation panel", (await S()).panel?.type === "workstation");
await page.screenshot({ path: `${shots}/08-workstation-panel.png` });
await page.keyboard.press("Escape");

// Clicking an object walks over and opens it on arrival.
await page.evaluate(() => window.__VHQ__.walkToInteract("content.analytics"));
await page.waitForFunction(() => window.__VHQ__.world.getState().panel?.type === "workstation", null, { timeout: 60000 }).catch(() => {});
s = await S();
check("clicking a desk walks there and opens it", s.panel?.type === "workstation" && s.panel.id === "content.analytics" && s.target === null, JSON.stringify(s.panel));
await page.screenshot({ path: `${shots}/08b-walked-to-desk.png` });
await page.keyboard.press("Escape");

// Fiber warehouse: live data from the business's dashboard feed.
const fiber = await page.evaluate(() => window.__VHQ__.fiber.getState().result);
check("fiber feed connected", fiber.status === "connected", fiber.status === "error" ? fiber.error : fiber.status);
await page.evaluate(() => window.__VHQ__.walkToInteract("fiber.overview"));
await page.waitForFunction(() => window.__VHQ__.world.getState().panel?.type === "fiber", null, { timeout: 120000 }).catch(() => {});
s = await S();
check("walks from the HQ to the Fiber Warehouse and opens the overview", s.panel?.type === "fiber" && s.panel.ref === "fiber:overview", JSON.stringify(s.panel));
await page.waitForTimeout(500);
await page.screenshot({ path: `${shots}/13-fiber-overview.png` });
if (fiber.status === "connected") {
  const people = await page.locator('[data-testid="panel"]').innerText();
  check("overview shows the feed's own head count", people.includes(fiber.data.summary.people.toLocaleString("en-US")));
}
await page.keyboard.press("Escape");
await teleport(80, -2, 0);
await page.waitForTimeout(3000);
await page.screenshot({ path: `${shots}/14-fiber-pipeline.png` });
await page.keyboard.press("3");
await page.waitForTimeout(2500);
await page.screenshot({ path: `${shots}/15-fiber-birds-eye.png` });
await page.keyboard.press("2");
await page.evaluate(() => window.__VHQ__.world.getState().openPanel({ type: "fiber", ref: "fiber:stage:applied", wsId: "fiber.stage.applied" }));
await page.waitForTimeout(300);
await page.screenshot({ path: `${shots}/16-fiber-stage-panel.png` });
await page.keyboard.press("Escape");

// Real people as characters (digital twin of the roster).
if (fiber.status === "connected") {
  const d = fiber.data;
  const ids = new Set([...d.people.map((p) => String(p.id)), ...d.leaders.map((l) => String(l.id))]);
  const tw = await page.evaluate(() => {
    const st = window.__VHQ__.fiber.getState();
    return { n: st.roster.length, keys: st.roster.map((e) => e.key), names: Object.fromEntries(st.roster.map((e) => [e.key, e.name])), mgr: st.roster.filter((e) => e.managerKey).map((e) => [e.sourceId, e.managerKey]), drawn: window.__VHQ__.npcCount() };
  });
  check("every person in the data has exactly one character", tw.n === ids.size && new Set(tw.keys).size === tw.n && tw.drawn === tw.n, `roster ${tw.n}, drawn ${tw.drawn}, source ${ids.size}`);
  const namesOk = d.people.every((p) => tw.names[`fiber:${p.id}`] === p.name) && d.leaders.every((l) => tw.names[`fiber:${l.id}`] === l.name);
  check("names match the source data", namesOk);
  const mgrOk = tw.mgr.every(([id, mk]) => {
    const p = d.people.find((x) => String(x.id) === id);
    return p && `fiber:${p.upline_id}` === mk;
  });
  check("reporting lines match the source's upline links", mgrOk, `${tw.mgr.length} links`);

  // Directory → search → Locate.
  const target = d.people.find((p) => p.stage === "applied") ?? d.people[0];
  await page.keyboard.press("j");
  await page.getByTestId("people-search").fill(target.name);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${shots}/17-people-directory.png` });
  await page.getByRole("button", { name: `Locate ${target.name}` }).first().click();
  await page.waitForTimeout(1500);
  const loc = await page.evaluate(() => ({ mode: window.__VHQ__.world.getState().cameraMode, hl: window.__VHQ__.fiber.getState().highlight?.key }));
  check("Locate flies to the person and highlights them", loc.mode === "bird" && loc.hl === `fiber:${target.id}`, JSON.stringify(loc));
  await page.screenshot({ path: `${shots}/18-locate.png` });

  // Walk up to them: the profile opens on arrival.
  await page.evaluate((k) => window.__VHQ__.walkToPerson(k), `fiber:${target.id}`);
  await page.waitForFunction(() => window.__VHQ__.world.getState().panel?.type === "person", null, { timeout: 90000 }).catch(() => {});
  s = await S();
  check("walking up to a person opens their profile", s.panel?.type === "person" && s.panel.key === `fiber:${target.id}`, JSON.stringify(s.panel));
  const prof = await page.getByTestId("person-name").innerText().catch(() => "");
  check("profile shows their real name", prof === target.name, prof);
  await page.screenshot({ path: `${shots}/19-person-profile.png` });
  await page.keyboard.press("Escape");
}

// Settings panel and graphics quality.
await page.getByRole("button", { name: "Settings" }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Balanced/ }).click();
await page.keyboard.press("Escape");
await teleport(0, -0.5, 0);
await page.waitForTimeout(6000);
check("balanced graphics mode renders", await page.isVisible("canvas"));
await page.screenshot({ path: `${shots}/10-balanced-spawn.png` });
await teleport(-25.5, -1, 0);
await page.waitForTimeout(4000);
await page.screenshot({ path: `${shots}/11-balanced-content-studio.png` });
await page.keyboard.press("1");
await teleport(0, -6, 0);
await page.waitForTimeout(4000);
await page.screenshot({ path: `${shots}/12-balanced-first-person-command.png` });
await page.keyboard.press("2");
await teleport(80, -2, 0);
await page.waitForTimeout(5000);
await page.screenshot({ path: `${shots}/20-balanced-warehouse.png` });
await page.keyboard.press("3");
await page.waitForTimeout(4000);
await page.screenshot({ path: `${shots}/21-balanced-warehouse-map.png` });
await page.keyboard.press("2");

const health = await page.evaluate(() => fetch("/api/health").then((r) => r.json()));
check("health API responds honestly", health.status === "ok" && health.services.ai === "not_configured", JSON.stringify(health.services));

// Installable as a desktop app (Chrome's own installability check).
const cdp = await page.context().newCDPSession(page);
const inst = await cdp.send("Page.getInstallabilityErrors");
// Playwright pages are incognito, which Chrome never installs from; any other error is real.
const instErrors = inst.installabilityErrors.filter((e) => e.errorId !== "in-incognito");
check("installable as an app", instErrors.length === 0, JSON.stringify(instErrors));

const relevant = errors.filter((e) => !/pointer ?lock/i.test(e));
check("no console errors", relevant.length === 0, relevant.slice(0, 3).join(" | "));

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
