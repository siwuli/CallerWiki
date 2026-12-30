import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import { createTestClock, cleanupDir, makeTempDir, principal, publishedItems, setupBaseline, approveCleanCandidates, itemIdByKey, seedAndCompile, createTestContext } from "./helpers.ts";

test("P0 垂直切片：源快照 → 确定性 mock 编译 → 审核 → 发布/撤回 → 只读查询 → 冲突保护 → 恢复", async (t) => {
  const base = await setupBaseline();
  t.after(() => base.cleanup());
  const admin = principal("admin-reviewer");
  const alpha = principal("alpha-reader");
  const beta = principal("beta-reader");

  await t.test("fixture 基线：12 篇源、21 条声明、20 条已发布、1 条敏感候选被隔离、1 条撤回", async () => {
    assert.equal(base.compileReport.simulated, true);
    assert.equal(base.compileReport.llmUsed, false);
    assert.equal(base.compileReport.engine, "deterministic-mock-v1");
    assert.equal(base.compileReport.scannedSources, 12);
    assert.equal(base.compileReport.extractedClaims, 21);
    assert.equal(base.compileReport.candidatesCreated, 21);
    assert.equal(base.compileReport.candidatesQuarantined, 1);
    assert.equal(base.approved.length, 20);
    assert.equal(base.quarantined.length, 1);
    assert.equal(base.quarantined[0]?.itemKey, "aurora.secret.fake-token");
    assert.deepEqual(base.quarantined[0]?.quarantineReasons, ["source-contains-secret"]);
    const all = await publishedItems(base.service);
    assert.equal(all.length, 19);
    assert.ok(all.every((item) => item.status === "published"));
    assert.ok(all.every((item) => item.freshness === "fresh"));
    assert.equal(all.some((item) => item.key === "aurora.secret.fake-token"), false);
  });

  await t.test("重复编译同一源是幂等的，不生成重复候选", async () => {
    const second = await base.service.compileCandidates();
    assert.equal(second.candidatesCreated, 0);
    assert.equal(second.candidatesQuarantined, 0);
    assert.equal(second.candidatesSkipped, 21);
    assert.equal(second.candidateIds.length, 0);
    const third = await base.service.compileCandidates();
    assert.equal(third.candidatesCreated, 0);
    assert.equal(third.candidatesSkipped, 21);
  });

  await t.test("隔离候选不能审批，脱敏后的候选与只读查询均不含假密钥", async () => {
    const quarantined = base.quarantined[0]!;
    const serializedCandidate = JSON.stringify(quarantined);
    assert.equal(serializedCandidate.includes("TEST-ONLY-SYNTHETIC-VALUE"), false);
    assert.equal(serializedCandidate.includes("TEST-ONLY-SYNTHETIC-VALUE"), false);
    assert.ok(quarantined.statement.includes("[REDACTED_FAKE_SECRET]"));
    assert.equal(quarantined.checks.secretScan, "redacted");
    await assert.rejects(
      () => base.service.approveCandidate(admin, quarantined.id),
      (error: any) => error.code === "CANDIDATE_QUARANTINED"
    );
    const search = await base.service.searchKnowledge(alpha, "占位令牌");
    assert.equal(search.total, 0);
    const all = await publishedItems(base.service);
    assert.equal(JSON.stringify(all).includes("TEST-ONLY-SYNTHETIC-VALUE"), false);
    assert.equal(JSON.stringify(all).includes("TEST-ONLY-SYNTHETIC-VALUE"), false);
  });

  await t.test("撤回后查询默认排除，get_item 返回墓碑且不泄露旧正文，无权主体看不到", async () => {
    const search = await base.service.searchKnowledge(alpha, "发布通知");
    assert.equal(search.total, 0);
    const tombstone = await base.service.getItem(alpha, base.withdrawnItemId);
    assert.equal(tombstone.status, "withdrawn");
    assert.equal(tombstone.key, "aurora.notice.channel");
    assert.equal(tombstone.currentVersion, 2);
    assert.equal("statement" in tombstone, false);
    assert.equal("evidence" in tombstone, false);
    assert.ok(tombstone.withdrawalReason?.includes("撤回"));
    await assert.rejects(() => base.service.getItem(beta, base.withdrawnItemId), (error: any) => error.code === "NOT_FOUND");
    await assert.rejects(
      () => base.service.withdrawItem(admin, base.withdrawnItemId, "再次撤回"),
      (error: any) => error.code === "ITEM_ALREADY_WITHDRAWN"
    );
    const versions = await base.service.listItemVersionsForTest(base.withdrawnItemId);
    assert.deepEqual(versions.map((version) => version.version), [1, 2]);
    assert.equal(versions[0]?.status, "published");
    assert.equal(versions[1]?.status, "withdrawn");
    assert.equal(versions[1]?.statement, "");
  });

  await t.test("只读 search/get/related 返回当前版本、证据定位符、适用范围并可定位来源行", async () => {
    const gatewayId = await itemIdByKey(base.service, "aurora.gateway.default-port");
    const search = await base.service.searchKnowledge(alpha, "晨星网关默认端口", {
      appliesTo: { product: "aurora", region: "north" }
    });
    assert.ok(search.total >= 1);
    const item = search.results[0]!;
    assert.equal(item.key, "aurora.gateway.default-port");
    assert.equal(item.currentVersion, 1);
    assert.equal(item.freshness, "fresh");
    assert.deepEqual(item.appliesTo, { product: "aurora", region: "north" });
    assert.equal(item.evidence.length, 1);
    assert.equal(item.evidence[0]?.sourceState, "current");
    assert.equal(item.evidence[0]?.sourceCurrentRevision, 1);
    assert.match(item.evidence[0]!.locator, /^callerwiki:\/\/source\/doc-aurora-gateway@1#L\d+-L\d+$/);
    assert.ok(item.evidence[0]!.excerpt.includes("9443"));
    assert.equal("path" in item.evidence[0]!, false, "只读 API 不应返回源文件路径");

    const fetched = await base.service.getItem(alpha, gatewayId);
    assert.equal(fetched.status, "published");
    assert.equal(fetched.itemId, gatewayId);

    const locator = await base.service.resolveSourceLocator(alpha, item.evidence[0]!.locator);
    assert.equal(locator.docId, "doc-aurora-gateway");
    assert.equal(locator.revision, 1);
    assert.equal(locator.path, "vault/notes/aurora/晨星网关接入.md");
    assert.equal(locator.isCurrent, true);
    assert.ok(locator.excerpt.includes("9443"));
    await assert.rejects(
      () => base.service.resolveSourceLocator(beta, item.evidence[0]!.locator),
      (error: any) => error.code === "NOT_FOUND"
    );
    await assert.rejects(() => base.service.getItem(beta, gatewayId), (error: any) => error.code === "NOT_FOUND");

    const related = await base.service.getRelated(alpha, gatewayId);
    assert.equal(related.length, 1);
    assert.equal(related[0]?.item.key, "aurora.ledger.retention");
    assert.equal(related[0]?.relation.direction, "outgoing");
    assert.ok(related[0]?.relation.statement.includes("依赖青禾账本"));
    await assert.rejects(() => base.service.getRelated(beta, gatewayId), (error: any) => error.code === "NOT_FOUND");
    await assert.rejects(
      () => base.service.getRelated(alpha, base.withdrawnItemId),
      (error: any) => error.code === "NOT_FOUND"
    );
  });

  await t.test("网页编辑乐观锁：旧 revision 冲突、磁盘漂移冲突、源变化后旧知识 stale 且需重新审核", async () => {
    const original = await base.service.getDoc(alpha, "doc-aurora-gateway");
    assert.equal(original.revision, 1);
    const updatedContent = original.content.replace("默认端口为 9443", "默认端口为 9444");
    assert.notEqual(updatedContent, original.content);
    base.clock.advanceSeconds(10);
    const saved = await base.service.saveDocument(alpha, "doc-aurora-gateway", {
      baseRevision: 1,
      content: updatedContent
    });
    assert.equal(saved.revision, 2);
    assert.equal(saved.contentHash === original.contentHash, false);
    const diskText = await base.adapter.readText("vault/notes/aurora/晨星网关接入.md");
    assert.ok(diskText?.includes("9444"));

    await assert.rejects(
      () => base.service.saveDocument(alpha, "doc-aurora-gateway", { baseRevision: 1, content: original.content }),
      (error: any) =>
        error.code === "REVISION_CONFLICT" &&
        error.details.currentRevision === 2 &&
        String(error.details.currentContent).includes("9444")
    );
    assert.ok((await base.service.getDoc(alpha, "doc-aurora-gateway")).content.includes("9444"));

    const staleSearch = await base.service.searchKnowledge(alpha, "默认端口");
    assert.equal(staleSearch.total, 0);
    assert.ok(staleSearch.excludedStaleCount >= 1);
    const includeStale = await base.service.searchKnowledge(alpha, "默认端口", { includeStale: true });
    assert.equal(includeStale.total, 1);
    assert.equal(includeStale.results[0]?.freshness, "stale");
    assert.equal(includeStale.results[0]?.currentVersion, 1);
    assert.equal(includeStale.results[0]?.statement.includes("9443"), true);
    assert.equal(includeStale.results[0]?.evidence[0]?.sourceState, "stale");
    assert.equal(includeStale.results[0]?.evidence[0]?.sourceCurrentRevision, 2);

    const compileAfterEdit = await base.service.compileCandidates();
    assert.ok(compileAfterEdit.candidatesCreated >= 1);
    const pending = await base.service.listCandidates(admin, "pending");
    const updateCandidate = pending.find(
      (candidate) => candidate.itemKey === "aurora.gateway.default-port" && candidate.operation === "upsert"
    );
    assert.ok(updateCandidate);
    assert.equal(updateCandidate?.proposedVersion, 2);
    assert.equal(updateCandidate?.baseItemVersion, 1);
    assert.deepEqual(updateCandidate?.baseSourceRevisions, { "doc-aurora-gateway": 2 });
    assert.ok(updateCandidate?.statement.includes("9444"));
    const gatewayItemId = await itemIdByKey(base.service, "aurora.gateway.default-port");
    const published = await base.service.approveCandidate(admin, updateCandidate!.id, "源更新审核通过");
    assert.equal(published.version, 2);
    assert.ok(published.statement.includes("9444"));
    const freshSearch = await base.service.searchKnowledge(alpha, "默认端口");
    assert.equal(freshSearch.total, 1);
    assert.equal(freshSearch.results[0]?.currentVersion, 2);
    assert.equal(freshSearch.results[0]?.statement.includes("9444"), true);
    assert.equal(freshSearch.results[0]?.freshness, "fresh");
    assert.equal(freshSearch.results[0]?.itemId, gatewayItemId);

    // 批准其余由同一次源变更产生的干净候选，避免它们影响后续断言。
    await approveCleanCandidates(base.service);

    // 绕过服务直接模拟 FNS 或其他进程写入磁盘：网页旧版本保存必须检测磁盘漂移。
    const changelogPath = "vault/notes/aurora/变更记录.md";
    const changelogBefore = await base.service.getDoc(alpha, "doc-aurora-changelog");
    const externalContent = `${changelogBefore.content}\n\n外部编辑标记：本次修改未经过网页服务。\n`;
    await base.adapter.writeTextAtomic(changelogPath, externalContent);
    await assert.rejects(
      () =>
        base.service.saveDocument(alpha, "doc-aurora-changelog", {
          baseRevision: changelogBefore.revision,
          content: changelogBefore.content
        }),
      (error: any) =>
        error.code === "SOURCE_DRIFT" &&
        error.details.diskDrift === true &&
        String(error.details.currentContent).includes("外部编辑标记")
    );
    assert.ok((await base.adapter.readText(changelogPath))?.includes("外部编辑标记"));
    const reconcileAfterExternal = await base.service.reconcileSources();
    assert.ok(reconcileAfterExternal.updated >= 1);
    const changelogAfter = await base.service.getDoc(alpha, "doc-aurora-changelog");
    assert.equal(changelogAfter.revision, changelogBefore.revision + 1);
    assert.ok(changelogAfter.content.includes("外部编辑标记"));
    await assert.rejects(
      () =>
        base.service.saveDocument(alpha, "doc-aurora-changelog", {
          baseRevision: changelogBefore.revision,
          content: changelogBefore.content
        }),
      (error: any) => error.code === "REVISION_CONFLICT"
    );
    const savedAfterReconcile = await base.service.saveDocument(alpha, "doc-aurora-changelog", {
      baseRevision: changelogAfter.revision,
      content: changelogAfter.content.replace("外部编辑标记：本次修改未经过网页服务。", "外部编辑已由审核人合并。")
    });
    assert.equal(savedAfterReconcile.revision, changelogAfter.revision + 1);
  });

  await t.test("源删除后拒绝静默服务：查询标记 source-missing，编译器提出撤回候选，审核后原子撤回", async () => {
    const releaseItemId = await itemIdByKey(base.service, "aurora.release.steps");
    const removed = await base.adapter.removeText("vault/notes/aurora/发布流程.md");
    assert.equal(removed, true);
    const reconcile = await base.service.reconcileSources();
    assert.equal(reconcile.deleted, 1);
    const beforeReview = await base.service.searchKnowledge(alpha, "发布流程", {
      appliesTo: { product: "aurora", region: "north" }
    });
    assert.equal(beforeReview.total, 0);
    assert.ok(beforeReview.excludedStaleCount >= 1);
    const withStale = await base.service.searchKnowledge(alpha, "发布流程", {
      appliesTo: { product: "aurora", region: "north" },
      includeStale: true
    });
    assert.equal(withStale.total, 1);
    assert.equal(withStale.results[0]?.freshness, "source-missing");
    const before = await base.service.getItem(alpha, releaseItemId);
    assert.equal(before.status, "published");
    assert.equal(before.freshness, "source-missing");

    const compile = await base.service.compileCandidates();
    assert.ok(compile.withdrawalsProposed >= 1);
    const pending = await base.service.listCandidates(admin, "pending");
    const withdrawCandidate = pending.find(
      (candidate) => candidate.itemKey === "aurora.release.steps" && candidate.operation === "withdraw"
    );
    assert.ok(withdrawCandidate);
    assert.equal(withdrawCandidate?.baseItemVersion, 1);
    assert.equal(withdrawCandidate?.proposedVersion, 2);
    const withdrawn = await base.service.approveCandidate(admin, withdrawCandidate!.id, "源删除后审核撤回");
    assert.equal(withdrawn.status, "withdrawn");
    assert.equal(withdrawn.version, 2);
    assert.equal(withdrawn.statement, "");
    const tombstone = await base.service.getItem(alpha, releaseItemId);
    assert.equal(tombstone.status, "withdrawn");
    assert.equal((await base.service.searchKnowledge(alpha, "发布流程", { appliesTo: { product: "aurora", region: "north" } })).total, 0);
    assert.equal((await base.service.searchKnowledge(alpha, "发布流程", { appliesTo: { product: "aurora", region: "north" }, includeStale: true })).total, 0);
  });

  await t.test("数据目录复制恢复后可继续只读查询，撤回与版本历史保持", async () => {
    const copyDir = makeTempDir("callerwiki-p0-copy-");
    try {
      fs.cpSync(base.dataDir, copyDir, { recursive: true });
      const clock = createTestClock();
      const adapter = new FileStorageAdapter(copyDir, { clock: clock.clock });
      const restored = new CallerWikiService(adapter, { clock: clock.clock });
      await restored.init();
      const search = await restored.searchKnowledge(alpha, "默认端口");
      assert.equal(search.total, 1);
      assert.equal(search.results[0]?.currentVersion, 2);
      assert.ok(search.results[0]?.statement.includes("9444"));
      const tombstone = await restored.getItem(alpha, base.withdrawnItemId);
      assert.equal(tombstone.status, "withdrawn");
      const releaseId = await itemIdByKey(base.service, "aurora.release.steps", admin).catch(() => null);
      assert.equal(releaseId, null, "已撤回项不再出现在只读检索中");
      const versions = await restored.listItemVersionsForTest(base.withdrawnItemId);
      assert.equal(versions.length, 2);
    } finally {
      cleanupDir(copyDir);
    }
  });
});

test("同一份 fixture 在全新数据目录得到相同的候选/发布摘要（重复性）", async () => {
  const clockA = createTestClock();
  const ctxA = await createTestContext({ clock: clockA });
  const clockB = createTestClock();
  const ctxB = await createTestContext({ clock: clockB });
  try {
    const reportA = await seedAndCompile(ctxA);
    const reportB = await seedAndCompile(ctxB);
    assert.deepEqual(reportA, reportB);
    const candidatesA = await ctxA.service.listCandidates(principal("admin-reviewer"));
    const candidatesB = await ctxB.service.listCandidates(principal("admin-reviewer"));
    assert.deepEqual(candidatesA, candidatesB);
    assert.deepEqual(
      await approveCleanCandidates(ctxA.service),
      await approveCleanCandidates(ctxB.service)
    );
    const itemsA = await publishedItems(ctxA.service);
    const itemsB = await publishedItems(ctxB.service);
    assert.deepEqual(itemsA, itemsB);
    const stable = await ctxA.service.searchKnowledge(principal("alpha-reader"), "晨星网关");
    const stableB = await ctxB.service.searchKnowledge(principal("alpha-reader"), "晨星网关");
    assert.deepEqual(stable, stableB);
    const reportAgainA = await ctxA.service.compileCandidates();
    const reportAgainB = await ctxB.service.compileCandidates();
    assert.deepEqual(reportAgainA, reportAgainB);
    assert.equal(reportAgainA.candidatesCreated, 0);
  } finally {
    ctxA.cleanup();
    ctxB.cleanup();
  }
});
