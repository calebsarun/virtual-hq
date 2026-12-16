// Browser test of the Cinematic Studio with real video files.
// Run after tests/integration/studio-api.mjs (it reuses that server and its media):
//   node tests/e2e/studio.mjs http://localhost:3100 screenshots/studio /path/to/testmedia
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const base = process.argv[2] ?? "http://localhost:3100";
const shots = process.argv[3] ?? "screenshots/studio";
const MEDIA = process.argv[4] ?? "/home/claude/testmedia";
fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 960 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
};
const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
const tc = () => page.locator('[data-testid="timecode"]').innerText();
const clipCount = () => page.locator('[data-testid="timeline"] [data-clip]').count();

// fresh project so the test controls what is on the timeline
await page.goto(base + "/studio");
await page.waitForSelector('[data-testid="studio"]', { timeout: 30000 });
await page.click('[data-section="projects:all"]');
await page.click('[data-testid="new-project"]');
const NAME = `Browser test ${Date.now() % 100000}`;
await page.fill('[data-testid="new-project-name"]', NAME);
await page.keyboard.press("Enter");
await page.waitForFunction((n) => document.querySelector('[data-testid="project-name"]')?.textContent === n, NAME);
check("new project opens in the editor", true);

// upload a real file through the dialog
await page.click('[data-section="media:footage"]');
await page.click('[data-testid="library-upload"]');
await page.setInputFiles('[data-testid="upload-input"]', path.join(MEDIA, "echo-hereweare.mp4"));
const startBtn = page.locator('[data-testid="upload-start"]');
check("upload is blocked until rights are confirmed", await startBtn.isDisabled());
await page.check('[data-testid="rights"]');
await startBtn.click();
await page.waitForSelector('.st-modal', { state: "detached", timeout: 60000 });
const row = page.locator(".st-row[data-asset]", { hasText: "echo-hereweare" }).first();
await row.waitFor({ timeout: 30000 });
// the newest file is listed first; wait until it has finished processing
await page.waitForFunction(() => [...document.querySelectorAll(".st-row[data-asset]")].find((r) => r.textContent.includes("echo-hereweare"))?.getAttribute("draggable") === "true", null, { timeout: 120000 });
check("uploaded clip processed and draggable", true);

// drag two clips from the media pool onto V1
const lane = page.locator('[data-track="V1"]');
const box = await lane.boundingBox();
await row.dragTo(lane, { targetPosition: { x: 5, y: box.height / 2 } });
await page.waitForFunction(() => document.querySelectorAll('[data-testid="timeline"] [data-clip]').length >= 1, null, { timeout: 8000 }).catch(async () => {
  console.log("drop did not land; toast:", await page.locator('[data-testid="toast"]').allInnerTexts());
  await shot("debug-drop");
  process.exit(1);
});
const bunnyRow = page.locator(".st-row[data-asset]", { hasText: "big_buck_bunny" }).first();
await bunnyRow.dragTo(lane, { targetPosition: { x: Math.min(box.width - 10, 8 * 60 + 20), y: box.height / 2 } });
await page.waitForFunction(() => document.querySelectorAll('[data-testid="timeline"] [data-clip]').length >= 2);
check("clips dropped on the timeline", (await clipCount()) >= 2, `${await clipCount()} clips`);
await page.waitForSelector('[data-testid="saved"]', { timeout: 10000 });
check("autosaved", true);

// play: the monitor's video element must actually advance through the real file
await page.keyboard.press("Home");
await page.click('[data-testid="play"]');
await page.waitForTimeout(2500);
await page.click('[data-testid="play"]');
const t1 = await tc();
const vt = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-testid="program-frame"] video')].map((v) => v.currentTime)));
const decoded = await page.evaluate(() => [...document.querySelectorAll('[data-testid="program-frame"] video')].some((v) => v.videoWidth > 0 && v.readyState >= 2));
check("playback advances the timecode", t1 !== "00:00:00:00", t1);
check("monitor decodes real frames from the proxy", decoded && vt > 0.5, `video time ${vt.toFixed(2)}s`);
await shot("01-editor-playing");

// split at playhead, undo, redo
const before = await clipCount();
await page.keyboard.press("s");
await page.waitForTimeout(200);
check("split at the playhead adds a clip", (await clipCount()) === before + 1);
await page.keyboard.press("Control+z");
await page.waitForTimeout(200);
check("undo removes the split", (await clipCount()) === before);
await page.keyboard.press("Control+Shift+z");
await page.waitForTimeout(200);
check("redo restores it", (await clipCount()) === before + 1);

// trim the first clip's end by dragging its edge
const first = page.locator('[data-track="V1"] [data-clip]').first();
const fb = await first.boundingBox();
await page.mouse.move(fb.x + fb.width - 2, fb.y + fb.height / 2);
await page.mouse.down();
await page.mouse.move(fb.x + fb.width - 40, fb.y + fb.height / 2, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(300);
const fb2 = await page.locator('[data-track="V1"] [data-clip]').first().boundingBox();
check("dragging a clip edge trims it", fb2.width < fb.width - 20, `${fb.width.toFixed(0)} → ${fb2.width.toFixed(0)}px`);

// close the gap the trim left, then add a transition and a title through the UI
await page.click('button[title="Close gaps on the main video track"]');
await page.waitForTimeout(300);
await page.locator('[data-testid="add-transition"]').first().click();
check("cross dissolve added between clips", (await page.locator(".tl-tr").count()) >= 1);
await page.keyboard.press("Home");
await page.click('[data-testid="add-title"]');
await page.fill('[data-testid="text-input"]', "Studio browser test");
await page.waitForTimeout(300);
const titleShown = await page.locator(".mon-text", { hasText: "Studio browser test" }).count();
check("title appears on the program monitor", titleShown > 0);
await page.click('[data-testid="panel-director"]');
await shot("02-editor-title-transition");

// before/after compare and aspect switch
await page.selectOption('select[title="Compare"]', "split");
await page.waitForTimeout(400);
check("before/after split shows", (await page.locator("text=BEFORE (ungraded)").count()) === 1);
await page.selectOption('select[title="Compare"]', "off");
await page.selectOption('[data-testid="aspect"]', "16:9");
await page.waitForTimeout(300);
const fr = await page.locator('[data-testid="program-frame"]').boundingBox();
check("aspect switch reshapes the frame", fr.width > fr.height, `${fr.width.toFixed(0)}x${fr.height.toFixed(0)}`);
await page.selectOption('[data-testid="aspect"]', "9:16");

// Prompt Vault: package #1 hover card, then click opens the package
await page.click('[data-tab="styles"]');
const card = page.locator('[data-testid="package-red-type-desk-edit"]');
await card.waitFor();
await card.hover();
await page.waitForSelector('[data-testid="style-hover"]');
check("hovering package #1 shows its preview card", (await page.locator('[data-testid="style-hover"]').innerText()).includes("House rules"));
await shot("03-prompt-vault-hover");
await card.click();
await page.waitForSelector('[data-testid="style-detail"]');
check("clicking opens the full package", (await page.locator("text=AI plates").count()) > 0 && (await page.locator("text=Style anchor").count()) > 0);
await shot("04-package-detail");
await page.click('[data-testid="style-apply"]');
await page.waitForFunction(() => document.querySelector('[data-testid="style-chip"]')?.textContent?.includes("Red Type Desk Edit"));
check("package applied to the project (style chip in the top bar)", true);
await page.locator('[data-testid="style-chip"]').hover();
await page.waitForSelector('[data-testid="style-hover"]');
check("style chip in the editor shows the package on hover", true);
await shot("05-editor-style-chip-hover");

// Reference Vault
await page.click('[data-tab="references"]');
await page.waitForSelector('[data-testid="reference-vault"]');
await page.locator("[data-ref]").first().click();
await page.waitForSelector('[data-testid="asset-detail"]');
await page.click('button.st-tab:has-text("Measured")');
check("reference shows measured shots and pacing", (await page.locator("text=Shots detected").count()) === 1);
await page.click('button.st-tab:has-text("What the AI saw")');
await page.waitForTimeout(500);
check("sampled frames are visible", (await page.locator('[data-testid="asset-detail"] img').count()) > 3);
await shot("06-reference-vault");

// Export from the UI and watch the finished file
await page.click('[data-tab="export"]');
await page.click('[data-profile="web"]');
await page.click('[data-testid="export-start"]');
await page.waitForSelector('[data-testid="export-download"]', { timeout: 300000 });
check("export finished and offers a download", true);
await page.locator("text=Watch final render").first().click();
await page.waitForFunction(() => { const v = document.querySelector('[data-testid="export-preview"]'); return v && v.readyState >= 2 && v.videoWidth > 0; }, null, { timeout: 30000 });
const dims = await page.evaluate(() => { const v = document.querySelector('[data-testid="export-preview"]'); return `${v.videoWidth}x${v.videoHeight} ${v.duration.toFixed(1)}s`; });
check("final render plays in the browser", true, dims);
await shot("07-export-center");

// Queue and team
await page.click('[data-tab="queue"]');
await page.waitForSelector("[data-job]");
check("queue lists real jobs", (await page.locator("[data-job]").count()) > 3);
await shot("08-queue");
await page.click('[data-tab="team"]');
await page.waitForSelector("[data-agent]");
check("8 agents shown", (await page.locator("[data-agent]").count()) === 8);
await shot("09-team");

// reopen: the project comes back where it was left
await page.click('[data-tab="edit"]');
await page.waitForTimeout(2000);
await page.reload();
await page.waitForSelector('[data-testid="studio"]');
await page.waitForFunction((n) => document.querySelector('[data-testid="project-name"]')?.textContent === n, NAME);
check("reload reopens the same project", true);
check("timeline survived the reload", (await clipCount()) >= 3, `${await clipCount()} clips`);

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL STUDIO BROWSER CHECKS PASSED");
process.exit(failures ? 1 : 0);
