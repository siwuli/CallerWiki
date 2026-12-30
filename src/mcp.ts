import { createInterface } from "node:readline";
import { NotFoundError, toErrorPayload } from "./errors.ts";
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

const P1_TOOL_DEFINITIONS = [
  ...TOOL_DEFINITIONS,
  {
    name: "get_context_pack",
    description:
      "只读生成当前已审核、未撤回、未过期的 AI 知识与证据上下文包；不读取源 Markdown、附件、历史版本或候选，也不回退到旧发布值。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: { type: "string" },
        appliesTo: {
          type: "object",
          additionalProperties: { type: "string" }
        },
        includeStale: { type: "boolean" },
        maxItems: { type: "integer", minimum: 1, maximum: 20 }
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

export function createMcpHandler(
  service: CallerWikiService,
  principal: Principal,
  options: { p1?: boolean } = {}
): (message: unknown) => Promise<JsonRpcResponse | null> {
  const p1 = options.p1 === true;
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
          capabilities: p1
            ? { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } }
            : { tools: { listChanged: false } },
          serverInfo: { name: "callerwiki-readonly", version: p1 ? "0.2.0" : "0.1.0" },
          instructions:
            p1
              ? "CallerWiki Wiki P1 只读 MCP。仅暴露已审核知识查询、精确取项、关联、上下文包与只读资源；不暴露源文件、附件、候选审核、历史值回退或任何写入工具。"
              : "CallerWiki Wiki 只读 MCP。仅暴露 search_knowledge/get_item/get_related；不暴露源文件、附件、候选审核或任何写入工具。"
        }
      };
    }
    if (request.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (request.method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: p1 ? P1_TOOL_DEFINITIONS : TOOL_DEFINITIONS } };
    }
    if (request.method === "tools/call") {
      const params = request.params ?? {};
      const toolName = params.name;
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      if (typeof toolName !== "string") {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: "缺少工具名" } };
      }
      const allowedTools: readonly string[] = p1
        ? [...MCP_READ_ONLY_TOOLS, "get_context_pack"]
        : MCP_READ_ONLY_TOOLS;
      if (!allowedTools.includes(toolName)) {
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
        } else if (toolName === "get_related") {
          if (typeof args.itemId !== "string") {
            return toolError(id, new Error("get_related.itemId 必须为字符串"));
          }
          result = await service.getRelated(principal, args.itemId, {
            appliesTo: args.appliesTo as Record<string, string> | undefined,
            includeStale: args.includeStale === true
          });
        } else if (toolName === "get_context_pack" && p1) {
          if (typeof args.query !== "string") {
            return toolError(id, new Error("get_context_pack.query 必须为字符串"));
          }
          result = await service.getContextPack(
            principal,
            args.query,
            {
              appliesTo: args.appliesTo as Record<string, string> | undefined,
              includeStale: args.includeStale === true
            },
            typeof args.maxItems === "number" ? args.maxItems : 6
          );
        } else {
          return { jsonrpc: "2.0", id, error: { code: -32602, message: `未知或未开放的只读工具：${toolName}` } };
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
    if (request.method === "resources/list" && p1) {
      const resources: Array<Record<string, unknown>> = [
        {
          uri: "callerwiki://knowledge/catalog",
          name: "当前已发布知识目录",
          description: "按当前主体范围实时过滤的 fresh 已发布知识；不包含撤回、过期、候选或原文。",
          mimeType: "application/json"
        },
        {
          uri: "callerwiki://knowledge/guide",
          name: "只读上下文与失效语义",
          description: "说明当前版本、证据定位符、撤回墓碑与历史不参与当前查询。",
          mimeType: "application/json"
        }
      ];
      const current = await service.searchKnowledge(principal, "", { includeStale: false });
      for (const item of current.results) {
        resources.push({
          uri: `callerwiki://knowledge/item/${encodeURIComponent(item.itemId)}`,
          name: item.title,
          description: `${item.kind} · ${item.key} · v${item.currentVersion} · ${item.freshness}`,
          mimeType: "application/json"
        });
      }
      return { jsonrpc: "2.0", id, result: { resources } };
    }
    if (request.method === "resources/read" && p1) {
      const uri = request.params?.uri;
      if (typeof uri !== "string") {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: "resources/read 缺少 uri" } };
      }
      try {
        let payload: unknown;
        if (uri === "callerwiki://knowledge/guide") {
          payload = {
            version: "0.2.0",
            semantics: [
              "只返回当前已发布且未撤回的知识；默认排除 stale/source-missing。",
              "get_item 对撤回项只返回墓碑，不返回旧正文或旧证据。",
              "当前查询、上下文包和资源列表不会从保留历史回退到旧发布值。",
              "资源与工具均只读，按调用主体范围过滤，不暴露人读 Markdown、附件或候选。"
            ]
          };
        } else if (uri === "callerwiki://knowledge/catalog") {
          const current = await service.searchKnowledge(principal, "", { includeStale: false });
          payload = {
            generatedAt: new Date().toISOString(),
            count: current.total,
            excludedStaleCount: current.excludedStaleCount,
            items: current.results
          };
        } else {
          const match = /^callerwiki:\/\/knowledge\/item\/([^/]+)$/.exec(uri);
          if (!match) {
            throw new NotFoundError("只读资源不存在");
          }
          const itemId = decodeURIComponent(match[1] as string);
          payload = await service.getItem(principal, itemId);
        }
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: "application/json",
                text: JSON.stringify(payload, null, 2)
              }
            ]
          }
        };
      } catch (error) {
        return { jsonrpc: "2.0", id, error: { code: -32002, message: `只读资源不可用：${toErrorPayload(error).code}` } };
      }
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `未实现的方法：${request.method}` } };
  };
}

export async function runMcpStdio(
  service: CallerWikiService,
  principal: Principal,
  options: { p1?: boolean } = {}
): Promise<void> {
  const handle = createMcpHandler(service, principal, options);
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
