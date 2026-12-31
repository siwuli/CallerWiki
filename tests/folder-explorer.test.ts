import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { FolderManager } from "../src/folders.ts";
import {
  FnsClient,
  fnsPathHash,
  validateFnsConfig
} from "../src/fns-client.ts";
import { FnsFixture } from "../src/fns-fixture.ts";
import { FnsSyncCoordinator } from "../src/fns-sync.ts";
import {
  folderPathKey,
  normalizeFolderPath
} from "../src/folder-domain.ts";
import { cleanupDir, createTestContext, makeTempDir, principal } from "./helpers.ts";
import { createFnsTestContext } from "./p1-helpers.ts";
import { P1HttpClient, TEST_OWNER_PASSWORD, createP1TestContext } from "./p1-http-helpers.ts";

const owner = principal("admin-reviewer");

async function startFolderContext() {
  const ctx = await createFnsTestContext();
  await ctx.sync.sync();
  return { ...ctx, manager: new FolderManager(ctx.service, ctx.sync) };
}

async function createMember(
  ctx: Awaited<ReturnType<typeof createP1TestContext>>,
  ownerClient: P1HttpClient,
  username: string,
  scopes: string[]
): Promise<P1HttpClient> {
  const created = await ownerClient.request("/api/auth/users", {
    method: "POST",
    body: {
      username,
      displayName: `合成成员 ${username}`,
      password: "Synthetic-Member-Password-2026!",
      dataScopes: scopes,
      capabilities: ["knowledge:read", "docs:read", "docs:write", "files:read"]
    }
  });
  assert.equal(created.status, 201);
  const member = new P1HttpClient(ctx.baseUrl);
  const login = await member.login(username, "Synthetic-Member-Password-2026!");
  assert.equal(login.status, 200);
  return member;
}

function noteMarkdown(input: {
  id: string;
  title: string;
  access: string[];
  body?: string;
}): string {
  return [
    "---",
    `id: ${input.id}`,
    `title: ${input.title}`,
    "type: note",
    `access: [${input.access.join(", ")}]`,
    "appliesTo:",
    "  product: aurora",
    "attachments: []",
    "tags: []",
    "---",
    "",
    input.body ?? `# ${input.title}`,
    ""
  ].join("\n");
}

test("Folder Explorer HTTP: two scopes, CSRF/method guards, native empty folders and create-Markdown-in-folder", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  const ownerClient = new P1HttpClient(ctx.baseUrl);
  assert.equal((await ownerClient.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const alpha = await createMember(ctx, ownerClient, "member-alpha", ["team:alpha"]);
  const beta = await createMember(ctx, ownerClient, "member-beta", ["team:beta"]);

  const wrongMethod = await alpha.request("/api/folders", { method: "PUT", body: {} });
  assert.equal(wrongMethod.status, 405);
  assert.match(wrongMethod.headers.get("allow") ?? "", /GET, POST, DELETE/);

  const missingCsrf = await alpha.request("/api/folders", {
    method: "POST",
    csrf: false,
    body: { path: "个人/空目录", access: ["team:alpha"], confirmOwn: true }
  });
  assert.equal(missingCsrf.status, 403);

  const unauthorizedScope = await alpha.request("/api/folders", {
    method: "POST",
    body: { path: "个人/空目录", access: ["team:beta"], confirmOwn: true }
  });
  assert.equal(unauthorizedScope.status, 403);

  const created = await alpha.request("/api/folders", {
    method: "POST",
    body: { path: "个人/空目录", access: ["team:alpha"], confirmOwn: true }
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.folder.path, "个人/空目录");
  assert.ok(ctx.fixture.folders.has("个人/空目录"));
  assert.ok(ctx.fixture.folders.has("个人"));

  const alphaTree = await alpha.request("/api/folders");
  assert.equal(alphaTree.status, 200);
  const personal = alphaTree.json.folders.find((entry: any) => entry.path === "个人");
  assert.ok(personal, "alpha member sees its own inferred ancestor folder");
  const emptyFolder = personal.children.find((entry: any) => entry.path === "个人/空目录");
  assert.ok(emptyFolder);
  assert.equal(emptyFolder.access[0], "team:alpha");
  assert.equal(emptyFolder.owner, true);
  assert.equal(emptyFolder.canManage, true);
  assert.equal(JSON.stringify(alphaTree.json).includes(ctx.fixture.token), false);

  const betaTree = await beta.request("/api/folders");
  assert.equal(betaTree.status, 200);
  assert.equal(JSON.stringify(betaTree.json).includes("个人"), false);

  const newDoc = await alpha.request("/api/docs", {
    method: "POST",
    body: {
      path: "个人/空目录/计划.md",
      title: "计划",
      type: "note",
      access: ["team:alpha"],
      appliesTo: { product: "aurora" },
      content: "# 计划\n",
      confirmOwn: true
    }
  });
  assert.equal(newDoc.status, 201);
  assert.match(newDoc.json.docId, /^doc-/);
  assert.ok(ctx.fixture.notes.has("个人/空目录/计划.md"));
  assert.equal((await beta.request(`/api/docs/${newDoc.json.docId}`)).status, 404);

  const refusedDelete = await alpha.request("/api/folders", {
    method: "DELETE",
    body: { path: "个人/空目录" }
  });
  assert.equal(refusedDelete.status, 409);
  assert.equal(refusedDelete.json.error.code, "FOLDER_NOT_EMPTY");
  assert.ok(ctx.fixture.notes.has("个人/空目录/计划.md"));
  assert.equal(ctx.fixture.folders.get("个人/空目录")?.deleted, false);

  const emptySibling = await alpha.request("/api/folders", {
    method: "POST",
    body: { path: "个人/空目录-备用", access: ["team:alpha"], confirmOwn: true }
  });
  assert.equal(emptySibling.status, 201);
  const deleted = await alpha.request("/api/folders", {
    method: "DELETE",
    body: { path: "个人/空目录-备用" }
  });
  assert.equal(deleted.status, 200);
  assert.equal(ctx.fixture.folders.get("个人/空目录-备用")?.deleted, true);
});

test("Folder Explorer move: stable IDs/revisions, FNS folder composition, unambiguous link repair and conflict surfacing", async (t) => {
  const ctx = await startFolderContext();
  t.after(async () => ctx.close());

  await ctx.manager.createFolder(owner, {
    path: "项目",
    access: ["team:alpha"],
    confirmOwn: true
  });
  await ctx.manager.createFolder(owner, {
    path: "其他",
    access: ["team:alpha"],
    confirmOwn: true
  });
  const alphaDoc = await ctx.sync.createDocument(owner, {
    path: "项目/alpha.md",
    title: "Alpha",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# Alpha\n\n原始版本。\n",
    confirmOwn: true
  });
  const betaDoc = await ctx.sync.createDocument(owner, {
    path: "项目/beta.md",
    title: "Beta 标题",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# Beta\n\n[[项目/alpha]] 与 [[alpha]]\n",
    confirmOwn: true
  });
  const explanationDoc = await ctx.sync.createDocument(owner, {
    path: "其他/说明.md",
    title: "说明",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# 说明\n\n[[项目/beta]] 和 [[项目/alpha]]\n",
    confirmOwn: true
  });
  const linkCheckDoc = await ctx.sync.createDocument(owner, {
    path: "其他/链接检查.md",
    title: "链接检查",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# 链接检查\n\n[[beta]] 与 [[项目/beta]]\n",
    confirmOwn: true
  });

  const moved = await ctx.manager.moveFolder(owner, { path: "项目", newPath: "归档/项目" });
  assert.equal(moved.state, "completed");
  const result = moved.result as any;
  assert.equal(result.movedDocuments, 2);
  assert.ok(ctx.fixture.folders.get("项目")?.deleted);
  assert.equal(ctx.fixture.folders.get("归档")?.deleted, false);
  assert.equal(ctx.fixture.folders.get("归档/项目")?.deleted, false);
  assert.ok(ctx.fixture.notes.has("归档/项目/alpha.md"));
  assert.ok(ctx.fixture.notes.has("归档/项目/beta.md"));
  assert.equal(ctx.fixture.notes.has("项目/alpha.md"), false);

  const movedAlpha = await ctx.service.getDoc(owner, alphaDoc.docId);
  assert.equal(movedAlpha.docId, alphaDoc.docId);
  assert.equal(movedAlpha.path, "vault/归档/项目/alpha.md");
  assert.deepEqual(movedAlpha.access, ["team:alpha"]);

  const movedBeta = await ctx.service.getDoc(owner, betaDoc.docId);
  assert.equal(movedBeta.path, "vault/归档/项目/beta.md");
  assert.match(movedBeta.content, /\[\[归档\/项目\/alpha\]\]/);
  assert.match(movedBeta.content, /\[\[alpha\]\]/);
  assert.equal(movedBeta.docId, betaDoc.docId);

  const explanation = await ctx.service.getDoc(owner, explanationDoc.docId);
  assert.match(explanation.content, /\[\[归档\/项目\/beta\]\]/);
  assert.match(explanation.content, /\[\[归档\/项目\/alpha\]\]/);

  const linkCheck = await ctx.service.getDoc(owner, linkCheckDoc.docId);
  assert.match(linkCheck.content, /\[\[beta\]\]/);
  assert.match(linkCheck.content, /\[\[归档\/项目\/beta\]\]/);
  assert.ok(result.linkRepair.updated.some((entry: any) => entry.docId === linkCheckDoc.docId));

  const betaHistory = await ctx.service.listDocRevisions(owner, betaDoc.docId);
  assert.ok(betaHistory.length >= 2);
  const originalBeta = await ctx.service.getDocRevision(owner, betaDoc.docId, 1);
  assert.equal(originalBeta.path, "vault/项目/beta.md");
  assert.match(originalBeta.content, /\[\[项目\/alpha\]\]/);

  const currentBeta = await ctx.service.getDoc(owner, betaDoc.docId);
  const renamed = await ctx.sync.renameDocument(owner, betaDoc.docId, "归档/项目/gamma.md", currentBeta.revision);
  assert.equal(renamed.docId, betaDoc.docId);
  assert.equal(renamed.path, "vault/归档/项目/gamma.md");
  assert.ok(renamed.linkRepair);
  const basenameConflict = renamed.linkRepair!.conflicts.find((entry) => entry.title === "链接检查");
  assert.ok(basenameConflict, "ambiguous basename link is surfaced instead of rewritten");
  assert.ok(basenameConflict!.details.some((detail) => detail.includes("[[beta]]")));
  const afterRename = await ctx.service.getDoc(owner, linkCheckDoc.docId);
  assert.match(afterRename.content, /\[\[beta\]\]/);
  assert.match(afterRename.content, /\[\[归档\/项目\/gamma\]\]/);
  assert.equal(ctx.fixture.notes.get("其他/链接检查.md")?.content.includes("[[beta]]"), true);
  const explanationAfter = await ctx.service.getDoc(owner, explanationDoc.docId);
  assert.match(explanationAfter.content, /\[\[归档\/项目\/gamma\]\]/);
});

test("Folder Explorer preflight: invisible descendants, same-scope enforcement, prefix/case-fold/traversal guards and no partial mutation", async (t) => {
  const ctx = await startFolderContext();
  t.after(async () => ctx.close());

  await ctx.manager.createFolder(owner, {
    path: "秘密",
    access: ["team:alpha"],
    confirmOwn: true
  });
  const visible = await ctx.sync.createDocument(owner, {
    path: "秘密/可见.md",
    title: "可见",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# 可见\n",
    confirmOwn: true
  });
  ctx.fixture.setNote(
    "秘密/隐藏.md",
    noteMarkdown({ id: "doc-hidden-beta", title: "隐藏标题", access: ["team:beta"], body: "# 隐藏标题\n" })
  );
  await ctx.sync.sync();
  assert.ok((await ctx.service.listLatestSnapshots()).some((snapshot) => snapshot.docId === "doc-hidden-beta"));

  const tenantView = await ctx.manager.listTree(principal("alpha-reader"));
  const secret = tenantView.folders.find((entry) => entry.path === "秘密");
  assert.ok(secret);
  assert.equal(secret!.documents.some((doc) => doc.docId === visible.docId), true);
  assert.equal(JSON.stringify(tenantView).includes("隐藏"), false);
  assert.equal(secret!.canManage, false);

  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "秘密", newPath: "已移动秘密" }),
    (error: any) => {
      assert.equal(error.code, "FOLDER_SCOPE_MISMATCH");
      assert.equal(String(error.message).includes("隐藏"), false);
      assert.equal(JSON.stringify(error.details ?? {}).includes("隐藏"), false);
      return true;
    }
  );
  assert.ok(ctx.fixture.notes.has("秘密/隐藏.md"));
  assert.ok(ctx.fixture.notes.has("秘密/可见.md"));
  assert.equal(ctx.fixture.folders.has("已移动秘密"), false);

  await ctx.manager.createFolder(owner, { path: "甲", access: ["team:alpha"], confirmOwn: true });
  await ctx.manager.createFolder(owner, { path: "乙", access: ["team:alpha"], confirmOwn: true });
  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "甲", newPath: "乙" }),
    (error: any) => error.code === "FOLDER_TARGET_CONFLICT"
  );
  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "甲", newPath: "甲/子" }),
    (error: any) => error.code === "FOLDER_TARGET_CONFLICT"
  );
  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "甲", newPath: "甲" }),
    (error: any) => error.code === "FOLDER_TARGET_CONFLICT"
  );
  await ctx.sync.createDocument(owner, {
    path: "丁.md",
    title: "丁",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# 丁\n",
    confirmOwn: true
  });
  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "甲", newPath: "丁" }),
    (error: any) => error.code === "FOLDER_TARGET_CONFLICT"
  );
  assert.equal(ctx.fixture.folders.get("甲")?.deleted, false);
  assert.ok(ctx.fixture.notes.has("丁.md"));

  await ctx.manager.createFolder(owner, { path: "Case", access: ["team:alpha"], confirmOwn: true });
  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "Case", newPath: "case" }),
    (error: any) => error.code === "FOLDER_TARGET_CONFLICT"
  );
  assert.equal(folderPathKey("Case"), folderPathKey("case"));
  assert.throws(() => normalizeFolderPath("../越界"), /路径/);
  assert.throws(() => normalizeFolderPath(".callerwiki-state/私有"), /保留/);
  assert.throws(() => normalizeFolderPath("说明.md"), /保留|Markdown/);

  await assert.rejects(
    () => ctx.manager.deleteEmptyFolder(owner, "秘密"),
    (error: any) => error.code === "FOLDER_NOT_EMPTY"
  );
  assert.ok(ctx.fixture.notes.has("秘密/可见.md"));
  assert.ok(ctx.fixture.notes.has("秘密/隐藏.md"));
});

test("Folder Explorer recovery: concurrent edits roll back, rollback failure keeps a resumable journal", async (t) => {
  const ctx = await startFolderContext();
  t.after(async () => ctx.close());

  await ctx.manager.createFolder(owner, { path: "原目录", access: ["team:alpha"], confirmOwn: true });
  await ctx.sync.createDocument(owner, {
    path: "原目录/a.md",
    title: "A",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# A\n",
    confirmOwn: true
  });
  await ctx.sync.createDocument(owner, {
    path: "原目录/b.md",
    title: "B",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# B\n",
    confirmOwn: true
  });

  ctx.fixture.failNext("/api/note/rename", {
    match: (request) => request.body?.oldPath === "原目录/b.md" && request.body?.path === "新目录/b.md"
  });
  ctx.fixture.failNext("/api/note/rename", {
    match: (request) => request.body?.oldPath === "新目录/a.md" && request.body?.path === "原目录/a.md"
  });
  let failedOperationId = "";
  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "原目录", newPath: "新目录" }),
    (error: any) => {
      assert.equal(error.code, "FOLDER_OPERATION_RECOVERY_REQUIRED");
      failedOperationId = error.details?.operationId;
      assert.match(failedOperationId, /^folder-op-/);
      return true;
    }
  );
  assert.ok(ctx.fixture.notes.has("新目录/a.md"));
  assert.ok(ctx.fixture.notes.has("原目录/b.md"));
  const pendingTree = await ctx.manager.listTree(owner);
  assert.ok(pendingTree.pendingOperations.some((entry) => entry.id === failedOperationId));
  assert.equal(JSON.stringify(pendingTree).includes("隐藏"), false);

  const resumed = await ctx.manager.resumeOperation(owner, failedOperationId);
  assert.equal(resumed.state, "rolled_back");
  assert.ok(ctx.fixture.notes.has("原目录/a.md"));
  assert.ok(ctx.fixture.notes.has("原目录/b.md"));
  assert.equal(ctx.fixture.notes.has("新目录/a.md"), false);
  assert.equal(ctx.fixture.folders.get("新目录")?.deleted, true);
  assert.equal((await ctx.manager.listTree(owner)).pendingOperations.length, 0);

  ctx.fixture.failures.length = 0;
  const completed = await ctx.manager.moveFolder(owner, { path: "原目录", newPath: "新目录" });
  assert.equal(completed.state, "completed");
  assert.ok(ctx.fixture.notes.has("新目录/a.md"));
  assert.ok(ctx.fixture.notes.has("新目录/b.md"));
  assert.equal(ctx.fixture.notes.has("原目录/a.md"), false);

  await ctx.manager.createFolder(owner, { path: "并发", access: ["team:alpha"], confirmOwn: true });
  await ctx.sync.createDocument(owner, {
    path: "并发/a.md",
    title: "并发 A",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# 并发 A\n",
    confirmOwn: true
  });
  await ctx.sync.createDocument(owner, {
    path: "并发/b.md",
    title: "并发 B",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { product: "aurora" },
    content: "# 并发 B\n",
    confirmOwn: true
  });
  let mutated = false;
  ctx.fixture.hooks.beforeRequest = (request, fixture) => {
    if (
      !mutated &&
      request.method === "GET" &&
      request.pathname === "/api/note" &&
      request.query.get("path") === "并发/b.md"
    ) {
      mutated = true;
      const note = fixture.notes.get("并发/b.md");
      if (note) {
        note.revision += 1;
        note.content += "\n并发编辑\n";
      }
    }
  };
  await assert.rejects(
    () => ctx.manager.moveFolder(owner, { path: "并发", newPath: "并发新" }),
    (error: any) => error.code === "FOLDER_OPERATION_ROLLED_BACK"
  );
  assert.equal(mutated, true);
  assert.ok(ctx.fixture.notes.has("并发/a.md"));
  assert.ok(ctx.fixture.notes.has("并发/b.md"));
  assert.equal(ctx.fixture.notes.has("并发新/a.md"), false);
  assert.match(ctx.fixture.notes.get("并发/b.md")?.content ?? "", /并发编辑/);
  assert.equal(ctx.fixture.folders.get("并发")?.deleted, false);
  assert.equal((await ctx.manager.listTree(owner)).pendingOperations.length, 0);
});

test("Folder Explorer empty nested folder persists in .callerwiki-state after a storage restart without dummy Markdown", async () => {
  const fixture = new FnsFixture();
  await fixture.start();
  const dataDir = makeTempDir("callerwiki-folder-restart-");
  try {
    const first = await createTestContext({ dataDir });
    const firstClient = new FnsClient(
      validateFnsConfig({
        baseUrl: fixture.url,
        vault: fixture.vault,
        token: fixture.token,
        pageSize: 5
      })
    );
    const firstSync = new FnsSyncCoordinator(first.service, firstClient, { clock: first.clock.clock });
    await firstSync.sync();
    const firstManager = new FolderManager(first.service, firstSync);
    await firstManager.createFolder(owner, {
      path: "空目录/子目录",
      access: ["team:alpha"],
      confirmOwn: true
    });
    assert.ok(fixture.folders.has("空目录"));
    assert.ok(fixture.folders.has("空目录/子目录"));
    assert.equal(fs.existsSync(path.join(dataDir, "vault", "空目录")), false);
    assert.equal(fs.existsSync(path.join(dataDir, "空目录")), false);
    const metaFiles = fs.readdirSync(path.join(dataDir, ".callerwiki-state", "folders"));
    assert.ok(metaFiles.length >= 2);

    const second = await createTestContext({ dataDir });
    const secondClient = new FnsClient(
      validateFnsConfig({
        baseUrl: fixture.url,
        vault: fixture.vault,
        token: fixture.token,
        pageSize: 5
      })
    );
    const secondSync = new FnsSyncCoordinator(second.service, secondClient, { clock: second.clock.clock });
    const secondManager = new FolderManager(second.service, secondSync);
    const tree = await secondManager.listTree(owner);
    const top = tree.folders.find((entry) => entry.path === "空目录");
    assert.ok(top, "empty parent folder survives restart");
    assert.ok(top!.children.some((entry) => entry.path === "空目录/子目录"));
    assert.equal(top!.canManage, true);

    const deleted = await secondManager.deleteEmptyFolder(owner, "空目录/子目录");
    assert.equal(deleted.deleted, true);
    const third = await createTestContext({ dataDir });
    const thirdClient = new FnsClient(
      validateFnsConfig({
        baseUrl: fixture.url,
        vault: fixture.vault,
        token: fixture.token,
        pageSize: 5
      })
    );
    const thirdSync = new FnsSyncCoordinator(third.service, thirdClient, { clock: third.clock.clock });
    const thirdManager = new FolderManager(third.service, thirdSync);
    const afterDelete = await thirdManager.listTree(owner);
    const parentAfter = afterDelete.folders.find((entry) => entry.path === "空目录");
    assert.ok(parentAfter);
    assert.equal(parentAfter!.children.length, 0);
  } finally {
    await fixture.close();
    cleanupDir(dataDir);
  }
});

test("Folder Explorer UI contract: real explorer controls, persisted expansion, touch-safe menus and lazy graph entry", () => {
  const appJs = fs.readFileSync(new URL("../assets/app.js", import.meta.url), "utf8");
  const appCss = fs.readFileSync(new URL("../assets/app.css", import.meta.url), "utf8");
  for (const required of [
    "data-folder-toggle",
    "data-explorer-action=\"folder-new-doc\"",
    "data-explorer-action=\"folder-menu\"",
    "data-folder-menu-action=\"new-folder\"",
    "data-folder-menu-action=\"move-folder\"",
    "data-folder-menu-action=\"delete-folder\"",
    "data-doc-menu-action=\"move-doc\"",
    "callerwiki.explorer.expanded",
    "callerwiki.explorer.sort",
    "callerwiki.newDocFolder",
    "explorer-search",
    "explorer-sort",
    "/api/folders/operations/",
    "aria-expanded",
    "folder-target-preview",
    "id=\"move-folder-hint\"",
    "id=\"move-doc-hint\"",
    "位置和名称未变化",
    "位置和文件名未变化",
    "id=\"new-folder-parent\"",
    "id=\"new-filename\"",
    "id=\"new-doc-folder\"",
    "当前不可见文档中的引用未自动改写"
  ]) {
    assert.ok(appJs.includes(required), `missing Folder Explorer UI contract: ${required}`);
  }
  assert.match(appCss, /\.explorer-row-actions\s*\{/);
  assert.match(appCss, /@media \(hover: none\), \(pointer: coarse\)/);
  assert.match(appCss, /\.explorer-recovery-list:empty\s*\{\s*display:\s*none/);
  assert.match(appCss, /\.folder-target-status:empty\s*\{\s*visibility:\s*hidden/);
  assert.equal(appJs.includes("/api/graph"), false);
  assert.equal(appJs.includes("graph-view"), false);
  assert.equal(appJs.includes("知识图谱"), false);
  assert.equal(appCss.includes("graph-"), false);
  assert.match(appJs, /async function renderGraph/);
  assert.match(appJs, /import\("\.\/graph\.js"\)/);
  assert.match(appJs, /data-nav="graph" href="#\/graph"/);
  const primaryNav = appJs.match(/<nav class="primary-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.match(primaryNav, /data-nav="library"[\s\S]*data-nav="ai"[\s\S]*data-nav="graph"/);
  assert.doesNotMatch(primaryNav, /id="sidebar-tree"/);
});

test("FNS client sends explicit 3.7.2 path hashes for note rename", async () => {
  const requests: any[] = [];
  const client = new FnsClient(
    validateFnsConfig({
      baseUrl: "http://127.0.0.1:19999",
      vault: "qa-vault",
      token: "synthetic-token-0123456789"
    }),
    {
      fetchImpl: async (_input, init) => {
        requests.push(JSON.parse(String(init?.body ?? "{}")));
        return new Response(
          JSON.stringify({
            status: true,
            code: 1,
            data: { path: "项目/beta.md", pathHash: fnsPathHash("项目/beta.md"), revision: 3 }
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
    }
  );
  await client.renameNote("项目/alpha.md", "项目/beta.md", 1);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].oldPath, "项目/alpha.md");
  assert.equal(requests[0].path, "项目/beta.md");
  assert.equal(requests[0].oldPathHash, "-877719711");
  assert.equal(requests[0].oldPathHash, fnsPathHash("项目/alpha.md"));
  assert.equal(requests[0].pathHash, fnsPathHash("项目/beta.md"));
  assert.equal(requests[0].revision, 1);
});
