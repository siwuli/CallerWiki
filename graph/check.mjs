import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const graphRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(graphRoot, "..");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const packageJson = readJson(path.join(graphRoot, "package.json"));
const lock = readJson(path.join(graphRoot, "package-lock.json"));
const manifest = readJson(path.join(graphRoot, "manifest.json"));
const expected = {
  sigma: "4.1.4",
  graphology: "0.26.0",
  "graphology-layout-forceatlas2": "0.10.1",
  esbuild: "0.28.2"
};
for (const [name, version] of Object.entries(expected)) {
  const direct = packageJson.dependencies?.[name] ?? packageJson.devDependencies?.[name];
  const locked = lock.packages?.[`node_modules/${name}`];
  if (direct !== version || locked?.version !== version) {
    throw new Error(`graph dependency pin mismatch for ${name}`);
  }
  if (!locked.resolved?.startsWith("https://registry.npmjs.org/") || !locked.integrity?.startsWith("sha512-")) {
    throw new Error(`graph dependency provenance mismatch for ${name}`);
  }
  if (manifest.directPins?.[name] !== version) {
    throw new Error(`graph manifest pin mismatch for ${name}`);
  }
}
for (const pkg of manifest.packages ?? []) {
  if (pkg.license !== "MIT" || !pkg.resolved?.startsWith("https://registry.npmjs.org/")) {
    throw new Error(`graph manifest package provenance mismatch for ${pkg.name}`);
  }
}
for (const asset of manifest.assets ?? []) {
  const text = fs.readFileSync(path.join(repoRoot, asset.path), "utf8").replace(/\r\n/g, "\n");
  if (Buffer.byteLength(text) !== asset.bytes || crypto.createHash("sha256").update(text).digest("hex") !== asset.sha256) {
    throw new Error(`${asset.path} drifted from graph/manifest.json; run npm run build`);
  }
}
process.stdout.write("graph pins, manifest and committed asset hashes are consistent\n");
