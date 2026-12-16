import "server-only";
import { registerAi } from "./ai";
import { ensureDirs } from "./config";
import { getDb } from "./db";
import { registerDirector } from "./director";
import { startWorker } from "./jobs";
import { registerPipeline } from "./pipeline";
import { ensureSeed } from "./repo";

let ready = false;
/** Open the database, seed the vault, register job handlers and start the background worker. */
export function studio() {
  if (ready) return;
  ensureDirs();
  getDb();
  ensureSeed();
  registerPipeline();
  registerAi();
  registerDirector();
  startWorker();
  ready = true;
}
