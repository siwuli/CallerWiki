import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { AuthService } from "../src/auth.ts";
import { startP1HttpServer } from "../src/http-p1.ts";
import { createMfaKeyMaterial } from "../src/mfa.ts";
import { createFnsTestContext, approveAllClean } from "./p1-helpers.ts";
import { rawHttpRequest, TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";

const PUBLIC_HOST = "wiki.example.invalid";
const PUBLIC_ORIGIN = `https://${PUBLIC_HOST}`;

function edgeHeaders(extra: Record<string, string> = {}, client = "203.0.113.10"): Record<string, string> {
  return {
    host: PUBLIC_HOST,
    "x-forwarded-proto": "https",
    "x-forwarded-host": PUBLIC_HOST,
    "x-forwarded-for": client,
    ...extra
  };
}

async function edgeRequest(
  baseUrl: string,
  pathname: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
    client?: string;
  } = {}
): Promise<{ status: number; headers: Record<string, any>; text: string; json: any }> {
  const headers = edgeHeaders(options.headers, options.client);
  const method = options.method ?? "GET";
  let body: string | undefined;
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }
  const response = await rawHttpRequest(baseUrl, pathname, { method, headers, body });
  let json: any = null;
  try {
    json = JSON.parse(response.text);
  } catch {
    json = null;
  }
  return { ...response, json };
}

function setCookie(headers: Record<string, any>, name: string): string {
  const raw = headers["set-cookie"];
  const values = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  for (const value of values) {
    if (String(value).startsWith(`${name}=`)) {
      return String(value);
    }
  }
  return "";
}

async function createPublicEdgeContext() {
  const ctx = await createFnsTestContext({ pageSize: 5 });
  const auth = new AuthService(ctx.adapter, {
    clock: ctx.clock.clock,
    mfaKey: createMfaKeyMaterial(randomBytes(32))
  });
  await auth.bootstrapOwner({
    username: "owner",
    displayName: "合成所有者",
    password: TEST_OWNER_PASSWORD,
    dataScopes: ["team:alpha", "team:beta"]
  });
  const started = await startP1HttpServer(ctx.service, {
    mode: "production",
    auth,
    fns: ctx.sync,
    host: "127.0.0.1",
    port: 0,
    secureCookies: true,
    allowedHosts: [PUBLIC_HOST, "127.0.0.1"],
    allowedOrigins: [PUBLIC_ORIGIN, "http://127.0.0.1:8787"],
    publicOrigin: PUBLIC_ORIGIN,
    trustedProxies: ["127.0.0.1/32", "::1/128"]
  });
  return { ...ctx, auth, started, baseUrl: started.url };
}

test("P4 public edge: 公网 origin/代配配置 fail-closed，Host/Forwarded/Origin 不可绕过", async (t) => {
  const ctx = await createPublicEdgeContext();
  t.after(async () => {
    ctx.started.server.closeAllConnections();
    await new Promise<void>((resolve) => ctx.started.server.close(() => resolve()));
    await ctx.close();
  });
  const base = ctx.baseUrl;
  const auth = ctx.auth;
  const fns = ctx.sync;
  const baseOptions = {
    mode: "production" as const,
    auth,
    fns,
    host: "127.0.0.1",
    port: 0,
    secureCookies: true,
    allowedHosts: [PUBLIC_HOST],
    allowedOrigins: [PUBLIC_ORIGIN],
    publicOrigin: PUBLIC_ORIGIN,
    trustedProxies: ["127.0.0.1/32"]
  };
  const invalidCases: Array<[string, Record<string, any>, string]> = [
    ["trusted proxy missing", { ...baseOptions, trustedProxies: undefined }, "PUBLIC_PROXY_CONFIG_INVALID"],
    ["public origin missing", { ...baseOptions, publicOrigin: undefined }, "PUBLIC_PROXY_CONFIG_INVALID"],
    ["non-https public origin", { ...baseOptions, publicOrigin: "http://wiki.example.invalid" }, "PUBLIC_ORIGIN_INSECURE"],
    ["secure cookie disabled", { ...baseOptions, secureCookies: false }, "PUBLIC_COOKIE_CONFIG_INVALID"],
    ["host allowlist missing canonical", { ...baseOptions, allowedHosts: ["localhost"] }, "PUBLIC_ORIGIN_NOT_ALLOWED"],
    ["origin allowlist missing canonical", { ...baseOptions, allowedOrigins: ["http://127.0.0.1:8787"] }, "PUBLIC_ORIGIN_NOT_ALLOWED"],
    ["public plaintext origin allowed", { ...baseOptions, allowedOrigins: [PUBLIC_ORIGIN, "http://wiki.example.invalid"] }, "PUBLIC_ORIGIN_INSECURE"],
    ["wildcard proxy", { ...baseOptions, trustedProxies: ["*"] }, "TRUSTED_PROXY_CONFIG_INVALID"],
    ["wildcard host", { ...baseOptions, allowedHosts: ["*"] }, "HOST_ALLOWLIST_INVALID"]
  ];
  for (const [label, options, code] of invalidCases) {
    await assert.rejects(
      () => startP1HttpServer(ctx.service, options),
      (error: any) => error.code === code,
      label
    );
  }

  const evilHost = await rawHttpRequest(base, "/api/health", {
    headers: edgeHeaders({ host: "evil.example" })
  });
  assert.equal(evilHost.status, 421);
  assert.match(evilHost.text, /HOST_NOT_ALLOWED/);
  const badProto = await edgeRequest(base, "/api/health", {
    headers: { "x-forwarded-proto": "http" }
  });
  assert.equal(badProto.status, 400);
  assert.equal(badProto.json.error.code, "FORWARDED_PROTO_INVALID");
  const badForwardedHost = await edgeRequest(base, "/api/health", {
    headers: { "x-forwarded-host": "evil.example" }
  });
  assert.equal(badForwardedHost.status, 421);
  assert.equal(badForwardedHost.json.error.code, "FORWARDED_HOST_INVALID");

  const loginBody = { username: "owner", password: TEST_OWNER_PASSWORD };
  const noOrigin = await edgeRequest(base, "/api/auth/login", { method: "POST", body: loginBody });
  assert.equal(noOrigin.status, 403);
  const evilOrigin = await edgeRequest(base, "/api/auth/login", {
    method: "POST",
    body: loginBody,
    headers: { origin: "https://evil.example" }
  });
  assert.equal(evilOrigin.status, 403);
  const insecureOrigin = await edgeRequest(base, "/api/auth/login", {
    method: "POST",
    body: loginBody,
    headers: { origin: "http://wiki.example.invalid" }
  });
  assert.equal(insecureOrigin.status, 403);

  const login = await edgeRequest(base, "/api/auth/login", {
    method: "POST",
    body: loginBody,
    headers: { origin: PUBLIC_ORIGIN }
  });
  assert.equal(login.status, 200, login.text);
  assert.equal(login.json.authenticated, true);
  const sessionCookie = setCookie(login.headers, "__Host-callerwiki_session");
  assert.ok(sessionCookie);
  assert.match(sessionCookie, /;\s*Secure/i);
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /SameSite=Strict/i);
  assert.match(sessionCookie, /Path=\//i);
  assert.equal(/Domain=/i.test(sessionCookie), false, "__Host cookies must not carry Domain");
  assert.equal(login.headers["strict-transport-security"]?.includes("max-age="), true);
  assert.equal(login.headers["cache-control"], "no-store");
  assert.equal(login.headers["pragma"], "no-cache");
  assert.equal(login.headers["x-content-type-options"], "nosniff");
  assert.equal(login.headers["content-security-policy"].includes("frame-ancestors 'none'"), true);
  const cookiePair = sessionCookie.split(";")[0] as string;
  const csrf = login.json.csrfToken as string;

  const session = await edgeRequest(base, "/api/auth/session", {
    headers: { cookie: cookiePair }
  });
  assert.equal(session.status, 200);
  assert.equal(session.json.authenticated, true);
  assert.equal(session.json.csrfToken, csrf);

  const noCsrf = await edgeRequest(base, "/api/fns/sync", {
    method: "POST",
    body: {},
    headers: { cookie: cookiePair, origin: PUBLIC_ORIGIN }
  });
  assert.equal(noCsrf.status, 403);
  const evilCsrfOrigin = await edgeRequest(base, "/api/fns/sync", {
    method: "POST",
    body: {},
    headers: { cookie: cookiePair, origin: "https://evil.example", "x-csrf-token": csrf }
  });
  assert.equal(evilCsrfOrigin.status, 403);
  const synced = await edgeRequest(base, "/api/fns/sync", {
    method: "POST",
    body: {},
    headers: { cookie: cookiePair, origin: PUBLIC_ORIGIN, "x-csrf-token": csrf }
  });
  assert.equal(synced.status, 200, synced.text);

  // Cookie tossing and legacy unprefixed names are not accepted in HTTPS mode.
  const tossed = await edgeRequest(base, "/api/me", {
    headers: { cookie: `${cookiePair}; __Host-callerwiki_session=forged` }
  });
  assert.equal(tossed.status, 401);
  const legacyName = await edgeRequest(base, "/api/me", {
    headers: { cookie: cookiePair.replace("__Host-callerwiki_session=", "callerwiki_session=") }
  });
  assert.equal(legacyName.status, 401);
});

test("P4 public edge: 登录限速抵抗 XFF 伪造/分布式撞库，规范 Origin 下 MCP 仍需 Bearer 与作用域", async (t) => {
  const ctx = await createPublicEdgeContext();
  t.after(async () => {
    ctx.started.server.closeAllConnections();
    await new Promise<void>((resolve) => ctx.started.server.close(() => resolve()));
    await ctx.close();
  });
  await ctx.sync.sync();
  await ctx.service.compileCandidates();
  await approveAllClean(ctx.service);
  const base = ctx.baseUrl;

  const login = await edgeRequest(base, "/api/auth/login", {
    method: "POST",
    body: { username: "owner", password: TEST_OWNER_PASSWORD },
    headers: { origin: PUBLIC_ORIGIN }
  });
  assert.equal(login.status, 200, login.text);
  const cookiePair = setCookie(login.headers, "__Host-callerwiki_session").split(";")[0] as string;
  const csrf = login.json.csrfToken as string;
  const issued = await edgeRequest(base, "/api/auth/tokens", {
    method: "POST",
    body: { label: "公网 MCP 只读", capabilities: ["knowledge:read"], dataScopes: ["team:alpha"] },
    headers: { cookie: cookiePair, origin: PUBLIC_ORIGIN, "x-csrf-token": csrf }
  });
  assert.equal(issued.status, 201, issued.text);
  const token = issued.json.token as string;

  const mcpBody = (id: number, method: string, params?: unknown) => ({
    jsonrpc: "2.0",
    id,
    method,
    ...(params === undefined ? {} : { params })
  });
  const mcpHeaders = (origin: string) => ({
    origin,
    authorization: `Bearer ${token}`,
    accept: "application/json",
    "content-type": "application/json",
    "mcp-protocol-version": "2026-07-28"
  });
  const init = await edgeRequest(base, "/mcp", {
    method: "POST",
    headers: mcpHeaders(PUBLIC_ORIGIN),
    body: mcpBody(1, "initialize", {
      protocolVersion: "2026-07-28",
      capabilities: {},
      clientInfo: { name: "synthetic-public-edge-test", version: "1.0" }
    })
  });
  assert.equal(init.status, 200, init.text);
  assert.equal(init.json.result.serverInfo.name, "callerwiki-readonly");
  const evilMcpOrigin = await edgeRequest(base, "/mcp", {
    method: "POST",
    headers: mcpHeaders("https://evil.example"),
    body: mcpBody(2, "tools/list")
  });
  assert.equal(evilMcpOrigin.status, 403);
  const cookieOnlyMcp = await edgeRequest(base, "/mcp", {
    method: "POST",
    headers: {
      origin: PUBLIC_ORIGIN,
      cookie: cookiePair,
      accept: "application/json",
      "content-type": "application/json",
      "mcp-protocol-version": "2026-07-28"
    },
    body: mcpBody(3, "tools/list")
  });
  assert.equal(cookieOnlyMcp.status, 401);
  const scopedSearch = await edgeRequest(base, "/mcp", {
    method: "POST",
    headers: mcpHeaders(PUBLIC_ORIGIN),
    body: mcpBody(4, "tools/call", {
      name: "search_knowledge",
      arguments: { query: "默认端口" }
    })
  });
  assert.equal(scopedSearch.status, 200, scopedSearch.text);
  assert.notEqual(scopedSearch.json.result.isError, true);
  assert.ok(scopedSearch.json.result.content[0].text.includes("aurora.gateway.default-port"));

  // Twenty failures for different accounts from the same right-most client
  // block that client, even when the left-most spoofed XFF entry changes.
  for (let index = 0; index < 20; index += 1) {
    const failed = await edgeRequest(base, "/api/auth/login", {
      method: "POST",
      body: { username: `xff-client-${index}`, password: "synthetic-wrong-password" },
      headers: {
        origin: PUBLIC_ORIGIN,
        "x-forwarded-for": `198.51.100.${index}, 203.0.113.50`
      }
    });
    assert.equal(failed.status, 401, `attempt ${index}: ${failed.text}`);
    assert.equal(failed.json.error.code, "AUTH_INVALID_CREDENTIALS");
  }
  const clientLimited = await edgeRequest(base, "/api/auth/login", {
    method: "POST",
    body: { username: "xff-client-final", password: "synthetic-wrong-password" },
    headers: {
      origin: PUBLIC_ORIGIN,
      "x-forwarded-for": "198.51.100.200, 203.0.113.50"
    }
  });
  assert.equal(clientLimited.status, 429);
  assert.equal(clientLimited.json.error.code, "AUTH_RATE_LIMITED");
  assert.ok(Number(clientLimited.headers["retry-after"]) >= 1);
  const otherClient = await edgeRequest(base, "/api/auth/login", {
    method: "POST",
    body: { username: "xff-client-other", password: "synthetic-wrong-password" },
    headers: { origin: PUBLIC_ORIGIN, "x-forwarded-for": "203.0.113.51" }
  });
  assert.equal(otherClient.status, 401, "an unrelated client must not inherit the blocked client bucket");

  // Same account from five distinct clients: per-account budget still blocks.
  for (let index = 0; index < 5; index += 1) {
    const failed = await edgeRequest(base, "/api/auth/login", {
      method: "POST",
      body: { username: "edge-distributed-ghost", password: "synthetic-wrong-password" },
      headers: { origin: PUBLIC_ORIGIN, "x-forwarded-for": `203.0.113.${100 + index}` }
    });
    assert.equal(failed.status, 401);
  }
  const accountLimited = await edgeRequest(base, "/api/auth/login", {
    method: "POST",
    body: { username: "edge-distributed-ghost", password: "synthetic-wrong-password" },
    headers: { origin: PUBLIC_ORIGIN, "x-forwarded-for": "203.0.113.199" }
  });
  assert.equal(accountLimited.status, 429);
  assert.equal(accountLimited.json.error.code, "AUTH_RATE_LIMITED");
  assert.ok(Number(accountLimited.headers["retry-after"]) >= 1);
});
