import test from "node:test";
import assert from "node:assert/strict";
import { FolderManager } from "../src/folders.ts";
import {
  buildGraph,
  parseGraphRequest,
  resolveGraphLimits,
  type GraphResponse
} from "../src/graph.ts";
import { replaceFolderPrefix } from "../src/folder-domain.ts";
import {
  buildDocumentLinkIndex,
  cleanMarkdownTarget,
  normalizeLinkIdentity,
  parseInlineMarkdownLinks,
  parseWikiLinks,
  resolveLinkTarget,
  resolveWikiTarget
} from "../src/wiki-links.ts";
import { principal } from "./helpers.ts";
import { createFnsTestContext, type FnsTestContext } from "./p1-helpers.ts";

const OWNER = principal("admin-reviewer");
const ACCESS = ["team:alpha"];
const LIMITS = resolveGraphLimits({});

interface LinkContext extends FnsTestContext {
  manager: FolderManager;
}

async function startLinkContext(): Promise<LinkContext> {
  const ctx = await createFnsTestContext({ loadFixture: false });
  await ctx.sync.sync();
  return { ...ctx, manager: new FolderManager(ctx.service, ctx.sync) };
}

async function createFolder(ctx: LinkContext, path: string): Promise<void> {
  await ctx.manager.createFolder(OWNER, { path, access: ACCESS, confirmOwn: true });
}

async function createDoc(
  ctx: LinkContext,
  path: string,
  title: string,
  body: string
): Promise<Awaited<ReturnType<FnsTestContext["sync"]["createDocument"]>>> {
  return ctx.sync.createDocument(OWNER, {
    path,
    title,
    type: "note",
    access: ACCESS,
    appliesTo: { product: "aurora" },
    content: body,
    confirmOwn: true
  });
}

async function graphFor(ctx: LinkContext): Promise<GraphResponse> {
  return buildGraph(
    ctx.service,
    OWNER,
    parseGraphRequest(new URLSearchParams("scope=documents&large=1"), LIMITS),
    { docsRead: true },
    LIMITS
  );
}

function hasEdge(graph: GraphResponse, source: string, target: string): boolean {
  return graph.edges.some(
    (edge) => edge.source === `doc:${source}` && edge.target === `doc:${target}`
  );
}

function edgesFrom(graph: GraphResponse, source: string): GraphResponse["edges"] {
  return graph.edges.filter((edge) => edge.source === `doc:${source}`);
}

test("shared link semantics: NFC identity, ambiguity before self, strict paths, code masking, Unicode folder prefixes", () => {
  const duplicate = buildDocumentLinkIndex([
    { docId: "a", title: "甲报告", path: "vault/同名/甲/报告.md" },
    { docId: "b", title: "乙报告", path: "vault/同名/乙/报告.md" },
    { docId: "n", title: "嵌套报告", path: "vault/笔记/子目录/报告.md" },
    { docId: "r", title: "根索引", path: "vault/索引.md" }
  ]);
  const a = duplicate.byId.get("a")!;
  const root = duplicate.byId.get("r")!;
  const ambiguous = resolveLinkTarget(duplicate, a, { kind: "wiki", target: "报告" });
  assert.equal(ambiguous.status, "ambiguous");
  assert.deepEqual(
    ambiguous.status === "ambiguous" ? ambiguous.candidates.map((doc) => doc.docId) : [],
    ["b", "n"]
  );
  assert.equal(resolveLinkTarget(duplicate, a, { kind: "markdown", target: "报告.md" }).status, "ignored");
  assert.equal(
    resolveLinkTarget(duplicate, root, { kind: "markdown", target: "子目录/报告.md" }).status,
    "unresolved"
  );
  assert.equal(
    resolveLinkTarget(duplicate, root, { kind: "markdown", target: "/报告.md" }).status,
    "unresolved"
  );
  const pair = buildDocumentLinkIndex([
    { docId: "pa", title: "甲", path: "vault/甲/同名.md" },
    { docId: "pb", title: "乙", path: "vault/乙/同名.md" }
  ]);
  const pairAmbiguous = resolveLinkTarget(pair, pair.byId.get("pa")!, {
    kind: "wiki",
    target: "同名"
  });
  assert.equal(pairAmbiguous.status, "ambiguous", "self is not removed before judging a two-document collision");
  assert.deepEqual(
    pairAmbiguous.status === "ambiguous" ? pairAmbiguous.candidates.map((doc) => doc.docId) : [],
    ["pb"]
  );
  assert.equal(
    resolveLinkTarget(pair, pair.byId.get("pa")!, { kind: "markdown", target: "同名.md" }).status,
    "ignored"
  );

  const normalized = buildDocumentLinkIndex([
    { docId: "nfc", title: "NFC", path: "vault/规范/Café.md" },
    { docId: "wide", title: "全角", path: "vault/规范/Ａ.md" },
    { docId: "ascii", title: "半角", path: "vault/规范/A.md" },
    { docId: "root", title: "索引", path: "vault/索引.md" }
  ]);
  const source = normalized.byId.get("root")!;
  const resolvedNfc = resolveLinkTarget(normalized, source, {
    kind: "wiki",
    target: "规范/Cafe\u0301"
  });
  const resolvedWide = resolveLinkTarget(normalized, source, { kind: "wiki", target: "规范/Ａ" });
  const resolvedAscii = resolveLinkTarget(normalized, source, { kind: "wiki", target: "规范/A" });
  assert.equal(resolvedNfc.status === "resolved" ? resolvedNfc.doc.docId : "", "nfc");
  assert.equal(resolvedWide.status === "resolved" ? resolvedWide.doc.docId : "", "wide");
  assert.equal(resolvedAscii.status === "resolved" ? resolvedAscii.doc.docId : "", "ascii");
  assert.equal(resolveWikiTarget(normalized.general, "规范/Ａ#章节|别名")?.docId, "wide");
  assert.equal(normalizeLinkIdentity("规范/Cafe\u0301.md"), normalizeLinkIdentity("规范/Café.md"));
  assert.notEqual(normalizeLinkIdentity("规范/Ａ.md"), normalizeLinkIdentity("规范/A.md"));

  const masked = [
    "[[甲]] ![[乙]] `[[丙]]` ``[[丁]]``",
    "```md",
    "[[戊]]",
    "```",
    "~~~",
    "[[己]]",
    "~~~",
    "```md",
    "[[无闭合围栏]]"
  ].join("\n");
  assert.deepEqual(parseWikiLinks(masked).map((link) => link.target), ["甲"]);

  const markdown = [
    '[显示](<团队/季度 报告.md#章节?view=1> "标题")',
    "[编码](团队/季度%20报告.md#章节)",
    "![图](a.png)",
    "`[码](b.md)`"
  ].join(" ");
  const parsed = parseInlineMarkdownLinks(markdown);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]?.target, "团队/季度 报告.md");
  assert.equal(parsed[0]?.angle, true);
  assert.equal(parsed[1]?.target, "团队/季度%20报告.md");
  assert.equal(parsed[1]?.encoded, true);

  assert.equal(
    replaceFolderPrefix("团队/Cafe\u0301/报告.md", "团队/Café", "归档/Café"),
    "归档/Café/报告.md"
  );
  assert.equal(
    replaceFolderPrefix("团队/Café/报告.md", "团队/Cafe\u0301", "归档/Café"),
    "归档/Café/报告.md"
  );
});

test("document graph: no duplicate/self edges, strict path-qualified Markdown, NFC lookup and code/embed exclusion", async (t) => {
  const ctx = await startLinkContext();
  t.after(async () => ctx.close());

  const a = await createDoc(ctx, "项目/报告.md", "项目报告", "[[报告]]\n[self](报告.md)");
  const b = await createDoc(ctx, "其他/报告.md", "其他报告", "[[项目/报告]]");
  await createDoc(ctx, "笔记/子目录/报告.md", "嵌套报告", "无链接");
  const nfc = await createDoc(ctx, "规范/Café.md", "NFC规范", "无链接");
  const wide = await createDoc(ctx, "规范/Ａ.md", "全角规范", "无链接");
  const ascii = await createDoc(ctx, "规范/A.md", "半角规范", "无链接");
  const index = await createDoc(
    ctx,
    "索引.md",
    "索引",
    [
      "[错相对](子目录/报告.md)",
      "[错根](/报告.md)",
      "[[规范/Cafe\u0301]]",
      "[[规范/Ａ]]",
      "[[规范/A]]",
      "![[项目/报告]]",
      "``[[项目/报告]]``"
    ].join("\n")
  );
  const reference = await createDoc(
    ctx,
    "引用.md",
    "引用",
    '[目标](<项目/报告.md#章节> "标题") [编码](项目/%E6%8A%A5%E5%91%8A.md#章节)'
  );

  const before = await graphFor(ctx);
  assert.equal(hasEdge(before, a.docId, b.docId), false, "ambiguous basename and relative self never become A→B");
  assert.equal(hasEdge(before, a.docId, "n"), false, "ambiguous basename does not pick another candidate");
  assert.equal(hasEdge(before, index.docId, a.docId), false, "embed and inline code are not document edges");
  assert.equal(hasEdge(before, index.docId, b.docId), false);
  assert.deepEqual(
    edgesFrom(before, index.docId)
      .map((edge) => edge.target)
      .sort(),
    [`doc:${ascii.docId}`, `doc:${nfc.docId}`, `doc:${wide.docId}`].sort()
  );
  assert.equal(hasEdge(before, reference.docId, a.docId), true);

  const renamed = await ctx.sync.renameDocument(
    OWNER,
    reference.docId,
    "其他/引用.md",
    reference.revision
  );
  assert.equal(renamed.docId, reference.docId);
  assert.equal(renamed.path, "vault/其他/引用.md");
  const referenceAfter = await ctx.service.getDoc(OWNER, reference.docId);
  assert.match(referenceAfter.content, /\[目标\]\(<\.\.\/项目\/报告\.md#章节> "标题"\)/);
  const inlineLinks = parseInlineMarkdownLinks(referenceAfter.content);
  const encodedLink = inlineLinks.find((link) => link.label === "编码");
  assert.ok(encodedLink);
  assert.equal(cleanMarkdownTarget(encodedLink!.target), "../项目/报告.md");
  assert.ok(encodedLink!.target.includes("../%E9%A1%B9%E7%9B%AE/%E6%8A%A5%E5%91%8A.md"));
  assert.equal(encodedLink!.target.includes("%25"), false);
  assert.ok(referenceAfter.content.includes('#章节)'));

  const after = await graphFor(ctx);
  assert.equal(hasEdge(after, reference.docId, a.docId), true, "source move keeps the edge on the stable target ID");
  assert.equal(hasEdge(after, a.docId, b.docId), false);
});

test("folder move and document rename repair only unambiguous wiki/Markdown paths and keep stable IDs", async (t) => {
  const ctx = await startLinkContext();
  t.after(async () => ctx.close());
  await createFolder(ctx, "项目");
  await createFolder(ctx, "其他");
  await createFolder(ctx, "规范");

  const a = await createDoc(ctx, "项目/报告.md", "项目报告", "无链接");
  const b = await createDoc(ctx, "其他/报告.md", "其他报告", "无链接");
  const suffix = await createDoc(ctx, "项目/子目录/报告.md", "子目录报告", "无链接");
  const spaced = await createDoc(ctx, "项目/季度 报告.md", "季度报告", "无链接");
  const nfc = await createDoc(ctx, "规范/Café.md", "NFC规范", "无链接");
  const wide = await createDoc(ctx, "规范/Ａ.md", "全角规范", "无链接");
  const ascii = await createDoc(ctx, "规范/A.md", "半角规范", "无链接");
  const index = await createDoc(
    ctx,
    "索引.md",
    "索引",
    [
      "[[项目/报告#章节|项目别名]]",
      "[[./项目/报告]]",
      "[[子目录/报告]]",
      "[[报告]]",
      "[[规范/Cafe\u0301|NFC别名]]",
      "[[规范/Ａ|全角]]",
      "[[规范/A|半角]]",
      '[相对](<项目/报告.md#章节?view=1> "标题")',
      '[空格](<项目/季度 报告.md#章节?view=1> "季度")',
      '[编码](项目/%E5%AD%A3%E5%BA%A6%20%E6%8A%A5%E5%91%8A.md#章节?view=1 "季度")',
      "[根](/项目/报告.md)",
      "[未解析](不存在/报告.md)"
    ].join("\n")
  );

  const before = await graphFor(ctx);
  assert.equal(hasEdge(before, index.docId, a.docId), true);
  assert.equal(hasEdge(before, index.docId, suffix.docId), true);
  assert.equal(hasEdge(before, index.docId, spaced.docId), true);
  assert.equal(hasEdge(before, index.docId, b.docId), false, "ambiguous basename is not an edge");
  assert.equal(hasEdge(before, index.docId, nfc.docId), true);
  assert.equal(hasEdge(before, index.docId, wide.docId), true);
  assert.equal(hasEdge(before, index.docId, ascii.docId), true);

  const moved = await ctx.manager.moveFolder(OWNER, { path: "项目", newPath: "归档/项目" });
  assert.equal(moved.state, "completed");
  let indexContent = (await ctx.service.getDoc(OWNER, index.docId)).content;
  assert.ok(indexContent.includes("[[归档/项目/报告#章节|项目别名]]"));
  assert.ok(indexContent.includes("[[./归档/项目/报告]]"));
  assert.ok(indexContent.includes("[[归档/项目/子目录/报告]]"));
  assert.ok(indexContent.includes('[相对](<归档/项目/报告.md#章节?view=1> "标题")'));
  assert.ok(indexContent.includes('[空格](<归档/项目/季度 报告.md#章节?view=1> "季度")'));
  assert.ok(indexContent.includes("[根](/归档/项目/报告.md)"));
  assert.ok(indexContent.includes("[未解析](不存在/报告.md)"));
  assert.ok(indexContent.includes("[[报告]]"));
  const encodedLink = parseInlineMarkdownLinks(indexContent).find((link) => link.label === "编码");
  assert.ok(encodedLink);
  assert.equal(cleanMarkdownTarget(encodedLink!.target), "归档/项目/季度 报告.md");
  assert.ok(encodedLink!.target.includes("%20"));
  assert.equal(encodedLink!.target.includes("%2520"), false);
  assert.ok(indexContent.includes('#章节?view=1 "季度")'));

  const movedRepair = (moved.result as any).linkRepair;
  const movedConflict = movedRepair.conflicts.find((entry: any) => entry.docId === index.docId);
  assert.ok(movedConflict, "moved ambiguous candidate is surfaced");
  assert.ok(movedConflict.details.some((detail: string) => detail.includes("[[报告]]")));
  assert.equal(movedRepair.updated.some((entry: any) => entry.docId === index.docId), true);
  assert.equal((await ctx.service.getDoc(OWNER, a.docId)).path, "vault/归档/项目/报告.md");
  assert.equal(a.docId, (await ctx.service.getDoc(OWNER, a.docId)).docId);

  const afterMove = await graphFor(ctx);
  assert.equal(hasEdge(afterMove, index.docId, a.docId), true);
  assert.equal(hasEdge(afterMove, index.docId, suffix.docId), true);
  assert.equal(hasEdge(afterMove, index.docId, spaced.docId), true);
  assert.equal(hasEdge(afterMove, index.docId, b.docId), false);

  const currentA = await ctx.service.getDoc(OWNER, a.docId);
  const renamed = await ctx.sync.renameDocument(
    OWNER,
    a.docId,
    "归档/项目/终稿.md",
    currentA.revision
  );
  assert.equal(renamed.docId, a.docId);
  assert.equal(renamed.path, "vault/归档/项目/终稿.md");
  indexContent = (await ctx.service.getDoc(OWNER, index.docId)).content;
  assert.ok(indexContent.includes("[[归档/项目/终稿#章节|项目别名]]"));
  assert.ok(indexContent.includes("[[./归档/项目/终稿]]"));
  assert.ok(indexContent.includes('[相对](<归档/项目/终稿.md#章节?view=1> "标题")'));
  assert.ok(indexContent.includes("[根](/归档/项目/终稿.md)"));
  assert.ok(indexContent.includes("[[报告]]"));
  const renameConflict = (renamed.linkRepair?.conflicts ?? []).find(
    (entry) => entry.docId === index.docId
  );
  assert.ok(renameConflict?.details.some((detail) => detail.includes("[[报告]]")));

  const afterRename = await graphFor(ctx);
  assert.equal(hasEdge(afterRename, index.docId, a.docId), true);
  assert.equal(hasEdge(afterRename, index.docId, b.docId), false);

  const normalized = await ctx.manager.moveFolder(OWNER, { path: "规范", newPath: "标准" });
  assert.equal(normalized.state, "completed");
  indexContent = (await ctx.service.getDoc(OWNER, index.docId)).content;
  assert.ok(indexContent.includes("[[标准/Café|NFC别名]]"));
  assert.ok(indexContent.includes("[[标准/Ａ|全角]]"));
  assert.ok(indexContent.includes("[[标准/A|半角]]"));
  const normalizedRepair = (normalized.result as any).linkRepair;
  assert.equal(
    normalizedRepair.conflicts.some(
      (entry: any) =>
        entry.docId === index.docId &&
        entry.details.some((detail: string) => detail.includes("[[报告]]"))
    ),
    false,
    "unchanged ambiguity unrelated to moved candidates is not reported"
  );

  const afterNormalization = await graphFor(ctx);
  assert.equal(hasEdge(afterNormalization, index.docId, nfc.docId), true);
  assert.equal(hasEdge(afterNormalization, index.docId, wide.docId), true);
  assert.equal(hasEdge(afterNormalization, index.docId, ascii.docId), true);
  for (const doc of [nfc, wide, ascii]) {
    assert.equal((await ctx.service.getDoc(OWNER, doc.docId)).docId, doc.docId);
    assert.ok(afterNormalization.nodes.some((node) => node.id === `doc:${doc.docId}`));
  }
});

test("folder move with an NFD stored prefix and NFC request keeps exact destination paths", async (t) => {
  const ctx = await startLinkContext();
  t.after(async () => ctx.close());
  await createFolder(ctx, "团队/Cafe\u0301");
  const stored = await createDoc(ctx, "团队/Cafe\u0301/说明.md", "目录说明", "无链接");
  const reference = await createDoc(
    ctx,
    "NFD引用.md",
    "NFD引用",
    "[[团队/Cafe\u0301/说明]]"
  );

  const moved = await ctx.manager.moveFolder(OWNER, {
    path: "团队/Café",
    newPath: "归档/Café"
  });
  assert.equal(moved.state, "completed");
  const after = await ctx.service.getDoc(OWNER, stored.docId);
  assert.equal(after.docId, stored.docId);
  assert.equal(after.path, "vault/归档/Café/说明.md");
  const referenceAfter = await ctx.service.getDoc(OWNER, reference.docId);
  assert.ok(referenceAfter.content.includes("[[归档/Café/说明]]"));
  assert.equal(referenceAfter.content.includes("\u0301/"), false);
  const graph = await graphFor(ctx);
  assert.equal(hasEdge(graph, reference.docId, stored.docId), true);
});

test("folder move blocks the whole destination when any attachment exists under the source prefix", async (t) => {
  const ctx = await startLinkContext();
  t.after(async () => ctx.close());
  await createFolder(ctx, "资料/附件目录");
  const note = await createDoc(ctx, "资料/附件目录/说明.md", "附件说明", "# 说明\n");
  ctx.fixture.setFile("资料/附件目录/图.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const beforeRevision = (await ctx.service.getDoc(OWNER, note.docId)).revision;
  const beforeFolder = ctx.fixture.folders.get("资料/附件目录");

  await assert.rejects(
    () => ctx.manager.moveFolder(OWNER, { path: "资料/附件目录", newPath: "归档/附件目录" }),
    (error: any) => error.code === "FOLDER_HAS_ATTACHMENTS"
  );

  const after = await ctx.service.getDoc(OWNER, note.docId);
  assert.equal(after.docId, note.docId);
  assert.equal(after.revision, beforeRevision);
  assert.equal(after.path, "vault/资料/附件目录/说明.md");
  assert.equal(ctx.fixture.folders.get("归档/附件目录"), undefined);
  assert.equal(ctx.fixture.folders.get("资料/附件目录")?.deleted, beforeFolder?.deleted);
  assert.ok(ctx.fixture.files.has("资料/附件目录/图.png"), "attachment stays at its original path");
});
