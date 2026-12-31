import { randomUUID } from "node:crypto";
import { AUTH_CAPABILITIES, type AuthCapability } from "./auth.ts";
import { scanEgressPolicy } from "./atomic-compiler.ts";
import { ConflictError, ForbiddenError, NotFoundError, CallerWikiError, ValidationError } from "./errors.ts";
import { scanSecrets } from "./frontmatter.ts";
import { sha256Hex, stableStringify } from "./hash.ts";
import { redactSensitiveValue } from "./redact.ts";
import { itemContentHash, itemIdFor, locatorFor, normalizeAppliesTo } from "./mock-compiler.ts";
import { canAccess } from "./search.ts";
import type { CallerWikiService } from "./service.ts";
import type { FnsSyncCoordinator } from "./fns-sync.ts";
import type {
  AppliesTo,
  CallerProvenance,
  Candidate,
  CandidateStatus,
  EvidenceRef,
  ItemKind,
  KnowledgeItem,
  Principal
} from "./types.ts";

export const CALLER_ENGINE = "caller-mcp-evidence-v1" as const;
export const CALLER_ACCESS_CAPABILITIES = ["sources:read", "sources:write", "proposals:write", "proposals:review"] as const;

export const SOURCE_READ_MAX_BYTES = 512 * 1024;
const MAX_LIST_SOURCES = 20;
const MAX_CITATIONS = 16;
const MAX_STATEMENT_CHARS = 4000;
const MAX_TITLE_CHARS = 200;
const IDEMPOTENCY_COLLECTION = "mcpIdempotency";

export interface CallerToolContext {
  service: CallerWikiService;
  principal: Principal;
  capabilities: ReadonlySet<AuthCapability>;
  fns: FnsSyncCoordinator | null;
}

interface IdempotencyRecord {
  id: string;
  tool: string;
  principalId: string;
  requestHash: string;
  state: "running" | "completed" | "failed";
  createdAt: string;
  completedAt?: string;
  response?: Record<string, unknown>;
  error?: { code: string; message: string; httpStatus: number; details?: Record<string, unknown> };
}

const SOURCE_READ_TOOL = "sources:read" as const;
const SOURCE_WRITE_TOOL = "sources:write" as const;
const PROPOSAL_WRITE_TOOL = "proposals:write" as const;
const PROPOSAL_REVIEW_TOOL = "proposals:review" as const;

export const CALLER_TOOL_CAPABILITIES: Readonly<Record<string, readonly AuthCapability[]>> = {
  list_sources: [SOURCE_READ_TOOL],
  get_source: [SOURCE_READ_TOOL],
  create_source: [SOURCE_WRITE_TOOL],
  update_source: [SOURCE_WRITE_TOOL],
  submit_knowledge_candidate: [PROPOSAL_WRITE_TOOL],
  get_knowledge_candidate: [PROPOSAL_WRITE_TOOL, PROPOSAL_REVIEW_TOOL],
  list_knowledge_candidates: [PROPOSAL_REVIEW_TOOL],
  review_knowledge_candidate: [PROPOSAL_REVIEW_TOOL]
};

export const CALLER_TOOL_CAPABILITY: Readonly<Record<string, AuthCapability>> = Object.fromEntries(
  Object.entries(CALLER_TOOL_CAPABILITIES).map(([name, required]) => [name, required[0] as AuthCapability])
);

const citationSchema = {
  type: "object",
  additionalProperties: false,
  description:
    "引用精确到当前源 revision 的 1-based 行范围。用 {locator}（由 get_source 返回的 callerwiki://source/... 定位符），或用 {docId,revision,lineStart,lineEnd,quoteHash}；quoteHash 是去除首尾空白后的行段文本 SHA-256。",
  properties: {
    locator: { type: "string", description: "get_source 返回的精确 locator，例如 callerwiki://source/doc-id@2#L13-L13" },
    docId: { type: "string" },
    revision: { type: "integer", minimum: 1 },
    lineStart: { type: "integer", minimum: 1 },
    lineEnd: { type: "integer", minimum: 1 },
    quoteHash: { type: "string", pattern: "^[a-f0-9]{64}$" }
  }
};

const CALLER_TOOL_DEFINITIONS = [
  {
    name: "list_sources",
    description:
      "需要 sources:read。列出资深 identities 有权读取的源文档元数据（docId、当前 revision、title、type、appliesTo、contentHash）；必须提供非空 query 或明确 docIds，每次最多 20 项；不返回正文、附件或内部路径，安全策略隔离的文档不列出。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", minLength: 1, maxLength: 120, description: "只在 title/docId/type 中匹配，不搜索正文" },
        docIds: { type: "array", minItems: 1, maxItems: 20, items: { type: "string" }, description: "明确的 docId 列表；与 query 同时给出时取交集" },
        limit: { type: "integer", minimum: 1, maximum: 20, description: "默认 10；只做元数据分页，不接受空过滤全量转储" }
      }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "get_source",
    description:
      "需要 sources:read。按 docId 读取当前可访问的精确源 revision（可传 revision 做乐观检查；旧 revision 返回 SOURCE_REVISION_STALE），返回规范化 Markdown、contentHash、行号与每行 locator。不返回附件原始内容或内部路径；被安全策略隔离的来源拒绝读取。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["docId"],
      properties: {
        docId: { type: "string" },
        revision: { type: "integer", minimum: 1 }
      }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "create_source",
    description:
      "需要 sources:write 且服务配置唯一 FNS 权威写入。调用方提交新的 Markdown 正文（不带 frontmatter）和明确 access/appliesTo；服务器生成稳定 docId，必须 confirmOwn=true，幂等键防重复创建。不能伪造身份、ACL 或扩大 token 数据范围；不提供删除/改名/覆盖已有路径。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["path", "title", "type", "access", "appliesTo", "content", "confirmOwn", "idempotencyKey"],
      properties: {
        path: { type: "string", maxLength: 300, description: "相对 vault 的新 Markdown 路径，以 .md 结尾" },
        title: { type: "string", minLength: 1, maxLength: 120 },
        type: { type: "string", enum: ["note", "manual", "reference", "meeting"] },
        access: { type: "array", minItems: 1, maxItems: 16, items: { type: "string" }, description: "只能使用该 token 的 dataScopes 内范围" },
        appliesTo: { type: "object", additionalProperties: { type: "string" } },
        content: { type: "string", maxLength: 524288, description: "正文，不含 YAML frontmatter；服务器生成稳定 ID/frontmatter" },
        confirmOwn: { type: "boolean", description: "必须为 true，确认是当前 token 调用方自己的新文档" },
        idempotencyKey: { type: "string", minLength: 1, maxLength: 128 }
      }
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "update_source",
    description:
      "需要 sources:write 且服务配置唯一 FNS 权威写入。以 baseRevision 做条件更新（可加 baseContentHash），必须带 idempotencyKey；保留 frontmatter 稳定 ID，冲突不覆盖，不提供删除/改名/批量写入。响应只返回元数据；失败/重放的错误不包含当前正文。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["docId", "baseRevision", "content", "idempotencyKey"],
      properties: {
        docId: { type: "string" },
        baseRevision: { type: "integer", minimum: 1 },
        baseContentHash: { type: "string", pattern: "^[a-f0-9]{64}$" },
        content: { type: "string", maxLength: 524288, description: "完整 Markdown，包含原有稳定 id/frontmatter；不能新增未知附件" },
        idempotencyKey: { type: "string", minLength: 1, maxLength: 128 }
      }
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "submit_knowledge_candidate",
    description:
      "需要 proposals:write。提交 typed knowledge candidate（operation=upsert|withdraw；kind=fact|manual|relation）。upsert 必须给出 stable itemKey/title/statement/appliesTo 与 evidence citations（精确当前 rev/行/quoteHash 或 get_source locator）；来源 ACL 交集与 appliesTo 由服务器严格验证，ACL 不可由调用方选择。只写 pending 候选，绝不直接发布；由 reviewer 独立审批。可选 modelName 仅作不可信说明。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "itemKey", "title", "statement", "appliesTo"],
      properties: {
        operation: { type: "string", enum: ["upsert", "withdraw"], description: "默认 upsert；withdraw 仍需 reviewer 审批" },
        kind: { type: "string", enum: ["fact", "manual", "relation"] },
        itemKey: { type: "string", minLength: 3, maxLength: 160, description: "稳定锚点；同一 anchor 的修订保留 itemId" },
        title: { type: "string", minLength: 1, maxLength: 200 },
        statement: { type: "string", minLength: 1, maxLength: 4000 },
        appliesTo: { type: "object", additionalProperties: { type: "string" } },
        fromKey: { type: "string", description: "仅 relation：起点 stable itemKey" },
        toKey: { type: "string", description: "仅 relation：终点 stable itemKey" },
        citations: { type: "array", minItems: 1, maxItems: 16, items: citationSchema, description: "upsert 必填；withdraw 可省略（使用当前 published 证据作为基础）" },
        baseItemVersion: { type: "integer", minimum: 0, description: "可选；提供时必须等于当前 item version，否则拒绝" },
        modelName: { type: "string", maxLength: 80, description: "调用方模型名称，仅作不可信说明，不参与授权" },
        idempotencyKey: { type: "string", minLength: 1, maxLength: 128 }
      }
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "get_knowledge_candidate",
    description:
      "proposals:write 可读取自己提交的候选；proposals:review 可按数据范围读取待审/历史候选。仅返回该 token 有权范围的候选，不触发现有 UI 发布流程。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["candidateId"],
      properties: { candidateId: { type: "string" } }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "list_knowledge_candidates",
    description:
      "需要 proposals:review。列出该 reviewer token 的 dataScopes 可见、处于指定状态的候选（默认 pending，最多 50）；不泄漏其它范围候选，不能读取原始源文件。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        status: { type: "string", enum: ["pending", "approved", "rejected", "superseded"] },
        limit: { type: "integer", minimum: 1, maximum: 50 }
      }
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  },
  {
    name: "review_knowledge_candidate",
    description:
      "需要 proposals:review。只可批准或拒绝该 token 数据范围内、pending 的候选；批准走既有 CANDIDATE_STALE_*/quarantine/ACL 校验并发布，拒绝不改已发布项。reason 为审核说明；可选 idempotencyKey 使重试幂等。不能借此外提权限或批准范围外候选。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["candidateId", "decision"],
      properties: {
        candidateId: { type: "string" },
        decision: { type: "string", enum: ["approve", "reject"] },
        reason: { type: "string", maxLength: 500 },
        idempotencyKey: { type: "string", minLength: 1, maxLength: 128 }
      }
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
  }
];

export const MCP_CAPABILITY_LABELS: Array<{
  capability: AuthCapability;
  label: string;
  summary: string;
  defaultReadOnly: boolean;
  tools: string[];
}> = [
  {
    capability: "knowledge:read",
    label: "只读知识查询",
    summary: "只查询已审核发布的知识、证据与上下文包；默认且最小权限。不能读源、不能编辑/提案。",
    defaultReadOnly: true,
    tools: ["search_knowledge", "get_item", "get_related", "get_context_pack"]
  },
  {
    capability: "sources:read",
    label: "源读取（作者）",
    summary: "按明确过滤列出可访问来源元数据，读取当前 revision 的安全 Markdown/行号/locator。",
    defaultReadOnly: false,
    tools: ["list_sources", "get_source"]
  },
  {
    capability: "sources:write",
    label: "源作者（条件写）",
    summary: "用 FNS 唯一权威写入新建或 revision 条件更新，必须幂等键；无删除/改名/批量。",
    defaultReadOnly: false,
    tools: ["create_source", "update_source"]
  },
  {
    capability: "proposals:write",
    label: "知识提案（不发布）",
    summary: "提交带精确引用的 fact/manual/relation 候选或撤回提案，只能进入 pending，不能发布。",
    defaultReadOnly: false,
    tools: ["submit_knowledge_candidate", "get_knowledge_candidate"]
  },
  {
    capability: "proposals:review",
    label: "独立审核者（MCP）",
    summary: "只能看/批准/拒绝自身 dataScopes 的待审候选；批准沿用 stale/证据/ACL 再验证。",
    defaultReadOnly: false,
    tools: ["list_knowledge_candidates", "get_knowledge_candidate", "review_knowledge_candidate"]
  },
  {
    capability: "review:write",
    label: "现有 Web 审核",
    summary: "既有网页/MCP 管理员审核能力；不替代独立 proposals:review token。",
    defaultReadOnly: false,
    tools: []
  },
  {
    capability: "docs:read",
    label: "现有 HTTP 文档读取",
    summary: "现有 HTTP API token 能力，不属于本 P2b 调用方 MCP 工具。",
    defaultReadOnly: false,
    tools: []
  },
  {
    capability: "docs:write",
    label: "现有 HTTP 文档写入",
    summary: "现有 HTTP API token 能力，不属于本 P2b 调用方 MCP 工具。",
    defaultReadOnly: false,
    tools: []
  },
  {
    capability: "files:read",
    label: "现有 HTTP 附件读取",
    summary: "现有 HTTP API token 的附件能力，不属于本 P2b 调用方 MCP 工具。",
    defaultReadOnly: false,
    tools: []
  }
];

export function callerToolsForCapabilities(capabilities: ReadonlySet<AuthCapability>, fnsAvailable: boolean): any[] {
  if (!fnsAvailable) {
    return [];
  }
  return CALLER_TOOL_DEFINITIONS.filter((tool) =>
    (CALLER_TOOL_CAPABILITIES[tool.name] ?? []).some((capability) => capabilities.has(capability))
  );
}

export function capabilityForCallerTool(toolName: string): AuthCapability | null {
  return CALLER_TOOL_CAPABILITY[toolName] ?? null;
}

export function capabilitiesForCallerTool(toolName: string): readonly AuthCapability[] {
  return CALLER_TOOL_CAPABILITIES[toolName] ?? [];
}

export function mcpCapabilityCatalog(): Record<string, unknown> {
  return {
    endpoint: "/mcp",
    transport: "streamable-http",
    method: "POST",
    protocolVersions: ["2025-03-26", "2025-06-18", "2025-11-25", "2026-07-28"],
    authentication: "Authorization: Bearer <scoped callerwiki_pat_ token>; no cookies, no query token, no demo header",
    defaultCapability: "knowledge:read",
    callerModelDriven: true,
    serverCompilerOptional: true,
    capabilities: MCP_CAPABILITY_LABELS.filter((entry) => entry.capability !== "owner:manage").map((entry) => ({
      ...entry,
      tools: entry.tools.map((name) => ({
        name,
        capability: CALLER_TOOL_CAPABILITIES[name]?.join(" | ") ?? entry.capability,
        description:
          CALLER_TOOL_DEFINITIONS.find((tool) => tool.name === name)?.description ??
          "既有只读知识工具（knowledge:read）"
      }))
    })),
    writerExample: {
      source: "docs/caller-workflow.md",
      workflow: [
        "owner 在令牌页分别签发 knowledge:read 只读 token、sources:read+sources:write 作者 token、proposals:write 提案 token、proposals:review 审核 token；不要把多角色合并成默认 token。",
        "作者 get_source(docId, revision) → 用返回的 lines[].locator 或 docId/revision/lineStart/lineEnd/quoteHash 作为证据。",
        "作者 update_source(docId, baseRevision, content, idempotencyKey) 或 create_source(...) 通过 FNS 条件写；冲突重新 get_source，不静默覆盖。",
        "提案者 submit_knowledge_candidate(kind,itemKey,title,statement,appliesTo,citations,...)；它只产生 pending，不能调用发布。",
        "独立 proposals:review token list_knowledge_candidates → review_knowledge_candidate(approve/reject, reason)；只读 token 用 search_knowledge/get_item/get_context_pack 读取结果。"
      ]
    }
  };
}

function asArgs(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError("工具参数必须是 JSON 对象");
  }
  return value as Record<string, unknown>;
}

function allowOnly(args: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) {
      throw new ValidationError("参数包含不允许的字段", { field: key });
    }
  }
}

function requireString(args: Record<string, unknown>, key: string, min: number, max: number): string {
  const value = args[key];
  if (typeof value !== "string" || value.length < min || value.length > max || /[\u0000-\u001F\u007F]/.test(value)) {
    throw new ValidationError(`${key} 必须为合法字符串`);
  }
  return value;
}

function optionalString(args: Record<string, unknown>, key: string, max: number): string | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length === 0 || value.length > max || /[\u0000-\u001F\u007F]/.test(value)) {
    throw new ValidationError(`${key} 必须为合法字符串`);
  }
  return value;
}

function requireInteger(args: Record<string, unknown>, key: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const value = args[key];
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new ValidationError(`${key} 必须为范围内的整数`);
  }
  return value as number;
}

function optionalInteger(args: Record<string, unknown>, key: string, min: number, max = Number.MAX_SAFE_INTEGER): number | undefined {
  if (args[key] === undefined) return undefined;
  return requireInteger(args, key, min, max);
}

function idempotencyKeyFrom(args: Record<string, unknown>, required: boolean): string | undefined {
  const value = args.idempotencyKey;
  if (value === undefined) {
    if (required) throw new ValidationError("idempotencyKey 必填");
    return undefined;
  }
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) {
    throw new ValidationError("idempotencyKey 必须是 1-128 位安全字符");
  }
  return value;
}

function requirePolicyCapability(capabilities: ReadonlySet<AuthCapability>, capability: AuthCapability): void {
  if (!capabilities.has(capability)) {
    throw new ForbiddenError(`缺少权限：${capability}`);
  }
}

function tokenDataScopes(principal: Principal): string[] {
  const authNames = new Set<string>(AUTH_CAPABILITIES);
  return principal.scopes.filter((scope) => !authNames.has(scope) && scope !== "reviewer");
}

function validateAppliesTo(value: unknown, label: string): AppliesTo {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError(`${label} 必须是字符串键值的对象`);
  }
  const result: AppliesTo = {};
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 20) {
    throw new ValidationError(`${label} 键过多`);
  }
  for (const [key, entry] of entries) {
    if (!/^[a-z][a-z0-9_-]{0,40}$/.test(key) || typeof entry !== "string" || entry.length === 0 || entry.length > 120 || /[\r\n\0]/.test(entry)) {
      throw new ValidationError(`${label} 格式无效`);
    }
    result[key] = entry;
  }
  return normalizeAppliesTo(result);
}

function sourcePolicyReasons(raw: string): string[] {
  return scanEgressPolicy(raw, SOURCE_READ_MAX_BYTES);
}

function sourceMetadata(doc: { docId: string; revision: number; title: string; type: string; appliesTo: AppliesTo; content: string; contentHash: string }): Record<string, unknown> {
  return {
    docId: doc.docId,
    revision: doc.revision,
    title: doc.title,
    type: doc.type,
    appliesTo: normalizeAppliesTo(doc.appliesTo),
    contentHash: doc.contentHash,
    lineCount: doc.content.split("\n").length,
    bytes: Buffer.byteLength(doc.content, "utf8")
  };
}

async function listSources(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  requirePolicyCapability(ctx.capabilities, SOURCE_READ_TOOL);
  const args = asArgs(argsInput);
  allowOnly(args, ["query", "docIds", "limit"]);
  const query = optionalString(args, "query", 120);
  let docIds: Set<string> | null = null;
  if (args.docIds !== undefined) {
    if (!Array.isArray(args.docIds) || args.docIds.length < 1 || args.docIds.length > MAX_LIST_SOURCES) {
      throw new ValidationError("docIds 必须是 1-20 项数组");
    }
    docIds = new Set<string>();
    for (const docId of args.docIds) {
      if (typeof docId !== "string" || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(docId)) {
        throw new ValidationError("docIds 包含无效 docId");
      }
      docIds.add(docId);
    }
  }
  if (!query && !docIds) {
    throw new ValidationError("必须提供非空 query 或 docIds，拒绝无过滤全量转储");
  }
  const limit = optionalInteger(args, "limit", 1, MAX_LIST_SOURCES) ?? 10;
  const summaries = await ctx.service.listDocs(ctx.principal);
  const matched = summaries.filter((summary) => {
    if (docIds && !docIds.has(summary.docId)) return false;
    if (query) {
      const lower = query.toLowerCase();
      if (!summary.title.toLowerCase().includes(lower) && !summary.docId.toLowerCase().includes(lower) && !summary.type.toLowerCase().includes(lower)) {
        return false;
      }
    }
    return true;
  }).sort((left, right) => left.docId.localeCompare(right.docId));
  const items: Array<Record<string, unknown>> = [];
  let excludedCount = 0;
  for (const summary of matched) {
    let doc;
    try {
      doc = await ctx.service.getDoc(ctx.principal, summary.docId);
    } catch (error) {
      if (error instanceof NotFoundError) continue;
      throw error;
    }
    if (sourcePolicyReasons(doc.content).length > 0) {
      excludedCount += 1;
      continue;
    }
    if (items.length < limit) items.push(sourceMetadata(doc));
  }
  return {
    items,
    returned: items.length,
    hasMore: items.length === limit && matched.length > limit,
    excludedCount,
    filter: { ...(query ? { query } : {}), ...(docIds ? { docIds: [...docIds] } : {}), limit },
    note: "metadata only; 不返回正文/附件/内部路径。用 get_source 读取精确当前 revision。"
  };
}

async function getSource(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  requirePolicyCapability(ctx.capabilities, SOURCE_READ_TOOL);
  const args = asArgs(argsInput);
  allowOnly(args, ["docId", "revision"]);
  const docId = requireString(args, "docId", 3, 64);
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(docId)) throw new ValidationError("docId 无效");
  const requestedRevision = optionalInteger(args, "revision", 1);
  const doc = await ctx.service.getDoc(ctx.principal, docId);
  if (requestedRevision !== undefined && requestedRevision !== doc.revision) {
    throw new ConflictError("SOURCE_REVISION_STALE", "源 revision 已变化，请重新读取", {
      docId,
      requestedRevision,
      currentRevision: doc.revision,
      contentHash: doc.contentHash
    });
  }
  const reasons = sourcePolicyReasons(doc.content);
  if (reasons.length > 0) {
    throw new CallerWikiError("SOURCE_QUARANTINED", "该源被安全策略隔离，不能通过调用方 MCP 读取", 409, { reasonCodes: reasons });
  }
  const lines = doc.content.split("\n");
  return {
    docId: doc.docId,
    revision: doc.revision,
    title: doc.title,
    type: doc.type,
    appliesTo: normalizeAppliesTo(doc.appliesTo),
    contentHash: doc.contentHash,
    lineCount: lines.length,
    locatorBase: `callerwiki://source/${doc.docId}@${doc.revision}`,
    content: doc.content,
    lines: lines.map((text, index) => ({
      line: index + 1,
      text,
      locator: locatorFor(doc.docId, doc.revision, index + 1, index + 1)
    })),
    attachmentCount: doc.attachments.length,
    note: "只读安全副本；不包含附件原始内容。"
  };
}

function normalizeIdempotentResponse(response: Record<string, unknown>, replayed: boolean): Record<string, unknown> {
  return { ...response, replayed };
}

function sanitizeDetails(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.slice(0, 50).map(sanitizeDetails);
  }
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    const blocked = new Set(["currentContent", "content", "raw", "text", "sourceContent", "path", "filePath", "token", "password", "secret", "apiKey", "authorization", "cookie"]);
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (blocked.has(key)) continue;
      if (typeof entry === "string" && entry.length > 1000) continue;
      result[key] = sanitizeDetails(entry);
    }
    return result;
  }
  return value;
}

export function sanitizeCallerError(error: unknown): CallerWikiError {
  if (error instanceof CallerWikiError) {
    const details = error.details ? sanitizeDetails(error.details) as Record<string, unknown> : undefined;
    return new CallerWikiError(error.code, error.message, error.httpStatus, details);
  }
  return new CallerWikiError("MCP_CALLER_TOOL_FAILED", "调用方 MCP 工具执行失败；未返回内部错误细节", 500);
}

async function audit(ctx: CallerToolContext, action: string, details: Record<string, unknown>): Promise<void> {
  await ctx.service.adapter.putRecord(
    "audit",
    `audit-${randomUUID()}`,
    {
      actorId: ctx.principal.id,
      action,
      at: new Date().toISOString(),
      details: redactSensitiveValue(details) as Record<string, unknown>
    },
    null
  );
}

async function runIdempotent(
  ctx: CallerToolContext,
  tool: string,
  args: Record<string, unknown>,
  action: () => Promise<Record<string, unknown>>
): Promise<Record<string, unknown>> {
  const key = idempotencyKeyFrom(args, false);
  if (!key) {
    return normalizeIdempotentResponse(await action(), false);
  }
  const withoutKey = { ...args };
  delete withoutKey.idempotencyKey;
  const requestHash = sha256Hex(stableStringify({ tool, input: withoutKey }));
  const keyHash = sha256Hex(`${ctx.principal.id}\n${tool}\n${key}`);
  const recordId = `mcp-idem-${keyHash}`;
  return ctx.service.adapter.withLock(`mcp-idem:${keyHash}`, async () => {
    const existing = await ctx.service.adapter.getRecord<IdempotencyRecord>(IDEMPOTENCY_COLLECTION, recordId);
    if (existing) {
      if (existing.value.requestHash !== requestHash) {
        throw new ConflictError("IDEMPOTENCY_CONFLICT", "同一幂等键被用于不同请求内容或参数");
      }
      if (existing.value.state === "completed" && existing.value.response) {
        return normalizeIdempotentResponse(existing.value.response, true);
      }
      if (existing.value.state === "failed" && existing.value.error) {
        const prior = existing.value.error;
        throw new CallerWikiError(prior.code, "该幂等键的上次请求失败；请用新的幂等键重试", prior.httpStatus, { ...(prior.details ?? {}), originalCode: prior.code });
      }
      throw new ConflictError("IDEMPOTENCY_IN_PROGRESS", "该幂等键的上次请求仍在执行，请稍后查询或使用新的幂等键");
    }
    const startedAt = new Date().toISOString();
    const baseRecord: IdempotencyRecord = {
      id: recordId,
      tool,
      principalId: ctx.principal.id,
      requestHash,
      state: "running",
      createdAt: startedAt
    };
    let stored = await ctx.service.adapter.putRecord<IdempotencyRecord>(IDEMPOTENCY_COLLECTION, recordId, baseRecord, null);
    try {
      const response = await action();
      stored = await ctx.service.adapter.putRecord<IdempotencyRecord>(
        IDEMPOTENCY_COLLECTION,
        recordId,
        { ...baseRecord, state: "completed", completedAt: new Date().toISOString(), response },
        stored.revision
      );
      await audit(ctx, "mcp.idempotency.completed", { tool, keyHash, requestHash });
      return normalizeIdempotentResponse(response, false);
    } catch (error) {
      const safe = sanitizeCallerError(error);
      await ctx.service.adapter.putRecord<IdempotencyRecord>(
        IDEMPOTENCY_COLLECTION,
        recordId,
        {
          ...baseRecord,
          state: "failed",
          completedAt: new Date().toISOString(),
          error: { code: safe.code, message: safe.message, httpStatus: safe.httpStatus, details: safe.details }
        },
        stored.revision
      );
      throw safe;
    }
  });
}

function safeIdempotencyFingerprint(args: Record<string, unknown>): string {
  const key = typeof args.idempotencyKey === "string" ? args.idempotencyKey : "";
  return sha256Hex(`mcp-caller-idempotency\n${key}`);
}

async function createSource(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  requirePolicyCapability(ctx.capabilities, SOURCE_WRITE_TOOL);
  if (!ctx.fns) throw new CallerWikiError("FNS_NOT_CONFIGURED", "缺少唯一 FNS 权威写入配置", 503);
  const args = asArgs(argsInput);
  allowOnly(args, ["path", "title", "type", "access", "appliesTo", "content", "confirmOwn", "idempotencyKey"]);
  const idempotencyKey = idempotencyKeyFrom(args, true) as string;
  const path = requireString(args, "path", 1, 300);
  if (!path.trim().toLowerCase().endsWith(".md") || path.includes("\\") || path.includes("\0")) {
    throw new ValidationError("path 必须为以 .md 结尾的合法相对路径");
  }
  const title = requireString(args, "title", 1, 120).trim();
  const type = requireString(args, "type", 1, 20);
  if (!["note", "manual", "reference", "meeting"].includes(type)) throw new ValidationError("type 无效");
  if (!Array.isArray(args.access) || args.access.length < 1 || args.access.length > 16 || args.access.some((entry) => typeof entry !== "string")) {
    throw new ValidationError("access 必须是 1-16 个字符串范围数组");
  }
  const access = [...new Set(args.access as string[])].sort();
  const allowedDataScopes = new Set(tokenDataScopes(ctx.principal));
  if (access.some((scope) => !allowedDataScopes.has(scope))) {
    throw new ForbiddenError("access 只能包含当前 token 自己的 dataScopes，不能选择身份或扩大范围");
  }
  const appliesTo = validateAppliesTo(args.appliesTo, "appliesTo");
  if (Object.keys(appliesTo).length === 0) throw new ValidationError("appliesTo 至少一个字段");
  const content = args.content;
  if (typeof content !== "string" || content.length > 524288) throw new ValidationError("content 必须是最大 512 KiB 的 Markdown 文本");
  if (args.confirmOwn !== true) throw new ValidationError("create_source 必须显式 confirmOwn=true");
  const reasons = sourcePolicyReasons(content);
  if (reasons.length > 0) {
    throw new ValidationError("新来源内容被安全策略拒绝", { reasonCodes: reasons });
  }
  const response = await runIdempotent(ctx, "create_source", args, async () => {
    const created = await ctx.fns!.createDocument(ctx.principal, {
      path,
      title,
      type: type as any,
      access,
      appliesTo,
      content,
      confirmOwn: true
    });
    await audit(ctx, "mcp.source.create", {
      docId: created.docId,
      revision: created.revision,
      contentHash: created.contentHash,
      idempotencyKeyHash: safeIdempotencyFingerprint(args)
    });
    return {
      docId: created.docId,
      revision: created.revision,
      contentHash: created.contentHash,
      title: created.title,
      type: created.type,
      access: created.access,
      appliesTo: created.appliesTo,
      idempotencyKey
    };
  });
  return response;
}

async function updateSource(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  requirePolicyCapability(ctx.capabilities, SOURCE_WRITE_TOOL);
  if (!ctx.fns) throw new CallerWikiError("FNS_NOT_CONFIGURED", "缺少唯一 FNS 权威写入配置", 503);
  const args = asArgs(argsInput);
  allowOnly(args, ["docId", "baseRevision", "baseContentHash", "content", "idempotencyKey"]);
  const idempotencyKey = idempotencyKeyFrom(args, true) as string;
  const docId = requireString(args, "docId", 3, 64);
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(docId)) throw new ValidationError("docId 无效");
  const baseRevision = requireInteger(args, "baseRevision", 1);
  const baseContentHash = optionalString(args, "baseContentHash", 64);
  if (baseContentHash !== undefined && !/^[a-f0-9]{64}$/.test(baseContentHash)) throw new ValidationError("baseContentHash 格式无效");
  const content = args.content;
  if (typeof content !== "string" || content.length < 1 || content.length > 524288) {
    throw new ValidationError("content 必须是最大 512 KiB 的 Markdown 文本");
  }
  const response = await runIdempotent(ctx, "update_source", args, async () => {
    const current = await ctx.service.getDoc(ctx.principal, docId);
    const currentReasons = sourcePolicyReasons(current.content);
    if (currentReasons.length > 0) {
      throw new CallerWikiError("SOURCE_QUARANTINED", "当前源被安全策略隔离，不能通过调用方 MCP 修改", 409, { reasonCodes: currentReasons });
    }
    if (baseContentHash !== undefined && current.contentHash !== baseContentHash) {
      throw new ConflictError("SOURCE_CONTENT_HASH_MISMATCH", "baseContentHash 与当前源不一致，请重新读取", {
        docId,
        currentRevision: current.revision,
        currentHash: current.contentHash
      });
    }
    if (baseRevision !== current.revision) {
      throw new ConflictError("REVISION_CONFLICT", "版本冲突：update_source 基于旧 revision，已拒绝静默覆盖", {
        docId,
        expectedRevision: baseRevision,
        currentRevision: current.revision,
        currentHash: current.contentHash
      });
    }
    const proposedReasons = sourcePolicyReasons(content);
    if (proposedReasons.length > 0) {
      throw new ValidationError("新来源内容被安全策略拒绝", { reasonCodes: proposedReasons });
    }
    const saved = await ctx.fns!.saveDocument(ctx.principal, docId, { baseRevision, content });
    await audit(ctx, "mcp.source.update", {
      docId,
      baseRevision,
      revision: saved.revision,
      contentHash: saved.contentHash,
      idempotencyKeyHash: safeIdempotencyFingerprint(args)
    });
    return {
      docId: saved.docId,
      revision: saved.revision,
      contentHash: saved.contentHash,
      title: saved.title,
      appliesTo: saved.appliesTo,
      idempotencyKey
    };
  });
  return response;
}

interface ParsedCitation {
  docId: string;
  revision: number;
  lineStart: number;
  lineEnd: number;
  quoteHash?: string;
}

function parseCitation(value: unknown): ParsedCitation {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new ValidationError("citation 必须是对象");
  const raw = value as Record<string, unknown>;
  allowOnly(raw, ["locator", "docId", "revision", "lineStart", "lineEnd", "quoteHash"]);
  let parsed: Omit<ParsedCitation, "quoteHash">;
  if (raw.locator !== undefined) {
    if (typeof raw.locator !== "string") throw new ValidationError("citation.locator 必须为字符串");
    const match = /^callerwiki:\/\/source\/([a-z0-9][a-z0-9-]{2,63})@(\d+)#L(\d+)-L(\d+)$/.exec(raw.locator);
    if (!match) throw new ValidationError("citation.locator 格式无效");
    parsed = {
      docId: match[1] as string,
      revision: Number(match[2]),
      lineStart: Number(match[3]),
      lineEnd: Number(match[4])
    };
    if (locatorFor(parsed.docId, parsed.revision, parsed.lineStart, parsed.lineEnd) !== raw.locator) {
      throw new ValidationError("citation.locator 不是规范 locator");
    }
    for (const field of ["docId", "revision", "lineStart", "lineEnd"] as const) {
      if (raw[field] !== undefined && raw[field] !== parsed[field]) {
        throw new ValidationError("citation.locator 与直接字段不一致");
      }
    }
  } else {
    for (const field of ["docId", "revision", "lineStart", "lineEnd", "quoteHash"] as const) {
      if (raw[field] === undefined) throw new ValidationError("citation 直接形式需要 locator 或 docId/revision/lineStart/lineEnd/quoteHash");
    }
    if (typeof raw.docId !== "string" || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(raw.docId)) throw new ValidationError("citation.docId 无效");
    parsed = {
      docId: raw.docId,
      revision: requireInteger(raw, "revision", 1),
      lineStart: requireInteger(raw, "lineStart", 1),
      lineEnd: requireInteger(raw, "lineEnd", 1)
    };
  }
  let quoteHash: string | undefined;
  if (raw.quoteHash !== undefined) {
    if (typeof raw.quoteHash !== "string" || !/^[a-f0-9]{64}$/.test(raw.quoteHash)) throw new ValidationError("citation.quoteHash 必须为 64 位小写 SHA-256");
    quoteHash = raw.quoteHash;
  }
  return { ...parsed, quoteHash };
}

function frontmatterEnd(raw: string): number {
  const lines = raw.replace(/^\uFEFF/, "").split("\n");
  if (lines[0]?.trim() !== "---") return 0;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index]?.trim() === "---") return index + 1;
  }
  return 0;
}

async function verifyCitations(
  rawCitations: unknown,
  expectedAppliesTo: AppliesTo,
  ctx: CallerToolContext
): Promise<{ evidence: EvidenceRef[]; access: string[]; baseSourceRevisions: Record<string, number>; docs: Map<string, { access: string[]; appliesTo: AppliesTo }> }> {
  if (!Array.isArray(rawCitations) || rawCitations.length < 1 || rawCitations.length > MAX_CITATIONS) {
    throw new ValidationError("citations 必须是 1-16 项数组");
  }
  const parsed = rawCitations.map(parseCitation);
  const evidence: EvidenceRef[] = [];
  const seen = new Set<string>();
  const baseSourceRevisions: Record<string, number> = {};
  const docs = new Map<string, { access: string[]; appliesTo: AppliesTo }>();
  for (const citation of parsed) {
    if (citation.lineStart < 1 || citation.lineEnd < citation.lineStart) {
      throw new ValidationError("citation 行号范围无效");
    }
    const doc = await ctx.service.getDoc(ctx.principal, citation.docId);
    const reasons = sourcePolicyReasons(doc.content);
    if (reasons.length > 0) {
      throw new CallerWikiError("CITATIONS_SOURCE_QUARANTINED", "引用来源被安全策略隔离，候选被拒绝", 409, { docId: doc.docId, reasonCodes: reasons });
    }
    if (citation.revision !== doc.revision) {
      throw new ConflictError("CITATION_REVISION_STALE", "引用不是当前源 revision，必须重新读取后再提交", {
        docId: doc.docId,
        requestedRevision: citation.revision,
        currentRevision: doc.revision
      });
    }
    const lines = doc.content.split("\n");
    if (citation.lineEnd > lines.length) throw new ValidationError("citation 行号超出当前源范围");
    if (citation.lineStart <= frontmatterEnd(doc.content)) throw new ValidationError("citation 不能以 YAML frontmatter 作为事实证据");
    const quote = lines.slice(citation.lineStart - 1, citation.lineEnd).join("\n").trim();
    if (quote.length === 0) throw new ValidationError("citation 行段为空");
    const computedQuoteHash = sha256Hex(quote);
    if (citation.quoteHash !== undefined && citation.quoteHash !== computedQuoteHash) {
      throw new ConflictError("CITATION_QUOTE_HASH_MISMATCH", "citation.quoteHash 与服务器当前源行段不匹配", {
        docId: doc.docId,
        revision: doc.revision,
        lineStart: citation.lineStart,
        lineEnd: citation.lineEnd
      });
    }
    const normalizedApplies = normalizeAppliesTo(doc.appliesTo);
    if (stableStringify(normalizedApplies) !== stableStringify(expectedAppliesTo)) {
      throw new ConflictError("CITATION_APPLIES_TO_MISMATCH", "候选 appliesTo 必须与每个引用来源完全一致", { docId: doc.docId });
    }
    docs.set(doc.docId, { access: [...doc.access], appliesTo: normalizedApplies });
    baseSourceRevisions[doc.docId] = doc.revision;
    const key = `${doc.docId}@${doc.revision}#${citation.lineStart}-${citation.lineEnd}`;
    if (seen.has(key)) continue;
    seen.add(key);
    evidence.push({
      docId: doc.docId,
      revision: doc.revision,
      path: doc.path,
      lineStart: citation.lineStart,
      lineEnd: citation.lineEnd,
      quote,
      quoteSha256: computedQuoteHash,
      sourceContentHash: doc.contentHash,
      locator: locatorFor(doc.docId, doc.revision, citation.lineStart, citation.lineEnd)
    });
  }
  const accesses = [...docs.values()].map((doc) => new Set(doc.access));
  let access = accesses.length > 0 ? [...accesses[0]!] : [];
  for (const scopes of accesses.slice(1)) access = access.filter((scope) => scopes.has(scope));
  access = [...new Set(access)].sort();
  if (access.length === 0) {
    throw new ConflictError("ACCESS_INTERSECTION_EMPTY", "引用来源的访问范围交集为空，不能生成候选");
  }
  return { evidence, access, baseSourceRevisions, docs };
}

function validateAnchor(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,159}$/.test(value)) {
    throw new ValidationError(`${label} 必须是 3-160 位稳定锚点（字母数字/._:-）`);
  }
  return value;
}

function normalizePlain(value: unknown, max: number, label: string): string {
  if (typeof value !== "string") throw new ValidationError(`${label} 必须为字符串`);
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length === 0 || normalized.length > max) throw new ValidationError(`${label} 长度无效`);
  return normalized;
}

function callerProvenanceFor(ctx: CallerToolContext, args: Record<string, unknown>, now: string): CallerProvenance {
  const modelName = typeof args.modelName === "string" && args.modelName.trim() !== "" ? args.modelName.trim().slice(0, 80) : null;
  return {
    source: "mcp-caller",
    modelName,
    submittedBy: ctx.principal.id,
    submittedAt: now,
    idempotencyKeyHash: safeIdempotencyFingerprint(args)
  };
}

function callerCandidateHash(candidate: Omit<Candidate, "id" | "candidateHash" | "createdAt" | "status">): string {
  return sha256Hex(stableStringify({
    itemId: candidate.itemId,
    itemKey: candidate.itemKey,
    kind: candidate.kind,
    operation: candidate.operation,
    title: candidate.title,
    statement: candidate.statement,
    appliesTo: candidate.appliesTo,
    access: candidate.access,
    ...(candidate.fromKey ? { fromKey: candidate.fromKey } : {}),
    ...(candidate.toKey ? { toKey: candidate.toKey } : {}),
    evidence: candidate.evidence,
    baseSourceRevisions: candidate.baseSourceRevisions,
    baseItemVersion: candidate.baseItemVersion,
    proposedVersion: candidate.proposedVersion,
    previousHash: candidate.previousHash,
    checks: candidate.checks,
    quarantined: candidate.quarantined,
    quarantineReasons: candidate.quarantineReasons,
    simulated: candidate.simulated,
    engine: candidate.engine
  }));
}

function withCallerIdentity(input: Omit<Candidate, "id" | "candidateHash" | "createdAt" | "status">, now: string): Candidate {
  const candidateHash = callerCandidateHash(input);
  return {
    ...input,
    id: `cand-${candidateHash.slice(0, 16)}`,
    candidateHash,
    status: "pending",
    createdAt: now
  };
}

function suggestedCallerCandidate(
  ctx: CallerToolContext,
  args: Record<string, unknown>,
  itemKey: string,
  kind: ItemKind,
  appliesTo: AppliesTo,
  now: string
): Omit<Candidate, "id" | "candidateHash" | "createdAt" | "status"> {
  return {
    itemId: itemIdFor(kind, itemKey, appliesTo),
    itemKey,
    kind,
    operation: "upsert",
    title: "",
    statement: "",
    appliesTo,
    access: [],
    evidence: [],
    baseSourceRevisions: {},
    baseItemVersion: 0,
    proposedVersion: 1,
    previousHash: null,
    checks: { evidenceVerified: false, secretScan: "clean", accessValid: true, baseCurrentAtCompile: true },
    quarantined: true,
    quarantineReasons: ["candidate-not-ready"],
    simulated: false,
    engine: CALLER_ENGINE,
    compilerProvenance: {
      provider: "external-caller",
      model: typeof args.modelName === "string" && args.modelName.trim() ? args.modelName.trim().slice(0, 80) : "caller-model-unspecified",
      upstreamVersion: null,
      slug: itemKey,
      upstreamCandidateId: "caller-mcp-evidence-v1",
      generatedAt: null,
      promptVersion: null
    },
    callerProvenance: callerProvenanceFor(ctx, args, now)
  };
}

async function submitKnowledgeCandidate(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  requirePolicyCapability(ctx.capabilities, PROPOSAL_WRITE_TOOL);
  const args = asArgs(argsInput);
  allowOnly(args, [
    "operation",
    "kind",
    "itemKey",
    "title",
    "statement",
    "appliesTo",
    "fromKey",
    "toKey",
    "citations",
    "baseItemVersion",
    "modelName",
    "idempotencyKey"
  ]);
  const operation = args.operation === undefined ? "upsert" : args.operation;
  if (operation !== "upsert" && operation !== "withdraw") throw new ValidationError("operation 必须是 upsert 或 withdraw");
  const kindRaw = args.kind;
  if (kindRaw !== "fact" && kindRaw !== "manual" && kindRaw !== "relation") throw new ValidationError("kind 必须是 fact/manual/relation");
  const kind: ItemKind = kindRaw;
  const itemKey = validateAnchor(args.itemKey, "itemKey");
  let title = normalizePlain(args.title, MAX_TITLE_CHARS, "title");
  let statement = normalizePlain(args.statement, MAX_STATEMENT_CHARS, "statement");
  const appliesTo = validateAppliesTo(args.appliesTo, "appliesTo");
  const modelName = args.modelName === undefined ? undefined : requireString(args, "modelName", 1, 80).trim();
  const textReasons = sourcePolicyReasons(`${title}\n${statement}`);
  if (textReasons.length > 0) {
    throw new ValidationError("候选文本被安全策略拒绝（含疑似凭据或提示注入模式），未创建候选", { reasonCodes: textReasons });
  }
  if (kind === "relation") {
    if (args.fromKey === undefined || args.toKey === undefined) throw new ValidationError("relation 候选必须包含 fromKey 与 toKey");
  } else if (args.fromKey !== undefined || args.toKey !== undefined) {
    throw new ValidationError("只有 relation 候选可以包含 fromKey/toKey");
  }
  const fromKey = kind === "relation" ? validateAnchor(args.fromKey, "fromKey") : undefined;
  const toKey = kind === "relation" ? validateAnchor(args.toKey, "toKey") : undefined;
  const baseItemVersionInput = optionalInteger(args, "baseItemVersion", 0);
  const response = await runIdempotent(ctx, "submit_knowledge_candidate", args, async () => {
    const now = new Date().toISOString();
    const items = (await ctx.service.adapter.listRecords<KnowledgeItem>("items")).map((record) => record.value);
    const candidates = (await ctx.service.adapter.listRecords<Candidate>("candidates")).map((record) => record.value);
    const itemId = itemIdFor(kind, itemKey, appliesTo);
    const collision = items.find((item) => item.itemKey === itemKey && item.itemId !== itemId);
    if (collision) throw new ConflictError("ITEM_KEY_COLLISION", "stable itemKey 已属于其它 itemId（kind/appliesTo 不一致）", { itemKey });
    const pendingCollision = candidates.find((candidate) => candidate.status === "pending" && candidate.itemKey === itemKey && candidate.itemId !== itemId);
    if (pendingCollision) throw new ConflictError("ITEM_KEY_COLLISION", "存在同 anchor 但不同身份的待审候选", { itemKey });

    if (operation === "withdraw") {
      const current = items.find((item) => item.itemId === itemId);
      if (!current || current.status !== "published") throw new NotFoundError("要撤回的已发布知识项不存在或当前无权访问");
      if (!canAccess(current.access, ctx.principal.scopes)) throw new NotFoundError("要撤回的已发布知识项不存在或当前无权访问");
      if (baseItemVersionInput !== undefined && baseItemVersionInput !== current.version) {
        throw new ConflictError("ITEM_VERSION_CONFLICT", "撤回提案基于旧 item version", {
          itemId,
          expectedVersion: baseItemVersionInput,
          currentVersion: current.version
        });
      }
      const baseSourceRevisions: Record<string, number> = {};
      for (const evidence of current.evidence) {
        const doc = await ctx.service.getDoc(ctx.principal, evidence.docId);
        if (doc.revision !== evidence.revision) {
          throw new ConflictError("WITHDRAW_PROPOSAL_STALE", "源已变化，请先重新同步/读取后再提交撤回提案", { docId: evidence.docId });
        }
        baseSourceRevisions[doc.docId] = doc.revision;
      }
      const candidate = withCallerIdentity({
        ...suggestedCallerCandidate(ctx, { ...args, modelName }, itemKey, kind, appliesTo, now),
        title: current.title,
        statement: normalizePlain(statement, MAX_STATEMENT_CHARS, "statement"),
        access: [...current.access].sort(),
        ...(current.fromKey ? { fromKey: current.fromKey } : {}),
        ...(current.toKey ? { toKey: current.toKey } : {}),
        evidence: current.evidence.map((entry) => ({ ...entry })),
        baseSourceRevisions,
        baseItemVersion: current.version,
        proposedVersion: current.version + 1,
        previousHash: itemContentHash(current),
        checks: { evidenceVerified: true, secretScan: "clean", accessValid: true, baseCurrentAtCompile: true },
        quarantined: false,
        quarantineReasons: [],
        operation: "withdraw"
      }, now);
      const existing = candidates.find((entry) => entry.id === candidate.id);
      if (existing) return candidateResponse(existing, true);
      await commitCallerCandidate(ctx, candidate, candidates, now);
      return candidateResponse(candidate, false);
    }

    const { evidence, access, baseSourceRevisions } = await verifyCitations(args.citations, appliesTo, ctx);
    const current = items.find((item) => item.itemId === itemId) ?? null;
    if (current?.status === "withdrawn") throw new ConflictError("ITEM_WITHDRAWN", "该 anchor 已撤回，不能悄然复活；请重新提交明确提案或联系 reviewer");
    if (!current && baseItemVersionInput !== undefined && baseItemVersionInput !== 0) {
      throw new ConflictError("ITEM_VERSION_CONFLICT", "新知识项的 baseItemVersion 应为 0", { itemId, expectedVersion: baseItemVersionInput });
    }
    if (current && baseItemVersionInput !== undefined && baseItemVersionInput !== current.version) {
      throw new ConflictError("ITEM_VERSION_CONFLICT", "候选基于旧 item version", {
        itemId,
        expectedVersion: baseItemVersionInput,
        currentVersion: current.version
      });
    }
    const baseItemVersion = current?.version ?? 0;
    const modelForProvenance = modelName || "caller-model-unspecified";
    const candidate = withCallerIdentity({
      ...suggestedCallerCandidate(ctx, { ...args, modelName }, itemKey, kind, appliesTo, now),
      title,
      statement,
      access,
      ...(fromKey ? { fromKey } : {}),
      ...(toKey ? { toKey } : {}),
      evidence,
      baseSourceRevisions,
      baseItemVersion,
      proposedVersion: baseItemVersion + 1,
      previousHash: current ? itemContentHash(current) : null,
      checks: { evidenceVerified: true, secretScan: "clean", accessValid: true, baseCurrentAtCompile: true },
      quarantined: false,
      quarantineReasons: [],
      compilerProvenance: {
        provider: "external-caller",
        model: modelForProvenance,
        upstreamVersion: null,
        slug: itemKey,
        upstreamCandidateId: "caller-mcp-evidence-v1",
        generatedAt: null,
        promptVersion: null
      },
      callerProvenance: {
        ...callerProvenanceFor(ctx, { ...args, modelName }, now),
        modelName: modelName ?? null
      }
    }, now);
    const existing = candidates.find((entry) => entry.id === candidate.id);
    if (existing) return candidateResponse(existing, true);
    await commitCallerCandidate(ctx, candidate, candidates, now);
    await audit(ctx, "mcp.candidate.submit", {
      candidateId: candidate.id,
      itemId: candidate.itemId,
      operation: "upsert",
      evidenceCount: evidence.length,
      idempotencyKeyHash: safeIdempotencyFingerprint(args)
    });
    return candidateResponse(candidate, false);
  });
  return response;
}

function candidateResponse(candidate: Candidate, reused: boolean): Record<string, unknown> {
  return {
    candidateId: candidate.id,
    status: candidate.status,
    itemId: candidate.itemId,
    itemKey: candidate.itemKey,
    operation: candidate.operation,
    proposedVersion: candidate.proposedVersion,
    requiresReview: candidate.status === "pending",
    reusedExisting: reused,
    candidate
  };
}

async function commitCallerCandidate(ctx: CallerToolContext, candidate: Candidate, candidates: Candidate[], now: string): Promise<void> {
  await ctx.service.adapter.withLock("knowledge-write", async () => {
    const current = await ctx.service.adapter.listRecords<Candidate>("candidates");
    for (const record of current) {
      if (record.value.status === "pending" && record.value.itemId === candidate.itemId && record.value.id !== candidate.id) {
        await ctx.service.adapter.putRecord<Candidate>(
          "candidates",
          record.key,
          { ...record.value, status: "superseded", decidedAt: now, decisionReason: "被新调用方提案取代" },
          record.revision
        );
      }
    }
    if (!current.some((record) => record.key === candidate.id)) {
      await ctx.service.adapter.putRecord("candidates", candidate.id, candidate, null);
    }
  });
  void candidates;
}

function candidateVisibleForReviewer(candidate: Candidate, principal: Principal): boolean {
  return canAccess(candidate.access, principal.scopes);
}

async function getKnowledgeCandidate(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  const args = asArgs(argsInput);
  allowOnly(args, ["candidateId"]);
  const candidateId = requireString(args, "candidateId", 1, 200);
  const record = await ctx.service.adapter.getRecord<Candidate>("candidates", candidateId);
  if (!record) throw new NotFoundError("候选不存在或当前 token 不可见");
  const candidate = record.value;
  const reviewer = ctx.capabilities.has(PROPOSAL_REVIEW_TOOL) && candidateVisibleForReviewer(candidate, ctx.principal);
  const own = ctx.capabilities.has(PROPOSAL_WRITE_TOOL) && candidate.callerProvenance?.submittedBy === ctx.principal.id;
  if (!reviewer && !own) throw new NotFoundError("候选不存在或当前 token 不可见");
  return { candidate, visibleAs: reviewer ? "reviewer" : "submitter" };
}

async function listKnowledgeCandidates(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  requirePolicyCapability(ctx.capabilities, PROPOSAL_REVIEW_TOOL);
  const args = argsInput === undefined ? {} : asArgs(argsInput);
  allowOnly(args, ["status", "limit"]);
  const status = args.status === undefined ? "pending" : args.status;
  if (!["pending", "approved", "rejected", "superseded"].includes(status as string)) throw new ValidationError("status 无效");
  const limit = optionalInteger(args, "limit", 1, 50) ?? 20;
  const all = (await ctx.service.adapter.listRecords<Candidate>("candidates"))
    .map((record) => record.value)
    .filter((candidate) => candidate.status === status && candidateVisibleForReviewer(candidate, ctx.principal))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id));
  const candidates = all.slice(0, limit);
  return { status, candidates, returned: candidates.length, totalVisible: all.length, hasMore: all.length > candidates.length };
}

async function reviewKnowledgeCandidate(argsInput: unknown, ctx: CallerToolContext): Promise<Record<string, unknown>> {
  requirePolicyCapability(ctx.capabilities, PROPOSAL_REVIEW_TOOL);
  const args = asArgs(argsInput);
  allowOnly(args, ["candidateId", "decision", "reason", "idempotencyKey"]);
  const candidateId = requireString(args, "candidateId", 1, 200);
  const decision = args.decision;
  if (decision !== "approve" && decision !== "reject") throw new ValidationError("decision 必须是 approve 或 reject");
  const reason = args.reason === undefined ? undefined : requireString(args, "reason", 0, 500);
  const record = await ctx.service.adapter.getRecord<Candidate>("candidates", candidateId);
  if (!record || !candidateVisibleForReviewer(record.value, ctx.principal)) {
    throw new NotFoundError("候选不存在或不在当前 reviewer token 数据范围");
  }
  const response = await runIdempotent(ctx, "review_knowledge_candidate", args, async () => {
    const current = await ctx.service.getCandidate(ctx.principal, candidateId);
    if (!candidateVisibleForReviewer(current, ctx.principal)) {
      throw new NotFoundError("候选不存在或不在当前 reviewer token 数据范围");
    }
    if (decision === "approve") {
      const item = await ctx.service.approveCandidate(ctx.principal, candidateId, reason);
      await audit(ctx, "mcp.candidate.review", { candidateId, decision, itemId: item.itemId, version: item.version });
      return {
        decision: "approved",
        candidateId,
        itemId: item.itemId,
        version: item.version,
        status: item.status,
        item
      };
    }
    const rejected = await ctx.service.rejectCandidate(ctx.principal, candidateId, reason);
    await audit(ctx, "mcp.candidate.review", { candidateId, decision: "rejected", candidateStatus: rejected.status });
    return { decision: "rejected", candidateId, status: rejected.status, candidate: rejected };
  });
  return response;
}

export async function callCallerTool(
  toolName: string,
  argsInput: unknown,
  ctx: CallerToolContext
): Promise<Record<string, unknown>> {
  const required = capabilitiesForCallerTool(toolName);
  if (required.length === 0) throw new ValidationError("调用方工具不存在");
  if (!required.some((capability) => ctx.capabilities.has(capability))) {
    throw new ForbiddenError(`缺少工具所需权限：${required.join(" 或 ")}`);
  }
  if (!ctx.fns) throw new CallerWikiError("FNS_NOT_CONFIGURED", "调用方写/读源工具需要唯一 FNS 权威配置", 503);
  try {
    switch (toolName) {
      case "list_sources": return await listSources(argsInput, ctx);
      case "get_source": return await getSource(argsInput, ctx);
      case "create_source": return await createSource(argsInput, ctx);
      case "update_source": return await updateSource(argsInput, ctx);
      case "submit_knowledge_candidate": return await submitKnowledgeCandidate(argsInput, ctx);
      case "get_knowledge_candidate": return await getKnowledgeCandidate(argsInput, ctx);
      case "list_knowledge_candidates": return await listKnowledgeCandidates(argsInput, ctx);
      case "review_knowledge_candidate": return await reviewKnowledgeCandidate(argsInput, ctx);
      default: throw new ValidationError("调用方工具不存在");
    }
  } catch (error) {
    throw sanitizeCallerError(error);
  }
}
