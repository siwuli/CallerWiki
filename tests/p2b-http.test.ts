import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createP1TestContext, rawHttpRequest, P1HttpClient, TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";
import { MCP_HTTP_MAX_BODY_BYTES } from "../src/mcp-http.ts";
import { CALLER_ENGINE } from "../src/mcp-caller.ts";

interface TokenIssue {
  token: string;
  record: any;
}

async function issueToken(
  owner: P1HttpClient,
  label: string,
  capabilities: string[],
  dataScopes: string[]
): Promise<TokenIssue> {
  const response = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label, capabilities, dataScopes }
  });
  assert.equal(response.status, 201, response.text);
  return response.json as TokenIssue;
}

interface McpFetchOptions {
  method?: string;
  version?: string | null;
  headers?: Record<string, string>;
}

async function mcpFetch(
  baseUrl: string,
  token: string | null,
  body: unknown,
  options: McpFetchOptions = {}
): Promise<{ status: number; text: string; json: any; headers: Headers }> {
  const method = options.method ?? "POST";
  const headers: Record<string, string> = {
    accept: "application/json, text/event-stream",
    ...(options.headers ?? {})
  };
  if (token) headers.authorization = `Bearer ${token}`;
  if (method !== "GET" && !headers["content-type"]) headers["content-type"] = "application/json";
  if (method !== "GET" && options.version !== null) headers["mcp-protocol-version"] = options.version ?? "2026-07-28";
  const response = await fetch(`${baseUrl}/mcp`, {
    method,
    headers,
    ...(method !== "GET" && body !== undefined
      ? { body: typeof body === "string" ? body : JSON.stringify(body) }
      : {})
  });
  const text = await response.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, text, json, headers: response.headers };
}

function initialize(id: number, protocolVersion = "2026-07-28"): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: "callerwiki-fetch-test", version: "1.0" }
    }
  };
}

function errorFromToolResult(result: any): any {
  assert.equal(result?.isError, true, "expected an MCP tool error result");
  return JSON.parse(result.content[0].text).error;
}

async function toolCall(baseUrl: string, token: string, name: string, args: unknown): Promise<any> {
  return mcpFetch(baseUrl, token, {
    jsonrpc: "2.0",
    id: 77,
    method: "tools/call",
    params: { name, arguments: args }
  });
}

test("P2b 远端 MCP 传输：Bearer-only、协议版本、JSON-RPC、Host/Origin/大小边界、capability 工具集和撤销", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  const owner = new P1HttpClient(ctx.baseUrl);
  assert.equal((await owner.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const read = await issueToken(owner, "P2b 只读知识", ["knowledge:read"], ["team:alpha"]);

  const missing = await mcpFetch(ctx.baseUrl, null, initialize(1));
  assert.equal(missing.status, 401);
  assert.match(missing.headers.get("www-authenticate") ?? "", /^Bearer /);
  assert.equal((await mcpFetch(ctx.baseUrl, null, initialize(1), { headers: { cookie: owner.cookie } })).status, 401);
  assert.equal(
    (await mcpFetch(ctx.baseUrl, null, initialize(1), { headers: { "x-demo-principal": "admin-reviewer" } })).status,
    401
  );
  const queryToken = await fetch(`${ctx.baseUrl}/mcp?token=${encodeURIComponent(read.token)}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(initialize(1))
  });
  assert.equal(queryToken.status, 400);
  const queryText = await queryToken.text();
  assert.equal(queryText.includes(read.token), false, "query token must not be echoed or accepted");

  for (const version of ["2025-03-26", "2025-06-18", "2025-11-25", "2026-07-28"]) {
    const init = await mcpFetch(ctx.baseUrl, read.token, initialize(1, version), { version });
    assert.equal(init.status, 200, init.text);
    assert.equal(init.json.result.protocolVersion, version);
    assert.equal(init.json.result.serverInfo.name, "callerwiki-readonly");
    assert.equal(Boolean(init.json.result.capabilities.tools), true);
    assert.equal(Boolean(init.json.result.capabilities.resources), true);
    assert.equal(init.headers.get("mcp-protocol-version"), version);
  }
  const fallback = await mcpFetch(ctx.baseUrl, read.token, initialize(2, "2099-01-01"), { version: "2025-06-18" });
  assert.equal(fallback.status, 200);
  assert.equal(fallback.json.result.protocolVersion, "2026-07-28", "unsupported initialize negotiation falls back to latest supported");

  const readTools = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 3, method: "tools/list" }, { version: "2025-06-18" });
  assert.equal(readTools.status, 200);
  assert.deepEqual(
    readTools.json.result.tools.map((tool: any) => tool.name),
    ["search_knowledge", "get_item", "get_related", "get_context_pack"]
  );
  assert.equal(readTools.json.result.tools.every((tool: any) => tool.annotations?.readOnlyHint === true), true);
  assert.equal(readTools.headers.get("mcp-protocol-version"), "2025-06-18");
  const resources = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 4, method: "resources/list" }, { version: "2025-06-18" });
  assert.equal(resources.status, 200);
  assert.ok(resources.json.result.resources.some((entry: any) => entry.uri === "callerwiki://knowledge/catalog"));
  const templates = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 5, method: "resources/templates/list" }, { version: "2025-06-18" });
  assert.deepEqual(templates.json.result.resourceTemplates, []);

  const notification = await mcpFetch(
    ctx.baseUrl,
    read.token,
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { version: "2025-06-18" }
  );
  assert.equal(notification.status, 202);
  assert.equal(notification.text, "");
  const unknownNotification = await mcpFetch(
    ctx.baseUrl,
    read.token,
    { jsonrpc: "2.0", method: "notifications/unknown-example" },
    { version: "2025-06-18" }
  );
  assert.equal(unknownNotification.status, 202);
  assert.equal(unknownNotification.text, "");

  const malformed = await mcpFetch(ctx.baseUrl, read.token, "{not-json", { version: "2025-06-18" });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.json.error.code, -32700);
  assert.equal(malformed.json.id, null);
  const invalid = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "1.0", id: 6, method: "ping" }, { version: "2025-06-18" });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.error.code, -32600);
  const unknownMethod = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 7, method: "not/supported" }, { version: "2025-06-18" });
  assert.equal(unknownMethod.status, 200);
  assert.equal(unknownMethod.json.error.code, -32601);
  const badVersion = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 8, method: "tools/list" }, { version: "1999-01-01" });
  assert.equal(badVersion.status, 400);
  assert.equal(badVersion.json.error.code, -32600);

  const get = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 9, method: "ping" }, { method: "GET", version: "2025-06-18" });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("allow"), "POST");
  const evilOrigin = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 10, method: "tools/list" }, { version: "2025-06-18", headers: { origin: "https://evil.example" } });
  assert.equal(evilOrigin.status, 403);
  const sameOrigin = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 10, method: "tools/list" }, { version: "2025-06-18", headers: { origin: ctx.baseUrl } });
  assert.equal(sameOrigin.status, 200);
  const evilHost = await rawHttpRequest(ctx.baseUrl, "/mcp", {
    method: "POST",
    headers: {
      host: "evil.example",
      authorization: `Bearer ${read.token}`,
      "content-type": "application/json",
      accept: "application/json",
      "mcp-protocol-version": "2025-06-18"
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 11, method: "ping" })
  });
  assert.equal(evilHost.status, 421);
  const tooLarge = await mcpFetch(ctx.baseUrl, read.token, {
    jsonrpc: "2.0",
    id: 12,
    method: "ping",
    padding: "x".repeat(MCP_HTTP_MAX_BODY_BYTES)
  }, { version: "2025-06-18" });
  assert.equal(tooLarge.status, 413);

  const writer = await issueToken(owner, "P2b 源作者", ["sources:read", "sources:write"], ["team:alpha"]);
  const proposer = await issueToken(owner, "P2b 提案者", ["proposals:write"], ["team:alpha"]);
  const reviewer = await issueToken(owner, "P2b 独立审核", ["proposals:review"], ["team:alpha"]);
  const toolNamesFor = async (token: string): Promise<{ names: string[]; init: any }> => {
    const init = await mcpFetch(ctx.baseUrl, token, initialize(20, "2026-07-28"));
    assert.equal(init.status, 200, init.text);
    const list = await mcpFetch(ctx.baseUrl, token, { jsonrpc: "2.0", id: 21, method: "tools/list" }, { version: "2026-07-28" });
    return { init: init.json.result, names: (list.json.result.tools ?? []).map((tool: any) => tool.name) };
  };
  const writerTools = await toolNamesFor(writer.token);
  assert.deepEqual(writerTools.names, ["list_sources", "get_source", "create_source", "update_source"]);
  assert.equal(writerTools.init.serverInfo.name, "callerwiki");
  assert.equal(Boolean(writerTools.init.capabilities.resources), false);
  const proposerTools = await toolNamesFor(proposer.token);
  assert.deepEqual(proposerTools.names, ["submit_knowledge_candidate", "get_knowledge_candidate"]);
  const reviewerTools = await toolNamesFor(reviewer.token);
  assert.deepEqual(reviewerTools.names, ["get_knowledge_candidate", "list_knowledge_candidates", "review_knowledge_candidate"]);

  const readUpdate = await toolCall(ctx.baseUrl, read.token, "update_source", { docId: "doc-aurora-gateway" });
  assert.equal(readUpdate.status, 200);
  assert.equal(readUpdate.json.error.code, -32602);
  assert.equal(JSON.stringify(readUpdate.json).includes("sources:write"), true);

  const info = await owner.request("/api/mcp/info");
  assert.equal(info.status, 200);
  assert.equal(info.json.endpoint, "/mcp");
  assert.equal(info.json.callerModelDriven, true);
  assert.equal(info.json.capabilities.some((entry: any) => entry.capability === "sources:write" && entry.tools.some((tool: any) => tool.name === "update_source")), true);
  assert.equal(JSON.stringify(info.json).includes(read.token), false);

  const revoked = await owner.request("/api/auth/tokens/revoke", { method: "POST", body: { id: read.record.id } });
  assert.equal(revoked.status, 200);
  const afterRevoke = await mcpFetch(ctx.baseUrl, read.token, { jsonrpc: "2.0", id: 30, method: "tools/list" }, { version: "2025-06-18" });
  assert.equal(afterRevoke.status, 401);
  assert.equal(afterRevoke.text.includes(read.token), false);
});

test("P2b 调用方完整链路：作者条件保存/幂等、精确引用提案、独立审核、范围隔离、A→B→撤回无旧值回退", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  const owner = new P1HttpClient(ctx.baseUrl);
  assert.equal((await owner.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const compilerStatus = await owner.request("/api/compiler/status");
  assert.equal(compilerStatus.status, 200);
  assert.equal(compilerStatus.json.mode, "unavailable", "caller workflow must not depend on a configured server compiler");

  const reader = await issueToken(owner, "P2b 只读知识", ["knowledge:read"], ["team:alpha"]);
  const author = await issueToken(owner, "P2b 源作者", ["sources:read", "sources:write"], ["team:alpha"]);
  const proposer = await issueToken(owner, "P2b 提案者", ["proposals:write"], ["team:alpha"]);
  const reviewer = await issueToken(owner, "P2b 独立审核 alpha", ["proposals:review"], ["team:alpha"]);
  const reviewerBeta = await issueToken(owner, "P2b 独立审核 beta", ["proposals:review"], ["team:beta"]);
  const admin = { id: "p2b-test-admin", scopes: ["team:alpha", "team:beta", "team:gamma"] };
  const docId = "doc-aurora-gateway";

  const okContent = (res: any): any => {
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.result?.isError, false, res.text);
    return res.json.result.structuredContent;
  };

  const noFilter = await toolCall(ctx.baseUrl, author.token, "list_sources", {});
  assert.equal(errorFromToolResult(noFilter.json.result).code, "VALIDATION_ERROR");
  const sourceListRes = await toolCall(ctx.baseUrl, author.token, "list_sources", { query: "晨星" });
  const sourceList = okContent(sourceListRes);
  const summary = sourceList.items.find((item: any) => item.docId === docId);
  assert.ok(summary, JSON.stringify(sourceList));
  assert.equal(Object.hasOwn(summary, "path"), false);
  assert.equal(Object.hasOwn(summary, "content"), false);
  assert.equal(JSON.stringify(sourceList).includes("vault/"), false);
  assert.equal(Object.hasOwn(summary, "contentHash"), true);

  const sourceRes = await toolCall(ctx.baseUrl, author.token, "get_source", { docId, revision: summary.revision });
  const original = okContent(sourceRes);
  assert.equal(original.revision, summary.revision);
  assert.equal(original.contentHash, summary.contentHash);
  assert.equal(original.content.includes("晨星网关"), true);
  assert.equal(original.lines.length, original.lineCount);
  assert.equal(typeof original.lines.find((line: any) => line.line === 13).locator, "string");
  assert.equal("path" in original, false);
  const wrongRevision = await toolCall(ctx.baseUrl, author.token, "get_source", { docId, revision: 999 });
  assert.equal(errorFromToolResult(wrongRevision.json.result).code, "SOURCE_REVISION_STALE");

  const allDocs = await ctx.service.listDocs(admin);
  const betaOnly = allDocs.find((doc) => doc.access.length > 0 && doc.access.every((scope) => scope === "team:beta"));
  assert.ok(betaOnly);
  const crossRead = await toolCall(ctx.baseUrl, author.token, "get_source", { docId: betaOnly!.docId });
  assert.equal(errorFromToolResult(crossRead.json.result).code, "NOT_FOUND");
  const crossWrite = await toolCall(ctx.baseUrl, author.token, "update_source", {
    docId: betaOnly!.docId,
    baseRevision: betaOnly!.revision,
    content: "---\nid: route-check\n---\nnever allowed\n",
    idempotencyKey: "p2b-cross-scope"
  });
  assert.equal(errorFromToolResult(crossWrite.json.result).code, "NOT_FOUND");

  const updatedContent = `${original.content.replace(/\s+$/, "")}\n\nThe caller-MCP synthetic backup target is demo-777.\n`;
  const updateArgs = {
    docId,
    baseRevision: original.revision,
    baseContentHash: original.contentHash,
    content: updatedContent,
    idempotencyKey: "p2b-author-update-1"
  };
  const updateRes = await toolCall(ctx.baseUrl, author.token, "update_source", updateArgs);
  const updated = okContent(updateRes);
  assert.equal(updated.revision, original.revision + 1);
  assert.equal(updated.replayed, false);
  assert.notEqual(updated.contentHash, original.contentHash);
  const serviceDoc = await ctx.service.getDoc(admin, docId);
  const fnsPath = serviceDoc.path.slice("vault/".length);
  const noteAfterUpdate = ctx.fixture.notes.get(fnsPath);
  assert.ok(noteAfterUpdate);
  assert.equal(noteAfterUpdate!.revision, updated.revision, "FNS conditional revision was advanced once");
  const fnsUpdateCalls = (): number => ctx.fixture.requests.filter((request) => request.method === "POST" && request.pathname === "/api/note").length;
  assert.equal(fnsUpdateCalls(), 1);

  const replay = okContent(await toolCall(ctx.baseUrl, author.token, "update_source", updateArgs));
  assert.equal(replay.replayed, true);
  assert.equal(replay.revision, updated.revision);
  assert.equal(fnsUpdateCalls(), 1, "successful idempotent replay must not issue another FNS write");
  const sameKeyDiff = await toolCall(ctx.baseUrl, author.token, "update_source", {
    ...updateArgs,
    content: `${updatedContent}\nconflicting replay body\n`
  });
  assert.equal(errorFromToolResult(sameKeyDiff.json.result).code, "IDEMPOTENCY_CONFLICT");
  assert.equal(fnsUpdateCalls(), 1);

  const staleWrite = await toolCall(ctx.baseUrl, author.token, "update_source", {
    docId,
    baseRevision: original.revision,
    content: `${updatedContent}\nstale revision write\n`,
    idempotencyKey: "p2b-author-update-stale"
  });
  const staleWriteError = errorFromToolResult(staleWrite.json.result);
  assert.equal(staleWriteError.code, "REVISION_CONFLICT");
  assert.equal(JSON.stringify(staleWriteError).includes("demo-777"), false, "conflict details must not include current source content");
  assert.equal(fnsUpdateCalls(), 1);
  const afterStale = await ctx.service.getDoc(admin, docId);
  assert.equal(afterStale.revision, updated.revision);
  assert.equal(afterStale.contentHash, updated.contentHash);

  const sourceAfter = okContent(await toolCall(ctx.baseUrl, author.token, "get_source", { docId, revision: updated.revision }));
  const marker = sourceAfter.lines.find((line: any) => line.text.includes("caller-MCP synthetic backup target"));
  assert.ok(marker);
  const quote = marker.text.trim();
  const quoteHash = createHash("sha256").update(quote).digest("hex");
  const citation = {
    docId,
    revision: sourceAfter.revision,
    lineStart: marker.line,
    lineEnd: marker.line,
    quoteHash
  };
  const candidateArgs = {
    operation: "upsert",
    kind: "fact",
    itemKey: "caller.p2b.backup-target",
    title: "Caller MCP Synthetic Backup Target",
    statement: "The caller-MCP synthetic backup target is demo-777.",
    appliesTo: sourceAfter.appliesTo,
    citations: [citation],
    modelName: "caller-fixture-model",
    idempotencyKey: "p2b-submit-1"
  };
  const submitRes = await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", candidateArgs);
  const submitted = okContent(submitRes);
  const candidate = submitted.candidate;
  assert.equal(submitted.status, "pending");
  assert.equal(submitted.requiresReview, true);
  assert.equal(candidate.engine, CALLER_ENGINE);
  assert.equal(candidate.callerProvenance.submittedBy, `token:${proposer.record.id}`);
  assert.equal(candidate.callerProvenance.modelName, "caller-fixture-model");
  assert.equal(candidate.compilerProvenance.provider, "external-caller");
  assert.equal(candidate.compilerProvenance.model, "caller-fixture-model");
  assert.deepEqual(candidate.access, [...sourceDocAccess(original, serviceDoc)]);
  assert.equal(candidate.evidence.length, 1);
  assert.equal(candidate.evidence[0].locator, marker.locator);
  assert.equal(candidate.evidence[0].quoteSha256, quoteHash);
  assert.equal(candidate.baseSourceRevisions[docId], sourceAfter.revision);

  const forgedAcl = await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", {
    ...candidateArgs,
    access: ["team:gamma"],
    idempotencyKey: "p2b-submit-forged-acl"
  });
  const forgedError = errorFromToolResult(forgedAcl.json.result);
  assert.equal(forgedError.code, "VALIDATION_ERROR");
  assert.equal(forgedError.details?.field, "access");
  const secretCandidate = await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", {
    ...candidateArgs,
    statement: "synthetic secret TEST-ONLY-SYNTHETIC-VALUE",
    idempotencyKey: "p2b-submit-secret"
  });
  const secretError = errorFromToolResult(secretCandidate.json.result);
  assert.equal(secretError.code, "VALIDATION_ERROR");
  assert.equal(JSON.stringify(secretCandidate.json).includes("TEST-ONLY-SYNTHETIC-VALUE"), false);
  const unknownCitation = await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", {
    ...candidateArgs,
    citations: [{ ...citation, docId: "doc-p2b-missing" }],
    idempotencyKey: "p2b-submit-unknown"
  });
  assert.equal(errorFromToolResult(unknownCitation.json.result).code, "NOT_FOUND");
  const wrongQuote = await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", {
    ...candidateArgs,
    citations: [{ ...citation, quoteHash: "0".repeat(64) }],
    idempotencyKey: "p2b-submit-wrong-quote"
  });
  assert.equal(errorFromToolResult(wrongQuote.json.result).code, "CITATION_QUOTE_HASH_MISMATCH");
  const wrongApplies = await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", {
    ...candidateArgs,
    itemKey: "caller.p2b.wrong-applies",
    appliesTo: { product: "different", region: "north" },
    idempotencyKey: "p2b-submit-wrong-applies"
  });
  assert.equal(errorFromToolResult(wrongApplies.json.result).code, "CITATION_APPLIES_TO_MISMATCH");
  const staleCitation = await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", {
    ...candidateArgs,
    citations: [{ ...citation, revision: original.revision }],
    idempotencyKey: "p2b-submit-stale-citation"
  });
  assert.equal(errorFromToolResult(staleCitation.json.result).code, "CITATION_REVISION_STALE");

  const readerSubmit = await toolCall(ctx.baseUrl, reader.token, "submit_knowledge_candidate", candidateArgs);
  assert.equal(readerSubmit.json.error.code, -32602);
  assert.equal(readerSubmit.json.error.data?.code, "FORBIDDEN");
  const proposerReview = await toolCall(ctx.baseUrl, proposer.token, "review_knowledge_candidate", {
    candidateId: candidate.id,
    decision: "approve"
  });
  assert.equal(proposerReview.json.error.code, -32602);

  const ownCandidate = okContent(await toolCall(ctx.baseUrl, proposer.token, "get_knowledge_candidate", { candidateId: candidate.id }));
  assert.equal(ownCandidate.visibleAs, "submitter");
  const reviewerCandidate = okContent(await toolCall(ctx.baseUrl, reviewer.token, "get_knowledge_candidate", { candidateId: candidate.id }));
  assert.equal(reviewerCandidate.visibleAs, "reviewer");
  const readerCandidate = await toolCall(ctx.baseUrl, reader.token, "get_knowledge_candidate", { candidateId: candidate.id });
  assert.equal(readerCandidate.json.error.code, -32602);

  const betaList = okContent(await toolCall(ctx.baseUrl, reviewerBeta.token, "list_knowledge_candidates", { status: "pending" }));
  assert.equal(betaList.candidates.some((entry: any) => entry.id === candidate.id), false);
  const betaReview = await toolCall(ctx.baseUrl, reviewerBeta.token, "review_knowledge_candidate", {
    candidateId: candidate.id,
    decision: "approve",
    idempotencyKey: "p2b-review-beta-denied"
  });
  assert.equal(errorFromToolResult(betaReview.json.result).code, "NOT_FOUND");
  const reviewerList = okContent(await toolCall(ctx.baseUrl, reviewer.token, "list_knowledge_candidates", { status: "pending" }));
  assert.equal(reviewerList.candidates.length, 1);
  assert.equal(reviewerList.candidates[0].id, candidate.id);

  const reviewArgs = { candidateId: candidate.id, decision: "approve", reason: "P2b 合成候选证据/范围通过", idempotencyKey: "p2b-review-1" };
  const approvedRes = await toolCall(ctx.baseUrl, reviewer.token, "review_knowledge_candidate", reviewArgs);
  const approved = okContent(approvedRes);
  assert.equal(approved.decision, "approved");
  assert.equal(approved.version, 1);
  assert.equal(approved.status, "published");
  assert.equal(approved.item.engine, CALLER_ENGINE);
  assert.equal(approved.item.statement, candidateArgs.statement);
  assert.equal(approved.replayed, false);
  const approvedReplay = okContent(await toolCall(ctx.baseUrl, reviewer.token, "review_knowledge_candidate", reviewArgs));
  assert.equal(approvedReplay.replayed, true);
  assert.equal(approvedReplay.version, 1);
  const emptyPending = okContent(await toolCall(ctx.baseUrl, reviewer.token, "list_knowledge_candidates", {}));
  assert.equal(emptyPending.candidates.length, 0);

  const itemId = candidate.itemId;
  const searchRead = okContent(await toolCall(ctx.baseUrl, reader.token, "search_knowledge", { query: "Caller MCP" }));
  assert.equal(searchRead.results.some((entry: any) => entry.itemId === itemId), true);
  const itemRead = okContent(await toolCall(ctx.baseUrl, reader.token, "get_item", { itemId }));
  assert.equal(itemRead.status, "published");
  assert.equal(itemRead.currentVersion, 1);
  assert.equal(itemRead.engine, CALLER_ENGINE);
  assert.equal(itemRead.freshness, "fresh");
  const contextRead = okContent(await toolCall(ctx.baseUrl, reader.token, "get_context_pack", { query: "Caller MCP" }));
  assert.equal(contextRead.results.some((entry: any) => entry.itemId === itemId), true);

  const staleCandidateArgs = {
    operation: "upsert",
    kind: "fact",
    itemKey: "caller.p2b.stale-candidate",
    title: "Caller MCP Stale Candidate",
    statement: "This candidate was based on the previous source revision.",
    appliesTo: sourceAfter.appliesTo,
    citations: [citation],
    idempotencyKey: "p2b-submit-stale-candidate"
  };
  const staleCandidate = okContent(await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", staleCandidateArgs)).candidate;

  const contentB = sourceAfter.content.replace("demo-777", "demo-888");
  assert.notEqual(contentB, sourceAfter.content);
  const updatedB = okContent(await toolCall(ctx.baseUrl, author.token, "update_source", {
    docId,
    baseRevision: sourceAfter.revision,
    baseContentHash: sourceAfter.contentHash,
    content: contentB,
    idempotencyKey: "p2b-author-update-2"
  }));
  assert.equal(updatedB.revision, sourceAfter.revision + 1);
  const staleReview = await toolCall(ctx.baseUrl, reviewer.token, "review_knowledge_candidate", {
    candidateId: staleCandidate.id,
    decision: "approve",
    idempotencyKey: "p2b-review-stale-source"
  });
  assert.equal(errorFromToolResult(staleReview.json.result).code, "CANDIDATE_STALE_SOURCE");
  assert.equal(await ctx.adapter.getRecord("items", staleCandidate.itemId), null);

  const sourceB = okContent(await toolCall(ctx.baseUrl, author.token, "get_source", { docId, revision: updatedB.revision }));
  const lineB = sourceB.lines.find((line: any) => line.text.includes("demo-888"));
  assert.ok(lineB);
  const quoteB = lineB.text.trim();
  const citationB = { ...citation, revision: sourceB.revision, lineStart: lineB.line, lineEnd: lineB.line, quoteHash: createHash("sha256").update(quoteB).digest("hex") };
  const bArgs = {
    ...candidateArgs,
    title: "Caller MCP Synthetic Backup Target B",
    statement: "The caller-MCP synthetic backup target is demo-888.",
    baseItemVersion: 1,
    citations: [citationB],
    idempotencyKey: "p2b-submit-b"
  };
  const bCandidate = okContent(await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", bArgs)).candidate;
  assert.equal(bCandidate.itemId, itemId);
  assert.equal(bCandidate.baseItemVersion, 1);
  assert.equal(bCandidate.evidence[0].revision, sourceB.revision);
  const bApproved = okContent(await toolCall(ctx.baseUrl, reviewer.token, "review_knowledge_candidate", {
    candidateId: bCandidate.id,
    decision: "approve",
    reason: "P2b A→B 合成审核",
    idempotencyKey: "p2b-review-b"
  }));
  assert.equal(bApproved.version, 2);
  assert.equal(bApproved.item.statement.includes("demo-888"), true);
  const bRead = okContent(await toolCall(ctx.baseUrl, reader.token, "get_item", { itemId }));
  assert.equal(bRead.currentVersion, 2);
  assert.equal(bRead.statement.includes("demo-888"), true);

  const withdrawCandidate = okContent(await toolCall(ctx.baseUrl, proposer.token, "submit_knowledge_candidate", {
    operation: "withdraw",
    kind: "fact",
    itemKey: candidateArgs.itemKey,
    title: "Caller MCP Synthetic Backup Target B",
    statement: "Request independent review to withdraw the synthetic caller target.",
    appliesTo: sourceB.appliesTo,
    baseItemVersion: 2,
    citations: [citationB],
    idempotencyKey: "p2b-submit-withdraw"
  })).candidate;
  assert.equal(withdrawCandidate.operation, "withdraw");
  assert.equal(withdrawCandidate.status, "pending");
  assert.equal(withdrawCandidate.baseItemVersion, 2);
  assert.equal(withdrawCandidate.engine, CALLER_ENGINE);
  const withdrawn = okContent(await toolCall(ctx.baseUrl, reviewer.token, "review_knowledge_candidate", {
    candidateId: withdrawCandidate.id,
    decision: "approve",
    reason: "P2b 合成 A→B→撤回回归",
    idempotencyKey: "p2b-review-withdraw"
  }));
  assert.equal(withdrawn.decision, "approved");
  assert.equal(withdrawn.status, "withdrawn");
  assert.equal(withdrawn.version, 3);
  const afterSearch = okContent(await toolCall(ctx.baseUrl, reader.token, "search_knowledge", { query: "Caller MCP", includeStale: true }));
  assert.equal(afterSearch.results.some((entry: any) => entry.itemId === itemId), false);
  const afterContext = okContent(await toolCall(ctx.baseUrl, reader.token, "get_context_pack", { query: "Caller MCP", includeStale: true }));
  assert.equal(afterContext.results.some((entry: any) => entry.itemId === itemId), false);
  const tombstone = okContent(await toolCall(ctx.baseUrl, reader.token, "get_item", { itemId }));
  assert.equal(tombstone.status, "withdrawn");
  assert.equal(tombstone.currentVersion, 3);
  assert.equal("statement" in tombstone, false);
  assert.equal("evidence" in tombstone, false);
  assert.equal(JSON.stringify(tombstone).includes("demo-777"), false);
  assert.equal(JSON.stringify(tombstone).includes("demo-888"), false);
  const afterResources = await mcpFetch(ctx.baseUrl, reader.token, { jsonrpc: "2.0", id: 99, method: "resources/list" }, { version: "2026-07-28" });
  assert.equal(JSON.stringify(afterResources.json).includes(itemId), false);

  const versions = (await ctx.adapter.listRecords<any>("itemVersions"))
    .map((record) => record.value)
    .filter((value) => value.itemId === itemId)
    .sort((left, right) => left.version - right.version);
  assert.equal(versions.length, 3);
  assert.equal(versions[0].statement.includes("demo-777"), true);
  assert.equal(versions[1].statement.includes("demo-888"), true);
  assert.equal(versions[2].status, "withdrawn");
  assert.equal(versions[2].statement, "");
  assert.equal(versions[2].evidence.length, 0);
});

test("P2b 调用方 create_source：服务器生成稳定 ID、确认/ACL 校验、FNS 新建与幂等重放不重复创建", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  const owner = new P1HttpClient(ctx.baseUrl);
  assert.equal((await owner.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const author = await issueToken(owner, "P2b 新建作者", ["sources:read", "sources:write"], ["team:alpha"]);
  const path = "notes/aurora/p2b-caller-new-note.md";
  const args = {
    path,
    title: "P2b Caller New Note",
    type: "note",
    access: ["team:alpha"],
    appliesTo: { region: "north", product: "aurora" },
    content: "# P2b Caller New Note\n\nThe caller creates a new synthetic source through MCP.\n",
    confirmOwn: true,
    idempotencyKey: "p2b-create-1"
  };
  const createdRes = await toolCall(ctx.baseUrl, author.token, "create_source", args);
  assert.equal(createdRes.json.result?.isError, false, createdRes.text);
  const created = createdRes.json.result.structuredContent;
  assert.match(created.docId, /^doc-[a-f0-9]{12}$/);
  assert.equal(created.revision, 1);
  assert.equal(created.replayed, false);
  assert.equal(await ctx.fixture.notes.has(path), true);
  assert.equal(ctx.fixture.notes.size, 13);
  const createdRead = await toolCall(ctx.baseUrl, author.token, "get_source", { docId: created.docId, revision: 1 });
  assert.equal(createdRead.json.result?.isError, false, createdRead.text);
  const content = createdRead.json.result.structuredContent;
  assert.equal(content.content.includes("id: " + created.docId), true);
  assert.equal(content.content.includes("The caller creates a new synthetic source through MCP."), true);

  const replay = await toolCall(ctx.baseUrl, author.token, "create_source", args);
  assert.equal(replay.json.result?.isError, false, replay.text);
  assert.equal(replay.json.result.structuredContent.replayed, true);
  assert.equal(replay.json.result.structuredContent.docId, created.docId);
  assert.equal(ctx.fixture.notes.size, 13, "idempotent create replay must not create a second FNS note");

  const wrongConfirm = await toolCall(ctx.baseUrl, author.token, "create_source", {
    ...args,
    path: "notes/aurora/p2b-caller-wrong-confirm.md",
    confirmOwn: false,
    idempotencyKey: "p2b-create-no-confirm"
  });
  assert.equal(errorFromToolResult(wrongConfirm.json.result).code, "VALIDATION_ERROR");
  const broadAcl = await toolCall(ctx.baseUrl, author.token, "create_source", {
    ...args,
    path: "notes/aurora/p2b-caller-broad-acl.md",
    access: ["team:beta"],
    idempotencyKey: "p2b-create-broad-acl"
  });
  assert.equal(errorFromToolResult(broadAcl.json.result).code, "FORBIDDEN");
  const overwrite = await toolCall(ctx.baseUrl, author.token, "create_source", {
    ...args,
    title: "Duplicate path must not overwrite",
    idempotencyKey: "p2b-create-overwrite"
  });
  assert.equal(errorFromToolResult(overwrite.json.result).code, "SOURCE_ALREADY_EXISTS");
  assert.equal(ctx.fixture.notes.size, 13);
  const finalDoc = await ctx.service.getDoc({ id: "p2b-create-admin", scopes: ["team:alpha"] }, created.docId);
  assert.equal(finalDoc.title, "P2b Caller New Note");
});

function sourceDocAccess(original: any, serviceDoc: any): string[] {
  // get_source intentionally omits ACL metadata; candidate ACL must be derived
  // from the current source and must match this independent server-side view.
  void original;
  return [...serviceDoc.access].sort();
}
