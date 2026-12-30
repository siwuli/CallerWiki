import test from "node:test";
import assert from "node:assert/strict";
import { createReadlineCollector, runCli } from "../src/cli.ts";
import { FnsFixture } from "../src/fns-fixture.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import { FIXTURE_VAULT, cleanupDir, makeTempDir } from "./helpers.ts";

test("P1 CLI 真实入口：合成 FNS 环境变量双读同步、编译、auth-bootstrap 与独立 token", async (t) => {
  const fixture = new FnsFixture();
  fixture.loadDirectory(FIXTURE_VAULT);
  await fixture.start();
  const dataDir = makeTempDir("callerwiki-p1-cli-");
  t.after(async () => {
    await fixture.close();
    cleanupDir(dataDir);
  });
  const env: Record<string, string | undefined> = {
    CALLERWIKI_FNS_URL: fixture.url,
    CALLERWIKI_FNS_VAULT: fixture.vault,
    CALLERWIKI_FNS_TOKEN: fixture.token,
    CALLERWIKI_FNS_PAGE_SIZE: "5",
    CALLERWIKI_BOOTSTRAP_PASSWORD: "Synthetic-CLI-Password-2026!",
    CALLERWIKI_AUTH_PASSWORD: "Synthetic-CLI-Password-2026!"
  };
  async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
    const collector = createReadlineCollector();
    const code = await runCli(args, collector.io, env);
    return { code, out: collector.output(), err: collector.errors() };
  }

  const help = await run(["help"]);
  assert.equal(help.code, 0);
  assert.ok(help.out.includes("fns-sync"));
  assert.ok(help.out.includes("auth-bootstrap"));
  assert.ok(help.out.includes("fail closed"));

  const missingEnv = await runCli(["fns-sync", "--data", dataDir], createReadlineCollector().io, {});
  assert.equal(missingEnv, 1);

  const sync = await run(["fns-sync", "--data", dataDir]);
  assert.equal(sync.code, 0, sync.err);
  const syncReport = JSON.parse(sync.out);
  assert.equal(syncReport.status.state, "ok");
  assert.equal(syncReport.status.notes, 12);
  assert.equal(syncReport.status.attachments, 3);
  assert.equal(syncReport.commit.reconcile.created, 12);
  assert.equal(syncReport.status.pagesRead > 0, true);
  assert.equal(sync.out.includes(fixture.token), false);
  assert.equal(sync.err.includes(fixture.token), false);

  const compile = await run(["compile", "--data", dataDir]);
  assert.equal(compile.code, 0, compile.err);
  const compiled = JSON.parse(compile.out);
  assert.equal(compiled.scannedSources, 12);
  assert.equal(compiled.candidatesCreated, 21);
  const candidates = await run(["candidates", "--data", dataDir, "--principal", "admin-reviewer", "--status", "pending"]);
  assert.equal(candidates.code, 0);
  const pending = JSON.parse(candidates.out);
  const gateway = pending.find((candidate: any) => candidate.itemKey === "aurora.gateway.default-port");
  assert.ok(gateway);
  const approve = await run(["approve", "--data", dataDir, "--principal", "admin-reviewer", "--id", gateway.id]);
  assert.equal(approve.code, 0, approve.err);
  const search = await run(["search", "--data", dataDir, "--principal", "alpha-reader", "--query", "默认端口"]);
  assert.equal(search.code, 0, search.err);
  assert.equal(JSON.parse(search.out).results[0]?.key, "aurora.gateway.default-port");

  const bootstrap = await run([
    "auth-bootstrap",
    "--data",
    dataDir,
    "--username",
    "owner",
    "--name",
    "合成 CLI Owner",
    "--scopes",
    "team:alpha,team:beta,team:gamma"
  ]);
  assert.equal(bootstrap.code, 0, bootstrap.err);
  const owner = JSON.parse(bootstrap.out);
  assert.equal(owner.role, "owner");
  assert.equal(bootstrap.out.includes(env.CALLERWIKI_BOOTSTRAP_PASSWORD!), false);
  assert.equal(JSON.stringify(owner).includes("password"), false);

  const secondBootstrap = await run([
    "auth-bootstrap",
    "--data",
    dataDir,
    "--username",
    "second",
    "--scopes",
    "team:alpha"
  ]);
  assert.equal(secondBootstrap.code, 1);
  assert.ok(secondBootstrap.err.includes("AUTH_ALREADY_BOOTSTRAPPED"));

  const tokenResult = await run([
    "auth-token",
    "--data",
    dataDir,
    "--username",
    "owner",
    "--label",
    "合成 CLI 只读",
    "--capabilities",
    "knowledge:read",
    "--scopes",
    "team:alpha"
  ]);
  assert.equal(tokenResult.code, 0, tokenResult.err);
  const tokenPayload = JSON.parse(tokenResult.out);
  assert.match(tokenPayload.token, /^callerwiki_pat_/);
  assert.equal(JSON.stringify(tokenPayload.record).includes("tokenHash"), false);
  assert.equal(tokenPayload.record.capabilities[0], "knowledge:read");
  assert.deepEqual(tokenPayload.record.dataScopes, ["team:alpha"]);

  const adapter = new FileStorageAdapter(dataDir);
  const tokenRecords = await adapter.listRecords<any>("apiTokens");
  const userRecords = await adapter.listRecords<any>("users");
  assert.equal(JSON.stringify(tokenRecords).includes(tokenPayload.token), false);
  assert.equal(JSON.stringify(userRecords).includes(env.CALLERWIKI_AUTH_PASSWORD!), false);
  assert.ok(tokenRecords.some((record) => /^[a-f0-9]{64}$/.test(record.value.tokenHash)));
});
