import http from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { listenOnAllowedPort } from "../src/ephemeral-port.ts";

export type P2FixtureMode =
  | "valid"
  | "empty"
  | "invalid-citation"
  | "unknown-citation"
  | "candidate-secret"
  | "second-call-error"
  | "hang";

interface CapturedRequest {
  path: string;
  method: string;
  authorization: string | undefined;
  apiKeyHeader: string | undefined;
  model: string | undefined;
  toolNames: string[];
  system: string;
  user: string;
}

interface AnthropicResponse {
  id: string;
  type: "message";
  role: "assistant";
  model: string;
  content: Array<Record<string, unknown>>;
  stop_reason: "tool_use" | "end_turn";
  stop_sequence: null;
  usage: { input_tokens: number; output_tokens: number };
}

function message(model: string, content: Array<Record<string, unknown>>, stop: "tool_use" | "end_turn"): AnthropicResponse {
  return {
    id: "msg_synthetic_fixture",
    type: "message",
    role: "assistant",
    model,
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 20, output_tokens: 20 }
  };
}

function lineAtNeedle(system: string, needle: string): number | null {
  for (const line of system.split("\n")) {
    const match = /^\s*(\d+)\s*\|\s?(.*)$/.exec(line);
    if (match && (match[2] ?? "").includes(needle)) {
      return Number(match[1]);
    }
  }
  return null;
}

/**
 * Loopback-only synthetic Anthropic Messages endpoint for the real official
 * llm-wiki-compiler CLI. It never calls a real provider and uses only the
 * synthetic fixture key supplied by the test.
 */
export class P2ProviderFixture {
  mode: P2FixtureMode = "valid";
  targetStatement = "The approved synthetic backup target is demo-222.";
  targetNeedle = "synthetic backup target";
  readonly requests: CapturedRequest[] = [];
  private server: http.Server | null = null;
  private sockets = new Set<Socket>();
  private waiters: Array<{ count: number; resolve: () => void }> = [];
  url = "";

  setMode(mode: P2FixtureMode): void {
    this.mode = mode;
  }

  resetRequests(): void {
    this.requests.length = 0;
  }

  get extractionRequests(): number {
    return this.requests.filter((request) => request.toolNames.includes("extract_concepts")).length;
  }

  get pageRequests(): number {
    return this.requests.filter((request) => request.toolNames.length === 0).length;
  }

  waitForRequests(count: number, timeoutMs = 5000): Promise<void> {
    if (this.requests.length >= count) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const waiter = { count, resolve: () => { clearTimeout(timer); resolve(); } };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((entry) => entry !== waiter);
        reject(new Error(`timed out waiting for ${count} synthetic provider requests`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  private async handleRequest(request: http.IncomingMessage, response: http.ServerResponse): Promise<void> {
    let raw = "";
    for await (const chunk of request) {
      raw += String(chunk);
    }
    let body: Record<string, any> = {};
    try {
      body = JSON.parse(raw) as Record<string, any>;
    } catch {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "bad json" } }));
      return;
    }
    const toolNames = Array.isArray(body.tools) ? body.tools.map((tool: any) => String(tool.name)) : [];
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const user = messages
      .flatMap((message: any) => (typeof message.content === "string" ? [message.content] : (message.content ?? []).map((part: any) => String(part.text ?? ""))))
      .join("\n");
    const captured: CapturedRequest = {
      path: request.url ?? "",
      method: request.method ?? "",
      authorization: request.headers.authorization,
      apiKeyHeader: typeof request.headers["x-api-key"] === "string" ? request.headers["x-api-key"] : undefined,
      model: typeof body.model === "string" ? body.model : undefined,
      toolNames,
      system: typeof body.system === "string" ? body.system : "",
      user
    };
    this.requests.push(captured);
    for (const waiter of [...this.waiters]) {
      if (this.requests.length >= waiter.count) {
        this.waiters = this.waiters.filter((entry) => entry !== waiter);
        waiter.resolve();
      }
    }
    if (this.mode === "hang") {
      return;
    }
    const isExtraction = toolNames.includes("extract_concepts");
    if (this.mode === "second-call-error" && !isExtraction) {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "synthetic page generation failure" } }));
      return;
    }
    if (isExtraction) {
      const concepts = this.mode === "empty"
        ? []
        : [{
            concept: "Synthetic Backup",
            summary: "Synthetic backup target",
            is_new: true,
            tags: ["synthetic", "backup"],
            confidence: 0.9,
            provenance_state: "extracted"
          }];
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(message("mock-local", [{
        type: "tool_use",
        id: "toolu_synthetic_extract",
        name: "extract_concepts",
        input: { concepts }
      }], "tool_use")));
      return;
    }
    const aliasMatch = /^--- SOURCE: ([^\s]+\.md) ---$/m.exec(captured.system);
    const alias = aliasMatch?.[1] ?? "source-001.md";
    const line = lineAtNeedle(captured.system, this.targetNeedle) ?? 1;
    let statement = this.targetStatement;
    let citation = `${alias}:${line}-${line}`;
    if (this.mode === "invalid-citation") {
      citation = `${alias}:9999-9999`;
    } else if (this.mode === "unknown-citation") {
      citation = "missing.md:1-1";
    } else if (this.mode === "candidate-secret") {
      statement = "The approved synthetic target is TEST-ONLY-SYNTHETIC-VALUE.";
    }
    const text = `# Synthetic Backup\n\n${statement} ^[${citation}]\n\n## Sources\n- ${alias}\n`;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(message("mock-local", [{ type: "text", text }], "end_turn")));
  }

  async start(): Promise<void> {
    if (this.server) {
      throw new Error("fixture already started");
    }
    this.server = http.createServer((request, response) => {
      void this.handleRequest(request, response).catch(() => {
        if (!response.headersSent) {
          response.writeHead(500, { "content-type": "application/json" });
          response.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "synthetic fixture failure" } }));
        } else {
          response.destroy();
        }
      });
    });
    this.server.on("connection", (socket) => {
      this.sockets.add(socket);
      socket.on("close", () => this.sockets.delete(socket));
    });
    const address = await listenOnAllowedPort(this.server!, 0, "127.0.0.1");
    this.url = `http://127.0.0.1:${address.port}`;
  }

  async close(): Promise<void> {
    if (!this.server) {
      return;
    }
    const server = this.server;
    this.server = null;
    for (const socket of this.sockets) {
      socket.destroy();
    }
    this.sockets.clear();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    this.waiters.length = 0;
  }
}
