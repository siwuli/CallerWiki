import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relative: string): string {
  return fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/\r\n/g, "\n");
}

function withoutComments(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
}

test("caller-only image has no bundled compiler runtime and keeps hardened defaults", () => {
  const dockerfile = withoutComments(read("Dockerfile"));
  assert.match(dockerfile, /FROM \$\{NODE_IMAGE\} AS base/);
  assert.match(dockerfile, /FROM runtime AS caller/);
  assert.equal(/\bnpm\s+(?:ci|install)\b/.test(dockerfile), false, "caller image must not install npm dependencies");
  assert.equal(dockerfile.includes("compiler-runtime"), false, "caller image must not copy a compiler runtime");
  assert.equal(dockerfile.includes("llm-wiki-compiler"), false, "caller image must not reference the optional compiler");
  assert.match(dockerfile, /USER 10001:10001/);
  assert.match(dockerfile, /api\/health\/ready/);
  assert.match(read(".dockerignore"), /compiler-runtime\/node_modules/);
});

test("Compose deployment requires explicit allowlists, owner-only secrets, and caller-only defaults", () => {
  const compose = withoutComments(read("deploy/compose.yaml"));
  assert.match(compose, /^name: callerwiki$/m);
  assert.match(compose, /target: caller/);
  assert.match(compose, /image: callerwiki:0\.3\.0-caller/);
  assert.match(compose, /host_ip: "127\.0\.0\.1"/);
  assert.equal(/host_ip:\s*["']?(?:0\.0\.0\.0|::)/.test(compose), false);
  assert.equal(/network_mode:\s*host/.test(compose), false);
  assert.match(compose, /CALLERWIKI_FNS_URL: \$\{CALLERWIKI_FNS_URL:\?/);
  assert.match(compose, /CALLERWIKI_ALLOWED_HOSTS: \$\{CALLERWIKI_ALLOWED_HOSTS:\?/);
  assert.match(compose, /CALLERWIKI_ALLOWED_ORIGINS: \$\{CALLERWIKI_ALLOWED_ORIGINS:\?/);
  assert.match(compose, /source: fns_token[\s\S]*?mode: 0400/);
  assert.match(compose, /source: bootstrap_password[\s\S]*?mode: 0400/);
  assert.match(compose, /cap_drop:\s*\n\s*- ALL/);
  assert.match(compose, /no-new-privileges:true/);
});

test("optional compiler overlay mounts a user-supplied runtime and is not a build target", () => {
  const overlay = withoutComments(read("deploy/compose.compiler.yaml"));
  assert.match(overlay, /CALLERWIKI_COMPILER_RUNTIME_DIR:\-\.\.\/compiler-runtime/);
  assert.match(overlay, /source: \$\{CALLERWIKI_COMPILER_RUNTIME_DIR:\-\.\.\/compiler-runtime\}/);
  assert.match(overlay, /target: \/app\/compiler-runtime/);
  assert.match(overlay, /read_only: true/);
  assert.equal(/\bnpm\s+(?:ci|install)\b/.test(overlay), false);
  assert.equal(/target:\s*compiler\b/.test(overlay), false);
  assert.equal(overlay.includes("compiler-runtime/package"), false);
  assert.match(overlay, /CALLERWIKI_COMPILER_API_KEY_FILE: \/run\/secrets\/compiler_api_key/);
});
