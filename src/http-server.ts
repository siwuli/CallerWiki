import http from "node:http";
import type { AddressInfo } from "node:net";
import { listenOnAllowedPort } from "./ephemeral-port.ts";
import { ForbiddenError, NotFoundError, CallerWikiError, ValidationError, toErrorPayload } from "./errors.ts";
import { DEMO_PRINCIPALS, getDemoPrincipal } from "./principals.ts";
import type { CallerWikiService } from "./service.ts";
import type { Principal } from "./types.ts";
import { renderDemoPage } from "./web-ui.ts";

const MAX_BODY_BYTES = 1_048_576;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

export function assertLoopbackHost(host: string): void {
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new ValidationError("P0 服务只允许绑定回环地址（127.0.0.1 / ::1 / localhost）");
  }
}

function sendJson(response: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload, null, 2);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer"
  });
  response.end(body);
}

function sendHtml(response: http.ServerResponse, status: number, html: string): void {
  response.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy":
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"
  });
  response.end(html);
}

async function readJsonBody(request: http.IncomingMessage): Promise<Record<string, unknown>> {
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
}

function principalFromRequest(request: http.IncomingMessage): Principal {
  const raw = request.headers["x-demo-principal"];
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id) {
    throw new CallerWikiError("UNAUTHENTICATED", "缺少 x-demo-principal 演示身份头", 401);
  }
  const principal = getDemoPrincipal(id);
  if (!principal) {
    throw new CallerWikiError("UNAUTHENTICATED", "未知的演示身份", 401);
  }
  return principal;
}

function requireReviewerPrincipal(principal: Principal): void {
  if (!principal.scopes.includes("reviewer")) {
    throw new ForbiddenError("需要 reviewer 范围");
  }
}

function parseAppliesTo(url: URL): Record<string, string> | undefined {
  const result: Record<string, string> = {};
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

function decodeSegments(pathname: string): string[] {
  const raw = pathname.split("/").slice(1);
  try {
    return raw.map((segment) => decodeURIComponent(segment));
  } catch {
    throw new ValidationError("URL 路径编码无效");
  }
}

export function createHttpServer(service: CallerWikiService): http.Server {
  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const method = request.method ?? "GET";
      const segments = decodeSegments(url.pathname);
      if (method === "GET" && url.pathname === "/") {
        sendHtml(response, 200, renderDemoPage());
        return;
      }
      if (method === "GET" && url.pathname === "/api/health") {
        sendJson(response, 200, {
          status: "ok",
          service: "callerwiki",
          simulatedCompiler: true,
          llmUsed: false
        });
        return;
      }
      if (segments[0] !== "api") {
        throw new NotFoundError("接口不存在");
      }
      const principal = principalFromRequest(request);
      if (method === "GET" && segments.length === 2 && segments[1] === "me") {
        sendJson(response, 200, { principal, demoOnly: true });
        return;
      }
      if (segments[1] === "docs") {
        if (method === "GET" && segments.length === 2) {
          sendJson(response, 200, await service.listDocs(principal));
          return;
        }
        if (method === "GET" && segments.length === 3) {
          sendJson(response, 200, await service.getDoc(principal, segments[2] as string));
          return;
        }
        if (method === "PUT" && segments.length === 3) {
          const body = await readJsonBody(request);
          if (typeof body.baseRevision !== "number" || typeof body.content !== "string") {
            throw new ValidationError("PUT /api/docs/:id 需要 baseRevision(number) 与 content(string)");
          }
          sendJson(
            response,
            200,
            await service.saveDocument(principal, segments[2] as string, {
              baseRevision: body.baseRevision,
              content: body.content
            })
          );
          return;
        }
      }
      if (segments[1] === "compile" && method === "POST" && segments.length === 2) {
        requireReviewerPrincipal(principal);
        sendJson(response, 200, await service.compileCandidates());
        return;
      }
      if (segments[1] === "candidates") {
        if (method === "GET" && segments.length === 2) {
          const status = url.searchParams.get("status") ?? undefined;
          if (status !== undefined && !["pending", "approved", "rejected", "superseded"].includes(status)) {
            throw new ValidationError("候选状态参数无效");
          }
          sendJson(
            response,
            200,
            await service.listCandidates(principal, status as "pending" | "approved" | "rejected" | "superseded" | undefined)
          );
          return;
        }
        if (method === "GET" && segments.length === 3) {
          sendJson(response, 200, await service.getCandidate(principal, segments[2] as string));
          return;
        }
        if (method === "POST" && segments.length === 4 && (segments[3] === "approve" || segments[3] === "reject")) {
          const body = await readJsonBody(request);
          const reason = typeof body.reason === "string" ? body.reason : undefined;
          if (segments[3] === "approve") {
            sendJson(response, 200, await service.approveCandidate(principal, segments[2] as string, reason));
          } else {
            sendJson(response, 200, await service.rejectCandidate(principal, segments[2] as string, reason));
          }
          return;
        }
      }
      if (segments[1] === "items") {
        if (method === "GET" && segments.length === 3) {
          sendJson(response, 200, await service.getItem(principal, segments[2] as string));
          return;
        }
        if (method === "GET" && segments.length === 4 && segments[3] === "related") {
          sendJson(
            response,
            200,
            await service.getRelated(principal, segments[2] as string, {
              appliesTo: parseAppliesTo(url),
              includeStale: url.searchParams.get("includeStale") === "true"
            })
          );
          return;
        }
        if (method === "POST" && segments.length === 4 && segments[3] === "withdraw") {
          const body = await readJsonBody(request);
          if (typeof body.reason !== "string") {
            throw new ValidationError("撤回需要 reason(string)");
          }
          sendJson(response, 200, await service.withdrawItem(principal, segments[2] as string, body.reason));
          return;
        }
      }
      if (segments[1] === "search" && method === "GET" && segments.length === 2) {
        const query = url.searchParams.get("q") ?? "";
        const rawTopK = url.searchParams.get("topK");
        const topK = rawTopK === null ? undefined : Number(rawTopK);
        const searchMode = url.searchParams.get("searchMode") ?? undefined;
        sendJson(
          response,
          200,
          await service.searchKnowledge(principal, query, {
            appliesTo: parseAppliesTo(url),
            includeStale: url.searchParams.get("includeStale") === "true",
            ...(topK !== undefined ? { topK } : {}),
            ...(searchMode !== undefined ? { searchMode: searchMode as "auto" | "hybrid" | "bm25" } : {})
          })
        );
        return;
      }
      if (segments[1] === "source-locator" && method === "GET" && segments.length === 2) {
        const locator = url.searchParams.get("locator");
        if (!locator) {
          throw new ValidationError("缺少 locator 参数");
        }
        sendJson(response, 200, await service.resolveSourceLocator(principal, locator));
        return;
      }
      throw new NotFoundError("接口不存在");
    } catch (error) {
      if (error instanceof CallerWikiError) {
        sendJson(response, error.httpStatus, { error: toErrorPayload(error), demoPrincipals: Object.keys(DEMO_PRINCIPALS) });
      } else {
        sendJson(response, 500, { error: toErrorPayload(error) });
      }
    }
  });
}

export async function startHttpServer(
  service: CallerWikiService,
  options: { host?: string; port?: number } = {}
): Promise<{ server: http.Server; host: string; port: number; url: string }> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 8787;
  assertLoopbackHost(host);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new ValidationError("端口必须是 0-65535 的整数");
  }
  const server = createHttpServer(service);
  const address = await listenOnAllowedPort(server, port, host);
  const printableHost = address.family === "IPv6" ? `[${address.address}]` : address.address;
  return { server, host, port: address.port, url: `http://${printableHost}:${address.port}` };
}
