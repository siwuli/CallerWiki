import test from "node:test";
import assert from "node:assert/strict";
import { assertLoopbackHost, startHttpServer } from "../src/http-server.ts";
import { createMcpHandler } from "../src/mcp.ts";
import { itemIdByKey, principal, setupBaseline } from "./helpers.ts";

test("HTTP 网页/只读 API 与只读 MCP：入口、权限、冲突与工具白名单", async (t) => {
  const base = await setupBaseline();
  const started = await startHttpServer(base.service, { host: "127.0.0.1", port: 0 });
  t.after(async () => {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
    base.cleanup();
  });
  const alpha = principal("alpha-reader");
  const beta = principal("beta-reader");
  const admin = principal("admin-reviewer");
  const gatewayId = await itemIdByKey(base.service, "aurora.gateway.default-port");

  async function call(pathname: string, options: { method?: string; principalId?: string; body?: unknown } = {}): Promise<{ status: number; json: any; headers: Headers; text: string }> {
    const headers: Record<string, string> = {};
    if (options.principalId) {
      headers["x-demo-principal"] = options.principalId;
    }
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
    }
    const response = await fetch(`${started.url}${pathname}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: response.status, json, headers: response.headers, text };
  }

  await t.test("健康检查无需认证且明确标注 mock；非回环绑定被拒绝", async () => {
    const health = await call("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.status, "ok");
    assert.equal(health.json.simulatedCompiler, true);
    assert.equal(health.json.llmUsed, false);
    assert.throws(() => assertLoopbackHost("0.0.0.0"), (error: any) => error.code === "VALIDATION_ERROR");
    await assert.rejects(
      () => startHttpServer(base.service, { host: "0.0.0.0", port: 0 }),
      (error: any) => error.code === "VALIDATION_ERROR"
    );
  });

  await t.test("演示页面可加载；缺少/未知身份返回 401", async () => {
    const page = await call("/");
    assert.equal(page.status, 200);
    assert.ok(page.text.includes("CallerWiki Wiki P0"));
    assert.ok(page.headers.get("content-security-policy")?.includes("default-src 'self'"));
    const missing = await call("/api/search?q=test");
    assert.equal(missing.status, 401);
    const unknown = await call("/api/search?q=test", { principalId: "not-a-user" });
    assert.equal(unknown.status, 401);
  });

  await t.test("文档读取按范围隔离，网页编辑使用 revision 乐观锁", async () => {
    const alphaDocs = await call("/api/docs", { principalId: "alpha-reader" });
    assert.equal(alphaDocs.status, 200);
    assert.ok(alphaDocs.json.some((doc: any) => doc.docId === "doc-aurora-gateway"));
    assert.equal(alphaDocs.json.some((doc: any) => doc.docId === "doc-cobalt-lab"), false);
    const betaDocs = await call("/api/docs", { principalId: "beta-reader" });
    assert.equal(betaDocs.status, 200);
    assert.equal(betaDocs.json.some((doc: any) => doc.docId === "doc-aurora-gateway"), false);
    assert.ok(betaDocs.json.some((doc: any) => doc.docId === "doc-beacon-release"));

    const doc = await call("/api/docs/doc-aurora-gateway", { principalId: "alpha-reader" });
    assert.equal(doc.status, 200);
    assert.equal(doc.json.revision, 1);
    assert.ok(doc.json.content.includes("9443"));
    assert.equal((await call("/api/docs/doc-aurora-gateway", { principalId: "beta-reader" })).status, 404);
    assert.equal((await call("/api/docs/doc-cobalt-lab", { principalId: "alpha-reader" })).status, 404);

    const changelog = await call("/api/docs/doc-aurora-changelog", { principalId: "alpha-reader" });
    assert.equal(changelog.status, 200);
    const edited = changelog.json.content.replace("2.4.0", "2.4.1");
    const saved = await call("/api/docs/doc-aurora-changelog", {
      method: "PUT",
      principalId: "alpha-reader",
      body: { baseRevision: 1, content: edited }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.revision, 2);
    const conflict = await call("/api/docs/doc-aurora-changelog", {
      method: "PUT",
      principalId: "alpha-reader",
      body: { baseRevision: 1, content: changelog.json.content }
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, "REVISION_CONFLICT");
    assert.equal(conflict.json.error.details.currentRevision, 2);
    assert.ok(conflict.json.error.details.currentContent.includes("2.4.1"));
    const badBody = await call("/api/docs/doc-aurora-changelog", {
      method: "PUT",
      principalId: "alpha-reader",
      body: { baseRevision: "x", content: 123 }
    });
    assert.equal(badBody.status, 422);
    assert.equal(badBody.json.error.code, "VALIDATION_ERROR");
  });

  await t.test("只读 search/get/related/来源定位按范围过滤", async () => {
    const alphaSearch = await call("/api/search?q=" + encodeURIComponent("发布流程"), { principalId: "alpha-reader" });
    assert.equal(alphaSearch.status, 200);
    assert.deepEqual(alphaSearch.json.results.map((item: any) => item.key), ["aurora.release.steps"]);
    const betaSearch = await call("/api/search?q=" + encodeURIComponent("发布流程"), { principalId: "beta-reader" });
    assert.deepEqual(betaSearch.json.results.map((item: any) => item.key), ["beacon.release.steps"]);
    const adminSearch = await call("/api/search?q=" + encodeURIComponent("发布流程"), { principalId: "admin-reviewer" });
    assert.deepEqual(
      adminSearch.json.results.map((item: any) => item.key).sort(),
      ["aurora.release.steps", "beacon.release.steps"]
    );
    const filtered = await call(
      "/api/search?q=" + encodeURIComponent("发布流程") + "&filter.product=aurora&filter.region=north",
      { principalId: "admin-reviewer" }
    );
    assert.deepEqual(filtered.json.results.map((item: any) => item.key), ["aurora.release.steps"]);

    const item = await call(`/api/items/${gatewayId}`, { principalId: "alpha-reader" });
    assert.equal(item.status, 200);
    assert.equal(item.json.key, "aurora.gateway.default-port");
    assert.equal(item.json.freshness, "fresh");
    assert.equal((await call(`/api/items/${gatewayId}`, { principalId: "beta-reader" })).status, 404);
    const locator = item.json.evidence[0].locator;
    const located = await call(`/api/source-locator?locator=${encodeURIComponent(locator)}`, { principalId: "alpha-reader" });
    assert.equal(located.status, 200);
    assert.equal(located.json.path, "vault/notes/aurora/晨星网关接入.md");
    assert.ok(located.json.excerpt.includes("9443"));
    assert.equal((await call(`/api/source-locator?locator=${encodeURIComponent(locator)}`, { principalId: "beta-reader" })).status, 404);
    const related = await call(`/api/items/${gatewayId}/related`, { principalId: "alpha-reader" });
    assert.equal(related.status, 200);
    assert.equal(related.json[0].item.key, "aurora.ledger.retention");
    const withdrawn = await call(`/api/items/${base.withdrawnItemId}`, { principalId: "alpha-reader" });
    assert.equal(withdrawn.status, 200);
    assert.equal(withdrawn.json.status, "withdrawn");
    assert.equal("statement" in withdrawn.json, false);
  });

  await t.test("审核/编译/撤回接口需要 reviewer，隔离候选不能发布", async () => {
    assert.equal((await call("/api/compile", { method: "POST", principalId: "alpha-reader", body: {} })).status, 403);
    assert.equal((await call("/api/candidates?status=pending", { principalId: "alpha-reader" })).status, 403);
    const compiled = await call("/api/compile", { method: "POST", principalId: "admin-reviewer", body: {} });
    assert.equal(compiled.status, 200);
    assert.equal(compiled.json.simulated, true);
    assert.equal(compiled.json.llmUsed, false);
    const pending = await call("/api/candidates?status=pending", { principalId: "admin-reviewer" });
    assert.equal(pending.status, 200);
    const quarantined = pending.json.find((candidate: any) => candidate.quarantined);
    assert.ok(quarantined);
    const approve = await call(`/api/candidates/${quarantined.id}/approve`, {
      method: "POST",
      principalId: "admin-reviewer",
      body: { reason: "不应通过" }
    });
    assert.equal(approve.status, 409);
    assert.equal(approve.json.error.code, "CANDIDATE_QUARANTINED");
    assert.equal(
      (await call(`/api/items/${base.withdrawnItemId}/withdraw`, { method: "POST", principalId: "alpha-reader", body: { reason: "越权" } })).status,
      403
    );
    assert.equal(
      (await call(`/api/items/${base.withdrawnItemId}/withdraw`, { method: "POST", principalId: "admin-reviewer", body: { reason: "再次撤回" } })).status,
      409
    );
  });

  await t.test("只读 MCP：只列出 3 个只读工具，固定主体，不暴露源文件/附件/写操作", async () => {
    const handleAlpha = createMcpHandler(base.service, alpha);
    const handleBeta = createMcpHandler(base.service, beta);
    const initialize = await handleAlpha({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    assert.equal(initialize?.result?.serverInfo?.name, "callerwiki-readonly");
    assert.ok(initialize?.result?.capabilities?.tools);
    const list = await handleAlpha({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = list?.result?.tools as Array<{ name: string; annotations?: { readOnlyHint?: boolean }; inputSchema?: any }>;
    assert.deepEqual(tools.map((tool) => tool.name).sort(), ["get_item", "get_related", "search_knowledge"]);
    assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint === true));
    const serializedTools = JSON.stringify(tools);
    for (const forbidden of ["read_doc", "write", "approve", "candidate", "ingest", "source_file", "attachment", "principal"]) {
      assert.equal(serializedTools.includes(forbidden), false, `MCP 工具不应包含 ${forbidden}`);
    }
    const search = await handleAlpha({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "search_knowledge", arguments: { query: "晨星网关默认端口", appliesTo: { product: "aurora", region: "north" } } }
    });
    assert.equal(search?.result?.isError, false);
    const searchPayload = search?.result?.structuredContent as any;
    assert.equal(searchPayload.results[0].key, "aurora.gateway.default-port");
    assert.equal("path" in searchPayload.results[0].evidence[0], false);
    const betaSearch = await handleBeta({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "search_knowledge", arguments: { query: "默认端口" } }
    });
    assert.equal(betaSearch?.result?.structuredContent?.total, 0);
    const get = await handleAlpha({
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "get_item", arguments: { itemId: gatewayId } }
    });
    assert.equal(get?.result?.structuredContent?.key, "aurora.gateway.default-port");
    const denied = await handleBeta({
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "get_item", arguments: { itemId: gatewayId } }
    });
    assert.equal(denied?.result?.isError, true);
    assert.ok(denied?.result?.content?.[0]?.text?.includes("NOT_FOUND"));
    const tombstone = await handleAlpha({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "get_item", arguments: { itemId: base.withdrawnItemId } }
    });
    assert.equal(tombstone?.result?.structuredContent?.status, "withdrawn");
    assert.equal("statement" in tombstone?.result?.structuredContent, false);
    const related = await handleAlpha({
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "get_related", arguments: { itemId: gatewayId } }
    });
    assert.equal(related?.result?.structuredContent?.[0]?.item?.key, "aurora.ledger.retention");
    const forbiddenTool = await handleAlpha({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "read_doc", arguments: { docId: "doc-aurora-gateway" } }
    });
    assert.equal(forbiddenTool?.error?.code, -32602);
    const writeTool = await handleAlpha({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "approve_candidate", arguments: { candidateId: "x" } }
    });
    assert.equal(writeTool?.error?.code, -32602);
    const notification = await handleAlpha({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(notification, null);
  });
});
