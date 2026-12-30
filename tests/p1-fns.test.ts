import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createMcpHandler } from "../src/mcp.ts";
import { validateFnsConfig, FnsClient, FnsClientError, validateFnsPath } from "../src/fns-client.ts";
import { normalizeMarkdown } from "../src/frontmatter.ts";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import { cleanupDir, createTestClock, itemIdByKey, makeTempDir, principal } from "./helpers.ts";
import { createFnsTestContext, approveAllClean } from "./p1-helpers.ts";

function currentSources(
  fixture: { notes: Map<string, { path: string; content: string; deleted: boolean }> },
  nonDeletedOnly = true
): Array<[string, string]> {
  return [...fixture.notes.values()]
    .filter((note) => !nonDeletedOnly || !note.deleted)
    .sort((left, right) => left.path.localeCompare(right.path))
    .map((note) => [note.path, normalizeMarkdown(note.content)]);
}

async function snapshotSources(ctx: Awaited<ReturnType<typeof createFnsTestContext>>): Promise<Array<[string, string]>> {
  const docs = await ctx.service.listDocs(principal("admin-reviewer"));
  const result: Array<[string, string]> = [];
  for (const summary of docs) {
    const doc = await ctx.service.getDoc(principal("admin-reviewer"), summary.docId);
    result.push([doc.path.slice("vault/".length), doc.content]);
  }
  return result.sort(([left], [right]) => left.localeCompare(right));
}

test("FNS 3.7.2 分页双读：12 篇虚构笔记/3 附件完整进入快照，恢复后仍可读", async (t) => {
  const ctx = await createFnsTestContext({ pageSize: 5 });
  t.after(() => ctx.close());
  const admin = principal("admin-reviewer");
  const alpha = principal("alpha-reader");
  const beta = principal("beta-reader");

  const first = await ctx.sync.sync();
  assert.equal(first.status.state, "ok");
  assert.equal(first.status.notes, 12);
  assert.equal(first.status.attachments, 3);
  assert.ok(first.status.pagesRead > 0);
  assert.equal(first.commit.reconcile.created, 12);
  const notesRequests = ctx.fixture.requests.filter((request) => request.pathname === "/api/notes");
  assert.ok(notesRequests.length >= 8, "12 条/每页 5 条应完整双读并探测分页边界");
  assert.ok(notesRequests.every((request) => request.query.get("vault") === ctx.fixture.vault));
  assert.ok(notesRequests.every((request) => request.query.get("pageSize") === "5"));
  assert.equal(JSON.stringify(first.status).includes(ctx.fixture.token), false);
  assert.equal(JSON.stringify(first.commit).includes(ctx.fixture.token), false);

  const docs = await ctx.service.listDocs(admin);
  assert.equal(docs.length, 12);
  for (const note of ctx.fixture.notes.values()) {
    const doc = docs.find((entry) => entry.path === `vault/${note.path}`);
    assert.ok(doc, `应导入 ${note.path}`);
    const full = await ctx.service.getDoc(admin, doc!.docId);
    assert.equal(full.content, normalizeMarkdown(note.content), "原始 Markdown 仅做换行/BOM 规范化，内容必须无损");
  }
  const attachments = await ctx.service.listDocAttachments(alpha, "doc-aurora-gateway");
  assert.equal(attachments.length, 1);
  assert.equal(attachments[0]?.name, "晨星拓扑.svg");
  assert.equal(attachments[0]?.mime, "image/svg+xml");
  const blob = await ctx.service.getDocAttachmentBlob(alpha, "doc-aurora-gateway", attachments[0]!.sha256);
  assert.deepEqual(blob.data, ctx.fixture.files.get("attachments/晨星拓扑.svg")!.data);
  await assert.rejects(
    () => ctx.service.getDocAttachmentBlob(beta, "doc-aurora-gateway", attachments[0]!.sha256),
    (error: any) => error.code === "NOT_FOUND"
  );

  // The mirror is snapshot input, not a second write target: a normal reconcile must
  // still resolve FNS attachments by protected hash/index and find unchanged sources.
  const reconcile = await ctx.service.reconcileSources();
  assert.equal(reconcile.scanned, 12);
  assert.equal(reconcile.unchanged, 12);
  assert.equal(reconcile.errors.length, 0);

  const report = await ctx.service.compileCandidates();
  assert.equal(report.scannedSources, 12);
  assert.equal(report.candidatesCreated, 21);
  assert.equal(report.candidatesQuarantined, 1);
  assert.deepEqual(report.conflicts, []);
  await approveAllClean(ctx.service);
  const current = await ctx.service.searchKnowledge(admin, "", { includeStale: true });
  assert.equal(current.total, 20);

  const copyDir = makeTempDir("callerwiki-p1-fns-restore-");
  try {
    fs.cpSync(ctx.dataDir, copyDir, { recursive: true });
    const adapter = new FileStorageAdapter(copyDir, { clock: createTestClock().clock });
    const restored = new CallerWikiService(adapter);
    await restored.init();
    const restoredDocs = await restored.listDocs(admin);
    assert.equal(restoredDocs.length, 12);
    const restoredSources: Array<[string, string]> = [];
    for (const summary of restoredDocs) {
      const doc = await restored.getDoc(admin, summary.docId);
      restoredSources.push([doc.path.slice("vault/".length), doc.content]);
    }
    restoredSources.sort(([left], [right]) => left.localeCompare(right));
    assert.deepEqual(restoredSources, currentSources(ctx.fixture));
    assert.equal((await restored.searchKnowledge(alpha, "默认端口")).results[0]?.key, "aurora.gateway.default-port");
  } finally {
    cleanupDir(copyDir);
  }
});

test("FNS 分页/业务失败与读取期间变更均 fail closed，不把部分页当删除", async (t) => {
  const ctx = await createFnsTestContext({ pageSize: 5 });
  t.after(() => ctx.close());
  const admin = principal("admin-reviewer");
  await ctx.sync.sync();
  await ctx.service.compileCandidates();
  await approveAllClean(ctx.service);
  const beforeSources = await snapshotSources(ctx);
  const beforeLive = await ctx.service.searchKnowledge(admin, "", { includeStale: true });
  assert.equal(beforeLive.total, 20);

  // Two consecutive partial failures consume both snapshot attempts. Nothing from page
  // one may be committed as a deletion and published facts stay untouched.
  ctx.fixture.failNext("/api/notes", { page: 2, count: 2, httpStatus: 500, code: 500 });
  await assert.rejects(
    () => ctx.sync.sync(),
    (error: any) => error.code === "FNS_HTTP_ERROR"
  );
  assert.deepEqual(await snapshotSources(ctx), beforeSources);
  assert.equal((await ctx.service.searchKnowledge(admin, "", { includeStale: true })).total, 20);
  assert.equal((await ctx.sync.getStatus()).state, "error");
  assert.equal((await ctx.sync.getStatus()).lastError?.code, "FNS_HTTP_ERROR");

  let badPages = 0;
  ctx.fixture.hooks.afterListPage = async (request, payload) => {
    if (request.pathname === "/api/notes" && request.query.get("page") === "2") {
      badPages += 1;
      if (Array.isArray(payload.list) && payload.list.length > 0) {
        payload.list.push(payload.list[0]);
      }
    }
  };
  await assert.rejects(
    () => ctx.sync.sync(),
    (error: any) => error.code === "FNS_PAGINATION_INVALID" || error.code === "FNS_PAGINATION_DUPLICATE"
  );
  assert.ok(badPages > 0);
  ctx.fixture.hooks.afterListPage = undefined;
  assert.deepEqual(await snapshotSources(ctx), beforeSources);
  assert.equal((await ctx.service.searchKnowledge(admin, "", { includeStale: true })).total, 20);

  // Mutating the upstream after each first listing forces detail/list fingerprint
  // mismatches. Both attempts fail, so the prior snapshot remains exactly intact.
  let mutations = 0;
  ctx.fixture.hooks.afterListPage = async (request) => {
    if (request.pathname === "/api/notes" && request.query.get("page") === "1" && mutations < 2) {
      mutations += 1;
      const notePath = "notes/aurora/变更记录.md";
      const current = ctx.fixture.notes.get(notePath)!.content;
      ctx.fixture.updateNote(notePath, `${current}\n<!-- FNS 并发修改 ${mutations} -->`);
    }
  };
  await assert.rejects(
    () => ctx.sync.sync(),
    (error: any) => error.code === "FNS_SNAPSHOT_CHANGED"
  );
  ctx.fixture.hooks.afterListPage = undefined;
  assert.deepEqual(await snapshotSources(ctx), beforeSources);
  assert.equal((await ctx.service.searchKnowledge(admin, "", { includeStale: true })).total, 20);

  const recovered = await ctx.sync.sync();
  assert.equal(recovered.status.state, "ok");
  const after = await snapshotSources(ctx);
  assert.notDeepEqual(after, beforeSources);
  assert.ok(after.some(([notePath, raw]) => notePath.includes("变更记录") && raw.includes("FNS 并发修改")));
});

test("FNS 私有配置、HTTP 200 业务失败、路径边界与令牌不泄漏", async (t) => {
  assert.throws(
    () => validateFnsConfig({ baseUrl: "https://fns.example.com", vault: "synthetic", token: "x".repeat(24) }),
    (error: any) => error.code === "FNS_PUBLIC_URL_FORBIDDEN"
  );
  assert.throws(
    () => validateFnsConfig({ baseUrl: "http://fixture-user@127.0.0.1:9000", vault: "synthetic", token: "x".repeat(24) }),
    (error: any) => error.code === "FNS_CONFIG_INVALID"
  );
  assert.throws(
    () => validateFnsConfig({ baseUrl: "http://127.0.0.1:9000", vault: "", token: "x".repeat(24) }),
    (error: any) => error.code === "FNS_CONFIG_INVALID"
  );
  assert.throws(
    () => validateFnsConfig({ baseUrl: "http://127.0.0.1:9000", vault: "synthetic", token: "short" }),
    (error: any) => error.code === "FNS_CONFIG_INVALID"
  );
  assert.equal(validateFnsPath("notes/中文 路径/普通文档.md", "note"), "notes/中文 路径/普通文档.md");
  for (const invalid of [
    "../escape.md",
    "/absolute.md",
    "C:/absolute.md",
    ".obsidian/workspace.md",
    ".git/config.md",
    "notes/build/out.md",
    "notes/node_modules/x.md",
    "notes/nope.txt"
  ]) {
    assert.throws(() => validateFnsPath(invalid, "note"), (error: any) => error.code === "FNS_PATH_INVALID" || error.code === "FNS_PATH_RESERVED");
  }

  const good = new FnsClient(
    validateFnsConfig({
      baseUrl: "http://127.0.0.1:1",
      vault: "synthetic",
      token: "synthetic-wrong-token-not-real-0000",
      timeoutMs: 500
    })
  );
  assert.ok(good instanceof FnsClient);

  const ctx = await createFnsTestContext({ loadFixture: false });
  t.after(() => ctx.close());
  ctx.fixture.setNote(
    "notes/试验/业务失败.md",
    "---\nid: doc-business-failure\ntitle: 业务失败\ntype: note\naccess: [team:alpha]\nappliesTo:\n  product: synthetic\nattachments: []\n---\n正文\n"
  );
  // The fixture enforces Authorization Bearer + X-Client WebGui + X-Client-Name
  // for every endpoint, and this HTTP-200 body must still be rejected.
  ctx.fixture.failNext("/api/notes", {
    count: 1,
    httpStatus: 200,
    body: { code: 307, status: false, message: "unauthorized synthetic", data: null }
  });
  await assert.rejects(
    () => ctx.sync.sync(),
    (error: any) => error.code === "FNS_BUSINESS_ERROR" && error.upstreamCode === 307
  );
  const status = await ctx.sync.getStatus();
  assert.equal(status.state, "error");
  assert.equal(status.lastError?.code, "FNS_BUSINESS_ERROR");
  assert.equal(JSON.stringify(status).includes(ctx.fixture.token), false);
  assert.equal((await ctx.service.listDocs(principal("admin-reviewer"))).length, 0);

  ctx.fixture.notes.set("../逃逸.md", {
    path: "../逃逸.md",
    pathHash: "synthetic",
    content: "---\nid: doc-escape\ntitle: 逃逸\ntype: note\naccess: [team:alpha]\nappliesTo:\n  product: synthetic\n---\n正文\n",
    revision: 1,
    deleted: false
  });
  await assert.rejects(
    () => ctx.sync.sync(),
    (error: any) => error instanceof FnsClientError && error.code === "FNS_PATH_INVALID"
  );
  ctx.fixture.notes.delete("../逃逸.md");
  assert.equal((await ctx.service.listDocs(principal("admin-reviewer"))).length, 0);
});

test("FNS 正常删除与范围降权立即撤回已发布内容（无需等待下一次编译）", async (t) => {
  const ctx = await createFnsTestContext({ pageSize: 5 });
  t.after(() => ctx.close());
  const admin = principal("admin-reviewer");
  const alpha = principal("alpha-reader");
  await ctx.sync.sync();
  await ctx.service.compileCandidates();
  await approveAllClean(ctx.service);
  const releaseId = await itemIdByKey(ctx.service, "aurora.release.steps");
  const gatewayId = await itemIdByKey(ctx.service, "aurora.gateway.default-port");

  ctx.fixture.softDeleteNote("notes/aurora/发布流程.md");
  const deleted = await ctx.sync.sync();
  assert.ok(deleted.commit.revokedItemIds.includes(releaseId));
  assert.equal((await ctx.service.searchKnowledge(alpha, "发布流程", { appliesTo: { product: "aurora", region: "north" } })).total, 0);
  assert.equal(
    (await ctx.service.searchKnowledge(alpha, "发布流程", { appliesTo: { product: "aurora", region: "north" }, includeStale: true })).total,
    0
  );
  const releaseTombstone = await ctx.service.getItem(alpha, releaseId);
  assert.equal(releaseTombstone.status, "withdrawn");
  assert.equal("statement" in releaseTombstone, false);
  assert.equal("evidence" in releaseTombstone, false);
  assert.ok(releaseTombstone.currentVersion >= 2);

  const gatewayPath = "notes/aurora/晨星网关接入.md";
  const gatewayRaw = ctx.fixture.notes.get(gatewayPath)!.content;
  assert.match(gatewayRaw, /access: \[team:alpha\]/);
  ctx.fixture.updateNote(gatewayPath, gatewayRaw.replace("access: [team:alpha]", "access: [team:gamma]"));
  const downgraded = await ctx.sync.sync();
  assert.ok(downgraded.commit.revokedItemIds.includes(gatewayId));
  assert.equal((await ctx.service.searchKnowledge(alpha, "默认端口")).total, 0);
  assert.equal((await ctx.service.searchKnowledge(alpha, "默认端口", { includeStale: true })).total, 0);
  const gatewayTombstone = await ctx.service.getItem(alpha, gatewayId);
  assert.equal(gatewayTombstone.status, "withdrawn");
  await assert.rejects(() => ctx.service.getDoc(alpha, "doc-aurora-gateway"), (error: any) => error.code === "NOT_FOUND");
  await assert.rejects(
    () => ctx.service.listDocAttachments(alpha, "doc-aurora-gateway"),
    (error: any) => error.code === "NOT_FOUND"
  );
  // The unresolved pending candidates may still exist, but only a reviewer can act on
  // them and they cannot resurrect the withdrawn current item.
  const pending = await ctx.service.listCandidates(admin, "pending");
  const stale = pending.find((candidate) => candidate.itemId === gatewayId);
  if (stale) {
    await assert.rejects(
      () => ctx.service.approveCandidate(admin, stale.id, "不应成功"),
      (error: any) => error.code === "ITEM_VERSION_CONFLICT" || error.code === "CANDIDATE_STALE_SOURCE"
    );
  }
});

test("回归 A→B→编译前撤回 B：精确查询/搜索/上下文/MCP 不得从历史回退到 A", async (t) => {
  const ctx = await createFnsTestContext({ loadFixture: false, pageSize: 2 });
  t.after(() => ctx.close());
  const admin = principal("admin-reviewer");
  const alpha = principal("alpha-reader");
  const notePath = "notes/试验/服务事实.md";
  const noteA = [
    "---",
    "id: doc-synthetic-service-fact",
    "title: 合成服务事实",
    "type: note",
    "access: [team:alpha]",
    "appliesTo:",
    "  product: synthetic",
    "  region: test",
    "attachments: []",
    "tags: [回归]",
    "---",
    "",
    "# 合成服务事实",
    "",
    "- 【事实】key=synthetic.service.current :: 合成服务当前值为 A。",
    ""
  ].join("\n");
  ctx.fixture.setNote(notePath, noteA);
  await ctx.sync.sync();
  await ctx.service.compileCandidates();
  let pending = await ctx.service.listCandidates(admin, "pending");
  let candidate = pending.find((entry) => entry.itemKey === "synthetic.service.current");
  assert.ok(candidate);
  const itemId = candidate!.itemId;
  const a = await ctx.service.approveCandidate(admin, candidate!.id, "发布合成值 A");
  assert.equal(a.version, 1);
  assert.ok(a.statement.includes("当前值为 A"));
  assert.equal((await ctx.service.searchKnowledge(alpha, "合成服务事实")).results[0]?.statement.includes("当前值为 A"), true);
  assert.equal((await ctx.service.getItem(alpha, itemId) as any).statement.includes("当前值为 A"), true);
  assert.ok(JSON.stringify(await ctx.service.getContextPack(alpha, "合成服务事实")).includes("当前值为 A"));

  const noteB = noteA.replace("当前值为 A", "当前值为 B");
  ctx.fixture.updateNote(notePath, noteB);
  await ctx.sync.sync();
  const staleResult = await ctx.service.searchKnowledge(alpha, "合成服务事实");
  assert.equal(staleResult.total, 0);
  assert.ok(staleResult.excludedStaleCount >= 1, "B 尚未审核时旧 A 只能显式按 stale 查看，不能作为当前结果");
  await ctx.sync.compileCandidates();
  pending = await ctx.service.listCandidates(admin, "pending");
  candidate = pending.find((entry) => entry.itemKey === "synthetic.service.current" && entry.operation === "upsert");
  assert.ok(candidate);
  const b = await ctx.service.approveCandidate(admin, candidate!.id, "发布合成值 B");
  assert.equal(b.version, 2);
  assert.ok(b.statement.includes("当前值为 B"));
  assert.equal((await ctx.service.searchKnowledge(alpha, "合成服务事实")).results[0]?.statement.includes("当前值为 B"), true);
  assert.ok(JSON.stringify(await ctx.service.getContextPack(alpha, "合成服务事实")).includes("当前值为 B"));

  // No compile call after deleting B. The immediately committed tombstone must win;
  // retained itemVersions (A/B) are audit-only and never a read fallback.
  ctx.fixture.softDeleteNote(notePath);
  const revoked = await ctx.sync.sync();
  assert.ok(revoked.commit.revokedItemIds.includes(itemId));
  const tombstone = await ctx.service.getItem(alpha, itemId);
  assert.equal(tombstone.status, "withdrawn");
  assert.equal(tombstone.currentVersion, 3);
  assert.equal("statement" in tombstone, false);
  assert.equal("evidence" in tombstone, false);
  const finals = [
    await ctx.service.searchKnowledge(alpha, "合成服务事实"),
    await ctx.service.searchKnowledge(alpha, "合成服务事实", { includeStale: true }),
    await ctx.service.getContextPack(alpha, "合成服务事实"),
    tombstone
  ];
  const serialized = JSON.stringify(finals);
  assert.equal(serialized.includes("当前值为 A"), false);
  assert.equal(serialized.includes("当前值为 B"), false);
  assert.equal((await ctx.service.searchKnowledge(alpha, "合成服务事实")).total, 0);
  assert.equal((await ctx.service.getContextPack(alpha, "合成服务事实")).results.length, 0);
  const versions = await ctx.service.listItemVersionsForTest(itemId);
  assert.deepEqual(versions.map((entry) => entry.version), [1, 2, 3]);
  assert.ok(versions[0]?.statement.includes("当前值为 A"));
  assert.ok(versions[1]?.statement.includes("当前值为 B"));
  assert.equal(versions[2]?.status, "withdrawn");
  assert.equal(versions[2]?.statement, "");

  const handle = createMcpHandler(ctx.service, alpha, { p1: true });
  const initialized = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.ok((initialized?.result as any).capabilities.resources);
  const list = await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.ok((list?.result as any).tools.some((tool: any) => tool.name === "get_context_pack"));
  const call = (await handle({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "get_context_pack", arguments: { query: "合成服务事实" } }
  })) as any;
  assert.equal(call.result.structuredContent.total, 0);
  assert.equal(call.result.content[0].text.includes("当前值为 A"), false);
  assert.equal(call.result.content[0].text.includes("当前值为 B"), false);
  const resources = (await handle({ jsonrpc: "2.0", id: 4, method: "resources/list" })) as any;
  const itemUri = `callerwiki://knowledge/item/${encodeURIComponent(itemId)}`;
  assert.equal(resources.result.resources.some((resource: any) => resource.uri === itemUri), false);
  assert.equal(JSON.stringify(resources.result).includes("当前值为 A"), false);
  const readTombstone = (await handle({
    jsonrpc: "2.0",
    id: 5,
    method: "resources/read",
    params: { uri: itemUri }
  })) as any;
  assert.equal(readTombstone.result.contents[0].text.includes("当前值为 A"), false);
  assert.ok(readTombstone.result.contents[0].text.includes('"status": "withdrawn"'));
  const catalog = (await handle({
    jsonrpc: "2.0",
    id: 6,
    method: "resources/read",
    params: { uri: "callerwiki://knowledge/catalog" }
  })) as any;
  assert.equal(catalog.result.contents[0].text.includes("当前值为 A"), false);
  assert.equal(catalog.result.contents[0].text.includes("当前值为 B"), false);
  const exact = (await handle({
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: { name: "get_item", arguments: { itemId } }
  })) as any;
  assert.equal(exact.result.structuredContent.status, "withdrawn");
  assert.equal(exact.result.content[0].text.includes("当前值为 A"), false);
});

test("FNS 条件保存/改名/新建/删除：revision 冲突保草稿、稳定 ID 改名不变、createOnly 防重名", async (t) => {
  const ctx = await createFnsTestContext({ pageSize: 5 });
  t.after(() => ctx.close());
  const alpha = principal("alpha-reader");
  const admin = principal("admin-reviewer");
  await ctx.sync.sync();
  const docId = "doc-aurora-changelog";
  const fnsPath = "notes/aurora/变更记录.md";
  const original = await ctx.service.getDoc(alpha, docId);
  assert.equal(original.revision, 1);
  assert.ok(original.content.includes("2.4.0"));

  // External FNS writer wins first. A stale web draft must not overwrite it and no
  // snapshot/draft is persisted by the failed save.
  const external = original.content.replace("2.4.0", "2.4.9");
  ctx.fixture.updateNote(fnsPath, external);
  const draft = original.content.replace("2.4.0", "2.4.1");
  await assert.rejects(
    () => ctx.sync.saveDocument(alpha, docId, { baseRevision: 1, content: draft }),
    (error: any) =>
      error.code === "FNS_REVISION_CONFLICT" &&
      error.details.currentRevision === 2 &&
      String(error.details.currentContent).includes("2.4.9")
  );
  assert.ok(ctx.fixture.notes.get(fnsPath)!.content.includes("2.4.9"));
  assert.equal(ctx.fixture.notes.get(fnsPath)!.content.includes("2.4.1"), false);
  const localAfterConflict = await ctx.service.getDoc(alpha, docId);
  assert.equal(localAfterConflict.revision, 1);
  assert.ok(localAfterConflict.content.includes("2.4.0"));

  await ctx.sync.sync();
  const current = await ctx.service.getDoc(alpha, docId);
  assert.equal(current.revision, 2);
  assert.ok(current.content.includes("2.4.9"));
  const saved = await ctx.sync.saveDocument(alpha, docId, { baseRevision: 2, content: draft });
  assert.equal(saved.revision, 3);
  assert.ok(saved.content.includes("2.4.1"));
  assert.ok(ctx.fixture.notes.get(fnsPath)!.content.includes("2.4.1"));
  await assert.rejects(
    () => ctx.sync.saveDocument(alpha, docId, { baseRevision: 2, content: external }),
    (error: any) => error.code === "REVISION_CONFLICT"
  );
  assert.ok(ctx.fixture.notes.get(fnsPath)!.content.includes("2.4.1"));
  const beforeNoRev = ctx.fixture.requests.length;
  await assert.rejects(
    () => ctx.client.updateNote(fnsPath, "---\nid: doc-aurora-changelog\n---\n无 revision", 0),
    (error: any) => error.code === "FNS_REVISION_REQUIRED"
  );
  assert.equal(ctx.fixture.requests.length, beforeNoRev, "无 revision 更新不得发出请求");

  const renamedPath = "notes/aurora/归档/变更记录-新.md";
  const renamed = await ctx.sync.renameDocument(alpha, docId, renamedPath, saved.revision);
  assert.equal(renamed.docId, docId);
  assert.equal(renamed.path, `vault/${renamedPath}`);
  assert.equal(renamed.revision, 4);
  assert.equal(ctx.fixture.notes.has(fnsPath), false);
  assert.ok(ctx.fixture.notes.get(renamedPath)?.content.includes("id: doc-aurora-changelog"));
  assert.equal((await ctx.service.getSourceSyncMeta(docId))?.fnsPath, renamedPath);

  await assert.rejects(
    () => ctx.sync.createDocument(alpha, {
      path: "notes/aurora/未确认.md",
      title: "未确认",
      type: "note",
      access: ["team:alpha"],
      appliesTo: { product: "aurora" },
      content: "正文",
      confirmOwn: false
    }),
    (error: any) => error.code === "VALIDATION_ERROR"
  );
  await assert.rejects(
    () => ctx.sync.createDocument(alpha, {
      path: "notes/aurora/越权.md",
      title: "越权",
      type: "note",
      access: ["team:beta"],
      appliesTo: { product: "aurora" },
      content: "正文",
      confirmOwn: true
    }),
    (error: any) => error.code === "FORBIDDEN"
  );
  const myPath = "notes/aurora/我的新笔记.md";
  const created = await ctx.sync.createDocument(alpha, {
    path: myPath,
    title: "我的新笔记",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora", region: "north" },
    content: "# 我的新笔记\n\n- 【事实】key=synthetic.new.fact :: 新建文档只能由用户本人确认。\n",
    confirmOwn: true
  });
  assert.match(created.docId, /^doc-[a-z0-9]{12}$/);
  assert.ok(created.content.includes(`id: ${created.docId}`));
  assert.ok(ctx.fixture.notes.get(myPath)?.content.includes(`id: ${created.docId}`));
  await assert.rejects(
    () => ctx.client.createNote(myPath, created.content),
    (error: any) => error.code === "FNS_REVISION_CONFLICT" && error.upstreamCode === 452
  );

  // Stale rename is also a conditional FNS write (452), leaving the upstream path intact.
  ctx.fixture.updateNote(myPath, `${created.content}\n外部并发标记\n`);
  await assert.rejects(
    () => ctx.sync.renameDocument(alpha, created.docId, "notes/aurora/再改名.md", created.revision),
    (error: any) => error.code === "FNS_REVISION_CONFLICT"
  );
  assert.ok(ctx.fixture.notes.has(myPath));
  assert.equal(ctx.fixture.notes.has("notes/aurora/再改名.md"), false);
  await ctx.sync.sync();
  const latest = await ctx.service.getDoc(alpha, created.docId);
  const deleted = await ctx.sync.deleteDocument(alpha, created.docId, latest.revision);
  assert.equal(deleted.deleted, true);
  assert.equal(ctx.fixture.notes.get(myPath)?.deleted, true);
  assert.equal((await ctx.service.listDocs(alpha)).some((doc) => doc.docId === created.docId), false);
  // Reviewer remains a role, not a request-header switch: data-scope permissions still use service principals.
  const reviewer = await ctx.service.getSourceSyncMeta(docId);
  assert.equal(reviewer?.fnsPath, renamedPath);
  assert.equal(admin.scopes.includes("reviewer"), true);
});

test("FNS 缺失/重复稳定 ID 进入待修复，不跨库静默合并也不提交部分来源", async (t) => {
  const ctx = await createFnsTestContext({ pageSize: 5 });
  t.after(() => ctx.close());
  const admin = principal("admin-reviewer");
  await ctx.sync.sync();
  const beforeSources = await snapshotSources(ctx);

  const brokenPath = "notes/试验/缺少稳定ID.md";
  ctx.fixture.setNote(brokenPath, "# 没有 frontmatter\n\n不应进入已审核来源。\n");
  await assert.rejects(
    () => ctx.sync.sync(),
    (error: any) => error.code === "FNS_SNAPSHOT_NEEDS_REPAIR" && Array.isArray(error.details.needsRepair)
  );
  let status = await ctx.sync.getStatus();
  assert.equal(status.state, "error");
  assert.ok(status.needsRepair.some((entry) => entry.path === brokenPath && entry.code === "MISSING_STABLE_ID"));
  assert.deepEqual(await snapshotSources(ctx), beforeSources);
  assert.equal((await ctx.service.listDocs(admin)).length, 12);

  ctx.fixture.notes.delete(brokenPath);
  const duplicatedPath = "notes/试验/重复稳定ID.md";
  const gatewayRaw = ctx.fixture.notes.get("notes/aurora/晨星网关接入.md")!.content;
  ctx.fixture.setNote(duplicatedPath, gatewayRaw);
  await assert.rejects(
    () => ctx.sync.sync(),
    (error: any) =>
      error.code === "FNS_SNAPSHOT_NEEDS_REPAIR" &&
      error.details.needsRepair.some((entry: any) => entry.path === duplicatedPath && entry.code.includes("DUPLICATE_STABLE_ID"))
  );
  status = await ctx.sync.getStatus();
  assert.ok(status.needsRepair.some((entry) => entry.path === "notes/aurora/晨星网关接入.md"));
  assert.deepEqual(await snapshotSources(ctx), beforeSources);
  assert.equal((await ctx.service.listDocs(admin)).length, 12);

  ctx.fixture.notes.delete(duplicatedPath);
  ctx.fixture.setNote(brokenPath, gatewayRaw.replace("id: doc-aurora-gateway", "id: doc-fixed-stable-id"));
  const repaired = await ctx.sync.sync();
  assert.equal(repaired.status.state, "ok");
  assert.equal((await ctx.service.listDocs(admin)).length, 13);
  assert.equal((await ctx.sync.getStatus()).needsRepair.length, 0);
});

test("FNS 附件限制：超限/类型不允许 fail closed，受保护哈希只按当前文档范围提供", async (t) => {
  const tooSmall = await createFnsTestContext({ loadFixture: true, maxAttachmentBytes: 64 });
  t.after(() => tooSmall.close());
  await assert.rejects(
    () => tooSmall.sync.sync(),
    (error: any) => error.code === "FNS_ATTACHMENT_TOO_LARGE"
  );
  assert.equal((await tooSmall.service.listDocs(principal("admin-reviewer"))).length, 0);
  assert.equal((await tooSmall.sync.getStatus()).state, "error");

  const forbidden = await createFnsTestContext({ loadFixture: false });
  t.after(() => forbidden.close());
  forbidden.fixture.setFile("attachments/危险.html", "<script>alert(1)</script>");
  forbidden.fixture.setNote(
    "notes/试验/附件类型.md",
    "---\nid: doc-forbidden-attachment\ntitle: 附件类型\ntype: note\naccess: [team:alpha]\nappliesTo:\n  product: synthetic\nattachments:\n  - 危险.html\n---\n正文\n"
  );
  await assert.rejects(
    () => forbidden.sync.sync(),
    (error: any) => error.code === "FNS_ATTACHMENT_TYPE_FORBIDDEN"
  );
  assert.equal((await forbidden.service.listDocs(principal("admin-reviewer"))).length, 0);

  const ctx = await createFnsTestContext({ loadFixture: true });
  t.after(() => ctx.close());
  const alpha = principal("alpha-reader");
  const gamma = principal("gamma-reader");
  await ctx.sync.sync();
  const attachments = await ctx.service.listDocAttachments(alpha, "doc-aurora-gateway");
  assert.equal(attachments.length, 1);
  assert.equal(attachments[0]?.size, ctx.fixture.files.get("attachments/晨星拓扑.svg")!.data.byteLength);
  await assert.rejects(
    () => ctx.service.getDocAttachmentBlob(alpha, "doc-aurora-gateway", "0".repeat(64)),
    (error: any) => error.code === "NOT_FOUND"
  );
  await assert.rejects(
    () => ctx.service.getDocAttachmentBlob(gamma, "doc-aurora-gateway", attachments[0]!.sha256),
    (error: any) => error.code === "NOT_FOUND"
  );
});
