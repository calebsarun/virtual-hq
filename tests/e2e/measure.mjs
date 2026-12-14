import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const q = process.argv[2] ?? "balanced";
await p.addInitScript((q) => { localStorage.setItem("vhq.noAutoQuality", "1"); localStorage.setItem("vhq.settings.v1", JSON.stringify({ state: { graphics: q }, version: 0 })); }, q);
await p.goto("http://localhost:3000/login"); await p.getByLabel("Passcode").fill("test-pass-123"); await p.getByRole("button",{name:"Enter HQ"}).click();
await p.waitForURL(u=>!u.pathname.startsWith("/login")); await p.waitForFunction(()=>!!window.__VHQ__); await p.waitForTimeout(6000);
for (const [name, x, z, mode] of [["hq",0,-0.5,"2"],["warehouse",80,-2,"2"],["bird",80,-2,"3"]]) {
  await p.evaluate(([x,z])=>window.__VHQ__.world.getState().requestTeleport(x,z,0),[x,z]); await p.keyboard.press(mode); await p.waitForTimeout(3000);
  const fps = await p.evaluate(()=>new Promise(r=>{let n=0;const t0=performance.now();const f=()=>{n++; if(performance.now()-t0<3000) requestAnimationFrame(f); else r(n/3)}; requestAnimationFrame(f)}));
  console.log(name, JSON.stringify(await p.evaluate(()=>window.__VHQ__.stats())), "fps", fps.toFixed(1)); if (process.env.MESHES) console.log(JSON.stringify(await p.evaluate(()=>window.__VHQ__.meshes())));
}
await b.close();
