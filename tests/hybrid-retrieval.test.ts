import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { CallerWikiService } from "../src/service.ts";
import {
  createTestContext,
  FIXTURE_VAULT,
  itemIdByKey,
  principal,
  setupBaseline
} from "./helpers.ts";
import type { Baseline } from "./helpers.ts";
import {
  createHybridSearchEngine,
  embeddingTextForItem,
  publicItemEmbeddingContentHash
} from "../src/retrieval.ts";
import { loadEmbeddingConfig, embeddingConfigFingerprint } from "../src/embeddings.ts";
import type { KnowledgeItem, PublicItem } from "../src/types.ts";

interface CapturedRequest {
  body: Record<string, unknown>;
}

interface FakeServer {
  url: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
}

function tempDir(t: { after: (fn: () => unknown) => void }): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-hybrid-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeKeyFile(dir: string): string {
  const file = path.join(dir, "embedding_api_key");
  fs.writeFileSync(file, "synthetic-hybrid-test-key-not-real\n", {
    encoding: "utf8",
    mode: 0o600
  });
  if (process.platform !== "win32") {
    fs.chmodSync(file, 0o600);
  }
  return file;
}

function writeJson(response: http.ServerResponse, status: number, body: unknown): void {
  if (response.writableEnded || response.destroyed) {
    return;
  }
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload)
  });
  response.end(payload);
}

function integrationVector(text: string): number[] {
  const trimmed = text.trim();
  if (trimmed === "network entry listening number") {
    return [0.6, 0.8, 0, 0];
  }
  if (trimmed === "aurora.gateway.default-port") {
    return [0.9, -0.435, 0, 0];
  }
  if (trimmed === "second listening number after edit") {
    return [0, 1, 0, 0];
  }
  if (trimmed === "默认端口") {
    return [0, 0, 1, 0];
  }
  if (text.includes("key: aurora.gateway.rotate")) {
    return [1, 0, 0, 0];
  }
  if (text.includes("key: aurora.gateway.default-port")) {
    return text.includes("9444") ? [0, 1, 0, 0] : [0.6, 0.8, 0, 0];
  }
  return [0, 0, 1, 0];
}

async function startFakeEmbeddingServer(
  options: {
    delayFirstKnowledgeMs?: number;
    malformedDimensions?: number;
    failStatus?: number;
  } = {}
): Promise<FakeServer> {
  const requests: CapturedRequest[] = [];
  const server = http.createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
    } catch {
      body = {};
    }
    requests.push({ body });
    const respond = (): void => {
      if (options.failStatus !== undefined) {
        writeJson(response, options.failStatus, { error: "synthetic failure" });
        return;
      }
      const input = Array.isArray(body.input) ? (body.input as string[]) : [];
      const data = input.map((text, index) => ({
        index,
        embedding: options.malformedDimensions
          ? integrationVector(text).slice(0, options.malformedDimensions)
          : integrationVector(text)
      }));
      writeJson(response, 200, { data, usage: { total_tokens: input.length } });
    };
    const isKnowledge =
      Array.isArray(body.input) &&
      (body.input as string[]).some((entry) => typeof entry === "string" && entry.includes("key: "));
    if (isKnowledge && (options.delayFirstKnowledgeMs ?? 0) > 0) {
      const delay = options.delayFirstKnowledgeMs as number;
      setTimeout(respond, delay);
      return;
    }
    respond();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("fake embedding server did not bind");
  }
  return {
    url: `http://127.0.0.1:${address.port}/v1`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      })
  };
}

function embeddingEnv(
  keyFile: string,
  serverUrl: string,
  overrides: Record<string, string | undefined> = {}
): Record<string, string | undefined> {
  return {
    CALLERWIKI_EMBEDDING_BASE_URL: serverUrl,
    CALLERWIKI_EMBEDDING_MODEL: "synthetic-embedding-model",
    CALLERWIKI_EMBEDDING_DIMENSIONS: "4",
    CALLERWIKI_EMBEDDING_API_KEY_FILE: keyFile,
    CALLERWIKI_EMBEDDING_EGRESS_ENABLED: "1",
    CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE: "1",
    CALLERWIKI_EMBEDDING_ALLOW_QUERY: "1",
    // Normal local-mock paths share this process's event loop under
    // --experimental-test-isolation=none. Keep their limit well above suite
    // scheduling stalls; timeout cases set their own 100ms limit below.
    CALLERWIKI_EMBEDDING_TIMEOUT_MS: "10000",
    CALLERWIKI_EMBEDDING_RATE_PER_MINUTE: "6000",
    CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD: "0.8",
    CALLERWIKI_SEARCH_TOP_K: "20",
    ...overrides
  };
}

function hybridService(
  base: { adapter: Baseline["adapter"]; clock: Baseline["clock"] },
  env: Record<string, string | undefined>
): { service: CallerWikiService; engine: ReturnType<typeof createHybridSearchEngine> } {
  const engine = createHybridSearchEngine(base.adapter, env);
  const service = new CallerWikiService(base.adapter, { clock: base.clock.clock, retrieval: engine });
  return { service, engine };
}

function requestPayloadText(requests: CapturedRequest[]): string {
  return JSON.stringify(requests.map((request) => request.body));
}

function cacheKeysForItem(
  records: Array<{ key: string }>,
  itemId: string
): string[] {
  return records.filter((record) => record.key.startsWith(`${itemId}@v`)).map((record) => record.key);
}

test("混合检索：BM25 精确保留 key/技术标识符，RRF 融合加入向量候选，向量专用释义命中，查询缓存不重复出站", async (t) => {
  const server = await startFakeEmbeddingServer();
  t.after(() => server.close());
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const env = embeddingEnv(keyFile, server.url);
  const base = await setupBaseline();
  t.after(() => base.cleanup());
  const { service } = hybridService(base, env);
  const alpha = principal("alpha-reader");

  const exact = await service.searchKnowledge(alpha, "aurora.gateway.default-port");
  assert.equal(exact.searchMode, "hybrid");
  assert.equal(exact.searchStatus.searchMode, "hybrid");
  assert.equal(exact.searchStatus.hybridActive, true);
  assert.equal(exact.searchStatus.fusion, "rrf");
  assert.equal(exact.searchStatus.vector.used, true);
  assert.equal(exact.searchStatus.vector.queryEmbedding, "used");
  assert.equal(exact.searchStatus.vector.indexCoverage.complete, true);
  assert.equal(exact.searchStatus.vector.indexCoverage.indexed, exact.searchStatus.vector.indexCoverage.vectorCandidates);
  assert.equal(exact.searchStatus.fallbackReason, null);
  assert.equal(exact.results[0]?.key, "aurora.gateway.default-port");
  assert.ok(
    exact.results.some((item) => item.key === "aurora.gateway.rotate"),
    "vector-only candidate joins the fused union even though it is not a BM25 match"
  );
  assert.ok(exact.searchStatus.vector.vectorOnlyCandidateCount >= 1);
  const exactPayload = requestPayloadText(server.requests);
  assert.equal(exactPayload.includes("钴蓝"), false, "unauthorized gamma knowledge never leaves the process");
  assert.equal(exactPayload.includes("sk-FAKE"), false, "quarantined secret-like candidate never leaves the process");
  assert.equal(exactPayload.includes("#aurora-announce"), false, "withdrawn knowledge never leaves the process");
  assert.equal(exactPayload.includes("evidence"), false, "no evidence excerpts are part of embedding inputs");

  const bm25Only = await service.searchKnowledge(alpha, "aurora.gateway.default-port", {
    searchMode: "bm25"
  });
  assert.equal(bm25Only.searchMode, "bm25");
  assert.equal(bm25Only.searchStatus.fallbackReason, "bm25_requested");
  assert.equal(bm25Only.results[0]?.key, "aurora.gateway.default-port");
  assert.equal(bm25Only.results.some((item) => item.key === "aurora.gateway.rotate"), false);

  const paraphrase = await service.searchKnowledge(alpha, "network entry listening number");
  assert.equal(paraphrase.searchMode, "hybrid");
  assert.equal(paraphrase.searchStatus.vector.queryEmbedding, "used");
  assert.equal(paraphrase.results[0]?.key, "aurora.gateway.default-port");
  assert.ok(paraphrase.results.length >= 1);
  assert.ok((paraphrase.searchStatus.vector.vectorOnlyCandidateCount ?? 0) >= 1);
  assert.equal(bm25Only.results.some((item) => item.key === "aurora.gateway.default-port"), true);

  const beforeCachedQuery = server.requests.length;
  const cached = await service.searchKnowledge(alpha, "network entry listening number");
  assert.equal(cached.searchMode, "hybrid");
  assert.equal(cached.searchStatus.vector.queryCacheHit, true);
  assert.equal(cached.results[0]?.key, "aurora.gateway.default-port");
  assert.equal(server.requests.length, beforeCachedQuery, "warm vector caches cause no new egress");

  const topOne = await service.searchKnowledge(alpha, "network entry listening number", { topK: 1 });
  assert.equal(topOne.results.length, 1);
  assert.equal(topOne.searchStatus.vector.topK, 1);
  await assert.rejects(
    () => service.searchKnowledge(alpha, "network entry listening number", { topK: 101 }),
    (error: unknown) => (error as { code?: string }).code === "VALIDATION_ERROR"
  );
});

test("BM25/向量语料均在发布、授权、appliesTo、新鲜度过滤后构建；待审/隔离/撤回/跨范围内容不出站", async (t) => {
  const server = await startFakeEmbeddingServer();
  t.after(() => server.close());
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const env = embeddingEnv(keyFile, server.url, { CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD: "0.5" });
  const pendingBase = await createTestContext();
  t.after(() => pendingBase.cleanup());
  await pendingBase.service.seedFromDirectory(FIXTURE_VAULT);
  await pendingBase.service.compileCandidates();
  const { service: pendingService } = hybridService(pendingBase, env);
  const admin = principal("admin-reviewer");

  const beforeApproval = await pendingService.searchKnowledge(admin, "默认端口");
  assert.equal(beforeApproval.total, 0);
  assert.equal(beforeApproval.searchMode, "bm25");
  assert.equal(beforeApproval.searchStatus.fallbackReason, "no_fresh_vector_candidates");
  assert.equal(server.requests.length, 0, "pending candidates must not cause knowledge egress");

  const pending = await pendingService.listCandidates(admin, "pending");
  const gatewayCandidate = pending.find(
    (candidate) => candidate.itemKey === "aurora.gateway.default-port" && !candidate.quarantined
  );
  assert.ok(gatewayCandidate);
  await pendingService.approveCandidate(admin, gatewayCandidate!.id, "hybrid test approval");
  const afterApproval = await pendingService.searchKnowledge(admin, "默认端口");
  assert.equal(afterApproval.searchMode, "hybrid");
  assert.ok(afterApproval.results.some((item) => item.key === "aurora.gateway.default-port"));
  const payload = requestPayloadText(server.requests);
  assert.ok(payload.includes("晨星网关默认端口为 9443"));
  assert.equal(payload.includes("占位令牌"), false, "quarantined pending knowledge is never embedded");
  assert.equal(payload.includes("sk-FAKE"), false, "quarantined fake secret is never embedded");
  assert.equal(payload.includes("备份窗口"), false, "other pending candidates are never embedded");

  const base = await setupBaseline();
  t.after(() => base.cleanup());
  const { service } = hybridService(base, env);
  const alpha = principal("alpha-reader");
  const gamma = principal("gamma-reader");
  const gatewayId = await itemIdByKey(service, "aurora.gateway.default-port", admin);

  // Unauthorized gamma and withdrawn notice are absent even when embedding the
  // full alpha-visible corpus.
  const authorized = await service.searchKnowledge(alpha, "默认端口");
  assert.equal(authorized.searchMode, "hybrid");
  const authorizedPayload = requestPayloadText(server.requests);
  assert.equal(authorizedPayload.includes("钴蓝"), false);
  assert.equal(authorizedPayload.includes("#aurora-announce"), false);
  assert.equal(authorized.results.some((item) => item.key === "aurora.gateway.default-port"), true);
  const gammaSearch = await service.searchKnowledge(gamma, "钴蓝 样本");
  assert.equal(gammaSearch.searchMode, "hybrid");
  assert.ok(gammaSearch.results.some((item) => item.key === "cobalt.lab.sample"));

  // Secret-like published knowledge is excluded from outbound embedding, but
  // BM25 remains available. Use only a synthetic fixture string, never a key.
  const record = await base.adapter.getRecord<KnowledgeItem>("items", gatewayId);
  assert.ok(record);
  const secretStatement = "占位密钥 sk-FAKE-PUBLISHED-DO-NOT-SEND 仅用于合成测试。";
  await base.adapter.putRecord(
    "items",
    gatewayId,
    {
      ...record!.value,
      statement: secretStatement,
      version: record!.value.version + 1,
      updatedAt: "2026-01-02T00:00:00.000Z"
    },
    record!.revision
  );
  server.requests.length = 0;
  const secretKnowledge = await service.searchKnowledge(alpha, "network entry listening number");
  assert.equal(secretKnowledge.searchMode, "hybrid");
  assert.ok(secretKnowledge.searchStatus.vector.indexCoverage.skippedSecretLike >= 1);
  assert.ok(secretKnowledge.searchStatus.warnings.some((warning) => warning.startsWith("skipped_secret_like_knowledge:")));
  assert.equal(secretKnowledge.results.some((item) => item.itemId === gatewayId), false);
  const secretPayload = requestPayloadText(server.requests);
  assert.equal(secretPayload.includes("sk-FAKE-PUBLISHED"), false, "secret-like published knowledge is never embedded");
  assert.equal(secretPayload.includes("占位密钥"), false);
  assert.equal(secretKnowledge.searchStatus.vector.used, true, "other fresh, non-secret knowledge still uses vectors");

  // Restore a normal item for stale checks through a real source edit.
  await base.adapter.putRecord("items", gatewayId, record!.value, record!.revision + 1);
  server.requests.length = 0;
  const originalDoc = await service.getDoc(alpha, "doc-aurora-gateway");
  await service.saveDocument(alpha, "doc-aurora-gateway", {
    baseRevision: originalDoc.revision,
    content: originalDoc.content.replace("默认端口为 9443", "默认端口为 9444")
  });
  server.requests.length = 0;
  const staleDefault = await service.searchKnowledge(alpha, "network entry listening number");
  assert.equal(staleDefault.results.some((item) => item.itemId === gatewayId), false);
  assert.ok(staleDefault.excludedStaleCount >= 1);
  const stalePayload = requestPayloadText(server.requests);
  assert.equal(stalePayload.includes("晨星网关默认端口为 9443"), false, "stale knowledge is not embedded by default");
  const staleKeys = await base.adapter.listRecords<unknown>("retrievalVectors");
  assert.deepEqual(cacheKeysForItem(staleKeys, gatewayId), [], "stale observation removes cached vectors");

  server.requests.length = 0;
  const explicitStale = await service.searchKnowledge(alpha, "默认端口", { includeStale: true });
  assert.ok(explicitStale.results.some((item) => item.itemId === gatewayId && item.freshness === "stale"));
  assert.equal(explicitStale.searchStatus.vector.indexCoverage.staleExcludedFromVector >= 1, true);
  assert.ok(explicitStale.searchStatus.warnings.some((warning) => warning.startsWith("stale_items_not_embedded:")));
  assert.equal(
    requestPayloadText(server.requests).includes("晨星网关默认端口为 9443"),
    false,
    "explicit includeStale returns BM25 data but still does not embed stale knowledge"
  );
});

test("向量缓存随内容版本/模型指纹失效重建，撤回立即清除且旧版本不复活", async (t) => {
  const server = await startFakeEmbeddingServer();
  t.after(() => server.close());
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const env = embeddingEnv(keyFile, server.url);
  const base = await setupBaseline();
  t.after(() => base.cleanup());
  const { service } = hybridService(base, env);
  const alpha = principal("alpha-reader");
  const admin = principal("admin-reviewer");
  const gatewayId = await itemIdByKey(service, "aurora.gateway.default-port", admin);

  const first = await service.searchKnowledge(alpha, "network entry listening number");
  assert.equal(first.results[0]?.itemId, gatewayId);
  assert.equal(first.results[0]?.currentVersion, 1);
  const initialRecords = await base.adapter.listRecords<unknown>("retrievalVectors");
  assert.ok(cacheKeysForItem(initialRecords, gatewayId).every((key) => key.includes("@v1#")));
  const oldFingerprint = embeddingConfigFingerprint(loadEmbeddingConfig(env).config!);
  assert.ok(cacheKeysForItem(initialRecords, gatewayId).some((key) => key.endsWith(`#${oldFingerprint}`)));

  const doc = await service.getDoc(alpha, "doc-aurora-gateway");
  await service.saveDocument(alpha, "doc-aurora-gateway", {
    baseRevision: doc.revision,
    content: doc.content.replace("默认端口为 9443", "默认端口为 9444")
  });
  await service.compileCandidates();
  const pending = await service.listCandidates(admin, "pending");
  const update = pending.find(
    (candidate) =>
      candidate.itemKey === "aurora.gateway.default-port" &&
      candidate.operation === "upsert" &&
      candidate.proposedVersion === 2
  );
  assert.ok(update);
  await service.approveCandidate(admin, update!.id, "hybrid test update");
  assert.deepEqual(
    cacheKeysForItem(await base.adapter.listRecords<unknown>("retrievalVectors"), gatewayId),
    [],
    "approval invalidates all old vectors for the item"
  );

  server.requests.length = 0;
  const second = await service.searchKnowledge(alpha, "second listening number after edit");
  assert.equal(second.searchMode, "hybrid");
  assert.equal(second.results[0]?.itemId, gatewayId);
  assert.equal(second.results[0]?.currentVersion, 2);
  assert.ok(second.results[0]?.statement.includes("9444"));
  const v2Records = await base.adapter.listRecords<unknown>("retrievalVectors");
  const v2Keys = cacheKeysForItem(v2Records, gatewayId);
  assert.ok(v2Keys.length > 0);
  assert.ok(v2Keys.every((key) => key.includes("@v2#")));
  assert.equal(v2Keys.some((key) => key.includes("@v1#")), false);
  assert.ok(requestPayloadText(server.requests).includes("9444"));
  assert.equal(requestPayloadText(server.requests).includes("9443"), false, "the old version is not re-embedded or resurrected");

  // New provider/model fingerprint: new engine over the same data dir.
  const env2 = embeddingEnv(keyFile, server.url, {
    CALLERWIKI_EMBEDDING_MODEL: "synthetic-embedding-model-v2"
  });
  const newFingerprint = embeddingConfigFingerprint(loadEmbeddingConfig(env2).config!);
  assert.notEqual(newFingerprint, oldFingerprint);
  const secondEngine = createHybridSearchEngine(base.adapter, env2);
  const service2 = new CallerWikiService(base.adapter, { clock: base.clock.clock, retrieval: secondEngine });
  await service2.init();
  server.requests.length = 0;
  const modelChanged = await service2.searchKnowledge(alpha, "second listening number after edit");
  assert.equal(modelChanged.searchMode, "hybrid");
  assert.equal(modelChanged.results[0]?.itemId, gatewayId);
  assert.ok(server.requests.some((request) => request.body.model === "synthetic-embedding-model-v2"));
  const changedRecords = await base.adapter.listRecords<unknown>("retrievalVectors");
  const changedKeys = cacheKeysForItem(changedRecords, gatewayId);
  assert.ok(changedKeys.length > 0);
  assert.ok(changedKeys.every((key) => key.endsWith(`#${newFingerprint}`)));
  assert.equal(changedKeys.some((key) => key.endsWith(`#${oldFingerprint}`)), false);

  await service2.withdrawItem(admin, gatewayId, "hybrid test withdrawal");
  assert.deepEqual(
    cacheKeysForItem(await base.adapter.listRecords<unknown>("retrievalVectors"), gatewayId),
    [],
    "withdrawal immediately deletes the item's vectors"
  );
  server.requests.length = 0;
  const afterWithdrawal = await service2.searchKnowledge(alpha, "second listening number after edit");
  assert.equal(afterWithdrawal.results.some((item) => item.itemId === gatewayId), false);
  assert.equal(requestPayloadText(server.requests).includes("9444"), false);
});

test("异步嵌入期间发生撤回：版本/状态复核后重跑，响应不返回撤回项且不写回旧缓存", async (t) => {
  const server = await startFakeEmbeddingServer({ delayFirstKnowledgeMs: 250 });
  t.after(() => server.close());
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const env = embeddingEnv(keyFile, server.url, {
    CALLERWIKI_EMBEDDING_TIMEOUT_MS: "10000",
    CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD: "0.5"
  });
  const base = await setupBaseline();
  t.after(() => base.cleanup());
  const { service } = hybridService(base, env);
  const alpha = principal("alpha-reader");
  const admin = principal("admin-reviewer");
  const gatewayId = await itemIdByKey(service, "aurora.gateway.default-port", admin);

  const searchPromise = service.searchKnowledge(alpha, "默认端口");
  const deadline = Date.now() + 1500;
  while (server.requests.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.ok(server.requests.length > 0, "the async knowledge embedding request has started");
  const withdrawal = await service.withdrawItem(admin, gatewayId, "race: withdraw during embedding");
  assert.equal(withdrawal.status, "withdrawn");
  const result = await searchPromise;
  assert.equal(result.searchStatus.revisionRechecked, true);
  assert.equal(result.searchStatus.attempts, 2, "the live-state reread reran after the item changed");
  assert.equal(result.results.some((item) => item.itemId === gatewayId), false);
  assert.deepEqual(
    cacheKeysForItem(await base.adapter.listRecords<unknown>("retrievalVectors"), gatewayId),
    [],
    "late embedding response must not recreate a vector for the withdrawn version"
  );
});

test("畸形维度、超时和 HTTP 失败都明确回退 BM25，不宣称 hybrid", async (t) => {
  for (const [label, options, expectedReason] of [
    ["dimension", { malformedDimensions: 2 }, "embedding_dimension_mismatch"],
    ["timeout", { delayFirstKnowledgeMs: 350 }, "embedding_timeout"],
    ["http", { failStatus: 503 }, "embedding_http_error"]
  ] as const) {
    await t.test(label, async (subtest) => {
      const server = await startFakeEmbeddingServer(options);
      subtest.after(() => server.close());
      const dir = tempDir(subtest);
      const keyFile = writeKeyFile(dir);
      const env = embeddingEnv(keyFile, server.url, {
        CALLERWIKI_EMBEDDING_TIMEOUT_MS: label === "timeout" ? "100" : "10000"
      });
      const base = await setupBaseline();
      subtest.after(() => base.cleanup());
      const { service } = hybridService(base, env);
      const result = await service.searchKnowledge(principal("alpha-reader"), "默认端口");
      assert.equal(result.searchMode, "bm25");
      assert.equal(result.searchStatus.hybridActive, false);
      assert.equal(result.searchStatus.vector.used, false);
      assert.equal(result.searchStatus.fusion, "none");
      assert.equal(result.searchStatus.fallbackReason, expectedReason);
      assert.equal(result.searchStatus.vector.queryEmbedding, "not_requested");
      assert.ok(result.results.some((item) => item.key === "aurora.gateway.default-port"));
      assert.equal(server.requests.length > 0, true);
    });
  }
});

test("密钥样式查询与超长查询在出站前被阻断；显式 BM25 模式不产生任何嵌入请求", async (t) => {
  const server = await startFakeEmbeddingServer();
  t.after(() => server.close());
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const env = embeddingEnv(keyFile, server.url);
  const base = await setupBaseline();
  t.after(() => base.cleanup());
  const { service } = hybridService(base, env);
  const alpha = principal("alpha-reader");

  const secret = await service.searchKnowledge(alpha, "sk-FAKE-QUERY-DO-NOT-SEND-00000000");
  assert.equal(secret.searchMode, "bm25");
  assert.equal(secret.searchStatus.fallbackReason, "query_secret_like_blocked");
  assert.equal(secret.searchStatus.vector.queryEmbedding, "blocked_secret_like");
  assert.equal(server.requests.length, 0, "secret-like query never reaches the HTTP adapter");

  const longEnv = embeddingEnv(keyFile, server.url, { CALLERWIKI_EMBEDDING_MAX_INPUT_CHARS: "128" });
  const { service: longService } = hybridService(base, longEnv);
  const tooLong = await longService.searchKnowledge(alpha, `query ${"x".repeat(200)}`);
  assert.equal(tooLong.searchMode, "bm25");
  assert.equal(tooLong.searchStatus.fallbackReason, "query_too_large");
  assert.equal(tooLong.searchStatus.vector.queryEmbedding, "blocked_too_large");
  assert.equal(server.requests.length, 0);

  const bm25 = await service.searchKnowledge(alpha, "默认端口", { searchMode: "bm25" });
  assert.equal(bm25.searchMode, "bm25");
  assert.equal(bm25.searchStatus.fallbackReason, "bm25_requested");
  assert.equal(server.requests.length, 0);
});

test("嵌入输入只由已发布 AI 知识字段构成，不含原始 Markdown/证据/附件/provenance", () => {
  const item: PublicItem = {
    itemId: "item-synthetic-1",
    key: "aurora.example",
    kind: "fact",
    title: "合成标题",
    statement: "合成声明",
    appliesTo: { region: "north", product: "aurora" },
    currentVersion: 1,
    status: "published",
    freshness: "fresh",
    evidence: [
      {
        locator: "callerwiki://source/doc-1@1#L1-L1",
        docId: "doc-1",
        revision: 1,
        lineStart: 1,
        lineEnd: 1,
        excerpt: "RAW-EVIDENCE-MUST-NOT-LEAVE",
        excerptSha256: "a".repeat(64),
        sourceState: "current",
        sourceCurrentRevision: 1
      }
    ],
    simulated: true,
    engine: "caller-mcp-evidence-v1"
  };
  const text = embeddingTextForItem(item);
  assert.ok(text.includes("合成声明"));
  assert.ok(text.includes("region=north"));
  assert.equal(text.includes("RAW-EVIDENCE"), false);
  assert.equal(text.includes(item.evidence[0]!.locator), false);
  assert.equal(text.includes("doc-1"), false);
  assert.match(publicItemEmbeddingContentHash(item), /^[0-9a-f]{64}$/);
});
