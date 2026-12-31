import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createReadlineCollector, runCli } from "../src/cli.ts";
import { setupBaseline } from "./helpers.ts";

interface FakeServer {
  url: string;
  requests: number;
  close: () => Promise<void>;
}

function fixtureVector(text: string): number[] {
  const trimmed = text.trim();
  if (trimmed === "network entry listening number") {
    return [1, 0, 0, 0];
  }
  if (text.includes("key: aurora.gateway.default-port")) {
    return [1, 0, 0, 0];
  }
  return [0, 1, 0, 0];
}

async function startServer(): Promise<FakeServer> {
  let requestCount = 0;
  const server = http.createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    requestCount += 1;
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
    const input = Array.isArray(body.input) ? (body.input as string[]) : [];
    const payload = JSON.stringify({
      data: input.map((text, index) => ({ index, embedding: fixtureVector(text) })),
      usage: { total_tokens: input.length }
    });
    response.writeHead(200, {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(payload)
    });
    response.end(payload);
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
    throw new Error("fake server did not bind");
  }
  const result: FakeServer = {
    url: `http://127.0.0.1:${address.port}/v1`,
    requests: 0,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      })
  };
  Object.defineProperty(result, "requests", {
    get: () => requestCount
  });
  return result;
}

test("CLI retrieval-status/rebuild 与 search：无网络状态、重建、hybrid 查询、topK 和显式 BM25", async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-hybrid-cli-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const keyFile = path.join(dir, "embedding_api_key");
  fs.writeFileSync(keyFile, "synthetic-hybrid-cli-key-not-real\n", { encoding: "utf8", mode: 0o600 });
  if (process.platform !== "win32") {
    fs.chmodSync(keyFile, 0o600);
  }
  const env: Record<string, string | undefined> = {
    CALLERWIKI_EMBEDDING_BASE_URL: server.url,
    CALLERWIKI_EMBEDDING_MODEL: "synthetic-cli-embedding-model",
    CALLERWIKI_EMBEDDING_DIMENSIONS: "4",
    CALLERWIKI_EMBEDDING_API_KEY_FILE: keyFile,
    CALLERWIKI_EMBEDDING_EGRESS_ENABLED: "1",
    CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE: "1",
    CALLERWIKI_EMBEDDING_ALLOW_QUERY: "1",
    // The fake server shares this process's event loop under
    // --experimental-test-isolation=none; this is a normal-path fixture.
    CALLERWIKI_EMBEDDING_TIMEOUT_MS: "10000",
    CALLERWIKI_EMBEDDING_RATE_PER_MINUTE: "6000",
    CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD: "0.8"
  };
  const base = await setupBaseline();
  t.after(() => base.cleanup());

  async function run(args: string[]): Promise<{ code: number; json: any; out: string; err: string }> {
    const collector = createReadlineCollector();
    const code = await runCli(args, collector.io, env);
    let json: any = null;
    try {
      json = JSON.parse(collector.output());
    } catch {
      json = null;
    }
    return { code, json, out: collector.output(), err: collector.errors() };
  }

  const before = await run(["retrieval-status", "--data", base.dataDir, "--principal", "admin-reviewer"]);
  assert.equal(before.code, 0, before.err);
  assert.equal(before.json.searchMode, "bm25");
  assert.equal(before.json.indexState, "not_built");
  assert.equal(before.json.fallbackReason, "vector_index_not_built");
  assert.equal(server.requests, 0, "status must not perform outbound embedding");

  const rebuild = await run(["retrieval-rebuild", "--data", base.dataDir, "--principal", "admin-reviewer"]);
  assert.equal(rebuild.code, 0, rebuild.err);
  assert.equal(rebuild.json.rebuilt, true);
  assert.equal(rebuild.json.searchMode, "hybrid");
  assert.equal(rebuild.json.indexCoverage.complete, true);
  assert.ok(rebuild.json.embeddedThisRun > 0);
  assert.equal(rebuild.json.cacheHits, 0);
  assert.ok(server.requests > 0);
  assert.equal(JSON.stringify(rebuild.json).includes("晨星网关"), false, "rebuild report has no knowledge payload");

  const requestCountAfterRebuild = server.requests;
  const after = await run(["retrieval-status", "--data", base.dataDir, "--principal", "admin-reviewer"]);
  assert.equal(after.code, 0, after.err);
  assert.equal(after.json.searchMode, "hybrid");
  assert.equal(after.json.indexState, "ready");
  assert.equal(after.json.vector.indexCoverage.complete, true);
  assert.equal(server.requests, requestCountAfterRebuild, "status uses the encrypted local cache only");

  const search = await run([
    "search",
    "--data",
    base.dataDir,
    "--principal",
    "alpha-reader",
    "--query",
    "network entry listening number",
    "--top-k",
    "1"
  ]);
  assert.equal(search.code, 0, search.err);
  assert.equal(search.json.searchMode, "hybrid");
  assert.equal(search.json.results.length, 1);
  assert.equal(search.json.results[0].key, "aurora.gateway.default-port");
  assert.equal(search.json.searchStatus.vector.topK, 1);
  assert.equal(search.json.searchStatus.revisionRechecked, true);

  const requestCountBeforeBm25 = server.requests;
  const bm25 = await run([
    "search",
    "--data",
    base.dataDir,
    "--principal",
    "alpha-reader",
    "--query",
    "默认端口",
    "--search-mode",
    "bm25"
  ]);
  assert.equal(bm25.code, 0, bm25.err);
  assert.equal(bm25.json.searchMode, "bm25");
  assert.equal(bm25.json.searchStatus.fallbackReason, "bm25_requested");
  assert.equal(bm25.json.results[0].key, "aurora.gateway.default-port");
  assert.equal(server.requests, requestCountBeforeBm25, "explicit bm25 command does not embed the query");
});
