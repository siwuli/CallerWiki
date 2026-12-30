import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { AuthService, readBootstrapPassword } from "../src/auth.ts";
import { startP1HttpServer } from "../src/http-p1.ts";
import type { FnsSyncCoordinator } from "../src/fns-sync.ts";
import type { CallerWikiService } from "../src/service.ts";
import { itemIdByKey, principal, cleanupDir, makeTempDir, createTestClock } from "./helpers.ts";
import { createFnsTestContext, approveAllClean } from "./p1-helpers.ts";
import { createP1TestContext, P1HttpClient, rawHttpRequest, TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";

test("认证默认 fail closed：无默认 owner、生产拒绝 demo header、缺 FNS 权威来源不启动", async (t) => {
  const ctx = await createFnsTestContext({ loadFixture: true });
  t.after(() => ctx.close());
  const auth = new AuthService(ctx.adapter, { clock: ctx.clock.clock });
  await assert.rejects(
    () => startP1HttpServer(ctx.service, {
      mode: "production",
      auth,
      fns: ctx.sync,
      host: "127.0.0.1",
      port: 0
    }),
    (error: any) => error.code === "AUTH_NOT_CONFIGURED"
  );
  assert.equal(await auth.isConfigured(), false);

  assert.throws(
    () => readBootstrapPassword({}),
    (error: any) => error.code === "AUTH_CONFIG_INVALID"
  );
  assert.equal(
    readBootstrapPassword({ CALLERWIKI_BOOTSTRAP_PASSWORD: "synthetic-password-value" }),
    "synthetic-password-value"
  );
  assert.throws(
    () => readBootstrapPassword({
      CALLERWIKI_BOOTSTRAP_PASSWORD: "synthetic-password-value",
      CALLERWIKI_BOOTSTRAP_PASSWORD_FILE: "unused"
    }),
    (error: any) => error.code === "AUTH_CONFIG_INVALID"
  );
  const secretDir = makeTempDir("callerwiki-p1-auth-secret-");
  try {
    const secretFile = path.join(secretDir, "bootstrap.txt");
    fs.writeFileSync(secretFile, "synthetic-bootstrap-password", { encoding: "utf8", mode: 0o600 });
    assert.equal(
      readBootstrapPassword({ CALLERWIKI_BOOTSTRAP_PASSWORD_FILE: secretFile }),
      "synthetic-bootstrap-password"
    );
  } finally {
    cleanupDir(secretDir);
  }

  await assert.rejects(
    () => auth.bootstrapOwner({
      username: "owner",
      password: "short",
      dataScopes: ["team:alpha"]
    }),
    (error: any) => error.code === "VALIDATION_ERROR"
  );
  const owner = await auth.bootstrapOwner({
    username: "owner",
    displayName: "合成所有者",
    password: TEST_OWNER_PASSWORD,
    dataScopes: ["team:alpha", "team:beta", "team:gamma"]
  });
  assert.equal(owner.role, "owner");
  assert.ok(owner.scopes.includes("reviewer"));
  await assert.rejects(
    () => auth.bootstrapOwner({ username: "second", password: TEST_OWNER_PASSWORD, dataScopes: ["team:alpha"] }),
    (error: any) => error.code === "AUTH_ALREADY_BOOTSTRAPPED"
  );
  await assert.rejects(
    () => startP1HttpServer(ctx.service, {
      mode: "production",
      auth,
      host: "127.0.0.1",
      port: 0
    }),
    (error: any) => error.code === "FNS_NOT_CONFIGURED"
  );
  await assert.rejects(
    () => startP1HttpServer(ctx.service, {
      mode: "demo",
      fns: ctx.sync,
      host: "0.0.0.0",
      port: 0
    }),
    (error: any) => error.code === "VALIDATION_ERROR"
  );

  const started = await startP1HttpServer(ctx.service, {
    mode: "production",
    auth,
    fns: ctx.sync,
    host: "127.0.0.1",
    port: 0
  });
  t.after(() => new Promise<void>((resolve) => started.server.close(() => resolve())));
  const client = new P1HttpClient(started.url);
  assert.equal((await client.request("/api/health")).status, 200);
  assert.equal((await client.request("/api/docs", { headers: { "x-demo-principal": "admin-reviewer" } })).status, 401);
  assert.equal((await client.request("/api/docs")).status, 401);
  const demoSession = await client.request("/api/auth/session", {
    headers: { "x-demo-principal": "admin-reviewer" }
  });
  assert.equal(demoSession.status, 200);
  assert.equal(demoSession.json.authenticated, false);
  assert.equal((await client.request("/api/search?q=test", { headers: { "x-demo-principal": "alpha-reader" } })).status, 401);
});

test("本地登录/登出：HttpOnly SameSite cookie、CSRF/Origin/Host 校验与登录限速", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  const client = new P1HttpClient(ctx.baseUrl);
  const bad = await client.login("owner", "not-the-synthetic-password");
  assert.equal(bad.status, 401);
  assert.equal(bad.json.error.code, "AUTH_INVALID_CREDENTIALS");

  const login = await client.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(login.status, 200);
  assert.ok(client.cookie.startsWith("callerwiki_session="));
  assert.match(client.csrfToken, /^callerwiki_csrf_/);
  const cookieHeader = login.headers.get("set-cookie") ?? "";
  assert.match(cookieHeader, /HttpOnly/i);
  assert.match(cookieHeader, /SameSite=Strict/i);
  assert.match(cookieHeader, /Path=\//i);
  assert.match(cookieHeader, /Max-Age=\d+/i);
  assert.equal(/Secure/i.test(cookieHeader), false, "loopback HTTP must not set Secure; TLS deployments opt in");
  assert.equal(JSON.stringify(login.json).includes("password"), false);
  assert.equal(JSON.stringify(login.json).includes("hash"), false);
  assert.equal((await client.request("/api/auth/session")).json.authenticated, true);
  assert.equal((await client.request("/api/me")).json.principal.id, login.json.user.id);

  assert.equal((await client.request("/api/fns/sync", { method: "POST", body: {}, csrf: false })).status, 403);
  assert.equal(
    (await client.request("/api/fns/sync", { method: "POST", body: {}, origin: "http://evil.example" })).status,
    403
  );
  assert.equal((await client.request("/api/fns/sync", { method: "POST", body: {}, origin: null })).status, 403);
  assert.equal((await client.request("/api/fns/sync", { method: "POST", body: {} })).status, 200);
  assert.equal(
    (await client.request("/api/compile", { method: "POST", body: {}, csrf: false, origin: null })).status,
    403
  );

  const badHost = await rawHttpRequest(ctx.baseUrl, "/api/health", { headers: { Host: "evil.example" } });
  assert.equal(badHost.status, 421);
  assert.match(badHost.text, /HOST_NOT_ALLOWED/);
  assert.equal((await client.request("/api/health")).status, 200);

  assert.equal((await client.request("/api/auth/logout", { method: "POST", body: {}, csrf: false })).status, 403);
  const logout = await client.request("/api/auth/logout", { method: "POST", body: {} });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie") ?? "", /Max-Age=0/i);
  assert.equal(client.cookie, "");
  assert.equal((await client.request("/api/docs")).status, 401);
  assert.equal((await client.request("/api/auth/session")).json.authenticated, false);

  const limiter = new P1HttpClient(ctx.baseUrl);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await limiter.login("nobody-here", "synthetic-wrong-password");
    assert.equal(result.status, 401);
  }
  const limited = await limiter.login("nobody-here", "synthetic-wrong-password");
  assert.equal(limited.status, 429);
  assert.equal(limited.json.error.code, "AUTH_RATE_LIMITED");
});

test("owner 管理账户/API token：仅存哈希、显式 scopes、即时撤销，知识 token 无人读源与审核权限", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  await ctx.service.compileCandidates();
  await approveAllClean(ctx.service);
  const owner = new P1HttpClient(ctx.baseUrl);
  const login = await owner.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(login.status, 200);
  const gatewayId = await itemIdByKey(ctx.service, "aurora.gateway.default-port");
  const betaOnlyId = await itemIdByKey(ctx.service, "beacon.release.steps");

  const noAuth = new P1HttpClient(ctx.baseUrl);
  assert.equal((await noAuth.request("/api/auth/users")).status, 401);
  assert.equal((await noAuth.request("/api/auth/tokens")).status, 401);

  const issued = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label: "MCP 只读客户端", capabilities: ["knowledge:read"], dataScopes: ["team:alpha"] }
  });
  assert.equal(issued.status, 201);
  const rawToken = issued.json.token;
  assert.match(rawToken, /^callerwiki_pat_/);
  assert.equal(JSON.stringify(issued.json).includes("tokenHash"), false);
  const storedTokenRecords = await ctx.adapter.listRecords<any>("apiTokens");
  assert.equal(JSON.stringify(storedTokenRecords).includes(rawToken), false);
  const storedHashes = storedTokenRecords.map((record) => record.value.tokenHash);
  assert.ok(storedHashes.every((hash) => /^[a-f0-9]{64}$/.test(hash)));

  const readToken = new P1HttpClient(ctx.baseUrl);
  const bearer = { Authorization: `Bearer ${rawToken}` };
  const search = await readToken.request("/api/search?q=" + encodeURIComponent("默认端口"), { headers: bearer });
  assert.equal(search.status, 200);
  assert.equal(search.json.results[0]?.key, "aurora.gateway.default-port");
  assert.equal((await readToken.request("/api/context-pack?q=" + encodeURIComponent("默认端口"), { headers: bearer })).status, 200);
  assert.equal((await readToken.request(`/api/items/${gatewayId}`, { headers: bearer })).status, 200);
  assert.equal((await readToken.request(`/api/items/${betaOnlyId}`, { headers: bearer })).status, 404);
  assert.equal((await readToken.request("/api/docs", { headers: bearer })).status, 403);
  assert.equal((await readToken.request("/api/files", { headers: bearer })).status, 403);
  assert.equal((await readToken.request("/api/candidates?status=pending", { headers: bearer })).status, 403);
  assert.equal((await readToken.request("/api/compile", { method: "POST", body: {}, headers: bearer, csrf: false })).status, 403);
  assert.equal((await readToken.request(`/api/items/${gatewayId}/withdraw`, {
    method: "POST",
    body: { reason: "越权" },
    headers: bearer,
    csrf: false
  })).status, 403);
  assert.equal((await readToken.request("/api/auth/tokens", { headers: bearer })).status, 403);
  assert.equal((await readToken.request("/api/me", { headers: bearer })).json.kind, "token");

  const issuedBeta = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: {
      label: "显式文档范围 token",
      capabilities: ["knowledge:read", "docs:read", "files:read"],
      dataScopes: ["team:beta"]
    }
  });
  assert.equal(issuedBeta.status, 201);
  const betaBearer = { Authorization: `Bearer ${issuedBeta.json.token}` };
  const betaDocs = await readToken.request("/api/docs", { headers: betaBearer });
  assert.equal(betaDocs.status, 200);
  assert.ok(betaDocs.json.some((doc: any) => doc.docId === "doc-beacon-release"));
  assert.equal(betaDocs.json.some((doc: any) => doc.docId === "doc-aurora-gateway"), false);
  assert.equal((await readToken.request("/api/docs/doc-aurora-gateway", { headers: betaBearer })).status, 404);
  assert.equal((await readToken.request("/api/files", { headers: betaBearer })).status, 200);
  assert.equal((await readToken.request("/api/compile", { method: "POST", body: {}, headers: betaBearer, csrf: false })).status, 403);

  const revoke = await owner.request("/api/auth/tokens/revoke", {
    method: "POST",
    body: { id: issued.json.record.id }
  });
  assert.equal(revoke.status, 200);
  assert.ok(revoke.json.revokedAt);
  assert.equal((await readToken.request("/api/search?q=test", { headers: bearer })).status, 401);
  assert.equal((await readToken.request("/api/search?q=" + encodeURIComponent("发布流程"), { headers: betaBearer })).status, 200);

  const createdMember = await owner.request("/api/auth/users", {
    method: "POST",
    body: {
      username: "member-alpha",
      displayName: "合成成员 Alpha",
      password: "Synthetic-Member-Password-2026!",
      dataScopes: ["team:alpha"],
      capabilities: ["knowledge:read", "docs:read", "docs:write", "files:read"]
    }
  });
  assert.equal(createdMember.status, 201);
  const storedUsers = await ctx.adapter.listRecords<any>("users");
  assert.equal(JSON.stringify(storedUsers).includes("Synthetic-Member-Password-2026!"), false);
  assert.equal(JSON.stringify(storedUsers).includes(TEST_OWNER_PASSWORD), false);
  assert.ok(storedUsers.every((record) => record.value.password?.algorithm === "scrypt"));

  const member = new P1HttpClient(ctx.baseUrl);
  const memberLogin = await member.login("member-alpha", "Synthetic-Member-Password-2026!");
  assert.equal(memberLogin.status, 200);
  assert.equal(memberLogin.json.user.role, "member");
  assert.equal(memberLogin.json.capabilities.includes("review:write"), false);
  const alphaDocs = await member.request("/api/docs");
  assert.equal(alphaDocs.status, 200);
  assert.ok(alphaDocs.json.some((doc: any) => doc.docId === "doc-aurora-gateway"));
  assert.equal(alphaDocs.json.some((doc: any) => doc.docId === "doc-cobalt-lab"), false);
  assert.equal((await member.request(`/api/items/${betaOnlyId}`)).status, 404);
  assert.equal((await member.request("/api/compile", { method: "POST", body: {} })).status, 403);
  assert.equal((await member.request(`/api/items/${gatewayId}/withdraw`, {
    method: "POST",
    body: { reason: "成员不能审批或撤回" }
  })).status, 403);
  // A request header cannot turn a member into reviewer or owner.
  assert.equal((await member.request(`/api/items/${gatewayId}/withdraw`, {
    method: "POST",
    body: { reason: "伪造审核头" },
    headers: { "x-demo-principal": "admin-reviewer" }
  })).status, 401);
  assert.equal((await member.request("/api/auth/users", { method: "POST", body: {} })).status, 403);
  assert.equal((await member.request("/api/me")).json.principal.scopes.includes("reviewer"), false);
});

test("安全 HTML/响应头、三附件安全预览、生产入口与会话真实交互的 HTTP 边界", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  await ctx.service.compileCandidates();
  await approveAllClean(ctx.service);
  const client = new P1HttpClient(ctx.baseUrl);
  assert.equal((await client.login("owner", TEST_OWNER_PASSWORD)).status, 200);

  const page = await client.request("/");
  assert.equal(page.status, 200);
  assert.match(page.text, /CallerWiki Wiki/);
  const csp = page.headers.get("content-security-policy") ?? "";
  assert.match(csp, /script-src 'self'/);
  assert.equal(csp.includes("unsafe-inline"), false);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  assert.equal(page.headers.get("referrer-policy"), "no-referrer");
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.equal(page.headers.get("access-control-allow-origin"), null);
  assert.ok(!page.text.includes(ctx.fixture.token));
  const js = await client.request("/assets/app.js");
  assert.equal(js.status, 200);
  assert.equal(js.headers.get("content-type")?.includes("javascript"), true);
  assert.ok(!js.text.includes("x-demo-principal") || js.text.includes("state.mode === \"demo\""), "demo header path must only be explicit demo mode");
  const css = await client.request("/assets/app.css");
  assert.equal(css.status, 200);
  assert.ok(css.text.includes("@media (max-width: 420px)"));

  const gateway = await client.request("/api/docs/doc-aurora-gateway");
  assert.equal(gateway.status, 200);
  assert.ok(gateway.json.html.includes('id="h-1"'));
  assert.equal(gateway.json.html.includes("id: doc-aurora-gateway"), false);
  assert.ok(gateway.json.toc.length >= 1);
  assert.equal(JSON.stringify(gateway.json).includes("attachments/"), true);
  assert.equal(JSON.stringify(gateway.json.attachments.map((entry: any) => entry.sha256)).includes("晨星拓扑"), false);

  const malicious = await client.request("/api/docs/preview", {
    method: "POST",
    body: {
      content: "# 标题\n\n<script>alert(1)</script>\n\n[x](javascript:alert(2)) <img src=x onerror=alert(3)>\n\n[安全](https://example.test/a?x=1&y=2)"
    }
  });
  assert.equal(malicious.status, 200);
  const html = malicious.json.html;
  assert.equal(html.includes("<script"), false);
  assert.equal(html.includes("javascript:"), false);
  assert.equal(html.includes("<img"), false);
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes('href="https://example.test/a?x=1&amp;y=2"'));

  const documentIds = ["doc-aurora-gateway", "doc-aurora-release", "doc-aurora-ledger"];
  const expectedMime = ["image/svg+xml", "text/plain", "text/csv"];
  for (let index = 0; index < documentIds.length; index += 1) {
    const docId = documentIds[index] as string;
    const attachments = await ctx.service.listDocAttachments(principal("admin-reviewer"), docId);
    assert.equal(attachments.length, 1);
    const preview = await client.request(
      `/api/file?docId=${encodeURIComponent(docId)}&sha=${encodeURIComponent(attachments[0]!.sha256)}`
    );
    assert.equal(preview.status, 200);
    assert.equal(preview.json.kind, "text");
    assert.equal(preview.json.mime, expectedMime[index]);
    assert.equal(preview.json.size, attachments[0]!.size);
    assert.ok(preview.json.text.length > 0);
    assert.equal(JSON.stringify(preview.json).includes("attachments/"), false);
    if (index === 0) {
      assert.ok(preview.json.notice.includes("SVG"));
    }
  }
  const badSha = await client.request(`/api/file?docId=doc-aurora-gateway&sha=${"0".repeat(64)}`);
  assert.equal(badSha.status, 404);
  assert.equal((await client.request("/api/files?docId=doc-aurora-gateway")).status, 200);
  assert.equal((await client.request("/api/docs/doc-aurora-gateway/history")).status, 200);
  const revision = await client.request("/api/docs/doc-aurora-gateway/revision/1");
  assert.equal(revision.status, 200);
  assert.ok(revision.json.html.includes('id="h-1"'));

  // Demo mode is the only place where the explicit loopback synthetic-header path is valid.
  const demo = await startP1HttpServer(ctx.service, {
    mode: "demo",
    fns: ctx.sync,
    host: "127.0.0.1",
    port: 0
  });
  t.after(() => new Promise<void>((resolve) => demo.server.close(() => resolve())));
  const demoClient = new P1HttpClient(demo.url);
  assert.equal((await demoClient.request("/api/docs")).status, 401);
  assert.equal((await demoClient.request("/api/docs", { headers: { "x-demo-principal": "alpha-reader" } })).status, 200);
  assert.equal((await demoClient.request("/api/docs", { headers: { "x-demo-principal": "attacker" } })).status, 401);
});
