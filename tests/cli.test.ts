import test from "node:test";
import assert from "node:assert/strict";
import { createReadlineCollector, runCli } from "../src/cli.ts";
import { FIXTURE_VAULT, cleanupDir, makeTempDir } from "./helpers.ts";

test("CLI 入口可运行：seed → compile → candidates → approve → search/get/related/locator → withdraw", async () => {
  const dataDir = makeTempDir("callerwiki-p0-cli-");
  try {
    async function run(args: string[]): Promise<{ code: number; out: string; err: string }> {
      const collector = createReadlineCollector();
      const code = await runCli(args, collector.io);
      return { code, out: collector.output(), err: collector.errors() };
    }
    const seed = await run(["seed", "--fixtures", FIXTURE_VAULT, "--data", dataDir]);
    assert.equal(seed.code, 0);
    assert.equal(JSON.parse(seed.out).seededFiles, 15);
    const compile = await run(["compile", "--data", dataDir]);
    assert.equal(compile.code, 0);
    const report = JSON.parse(compile.out);
    assert.equal(report.simulated, true);
    assert.equal(report.llmUsed, false);
    assert.equal(report.candidatesCreated, 21);
    const candidates = await run(["candidates", "--data", dataDir, "--principal", "admin-reviewer", "--status", "pending"]);
    assert.equal(candidates.code, 0);
    const pending = JSON.parse(candidates.out);
    const gatewayCandidate = pending.find((candidate: any) => candidate.itemKey === "aurora.gateway.default-port");
    assert.ok(gatewayCandidate);
    const approve = await run(["approve", "--data", dataDir, "--principal", "admin-reviewer", "--id", gatewayCandidate.id, "--reason", "CLI 审核"]);
    assert.equal(approve.code, 0);
    const item = JSON.parse(approve.out);
    assert.equal(item.version, 1);
    assert.equal(item.key, "aurora.gateway.default-port");
    const search = await run(["search", "--data", dataDir, "--principal", "alpha-reader", "--query", "默认端口", "--appliesTo", "product=aurora,region=north"]);
    assert.equal(search.code, 0);
    const searchPayload = JSON.parse(search.out);
    assert.equal(searchPayload.results[0].key, "aurora.gateway.default-port");
    const get = await run(["get", "--data", dataDir, "--principal", "alpha-reader", "--item", item.itemId]);
    assert.equal(get.code, 0);
    assert.equal(JSON.parse(get.out).currentVersion, 1);
    const related = await run(["related", "--data", dataDir, "--principal", "alpha-reader", "--item", item.itemId]);
    assert.equal(related.code, 0);
    assert.equal(JSON.parse(related.out).length, 0, "关联目标尚未发布时不应返回未审核知识");
    const locator = await run(["locator", "--data", dataDir, "--principal", "alpha-reader", "--locator", item.evidence[0].locator]);
    assert.equal(locator.code, 0);
    assert.equal(JSON.parse(locator.out).path, "vault/notes/aurora/晨星网关接入.md");
    const withdraw = await run(["withdraw", "--data", dataDir, "--principal", "admin-reviewer", "--item", item.itemId, "--reason", "CLI 撤回"]);
    assert.equal(withdraw.code, 0);
    assert.equal(JSON.parse(withdraw.out).status, "withdrawn");
    const searchAfter = await run(["search", "--data", dataDir, "--principal", "alpha-reader", "--query", "默认端口"]);
    assert.equal(searchAfter.code, 0);
    assert.equal(JSON.parse(searchAfter.out).total, 0);

    const missingPrincipal = await run(["search", "--data", dataDir, "--query", "默认端口"]);
    assert.equal(missingPrincipal.code, 1);
    assert.ok(missingPrincipal.err.includes("VALIDATION_ERROR"));
    const unknownCommand = await run(["not-a-command"]);
    assert.equal(unknownCommand.code, 2);
    const help = await run(["help"]);
    assert.equal(help.code, 0);
    assert.ok(help.out.includes("确定性 mock"));
  } finally {
    cleanupDir(dataDir);
  }
});
