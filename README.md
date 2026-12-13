# Virtual HQ

A 3D operating system for running AI-powered businesses. Walk through your headquarters,
visit departments, and (in later phases) talk to and assign work to specialised AI agents.

**Current phase: 1 — a navigable 3D headquarters.** See [docs/STATUS.md](docs/STATUS.md) for
exactly what works, [docs/ROADMAP.md](docs/ROADMAP.md) for what's next, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it's built.

![Third person](docs/screenshots/third-person.png)
![Bird's-eye](docs/screenshots/birds-eye.png)

## Run it

Requires Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:3000
```

Production build: `npm run build && npm start`.

## Install as a desktop app

- **Chrome / Edge:** open the site, then click the install icon at the right end of the address bar (or Settings → Install Virtual HQ inside the app).
- **Safari (Mac):** File → Add to Dock.

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrows | Move |
| Shift | Sprint |
| Space | Jump |
| Mouse | Look (click the view first in first-person; drag in third-person) |
| E / Enter | Use the highlighted workstation |
| 1 / 2 / 3 | First person / third person / bird's-eye |
| V | Cycle cameras |
| M | World map (bird's-eye) |
| C | Command Center |
| J | Departments directory |
| ? | Controls |
| Esc | Close panel / release the mouse |

## Tests

```bash
npm test                                   # unit tests (Vitest)
npm run build && npm start &               # then, in another shell:
npx playwright install chromium            # once, if Chrome isn't installed
CHROME_PATH=$(which google-chrome) node tests/e2e/smoke.mjs http://localhost:3000
```
