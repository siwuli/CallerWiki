import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createP1TestContext, P1HttpClient, TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";

const PROJECT_ROOT = fileURLToPath(new URL("..", import.meta.url));
const SERVER_PATH = path.join(PROJECT_ROOT, "src", "server.ts");

async function issueToken(
  owner: P1HttpClient,
  label: string,
  capabilities: string[],
  dataScopes: string[]
): Promise<{ token: string; record: any }> {
  const response = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label, capabilities, dataScopes }
  });
  assert.equal(response.status, 201, response.text);
  return response.json;
}

async function runMcpSubprocess(
  args: string[],
  env: Record<string, string>,
  requests: unknown[],
  scratchRoot: string
): Promise<{ code: number | null; stdout: string; stderr: string }> {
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
  const childEnv: Record<string, string> = {
    PATH: path.dirname(process.execPath),
    HOME: home,
    USERPROFILE: home,
    TMP: temp,
    TEMP: temp,
    ...env
  };
  for (const name of ["SystemRoot", "WINDIR", "ComSpec"]) {
    if (process.env[name]) childEnv[name] = process.env[name] as string;
  }
  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(process.execPath, [SERVER_PATH, ...args], {
      cwd: PROJECT_ROOT,
      env: childEnv,
      stdio: [inputFd, outputFd, errorFd],
      windowsHide: true,
      shell: false
    });
  } finally {
    fs.closeSync(inputFd);
    fs.closeSync(outputFd);
    fs.closeSync(errorFd);
  }
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (exitCode) => resolve(exitCode));
  });
  return { code, stdout: fs.readFileSync(outputPath, "utf8"), stderr: fs.readFileSync(errorPath, "utf8") };
}

function parseById(stdout: string): Map<number, any> {
  const result = new Map<number, any>();
  for (const line of stdout.trim().split("\n")) {
    if (!line) continue;
    const parsed = JSON.parse(line);
    result.set(Number(parsed.id), parsed);
  }
  return result;
}

test("P2b stdio 作者入口：有 sources:write capability 且 FNS 配置齐全才暴露并可条件保存；缺 FNS 拒绝；demo 仍只读", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  const owner = new P1HttpClient(ctx.baseUrl);
  assert.equal((await owner.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const writer = await issueToken(owner, "P2b stdio 源作者", ["sources:read", "sources:write"], ["team:alpha"]);
  const reader = await issueToken(owner, "P2b stdio 只读", ["knowledge:read"], ["team:alpha"]);
  const admin = { id: "p2b-stdio-admin", scopes: ["team:alpha"] };
  const docId = "doc-aurora-gateway";
  const original = await ctx.service.getDoc(admin, docId);
  const updatedContent = `${original.content.replace(/\s+$/, "")}\n\nStdio MCP writer proves conditional save.\n`;
  const fnsEnv = {
    CALLERWIKI_FNS_URL: ctx.fixture.url,
    CALLERWIKI_FNS_VAULT: ctx.fixture.vault,
    CALLERWIKI_FNS_TOKEN: ctx.fixture.token,
    CALLERWIKI_FNS_PAGE_SIZE: "5"
  };

  const requests = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "p2b-stdio-test", version: "1.0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_source", arguments: { docId, revision: original.revision } } },
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "update_source",
        arguments: {
          docId,
          baseRevision: original.revision,
          baseContentHash: original.contentHash,
          content: updatedContent,
          idempotencyKey: "p2b-stdio-update-1"
        }
      }
    }
  ];
  const withFns = await runMcpSubprocess(
    ["mcp", "--data", ctx.dataDir, "--token-env", "CALLERWIKI_MCP_TOKEN"],
    { ...fnsEnv, CALLERWIKI_MCP_TOKEN: writer.token },
    requests,
    ctx.dataDir
  );
  assert.equal(withFns.code, 0, withFns.stderr);
  assert.equal(withFns.stderr.includes(writer.token), false);
  assert.equal(withFns.stdout.includes(writer.token), false);
  const writerResponses = parseById(withFns.stdout);
  assert.equal(writerResponses.get(1)?.result?.serverInfo?.name, "callerwiki");
  assert.deepEqual(
    (writerResponses.get(2)?.result?.tools ?? []).map((tool: any) => tool.name),
    ["list_sources", "get_source", "create_source", "update_source"]
  );
  assert.equal(writerResponses.get(3)?.result?.isError, false);
  assert.equal(writerResponses.get(3)?.result?.structuredContent?.content.includes("晨星网关"), true);
  assert.equal(writerResponses.get(4)?.result?.isError, false, withFns.stderr);
  assert.equal(writerResponses.get(4)?.result?.structuredContent?.revision, original.revision + 1);
  const parentDoc = await ctx.service.getDoc(admin, docId);
  assert.equal(parentDoc.revision, original.revision + 1);
  assert.equal(parentDoc.content.includes("Stdio MCP writer proves conditional save."), true);

  const withoutFns = await runMcpSubprocess(
    ["mcp", "--data", ctx.dataDir, "--token-env", "CALLERWIKI_MCP_TOKEN"],
    { CALLERWIKI_MCP_TOKEN: writer.token },
    requests.slice(0, 3),
    ctx.dataDir
  );
  assert.notEqual(withoutFns.code, 0, "writer stdio must not start without authoritative FNS");
  assert.match(withoutFns.stderr, /FNS|fns/);
  assert.equal(withoutFns.stdout.trim(), "");

  const readRequests = [
    requests[0],
    requests[1],
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "update_source", arguments: { docId, baseRevision: 1, content: "invalid", idempotencyKey: "read-denied" } }
    }
  ];
  const readOnly = await runMcpSubprocess(
    ["mcp", "--data", ctx.dataDir, "--token-env", "CALLERWIKI_MCP_TOKEN"],
    { CALLERWIKI_MCP_TOKEN: reader.token },
    readRequests,
    ctx.dataDir
  );
  assert.equal(readOnly.code, 0, readOnly.stderr);
  const readResponses = parseById(readOnly.stdout);
  assert.deepEqual(
    (readResponses.get(2)?.result?.tools ?? []).map((tool: any) => tool.name),
    ["search_knowledge", "get_item", "get_related", "get_context_pack"]
  );
  assert.equal(readResponses.get(5)?.error?.code, -32602);

  const demo = await runMcpSubprocess(
    ["mcp", "--data", ctx.dataDir, "--principal", "admin-reviewer", "--p1"],
    {},
    readRequests.slice(0, 3),
    ctx.dataDir
  );
  assert.equal(demo.code, 0, demo.stderr);
  const demoResponses = parseById(demo.stdout);
  assert.deepEqual(
    (demoResponses.get(2)?.result?.tools ?? []).map((tool: any) => tool.name),
    ["search_knowledge", "get_item", "get_related", "get_context_pack"]
  );
});

