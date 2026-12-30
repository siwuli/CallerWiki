import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkdownSource } from "../src/frontmatter.ts";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import { cleanupDir, createTestContext, itemIdByKey, principal, seedAndCompile } from "./helpers.ts";
import { FIXTURE_VAULT, approveCleanCandidates } from "./helpers.ts";

test("访问范围与 reviewer 权限：跨范围读取不泄露存在性，非 reviewer 不能写", async () => {
  const ctx = await createTestContext();
  try {
    await seedAndCompile(ctx);
    const alpha = principal("alpha-reader");
    const beta = principal("beta-reader");
    const gamma = principal("gamma-reader");

    await assert.rejects(() => ctx.service.listCandidates(alpha), (error: any) => error.code === "FORBIDDEN");
    const pending = await ctx.service.listCandidates(principal("admin-reviewer"), "pending");
    const clean = pending.find((candidate) => candidate.itemKey === "aurora.gateway.default-port");
    assert.ok(clean);
    await assert.rejects(() => ctx.service.approveCandidate(alpha, clean!.id), (error: any) => error.code === "FORBIDDEN");
    const gatewayItemId = clean!.itemId;
    await ctx.service.approveCandidate(principal("admin-reviewer"), clean!.id, "安全测试通过");
    await assert.rejects(
      () => ctx.service.withdrawItem(alpha, gatewayItemId, "越权撤回"),
      (error: any) => error.code === "FORBIDDEN"
    );

    await assert.rejects(() => ctx.service.getDoc(alpha, "doc-cobalt-lab"), (error: any) => error.code === "NOT_FOUND");
    await assert.rejects(() => ctx.service.getDoc(beta, "doc-cobalt-lab"), (error: any) => error.code === "NOT_FOUND");
    const gammaDoc = await ctx.service.getDoc(gamma, "doc-cobalt-lab");
    assert.equal(gammaDoc.docId, "doc-cobalt-lab");
    assert.equal((await ctx.service.getItem(alpha, clean!.itemId)).status, "published");
    await assert.rejects(() => ctx.service.getItem(beta, clean!.itemId), (error: any) => error.code === "NOT_FOUND");
    await approveCleanCandidates(ctx.service);
    const alphaCobalt = await ctx.service.searchKnowledge(alpha, "钴蓝 样本");
    assert.equal(alphaCobalt.total, 0);
    const gammaCobalt = await ctx.service.searchKnowledge(gamma, "钴蓝 样本");
    assert.ok(gammaCobalt.total >= 1);
  } finally {
    ctx.cleanup();
  }
});

test("源文件校验与路径约束：稳定 ID 不可变更，路径穿越/非法 frontmatter/缺失附件被拒绝", async () => {
  const ctx = await createTestContext();
  try {
    await seedAndCompile(ctx);
    const alpha = principal("alpha-reader");
    const doc = await ctx.service.getDoc(alpha, "doc-aurora-gateway");
    const pathKey = "vault/notes/aurora/晨星网关接入.md";

    assert.throws(
      () =>
        parseMarkdownSource(
          "---\nid: bad-doc\ntitle: 非法附件\ntype: note\naccess: [team:alpha]\nappliesTo:\n  product: aurora\nattachments:\n  - ../secret.txt\n---\n正文\n"
        ),
      (error: any) => error.code === "VALIDATION_ERROR"
    );
    assert.throws(
      () =>
        parseMarkdownSource(
          "---\nid: Bad_ID\ntitle: 非法 ID\ntype: note\naccess: [team:alpha]\nappliesTo:\n  product: aurora\n---\n正文\n"
        ),
      (error: any) => error.code === "VALIDATION_ERROR"
    );
    assert.throws(
      () =>
        parseMarkdownSource(
          "---\nid: doc-valid\ntitle: 空访问范围\ntype: note\naccess: []\nappliesTo:\n  product: aurora\n---\n正文\n"
        ),
      (error: any) => error.code === "VALIDATION_ERROR"
    );
    assert.throws(() => parseMarkdownSource("没有 frontmatter 的文本"), (error: any) => error.code === "VALIDATION_ERROR");

    await assert.rejects(
      () =>
        ctx.service.saveDocument(alpha, "doc-aurora-gateway", {
          baseRevision: 1,
          content: doc.content.replace("id: doc-aurora-gateway", "id: doc-hijacked")
        }),
      (error: any) => error.code === "VALIDATION_ERROR"
    );
    assert.equal((await ctx.service.getDoc(alpha, "doc-aurora-gateway")).revision, 1);

    const missingAttachment = doc.content.replace("  - 晨星拓扑.svg", "  - 不存在的附件.txt");
    await assert.rejects(
      () => ctx.service.saveDocument(alpha, "doc-aurora-gateway", { baseRevision: 1, content: missingAttachment }),
      (error: any) => error.code === "VALIDATION_ERROR"
    );
    assert.ok((await ctx.adapter.readText(pathKey))?.includes("晨星拓扑.svg"));

    for (const badKey of ["../outside.txt", "/etc/passwd", "vault/notes/../../escape.md", ".callerwiki-state/docs/doc-aurora-gateway.json", "a\\b.txt"]) {
      await assert.rejects(() => ctx.adapter.readText(badKey), (error: any) => error.code === "VALIDATION_ERROR");
      await assert.rejects(() => ctx.adapter.writeTextAtomic(badKey, "x"), (error: any) => error.code === "VALIDATION_ERROR");
    }
  } finally {
    ctx.cleanup();
  }
});

test("并发离线编辑不静默覆盖：两个独立服务实例同 revision 提交仅一个成功", async () => {
  const ctx = await createTestContext();
  try {
    await seedAndCompile(ctx);
    const secondClock = ctx.clock;
    const adapter2 = new FileStorageAdapter(ctx.dataDir, { clock: secondClock.clock });
    const service2 = new CallerWikiService(adapter2, { clock: secondClock.clock });
    await service2.init();
    const alpha = principal("alpha-reader");
    const doc = await ctx.service.getDoc(alpha, "doc-aurora-gateway");
    const variantA = doc.content.replace("默认端口为 9443", "默认端口为 9444");
    const variantB = doc.content.replace("默认端口为 9443", "默认端口为 9445");
    const results = await Promise.allSettled([
      ctx.service.saveDocument(alpha, "doc-aurora-gateway", { baseRevision: 1, content: variantA }),
      service2.saveDocument(alpha, "doc-aurora-gateway", { baseRevision: 1, content: variantB })
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    const rejection = rejected[0] as PromiseRejectedResult;
    assert.equal(rejection.reason.code, "REVISION_CONFLICT");
    const current = await ctx.service.getDoc(alpha, "doc-aurora-gateway");
    assert.equal(current.revision, 2);
    const winnerIsA = current.content.includes("9444");
    const winnerIsB = current.content.includes("9445");
    assert.equal(winnerIsA !== winnerIsB, true, "必须恰好保留一个写入者的内容");
    assert.equal(current.content.includes("9444") && current.content.includes("9445"), false);
    assert.equal((await ctx.adapter.readText("vault/notes/aurora/晨星网关接入.md"))?.includes(current.content.includes("9444") ? "9444" : "9445"), true);
    const reconcile = await ctx.service.reconcileSources();
    assert.equal(reconcile.unchanged, 12);
    assert.equal(reconcile.updated, 0);
  } finally {
    ctx.cleanup();
  }
});

test("候选审批前再次核对源版本：源变化后旧候选被拒绝，重新编译并审核后才发布", async () => {
  const ctx = await createTestContext();
  try {
    const report = await seedAndCompile(ctx);
    assert.equal(report.candidatesQuarantined, 1);
    const admin = principal("admin-reviewer");
    const alpha = principal("alpha-reader");
    const pending = await ctx.service.listCandidates(admin, "pending");
    const oldCandidate = pending.find(
      (candidate) => candidate.itemKey === "aurora.gateway.default-port" && !candidate.quarantined
    );
    assert.ok(oldCandidate);
    const doc = await ctx.service.getDoc(alpha, "doc-aurora-gateway");
    await ctx.adapter.writeTextAtomic(
      "vault/notes/aurora/晨星网关接入.md",
      doc.content.replace("默认端口为 9443", "默认端口为 9999")
    );
    const reconcile = await ctx.service.reconcileSources();
    assert.equal(reconcile.updated, 1);
    await assert.rejects(
      () => ctx.service.approveCandidate(admin, oldCandidate!.id, "过期候选不应发布"),
      (error: any) => error.code === "CANDIDATE_STALE_SOURCE"
    );
    assert.equal((await ctx.service.searchKnowledge(alpha, "默认端口")).total, 0);

    const recompiled = await ctx.service.compileCandidates();
    assert.ok(recompiled.candidatesCreated >= 1);
    assert.ok(recompiled.supersededCandidates >= 1);
    const oldAfterCompile = await ctx.service.getCandidate(admin, oldCandidate!.id);
    assert.equal(oldAfterCompile.status, "superseded");
    await assert.rejects(
      () => ctx.service.approveCandidate(admin, oldCandidate!.id, "已取代候选"),
      (error: any) => error.code === "CANDIDATE_NOT_PENDING"
    );
    const freshPending = await ctx.service.listCandidates(admin, "pending");
    const newCandidate = freshPending.find(
      (candidate) => candidate.itemKey === "aurora.gateway.default-port" && candidate.operation === "upsert"
    );
    assert.ok(newCandidate);
    assert.ok(newCandidate!.statement.includes("9999"));
    const published = await ctx.service.approveCandidate(admin, newCandidate!.id, "新版本审核通过");
    assert.ok(published.statement.includes("9999"));
    const search = await ctx.service.searchKnowledge(alpha, "默认端口");
    assert.equal(search.results[0]?.key, "aurora.gateway.default-port");
    assert.ok(search.results[0]?.statement.includes("9999"));
    assert.equal(search.results[0]?.freshness, "fresh");
  } finally {
    ctx.cleanup();
  }
});

test("重复稳定 ID 对账冲突不覆盖旧快照；重命名保持稳定 ID 与历史 revision", async () => {
  const ctx = await createTestContext();
  try {
    await ctx.service.seedFromDirectory(FIXTURE_VAULT);
    const first = await ctx.service.reconcileSources();
    assert.equal(first.created, 12);
    assert.equal(first.conflicts.length, 0);
    const alpha = principal("alpha-reader");
    const original = await ctx.service.getDoc(alpha, "doc-aurora-gateway");
    assert.equal(original.revision, 1);

    const duplicate = original.content.replace("title: 晨星网关接入", "title: 重复稳定 ID 的副本").replace("默认端口为 9443", "默认端口为 1111");
    await ctx.adapter.writeTextAtomic("vault/notes/other/重复副本.md", duplicate);
    const conflictReconcile = await ctx.service.reconcileSources();
    assert.equal(conflictReconcile.conflicts.length, 1);
    assert.equal(conflictReconcile.conflicts[0]?.docId, "doc-aurora-gateway");
    assert.equal(conflictReconcile.conflicts[0]?.paths.length, 2);
    const afterConflict = await ctx.service.getDoc(alpha, "doc-aurora-gateway");
    assert.equal(afterConflict.revision, 1);
    assert.ok(afterConflict.content.includes("9443"));
    const compileConflict = await ctx.service.compileCandidates();
    assert.ok(compileConflict.conflicts.some((line) => line.includes("DUPLICATE_STABLE_ID")));
    await ctx.adapter.removeText("vault/notes/other/重复副本.md");

    const oldPath = "vault/notes/aurora/晨星网关接入.md";
    const newPath = "vault/notes/renamed/晨星网关接入.md";
    await ctx.adapter.writeTextAtomic(newPath, original.content);
    await ctx.adapter.removeText(oldPath);
    const renameReconcile = await ctx.service.reconcileSources();
    assert.equal(renameReconcile.renamed, 1);
    const renamed = await ctx.service.getDoc(alpha, "doc-aurora-gateway");
    assert.equal(renamed.docId, "doc-aurora-gateway");
    assert.equal(renamed.revision, 2);
    assert.equal(renamed.path, newPath);
    const historical = await ctx.service.getSnapshot("doc-aurora-gateway", 1);
    assert.equal(historical?.path, oldPath);
    assert.equal(historical?.revision, 1);
    assert.ok((await ctx.service.getSnapshot("doc-aurora-gateway", 2))?.path === newPath);
    await ctx.service.compileCandidates();
    await approveCleanCandidates(ctx.service);
    const gateway = await ctx.service.searchKnowledge(alpha, "默认端口");
    assert.equal(gateway.results[0]?.key, "aurora.gateway.default-port");
    assert.equal(gateway.results[0]?.evidence[0]?.sourceState, "current");
    assert.equal(gateway.results[0]?.itemId, await itemIdByKey(ctx.service, "aurora.gateway.default-port"));
  } finally {
    ctx.cleanup();
  }
});
