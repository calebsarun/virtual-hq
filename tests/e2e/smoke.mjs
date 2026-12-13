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

// Exterior wall collision: sprint east down the corridor for a long time.
await teleport(0, 0, -Math.PI / 2); // yaw -90° faces east
await page.waitForTimeout(300);
await page.keyboard.down("Shift");
await holdUntil("w", () => window.__VHQ__.player.x > 38 && window.__VHQ__.player.speed < 0.05, null, 40000);
await page.keyboard.up("Shift");
p = await P();
check("exterior wall stops the player", p.x < 40 && p.x > 38, `x=${p.x.toFixed(2)}`);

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

// Click-to-travel: click the centre of the screen (the corridor, centre of the building).
const before = await P();
await page.mouse.click(720, 450);
await page.waitForTimeout(500);
const after = await P();
check("clicking the map moves the character", Math.hypot(after.x - before.x, after.z - before.z) > 0.5 || (await S()).panel !== null, `${before.x.toFixed(1)},${before.z.toFixed(1)} -> ${after.x.toFixed(1)},${after.z.toFixed(1)}`);
await page.keyboard.press("Escape");

// 2D directory travel (works without using the 3D world).
await page.keyboard.press("2");
await page.keyboard.press("j");
await page.waitForTimeout(300);
await page.screenshot({ path: `${shots}/06-directory.png` });
await page.getByRole("button", { name: "Scriptwriter" }).click();
await page.waitForTimeout(1500);
s = await S();
check("directory travels to a workstation", s.dept === "content-studio" && s.target === "content.scriptwriter", JSON.stringify(s));
await page.screenshot({ path: `${shots}/07-third-person-desk.png` });
await page.keyboard.press("e");
await page.waitForTimeout(500);
check("E opens the workstation panel", (await S()).panel?.type === "workstation");
await page.screenshot({ path: `${shots}/08-workstation-panel.png` });
await page.keyboard.press("Escape");

// Settings panel and graphics switch.
await page.getByRole("button", { name: "Settings" }).first().click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Simplified/ }).click();
await page.waitForTimeout(2500);
check("simplified graphics mode renders", await page.isVisible("canvas"));
await page.screenshot({ path: `${shots}/09-settings-simplified.png` });

const health = await page.evaluate(() => fetch("/api/health").then((r) => r.json()));
check("health API responds honestly", health.status === "ok" && health.services.ai === "not_configured");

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
