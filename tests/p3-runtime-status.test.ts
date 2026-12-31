import test from "node:test";
import assert from "node:assert/strict";
import { createP1TestContext } from "./p1-http-helpers.ts";
import { P1HttpClient, TEST_OWNER_PASSWORD, rawHttpRequest } from "./p1-http-helpers.ts";

test("P3 健康检查：liveness 独立于依赖，readiness 反映认证/FNS 同步，调用方模型状态清晰且无秘密", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  const client = new P1HttpClient(ctx.baseUrl);

  const beforeSync = await client.request("/api/health/ready");
  assert.equal(beforeSync.status, 503);
  assert.equal(beforeSync.json.ready, false);
  assert.equal(beforeSync.json.checks.fnsSyncState, "never");
  assert.equal(beforeSync.json.checks.authConfigured, true);

  const live = await client.request("/api/health/live");
  assert.equal(live.status, 200);
  assert.equal(live.json.status, "ok");
  assert.equal(live.json.service, "callerwiki");
  assert.equal(live.json.version, "0.3.0");
  assert.equal(live.text.includes("synthetic-fns-token"), false);
  assert.equal(live.text.includes(ctx.fixture.url), false);

  await ctx.sync.sync();
  const ready = await client.request("/api/health/ready");
  assert.equal(ready.status, 200);
  assert.equal(ready.json.status, "ready");
  assert.equal(ready.json.ready, true);
  assert.deepEqual(ready.json.checks, {
    authConfigured: true,
    fnsConfigured: true,
    fnsSyncState: "ok",
    fnsLastSuccessAt: ready.json.checks.fnsLastSuccessAt
  });
  assert.equal(typeof ready.json.checks.fnsLastSuccessAt, "string");
  assert.equal(ready.text.includes("synthetic-fns-token"), false);
  assert.equal(ready.text.includes(ctx.fixture.url), false);

  const health = await client.request("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.json.service, "callerwiki");
  assert.equal(health.json.version, "0.3.0");
  assert.equal(health.json.compilerMode, "unavailable");
  assert.equal(health.json.llmUsed, false);
  assert.equal(health.json.callerModelWorkflow.available, true);
  assert.equal(health.json.callerModelWorkflow.path, "/mcp");
  assert.equal(health.json.callerModelWorkflow.serverModelRequired, false);
  assert.equal(health.json.callerModelWorkflow.serverModelAvailable, false);
  assert.equal(health.json.readyEndpoint, "/api/health/ready");

  const badHost = await rawHttpRequest(ctx.baseUrl, "/api/health/live", {
    headers: { Host: "evil.example" }
  });
  assert.equal(badHost.status, 421);

  const owner = new P1HttpClient(ctx.baseUrl);
  const login = await owner.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(login.status, 200);
  const compiler = await owner.request("/api/compiler/status");
  assert.equal(compiler.status, 200);
  assert.equal(compiler.json.mode, "unavailable");
  assert.equal(compiler.json.available, false);
  assert.equal(compiler.json.readyForCompile, false);
  assert.equal(compiler.json.callerModelWorkflow.available, true);
  assert.equal(compiler.json.callerModelWorkflow.transport, "streamable-http");
  assert.equal(compiler.json.callerModelWorkflow.path, "/mcp");
  assert.equal(compiler.json.callerModelWorkflow.serverModelRequired, false);

  const appScript = await client.request("/assets/app.js");
  assert.equal(appScript.status, 200);
  assert.match(appScript.text, /服务器编译器未启用/);
  assert.match(appScript.text, /调用方模型仍可用，无需服务器模型或 API key/);
  assert.match(appScript.text, /id="caller-model-available-status"/);
  assert.match(appScript.text, /\/mcp/);
});

test("P3 readiness 在 FNS 同步失败后 fail closed，但 liveness 与生产入口继续提供状态", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  const client = new P1HttpClient(ctx.baseUrl);
  assert.equal((await client.request("/api/health/ready")).status, 200);

  await ctx.fixture.close();
  await assert.rejects(() => ctx.sync.sync());
  const ready = await client.request("/api/health/ready");
  assert.equal(ready.status, 503);
  assert.equal(ready.json.ready, false);
  assert.equal(ready.json.checks.fnsSyncState, "error");
  assert.equal(ready.text.includes("synthetic-fns-token"), false);
  assert.equal(ready.text.includes(ctx.fixture.vault), false);

  const live = await client.request("/api/health/live");
  assert.equal(live.status, 200);
  assert.equal((await client.request("/api/health")).status, 200);
});
