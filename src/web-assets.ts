import fs from "node:fs";
import { fileURLToPath } from "node:url";

function readAsset(relative: string): string {
  return fs.readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");
}

export const APP_CSS = readAsset("../assets/app.css");
export const APP_JS = readAsset("../assets/app.js");
export const GRAPH_CSS = readAsset("../assets/graph.css");
export const GRAPH_JS = readAsset("../assets/graph.js");
export const GRAPH_WORKER_JS = readAsset("../assets/graph-worker.js");
export const VERIFY_CSS = readAsset("../assets/verify.css");
export const VERIFY_JS = readAsset("../assets/verify.js");
