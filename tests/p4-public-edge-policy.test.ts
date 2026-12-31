import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkPublicEdgePolicy } from "../scripts/check-public-edge-policy.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function copyDeploy(): string {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-public-edge-policy-"));
  fs.cpSync(path.join(ROOT, "deploy"), path.join(temp, "deploy"), { recursive: true });
  return temp;
}

function mutate(root: string, relative: string, transform: (text: string) => string): void {
  const file = path.join(root, relative);
  const before = fs.readFileSync(file, "utf8");
  const after = transform(before);
  assert.notEqual(after, before, `mutation did not change ${relative}`);
  fs.writeFileSync(file, after, "utf8");
}

test("P4 public-edge policy: checked-in generic examples pass all static invariants", () => {
  const result = checkPublicEdgePolicy(ROOT);
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.errors.length, 0);
  assert.ok(result.checks.length >= 80);
});

test("P4 public-edge policy: public ports, wildcard trust, route escape and plaintext logging are rejected", (t) => {
  const cases: Array<[string, string, (text: string) => string, RegExp]> = [
    [
      "public compose host IP",
      "deploy/compose.yaml",
      (text) => text.replace('host_ip: "127.0.0.1"', 'host_ip: "0.0.0.0"'),
      /127\.0\.0\.1/
    ],
    [
      "public overlay adds a port",
      "deploy/compose.public-edge.yaml",
      (text) => `${text}\nservices:\n  callerwiki:\n    ports:\n      - "8787:8787"\n`,
      /ports|host_ip|short-syntax/
    ],
    [
      "registration added to FNS allowlist",
      "deploy/public-edge/Caddyfile.example",
      (text) => text.replace("path /api/user/info /api/user/sync /api/vault", "path /api/user/info /api/user/sync /api/vault /api/user/register"),
      /exact FNS GET|allowlist excludes|unexpectedly includes/
    ],
    [
      "public login added to FNS allowlist JSON",
      "deploy/public-edge/fns-route-allowlist.json",
      (text) => text.replace(
        '"paths": ["/api/user/info", "/api/user/sync", "/api/vault"]',
        '"paths": ["/api/user/info", "/api/user/sync", "/api/vault", "/api/user/login"]'
      ),
      /no login\/password-change group|unexpectedly includes/
    ],
    [
      "public password change added to Caddy allowlist",
      "deploy/public-edge/Caddyfile.example",
      (text) => text.replace(
        "path /api/user/info /api/user/sync /api/vault",
        "path /api/user/info /api/user/sync /api/vault /api/user/change_password"
      ),
      /excludes \/api\/user\/change_password|unexpectedly includes/
    ],
    [
      "management added to FNS allowlist",
      "deploy/public-edge/Caddyfile.example",
      (text) => text.replace("path /api/user/info /api/user/sync /api/vault", "path /api/user/info /api/user/sync /api/vault /api/admin/config"),
      /exact FNS GET|allowlist excludes/
    ],
    [
      "generic CallerWiki API wildcard restored",
      "deploy/public-edge/Caddyfile.example",
      (text) =>
        text.replace(
          /(@callerwiki_allowed\s*\{\s*)path [^\n]+/,
          "$1path / /assets/app.css /assets/app.js /api/* /mcp"
        ),
      /exact CallerWiki public path allowlist/
    ],
    [
      "invented FNS folder rename route added",
      "deploy/public-edge/Caddyfile.example",
      (text) =>
        text.replace(
          /path \/api\/folder(\r?\n\t\}\r?\n\t@fns_folders_delete)/,
          "path /api/folder /api/folder/rename$1"
        ),
      /exact FNS POST allowlist|unexpectedly includes/
    ],
    [
      "deny-by-default fallback removed",
      "deploy/public-edge/Caddyfile.example",
      (text) => text.replace("respond 404", "respond 200"),
      /deny unmatched paths/
    ],
    [
      "wildcard trusted proxy",
      "deploy/public-edge/env.public-edge.example",
      (text) => text.replace("CALLERWIKI_TRUSTED_PROXIES=172.30.0.1/32", "CALLERWIKI_TRUSTED_PROXIES=*"),
      /non-wildcard|wildcard trusted proxies/
    ],
    [
      "credential logging enabled",
      "deploy/public-edge/Caddyfile.example",
      (text) => text.replace("admin off", "admin off\n\tlog_credentials"),
      /sensitive credential logging/
    ],
    [
      "direct FNS port through FRP",
      "deploy/public-edge/frpc.toml.example",
      (text) => text.replace("remotePort = 19001", "remotePort = 19000"),
      /never maps|publishes only|allows only/
    ]
  ];
  for (const [name, relative, transform, expected] of cases) {
    const root = copyDeploy();
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    mutate(root, relative, transform);
    const result = checkPublicEdgePolicy(root);
    assert.equal(result.ok, false, `${name} should fail policy`);
    assert.equal(
      result.errors.some((error) => expected.test(error)),
      true,
      `${name} did not produce the expected error; got:\n${result.errors.join("\n")}`
    );
  }
});
