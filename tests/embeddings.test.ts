import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  EMBEDDING_PROVIDER,
  OpenAICompatibleEmbeddingClient,
  containsSecretLikeContent,
  embeddingConfigFingerprint,
  loadEmbeddingConfig,
  validateEmbeddingBaseUrl
} from "../src/embeddings.ts";
import { MemoryStorageAdapter } from "../src/storage.ts";
import {
  VectorCache,
  createEphemeralVectorCacheKey,
  createVectorCacheKeyFile,
  readVectorCacheKeyFile,
  vectorCacheKeyFor
} from "../src/vector-cache.ts";
import type { VectorCacheEntry, VectorCacheIdentity } from "../src/vector-cache.ts";

interface CapturedRequest {
  url: string;
  headers: http.IncomingHttpHeaders;
  body: Record<string, unknown>;
}

interface FakeEmbeddingServer {
  url: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
}

interface TestContextLike {
  after: (fn: () => unknown) => void;
}

async function startFakeEmbeddingServer(
  handler: (request: CapturedRequest, response: http.ServerResponse, index: number) => void
): Promise<FakeEmbeddingServer> {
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
    const captured: CapturedRequest = {
      url: request.url ?? "/",
      headers: request.headers,
      body
    };
    requests.push(captured);
    handler(captured, response, requests.length - 1);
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
    throw new Error("fake server did not bind a TCP port");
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

function deterministicVector(text: string, dimensions: number): number[] {
  const digest = crypto.createHash("sha256").update(text).digest();
  return Array.from({ length: dimensions }, (_value, index) => {
    const byte = digest[index % digest.length] as number;
    return (byte + 1) / 256;
  });
}

function writeJson(response: http.ServerResponse, status: number, body: unknown, type = "application/json"): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": type,
    "content-length": Buffer.byteLength(payload)
  });
  response.end(payload);
}

function tempDir(t: TestContextLike): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-embeddings-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeKeyFile(dir: string, value = "synthetic-embedding-key-not-real"): string {
  const file = path.join(dir, "embedding_api_key");
  fs.writeFileSync(file, `${value}\n`, { encoding: "utf8", mode: 0o600 });
  if (process.platform !== "win32") {
    fs.chmodSync(file, 0o600);
  }
  return file;
}

function baseEnv(keyFile: string, overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    CALLERWIKI_EMBEDDING_BASE_URL: "https://embeddings.example.invalid/v1",
    CALLERWIKI_EMBEDDING_MODEL: "synthetic-embedding-model",
    CALLERWIKI_EMBEDDING_DIMENSIONS: "4",
    CALLERWIKI_EMBEDDING_API_KEY_FILE: keyFile,
    CALLERWIKI_EMBEDDING_EGRESS_ENABLED: "1",
    CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE: "1",
    CALLERWIKI_EMBEDDING_ALLOW_QUERY: "1",
    // Normal local-mock paths share this process's event loop under
    // --experimental-test-isolation=none. The dedicated timeout case overrides
    // this with a short 100ms limit and a 300ms delayed mock response.
    CALLERWIKI_EMBEDDING_TIMEOUT_MS: "10000",
    CALLERWIKI_EMBEDDING_RATE_PER_MINUTE: "6000",
    ...overrides
  };
}

test("嵌入配置默认无出站授权，端点/模型/维度显式配置", (t) => {
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const loaded = loadEmbeddingConfig(baseEnv(keyFile));
  assert.equal(loaded.unavailableReasons.length, 0);
  assert.ok(loaded.config);
  const config = loaded.config!;
  assert.equal(config.provider, EMBEDDING_PROVIDER);
  assert.equal(config.model, "synthetic-embedding-model");
  assert.equal(config.dimensions, 4);
  assert.equal(config.baseUrl, "https://embeddings.example.invalid/v1");
  assert.equal(config.endpointUrl, "https://embeddings.example.invalid/v1/embeddings");
  assert.equal(config.localEndpoint, false);
  assert.deepEqual(config.permissions, {
    egressEnabled: true,
    allowPublishedKnowledge: true,
    allowQuery: true
  });

  const defaults = loadEmbeddingConfig({
    CALLERWIKI_EMBEDDING_BASE_URL: "http://127.0.0.1:19999/v1",
    CALLERWIKI_EMBEDDING_MODEL: "synthetic-local-model",
    CALLERWIKI_EMBEDDING_DIMENSIONS: "4"
  });
  assert.ok(defaults.config, "local endpoints may omit an API key file");
  assert.deepEqual(defaults.config!.permissions, {
    egressEnabled: false,
    allowPublishedKnowledge: false,
    allowQuery: false
  });
  assert.equal(defaults.config!.apiKeyConfigured, false);
});

test("嵌入端点策略拒绝公网 HTTP、URL 凭据、查询串和片段，仅允许 HTTPS 或私有 HTTP", () => {
  assert.equal(validateEmbeddingBaseUrl("http://embeddings.example.com/v1").reason, "embedding_base_url_requires_https");
  assert.equal(validateEmbeddingBaseUrl("https://user:pass@embeddings.example.com/v1").reason, "embedding_base_url_invalid");
  assert.equal(validateEmbeddingBaseUrl("https://embeddings.example.com/v1?endpoint=x").reason, "embedding_base_url_invalid");
  assert.equal(validateEmbeddingBaseUrl("https://embeddings.example.com/v1#fragment").reason, "embedding_base_url_invalid");
  assert.equal(validateEmbeddingBaseUrl("file:///tmp/embeddings").reason, "embedding_base_url_invalid");
  assert.equal(validateEmbeddingBaseUrl("http://127.0.0.1:9999/v1").endpoint?.localEndpoint, true);
  assert.equal(validateEmbeddingBaseUrl("http://localhost:9999/v1").endpoint?.localEndpoint, true);
  assert.equal(validateEmbeddingBaseUrl("http://192.168.10.20:9999/v1").endpoint?.localEndpoint, true);
  assert.equal(validateEmbeddingBaseUrl("http://[fd00::1]:9999/v1").endpoint?.localEndpoint, true);
  assert.equal(validateEmbeddingBaseUrl("https://embeddings.example.com/v1").endpoint?.endpointUrl, "https://embeddings.example.com/v1/embeddings");
  assert.equal(validateEmbeddingBaseUrl("https://embeddings.example.com/").endpoint?.endpointUrl, "https://embeddings.example.com/embeddings");
  assert.equal(validateEmbeddingBaseUrl("https://embeddings.example.com").endpoint?.endpointUrl, "https://embeddings.example.com/embeddings");
});

test("嵌入配置拒绝外部端点缺失密钥、错误权限/符号链接，并保持密钥不进入指纹", (t) => {
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const missing = loadEmbeddingConfig(baseEnv(keyFile, { CALLERWIKI_EMBEDDING_API_KEY_FILE: "" }));
  assert.equal(missing.config, null);
  assert.ok(missing.unavailableReasons.includes("embedding_credential_file_missing"));

  if (process.platform !== "win32") {
    fs.chmodSync(keyFile, 0o644);
    const broad = loadEmbeddingConfig(baseEnv(keyFile));
    assert.equal(broad.config, null);
    assert.ok(broad.unavailableReasons.includes("embedding_credential_file_permissions"));
    fs.chmodSync(keyFile, 0o600);
  }

  let symlinkCreated = false;
  const link = path.join(dir, "embedding_key_link");
  try {
    fs.symlinkSync(keyFile, link, "file");
    symlinkCreated = true;
  } catch {
    // Windows without symlink privilege cannot exercise this branch; owner-only
    // regular-file validation is still enforced by lstat on all platforms.
  }
  if (symlinkCreated) {
    const linked = loadEmbeddingConfig(baseEnv(keyFile, { CALLERWIKI_EMBEDDING_API_KEY_FILE: link }));
    assert.equal(linked.config, null);
    assert.ok(linked.unavailableReasons.includes("embedding_credential_file_invalid"));
  }

  const first = loadEmbeddingConfig(baseEnv(keyFile)).config!;
  const second = loadEmbeddingConfig(baseEnv(keyFile, { CALLERWIKI_EMBEDDING_RATE_PER_MINUTE: "5" })).config!;
  assert.equal(embeddingConfigFingerprint(first), embeddingConfigFingerprint(second));
  assert.notEqual(
    embeddingConfigFingerprint(first),
    embeddingConfigFingerprint({ ...first, model: "another-model" })
  );
  assert.notEqual(
    embeddingConfigFingerprint(first),
    embeddingConfigFingerprint({ ...first, dimensions: 8 })
  );
  assert.notEqual(
    embeddingConfigFingerprint(first),
    embeddingConfigFingerprint({ ...first, baseUrl: "https://other.example.invalid/v1" })
  );
});

test("OpenAI-compatible 适配器：批次不超过 20、响应按 index 重排、密钥只在 Authorization", async (t) => {
  const server = await startFakeEmbeddingServer((request, response) => {
    const input = Array.isArray(request.body.input) ? (request.body.input as string[]) : [];
    const dimensions = Number(request.body.dimensions);
    const data = input
      .map((text, index) => ({ index, embedding: deterministicVector(text, dimensions) }))
      .reverse();
    writeJson(response, 200, { data, usage: { total_tokens: 9 } });
  });
  t.after(() => server.close());
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const loaded = loadEmbeddingConfig(
    baseEnv(keyFile, {
      CALLERWIKI_EMBEDDING_BASE_URL: server.url,
      CALLERWIKI_EMBEDDING_MAX_BATCH: "2"
    })
  );
  assert.ok(loaded.config);
  const actualClient = new OpenAICompatibleEmbeddingClient(loaded.config!);
  const texts = ["alpha", "beta", "gamma", "delta", "epsilon"];
  const vectors = await actualClient.embed(texts, "knowledge");
  assert.equal(vectors.length, texts.length);
  assert.deepEqual(vectors, texts.map((text) => deterministicVector(text, 4)), "response indices restore input order");
  assert.equal(server.requests.length, 3, "5 inputs with maxBatch=2 become 3 bounded requests");
  for (const request of server.requests) {
    assert.equal(request.url, "/v1/embeddings");
    assert.ok(Array.isArray(request.body.input));
    assert.ok((request.body.input as string[]).length <= 2);
    assert.equal(request.body.model, "synthetic-embedding-model");
    assert.equal(request.body.dimensions, 4);
    assert.equal(request.headers.authorization, "Bearer synthetic-embedding-key-not-real");
    assert.equal(JSON.stringify(request.body).includes("synthetic-embedding-key-not-real"), false);
  }
  assert.deepEqual(actualClient.getUsage(), {
    date: new Date().toISOString().slice(0, 10),
    requests: 3,
    tokens: 27
  });
});

test("嵌入适配器拒绝畸形维度、重复/缺失索引、重定向、错误状态和超时", async (t) => {
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  const server = await startFakeEmbeddingServer((request, response, index) => {
    if (index === 0) {
      writeJson(response, 200, { data: [{ index: 0, embedding: [1, 0] }] });
      return;
    }
    if (index === 1) {
      writeJson(response, 200, {
        data: [
          { index: 0, embedding: [1, 0, 0, 0] },
          { index: 0, embedding: [0, 1, 0, 0] }
        ]
      });
      return;
    }
    if (index === 2) {
      writeJson(response, 200, { data: [{ index: 0, embedding: [1, Number.NaN, 0, 0] }] });
      return;
    }
    if (index === 3) {
      response.writeHead(302, { location: "https://example.invalid/elsewhere" });
      response.end();
      return;
    }
    if (index === 4) {
      writeJson(response, 500, { error: "synthetic upstream error containing no real secret" });
      return;
    }
    setTimeout(() => {
      if (!response.writableEnded) {
        writeJson(response, 200, { data: [{ index: 0, embedding: [1, 0, 0, 0] }] });
      }
    }, 300);
  });
  t.after(() => server.close());
  const config = loadEmbeddingConfig(
    baseEnv(keyFile, {
      CALLERWIKI_EMBEDDING_BASE_URL: server.url,
      CALLERWIKI_EMBEDDING_TIMEOUT_MS: "100",
      CALLERWIKI_EMBEDDING_RATE_PER_MINUTE: "6000"
    })
  ).config!;
  const client = new OpenAICompatibleEmbeddingClient(config);
  const cases: Array<[string, string]> = [
    ["dimension", "EMBEDDING_DIMENSION_MISMATCH"],
    ["duplicate-index", "EMBEDDING_RESPONSE_INVALID"],
    ["null-component", "EMBEDDING_RESPONSE_INVALID"],
    ["redirect", "EMBEDDING_REDIRECT_BLOCKED"],
    ["http-error", "EMBEDDING_HTTP_ERROR"],
    ["timeout", "EMBEDDING_TIMEOUT"]
  ];
  for (const [label, expectedCode] of cases) {
    await t.test(label, async () => {
      await assert.rejects(
        () => client.embed(["synthetic input"], "knowledge"),
        (error: unknown) => (error as { code?: string }).code === expectedCode
      );
    });
  }
});

test("嵌入适配器在出站前阻断密钥样式内容，显式权限和预算默认 fail closed", async (t) => {
  const dir = tempDir(t);
  const keyFile = writeKeyFile(dir);
  let requests = 0;
  const server = await startFakeEmbeddingServer((_request, response) => {
    requests += 1;
    writeJson(response, 200, { data: [{ index: 0, embedding: [1, 0, 0, 0] }] });
  });
  t.after(() => server.close());
  const allowed = loadEmbeddingConfig(
    baseEnv(keyFile, {
      CALLERWIKI_EMBEDDING_BASE_URL: server.url,
      CALLERWIKI_EMBEDDING_MAX_REQUESTS_PER_DAY: "1",
      CALLERWIKI_EMBEDDING_RATE_PER_MINUTE: "6000"
    })
  ).config!;
  const client = new OpenAICompatibleEmbeddingClient(allowed);
  for (const text of [
    "sk-FAKE-DO-NOT-USE-00000000",
    "password=hunter2",
    "Authorization: Bearer synthetic-token-value",
    "-----BEGIN PRIVATE KEY-----"
  ]) {
    assert.equal(containsSecretLikeContent(text), true, text.slice(0, 12));
    await assert.rejects(
      () => client.embed([text], "knowledge"),
      (error: unknown) => (error as { code?: string }).code === "EMBEDDING_SECRET_BLOCKED"
    );
  }
  assert.equal(requests, 0, "secret-like inputs must not reach the HTTP layer");
  await client.embed(["legitimate published knowledge"], "knowledge");
  assert.equal(requests, 1);
  await assert.rejects(
    () => client.embed(["another input"], "knowledge"),
    (error: unknown) => (error as { code?: string }).code === "EMBEDDING_BUDGET_EXCEEDED"
  );
  assert.equal(requests, 1);

  const noQueryPermission = loadEmbeddingConfig(
    baseEnv(keyFile, {
      CALLERWIKI_EMBEDDING_BASE_URL: server.url,
      CALLERWIKI_EMBEDDING_ALLOW_QUERY: "0"
    })
  ).config!;
  const denied = new OpenAICompatibleEmbeddingClient(noQueryPermission);
  await assert.rejects(
    () => denied.embed(["synthetic query"], "query"),
    (error: unknown) => (error as { code?: string }).code === "EMBEDDING_EGRESS_NOT_AUTHORIZED"
  );
  assert.equal(requests, 1);
});

function cacheIdentity(overrides: Partial<VectorCacheIdentity> = {}): VectorCacheIdentity {
  return {
    itemId: "item-synthetic-1",
    itemVersion: 1,
    contentHash: "a".repeat(64),
    fingerprint: "b".repeat(64),
    provider: EMBEDDING_PROVIDER,
    model: "synthetic-embedding-model",
    dimensions: 4,
    ...overrides
  };
}

function cacheEntry(identity = cacheIdentity()): VectorCacheEntry {
  return { ...identity, vector: [0.25, 0.5, 0.75, 1] };
}

test("向量缓存加密、身份校验、篡改丢弃、旧版本不复活", async () => {
  const adapter = new MemoryStorageAdapter();
  await adapter.init();
  const cache = new VectorCache(adapter, createEphemeralVectorCacheKey());
  const identity = cacheIdentity();
  const entry = cacheEntry(identity);
  await cache.put(entry);
  const stored = await adapter.listRecords<Record<string, unknown>>("retrievalVectors");
  assert.equal(stored.length, 1);
  assert.equal(stored[0]?.key, vectorCacheKeyFor(identity));
  assert.ok(stored[0]?.key.includes(identity.itemId));
  assert.ok(stored[0]?.key.includes(`v${identity.itemVersion}`));
  assert.ok(stored[0]?.key.includes(identity.contentHash));
  assert.ok(stored[0]?.key.includes(identity.fingerprint));
  assert.equal(stored[0]?.value.format, "callerwiki-vector-cache-v1");
  assert.equal(JSON.stringify(stored[0]?.value).includes("0.25"), false, "plaintext vector is not stored");
  assert.deepEqual((await cache.get(identity))?.vector, entry.vector);

  const tampered = await adapter.getRecord<Record<string, unknown>>("retrievalVectors", stored[0]!.key);
  assert.ok(tampered);
  await adapter.putRecord(
    "retrievalVectors",
    tampered!.key,
    { ...tampered!.value, ciphertext: Buffer.from("tampered").toString("base64") },
    tampered!.revision
  );
  assert.equal(await cache.get(identity), null, "tampered ciphertext is rejected");
  assert.equal((await adapter.listRecords("retrievalVectors")).length, 0, "invalid cache record is deleted");

  await cache.put(entry);
  assert.equal(await cache.get(cacheIdentity({ itemVersion: 2 })), null, "new version never reuses old vector");
  assert.equal(await cache.get(cacheIdentity({ contentHash: "c".repeat(64) })), null);
  assert.equal(await cache.get(cacheIdentity({ fingerprint: "d".repeat(64) })), null);
  assert.equal(await cache.get(cacheIdentity({ model: "changed-model" })), null, "model mismatch invalidates the record");
  assert.equal((await adapter.listRecords("retrievalVectors")).length, 0);
});

test("向量缓存按 item 清除旧版本/模型并支持有界裁剪", async () => {
  const adapter = new MemoryStorageAdapter();
  await adapter.init();
  const cache = new VectorCache(adapter, createEphemeralVectorCacheKey(), { maxEntries: 2 });
  const oldEntry = cacheEntry(cacheIdentity({ itemVersion: 1 }));
  const newIdentity = cacheIdentity({ itemVersion: 2, contentHash: "c".repeat(64) });
  const newEntry = cacheEntry(newIdentity);
  await cache.put(oldEntry);
  await cache.put(newEntry);
  assert.equal(await cache.removeItemExcept(newIdentity.itemId, vectorCacheKeyFor(newIdentity)), 1);
  assert.equal(await cache.get(cacheIdentity({ itemVersion: 1 })), null);
  assert.deepEqual((await cache.get(newIdentity))?.vector, newEntry.vector);
  await cache.put(cacheEntry(cacheIdentity({ itemId: "item-synthetic-2", contentHash: "e".repeat(64) })));
  assert.equal(await cache.removeItem("item-synthetic-2"), 1);
  await cache.put(cacheEntry(cacheIdentity({ itemId: "item-synthetic-3", contentHash: "f".repeat(64) })));
  await cache.put(cacheEntry(cacheIdentity({ itemId: "item-synthetic-4", contentHash: "1".repeat(64) })));
  assert.equal(await cache.enforceLimit(), 1);
  assert.equal((await cache.listKeys()).length, 2);
});

test("文件向量缓存与密钥文件为 owner-only 且落盘内容加密", async (t) => {
  const dir = tempDir(t);
  const keyFile = path.join(dir, "state", "vector-cache.key");
  const key = createVectorCacheKeyFile(keyFile);
  assert.equal(key.length, 32);
  assert.deepEqual(readVectorCacheKeyFile(keyFile), key);
  assert.deepEqual(createVectorCacheKeyFile(keyFile), key, "existing key is reused, not overwritten");
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(keyFile).mode & 0o777, 0o600);
  }
  let symlinkCreated = false;
  const link = path.join(dir, "state", "vector-cache-link.key");
  try {
    fs.symlinkSync(keyFile, link, "file");
    symlinkCreated = true;
  } catch {
    // Covered on POSIX runners; Windows may not grant symlink creation.
  }
  if (symlinkCreated) {
    assert.throws(() => readVectorCacheKeyFile(link), (error: unknown) => (error as { code?: string }).code === "VECTOR_CACHE_KEY_INVALID");
  }

  const stateDir = path.join(dir, "data", ".callerwiki-state", "retrievalVectors");
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(
    path.join(stateDir, "placeholder"),
    "synthetic"
  );
  const { FileStorageAdapter } = await import("../src/storage.ts");
  const adapter = new FileStorageAdapter(path.join(dir, "data"));
  await adapter.init();
  const cache = new VectorCache(adapter, key);
  const identity = cacheIdentity();
  await cache.put(cacheEntry(identity));
  const files = fs.readdirSync(stateDir).filter((entry) => entry.endsWith(".json"));
  assert.equal(files.length, 1);
  const cacheFile = path.join(stateDir, files[0]!);
  const raw = fs.readFileSync(cacheFile, "utf8");
  assert.equal(raw.includes("0.25,0.5,0.75,1"), false, "vector plaintext never reaches disk");
  const storedFile = JSON.parse(raw) as { value: Record<string, unknown> };
  assert.deepEqual(Object.keys(storedFile.value).sort(), ["alg", "ciphertext", "format", "iv", "tag"]);
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(cacheFile).mode & 0o777, 0o600);
  }
});
