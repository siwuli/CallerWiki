import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkPublicEdgePolicy } from "../scripts/check-public-edge-policy.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relative: string): string {
  return fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/\r\n/g, "\n");
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

test("graph assets: lock, manifest, pins and byte-identical committed bundles", () => {
  const graphPackage = JSON.parse(read("graph/package.json"));
  const lock = JSON.parse(read("graph/package-lock.json"));
  const manifest = JSON.parse(read("graph/manifest.json"));
  assert.equal(graphPackage.private, true);
  assert.equal(lock.lockfileVersion, 3);
  assert.deepEqual(graphPackage.dependencies, {
    graphology: "0.26.0",
    "graphology-layout-forceatlas2": "0.10.1",
    sigma: "4.1.4"
  });
  assert.deepEqual(graphPackage.devDependencies, { esbuild: "0.28.2" });
  for (const [name, version] of Object.entries(manifest.directPins)) {
    assert.equal(version, name === "esbuild" ? "0.28.2" : graphPackage.dependencies[name]);
    const entry = lock.packages[`node_modules/${name}`];
    assert.ok(entry, `lock entry missing for ${name}`);
    assert.equal(entry.version, version);
    assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//);
    assert.match(entry.integrity, /^sha512-/);
  }
  assert.ok(manifest.packages.every((pkg: any) => pkg.license === "MIT" && pkg.resolved.startsWith("https://registry.npmjs.org/")));
  assert.equal(manifest.packages.find((pkg: any) => pkg.name === "esbuild").scope, "build-only");
  for (const name of ["sigma", "graphology", "graphology-layout-forceatlas2", "graphology-utils", "events"]) {
    assert.equal(manifest.packages.find((pkg: any) => pkg.name === name).scope, "bundled-client");
  }
  for (const asset of manifest.assets) {
    const text = read(asset.path);
    assert.equal(Buffer.byteLength(text), asset.bytes, `${asset.path} byte size drifted`);
    assert.equal(sha256(text), asset.sha256, `${asset.path} hash drifted; run npm run graph:build`);
  }
  assert.match(read("graph/build.mjs"), /registry\.npmjs\.org/);
  assert.match(read("graph/build.mjs"), /legalComments: "none"/);
  assert.match(read("graph/build.mjs"), /minify: true/);
  assert.match(read("THIRD_PARTY_NOTICES.md"), /Sigma\.js/);
  assert.match(read("THIRD_PARTY_NOTICES.md"), /graphology-layout-forceatlas2/);
  assert.match(read("THIRD_PARTY_NOTICES.md"), /Permission is hereby granted/);
});

test("graph assets: self-hosted worker, no remote code, no unsafe primitives and separate styles", () => {
  const main = read("assets/graph.js");
  const worker = read("assets/graph-worker.js");
  const css = read("assets/graph.css");
  for (const [name, text] of [["graph.js", main], ["graph-worker.js", worker]] as const) {
    assert.equal(text.includes("blob:"), false, `${name} must not use blob URLs`);
    assert.equal(text.includes("new Function"), false, `${name} must not build functions from strings`);
    assert.equal(text.includes("eval("), false, `${name} must not use eval`);
    assert.equal(text.includes("importScripts("), false, `${name} must not import remote scripts`);
    assert.equal(text.includes("XMLHttpRequest"), false, `${name} must not use XHR`);
    assert.equal(text.includes("WebSocket"), false, `${name} must not open sockets`);
    assert.equal(text.includes("sendBeacon"), false, `${name} must not beacon telemetry`);
    assert.equal(/https?:\/\/[^\s"']+\.(?:js|css|wasm|json)/i.test(text), false, `${name} must not embed remote runtime URLs`);
  }
  assert.equal(/(^|[^a-zA-Z])fetch\(/.test(worker), false, "the layout worker performs no network I/O");
  assert.equal(/(^|[^a-zA-Z])fetch\(\s*["'`]https?:/.test(main), false, "no bundled code fetches an absolute URL");
  assert.equal(main.includes("/assets/graph-worker.js"), true, "worker is external and same-origin");
  assert.equal(main.includes("/assets/graph.css"), true, "stylesheet is lazy-loaded from same-origin assets");
  assert.equal(main.includes("/api/graph?"), true);
  assert.equal(worker.includes("barnesHutOptimize"), true, "worker explicitly enables Barnes-Hut");
  assert.equal(worker.includes("ForceAtlas2") || worker.includes("forceAtlas2") || worker.includes("ForceAtlas"), true);
  assert.equal(worker.includes("postMessage"), true);
  assert.equal(css.includes("@import"), false);
  assert.equal(/url\(\s*["']?https?:/i.test(css), false);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.graph-canvas-element/);
  assert.match(css, /\.graph-panel/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.graph-shell\s*\{[^}]*min-height:\s*0/s);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.graph-stage\s*\{[^}]*min-height:\s*120px/s);
  assert.match(read("graph/src/renderers/sigma-renderer.js"), /container\.contains\(event\.target\)/);
  assert.match(read("graph/src/main.js"), /addEventListener\("hashchange", onHashChange\)/);
  assert.match(read("graph/src/main.js"), /hasOwnProperty\.call\(next, "searchDraft"\)/);
  assert.equal(fs.existsSync(path.join(ROOT, "graph", "src", "renderers", "sigma-renderer.js")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "graph", "src", "renderers", "canvas-renderer.js")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "graph", "src", "layout-worker.js")), true);
});

test("graph integration: lazy route, separate nav entry, narrow edge allowlist and no server dependency", () => {
  const app = read("assets/app.js");
  const htmlShell = read("src/web-ui-p1.ts");
  const http = read("src/http-p1.ts");
  const caddy = read("deploy/public-edge/Caddyfile.example");
  const rootPackage = JSON.parse(read("package.json"));
  assert.equal(rootPackage.dependencies, undefined);
  assert.equal(rootPackage.devDependencies, undefined);
  assert.match(app, /const module = await import\("\.\/graph\.js"\)/);
  assert.match(app, /async function renderGraph/);
  assert.match(app, /function disposeGraph/);
  assert.match(app, /const routeToken = \+\+state\.routeToken/);
  assert.match(app, /state\.graphHandle && state\.route\?\.segments\?\.\[0\] === "graph"/);
  assert.match(app, /data-nav="graph" href="#\/graph"/);
  assert.equal(app.includes('src="/assets/graph.js"'), false, "graph module is not eagerly loaded by the shell");
  assert.equal(htmlShell.includes("graph.css") || htmlShell.includes("graph.js"), false);
  assert.match(http, /url\.pathname === "\/assets\/graph\.css"/);
  assert.match(http, /url\.pathname === "\/assets\/graph\.js"/);
  assert.match(http, /url\.pathname === "\/assets\/graph-worker\.js"/);
  assert.match(http, /parameters\.scope === "knowledge" \? "knowledge:read" : "docs:read"/);
  assert.match(caddy, /\/assets\/graph\.css \/assets\/graph\.js \/assets\/graph-worker\.js/);
  const result = checkPublicEdgePolicy(ROOT);
  assert.equal(result.ok, true, result.errors.join("\n"));
  const doc = read("docs/graph.md");
  assert.match(doc, /Sigma\.js/);
  assert.match(doc, /Graphology/);
  assert.match(doc, /ForceAtlas2/);
  assert.match(doc, /4\.1\.4/);
  assert.match(doc, /0\.26\.0/);
});
