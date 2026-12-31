import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildGraph, parseGraphRequest, resolveGraphLimits, type GraphResponse } from "../src/graph.ts";
import {
  cleanupDir,
  createTestContext,
  itemIdByKey,
  makeTempDir,
  principal,
  setupBaseline
} from "./helpers.ts";

const LIMITS = resolveGraphLimits({});

function params(query: string, limits = LIMITS) {
  return parseGraphRequest(new URLSearchParams(query), limits);
}

async function graphFor(
  service: Parameters<typeof buildGraph>[0],
  who: string,
  query: string,
  options: { docsRead?: boolean; limits?: ReturnType<typeof resolveGraphLimits> } = {}
): Promise<GraphResponse> {
  const limits = options.limits ?? LIMITS;
  return buildGraph(
    service,
    principal(who),
    params(query, limits),
    { docsRead: options.docsRead !== false },
    limits
  );
}

function writeDoc(root: string, relative: string, id: string, title: string, type: string, access: string, body: string): void {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    `---\nid: ${id}\ntitle: ${title}\ntype: ${type}\naccess: [${access}]\nappliesTo:\n  product: test\ntags: []\n---\n${body}`,
    "utf8"
  );
}

async function createLinkVault() {
  const root = makeTempDir("callerwiki-graph-links-");
  writeDoc(
    root,
    "notes/team/a.md",
    "graph-a",
    "Alpha",
    "note",
    "team:alpha",
    "# Alpha\n\n[[Beta]] [[graph-c]] [Gamma](c.md) [Missing](missing.md) [[Hidden Secret]] [hidden](../secret/hidden.md) [shared](Shared) [web](https://example.invalid/a) `[[Beta]]`\n"
  );
  writeDoc(
    root,
    "notes/team/b.md",
    "graph-b",
    "Beta",
    "note",
    "team:alpha",
    "[Alpha](a.md) [[#section]] [external](obsidian://foo)\n"
  );
  writeDoc(
    root,
    "notes/other/c.md",
    "graph-c",
    "Gamma",
    "manual",
    "team:alpha",
    "[[Beta]] [[Gamma]] [relative](../team/a.md)\n"
  );
  writeDoc(root, "notes/shared/one.md", "graph-share-1", "Shared", "reference", "team:alpha", "[[Alpha]]\n");
  writeDoc(root, "notes/shared/two.md", "graph-share-2", "Shared", "reference", "team:alpha", "[[Beta]]\n");
  writeDoc(root, "notes/other/d.md", "graph-d", "Delta", "meeting", "team:alpha", "No links here.\n");
  writeDoc(root, "notes/secret/hidden.md", "graph-hidden", "Hidden Secret", "note", "team:gamma", "[[Alpha]]\n");
  const ctx = await createTestContext();
  await ctx.service.seedFromDirectory(root);
  await ctx.service.reconcileSources();
  return {
    root,
    ctx,
    cleanup() {
      ctx.cleanup();
      cleanupDir(root);
    }
  };
}

test("graph documents: wiki/markdown/relative links, backlinks, ACL-safe ambiguity and bounded paging", async (t) => {
  const fixture = await createLinkVault();
  t.after(() => fixture.cleanup());
  const { service } = fixture.ctx;

  await t.test("visible documents and links resolve once with stable doc IDs", async () => {
    const admin = await graphFor(service, "admin-reviewer", "scope=documents");
    assert.equal(admin.summary.eligibleNodes, 7);
    assert.equal(admin.summary.eligibleEdges, 11);
    assert.deepEqual(
      admin.nodes.map((node) => node.id).sort(),
      ["graph-a", "graph-b", "graph-c", "graph-d", "graph-hidden", "graph-share-1", "graph-share-2"]
        .map((id) => `doc:${id}`)
        .sort()
    );
    assert.ok(admin.nodes.every((node) => node.kind === "document" && node.docId === node.id.slice(4)));
    assert.ok(admin.edges.every((edge) => edge.source.startsWith("doc:") && edge.target.startsWith("doc:")));
    assert.ok(admin.edges.some((edge) => edge.source === "doc:graph-a" && edge.target === "doc:graph-c" && edge.kind === "wiki"));
    assert.ok(admin.edges.some((edge) => edge.source === "doc:graph-a" && edge.target === "doc:graph-c" && edge.kind === "markdown"));
    assert.ok(admin.edges.some((edge) => edge.source === "doc:graph-b" && edge.target === "doc:graph-a" && edge.kind === "relative"));
    assert.equal(admin.edges.some((edge) => edge.source === edge.target), false, "self links are never rendered");
    assert.equal(admin.diagnostics.unresolved.length, 1, "the self link is ignored, not reported as unresolved");
    assert.equal(admin.diagnostics.unresolved[0]?.reason, "not-found");
    assert.equal("target" in (admin.diagnostics.unresolved[0] ?? {}), false);
    assert.equal(admin.diagnostics.ambiguous.length, 1, "two visible documents with the same title are ambiguous");
    assert.equal(admin.diagnostics.ambiguous[0]?.candidates?.length, 2);
    assert.equal(admin.diagnostics.ambiguous[0]?.target, "Shared");
  });

  await t.test("hidden document names, ids and candidates never leak to alpha", async () => {
    const alpha = await graphFor(service, "alpha-reader", "scope=documents");
    const serialized = JSON.stringify(alpha);
    assert.equal(alpha.summary.eligibleNodes, 6);
    assert.equal(alpha.summary.eligibleEdges, 8);
    assert.equal(serialized.includes("graph-hidden"), false);
    assert.equal(serialized.includes("Hidden Secret"), false);
    assert.equal(alpha.nodes.some((node) => node.id === "doc:graph-hidden"), false);
    assert.equal(alpha.edges.some((edge) => edge.target === "doc:graph-hidden"), false);
    const unresolvedTargets = alpha.diagnostics.unresolved.map((item) => item.target);
    assert.equal(unresolvedTargets.length, 3);
    assert.ok(unresolvedTargets.every((target) => target === undefined), "unresolved raw targets are never echoed");
    assert.equal(alpha.diagnostics.ambiguous[0]?.target, "Shared");
    for (const diagnostic of [...alpha.diagnostics.unresolved, ...alpha.diagnostics.ambiguous]) {
      for (const candidate of diagnostic.candidates ?? []) {
        assert.ok(alpha.nodes.some((node) => node.id === candidate), "ambiguous candidates are visible graph nodes only");
      }
    }
    const hiddenFocus = await graphFor(service, "alpha-reader", "scope=documents&focus=doc:graph-hidden&depth=2");
    assert.equal(hiddenFocus.nodes.length, 0);
    assert.equal(hiddenFocus.summary.eligibleNodes, 0);
    assert.equal(hiddenFocus.focus.included, false);
    assert.equal(JSON.stringify(hiddenFocus).includes("Hidden Secret"), false);
  });

  await t.test("backlinks are inbound edges and local depth expands through links only", async () => {
    const local = await graphFor(service, "alpha-reader", "scope=documents&focus=doc:graph-a&depth=1");
    assert.deepEqual(local.nodes.map((node) => node.id).sort(), [
      "doc:graph-a",
      "doc:graph-b",
      "doc:graph-c",
      "doc:graph-share-1"
    ]);
    assert.ok(local.edges.some((edge) => edge.source === "doc:graph-c" && edge.target === "doc:graph-a"), "backlink from c is included");
    assert.ok(local.edges.some((edge) => edge.source === "doc:graph-b" && edge.target === "doc:graph-a"), "relative backlink from b is included");
    assert.equal(local.focus.included, true);
    const deeper = await graphFor(service, "alpha-reader", "scope=documents&focus=doc:graph-a&depth=2");
    assert.ok(deeper.nodes.some((node) => node.id === "doc:graph-share-2"), "second hop reaches the second shared document");
    const isolated = await graphFor(service, "alpha-reader", "scope=documents&focus=doc:graph-d&depth=1");
    assert.deepEqual(isolated.nodes.map((node) => node.id), ["doc:graph-d"]);
    assert.equal(isolated.edges.length, 0);
    assert.equal(isolated.nodes[0]?.degree, 0);
  });

  await t.test("folder, type, search, status, depth and pagination are normalized after ACL", async () => {
    const folder = await graphFor(service, "alpha-reader", "scope=documents&folder=notes%2Fteam%2F&type=NOTE&q=%20beta%20");
    assert.deepEqual(folder.nodes.map((node) => node.id), ["doc:graph-b"]);
    assert.equal(folder.summary.eligibleNodes, 1);
    assert.equal(folder.filters.folder, "notes/team");
    assert.equal(folder.filters.type, "note");
    assert.equal(folder.filters.q, "beta");
    assert.equal(folder.filters.status, "current");
    assert.equal(folder.filters.depth, 0);

    const paged = await graphFor(service, "alpha-reader", "scope=documents&maxNodes=4&maxEdges=3&limit=2&offset=0");
    assert.equal(paged.summary.eligibleNodes, 6);
    assert.equal(paged.summary.eligibleEdges, 8);
    assert.equal(paged.summary.selectedNodes, 4);
    assert.equal(paged.summary.selectedEdges, 3);
    assert.equal(paged.summary.truncatedNodes, 2);
    assert.equal(paged.summary.truncatedEdges, 5);
    assert.equal(paged.nodes.length, 2);
    assert.ok(paged.edges.length <= 1, "only edges whose endpoints are on this page are returned");
    assert.equal(paged.page.total, 4);
    assert.equal(paged.page.hasMore, true);
    assert.equal(paged.page.nextOffset, 2);
    const pageTwo = await graphFor(service, "alpha-reader", "scope=documents&maxNodes=4&maxEdges=3&limit=2&offset=2");
    assert.equal(pageTwo.nodes.length, 2);
    assert.equal(pageTwo.page.hasMore, false);
    assert.equal(pageTwo.summary.eligibleNodes, 6, "counts never depend on the requested page");
    assert.equal(JSON.stringify(pageTwo).includes("graph-hidden"), false);
    assert.ok(pageTwo.nodes.every((node) => paged.nodes.every((first) => first.id !== node.id)));
  });

  await t.test("invalid filters, focus namespaces and over-limit requests fail closed", async () => {
    assert.throws(() => params("scope=documents&folder=..%2Fsecret"), /folder/);
    assert.throws(() => params("scope=documents&type=fact"), /type/);
    assert.throws(() => params("scope=documents&status=pending"), /status/);
    assert.throws(() => params("scope=documents&focus=item:abc"), /focus/);
    assert.throws(() => params("scope=documents&depth=9"), /depth/);
    assert.throws(() => params("scope=documents&maxNodes=5001"), /maxNodes/);
    assert.throws(() => params("scope=knowledge&folder=notes"), /folder/);
    assert.throws(() => params("scope=knowledge&status=stale"), /fresh/);
    assert.throws(() => params("scope=knowledge&focus=doc:graph-a"), /focus/);
    assert.throws(() => params("scope=unknown"), /scope/);
  });
});

test("graph knowledge: only authorized current published facts/relations and explicit evidence", async (t) => {
  const base = await setupBaseline();
  t.after(() => base.cleanup());
  const admin = principal("admin-reviewer");
  const alpha = principal("alpha-reader");
  const fresh = await base.service.listFreshPublicItems(admin);

  await t.test("nodes and edges match fresh public items and explicit relation/evidence only", async () => {
    const graph = await graphFor(base.service, "admin-reviewer", "scope=knowledge");
    assert.equal(graph.filters.status, "fresh");
    const itemNodes = graph.nodes.filter((node) => node.kind !== "source");
    const sourceNodes = graph.nodes.filter((node) => node.kind === "source");
    assert.equal(itemNodes.length, fresh.length);
    assert.ok(itemNodes.every((node) => node.freshness === "fresh" && fresh.some((item) => `item:${item.itemId}` === node.id)));
    const evidenceDocIds = new Set(fresh.flatMap((item) => item.evidence.map((evidence) => evidence.docId)));
    assert.deepEqual(sourceNodes.map((node) => node.docId).sort(), [...evidenceDocIds].sort());
    assert.ok(sourceNodes.every((node) => node.kind === "source" && node.path && node.title !== node.docId));

    const itemIds = new Set(itemNodes.map((node) => node.id));
    const sourceIds = new Set(sourceNodes.map((node) => node.id));
    assert.ok(graph.edges.every((edge) => edge.kind === "relation" || edge.kind === "evidence"));
    for (const edge of graph.edges) {
      assert.equal(edge.directed, true);
      if (edge.kind === "relation") {
        assert.ok(itemIds.has(edge.source) && itemIds.has(edge.target), "a relation edge joins two visible knowledge items");
        const relation = fresh.find((item) => item.itemId === edge.relationItemId);
        assert.ok(relation && relation.kind === "relation");
        assert.ok(edge.role === "from" || edge.role === "to");
      } else {
        assert.ok(itemIds.has(edge.source) && sourceIds.has(edge.target));
        assert.ok(Array.isArray(edge.evidence) && edge.evidence.length >= 1);
        assert.ok(edge.evidence.every((entry) => entry.locator.startsWith("callerwiki://source/")));
      }
    }
    const relationIds = new Set(fresh.filter((item) => item.kind === "relation").map((item) => `item:${item.itemId}`));
    const relationEdgeCount = graph.edges.filter((edge) => edge.kind === "relation").length;
    assert.ok(relationEdgeCount >= 2, "the fixture relation produces explicit from/to edges");
    assert.equal(graph.edges.some((edge) => edge.source.startsWith("item:") && edge.target.startsWith("item:") && edge.kind === "evidence"), false);
    assert.equal(
      graph.edges.some((edge) => edge.kind === "relation" && !relationIds.has(edge.source)),
      false
    );
    const noRelationFact = fresh.find((item) => item.key === "common.meeting.cadence");
    assert.ok(noRelationFact, "baseline has a fact without semantic relations");
    const noRelationNode = graph.nodes.find((node) => node.itemId === noRelationFact?.itemId);
    assert.ok(noRelationNode, "facts without relations remain visible");
    assert.equal(graph.edges.some((edge) => edge.kind === "relation" && (edge.source === noRelationNode?.id || edge.target === noRelationNode?.id)), false);
    assert.equal(graph.edges.some((edge) => edge.kind === "wiki" || edge.kind === "markdown" || edge.kind === "relative"), false);
  });

  await t.test("ACL filters item nodes, evidence docs and names before counts", async () => {
    const alphaGraph = await graphFor(base.service, "alpha-reader", "scope=knowledge");
    const adminGraph = await graphFor(base.service, "admin-reviewer", "scope=knowledge");
    const serialized = JSON.stringify(alphaGraph);
    assert.equal(serialized.includes("钴蓝"), false);
    assert.equal(serialized.includes("doc-cobalt-lab"), false);
    assert.equal(alphaGraph.nodes.some((node) => node.docId === "doc-cobalt-lab"), false);
    assert.ok(alphaGraph.summary.eligibleNodes < adminGraph.summary.eligibleNodes);
    assert.ok(alphaGraph.summary.eligibleEdges < adminGraph.summary.eligibleEdges);
    assert.equal(JSON.stringify(alphaGraph).includes("doc-beacon-monitor"), false);
  });

  await t.test("knowledge-only readers get evidence anchors without document titles or paths", async () => {
    const withoutDocs = await graphFor(base.service, "admin-reviewer", "scope=knowledge", { docsRead: false });
    const sourceNodes = withoutDocs.nodes.filter((node) => node.kind === "source");
    assert.ok(sourceNodes.length > 0);
    assert.ok(sourceNodes.every((node) => node.title === node.docId && node.label === node.docId));
    assert.ok(sourceNodes.every((node) => node.path === undefined && node.folder === undefined && node.docType === undefined));
    assert.ok(withoutDocs.edges.some((edge) => edge.kind === "evidence"));
    assert.equal(withoutDocs.edges.some((edge) => edge.kind === "relation"), true);
  });

  await t.test("local depth follows explicit relation edges and attaches evidence to included items", async () => {
    const relationId = await itemIdByKey(base.service, "rel.aurora.gateway-ledger");
    const relationFocus = await graphFor(base.service, "admin-reviewer", `scope=knowledge&focus=item:${relationId}&depth=1`);
    assert.ok(relationFocus.nodes.some((node) => node.itemId === relationId));
    const factKeys = relationFocus.nodes.filter((node) => node.kind === "fact").map((node) => node.key).sort();
    assert.deepEqual(factKeys, ["aurora.gateway.default-port", "aurora.ledger.retention"]);
    assert.ok(relationFocus.edges.filter((edge) => edge.kind === "relation").length === 2);
    assert.ok(relationFocus.edges.filter((edge) => edge.kind === "evidence").length >= 3);
    const factId = await itemIdByKey(base.service, "aurora.gateway.default-port");
    const oneHop = await graphFor(base.service, "admin-reviewer", `scope=knowledge&focus=item:${factId}&depth=1`);
    assert.equal(oneHop.nodes.some((node) => node.key === "aurora.ledger.retention"), false);
    assert.ok(oneHop.nodes.some((node) => node.kind === "relation"), "the relation item is adjacent at one hop");
    const twoHops = await graphFor(base.service, "admin-reviewer", `scope=knowledge&focus=item:${factId}&depth=2`);
    assert.ok(twoHops.nodes.some((node) => node.key === "aurora.ledger.retention"));
    assert.equal(twoHops.focus.included, true);
  });

  await t.test("type/search filters, truncation and limits apply to knowledge nodes only", async () => {
    const manual = await graphFor(base.service, "admin-reviewer", "scope=knowledge&type=manual&q=%E6%99%A8%E6%98%9F");
    const manualItems = manual.nodes.filter((node) => node.kind !== "source");
    assert.ok(manualItems.length > 0);
    assert.ok(manualItems.every((node) => node.kind === "manual"));
    assert.ok(manual.edges.every((edge) => edge.kind === "evidence" || edge.kind === "relation"));
    const bounded = await graphFor(base.service, "admin-reviewer", "scope=knowledge&maxNodes=3&maxEdges=2");
    assert.ok(bounded.nodes.length <= 3);
    assert.ok(bounded.edges.length <= 2);
    assert.ok(bounded.summary.truncatedNodes > 0);
    assert.ok(bounded.summary.truncatedEdges > 0);
    assert.ok(bounded.nodes.filter((node) => node.kind !== "source").length > 0, "knowledge items are prioritized over evidence anchors");
    const large = await graphFor(base.service, "admin-reviewer", "scope=knowledge&large=1");
    assert.equal(large.limits.large, true);
    assert.equal(large.limits.hardMaxNodes, LIMITS.hardMaxNodes);
    assert.equal(large.page.limit, LIMITS.hardMaxNodes);
  });

  await t.test("withdrawn, stale and pending knowledge never enters nodes, edges or counts", async () => {
    const before = await graphFor(base.service, "admin-reviewer", "scope=knowledge");
    const gatewayKey = "aurora.gateway.default-port";
    const gatewayItemId = await itemIdByKey(base.service, gatewayKey);
    const gatewayDoc = await base.service.getDoc(admin, "doc-aurora-gateway");
    await base.service.saveDocument(admin, "doc-aurora-gateway", {
      baseRevision: gatewayDoc.revision,
      content: `${gatewayDoc.content}\n\n补充说明：这是测试中的新编辑，尚未重新编译。\n`
    });
    const backupDoc = await base.service.getDoc(admin, "doc-common-backup");
    await base.service.saveDocument(admin, "doc-common-backup", {
      baseRevision: backupDoc.revision,
      content: `${backupDoc.content}\n\n- 【事实】key=pending.graph.only :: 仅处于待审状态的图谱测试事实。\n`
    });
    const pendingReport = await base.service.compileCandidates();
    const pending = (await base.service.listCandidates(admin, "pending")).filter((candidate) => candidate.itemKey === "pending.graph.only");
    assert.ok(pending.length >= 1);

    const after = await graphFor(base.service, "admin-reviewer", "scope=knowledge");
    const serialized = JSON.stringify(after);
    assert.equal(after.nodes.some((node) => node.itemId === gatewayItemId), false);
    assert.equal(after.nodes.some((node) => node.key === gatewayKey), false);
    assert.equal(after.nodes.some((node) => node.itemId === base.withdrawnItemId), false);
    assert.equal(after.nodes.some((node) => node.docId === "doc-aurora-gateway"), false);
    assert.equal(after.nodes.some((node) => node.key === "pending.graph.only" || node.title.includes("待审状态")), false);
    assert.equal(after.edges.some((edge) => edge.source === `item:${gatewayItemId}` || edge.target === `item:${gatewayItemId}`), false);
    assert.equal(after.edges.some((edge) => edge.source === `item:${base.withdrawnItemId}` || edge.target === `item:${base.withdrawnItemId}`), false);
    assert.equal(serialized.includes("仅处于待审状态"), false);
    assert.equal(serialized.includes("尚未重新编译"), false);
    assert.ok(after.summary.eligibleNodes < before.summary.eligibleNodes);
    assert.ok(after.summary.eligibleEdges < before.summary.eligibleEdges);
    assert.ok(pendingReport.candidatesCreated > 0);
  });
});

test("graph limits are configurable and large mode stays inside absolute hard ceilings", () => {
  const narrowed = resolveGraphLimits({
    CALLERWIKI_GRAPH_DEFAULT_MAX_NODES: "120",
    CALLERWIKI_GRAPH_DEFAULT_MAX_EDGES: "240",
    CALLERWIKI_GRAPH_HARD_MAX_NODES: "300",
    CALLERWIKI_GRAPH_HARD_MAX_EDGES: "600"
  });
  assert.deepEqual(narrowed, {
    defaultMaxNodes: 120,
    defaultMaxEdges: 240,
    hardMaxNodes: 300,
    hardMaxEdges: 600
  });
  const large = params("scope=documents&large=1", narrowed);
  assert.equal(large.maxNodes, 300);
  assert.equal(large.maxEdges, 600);
  assert.equal(large.limit, 300);
  assert.throws(() => params("scope=documents&maxNodes=301", narrowed), /maxNodes/);
  assert.throws(() => params("scope=documents&maxEdges=601", narrowed), /maxEdges/);
  const invalid = resolveGraphLimits({
    CALLERWIKI_GRAPH_DEFAULT_MAX_NODES: "999999",
    CALLERWIKI_GRAPH_HARD_MAX_NODES: "999999",
    CALLERWIKI_GRAPH_HARD_MAX_EDGES: "nope"
  });
  assert.equal(invalid.hardMaxNodes, 5000);
  assert.equal(invalid.defaultMaxNodes, 1000);
  assert.equal(invalid.hardMaxEdges, 15000);
  assert.equal(params("scope=documents&maxNodes=5000&maxEdges=15000", LIMITS).maxNodes, 5000);
  assert.throws(() => params("scope=documents&maxEdges=15001", LIMITS), /maxEdges/);
});
