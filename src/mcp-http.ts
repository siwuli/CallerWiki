import type http from "node:http";
import type { AuthContext, AuthService } from "./auth.ts";
import { ForbiddenError, CallerWikiError } from "./errors.ts";
import type { FnsSyncCoordinator } from "./fns-sync.ts";
import {
  assertSafeRequestFraming,
  enforceRequestOrigin,
  normalizeOrigin
} from "./http-security.ts";
import {
  MCP_HTTP_PROTOCOL_VERSIONS,
  createMcpHandler
} from "./mcp.ts";
import type { CallerWikiService } from "./service.ts";
import type { Principal } from "./types.ts";

export const MCP_HTTP_MAX_BODY_BYTES = 1_048_576;
export const MCP_HTTP_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

export interface McpHttpOptions {
  service: CallerWikiService;
  auth: AuthService | null;
  fns: FnsSyncCoordinator | null;
  allowedOrigins?: readonly string[];
  canonicalOrigin?: string;
}

function sendJsonRpc(
  response: http.ServerResponse,
  status: number,
  payload: unknown,
  extraHeaders: Record<string, string> = {}
): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    pragma: "no-cache",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "x-permitted-cross-domain-policies": "none",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "content-length": Buffer.byteLength(body),
    ...extraHeaders
  });
  response.end(body);
}

function sendError(
  response: http.ServerResponse,
  status: number,
  code: number,
  message: string,
  id: string | number | null = null,
  extraHeaders: Record<string, string> = {},
  data?: Record<string, unknown>
): void {
  sendJsonRpc(
    response,
    status,
    { jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } },
    extraHeaders
  );
}

function unauthorized(response: http.ServerResponse): void {
  sendError(
    response,
    401,
    -32001,
    "MCP 需要有效的 Bearer token；不接受 cookie、查询参数或演示身份头",
    null,
    { "www-authenticate": 'Bearer realm="callerwiki-mcp"' },
    { code: "UNAUTHENTICATED" }
  );
}

async function readMcpBody(request: http.IncomingMessage): Promise<string> {
  assertSafeRequestFraming(request, MCP_HTTP_MAX_BODY_BYTES);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MCP_HTTP_MAX_BODY_BYTES) {
      throw new CallerWikiError("PAYLOAD_TOO_LARGE", "MCP 请求体超过 1 MiB 限制", 413);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function headerValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" ? value.trim() : null;
}

function protocolVersionFromHeader(request: http.IncomingMessage): { value: string | null; unsupported: boolean } {
  const raw = headerValue(request.headers["mcp-protocol-version"]);
  if (raw === null || raw === "") return { value: null, unsupported: false };
  return {
    value: raw,
    unsupported: !(MCP_HTTP_PROTOCOL_VERSIONS as readonly string[]).includes(raw)
  };
}

function authenticatedBearer(
  request: http.IncomingMessage,
  auth: AuthService | null
): Promise<AuthContext | null> {
  if (!auth) return Promise.resolve(null);
  const raw = headerValue(request.headers.authorization);
  if (!raw) return Promise.resolve(null);
  const match = /^Bearer\s+([^\s]+)$/i.exec(raw);
  if (!match) return Promise.resolve(null);
  return auth.authenticateBearer(match[1] as string);
}

/**
 * Private Streamable HTTP MCP endpoint (JSON response mode, stateless).
 *
 * It shares the single in-process CallerWikiService / AuthService / FNS coordinator
 * with the existing web server. It never starts a second process and never
 * accepts cookies, x-demo-principal, or URL query credentials.
 */
export async function handleMcpHttpRequest(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: McpHttpOptions
): Promise<void> {
  try {
    if (request.method !== "POST") {
      sendError(
        response,
        405,
        -32600,
        "Streamable HTTP MCP 仅支持 POST；未启用 SSE GET 或会话 DELETE",
        null,
        { allow: "POST" },
        { code: "METHOD_NOT_ALLOWED" }
      );
      return;
    }
    try {
      assertSafeRequestFraming(request, MCP_HTTP_MAX_BODY_BYTES);
    } catch (error) {
      if (error instanceof CallerWikiError) {
        sendError(response, error.httpStatus, -32600, error.message, null, {}, { code: error.code });
      } else {
        sendError(response, 400, -32600, "MCP 请求边界无效");
      }
      return;
    }
    let url: URL;
    try {
      url = new URL(request.url ?? "/", "http://127.0.0.1");
    } catch {
      sendError(response, 400, -32600, "MCP 请求 URL 无效");
      return;
    }
    if (url.search !== "") {
      sendError(response, 400, -32600, "MCP 不接受 URL 查询参数；token 只能放在 Authorization Bearer 头", null, {}, { code: "MCP_QUERY_NOT_ALLOWED" });
      return;
    }

    const context = await authenticatedBearer(request, options.auth);
    if (!context) {
      unauthorized(response);
      return;
    }

    const origin = request.headers.origin;
    if (origin !== undefined) {
      try {
        const canonical =
          options.canonicalOrigin ??
          `${(request.socket as { encrypted?: boolean }).encrypted === true ? "https" : "http"}://${request.headers.host ?? ""}`;
        enforceRequestOrigin(request, {
          canonicalOrigin: normalizeOrigin(canonical),
          allowedOrigins: new Set((options.allowedOrigins ?? []).map((value) => normalizeOrigin(value))),
          requireOrigin: false
        });
      } catch (error) {
        if (!(error instanceof ForbiddenError) && !(error instanceof CallerWikiError)) {
          throw error;
        }
        sendError(response, 403, -32003, "MCP Origin 不在允许来源中", null, {}, { code: "ORIGIN_NOT_ALLOWED" });
        return;
      }
    }

    const accept = headerValue(request.headers.accept)?.toLowerCase() ?? "";
    if (accept !== "" && !accept.includes("application/json") && !accept.includes("*/*")) {
      sendError(response, 406, -32600, "MCP 只返回 application/json；请接受 application/json", null, {}, { code: "NOT_ACCEPTABLE" });
      return;
    }
    const rawContentType = headerValue(request.headers["content-type"]) ?? "";
    const contentType = rawContentType.split(";")[0]!.trim().toLowerCase();
    if (contentType !== "application/json" || rawContentType.includes(",")) {
      sendError(response, 415, -32600, "MCP 请求必须使用 application/json", null, {}, { code: "UNSUPPORTED_MEDIA_TYPE" });
      return;
    }

    let bodyText: string;
    try {
      bodyText = await readMcpBody(request);
    } catch (error) {
      if (error instanceof CallerWikiError) {
        sendError(response, error.httpStatus, -32600, error.message, null, {}, { code: error.code });
      } else {
        sendError(response, 400, -32600, "无法读取 MCP 请求体");
      }
      return;
    }
    let message: unknown;
    try {
      message = JSON.parse(bodyText);
    } catch {
      sendError(response, 400, -32700, "JSON 解析失败");
      return;
    }

    const isObject = message !== null && typeof message === "object" && !Array.isArray(message);
    const method = isObject ? (message as Record<string, unknown>).method : undefined;
    const isNotification = isObject && !Object.prototype.hasOwnProperty.call(message, "id");
    const headerProtocol = protocolVersionFromHeader(request);
    if (!isNotification && method !== "initialize" && headerProtocol.unsupported) {
      const id = isObject && (typeof (message as any).id === "string" || typeof (message as any).id === "number") ? (message as any).id : null;
      sendError(response, 400, -32600, "不支持的 MCP-Protocol-Version 请求头", id, {}, { code: "MCP_PROTOCOL_VERSION_UNSUPPORTED" });
      return;
    }

    const handler = createMcpHandler(options.service, context.principal as Principal, {
      p1: true,
      capabilities: context.capabilities,
      fns: options.fns ?? undefined,
      supportedProtocolVersions: MCP_HTTP_PROTOCOL_VERSIONS
    });
    const rpcResponse = await handler(message);

    if (isNotification) {
      if (rpcResponse === null) {
        response.writeHead(202, {
          "cache-control": "no-store",
          "content-length": "0",
          ...(headerProtocol.value ? { "mcp-protocol-version": headerProtocol.value } : {})
        });
        response.end();
      } else {
        sendJsonRpc(response, 400, rpcResponse);
      }
      return;
    }
    if (rpcResponse === null) {
      response.writeHead(202, { "cache-control": "no-store", "content-length": "0" });
      response.end();
      return;
    }

    const protocolForResponse =
      method === "initialize" && rpcResponse.result && typeof (rpcResponse.result as any).protocolVersion === "string"
        ? (rpcResponse.result as any).protocolVersion as string
        : headerProtocol.value;
    const serialized = JSON.stringify(rpcResponse);
    if (Buffer.byteLength(serialized) > MCP_HTTP_MAX_RESPONSE_BYTES) {
      sendError(
        response,
        200,
        -32000,
        "MCP 响应超过 4 MiB 限制；请缩小查询/分页",
        rpcResponse.id,
        {},
        { code: "MCP_RESPONSE_TOO_LARGE" }
      );
      return;
    }
    const status = rpcResponse.error?.code === -32600 ? 400 : 200;
    sendJsonRpc(response, status, rpcResponse, protocolForResponse ? { "mcp-protocol-version": protocolForResponse } : {});
  } catch (error) {
    if (!response.headersSent) {
      const status = error instanceof CallerWikiError ? error.httpStatus : 500;
      const code = error instanceof CallerWikiError ? error.code : "MCP_INTERNAL_ERROR";
      sendError(response, status, status === 401 ? -32001 : -32000, "MCP 请求处理失败", null, {}, { code });
    } else {
      response.destroy();
    }
  }
}
