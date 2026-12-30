import http from "node:http";
import { AuthService, SESSION_COOKIE } from "../src/auth.ts";
import { startP1HttpServer } from "../src/http-p1.ts";
import { createFnsTestContext, type FnsTestContext } from "./p1-helpers.ts";

export const TEST_OWNER_PASSWORD = "Synthetic-Owner-Password-2026!";

export interface P1TestContext extends FnsTestContext {
  auth: AuthService;
  baseUrl: string;
  server: http.Server;
  closeServer: () => Promise<void>;
}

export async function createP1TestContext(options: { bootstrap?: boolean; password?: string } = {}): Promise<P1TestContext> {
  const ctx = await createFnsTestContext({ pageSize: 5 });
  const auth = new AuthService(ctx.adapter, { clock: ctx.clock.clock });
  if (options.bootstrap !== false) {
    await auth.bootstrapOwner({
      username: "owner",
      displayName: "合成本地所有者",
      password: options.password ?? TEST_OWNER_PASSWORD,
      dataScopes: ["team:alpha", "team:beta", "team:gamma"]
    });
  }
  const started = await startP1HttpServer(ctx.service, {
    mode: "production",
    auth,
    fns: ctx.sync,
    host: "127.0.0.1",
    port: 0
  });
  return {
    ...ctx,
    auth,
    baseUrl: started.url,
    server: started.server,
    closeServer: () => new Promise<void>((resolve, reject) => started.server.close((error) => (error ? reject(error) : resolve())))
  };
}

export class P1HttpClient {
  readonly baseUrl: string;
  cookie = "";
  csrfToken = "";

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async login(username: string, password: string): Promise<any> {
    const result = await this.request("/api/auth/login", { method: "POST", body: { username, password } });
    if (result.status === 200) {
      this.csrfToken = result.json.csrfToken ?? "";
    }
    return result;
  }

  async request(
    path: string,
    options: {
      method?: string;
      body?: unknown;
      csrf?: boolean;
      origin?: string | null;
      headers?: Record<string, string>;
    } = {}
  ): Promise<{ status: number; json: any; text: string; headers: Headers }> {
    const method = options.method ?? "GET";
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (this.cookie) headers.cookie = this.cookie;
    if (options.body !== undefined) headers["content-type"] = "application/json";
    if (method !== "GET" && options.csrf !== false && this.csrfToken) {
      headers["x-csrf-token"] = this.csrfToken;
    }
    if (method !== "GET" && options.origin !== null) {
      headers.origin = options.origin ?? this.baseUrl;
    }
    const response = await fetch(this.baseUrl + path, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      const first = setCookie.split(";")[0] ?? "";
      if (first.startsWith(`${SESSION_COOKIE}=`)) {
        const value = first.slice(SESSION_COOKIE.length + 1);
        this.cookie = value ? first : "";
        if (!value) this.csrfToken = "";
      }
    }
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: response.status, json, text, headers: response.headers };
  }
}

export async function rawHttpRequest(
  baseUrl: string,
  pathname: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  const url = new URL(baseUrl + pathname);
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: options.method ?? "GET",
        headers: options.headers
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            text: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );
    request.on("error", reject);
    if (options.body !== undefined) request.write(options.body);
    request.end();
  });
}
