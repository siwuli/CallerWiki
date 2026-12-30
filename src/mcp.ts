import { createInterface } from "node:readline";
import { toErrorPayload } from "./errors.ts";
import type { CallerWikiService } from "./service.ts";
import type { Principal } from "./types.ts";

export const MCP_READ_ONLY_TOOLS = ["search_knowledge", "get_item", "get_related"] as const;

const TOOL_DEFINITIONS = [
  {
    name: "search_knowledge",
    description:
      "只读检索已审核发布、当前有效且调用主体有权访问的 AI 知识项；返回当前版本、适用范围、证据定位符与时效状态。不读取原始 Markdown、附件或候选队列。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: { type: "string", description: "自然语言或关键词查询；中文按两字词/二元组匹配" },
        appliesTo: {
          type: "object",
          additionalProperties: { type: "string" },
          description: "可选适用范围过滤，例如 { \"product\": \"aurora\", \"region\": \"north\" }"
        },
        includeStale: {
          type: "boolean",
          description: "默认 false；显式 true 时可返回源已变化但尚未重新审核的已发布项，并标注 stale/source-missing"
        }
      }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "get_item",
    description: "按知识项稳定 ID 只读获取已发布版本、适用范围、证据定位符、时效状态；已撤回项只返回墓碑状态，不返回原正文。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["itemId"],
      properties: { itemId: { type: "string" } }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "get_related",
    description: "只读返回与指定已发布知识项通过已审核关系相连、当前有效且调用主体有权访问的知识项。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["itemId"],
      properties: {
        itemId: { type: "string" },
        appliesTo: {
          type: "object",
          additionalProperties: { type: "string" }
        },
        includeStale: { type: "boolean" }
      }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }
] as const;

type JsonRpcId = string | number | null;

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function toolError(id: JsonRpcId, error: unknown): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      isError: true,
      content: [{ type: "text", text: JSON.stringify({ error: toErrorPayload(error) }) }]
    }
  };
}

export function createMcpHandler(service: CallerWikiService, principal: Principal): (message: unknown) => Promise<JsonRpcResponse | null> {
  return async (message: unknown): Promise<JsonRpcResponse | null> => {
    if (message === null || typeof message !== "object" || Array.isArray(message)) {
      return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "无效的 JSON-RPC 请求" } };
    }
    const request = message as JsonRpcRequest;
    const id = request.id ?? null;
    const isNotification = request.id === undefined;
    if (request.jsonrpc !== "2.0" || typeof request.method !== "string") {
      return { jsonrpc: "2.0", id, error: { code: -32600, message: "无效的 JSON-RPC 请求" } };
    }
    if (request.method === "notifications/initialized" || request.method === "notifications/cancelled") {
      return null;
    }
    if (request.method === "initialize") {
      const requested = typeof request.params?.protocolVersion === "string" ? request.params.protocolVersion : "2025-06-18";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: requested,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "callerwiki-readonly", version: "0.1.0" },
          instructions:
            "CallerWiki Wiki 只读 MCP。仅暴露 search_knowledge/get_item/get_related；不暴露源文件、附件、候选审核或任何写入工具。"
        }
      };
    }
    if (request.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (request.method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: TOOL_DEFINITIONS } };
    }
    if (request.method === "tools/call") {
      const params = request.params ?? {};
      const toolName = params.name;
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      if (typeof toolName !== "string") {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: "缺少工具名" } };
      }
      if (!(MCP_READ_ONLY_TOOLS as readonly string[]).includes(toolName)) {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: `未知或未开放的只读工具：${toolName}` } };
      }
      try {
        let result: unknown;
        if (toolName === "search_knowledge") {
          if (typeof args.query !== "string") {
            return toolError(id, new Error("search_knowledge.query 必须为字符串"));
          }
          result = await service.searchKnowledge(principal, args.query, {
            appliesTo: args.appliesTo as Record<string, string> | undefined,
            includeStale: args.includeStale === true
          });
        } else if (toolName === "get_item") {
          if (typeof args.itemId !== "string") {
            return toolError(id, new Error("get_item.itemId 必须为字符串"));
          }
          result = await service.getItem(principal, args.itemId);
        } else {
          if (typeof args.itemId !== "string") {
            return toolError(id, new Error("get_related.itemId 必须为字符串"));
          }
          result = await service.getRelated(principal, args.itemId, {
            appliesTo: args.appliesTo as Record<string, string> | undefined,
            includeStale: args.includeStale === true
          });
        }
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: false,
            content: [{ type: "text", text: JSON.stringify(result) }],
            structuredContent: result
          }
        };
      } catch (error) {
        return isNotification ? null : toolError(id, error);
      }
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `未实现的方法：${request.method}` } };
  };
}

export async function runMcpStdio(service: CallerWikiService, principal: Principal): Promise<void> {
  const handle = createMcpHandler(service, principal);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "") {
      continue;
    }
    let message: unknown;
    try {
      message = JSON.parse(trimmed);
    } catch {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON 解析失败" } })}\n`
      );
      continue;
    }
    const response = await handle(message);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  }
}
