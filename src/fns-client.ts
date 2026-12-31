import fs from "node:fs";
import { CallerWikiError } from "./errors.ts";
import { normalizeFolderPath } from "./folder-domain.ts";
import { sha256Hex, stableStringify } from "./hash.ts";

export const FNS_VERSION = "3.7.2";
export const FNS_CLIENT_HEADER = "WebGui";
export const FNS_CLIENT_NAME = "CallerWiki";
export const FNS_MAX_PAGE_SIZE = 100;
export const FNS_MAX_ATTACHMENT_BYTES = 512 * 1024;
export const FNS_MAX_TOTAL_ATTACHMENT_BYTES = 32 * 1024 * 1024;
const MAX_JSON_BYTES = 16 * 1024 * 1024;

export interface FnsConfig {
  baseUrl: string;
  vault: string;
  token: string;
  timeoutMs: number;
  pageSize: number;
  maxAttachmentBytes: number;
}

export interface FnsNoteListEntry {
  path: string;
  pathHash?: string;
  revision: number;
}

export interface FnsNote extends FnsNoteListEntry {
  content: string;
}

export interface FnsFileListEntry {
  path: string;
  pathHash?: string;
  contentHash?: string;
  size?: number;
}

export interface FnsDownloadedFile extends FnsFileListEntry {
  data: Buffer;
  sha256: string;
}

export interface FnsNotesSnapshot {
  notes: FnsNote[];
  fingerprint: string;
  pagesRead: number;
  pageSize: number;
}

export interface FnsFilesSnapshot {
  files: FnsDownloadedFile[];
  fingerprint: string;
  pagesRead: number;
  pageSize: number;
}

export interface FnsWriteResult {
  path?: string;
  pathHash?: string;
  revision?: number;
}

export interface FnsFolderNode {
  path: string;
  name: string;
  children: FnsFolderNode[];
}

export interface FnsFolderTree {
  folders: FnsFolderNode[];
  rootNoteCount?: number;
  rootFileCount?: number;
}

export interface FnsFolderResult {
  path?: string;
  pathHash?: string;
}

export class FnsClientError extends CallerWikiError {
  upstreamCode: number | null;
  retryable: boolean;

  constructor(code: string, message: string, httpStatus: number, upstreamCode: number | null = null, retryable = false) {
    super(code, message, httpStatus);
    this.upstreamCode = upstreamCode;
    this.retryable = retryable;
  }
}

function privateDeploymentHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host === "::1") {
    return true;
  }
  if (/^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(host)) {
    return true;
  }
  if (/^10\.(?:\d{1,3}\.){2}\d{1,3}$/.test(host)) {
    return true;
  }
  if (/^192\.168\.(?:\d{1,3}\.)\d{1,3}$/.test(host)) {
    return true;
  }
  const match = /^172\.(\d{1,3})\.(?:\d{1,3}\.)\d{1,3}$/.exec(host);
  if (match && Number(match[1]) >= 16 && Number(match[1]) <= 31) {
    return true;
  }
  if (/^(?:fc|fd)[0-9a-f:]+$/.test(host)) {
    return true;
  }
  if (!host.includes(".") && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(host)) {
    return true;
  }
  return host.endsWith(".internal") || host.endsWith(".local") || host.endsWith(".lan");
}

export function validateFnsConfig(input: {
  baseUrl: string;
  vault: string;
  token: string;
  timeoutMs?: number;
  pageSize?: number;
  maxAttachmentBytes?: number;
}): FnsConfig {
  let url: URL;
  try {
    url = new URL(input.baseUrl);
  } catch {
    throw new FnsClientError("FNS_CONFIG_INVALID", "CALLERWIKI_FNS_URL 不是合法 URL", 503);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new FnsClientError("FNS_CONFIG_INVALID", "FNS 地址不得包含凭据、查询参数或片段", 503);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new FnsClientError("FNS_CONFIG_INVALID", "FNS 地址仅允许 http/https", 503);
  }
  if (!privateDeploymentHost(url.hostname)) {
    throw new FnsClientError("FNS_PUBLIC_URL_FORBIDDEN", "FNS 只允许已配置的私有部署地址", 503);
  }
  const vault = input.vault.trim();
  if (vault.length === 0 || vault.length > 100 || /[\0\r\n/\\]/.test(vault)) {
    throw new FnsClientError("FNS_CONFIG_INVALID", "CALLERWIKI_FNS_VAULT 必须是一个明确且唯一的 vault 名称", 503);
  }
  const token = input.token.trim();
  if (token.length < 16 || /[\r\n\0]/.test(token)) {
    throw new FnsClientError("FNS_CONFIG_INVALID", "FNS 运行期 token 缺失或格式无效", 503);
  }
  const timeoutMs = input.timeoutMs ?? 8_000;
  const pageSize = input.pageSize ?? 50;
  const maxAttachmentBytes = input.maxAttachmentBytes ?? FNS_MAX_ATTACHMENT_BYTES;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > 60_000) {
    throw new FnsClientError("FNS_CONFIG_INVALID", "FNS timeout 必须在 500-60000ms", 503);
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > FNS_MAX_PAGE_SIZE) {
    throw new FnsClientError("FNS_CONFIG_INVALID", "FNS pageSize 必须在 1-100", 503);
  }
  if (!Number.isInteger(maxAttachmentBytes) || maxAttachmentBytes < 1 || maxAttachmentBytes > 8 * 1024 * 1024) {
    throw new FnsClientError("FNS_CONFIG_INVALID", "FNS 附件大小上限无效", 503);
  }
  return {
    baseUrl: `${url.origin}${url.pathname.replace(/\/+$/, "")}`,
    vault,
    token,
    timeoutMs,
    pageSize,
    maxAttachmentBytes
  };
}

/**
 * Token is read only from the server runtime environment or a mode-checked secret file.
 * There is deliberately no browser/header/URL argument to this function.
 */
export function fnsConfigFromEnv(env: Record<string, string | undefined> = process.env): FnsConfig {
  const baseUrl = env.CALLERWIKI_FNS_URL?.trim() ?? "";
  const vault = env.CALLERWIKI_FNS_VAULT?.trim() ?? "";
  const inlineToken = env.CALLERWIKI_FNS_TOKEN?.trim() ?? "";
  const tokenFile = env.CALLERWIKI_FNS_TOKEN_FILE?.trim() ?? "";
  if (inlineToken && tokenFile) {
    throw new FnsClientError("FNS_CONFIG_INVALID", "CALLERWIKI_FNS_TOKEN 与 CALLERWIKI_FNS_TOKEN_FILE 只能配置一个", 503);
  }
  let token = inlineToken;
  if (tokenFile) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(tokenFile);
    } catch {
      throw new FnsClientError("FNS_TOKEN_FILE_UNREADABLE", "无法读取 CALLERWIKI_FNS_TOKEN_FILE", 503);
    }
    if (!stat.isFile()) {
      throw new FnsClientError("FNS_TOKEN_FILE_UNREADABLE", "CALLERWIKI_FNS_TOKEN_FILE 必须指向普通 secret 文件", 503);
    }
    if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
      throw new FnsClientError("FNS_TOKEN_FILE_PERMISSIONS", "FNS token secret 文件必须仅属主可读写（0600）", 503);
    }
    try {
      token = fs.readFileSync(tokenFile, "utf8").trim();
    } catch {
      throw new FnsClientError("FNS_TOKEN_FILE_UNREADABLE", "无法读取 CALLERWIKI_FNS_TOKEN_FILE", 503);
    }
  }
  return validateFnsConfig({
    baseUrl,
    vault,
    token,
    timeoutMs: env.CALLERWIKI_FNS_TIMEOUT_MS ? Number(env.CALLERWIKI_FNS_TIMEOUT_MS) : undefined,
    pageSize: env.CALLERWIKI_FNS_PAGE_SIZE ? Number(env.CALLERWIKI_FNS_PAGE_SIZE) : undefined,
    maxAttachmentBytes: env.CALLERWIKI_FNS_MAX_ATTACHMENT_BYTES ? Number(env.CALLERWIKI_FNS_MAX_ATTACHMENT_BYTES) : undefined
  });
}

/** Strict path rules shared by fixtures and production clients. Chinese and ordinary spaces are valid. */
export function validateFnsPath(input: string, kind: "note" | "file"): string {
  if (typeof input !== "string" || input.length === 0 || input.length > 240) {
    throw new FnsClientError("FNS_PATH_INVALID", "FNS 路径长度无效", 502);
  }
  if (/[\0-\x1f\x7f\\]/.test(input) || input.startsWith("/") || /^[A-Za-z]:/.test(input)) {
    throw new FnsClientError("FNS_PATH_INVALID", "FNS 路径包含非法字符、绝对前缀或反斜杠", 502);
  }
  if (input.includes("://") || input.endsWith("/")) {
    throw new FnsClientError("FNS_PATH_INVALID", "FNS 路径必须是普通相对路径", 502);
  }
  const segments = input.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === ".." || segment.length > 120)) {
    throw new FnsClientError("FNS_PATH_INVALID", "FNS 路径包含空段、遍历段或过长目录名", 502);
  }
  for (const segment of segments) {
    const lower = segment.toLowerCase();
    if (
      lower === ".git" ||
      lower === ".obsidian" ||
      lower === ".trash" ||
      lower === "node_modules" ||
      lower === "dist" ||
      lower === "build" ||
      lower === "target" ||
      lower === "__pycache__" ||
      lower.startsWith(".callerwiki-") ||
      lower.endsWith(".tmp")
    ) {
      throw new FnsClientError("FNS_PATH_RESERVED", "FNS 路径落在保留目录或构建产物中", 502);
    }
  }
  if (kind === "note" && !input.toLowerCase().endsWith(".md")) {
    throw new FnsClientError("FNS_PATH_INVALID", "FNS 笔记路径必须以 .md 结尾", 502);
  }
  return input;
}

/**
 * FNS 3.7.2 path hash (pkg/util.EncodeHash32): signed 32-bit Java-style hash over
 * UTF-16 code units. The real 3.7.2 rename handler has been observed to require
 * both oldPathHash and pathHash explicitly in the request even though the DTO
 * documents them as optional and the fixture filled them on the server.
 */
export function fnsPathHash(input: string): string {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash << 5) - hash + input.charCodeAt(index)) | 0;
  }
  return String(hash);
}

function toRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeNote(value: unknown, requireContent: boolean): FnsNote {
  const record = toRecord(value);
  if (!record || typeof record.path !== "string") {
    throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS note 响应缺少 path", 502);
  }
  const path = validateFnsPath(record.path, "note");
  if (!Number.isInteger(record.revision) || (record.revision as number) < 1) {
    throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS note 响应缺少正整数 revision", 502);
  }
  const note: FnsNote = {
    path,
    revision: record.revision as number,
    content: ""
  };
  if (typeof record.pathHash === "string" && record.pathHash.length > 0) {
    note.pathHash = record.pathHash;
  }
  if (requireContent) {
    if (typeof record.content !== "string") {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS note 响应缺少 Markdown content", 502);
    }
    note.content = record.content;
  }
  return note;
}

function normalizeFileEntry(value: unknown): FnsFileListEntry {
  const record = toRecord(value);
  if (!record || typeof record.path !== "string") {
    throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS file 列表项缺少 path", 502);
  }
  const entry: FnsFileListEntry = { path: validateFnsPath(record.path, "file") };
  if (typeof record.pathHash === "string" && record.pathHash.length > 0) {
    entry.pathHash = record.pathHash;
  }
  if (typeof record.contentHash === "string" && record.contentHash.length > 0) {
    entry.contentHash = record.contentHash;
  }
  if (Number.isInteger(record.size) && (record.size as number) >= 0) {
    entry.size = record.size as number;
  }
  return entry;
}

export class FnsClient {
  readonly config: FnsConfig;
  private fetchImpl: typeof fetch;

  constructor(config: FnsConfig, options: { fetchImpl?: typeof fetch } = {}) {
    this.config = config;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  private async request(
    method: string,
    pathname: string,
    query: Record<string, string | number | undefined>,
    body?: unknown
  ): Promise<{ response: Response; bytes: Uint8Array }> {
    const url = new URL(this.config.baseUrl + pathname);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    let response: Response;
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.config.token}`,
        "X-Client": FNS_CLIENT_HEADER,
        "X-Client-Name": FNS_CLIENT_NAME
      };
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
      }
      response = await this.fetchImpl(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error",
        signal: controller.signal
      });
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      throw new FnsClientError(
        aborted ? "FNS_TIMEOUT" : "FNS_UNAVAILABLE",
        aborted ? "FNS 请求超时，未读取任何部分快照" : "FNS 不可用，本次快照未提交",
        503,
        null,
        true
      );
    } finally {
      clearTimeout(timer);
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (pathname === "/api/file" && response.ok) {
      const length = Number(response.headers.get("content-length") ?? "0");
      if (Number.isFinite(length) && length > this.config.maxAttachmentBytes) {
        await response.body?.cancel().catch(() => undefined);
        throw new FnsClientError("FNS_ATTACHMENT_TOO_LARGE", "FNS 附件超过安全预览/快照上限", 413);
      }
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer.byteLength > this.config.maxAttachmentBytes) {
        throw new FnsClientError("FNS_ATTACHMENT_TOO_LARGE", "FNS 附件超过安全预览/快照上限", 413);
      }
      return { response, bytes: buffer };
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_JSON_BYTES) {
      throw new FnsClientError("FNS_RESPONSE_TOO_LARGE", "FNS JSON 响应超过限制", 502);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 返回了非 JSON 响应", 502);
    }
    if (!response.ok) {
      this.throwEnvelopeError(parsed, response.status);
    }
    if (!contentType.includes("json")) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS JSON 响应的 Content-Type 无效", 502);
    }
    this.assertBusinessSuccess(parsed);
    return { response, bytes };
  }

  private assertBusinessSuccess(payload: unknown): void {
    const envelope = toRecord(payload);
    if (!envelope) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 响应结构无效", 502);
    }
    if (envelope.status !== true || !Number.isInteger(envelope.code) || (envelope.code as number) < 1) {
      const code = Number.isInteger(envelope.code) ? (envelope.code as number) : null;
      throw new FnsClientError(
        "FNS_BUSINESS_ERROR",
        `FNS 业务状态失败（HTTP 200，status/code 异常${code === null ? "" : `，code=${code}`}）`,
        502,
        code
      );
    }
  }

  private throwEnvelopeError(payload: unknown, httpStatus: number): never {
    const envelope = toRecord(payload);
    const code = envelope && Number.isInteger(envelope.code) ? (envelope.code as number) : null;
    const data = envelope ? toRecord(envelope.data) : null;
    if (httpStatus === 409 && (code === 452 || code === 453)) {
      const details: Record<string, unknown> = {
        upstreamCode: code,
        deleted: code === 453 || data?.deleted === true
      };
      if (typeof data?.revision === "number") {
        details.currentRevision = data.revision;
      }
      if (typeof data?.pathHash === "string") {
        details.currentPathHash = data.pathHash;
      }
      if (typeof data?.content === "string" && data.deleted !== true) {
        details.currentContent = data.content;
      }
      const error = new FnsClientError(
        code === 453 ? "FNS_DELETED_CONFLICT" : "FNS_REVISION_CONFLICT",
        code === 453
          ? "FNS 笔记已进入回收站；未覆盖远端内容，草稿仅保留在浏览器"
          : "FNS revision 已变化；未覆盖远端内容，草稿仅保留在浏览器",
        409,
        code
      );
      error.details = details;
      throw error;
    }
    throw new FnsClientError(
      "FNS_HTTP_ERROR",
      `FNS 请求失败（HTTP ${httpStatus}${code === null ? "" : `，code=${code}`}）`,
      httpStatus === 503 ? 503 : 502,
      code,
      httpStatus >= 500
    );
  }

  private envelopeData(payload: unknown): unknown {
    const record = toRecord(payload);
    if (!record || !("data" in record)) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 响应缺少 data", 502);
    }
    return record.data;
  }

  private decodeJson(bytes: Uint8Array): unknown {
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  private async getJson(pathname: string, query: Record<string, string | number | undefined>): Promise<unknown> {
    const { bytes } = await this.request("GET", pathname, query);
    return this.envelopeData(this.decodeJson(bytes));
  }

  async getNote(path: string): Promise<FnsNote> {
    const safePath = validateFnsPath(path, "note");
    const data = await this.getJson("/api/note", { vault: this.config.vault, path: safePath });
    const note = normalizeNote(data, true);
    if (note.path !== safePath) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS note 响应 path 与请求不一致", 502);
    }
    return note;
  }

  /** Lists all current note metadata without downloading content. */
  async listAllNotes(): Promise<FnsNoteListEntry[]> {
    return (await this.listAllNotesOnce(this.config.pageSize)).entries;
  }

  private async listAllNotesOnce(pageSize: number): Promise<{ entries: FnsNoteListEntry[]; pagesRead: number }> {
    const seen = new Set<string>();
    const entries: FnsNoteListEntry[] = [];
    let totalRows: number | null = null;
    let totalPages = 1;
    let pagesRead = 0;
    for (let page = 1; page <= totalPages; page += 1) {
      const data = toRecord(await this.getJson("/api/notes", { vault: this.config.vault, page, pageSize }));
      const list = data?.list;
      const pager = toRecord(data?.pager);
      if (!pager) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/notes 缺少 data.pager", 502);
      }
      if (list === undefined) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/notes 缺少 data.list", 502);
      }
      if (list !== null && !Array.isArray(list)) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/notes 的 data.list 类型无效", 502);
      }
      if (
        pager.page !== page ||
        pager.pageSize !== pageSize ||
        !Number.isInteger(pager.totalRows) ||
        (pager.totalRows as number) < 0
      ) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 分页边界与请求不一致", 502);
      }
      const expectedTotal = pager.totalRows as number;
      if (totalRows === null) {
        totalRows = expectedTotal;
        totalPages = expectedTotal === 0 ? 1 : Math.ceil(expectedTotal / pageSize);
      } else if (expectedTotal !== totalRows) {
        throw new FnsClientError("FNS_PAGINATION_CHANGED", "FNS 分页 totalRows 在读取期间变化", 502);
      }
      const expectedCount =
        totalRows === 0 ? 0 : page < totalPages ? pageSize : totalRows - (totalPages - 1) * pageSize;
      // Real FNS 3.7.2 DTOs serialize an empty page as list:null (including the
      // page past the claimed last page and a zero-row page 1). Accept only that
      // exact null shape for a zero-count page; an absent/non-array value or null
      // where rows are required remains a fail-closed protocol/pagination error.
      if (list === null && expectedCount !== 0) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 非空分页返回了 null list", 502);
      }
      const pageEntries: unknown[] = list === null ? [] : list;
      if (list !== null && totalRows > 0 && pageEntries.length === 0) {
        throw new FnsClientError("FNS_PAGINATION_EMPTY", "FNS 非空分页中出现空页，拒绝作为完整快照", 502);
      }
      if (pageEntries.length > pageSize) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 单页数量超过 pageSize", 502);
      }
      if (pageEntries.length !== expectedCount) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 分页数量与 totalRows 不一致", 502);
      }
      for (const item of pageEntries) {
        const entry = normalizeNote(item, false);
        if (seen.has(entry.path)) {
          throw new FnsClientError("FNS_PAGINATION_DUPLICATE", "FNS 分页中出现重复笔记路径", 502);
        }
        seen.add(entry.path);
        entries.push(entry);
      }
      pagesRead += 1;
    }
    // Probe past the claimed last page: extra rows mean pager/total cannot be trusted.
    const next = toRecord(
      await this.getJson("/api/notes", { vault: this.config.vault, page: totalPages + 1, pageSize })
    );
    const nextPager = toRecord(next?.pager);
    const nextList = next?.list;
    if (
      (nextList !== null && !Array.isArray(nextList)) ||
      !nextPager ||
      nextPager.page !== totalPages + 1 ||
      nextPager.pageSize !== pageSize ||
      nextPager.totalRows !== totalRows ||
      (nextList === null ? 0 : nextList.length) !== 0
    ) {
      throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 分页边界响应无效", 502);
    }
    if (entries.length !== totalRows) {
      throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 列表总量与 pager.totalRows 不一致", 502);
    }
    entries.sort((left, right) => left.path.localeCompare(right.path));
    return { entries, pagesRead };
  }

  private async listAllFilesOnce(pageSize: number): Promise<{ entries: FnsFileListEntry[]; pagesRead: number }> {
    const seen = new Set<string>();
    const entries: FnsFileListEntry[] = [];
    let totalRows: number | null = null;
    let totalPages = 1;
    let pagesRead = 0;
    for (let page = 1; page <= totalPages; page += 1) {
      const data = toRecord(await this.getJson("/api/files", { vault: this.config.vault, page, pageSize }));
      const list = data?.list;
      const pager = toRecord(data?.pager);
      if (!pager) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/files 缺少 data.pager", 502);
      }
      if (list === undefined) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/files 缺少 data.list", 502);
      }
      if (list !== null && !Array.isArray(list)) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/files 的 data.list 类型无效", 502);
      }
      if (
        pager.page !== page ||
        pager.pageSize !== pageSize ||
        !Number.isInteger(pager.totalRows) ||
        (pager.totalRows as number) < 0
      ) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 附件分页边界与请求不一致", 502);
      }
      const expectedTotal = pager.totalRows as number;
      if (totalRows === null) {
        totalRows = expectedTotal;
        totalPages = expectedTotal === 0 ? 1 : Math.ceil(expectedTotal / pageSize);
      } else if (expectedTotal !== totalRows) {
        throw new FnsClientError("FNS_PAGINATION_CHANGED", "FNS 附件分页 totalRows 在读取期间变化", 502);
      }
      const expectedCount =
        totalRows === 0 ? 0 : page < totalPages ? pageSize : totalRows - (totalPages - 1) * pageSize;
      if (list === null && expectedCount !== 0) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 非空附件分页返回了 null list", 502);
      }
      const pageEntries: unknown[] = list === null ? [] : list;
      if (list !== null && totalRows > 0 && pageEntries.length === 0) {
        throw new FnsClientError("FNS_PAGINATION_EMPTY", "FNS 附件分页中出现空页，拒绝作为完整快照", 502);
      }
      if (pageEntries.length > pageSize) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 附件单页数量超过 pageSize", 502);
      }
      if (pageEntries.length !== expectedCount) {
        throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 附件分页数量与 totalRows 不一致", 502);
      }
      for (const item of pageEntries) {
        const entry = normalizeFileEntry(item);
        if (seen.has(entry.path)) {
          throw new FnsClientError("FNS_PAGINATION_DUPLICATE", "FNS 分页中出现重复附件路径", 502);
        }
        seen.add(entry.path);
        entries.push(entry);
      }
      pagesRead += 1;
    }
    const next = toRecord(
      await this.getJson("/api/files", { vault: this.config.vault, page: totalPages + 1, pageSize })
    );
    const nextPager = toRecord(next?.pager);
    const nextList = next?.list;
    if (
      (nextList !== null && !Array.isArray(nextList)) ||
      !nextPager ||
      nextPager.page !== totalPages + 1 ||
      nextPager.pageSize !== pageSize ||
      nextPager.totalRows !== totalRows ||
      (nextList === null ? 0 : nextList.length) !== 0
    ) {
      throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 附件分页边界响应无效", 502);
    }
    if (entries.length !== totalRows) {
      throw new FnsClientError("FNS_PAGINATION_INVALID", "FNS 附件总量与 pager.totalRows 不一致", 502);
    }
    entries.sort((left, right) => left.path.localeCompare(right.path));
    return { entries, pagesRead };
  }

  private noteFingerprint(entries: FnsNoteListEntry[]): string {
    return sha256Hex(stableStringify(entries.map((entry) => [entry.path, entry.pathHash ?? null, entry.revision])));
  }

  private fileFingerprint(entries: FnsFileListEntry[]): string {
    return sha256Hex(
      stableStringify(
        entries.map((entry) => [entry.path, entry.pathHash ?? null, entry.contentHash ?? null, entry.size ?? null])
      )
    );
  }

  /**
   * Reads the listing twice and every detail against that listing revision. A change
   * during the read returns FNS_SNAPSHOT_CHANGED and never yields a partial snapshot.
   */
  async fetchConsistentNotes(): Promise<FnsNotesSnapshot> {
    const before = await this.listAllNotesOnce(this.config.pageSize);
    const notes: FnsNote[] = [];
    for (const entry of before.entries) {
      const note = await this.getNote(entry.path);
      if (note.revision !== entry.revision || (entry.pathHash && note.pathHash !== entry.pathHash)) {
        throw new FnsClientError("FNS_SNAPSHOT_CHANGED", "FNS 笔记在分页与详情读取之间发生变化", 502, null, true);
      }
      notes.push(note);
    }
    const after = await this.listAllNotesOnce(this.config.pageSize);
    if (this.noteFingerprint(before.entries) !== this.noteFingerprint(after.entries)) {
      throw new FnsClientError("FNS_SNAPSHOT_CHANGED", "FNS 列表在快照读取期间发生变化", 502, null, true);
    }
    return {
      notes,
      fingerprint: this.noteFingerprint(before.entries),
      pagesRead: before.pagesRead + after.pagesRead,
      pageSize: this.config.pageSize
    };
  }

  /**
   * Downloads only attachments referenced by the parsed source snapshot. Each file is
   * read twice and listing/contentHash boundaries compared. No upstream path becomes a
   * browser URL: the caller stores bytes under their SHA-256.
   */
  async fetchConsistentFiles(attachmentNames: string[]): Promise<FnsFilesSnapshot> {
    const wanted = new Set(attachmentNames);
    if (wanted.size === 0) {
      return {
        files: [],
        fingerprint: this.fileFingerprint([]),
        pagesRead: 0,
        pageSize: this.config.pageSize
      };
    }
    const before = await this.listAllFilesOnce(this.config.pageSize);
    const chosen = new Map<string, FnsFileListEntry>();
    for (const name of [...wanted].sort()) {
      const matches = before.entries.filter((entry) => entry.path === name || entry.path.endsWith(`/${name}`));
      if (matches.length === 0) {
        throw new FnsClientError("FNS_ATTACHMENT_MISSING", `FNS 中找不到 frontmatter 引用的附件：${name}`, 502);
      }
      if (matches.length > 1) {
        const preferred = matches.find((entry) => entry.path === `attachments/${name}`);
        if (!preferred) {
          throw new FnsClientError("FNS_ATTACHMENT_AMBIGUOUS", `FNS 中存在多个同名附件，无法安全选择：${name}`, 502);
        }
        chosen.set(name, preferred);
      } else {
        chosen.set(name, matches[0] as FnsFileListEntry);
      }
    }
    const files: FnsDownloadedFile[] = [];
    let totalBytes = 0;
    for (const [name, entry] of [...chosen.entries()].sort(([left], [right]) => left.localeCompare(right))) {
      if (entry.size !== undefined && entry.size > this.config.maxAttachmentBytes) {
        throw new FnsClientError("FNS_ATTACHMENT_TOO_LARGE", "FNS 附件超过安全预览/快照上限", 413);
      }
      const first = await this.getFileBuffer(entry);
      const second = await this.getFileBuffer(entry);
      if (sha256Hex(first) !== sha256Hex(second) || first.byteLength !== second.byteLength) {
        throw new FnsClientError("FNS_SNAPSHOT_CHANGED", "FNS 附件在读取期间发生变化", 502, null, true);
      }
      if (entry.size !== undefined && entry.size !== first.byteLength) {
        throw new FnsClientError("FNS_SNAPSHOT_CHANGED", "FNS 附件大小与列表不一致", 502, null, true);
      }
      totalBytes += first.byteLength;
      if (totalBytes > FNS_MAX_TOTAL_ATTACHMENT_BYTES) {
        throw new FnsClientError("FNS_ATTACHMENT_BUDGET_EXCEEDED", "FNS 附件快照总量超过保护上限", 413);
      }
      files.push({ ...entry, data: first, sha256: sha256Hex(first) });
    }
    const after = await this.listAllFilesOnce(this.config.pageSize);
    if (this.fileFingerprint(before.entries) !== this.fileFingerprint(after.entries)) {
      throw new FnsClientError("FNS_SNAPSHOT_CHANGED", "FNS 附件列表在快照读取期间发生变化", 502, null, true);
    }
    return {
      files,
      fingerprint: this.fileFingerprint(before.entries),
      pagesRead: before.pagesRead + after.pagesRead,
      pageSize: this.config.pageSize
    };
  }

  /** Lists all attachment metadata for preflight checks; no bytes are downloaded. */
  async listAllFiles(): Promise<FnsFileListEntry[]> {
    return (await this.listAllFilesOnce(this.config.pageSize)).entries;
  }

  private normalizeFolderTree(value: unknown): FnsFolderTree {
    const record = toRecord(value);
    if (!record) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/folder/tree 响应结构无效", 502);
    }
    const rawFolders = record.folders;
    if (rawFolders !== null && rawFolders !== undefined && !Array.isArray(rawFolders)) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS /api/folder/tree 缺少 folders 数组", 502);
    }
    const normalizeNode = (item: unknown): FnsFolderNode => {
      const node = toRecord(item);
      if (!node || typeof node.path !== "string") {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 文件夹树节点缺少 path", 502);
      }
      const folderPath = normalizeFolderPath(node.path, "FNS 文件夹路径");
      const rawChildren = node.children;
      if (rawChildren !== undefined && rawChildren !== null && !Array.isArray(rawChildren)) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 文件夹树 children 类型无效", 502);
      }
      return {
        path: folderPath,
        name: typeof node.name === "string" && node.name.trim() ? node.name.trim() : folderPath.split("/").pop() ?? folderPath,
        children: (Array.isArray(rawChildren) ? rawChildren : []).map(normalizeNode)
      };
    };
    return {
      folders: (Array.isArray(rawFolders) ? rawFolders : []).map(normalizeNode),
      ...(Number.isInteger(record.rootNoteCount) ? { rootNoteCount: record.rootNoteCount as number } : {}),
      ...(Number.isInteger(record.rootFileCount) ? { rootFileCount: record.rootFileCount as number } : {})
    };
  }

  /** Real FNS 3.7.2 GET /api/folder/tree. */
  async fetchFolderTree(): Promise<FnsFolderTree> {
    const data = await this.getJson("/api/folder/tree", { vault: this.config.vault });
    return this.normalizeFolderTree(data);
  }

  private async writeFolder(
    method: "POST" | "DELETE",
    path: string,
    revision: "create" | "delete"
  ): Promise<FnsFolderResult> {
    const safePath = normalizeFolderPath(path, "FNS 文件夹路径");
    const { bytes } = await this.request(method, "/api/folder", {}, { vault: this.config.vault, path: safePath });
    if (revision === "delete") {
      return {};
    }
    const data = this.envelopeData(this.decodeJson(bytes));
    const record = toRecord(data);
    if (!record) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 创建文件夹响应结构无效", 502);
    }
    const result: FnsFolderResult = {};
    if (typeof record.path === "string") {
      const responsePath = normalizeFolderPath(record.path, "FNS 文件夹响应路径");
      if (responsePath !== safePath) {
        throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 创建文件夹响应 path 与请求不一致", 502);
      }
      result.path = responsePath;
    }
    if (typeof record.pathHash === "string") {
      result.pathHash = record.pathHash;
    }
    return result;
  }

  /** Real FNS 3.7.2 POST /api/folder: creates missing ancestors and restores soft-deleted folders. */
  async createFolder(path: string): Promise<FnsFolderResult> {
    return this.writeFolder("POST", path, "create");
  }

  /** Real FNS 3.7.2 DELETE /api/folder: soft-deletes only this folder record, never descendants. */
  async deleteFolder(path: string): Promise<void> {
    await this.writeFolder("DELETE", path, "delete");
  }

  private async getFileBuffer(entry: FnsFileListEntry): Promise<Buffer> {
    const { response, bytes } = await this.request("GET", "/api/file", {
      vault: this.config.vault,
      path: entry.path,
      ...(entry.pathHash ? { pathHash: entry.pathHash } : {})
    });
    if (bytes.byteLength > this.config.maxAttachmentBytes) {
      throw new FnsClientError("FNS_ATTACHMENT_TOO_LARGE", "FNS 附件超过安全预览/快照上限", 413);
    }
    const declared = response.headers.get("content-length");
    if (declared && Number(declared) !== bytes.byteLength) {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "FNS 附件响应长度与 Content-Length 不一致", 502);
    }
    return Buffer.from(bytes);
  }

  private async writeNote(method: string, pathname: string, body: Record<string, unknown>): Promise<FnsWriteResult> {
    const { bytes } = await this.request(method, pathname, {}, body);
    const data = this.envelopeData(this.decodeJson(bytes));
    const record = toRecord(data);
    const note = toRecord(record?.note) ?? record;
    const result: FnsWriteResult = {};
    if (note && typeof note.path === "string") {
      result.path = note.path;
    }
    if (note && typeof note.pathHash === "string") {
      result.pathHash = note.pathHash;
    }
    if (note && Number.isInteger(note.revision)) {
      result.revision = note.revision as number;
    }
    return result;
  }

  async createNote(path: string, content: string): Promise<FnsWriteResult> {
    const safePath = validateFnsPath(path, "note");
    if (typeof content !== "string") {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "新笔记 content 必须为字符串", 422);
    }
    return this.writeNote("POST", "/api/note", {
      vault: this.config.vault,
      path: safePath,
      content,
      createOnly: true
    });
  }

  async updateNote(path: string, content: string, revision: number): Promise<FnsWriteResult> {
    const safePath = validateFnsPath(path, "note");
    if (!Number.isInteger(revision) || revision < 1) {
      throw new FnsClientError("FNS_REVISION_REQUIRED", "FNS 更新必须带正整数 revision", 422);
    }
    if (typeof content !== "string") {
      throw new FnsClientError("FNS_PROTOCOL_ERROR", "笔记 content 必须为字符串", 422);
    }
    return this.writeNote("POST", "/api/note", {
      vault: this.config.vault,
      path: safePath,
      revision,
      content
    });
  }

  async renameNote(oldPath: string, newPath: string, revision: number): Promise<FnsWriteResult> {
    const safeOld = validateFnsPath(oldPath, "note");
    const safeNew = validateFnsPath(newPath, "note");
    if (!Number.isInteger(revision) || revision < 1) {
      throw new FnsClientError("FNS_REVISION_REQUIRED", "FNS 改名必须带正整数 revision", 422);
    }
    return this.writeNote("POST", "/api/note/rename", {
      vault: this.config.vault,
      oldPath: safeOld,
      oldPathHash: fnsPathHash(safeOld),
      path: safeNew,
      pathHash: fnsPathHash(safeNew),
      revision
    });
  }

  async deleteNote(path: string, pathHash: string, revision: number): Promise<FnsWriteResult> {
    const safePath = validateFnsPath(path, "note");
    if (!pathHash || !Number.isInteger(revision) || revision < 1) {
      throw new FnsClientError("FNS_REVISION_REQUIRED", "FNS 删除必须带 pathHash 与正整数 revision", 422);
    }
    return this.writeNote("DELETE", "/api/note", {
      vault: this.config.vault,
      path: safePath,
      pathHash,
      revision
    });
  }

  async restoreNote(path: string, pathHash: string, revision: number): Promise<FnsWriteResult> {
    const safePath = validateFnsPath(path, "note");
    if (!pathHash || !Number.isInteger(revision) || revision < 1) {
      throw new FnsClientError("FNS_REVISION_REQUIRED", "FNS 恢复必须带 pathHash 与正整数 revision", 422);
    }
    return this.writeNote("PUT", "/api/note/restore", {
      vault: this.config.vault,
      path: safePath,
      pathHash,
      revision
    });
  }
}
