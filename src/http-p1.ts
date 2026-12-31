import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  AUTH_CAPABILITIES,
  AuthService,
  MFA_COOKIE,
  SESSION_COOKIE,
  type AuthCapability,
  type AuthContext
} from "./auth.ts";
import { ForbiddenError, NotFoundError, RateLimitError, CallerWikiError, ValidationError, toErrorPayload } from "./errors.ts";
import { FolderManager } from "./folders.ts";
import type { FnsSyncCoordinator } from "./fns-sync.ts";
import {
  TrustedProxySet,
  assertAllowedHost,
  assertSafeForwardedHeaders,
  assertSafeRequestFraming,
  canonicalOriginForRequest,
  enforceRequestOrigin,
  parseAllowedHosts,
  parseAllowedOrigins,
  parsePublicOrigin,
  readCookieValue,
  resolveClientAddress,
  secureCookieName
} from "./http-security.ts";
import { mcpCapabilityCatalog } from "./mcp-caller.ts";
import { handleMcpHttpRequest } from "./mcp-http.ts";
import { renderMarkdown } from "./markdown.ts";
import { DEMO_PRINCIPALS, getDemoPrincipal } from "./principals.ts";
import { AttemptLimiter } from "./rate-limit.ts";
import { safeErrorLog } from "./redact.ts";
import { buildGraph, parseGraphRequest, resolveGraphLimits } from "./graph.ts";
import type { AttachmentBlob, HumanDocument, CallerWikiService } from "./service.ts";
import type { AppliesTo, Principal, SourceSnapshot } from "./types.ts";
import { APP_CSS, APP_JS, GRAPH_CSS, GRAPH_JS, GRAPH_WORKER_JS, VERIFY_CSS, VERIFY_JS } from "./web-assets.ts";
import { renderAppShell, renderViewportProofShell } from "./web-ui-p1.ts";
import { assertLoopbackHost } from "./http-server.ts";
import { listenOnAllowedPort } from "./ephemeral-port.ts";
import { AtomicCompileCoordinator } from "./atomic-compiler.ts";
import { CALLERWIKI_SERVICE_NAME, CALLERWIKI_VERSION } from "./version.ts";
import { buildWikiLinkIndex, parseWikiLinks, resolveWikiTarget } from "./wiki-links.ts";

const MAX_BODY_BYTES = 1_048_576;
const MAX_URL_LENGTH = 2_048;
const PREVIEW_TEXT_LIMIT = 64 * 1024;

export type P1Mode = "production" | "demo";

export interface P1HttpOptions {
  mode: P1Mode;
  auth?: AuthService;
  fns?: FnsSyncCoordinator;
  compiler?: AtomicCompileCoordinator;
  allowedHosts?: string[];
  allowedOrigins?: string[];
  secureCookies?: boolean;
  allowNonLoopback?: boolean;
  /**
   * Raw comma-separated IP/CIDR list from CALLERWIKI_TRUSTED_PROXIES. Forwarding
   * headers are consulted only for peers in this set; parsing is fail-closed.
   */
  trustedProxies?: string | readonly string[];
  /**
   * Explicit canonical HTTPS origin from CALLERWIKI_PUBLIC_ORIGIN. When present,
   * Host/Origin/CSRF/cookie policy is anchored to this value, not to
   * request-controlled headers.
   */
  publicOrigin?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function decodeSegments(pathname: string): string[] {
  const raw = pathname.split("/").slice(1);
  try {
    return raw.map((segment) => decodeURIComponent(segment));
  } catch {
    throw new ValidationError("URL 路径编码无效");
  }
}

function parseAppliesTo(url: URL): AppliesTo | undefined {
  const result: AppliesTo = {};
  for (const [key, value] of url.searchParams.entries()) {
    if (key.startsWith("filter.") && value.trim() !== "") {
      result[key.slice("filter.".length)] = value.trim();
    }
  }
  if (url.searchParams.has("appliesTo")) {
    const raw = url.searchParams.get("appliesTo") ?? "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ValidationError("appliesTo 参数必须是 JSON 对象");
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ValidationError("appliesTo 参数必须是 JSON 对象");
    }
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value !== "string") {
        throw new ValidationError("appliesTo 参数的值必须为字符串");
      }
      result[key] = value;
    }
  }
  return Object.keys(result).length === 0 ? undefined : result;
}

function isSessionMutation(method: string): boolean {
  return method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
}

function methodNotAllowed(response: http.ServerResponse, allow: string): never {
  response.setHeader("allow", allow);
  throw new CallerWikiError("METHOD_NOT_ALLOWED", "该接口不支持此请求方法", 405);
}

function demoCapabilities(id: string): AuthCapability[] {
  if (id === "admin-reviewer") {
    return [
      "knowledge:read",
      "docs:read",
      "docs:write",
      "files:read",
      "review:write"
    ];
  }
  return ["knowledge:read", "docs:read", "docs:write", "files:read"];
}

function demoAuthContext(id: string): AuthContext | null {
  const principal = getDemoPrincipal(id);
  if (!principal) {
    return null;
  }
  return {
    kind: "demo",
    principal,
    capabilities: new Set(demoCapabilities(id)),
    user: {
      id: principal.id,
      username: principal.id,
      displayName: `${principal.id}（虚构演示身份）`,
      role: id === "admin-reviewer" ? "owner" : "member",
      scopes: [...principal.scopes],
      disabled: false,
      createdAt: "2026-01-01T00:00:00.000Z"
    },
    token: null,
    csrfToken: null,
    sessionId: null
  };
}

function publicContext(context: AuthContext): Record<string, unknown> {
  return {
    authenticated: true,
    kind: context.kind,
    principal: context.principal,
    capabilities: [...context.capabilities].sort(),
    csrfToken: context.csrfToken,
    user: context.user,
    token: context.token
  };
}

function attachmentPreview(blob: AttachmentBlob): Record<string, unknown> {
  const base = {
    name: blob.name,
    sha256: blob.sha256,
    mime: blob.mime,
    size: blob.size
  };
  if (blob.mime === "text/plain" || blob.mime === "text/csv" || blob.mime === "image/svg+xml") {
    const text = Buffer.from(blob.base64, "base64").toString("utf8");
    return {
      ...base,
      kind: "text",
      text: text.slice(0, PREVIEW_TEXT_LIMIT),
      truncated: text.length > PREVIEW_TEXT_LIMIT,
      ...(blob.mime === "image/svg+xml"
        ? { notice: "SVG 仅作为文本预览，不执行脚本、样式或外部资源。" }
        : {})
    };
  }
  if (blob.mime === "image/png" || blob.mime === "image/jpeg" || blob.mime === "image/webp") {
    return {
      ...base,
      kind: "image",
      dataUrl: `data:${blob.mime};base64,${blob.base64}`
    };
  }
  throw new CallerWikiError("ATTACHMENT_PREVIEW_UNSUPPORTED", "该附件 MIME 不允许在网页预览", 415);
}

export function createP1HttpServer(service: CallerWikiService, options: P1HttpOptions): http.Server {
  const mode = options.mode;
  const auth = options.auth;
  const fns = options.fns;
  const compiler = options.compiler ?? new AtomicCompileCoordinator(service, null, [], { mode });
  if (mode === "production" && !auth) {
    throw new CallerWikiError("AUTH_NOT_CONFIGURED", "生产 HTTP 服务缺少认证配置，拒绝启动", 503);
  }
  if (mode === "production" && !fns) {
    throw new CallerWikiError("FNS_NOT_CONFIGURED", "生产 HTTP 服务缺少唯一 FNS 权威来源，拒绝降级为第二可写数据源", 503);
  }

  const trustedProxies = TrustedProxySet.parse(options.trustedProxies);
  const publicOrigin = options.publicOrigin ? parsePublicOrigin(options.publicOrigin) : null;
  const hostPolicy = parseAllowedHosts(options.allowedHosts);
  const allowedOrigins = parseAllowedOrigins(options.allowedOrigins, { publicHttps: Boolean(publicOrigin) });
  if (publicOrigin) {
    if (trustedProxies.size === 0) {
      throw new CallerWikiError(
        "PUBLIC_PROXY_CONFIG_INVALID",
        "公网 origin 必须显式配置可信反代 IP/CIDR（CALLERWIKI_TRUSTED_PROXIES）",
        503
      );
    }
    if (options.secureCookies !== true) {
      throw new CallerWikiError("PUBLIC_COOKIE_CONFIG_INVALID", "公网 HTTPS origin 必须启用安全 Cookie（CALLERWIKI_SECURE_COOKIES=1）", 503);
    }
    if (!hostPolicy.hostnames.has(publicOrigin.hostname)) {
      throw new CallerWikiError("PUBLIC_ORIGIN_NOT_ALLOWED", "CALLERWIKI_ALLOWED_HOSTS 必须显式包含规范公网 Host", 503);
    }
    if (!allowedOrigins.has(publicOrigin.origin)) {
      throw new CallerWikiError("PUBLIC_ORIGIN_NOT_ALLOWED", "CALLERWIKI_ALLOWED_ORIGINS 必须显式包含规范公网 Origin", 503);
    }
  } else if (trustedProxies.size > 0) {
    throw new CallerWikiError(
      "PUBLIC_PROXY_CONFIG_INVALID",
      "配置 CALLERWIKI_TRUSTED_PROXIES 时也必须配置 CALLERWIKI_PUBLIC_ORIGIN，不能只信任转发头而不锚定 HTTPS 来源",
      503
    );
  }
  const secureCookies = publicOrigin ? true : options.secureCookies === true;
  const sessionCookieName = secureCookieName(secureCookies, SESSION_COOKIE);
  const mfaCookieName = secureCookieName(secureCookies, MFA_COOKIE);
  const requestLimiter = new AttemptLimiter({ maxEntries: 20_000, clearOnSuccess: false });
  const graphLimits = resolveGraphLimits(process.env);

  const securityHeaders = (contentType: string): Record<string, string> => {
    const headers: Record<string, string> = {
      "content-type": contentType,
      "cache-control": "no-store",
      pragma: "no-cache",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
      "x-permitted-cross-domain-policies": "none",
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-resource-policy": "same-origin",
      "origin-agent-cluster": "?1",
      "content-security-policy":
        "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    };
    if (secureCookies) {
      headers["strict-transport-security"] = "max-age=31536000; includeSubDomains";
    }
    return headers;
  };

  const sendJson = (
    response: http.ServerResponse,
    status: number,
    payload: unknown,
    extra: Record<string, string | string[]> = {},
    pretty = true
  ): void => {
    const body = JSON.stringify(payload, null, pretty ? 2 : undefined);
    response.writeHead(status, {
      ...securityHeaders("application/json; charset=utf-8"),
      "content-length": Buffer.byteLength(body),
      ...extra
    });
    response.end(body);
  };

  const sendHtml = (response: http.ServerResponse, status: number, html: string): void => {
    // Demo-only same-origin framing permits the viewport proof harness. Production keeps
    // clickjacking protection at DENY / frame-ancestors 'none'.
    const frameAncestors = mode === "demo" ? "'self'" : "'none'";
    const contentSecurityPolicy = `default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors ${frameAncestors}; form-action 'self'`;
    response.writeHead(status, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      pragma: "no-cache",
      "x-content-type-options": "nosniff",
      "x-frame-options": mode === "demo" ? "SAMEORIGIN" : "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
      "x-permitted-cross-domain-policies": "none",
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-resource-policy": "same-origin",
      "content-security-policy": contentSecurityPolicy,
      ...(secureCookies ? { "strict-transport-security": "max-age=31536000; includeSubDomains" } : {})
    });
    response.end(html);
  };

  const sendAsset = (response: http.ServerResponse, contentType: string, text: string): void => {
    const headers: Record<string, string> = { ...securityHeaders(contentType), "cache-control": "no-store" };
    delete headers["content-security-policy"];
    response.writeHead(200, { ...headers, "content-length": Buffer.byteLength(text) });
    response.end(text);
  };

  const readJsonBody = async (request: http.IncomingMessage): Promise<Record<string, unknown>> => {
    const rawContentType = request.headers["content-type"];
    const contentType =
      typeof rawContentType === "string" ? rawContentType.split(";")[0]!.trim().toLowerCase() : "";
    if (
      isSessionMutation(request.method ?? "GET") &&
      (contentType !== "application/json" || (typeof rawContentType === "string" && rawContentType.includes(",")))
    ) {
      throw new CallerWikiError("UNSUPPORTED_MEDIA_TYPE", "请求必须使用 application/json", 415);
    }
    assertSafeRequestFraming(request, MAX_BODY_BYTES);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > MAX_BODY_BYTES) {
        throw new CallerWikiError("PAYLOAD_TOO_LARGE", "请求体超过 1 MiB 限制", 413);
      }
      chunks.push(buffer);
    }
    if (total === 0) {
      return {};
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new ValidationError("请求体必须是合法 JSON");
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ValidationError("请求体必须是 JSON 对象");
    }
    return parsed as Record<string, unknown>;
  };

  const authenticate = async (request: http.IncomingMessage): Promise<AuthContext> => {
    if (mode === "demo") {
      const raw = request.headers["x-demo-principal"];
      const id = Array.isArray(raw) ? raw[0] : raw;
      const context = id ? demoAuthContext(id) : null;
      if (!context) {
        throw new CallerWikiError("UNAUTHENTICATED", "演示模式需要明确的 loopback 虚构身份头", 401);
      }
      return context;
    }
    // Production must never accept the synthetic demo header as an alternate identity.
    if (request.headers["x-demo-principal"] !== undefined) {
      throw new CallerWikiError("UNAUTHENTICATED", "生产模式不接受 x-demo-principal", 401);
    }
    const authorization = request.headers.authorization;
    if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
      const token = authorization.slice("Bearer ".length).trim();
      const context = await auth!.authenticateBearer(token);
      if (!context) {
        throw new CallerWikiError("UNAUTHENTICATED", "Bearer token 无效、已撤销或其账户已停用", 401);
      }
      return context;
    }
    const session = readCookieValue(request.headers.cookie, sessionCookieName);
    const context = session ? await auth!.authenticateSession(session) : null;
    if (!context) {
      throw new CallerWikiError("UNAUTHENTICATED", "需要有效的本地会话或只读 API token", 401);
    }
    return context;
  };

  const tryAuthenticate = async (request: http.IncomingMessage): Promise<AuthContext | null> => {
    try {
      return await authenticate(request);
    } catch (error) {
      if (error instanceof CallerWikiError && error.httpStatus === 401) {
        return null;
      }
      throw error;
    }
  };

  const requireCapability = (context: AuthContext, capability: AuthCapability): void => {
    if (!context.capabilities.has(capability)) {
      throw new ForbiddenError(`当前主体缺少权限：${capability}`);
    }
  };

  const requireHuman = (context: AuthContext, capability: AuthCapability): void => {
    requireCapability(context, capability);
    // A knowledge-only token gets 403 here because it lacks docs:read/files:read.
    // A separately issued token with explicit human-source read scopes is allowed.
  };

  const enforceOrigin = (request: http.IncomingMessage, context: AuthContext): void => {
    if (!isSessionMutation(request.method ?? "GET") || mode === "demo") {
      return;
    }
    enforceRequestOrigin(request, {
      canonicalOrigin: canonicalOriginForRequest(request, publicOrigin),
      allowedOrigins,
      // Session mutations are CSRF-sensitive and must carry a browser Origin
      // (or same-origin Referer). Bearer/token clients are not ambient-auth and
      // remain usable without Origin, but any Origin they send is still checked.
      requireOrigin: context.kind === "session"
    });
  };

  const enforceMutation = (request: http.IncomingMessage, context: AuthContext): void => {
    if (!isSessionMutation(request.method ?? "GET")) {
      return;
    }
    enforceOrigin(request, context);
    if (context.kind === "session" && auth) {
      const header = request.headers["x-csrf-token"];
      auth.verifyCsrf(context, Array.isArray(header) ? header[0] : header);
    }
  };

  const auditRate = (request: http.IncomingMessage, response: http.ServerResponse): void => {
    const client = resolveClientAddress(request, trustedProxies);
    const lease = requestLimiter.begin(`request:${client}`, {
      maxFailures: 900,
      windowMs: 60_000,
      blockMs: 60_000
    });
    if (!lease.allowed) {
      response.setHeader("retry-after", String(lease.retryAfterSeconds));
      throw new RateLimitError("RATE_LIMITED", "请求过于频繁", lease.retryAfterSeconds);
    }
    lease.finish(false);
  };

  const checkHost = (request: http.IncomingMessage): void => {
    if (mode !== "production") {
      return;
    }
    const scheme: "http" | "https" = publicOrigin
      ? "https"
      : (request.socket as { encrypted?: boolean }).encrypted === true
        ? "https"
        : "http";
    assertAllowedHost(request, hostPolicy, scheme);
    assertSafeForwardedHeaders(request, trustedProxies, publicOrigin);
  };

  const allAccessibleSummaries = async (principal: Principal) => service.listDocs(principal);
  const folderManager = fns ? new FolderManager(service, fns) : null;
  const requireFolders = (): FolderManager => {
    if (!folderManager) {
      throw new CallerWikiError("FNS_NOT_CONFIGURED", "当前未配置 FNS 文件夹来源", 503);
    }
    return folderManager;
  };

  const renderView = async (
    principal: Principal,
    doc: HumanDocument,
    allDocsOverride?: Awaited<ReturnType<CallerWikiService["listDocs"]>>
  ): Promise<Record<string, unknown>> => {
    const allDocs = allDocsOverride ?? (await allAccessibleSummaries(principal));
    const wikiLinkIndex = buildWikiLinkIndex(allDocs);
    const resolveWikiLink = (target: string): { docId: string; title: string } | null =>
      resolveWikiTarget(wikiLinkIndex, target);
    const rendered = renderMarkdown(doc.content, {
      resolveWikiLink,
      attachments: doc.attachments
    });
    const backlinks: Array<{ docId: string; title: string }> = [];
    const outlinks: Array<{ docId: string; title: string }> = [];
    const seenOut = new Set<string>();
    for (const link of parseWikiLinks(doc.content)) {
      const resolved = resolveWikiLink(link.target);
      if (resolved && !seenOut.has(resolved.docId)) {
        seenOut.add(resolved.docId);
        outlinks.push(resolved);
      }
    }
    for (const other of allDocs) {
      if (other.docId === doc.docId) {
        continue;
      }
      const full = await service.getDoc(principal, other.docId).catch(() => null);
      if (!full) {
        continue;
      }
      for (const link of parseWikiLinks(full.content)) {
        if (resolveWikiLink(link.target)?.docId === doc.docId) {
          backlinks.push({ docId: other.docId, title: other.title });
          break;
        }
      }
    }
    const attachments = await service.listDocAttachments(principal, doc.docId);
    return {
      ...doc,
      html: rendered.html,
      toc: rendered.toc,
      attachments,
      backlinks: backlinks.sort((left, right) => left.title.localeCompare(right.title)),
      outlinks: outlinks.sort((left, right) => left.title.localeCompare(right.title)),
      sourceMode: "fns"
    };
  };

  const handle = async (request: http.IncomingMessage, response: http.ServerResponse): Promise<void> => {
    if ((request.url ?? "/").length > MAX_URL_LENGTH) {
      throw new CallerWikiError("URL_TOO_LONG", "请求 URL 超过 2048 字符限制", 414);
    }
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const method = request.method ?? "GET";
    const segments = decodeSegments(url.pathname);
    checkHost(request);
    auditRate(request, response);

    if (url.pathname === "/mcp") {
      await handleMcpHttpRequest(request, response, {
        service,
        auth: auth ?? null,
        fns: fns ?? null,
        allowedOrigins: [...allowedOrigins],
        canonicalOrigin: canonicalOriginForRequest(request, publicOrigin)
      });
      return;
    }
    assertSafeRequestFraming(request, MAX_BODY_BYTES);

    if (method === "GET" && url.pathname === "/") {
      sendHtml(response, 200, renderAppShell(mode));
      return;
    }
    if (method === "GET" && url.pathname === "/assets/app.css") {
      sendAsset(response, "text/css; charset=utf-8", APP_CSS);
      return;
    }
    if (method === "GET" && url.pathname === "/assets/app.js") {
      sendAsset(response, "text/javascript; charset=utf-8", APP_JS);
      return;
    }
    if (method === "GET" && url.pathname === "/assets/graph.css") {
      sendAsset(response, "text/css; charset=utf-8", GRAPH_CSS);
      return;
    }
    if (method === "GET" && url.pathname === "/assets/graph.js") {
      sendAsset(response, "text/javascript; charset=utf-8", GRAPH_JS);
      return;
    }
    if (method === "GET" && url.pathname === "/assets/graph-worker.js") {
      sendAsset(response, "text/javascript; charset=utf-8", GRAPH_WORKER_JS);
      return;
    }
    if (mode === "demo" && method === "GET" && url.pathname === "/__p1_proof") {
      sendHtml(response, 200, renderViewportProofShell());
      return;
    }
    if (mode === "demo" && method === "GET" && url.pathname === "/assets/verify.js") {
      sendAsset(response, "text/javascript; charset=utf-8", VERIFY_JS);
      return;
    }
    if (mode === "demo" && method === "GET" && url.pathname === "/assets/verify.css") {
      sendAsset(response, "text/css; charset=utf-8", VERIFY_CSS);
      return;
    }
    if (method === "GET" && url.pathname === "/api/health/live") {
      // Liveness must stay independent from FNS/provider/network state so a
      // transient dependency failure does not cause a restart loop.
      sendJson(response, 200, {
        status: "ok",
        service: CALLERWIKI_SERVICE_NAME,
        version: CALLERWIKI_VERSION,
        mode
      });
      return;
    }
    if (method === "GET" && url.pathname === "/api/health/ready") {
      // Readiness is deliberately unauthenticated but reveals only fixed
      // booleans and local sync state. It never calls FNS, returns errors, or
      // includes tokens, URLs, owner names, or source content.
      let authConfigured = mode === "demo";
      if (mode === "production" && auth) {
        try {
          authConfigured = await auth.isConfigured();
        } catch {
          authConfigured = false;
        }
      }
      let fnsSyncState: "not-configured" | "never" | "syncing" | "ok" | "error" = fns ? "never" : "not-configured";
      let fnsLastSuccessAt: string | null = null;
      if (fns) {
        try {
          const syncStatus = await fns.getStatus();
          fnsSyncState = syncStatus.state;
          fnsLastSuccessAt = syncStatus.lastSuccessAt;
        } catch {
          fnsSyncState = "error";
        }
      }
      const ready =
        mode === "demo" ||
        (authConfigured && Boolean(fns) && fnsSyncState === "ok");
      sendJson(response, ready ? 200 : 503, {
        status: ready ? "ready" : "not_ready",
        ready,
        service: CALLERWIKI_SERVICE_NAME,
        version: CALLERWIKI_VERSION,
        mode,
        checks: {
          authConfigured,
          fnsConfigured: Boolean(fns),
          fnsSyncState,
          fnsLastSuccessAt
        }
      });
      return;
    }
    if (method === "GET" && url.pathname === "/api/health") {
      const compilerInfo = compiler.publicInfo;
      sendJson(response, 200, {
        status: "ok",
        service: CALLERWIKI_SERVICE_NAME,
        version: CALLERWIKI_VERSION,
        mode,
        simulatedCompiler: !compilerInfo.available && mode === "demo",
        llmUsed: compilerInfo.available,
        compilerMode: compilerInfo.mode,
        compilerEngine: compilerInfo.engine,
        compilerProvider: compilerInfo.provider,
        compilerModel: compilerInfo.model,
        compilerUpstreamVersion: compilerInfo.upstreamVersion,
        authFailClosed: mode === "production",
        fnsConfigured: Boolean(fns),
        liveEndpoint: "/api/health/live",
        readyEndpoint: "/api/health/ready",
        callerModelWorkflow: {
          available: true,
          transport: "streamable-http",
          path: "/mcp",
          serverModelRequired: false,
          serverModelAvailable: compilerInfo.available
        }
      });
      return;
    }
    if (method === "GET" && url.pathname === "/api/auth/session") {
      if (mode === "demo") {
        const context = await tryAuthenticate(request);
        sendJson(response, 200, {
          mode,
          ...(context
            ? { ...publicContext(context), demo: true, demoPrincipals: Object.keys(DEMO_PRINCIPALS) }
            : { authenticated: false, demo: true, demoPrincipals: Object.keys(DEMO_PRINCIPALS) })
        });
      } else {
        const context = await tryAuthenticate(request);
        sendJson(response, 200, {
          mode,
          ...(context ? publicContext(context) : { authenticated: false })
        });
      }
      return;
    }
    if (method === "POST" && url.pathname === "/api/auth/login") {
      if (mode === "demo") {
        throw new CallerWikiError("DEMO_MODE_ONLY", "演示模式使用 loopback 虚构身份，不使用本地密码登录", 400);
      }
      enforceRequestOrigin(request, {
        canonicalOrigin: canonicalOriginForRequest(request, publicOrigin),
        allowedOrigins,
        requireOrigin: true
      });
      const body = await readJsonBody(request);
      if (typeof body.username !== "string" || typeof body.password !== "string") {
        throw new ValidationError("登录需要 username 与 password 字符串");
      }
      const result = await auth!.login(
        body.username,
        body.password,
        resolveClientAddress(request, trustedProxies)
      );
      if (result.mfaRequired) {
        const mfaCookie = `${mfaCookieName}=${result.challengeToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${result.expiresInSeconds}; Priority=High${
          secureCookies ? "; Secure" : ""
        }`;
        sendJson(
          response,
          200,
          { mode, mfaRequired: true, expiresInSeconds: result.expiresInSeconds },
          { "set-cookie": mfaCookie }
        );
        return;
      }
      const cookie = `${sessionCookieName}=${result.sessionToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${result.maxAgeSeconds}; Priority=High${
        secureCookies ? "; Secure" : ""
      }`;
      sendJson(
        response,
        200,
        {
          mode,
          ...publicContext(result.context)
        },
        { "set-cookie": cookie }
      );
      return;
    }
    if (method === "POST" && url.pathname === "/api/auth/mfa/verify") {
      if (mode === "demo") {
        throw new CallerWikiError("DEMO_MODE_ONLY", "演示模式不使用本地登录或 MFA", 400);
      }
      enforceRequestOrigin(request, {
        canonicalOrigin: canonicalOriginForRequest(request, publicOrigin),
        allowedOrigins,
        requireOrigin: true
      });
      const body = await readJsonBody(request);
      const hasCode = typeof body.code === "string" && body.code.length > 0;
      const hasRecovery = typeof body.recoveryCode === "string" && body.recoveryCode.length > 0;
      if (hasCode === hasRecovery) {
        throw new ValidationError("MFA 验证需要且只能提供 code 或 recoveryCode 之一");
      }
      const challengeToken = readCookieValue(request.headers.cookie, mfaCookieName);
      if (!challengeToken) {
        throw new CallerWikiError("MFA_CHALLENGE_INVALID", "MFA 登录挑战无效或已过期，请重新登录", 401);
      }
      const result = await auth!.verifyMfaChallenge(
        challengeToken,
        hasRecovery
          ? { recoveryCode: body.recoveryCode as string }
          : { code: body.code as string },
        resolveClientAddress(request, trustedProxies)
      );
      const sessionCookie = `${sessionCookieName}=${result.sessionToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${result.maxAgeSeconds}; Priority=High${
        secureCookies ? "; Secure" : ""
      }`;
      const clearMfaCookie = `${mfaCookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Priority=High${
        secureCookies ? "; Secure" : ""
      }`;
      sendJson(
        response,
        200,
        { mode, ...publicContext(result.context) },
        { "set-cookie": [sessionCookie, clearMfaCookie] }
      );
      return;
    }

    if (segments[0] !== "api") {
      throw new NotFoundError("页面不存在");
    }
    const context = await authenticate(request);
    enforceMutation(request, context);

    if (segments[1] === "graph" && method === "GET" && segments.length === 2) {
      const parameters = parseGraphRequest(url.searchParams, graphLimits);
      requireCapability(context, parameters.scope === "knowledge" ? "knowledge:read" : "docs:read");
      sendJson(
        response,
        200,
        await buildGraph(
          service,
          context.principal,
          parameters,
          { docsRead: context.capabilities.has("docs:read") },
          graphLimits
        ),
        {},
        false
      );
      return;
    }

    if (segments[1] === "auth" && segments[2] === "mfa") {
      if (mode === "demo") {
        throw new ForbiddenError("演示模式不提供真实 MFA");
      }
      if (method === "GET" && segments.length === 4 && segments[3] === "status") {
        sendJson(response, 200, await auth!.getMfaStatus(context));
        return;
      }
      if (method === "POST" && segments.length === 5 && segments[3] === "totp" && segments[4] === "begin") {
        const body = await readJsonBody(request);
        if (typeof body.password !== "string") {
          throw new ValidationError("开始 TOTP 注册需要当前 password 字符串");
        }
        sendJson(
          response,
          200,
          await auth!.beginTotpEnrollment(
            context,
            body.password,
            resolveClientAddress(request, trustedProxies)
          )
        );
        return;
      }
      if (method === "POST" && segments.length === 5 && segments[3] === "totp" && segments[4] === "confirm") {
        const body = await readJsonBody(request);
        if (typeof body.code !== "string") {
          throw new ValidationError("确认 TOTP 注册需要 code 字符串");
        }
        sendJson(
          response,
          200,
          await auth!.confirmTotpEnrollment(
            context,
            body.code,
            resolveClientAddress(request, trustedProxies)
          )
        );
        return;
      }
      if (method === "POST" && segments.length === 4 && segments[3] === "disable") {
        const body = await readJsonBody(request);
        if (typeof body.password !== "string") {
          throw new ValidationError("停用 MFA 需要当前 password 字符串");
        }
        sendJson(
          response,
          200,
          await auth!.disableMfa(
            context,
            {
              password: body.password,
              code: typeof body.code === "string" ? body.code : undefined,
              recoveryCode: typeof body.recoveryCode === "string" ? body.recoveryCode : undefined
            },
            resolveClientAddress(request, trustedProxies)
          )
        );
        return;
      }
      if (
        method === "POST" &&
        segments.length === 5 &&
        segments[3] === "recovery" &&
        segments[4] === "regenerate"
      ) {
        const body = await readJsonBody(request);
        if (typeof body.password !== "string" || typeof body.code !== "string") {
          throw new ValidationError("重新生成恢复码需要 password 与 code 字符串");
        }
        sendJson(
          response,
          200,
          await auth!.regenerateRecoveryCodes(
            context,
            { password: body.password, code: body.code },
            resolveClientAddress(request, trustedProxies)
          )
        );
        return;
      }
    }

    if (method === "POST" && url.pathname === "/api/auth/password/change") {
      if (mode === "demo" || !auth) {
        throw new ForbiddenError("演示模式不提供真实密码修改");
      }
      const body = await readJsonBody(request);
      if (typeof body.currentPassword !== "string" || typeof body.newPassword !== "string") {
        throw new ValidationError("修改密码需要 currentPassword 与 newPassword 字符串");
      }
      if (body.code !== undefined && typeof body.code !== "string") {
        throw new ValidationError("TOTP code 必须为字符串");
      }
      if (body.recoveryCode !== undefined && typeof body.recoveryCode !== "string") {
        throw new ValidationError("recoveryCode 必须为字符串");
      }
      const result = await auth!.changePassword(
        context,
        {
          currentPassword: body.currentPassword,
          newPassword: body.newPassword,
          code: typeof body.code === "string" ? body.code : undefined,
          recoveryCode: typeof body.recoveryCode === "string" ? body.recoveryCode : undefined
        },
        resolveClientAddress(request, trustedProxies)
      );
      const clearSessionCookie = `${sessionCookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Priority=High${
        secureCookies ? "; Secure" : ""
      }`;
      const clearMfaCookie = `${mfaCookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Priority=High${
        secureCookies ? "; Secure" : ""
      }`;
      sendJson(response, 200, result, {
        "set-cookie": [clearSessionCookie, clearMfaCookie]
      });
      return;
    }

    if (method === "POST" && url.pathname === "/api/auth/logout") {
      requireCapability(context, "knowledge:read");
      if (context.kind === "session") {
        const session = readCookieValue(request.headers.cookie, sessionCookieName);
        if (session) {
          await auth!.revokeSession(session);
        }
      }
      sendJson(
        response,
        200,
        { ok: true },
        {
          "set-cookie": `${sessionCookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Priority=High${
            secureCookies ? "; Secure" : ""
          }`
        }
      );
      return;
    }

    if (method === "GET" && segments.length === 2 && segments[1] === "me") {
      sendJson(response, 200, publicContext(context));
      return;
    }

    if (method === "GET" && segments.length === 3 && segments[1] === "mcp" && segments[2] === "info") {
      sendJson(response, 200, mcpCapabilityCatalog());
      return;
    }

    if (segments[1] === "auth" && segments[2] === "users") {
      if (mode === "demo") {
        throw new ForbiddenError("演示模式不提供真实用户管理");
      }
      requireCapability(context, "owner:manage");
      if (method === "GET" && segments.length === 3) {
        sendJson(response, 200, await auth!.listUsers(context));
        return;
      }
      if (method === "POST" && segments.length === 3) {
        const body = await readJsonBody(request);
        if (typeof body.username !== "string" || typeof body.password !== "string") {
          throw new ValidationError("创建账户需要 username 与 password");
        }
        sendJson(
          response,
          201,
          await auth!.createUser(context, {
            username: body.username,
            displayName: typeof body.displayName === "string" ? body.displayName : undefined,
            password: body.password,
            dataScopes: Array.isArray(body.dataScopes) ? body.dataScopes.map(String) : [],
            capabilities: Array.isArray(body.capabilities) ? body.capabilities.map(String) : []
          })
        );
        return;
      }
      if (method === "POST" && segments.length === 5 && segments[4] === "disable") {
        const body = await readJsonBody(request);
        if (typeof body.disabled !== "boolean") {
          throw new ValidationError("需要 disabled(boolean)");
        }
        sendJson(response, 200, await auth!.setUserDisabled(context, segments[3] as string, body.disabled));
        return;
      }
    }

    if (segments[1] === "auth" && segments[2] === "tokens") {
      if (mode === "demo") {
        throw new ForbiddenError("演示模式不提供真实 API token 管理");
      }
      requireCapability(context, "owner:manage");
      if (method === "GET" && segments.length === 3) {
        sendJson(response, 200, await auth!.listApiTokens(context));
        return;
      }
      if (method === "POST" && segments.length === 3) {
        const body = await readJsonBody(request);
        if (typeof body.label !== "string" || !Array.isArray(body.capabilities) || !Array.isArray(body.dataScopes)) {
          throw new ValidationError("需要 label、capabilities、dataScopes");
        }
        sendJson(
          response,
          201,
          await auth!.issueApiToken(context, {
            label: body.label,
            capabilities: body.capabilities.map(String),
            dataScopes: body.dataScopes.map(String)
          })
        );
        return;
      }
      if (method === "POST" && segments.length === 4 && segments[3] === "revoke") {
        const body = await readJsonBody(request);
        if (typeof body.id !== "string") {
          throw new ValidationError("需要 id(string)");
        }
        sendJson(response, 200, await auth!.revokeApiToken(context, body.id));
        return;
      }
    }

    if (segments[1] === "fns") {
      if (segments[2] === "status" && method === "GET" && segments.length === 3) {
        if (!fns) {
          throw new CallerWikiError("FNS_NOT_CONFIGURED", "当前未配置 FNS 来源", 503);
        }
        sendJson(response, 200, await fns.getStatus());
        return;
      }
      if (segments[2] === "sync" && method === "POST" && segments.length === 3) {
        requireCapability(context, "review:write");
        if (!fns) {
          throw new CallerWikiError("FNS_NOT_CONFIGURED", "当前未配置 FNS 来源", 503);
        }
        const report = await fns.sync();
        sendJson(response, 200, report);
        return;
      }
    }

    if (segments[1] === "folders") {
      if (segments.length === 2) {
        if (method === "GET") {
          requireHuman(context, "docs:read");
          sendJson(response, 200, await requireFolders().listTree(context.principal));
          return;
        }
        if (method === "POST") {
          requireHuman(context, "docs:write");
          const body = await readJsonBody(request);
          if (typeof body.path !== "string" || !Array.isArray(body.access) || body.confirmOwn !== true) {
            throw new ValidationError("新建文件夹需要 path(string)、access(string[]) 与 confirmOwn=true");
          }
          const folder = await requireFolders().createFolder(context.principal, {
            path: body.path,
            access: body.access.map(String),
            confirmOwn: true
          });
          sendJson(response, 201, { folder });
          return;
        }
        if (method === "DELETE") {
          requireHuman(context, "docs:write");
          const body = await readJsonBody(request);
          if (typeof body.path !== "string") {
            throw new ValidationError("删除空文件夹需要 path 字符串");
          }
          sendJson(response, 200, await requireFolders().deleteEmptyFolder(context.principal, body.path));
          return;
        }
        methodNotAllowed(response, "GET, POST, DELETE");
      }
      if (segments.length === 3 && segments[2] === "rename") {
        if (method !== "POST") methodNotAllowed(response, "POST");
        requireHuman(context, "docs:write");
        const body = await readJsonBody(request);
        if (typeof body.path !== "string" || typeof body.newPath !== "string") {
          throw new ValidationError("移动文件夹需要 path 与 newPath 字符串");
        }
        sendJson(response, 200, await requireFolders().moveFolder(context.principal, {
          path: body.path,
          newPath: body.newPath
        }));
        return;
      }
      if (
        segments.length === 5 &&
        segments[3] === "operations" &&
        (segments[4] === "resume" || segments[4] === "rollback")
      ) {
        if (method !== "POST") methodNotAllowed(response, "POST");
        requireHuman(context, "docs:write");
        await readJsonBody(request);
        const operationId = segments[2] as string;
        const result = segments[4] === "resume"
          ? await requireFolders().resumeOperation(context.principal, operationId)
          : await requireFolders().rollbackOperation(context.principal, operationId);
        sendJson(response, 200, result);
        return;
      }
      throw new NotFoundError("接口不存在");
    }

    if (segments[1] === "docs") {
      if (method === "GET" && segments.length === 2) {
        requireHuman(context, "docs:read");
        sendJson(response, 200, await service.listDocs(context.principal));
        return;
      }
      if (method === "POST" && segments.length === 2) {
        requireHuman(context, "docs:write");
        if (!fns) {
          throw new CallerWikiError("FNS_NOT_CONFIGURED", "没有 FNS 权威写入口时禁止新建文档", 503);
        }
        const body = await readJsonBody(request);
        if (
          typeof body.path !== "string" ||
          typeof body.title !== "string" ||
          typeof body.type !== "string" ||
          !Array.isArray(body.access) ||
          typeof body.appliesTo !== "object" ||
          body.appliesTo === null ||
          Array.isArray(body.appliesTo) ||
          typeof body.content !== "string"
        ) {
          throw new ValidationError("新建文档字段不完整");
        }
        const applies: Record<string, string> = {};
        for (const [key, value] of Object.entries(body.appliesTo as Record<string, unknown>)) {
          if (typeof value === "string") applies[key] = value;
        }
        if (body.confirmOwn !== true) {
          throw new ValidationError("新建文档必须显式勾选确认这是自己的新文档");
        }
        const created = await fns.createDocument(context.principal, {
          path: body.path,
          title: body.title,
          type: body.type as any,
          access: body.access.map(String),
          appliesTo: applies,
          content: body.content,
          confirmOwn: true
        });
        sendJson(response, 201, await renderView(context.principal, created));
        return;
      }
      if (method === "POST" && segments.length === 3 && segments[2] === "preview") {
        requireHuman(context, "docs:read");
        const body = await readJsonBody(request);
        if (typeof body.content !== "string") {
          throw new ValidationError("preview 需要 content 字符串");
        }
        let attachments: Array<{ name: string; sha256: string }> = [];
        if (typeof body.docId === "string") {
          const doc = await service.getDoc(context.principal, body.docId);
          attachments = doc.attachments;
        }
        sendJson(response, 200, renderMarkdown(body.content, { attachments }));
        return;
      }
      if (method === "GET" && segments.length === 3) {
        requireHuman(context, "docs:read");
        const doc = await service.getDoc(context.principal, segments[2] as string);
        sendJson(response, 200, await renderView(context.principal, doc));
        return;
      }
      if (method === "PUT" && segments.length === 3) {
        requireHuman(context, "docs:write");
        if (!fns) {
          throw new CallerWikiError("FNS_NOT_CONFIGURED", "没有 FNS 权威写入口时禁止保存文档", 503);
        }
        const body = await readJsonBody(request);
        if (typeof body.baseRevision !== "number" || typeof body.content !== "string") {
          throw new ValidationError("保存需要 baseRevision(number) 与 content(string)");
        }
        const saved = await fns.saveDocument(context.principal, segments[2] as string, {
          baseRevision: body.baseRevision,
          content: body.content
        });
        sendJson(response, 200, await renderView(context.principal, saved));
        return;
      }
      if (method === "DELETE" && segments.length === 3) {
        requireHuman(context, "docs:write");
        if (!fns) {
          throw new CallerWikiError("FNS_NOT_CONFIGURED", "没有 FNS 权威写入口时禁止删除文档", 503);
        }
        const body = await readJsonBody(request);
        if (typeof body.baseRevision !== "number") {
          throw new ValidationError("删除需要 baseRevision(number)");
        }
        sendJson(response, 200, await fns.deleteDocument(context.principal, segments[2] as string, body.baseRevision));
        return;
      }
      if (method === "POST" && segments.length === 4 && segments[3] === "rename") {
        requireHuman(context, "docs:write");
        if (!fns) {
          throw new CallerWikiError("FNS_NOT_CONFIGURED", "没有 FNS 权威写入口时禁止改名", 503);
        }
        const body = await readJsonBody(request);
        if (typeof body.baseRevision !== "number" || typeof body.path !== "string") {
          throw new ValidationError("改名需要 baseRevision(number) 与 path(string)");
        }
        const renamed = await fns.renameDocument(
          context.principal,
          segments[2] as string,
          body.path,
          body.baseRevision
        );
        sendJson(response, 200, {
          ...(await renderView(context.principal, renamed)),
          ...(renamed.linkRepair ? { linkRepair: renamed.linkRepair } : {})
        });
        return;
      }
      if (method === "GET" && segments.length === 4 && segments[3] === "history") {
        requireHuman(context, "docs:read");
        sendJson(response, 200, await service.listDocRevisions(context.principal, segments[2] as string));
        return;
      }
      if (method === "GET" && segments.length === 5 && segments[3] === "revision") {
        requireHuman(context, "docs:read");
        const revision = Number(segments[4]);
        if (!Number.isInteger(revision) || revision < 1) {
          throw new ValidationError("revision 必须为正整数");
        }
        const old = await service.getDocRevision(context.principal, segments[2] as string, revision);
        sendJson(response, 200, await renderView(context.principal, old));
        return;
      }
    }

    if (segments[1] === "files" && method === "GET") {
      requireHuman(context, "files:read");
      if (url.searchParams.get("docId")) {
        sendJson(
          response,
          200,
          await service.listDocAttachments(context.principal, url.searchParams.get("docId") as string)
        );
        return;
      }
      const summaries = await allAccessibleSummaries(context.principal);
      const files: Array<Record<string, unknown>> = [];
      for (const summary of summaries) {
        const entries = await service.listDocAttachments(context.principal, summary.docId);
        for (const entry of entries) {
          files.push({ ...entry, docId: summary.docId, docTitle: summary.title });
        }
      }
      sendJson(response, 200, files);
      return;
    }
    if (segments[1] === "file" && method === "GET" && segments.length === 2) {
      requireHuman(context, "files:read");
      const docId = url.searchParams.get("docId") ?? "";
      const sha = url.searchParams.get("sha") ?? "";
      if (!docId || !/^[a-f0-9]{64}$/.test(sha)) {
        throw new ValidationError("GET /api/file 需要 docId 与 SHA-256 哈希");
      }
      const blob = await service.getDocAttachmentBlob(context.principal, docId, sha);
      sendJson(response, 200, attachmentPreview(blob));
      return;
    }

    if (segments[1] === "compiler" && segments.length >= 3) {
      requireCapability(context, "review:write");
      if (method === "GET" && segments.length === 3 && segments[2] === "status") {
        sendJson(response, 200, await compiler.getStatus(context.principal));
        return;
      }
      if (method === "POST" && segments.length === 3 && segments[2] === "consent") {
        const body = await readJsonBody(request);
        sendJson(response, 200, await compiler.grantConsent(context.principal, body.sources));
        return;
      }
      if (method === "POST" && segments.length === 4 && segments[2] === "consent" && segments[3] === "revoke") {
        const body = await readJsonBody(request);
        const reason = typeof body.reason === "string" ? body.reason : undefined;
        sendJson(response, 200, await compiler.revokeConsent(context.principal, reason));
        return;
      }
      if (method === "POST" && segments.length === 3 && segments[2] === "dry-run") {
        await readJsonBody(request);
        sendJson(response, 200, await compiler.dryRun(context.principal));
        return;
      }
      if (method === "POST" && segments.length === 3 && segments[2] === "cancel") {
        await readJsonBody(request);
        sendJson(response, 200, await compiler.cancelCompile(context.principal));
        return;
      }
    }
    if (segments[1] === "compile" && method === "POST" && segments.length === 2) {
      requireCapability(context, "review:write");
      if (compiler.available) {
        sendJson(response, 200, await compiler.compile(context.principal));
      } else if (mode === "demo" && fns) {
        const result = await fns.compileCandidates();
        sendJson(response, 200, { ...result.compile, sync: result.sync.status });
      } else if (mode === "demo") {
        sendJson(response, 200, await service.compileCandidates());
      } else {
        // Production must never silently fall back to deterministic-mock-v1.
        sendJson(response, 200, await compiler.compile(context.principal));
      }
      return;
    }
    if (segments[1] === "candidates") {
      if (method === "GET" && segments.length === 2) {
        requireCapability(context, "review:write");
        const status = url.searchParams.get("status") ?? undefined;
        if (status !== undefined && !["pending", "approved", "rejected", "superseded"].includes(status)) {
          throw new ValidationError("候选状态参数无效");
        }
        sendJson(response, 200, await service.listCandidates(context.principal, status as any));
        return;
      }
      if (method === "GET" && segments.length === 3) {
        requireCapability(context, "review:write");
        sendJson(response, 200, await service.getCandidate(context.principal, segments[2] as string));
        return;
      }
      if (method === "POST" && segments.length === 4 && (segments[3] === "approve" || segments[3] === "reject")) {
        requireCapability(context, "review:write");
        const body = await readJsonBody(request);
        const reason = typeof body.reason === "string" ? body.reason : undefined;
        if (segments[3] === "approve") {
          sendJson(response, 200, await service.approveCandidate(context.principal, segments[2] as string, reason));
        } else {
          sendJson(response, 200, await service.rejectCandidate(context.principal, segments[2] as string, reason));
        }
        return;
      }
    }
    if (segments[1] === "items") {
      if (method === "GET" && segments.length === 3) {
        requireCapability(context, "knowledge:read");
        sendJson(response, 200, await service.getItem(context.principal, segments[2] as string));
        return;
      }
      if (method === "GET" && segments.length === 4 && segments[3] === "related") {
        requireCapability(context, "knowledge:read");
        sendJson(
          response,
          200,
          await service.getRelated(context.principal, segments[2] as string, {
            appliesTo: parseAppliesTo(url),
            includeStale: url.searchParams.get("includeStale") === "true"
          })
        );
        return;
      }
      if (method === "POST" && segments.length === 4 && segments[3] === "withdraw") {
        requireCapability(context, "review:write");
        const body = await readJsonBody(request);
        if (typeof body.reason !== "string") {
          throw new ValidationError("撤回需要 reason(string)");
        }
        sendJson(response, 200, await service.withdrawItem(context.principal, segments[2] as string, body.reason));
        return;
      }
    }
    if (segments[1] === "search" && method === "GET" && segments.length === 2) {
      requireCapability(context, "knowledge:read");
      const rawTopK = url.searchParams.get("topK");
      const topK = rawTopK === null ? undefined : Number(rawTopK);
      const searchMode = url.searchParams.get("searchMode") ?? undefined;
      sendJson(
        response,
        200,
        await service.searchKnowledge(context.principal, url.searchParams.get("q") ?? "", {
          appliesTo: parseAppliesTo(url),
          includeStale: url.searchParams.get("includeStale") === "true",
          ...(topK !== undefined ? { topK } : {}),
          ...(searchMode !== undefined ? { searchMode: searchMode as "auto" | "hybrid" | "bm25" } : {})
        })
      );
      return;
    }
    if (segments[1] === "context-pack" && method === "GET" && segments.length === 2) {
      requireCapability(context, "knowledge:read");
      const rawLimit = Number(url.searchParams.get("maxItems") ?? "6");
      const rawTopK = url.searchParams.get("topK");
      const topK = rawTopK === null ? undefined : Number(rawTopK);
      const searchMode = url.searchParams.get("searchMode") ?? undefined;
      sendJson(
        response,
        200,
        await service.getContextPack(
          context.principal,
          url.searchParams.get("q") ?? "",
          {
            appliesTo: parseAppliesTo(url),
            includeStale: url.searchParams.get("includeStale") === "true",
            ...(topK !== undefined ? { topK } : {}),
            ...(searchMode !== undefined ? { searchMode: searchMode as "auto" | "hybrid" | "bm25" } : {})
          },
          Number.isFinite(rawLimit) ? rawLimit : 6
        )
      );
      return;
    }
    if (segments[1] === "source-locator" && method === "GET" && segments.length === 2) {
      requireHuman(context, "docs:read");
      const locator = url.searchParams.get("locator");
      if (!locator) {
        throw new ValidationError("缺少 locator 参数");
      }
      sendJson(response, 200, await service.resolveSourceLocator(context.principal, locator));
      return;
    }
    throw new NotFoundError("接口不存在");
  };

  const requestTimeoutMs = Math.max(30_000, options.compiler?.requestTimeoutMs ?? 30_000);
  return http.createServer({
    maxHeaderSize: 16 * 1024,
    headersTimeout: 10_000,
    requestTimeout: requestTimeoutMs,
    keepAliveTimeout: 5_000,
    maxRequestsPerSocket: 1_000
  }, (request, response) => {
    void handle(request, response).catch((error: unknown) => {
      const status = error instanceof CallerWikiError ? error.httpStatus : 500;
      const payload =
        error instanceof CallerWikiError
          ? { error: toErrorPayload(error) }
          : { error: { code: "INTERNAL_ERROR", message: "服务内部错误" } };
      if (!(error instanceof CallerWikiError)) {
        // Never log tokens, cookies, request bodies or upstream credentials.
        process.stderr.write(safeErrorLog("callerwiki-p1", error));
      }
      if (status === 413 || status === 414 || status === 431) {
        response.setHeader("connection", "close");
      }
      if (error instanceof RateLimitError) {
        response.setHeader("retry-after", String(error.retryAfterSeconds));
      }
      if (!response.headersSent) {
        sendJson(response, status, payload);
      } else {
        response.destroy();
      }
    });
  });
}

export async function startP1HttpServer(
  service: CallerWikiService,
  options: P1HttpOptions & { host?: string; port?: number }
): Promise<{ server: http.Server; host: string; port: number; url: string }> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 8787;
  if (options.mode === "demo" || !options.allowNonLoopback) {
    assertLoopbackHost(host);
  }
  if (options.mode === "production") {
    if (!options.auth) {
      throw new CallerWikiError("AUTH_NOT_CONFIGURED", "生产模式缺少认证配置，拒绝启动", 503);
    }
    await options.auth.assertConfigured();
    if (!options.fns) {
      throw new CallerWikiError("FNS_NOT_CONFIGURED", "生产模式缺少唯一 FNS 权威来源，拒绝启动", 503);
    }
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new ValidationError("端口必须是 0-65535 的整数");
  }
  const server = createP1HttpServer(service, options);
  server.maxHeadersCount = 100;
  server.headersTimeout = 15_000;
  server.requestTimeout = Math.max(30_000, options.compiler?.requestTimeoutMs ?? 30_000);
  server.keepAliveTimeout = 5_000;
  const address = await listenOnAllowedPort(server, port, host);
  const printableHost = address.family === "IPv6" ? `[${address.address}]` : address.address;
  return { server, host, port: address.port, url: `http://${printableHost}:${address.port}` };
}
