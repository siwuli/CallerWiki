import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const graphRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(graphRoot, "..");
const assetsRoot = path.join(repoRoot, "assets");
const check = process.argv.includes("--check");
const manifestPath = path.join(graphRoot, "manifest.json");

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

async function bundle(options) {
  const result = await build({
    bundle: true,
    write: false,
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "none",
    charset: "utf8",
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
    ...options
  });
  return result.outputFiles[0].text.replace(/\r\n/g, "\n");
}

const packageJson = readJson(path.join(graphRoot, "package.json"));
const lock = readJson(path.join(graphRoot, "package-lock.json"));
const expected = {
  sigma: "4.1.4",
  graphology: "0.26.0",
  "graphology-layout-forceatlas2": "0.10.1",
  esbuild: "0.28.2"
};
for (const [name, version] of Object.entries(expected)) {
  const direct = packageJson.dependencies?.[name] ?? packageJson.devDependencies?.[name];
  const locked = lock.packages?.[`node_modules/${name}`]?.version;
  if (direct !== version || locked !== version) {
    throw new Error(`graph dependency pin mismatch for ${name}: manifest=${direct} lock=${locked} expected=${version}`);
  }
}

const [mainJs, workerJs] = await Promise.all([
  bundle({
    entryPoints: [path.join(graphRoot, "src", "main.js")],
    format: "esm",
    outfile: "assets/graph.js"
  }),
  bundle({
    entryPoints: [path.join(graphRoot, "src", "layout-worker.js")],
    format: "iife",
    outfile: "assets/graph-worker.js"
  })
]);
const graphCss = fs.readFileSync(path.join(graphRoot, "src", "graph.css"), "utf8").replace(/\r\n/g, "\n");

const assets = [
  { path: "assets/graph.js", bytes: Buffer.byteLength(mainJs), sha256: sha256(mainJs) },
  { path: "assets/graph-worker.js", bytes: Buffer.byteLength(workerJs), sha256: sha256(workerJs) },
  { path: "assets/graph.css", bytes: Buffer.byteLength(graphCss), sha256: sha256(graphCss) }
];

const packageRows = [];
for (const [key, entry] of Object.entries(lock.packages)) {
  if (!key.startsWith("node_modules/")) continue;
  if (key.includes("node_modules/@esbuild/")) continue;
  const pkgName = key.slice("node_modules/".length);
  packageRows.push({
    name: pkgName,
    version: entry.version,
    license: entry.license,
    resolved: entry.resolved,
    integrity: entry.integrity,
    scope: pkgName === "esbuild" ? "build-only" : "bundled-client"
  });
}
const versionFor = (name) => lock.packages[`node_modules/${name}`]?.version ?? null;
const manifest = {
  schema: 1,
  description: "CallerWiki Wiki browser graph self-hosted assets",
  sourceDirectory: "graph",
  build: "cd graph && npm ci --ignore-scripts && npm run build",
  packageRegistry: "https://registry.npmjs.org/",
  packages: packageRows,
  directPins: {
    sigma: versionFor("sigma"),
    graphology: versionFor("graphology"),
    "graphology-layout-forceatlas2": versionFor("graphology-layout-forceatlas2"),
    esbuild: versionFor("esbuild")
  },
  worker: {
    path: "assets/graph-worker.js",
    protocol: "postMessage JSON + transferable Float32Array",
    layout: "graphology-layout-forceatlas2",
    barnesHutOptimize: true,
    externalSameOrigin: true
  },
  assets
};
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
const output = [
  { path: path.join(assetsRoot, "graph.js"), text: mainJs },
  { path: path.join(assetsRoot, "graph-worker.js"), text: workerJs },
  { path: path.join(assetsRoot, "graph.css"), text: graphCss },
  { path: manifestPath, text: manifestText }
];

if (check) {
  const diffs = [];
  for (const item of output) {
    const existing = fs.existsSync(item.path) ? fs.readFileSync(item.path, "utf8").replace(/\r\n/g, "\n") : null;
    if (existing !== item.text) diffs.push(path.relative(repoRoot, item.path));
  }
  if (diffs.length > 0) {
    process.stderr.write(`graph assets are out of date: ${diffs.join(", ")}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write("graph assets are reproducible and up to date\n");
  }
} else {
  for (const item of output) {
    fs.mkdirSync(path.dirname(item.path), { recursive: true });
    fs.writeFileSync(item.path, item.text, "utf8");
  }
  for (const asset of assets) {
    process.stdout.write(`${asset.path}: ${asset.bytes} bytes sha256=${asset.sha256}\n`);
  }
}
