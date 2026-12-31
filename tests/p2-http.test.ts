import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startP1HttpServer } from "../src/http-p1.ts";
import { AuthService } from "../src/auth.ts";
import { ATOMIC_ENGINE } from "../src/atomic-compiler.ts";
import { createP1TestContext, P1HttpClient, TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";
import { createP2Context, grantAllCurrent, P2_RUNTIME_SKIP } from "./p2-helpers.ts";

const PROJECT_ROOT = fileURLToPath(new URL("..", import.meta.url));
const SERVER_PATH = path.join(PROJECT_ROOT, "src", "server.ts");

function jsonResponse(response: Response, text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

test("P2 生产 HTTP 缺真实编译器配置：状态明确不可用，compile 返回 503 且不回退到 mock", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  const client = new P1HttpClient(ctx.baseUrl);
  assert.equal((await client.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const status = await client.request("/api/compiler/status");
  assert.equal(status.status, 200);
  assert.equal(status.json.mode, "unavailable");
  assert.equal(status.json.available, false);
  assert.equal(status.json.readyForCompile, false);
  assert.equal(status.json.unavailableReasons.includes("compiler_not_configured"), true);
  const compile = await client.request("/api/compile", { method: "POST", body: {} });
  assert.equal(compile.status, 503);
  assert.equal(compile.json.error.code, "COMPILER_NOT_CONFIGURED");
  assert.equal((await ctx.service.listCandidates(ctx.principal ?? { id: "admin-reviewer", scopes: ["team:alpha", "team:beta", "team:gamma", "reviewer"] })).length, 0);
});

test("P2 HTTP：reviewer 显式 revision 同意、干跑无模型请求、真实编译与审批、UI 资源均可用", { skip: P2_RUNTIME_SKIP }, async (t) => {
  const ctx = await createP2Context();
  const started = await startP1HttpServer(ctx.service, {
    mode: "demo",
    compiler: ctx.coordinator,
    host: "127.0.0.1",
    port: 0
  });
  t.after(async () => {
    await new Promise<void>((resolve) => started.server.close(() => resolve()));
    await ctx.cleanup();
  });
  const call = async (
    pathname: string,
    options: { method?: string; body?: unknown; principal?: string } = {}
  ): Promise<{ status: number; json: any; text: string }> => {
    const headers: Record<string, string> = { "x-demo-principal": options.principal ?? "admin-reviewer" };
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
    }
    const response = await fetch(`${started.url}${pathname}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const text = await response.text();
    return { status: response.status, json: jsonResponse(response, text), text };
  };

  const statusResponse = await call("/api/compiler/status");
  assert.equal(statusResponse.status, 200);
  assert.equal(statusResponse.json.mode, "atomicstrata");
  assert.equal(statusResponse.json.available, true);
  assert.equal(statusResponse.json.consent.state, "missing");
  assert.equal(statusResponse.json.readyForCompile, false);

  const docs = await ctx.service.listDocs(ctx.admin);
  const sources = docs.map((doc) => ({ docId: doc.docId, revision: doc.revision }));
  const consentResponse = await call("/api/compiler/consent", { method: "POST", body: { sources } });
  assert.equal(consentResponse.status, 200);
  assert.equal(consentResponse.json.consent.state, "active");
  assert.equal(consentResponse.json.consent.sourceCount, 1);

  const dryRunResponse = await call("/api/compiler/dry-run", { method: "POST", body: {} });
  assert.equal(dryRunResponse.status, 200);
  assert.equal(dryRunResponse.json.noProviderCall, true);
  assert.equal(dryRunResponse.json.counts.listed, 1);
  assert.equal(ctx.fixture.requests.length, 0);

  const compileResponse = await call("/api/compile", { method: "POST", body: {} });
  assert.equal(compileResponse.status, 200, compileResponse.text);
  assert.equal(compileResponse.json.engine, ATOMIC_ENGINE);
  assert.equal(compileResponse.json.candidatesCreated, 1);
  assert.equal(compileResponse.json.candidatesQuarantined, 0);
  assert.equal(ctx.fixture.requests.length, 2);

  const pendingResponse = await call("/api/candidates?status=pending");
  assert.equal(pendingResponse.status, 200);
  assert.equal(pendingResponse.json.length, 1);
  const candidate = pendingResponse.json[0];
  assert.equal(candidate.engine, ATOMIC_ENGINE);
  assert.equal(candidate.simulated, false);
  const approveResponse = await call(`/api/candidates/${encodeURIComponent(candidate.id)}/approve`, {
    method: "POST",
    body: { reason: "P2 HTTP 合成测试人工审批" }
  });
  assert.equal(approveResponse.status, 200);
  assert.equal(approveResponse.json.engine, ATOMIC_ENGINE);
  assert.equal(approveResponse.json.version, 1);

  const searchResponse = await call("/api/search?q=" + encodeURIComponent("synthetic backup"));
  assert.equal(searchResponse.status, 200);
  assert.equal(searchResponse.json.total, 1);
  assert.equal(searchResponse.json.results[0].engine, ATOMIC_ENGINE);
  const contextResponse = await call("/api/context-pack?q=" + encodeURIComponent("synthetic backup"));
  assert.equal(contextResponse.status, 200);
  assert.equal(contextResponse.json.results.length, 1);

  const toolsResponse = await call("/api/compiler/status", { principal: "beta-reader" });
  assert.equal(toolsResponse.status, 403);

  const appJs = await call("/assets/app.js", { principal: "alpha-reader" });
  assert.equal(appJs.status, 200);
  assert.ok(appJs.text.includes("compiler-consent-btn"));
  assert.ok(appJs.text.includes("compiler-cancel-btn"));
  assert.ok(appJs.text.includes("真实模型编译"));
  const appCss = await call("/assets/app.css", { principal: "alpha-reader" });
  assert.equal(appCss.status, 200);
  assert.ok(appCss.text.includes("compiler-source-list"));

  const revokeResponse = await call("/api/compiler/consent/revoke", { method: "POST", body: { reason: "合成撤销测试" } });
  assert.equal(revokeResponse.status, 200);
  assert.equal(revokeResponse.json.consent.state, "revoked");
  const requestCount = ctx.fixture.requests.length;
  const afterRevokeCompile = await call("/api/compile", { method: "POST", body: {} });
  assert.equal(afterRevokeCompile.status, 409);
  assert.equal(afterRevokeCompile.json.error.code, "EGRESS_CONSENT_REQUIRED");
  assert.equal(ctx.fixture.requests.length, requestCount);
  assert.equal((await call("/api/search?q=" + encodeURIComponent("synthetic backup"))).json.total, 1, "revoking future egress consent does not delete already published knowledge");
});

interface ChildResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

async function runMcpSubprocess(dataDir: string, token: string, requests: unknown[], scratchRoot: string): Promise<ChildResult> {
  const scratch = fs.mkdtempSync(path.join(scratchRoot, "mcp-"));
  const inputPath = path.join(scratch, "input.ndjson");
  const outputPath = path.join(scratch, "output.ndjson");
  const errorPath = path.join(scratch, "stderr.txt");
  const home = path.join(scratch, "home");
  const temp = path.join(scratch, "tmp");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(temp, { recursive: true });
  fs.writeFileSync(inputPath, `${requests.map((request) => JSON.stringify(request)).join("\n")}\n`, "utf8");
  const inputFd = fs.openSync(inputPath, "r");
  const outputFd = fs.openSync(outputPath, "w");
  const errorFd = fs.openSync(errorPath, "w");
  const env: Record<string, string> = {
    PATH: path.dirname(process.execPath),
    HOME: home,
    USERPROFILE: home,
    TMP: temp,
    TEMP: temp,
    CALLERWIKI_MCP_TOKEN: token
  };
  for (const name of ["SystemRoot", "WINDIR", "ComSpec"]) {
    if (process.env[name]) {
      env[name] = process.env[name] as string;
    }
  }
  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(
      process.execPath,
      [SERVER_PATH, "mcp", "--data", dataDir, "--token-env", "CALLERWIKI_MCP_TOKEN"],
      { cwd: PROJECT_ROOT, env, stdio: [inputFd, outputFd, errorFd], windowsHide: true, shell: false }
    );
  } finally {
    fs.closeSync(inputFd);
    fs.closeSync(outputFd);
    fs.closeSync(errorFd);
  }
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (exitCode) => resolve(exitCode));
  });
  return {
    code,
    stdout: fs.readFileSync(outputPath, "utf8"),
    stderr: fs.readFileSync(errorPath, "utf8")
  };
}

test("P2 只读 MCP 真实子进程：initialize/tools/resources/context pack，alpha 可见、beta 隔离、撤销后拒绝", { skip: P2_RUNTIME_SKIP }, async (t) => {
  const ctx = await createP2Context();
  t.after(() => ctx.cleanup());
  await grantAllCurrent(ctx);
  await ctx.coordinator.compile(ctx.admin);
  const candidate = (await ctx.service.listCandidates(ctx.admin, "pending"))[0]!;
  const item = await ctx.service.approveCandidate(ctx.admin, candidate.id, "P2 MCP 合成审核");

  const password = "Synthetic-P2-MCP-Owner-Password!";
  const auth = new AuthService(ctx.service.adapter);
  await auth.bootstrapOwner({
    username: "owner",
    displayName: "P2 MCP 合成所有者",
    password,
    dataScopes: ["team:alpha", "team:beta", "team:gamma"]
  });
  const login = await auth.login("owner", password, "p2-mcp-test");
  await auth.revokeSession(login.sessionToken);
  const alphaIssued = await auth.issueApiToken(login.context, {
    label: "P2 合成只读 alpha",
    capabilities: ["knowledge:read"],
    dataScopes: ["team:alpha"]
  });
  const betaIssued = await auth.issueApiToken(login.context, {
    label: "P2 合成只读 beta",
    capabilities: ["knowledge:read"],
    dataScopes: ["team:beta"]
  });

  const makeRequests = () => [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "p2-subprocess-test", version: "1.0" } }
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "search_knowledge", arguments: { query: "synthetic backup" } }
    },
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "get_item", arguments: { itemId: item.itemId } }
    },
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "get_context_pack", arguments: { query: "synthetic backup" } }
    },
    { jsonrpc: "2.0", id: 6, method: "resources/list" },
    {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "write_knowledge", arguments: { title: "not allowed" } }
    }
  ];
  const parseResponses = (stdout: string): Map<number, any> => {
    const map = new Map<number, any>();
    for (const line of stdout.split("\n")) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line);
      assert.equal(parsed.jsonrpc, "2.0");
      map.set(Number(parsed.id), parsed);
    }
    return map;
  };
  const alphaRun = await runMcpSubprocess(ctx.dataDir, alphaIssued.token, makeRequests(), ctx.root);
  assert.equal(alphaRun.code, 0, alphaRun.stderr);
  assert.equal(alphaRun.stdout.includes(alphaIssued.token), false);
  assert.equal(alphaRun.stderr.includes(alphaIssued.token), false);
  const alpha = parseResponses(alphaRun.stdout);
  assert.equal(alpha.get(1)?.result?.serverInfo?.name, "callerwiki-readonly");
  const toolNames = (alpha.get(2)?.result?.tools ?? []).map((tool: any) => tool.name);
  assert.deepEqual(toolNames, ["search_knowledge", "get_item", "get_related", "get_context_pack"]);
  assert.equal((alpha.get(2)?.result?.tools ?? []).every((tool: any) => tool.annotations?.readOnlyHint === true), true);
  assert.equal(alpha.get(3)?.result?.isError, false);
  assert.equal(alpha.get(3)?.result?.structuredContent?.total, 1);
  assert.equal(alpha.get(3)?.result?.structuredContent?.results?.[0]?.engine, ATOMIC_ENGINE);
  assert.equal(alpha.get(3)?.result?.structuredContent?.results?.[0]?.evidence?.[0]?.lineStart, 13);
  assert.equal(alpha.get(4)?.result?.structuredContent?.itemId, item.itemId);
  assert.equal(alpha.get(4)?.result?.structuredContent?.evidence?.[0]?.lineEnd, 13);
  assert.equal(alpha.get(5)?.result?.structuredContent?.results?.length, 1);
  const resources = alpha.get(6)?.result?.resources ?? [];
  assert.equal(resources.some((entry: any) => entry.uri === `callerwiki://knowledge/item/${encodeURIComponent(item.itemId)}`), true);
  assert.equal(alpha.get(7)?.error?.code, -32602, "write tool must not exist");

  const betaRun = await runMcpSubprocess(ctx.dataDir, betaIssued.token, makeRequests(), ctx.root);
  assert.equal(betaRun.code, 0, betaRun.stderr);
  const beta = parseResponses(betaRun.stdout);
  assert.equal(beta.get(3)?.result?.structuredContent?.total, 0);
  assert.equal(beta.get(4)?.result?.isError, true);
  assert.equal(JSON.stringify(beta.get(4)).includes("demo-222"), false);
  assert.equal((beta.get(6)?.result?.resources ?? []).some((entry: any) => entry.uri.includes(item.itemId)), false);

  await auth.revokeApiToken(login.context, alphaIssued.record.id);
  const revokedRun = await runMcpSubprocess(ctx.dataDir, alphaIssued.token, makeRequests(), ctx.root);
  assert.notEqual(revokedRun.code, 0);
  assert.match(revokedRun.stderr, /UNAUTHENTICATED/);
  assert.equal(revokedRun.stdout.trim(), "");
});
