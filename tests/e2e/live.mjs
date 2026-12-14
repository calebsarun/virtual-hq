// Browser check for the live layer: activity feed, sale celebration and floor map.
// Usage: E2E_PASSCODE=... node tests/e2e/live.mjs [baseUrl] [screenshotDir]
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

await page.goto(base + "/login");
await page.getByLabel("Passcode").fill(process.env.E2E_PASSCODE);
await page.getByRole("button", { name: "Enter HQ" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 10000 });
await page.evaluate(() => localStorage.setItem("vhq.noAutoQuality", "1"));
await page.waitForFunction(() => window.__VHQ__?.fiber.getState().roster.length > 0, null, { timeout: 30000 });
await page.waitForTimeout(3000);

check("floor map shows", await page.getByTestId("minimap").isVisible());
check("live activity button shows", await page.getByTestId("live-feed-toggle").isVisible());

// Walk into the warehouse, then simulate the next feed read containing a new sale.
await page.evaluate(() => window.__VHQ__.world.getState().requestTeleport(80, 4, 0));
await page.waitForTimeout(1500);
const who = await page.evaluate(async () => {
  const st = window.__VHQ__.fiber.getState();
  const data = structuredClone(st.result.data);
  const rep = data.people.find((p) => p.role === "rep" && st.rosterByKey.has(`fiber:${p.id}`)) ?? data.people[0];
  data.sales.unshift({ id: "e2e-sale", date: new Date().toISOString().slice(0, 10), rep: rep.name, rep_id: rep.id, status: "pending" });
  const real = window.fetch;
  window.fetch = async (u, o) => (String(u).includes("/api/fiber") ? new Response(JSON.stringify({ ...st.result, data }), { status: 200 }) : real(u, o));
  await st.refresh();
  window.fetch = real;
  const s = window.__VHQ__.fiber.getState();
  return { name: rep.name, key: `fiber:${rep.id}`, top: s.activity[0], celebrating: Object.keys(s.celebrate), unseen: s.unseen };
});
check("new sale appears at the top of the feed", who.top?.kind === "sale" && who.top.text.includes(who.name), JSON.stringify(who.top));
check("the rep who sold celebrates", who.celebrating.includes(who.key), who.celebrating.join(","));
check("unseen count goes up", who.unseen >= 1, String(who.unseen));
// Look at them from above.
await page.evaluate((k) => { const s = window.__VHQ__.fiber.getState(); const p = s.rosterByKey.get(k).home; window.__VHQ__.world.getState().requestTeleport(p.x, p.z + 4, 0); }, who.key);
await page.keyboard.press("Digit2");
await page.waitForTimeout(2500);
await page.getByTestId("live-feed-toggle").click();
await page.waitForTimeout(500);
check("feed lists the sale", await page.getByText(`${who.name} logged a sale`).first().isVisible());
await page.screenshot({ path: `${shots}/30-live-sale.png` });

// Clicking the map floor sets a walk destination.
const before = await page.evaluate(() => window.__VHQ__.world.getState().navGoal?.seq ?? 0);
const box = await page.getByTestId("minimap").boundingBox();
await page.mouse.click(box.x + 20, box.y + box.height - 20);
await page.waitForTimeout(300);
const after = await page.evaluate(() => window.__VHQ__.world.getState().navGoal?.seq ?? 0);
const panel = await page.evaluate(() => window.__VHQ__.world.getState().panel?.type ?? null);
check("clicking the map walks there or opens a person", after > before || panel === "person", `${before}->${after} ${panel}`);
await page.keyboard.press("Escape");
await page.keyboard.press("Digit3");
await page.waitForTimeout(2500);
await page.screenshot({ path: `${shots}/31-map-bird.png` });

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
