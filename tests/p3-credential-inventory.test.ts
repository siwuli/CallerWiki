import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CREDENTIAL_INVENTORY_SCHEMA_VERSION,
  parseCredentialInventory
} from "../src/credential-inventory.ts";
import { runCredentialInventoryCli } from "../scripts/check-credential-inventory.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function exampleInventory(): any {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "deploy/credential-inventory.example.json"), "utf8"));
}

function cliIo(): {
  io: { stdout: { write(text: string): unknown }; stderr: { write(text: string): unknown } };
  out: () => string;
  err: () => string;
} {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      stdout: { write: (text: string) => (stdout += text) },
      stderr: { write: (text: string) => (stderr += text) }
    },
    out: () => stdout,
    err: () => stderr
  };
}

test("P3 凭据清单：仅接受操作者提供的 SSH 配置别名与具名秘密引用，示例无秘密", () => {
  const raw = exampleInventory();
  const parsed = parseCredentialInventory(raw, { knownSshAliases: ["synthetic-ssh-alias"] });
  assert.equal(parsed.schemaVersion, CREDENTIAL_INVENTORY_SCHEMA_VERSION);
  assert.equal(parsed.hosts.length, 1);
  assert.equal(parsed.hosts[0]?.id, "wiki-prod");
  assert.equal(parsed.hosts[0]?.sshAliasSource, "operator-ssh-config");
  assert.equal(parsed.hosts[0]?.sshAlias, "synthetic-ssh-alias");
  assert.equal(parsed.hosts[0]?.workspacePathEnv, "CALLERWIKI_DEPLOY_DIR");
  assert.equal(parsed.hosts[0]?.secretRefs.fnsServiceToken?.kind, "docker-secret-file");
  assert.equal(parsed.hosts[0]?.secretRefs.fnsServiceToken?.ref, "secrets/fns_token");
  assert.equal(parsed.hosts[0]?.secretRefs.readClientBearer?.kind, "client-env");
  assert.equal(parsed.hosts[0]?.secretRefs.readClientBearer?.ref, "CALLERWIKI_READ_TOKEN");
  assert.equal(Object.keys(parsed.hosts[0]?.secretRefs ?? {}).length, 7);

  assert.throws(
    () => parseCredentialInventory(raw, { knownSshAliases: ["some-other-current-alias"] }),
    (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID"
  );
  const passwordManager = exampleInventory();
  passwordManager.hosts[0].secretRefs.fnsServiceToken = {
    kind: "password-manager-ref",
    ref: "vault:callerwiki/fns-service-token"
  };
  assert.equal(
    parseCredentialInventory(passwordManager).hosts[0]?.secretRefs.fnsServiceToken?.ref,
    "vault:callerwiki/fns-service-token"
  );
  const clientCredential = exampleInventory();
  clientCredential.hosts[0].secretRefs.readClientBearer = {
    kind: "client-config-ref",
    ref: "mcp-client/callerwiki-read"
  };
  assert.equal(parseCredentialInventory(clientCredential).hosts[0]?.secretRefs.readClientBearer?.kind, "client-config-ref");
  const systemdCredential = exampleInventory();
  systemdCredential.hosts[0].secretRefs.fnsServiceToken = {
    kind: "systemd-credential",
    ref: "callerwiki-fns-token"
  };
  assert.equal(parseCredentialInventory(systemdCredential).hosts[0]?.secretRefs.fnsServiceToken?.kind, "systemd-credential");
});

test("P3 凭据清单：拒绝内联 password/token、自由字符串、任意路径和未知字段且不回显值", () => {
  const inlineHostPassword = exampleInventory();
  inlineHostPassword.hosts[0].password = "synthetic-inline-not-allowed";
  assert.throws(
    () => parseCredentialInventory(inlineHostPassword),
    (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID" && !error.message.includes("synthetic-inline-not-allowed")
  );

  const inlineRefValue = exampleInventory();
  inlineRefValue.hosts[0].secretRefs.fnsServiceToken = "synthetic-inline-not-allowed";
  assert.throws(
    () => parseCredentialInventory(inlineRefValue),
    (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID" && !error.message.includes("synthetic-inline-not-allowed")
  );

  for (const badRef of [
    "Bearer synthetic-inline-not-allowed",
    "synthetic token with spaces",
    "../../synthetic-path",
    "/etc/shadow",
    "secrets/../escape",
    "REPLACE_WITH_SECRET",
    "line1\nline2"
  ]) {
    const candidate = exampleInventory();
    candidate.hosts[0].secretRefs.fnsServiceToken = { kind: "docker-secret-file", ref: badRef };
    assert.throws(
      () => parseCredentialInventory(candidate),
      (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID" && !error.message.includes(badRef),
      `reference must be rejected without echo: ${JSON.stringify(badRef)}`
    );
  }

  const rawTokenAsEnv = exampleInventory();
  rawTokenAsEnv.hosts[0].secretRefs.readClientBearer = { kind: "client-env", ref: "callerwiki_pat_synthetic-not-an-env-name" };
  assert.throws(() => parseCredentialInventory(rawTokenAsEnv), (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID");

  const topLevelToken = exampleInventory();
  topLevelToken.token = "synthetic-inline-not-allowed";
  assert.throws(() => parseCredentialInventory(topLevelToken), (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID");

  const placeholderAlias = exampleInventory();
  placeholderAlias.hosts[0].sshAlias = "REPLACE_WITH_SSH_ALIAS";
  assert.throws(() => parseCredentialInventory(placeholderAlias), (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID");

  const rawDestination = exampleInventory();
  rawDestination.hosts[0].sshAlias = "fixture-user@fixture-host";
  assert.throws(() => parseCredentialInventory(rawDestination), (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID");

  const rawWorkspacePath = exampleInventory();
  rawWorkspacePath.hosts[0].workspacePathEnv = "/srv/callerwiki";
  assert.throws(() => parseCredentialInventory(rawWorkspacePath), (error: any) => error.code === "CREDENTIAL_INVENTORY_INVALID");
});

test("P3 凭据清单 CLI：报告结构与引用计数，可按当前 SSH 别名集合校验，不读取 SSH 或输出引用值", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-inventory-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, "inventory.private.json");
  const inventory = exampleInventory();
  inventory.hosts[0].sshAlias = "synthetic-current-alias";
  inventory.hosts[0].secretRefs.fnsServiceToken = { kind: "password-manager-ref", ref: "vault:callerwiki/fns-service-token" };
  fs.writeFileSync(file, JSON.stringify(inventory, null, 2), "utf8");

  const listed = cliIo();
  assert.equal(
    runCredentialInventoryCli(["--file", file, "--known-ssh-aliases", "unrelated-alias,synthetic-current-alias"], listed.io),
    0,
    listed.err()
  );
  assert.equal(JSON.parse(listed.out()).valid, true);

  const stale = cliIo();
  assert.equal(
    runCredentialInventoryCli(["--file", file, "--known-ssh-aliases", "unrelated-alias"], stale.io),
    1
  );
  assert.match(stale.err(), /CREDENTIAL_INVENTORY_INVALID/);

  const exact = cliIo();
  assert.equal(
    runCredentialInventoryCli(["--file", file, "--known-ssh-aliases", "synthetic-current-alias"], exact.io),
    0,
    exact.err()
  );
  const report = JSON.parse(exact.out());
  assert.equal(report.valid, true);
  assert.equal(report.knownSshAliasesChecked, true);
  assert.equal(report.inlineSecretsAccepted, false);
  assert.equal(report.hosts[0].id, "wiki-prod");
  assert.equal(report.hosts[0].referenceCount, 7);
  assert.equal(report.hosts[0].sshAlias, undefined);
  assert.equal(exact.out().includes("synthetic-current-alias"), false);
  assert.equal(exact.out().includes("vault:callerwiki/fns-service-token"), false);

  const missing = cliIo();
  assert.equal(runCredentialInventoryCli(["--file", path.join(root, "missing.json")], missing.io), 1);
  assert.match(missing.err(), /CREDENTIAL_INVENTORY_INVALID/);
  assert.equal(missing.out(), "");
  assert.equal(missing.err().includes(root), false);
});
