import fs from "node:fs";
import path from "node:path";
import { CallerWikiError } from "./errors.ts";
import { scanSecrets } from "./frontmatter.ts";
import { sha256Hex, stableStringify } from "./hash.ts";

export const EMBEDDING_PROVIDER = "openai-compatible" as const;
export const EMBEDDING_INPUT_TEMPLATE = "published-ai-knowledge-v1" as const;
export const EMBEDDING_MAX_BATCH = 20;

const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_INPUT_CHARS = 4_000;
const DEFAULT_MAX_BATCH = 20;
const DEFAULT_MAX_CONCURRENCY = 2;
const DEFAULT_RATE_PER_MINUTE = 60;
const DEFAULT_DAILY_TOKEN_BUDGET = 1_000_000;
const DEFAULT_MAX_REQUESTS_PER_DAY = 500;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

const SECRET_LIKE_PATTERNS: RegExp[] = [
  /\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/i,
  /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret)\s*[:=]\s*["']?[^\s"']{4,}/i,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /https?:\/\/[^/\s:@]+:[^/\s@]+@/i
];

export interface EmbeddingPermissions {
  egressEnabled: boolean;
  allowPublishedKnowledge: boolean;
  allowQuery: boolean;
}

export interface EmbeddingConfig {
  provider: typeof EMBEDDING_PROVIDER;
  baseUrl: string;
  endpointUrl: string;
  model: string;
  dimensions: number;
  /** Secret material is kept in memory only and is never serialized in status/reports. */
  apiKey: string;
  apiKeyFile: string;
  apiKeyConfigured: boolean;
  localEndpoint: boolean;
  permissions: EmbeddingPermissions;
  timeoutMs: number;
  maxInputChars: number;
  maxBatch: number;
  maxConcurrency: number;
  ratePerMinute: number;
  dailyTokenBudget: number;
  maxRequestsPerDay: number;
  maxResponseBytes: number;
}

export interface EmbeddingConfigResult {
  config: EmbeddingConfig | null;
  unavailableReasons: string[];
}

export interface EmbeddingUsage {
  date: string;
  requests: number;
  tokens: number;
}

export interface EmbeddingClientOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

type EmbeddingPurpose = "knowledge" | "query";

function boundedInteger(
  raw: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number
): { value: number; invalid: boolean } {
  if (raw === undefined || raw.trim() === "") {
    return { value: fallback, invalid: false };
  }
  if (!/^\d+$/.test(raw.trim())) {
    return { value: fallback, invalid: true };
  }
  const value = Number(raw.trim());
  return {
    value: Number.isSafeInteger(value) ? value : fallback,
    invalid: !Number.isSafeInteger(value) || value < minimum || value > maximum
  };
}

function booleanFlag(
  raw: string | undefined,
  fallback: boolean
): { value: boolean; invalid: boolean } {
  if (raw === undefined || raw.trim() === "") {
    return { value: fallback, invalid: false };
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true") {
    return { value: true, invalid: false };
  }
  if (normalized === "0" || normalized === "false") {
    return { value: false, invalid: false };
  }
  return { value: fallback, invalid: true };
}

function ipv4Parts(host: string): number[] | null {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return null;
  }
  const parts = host.split(".").map(Number);
  return parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) ? parts : null;
}

/**
 * True only for loopback, RFC1918/ULA/link-local addresses and explicit local
 * names. Public hostnames (including public IP literals) never qualify for
 * plaintext HTTP. This is deliberately stricter than merely "http allowed".
 */
export function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host === "::1") {
    return true;
  }
  const ipv4 = ipv4Parts(host);
  if (ipv4) {
    const [a, b] = ipv4 as [number, number, number, number];
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }
  if (/^(?:fc|fd)[0-9a-f]{0,2}:/.test(host) || /^fe[89ab][0-9a-f]?:/.test(host)) {
    return true;
  }
  if (host.endsWith(".internal") || host.endsWith(".local") || host.endsWith(".lan")) {
    return true;
  }
  return !host.includes(".") && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(host);
}

export interface ValidatedEmbeddingEndpoint {
  baseUrl: string;
  endpointUrl: string;
  localEndpoint: boolean;
}

/**
 * Parse the administrator-configured base URL once. Request paths are never
 * accepted from callers: the client always posts to the pinned origin plus
 * this base path + `/embeddings`, with credentials/query/fragment rejected.
 */
export function validateEmbeddingBaseUrl(raw: string): {
  endpoint: ValidatedEmbeddingEndpoint | null;
  reason: string | null;
} {
  try {
    const url = new URL(raw.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username !== "" ||
      url.password !== "" ||
      url.search !== "" ||
      url.hash !== "" ||
      url.hostname === ""
    ) {
      return { endpoint: null, reason: "embedding_base_url_invalid" };
    }
    const localEndpoint = isPrivateOrLocalHost(url.hostname);
    if (url.protocol === "http:" && !localEndpoint) {
      return { endpoint: null, reason: "embedding_base_url_requires_https" };
    }
    const basePath = url.pathname.replace(/\/+$/, "");
    const baseUrl = `${url.origin}${basePath}`;
    const endpointUrl = new URL(`${basePath}/embeddings`, url.origin).toString();
    return { endpoint: { baseUrl, endpointUrl, localEndpoint }, reason: null };
  } catch {
    return { endpoint: null, reason: "embedding_base_url_invalid" };
  }
}

function readOwnerOnlyCredentialFile(file: string): { value: string | null; reason: string | null } {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      return { value: null, reason: "embedding_credential_file_invalid" };
    }
    if (process.platform !== "win32") {
      if ((stat.mode & 0o077) !== 0) {
        return { value: null, reason: "embedding_credential_file_permissions" };
      }
      if (typeof process.getuid === "function" && stat.uid !== process.getuid()) {
        return { value: null, reason: "embedding_credential_file_owner" };
      }
    }
    const value = fs.readFileSync(file, "utf8").trim();
    if (value.length < 12 || value.length > 8_192 || /[\r\n\0]/.test(value)) {
      return { value: null, reason: "embedding_credential_invalid" };
    }
    return { value, reason: null };
  } catch {
    return { value: null, reason: "embedding_credential_file_unreadable" };
  }
}

/**
 * Load CALLERWIKI_EMBEDDING_* configuration. Endpoint/model/dimensions are the
 * required provider-neutral contract; the API key file is optional only for a
 * local/private endpoint. Egress and each content class have independent
 * opt-ins, all false by default.
 */
export function loadEmbeddingConfig(env: Record<string, string | undefined>): EmbeddingConfigResult {
  const reasons: string[] = [];

  const rawBase = (env.CALLERWIKI_EMBEDDING_BASE_URL ?? "").trim();
  let endpoint: ValidatedEmbeddingEndpoint | null = null;
  if (rawBase === "") {
    reasons.push("embedding_base_url_missing");
  } else {
    const validated = validateEmbeddingBaseUrl(rawBase);
    endpoint = validated.endpoint;
    if (validated.reason) {
      reasons.push(validated.reason);
    }
  }

  const model = (env.CALLERWIKI_EMBEDDING_MODEL ?? "").trim();
  if (!MODEL_RE.test(model)) {
    reasons.push("embedding_model_missing_or_invalid");
  }

  const dimensions = boundedInteger(env.CALLERWIKI_EMBEDDING_DIMENSIONS, 0, 1, 16_384);
  if (
    (env.CALLERWIKI_EMBEDDING_DIMENSIONS ?? "").trim() === "" ||
    dimensions.invalid ||
    dimensions.value < 1
  ) {
    reasons.push("embedding_dimensions_missing_or_invalid");
  }

  const egress = booleanFlag(env.CALLERWIKI_EMBEDDING_EGRESS_ENABLED, false);
  if (egress.invalid) {
    reasons.push("embedding_egress_flag_invalid");
  }
  const allowKnowledge = booleanFlag(env.CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE, false);
  if (allowKnowledge.invalid) {
    reasons.push("embedding_knowledge_permission_flag_invalid");
  }
  const allowQuery = booleanFlag(env.CALLERWIKI_EMBEDDING_ALLOW_QUERY, false);
  if (allowQuery.invalid) {
    reasons.push("embedding_query_permission_flag_invalid");
  }

  const timeout = boundedInteger(env.CALLERWIKI_EMBEDDING_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 100, 60_000);
  if (timeout.invalid) {
    reasons.push("embedding_timeout_invalid");
  }
  const maxInputChars = boundedInteger(
    env.CALLERWIKI_EMBEDDING_MAX_INPUT_CHARS,
    DEFAULT_MAX_INPUT_CHARS,
    128,
    32_000
  );
  if (maxInputChars.invalid) {
    reasons.push("embedding_max_input_chars_invalid");
  }
  const maxBatch = boundedInteger(
    env.CALLERWIKI_EMBEDDING_MAX_BATCH,
    DEFAULT_MAX_BATCH,
    1,
    EMBEDDING_MAX_BATCH
  );
  if (maxBatch.invalid) {
    reasons.push("embedding_max_batch_invalid");
  }
  const maxConcurrency = boundedInteger(
    env.CALLERWIKI_EMBEDDING_MAX_CONCURRENCY,
    DEFAULT_MAX_CONCURRENCY,
    1,
    8
  );
  if (maxConcurrency.invalid) {
    reasons.push("embedding_max_concurrency_invalid");
  }
  const ratePerMinute = boundedInteger(
    env.CALLERWIKI_EMBEDDING_RATE_PER_MINUTE,
    DEFAULT_RATE_PER_MINUTE,
    1,
    6_000
  );
  if (ratePerMinute.invalid) {
    reasons.push("embedding_rate_per_minute_invalid");
  }
  const dailyTokenBudget = boundedInteger(
    env.CALLERWIKI_EMBEDDING_DAILY_TOKEN_BUDGET,
    DEFAULT_DAILY_TOKEN_BUDGET,
    1,
    1_000_000_000
  );
  if (dailyTokenBudget.invalid) {
    reasons.push("embedding_daily_token_budget_invalid");
  }
  const maxRequestsPerDay = boundedInteger(
    env.CALLERWIKI_EMBEDDING_MAX_REQUESTS_PER_DAY,
    DEFAULT_MAX_REQUESTS_PER_DAY,
    1,
    1_000_000
  );
  if (maxRequestsPerDay.invalid) {
    reasons.push("embedding_max_requests_per_day_invalid");
  }

  const apiKeyFileRaw = (env.CALLERWIKI_EMBEDDING_API_KEY_FILE ?? "").trim();
  const apiKeyFile = apiKeyFileRaw === "" ? "" : path.resolve(apiKeyFileRaw);
  let apiKey = "";
  let apiKeyConfigured = false;
  if (apiKeyFile !== "") {
    const credential = readOwnerOnlyCredentialFile(apiKeyFile);
    if (credential.reason || credential.value === null) {
      reasons.push(credential.reason ?? "embedding_credential_invalid");
    } else {
      apiKey = credential.value;
      apiKeyConfigured = true;
    }
  } else if (endpoint && !endpoint.localEndpoint) {
    reasons.push("embedding_credential_file_missing");
  }

  if (reasons.length > 0 || endpoint === null) {
    return { config: null, unavailableReasons: [...new Set(reasons)] };
  }
  return {
    config: {
      provider: EMBEDDING_PROVIDER,
      baseUrl: endpoint.baseUrl,
      endpointUrl: endpoint.endpointUrl,
      model,
      dimensions: dimensions.value,
      apiKey,
      apiKeyFile,
      apiKeyConfigured,
      localEndpoint: endpoint.localEndpoint,
      permissions: {
        egressEnabled: egress.value,
        allowPublishedKnowledge: allowKnowledge.value,
        allowQuery: allowQuery.value
      },
      timeoutMs: timeout.value,
      maxInputChars: maxInputChars.value,
      maxBatch: Math.min(maxBatch.value, EMBEDDING_MAX_BATCH),
      maxConcurrency: maxConcurrency.value,
      ratePerMinute: ratePerMinute.value,
      dailyTokenBudget: dailyTokenBudget.value,
      maxRequestsPerDay: maxRequestsPerDay.value,
      maxResponseBytes: MAX_RESPONSE_BYTES
    },
    unavailableReasons: []
  };
}

/**
 * Cache identity includes the provider, pinned base URL, model, dimensions,
 * input template and input bound. Rate/budget values and credentials do not
 * affect vectors and are deliberately excluded.
 */
export function embeddingConfigFingerprint(
  config: Pick<
    EmbeddingConfig,
    "provider" | "baseUrl" | "model" | "dimensions" | "maxInputChars"
  >
): string {
  return sha256Hex(
    stableStringify({
      schema: "callerwiki-embedding-fingerprint-v1",
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      dimensions: config.dimensions,
      maxInputChars: config.maxInputChars,
      inputTemplate: EMBEDDING_INPUT_TEMPLATE
    })
  );
}

/**
 * Conservative secret-like detector used both for query text and published
 * AI knowledge before any outbound embedding. It never returns or logs the
 * matched value.
 */
export function containsSecretLikeContent(text: string): boolean {
  if (scanSecrets(text).length > 0) {
    return true;
  }
  const normalized = text.normalize("NFKC");
  return SECRET_LIKE_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(normalized);
  });
}

export function embeddingPermissionAllowed(
  config: EmbeddingConfig,
  purpose: EmbeddingPurpose
): boolean {
  if (!config.permissions.egressEnabled) {
    return false;
  }
  return purpose === "knowledge"
    ? config.permissions.allowPublishedKnowledge
    : config.permissions.allowQuery;
}

function embeddingError(code: string, message: string, status = 502): CallerWikiError {
  return new CallerWikiError(code, message, status);
}

function usageDate(now: () => number): string {
  return new Date(now()).toISOString().slice(0, 10);
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<string> {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (!Number.isFinite(declared) || declared < 0 || declared > maxBytes) {
      throw embeddingError("EMBEDDING_RESPONSE_TOO_LARGE", "嵌入服务响应超过大小限制");
    }
  }
  const body = response.body;
  if (!body) {
    return "";
  }
  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        throw embeddingError("EMBEDDING_RESPONSE_TOO_LARGE", "嵌入服务响应超过大小限制");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

/**
 * Minimal OpenAI-compatible embeddings adapter with zero third-party
 * dependencies. All endpoint/config policy is fixed by EmbeddingConfig; no
 * method accepts a URL, API key, response log callback or unbounded batch.
 */
export class OpenAICompatibleEmbeddingClient {
  readonly config: EmbeddingConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private active = 0;
  private waiters: Array<() => void> = [];
  private rateTail: Promise<void> = Promise.resolve();
  private nextRequestAt = 0;
  private usageDate: string;
  private requests = 0;
  private tokens = 0;

  constructor(config: EmbeddingConfig, options: EmbeddingClientOptions = {}) {
    this.config = config;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.usageDate = usageDate(this.now);
  }

  getUsage(): EmbeddingUsage {
    this.resetUsageIfNeeded();
    return { date: this.usageDate, requests: this.requests, tokens: this.tokens };
  }

  private resetUsageIfNeeded(): void {
    const current = usageDate(this.now);
    if (current !== this.usageDate) {
      this.usageDate = current;
      this.requests = 0;
      this.tokens = 0;
    }
  }

  private async acquireConcurrencySlot(): Promise<() => void> {
    if (this.active < this.config.maxConcurrency) {
      this.active += 1;
      return () => {
        this.active -= 1;
        const next = this.waiters.shift();
        if (next) {
          next();
        }
      };
    }
    return new Promise<() => void>((resolve) => {
      this.waiters.push(() => {
        this.active += 1;
        resolve(() => {
          this.active -= 1;
          const next = this.waiters.shift();
          if (next) {
            next();
          }
        });
      });
    });
  }

  private async waitForRateSlot(): Promise<void> {
    let release: () => void = () => {};
    const previous = this.rateTail;
    this.rateTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      const wait = this.nextRequestAt - this.now();
      if (wait > 0) {
        await this.sleep(wait);
      }
      this.nextRequestAt = this.now() + 60_000 / this.config.ratePerMinute;
    } finally {
      release();
    }
  }

  private reserveBudget(texts: readonly string[]): void {
    this.resetUsageIfNeeded();
    const estimatedTokens = Math.max(
      1,
      texts.reduce((total, text) => total + Math.ceil(text.length / 4), 0)
    );
    if (
      this.requests + 1 > this.config.maxRequestsPerDay ||
      this.tokens + estimatedTokens > this.config.dailyTokenBudget
    ) {
      throw embeddingError("EMBEDDING_BUDGET_EXCEEDED", "嵌入请求超过每日请求或 token 预算", 429);
    }
    // Reserve before the request starts: a failed or ambiguous upstream call
    // may still be billable, so it must count toward the daily budget.
    this.requests += 1;
    this.tokens += estimatedTokens;
  }

  private adjustBudget(actualTokens: number | null, estimatedTokens: number): void {
    if (actualTokens === null || !Number.isFinite(actualTokens) || actualTokens < 0) {
      return;
    }
    const delta = Math.floor(actualTokens) - estimatedTokens;
    this.tokens = Math.max(0, this.tokens + delta);
  }

  private validateBatchResponse(
    parsed: unknown,
    expectedCount: number
  ): { vectors: number[][]; actualTokens: number | null } {
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务响应结构无效");
    }
    const record = parsed as Record<string, unknown>;
    const data = record.data;
    if (!Array.isArray(data) || data.length !== expectedCount) {
      throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务返回的向量数量不匹配");
    }
    const byIndex: Array<number[] | undefined> = new Array(expectedCount);
    for (const entry of data) {
      if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
        throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务返回了无效条目");
      }
      const item = entry as Record<string, unknown>;
      const index = item.index;
      if (
        typeof index !== "number" ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= expectedCount ||
        byIndex[index] !== undefined
      ) {
        throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务返回了重复或越界的索引");
      }
      const embedding = item.embedding;
      if (!Array.isArray(embedding) || embedding.length !== this.config.dimensions) {
        throw embeddingError("EMBEDDING_DIMENSION_MISMATCH", "嵌入向量维度与配置不一致");
      }
      const vector: number[] = [];
      let squaredNorm = 0;
      for (const component of embedding) {
        if (typeof component !== "number" || !Number.isFinite(component)) {
          throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入向量包含非有限数值");
        }
        vector.push(component);
        squaredNorm += component * component;
      }
      if (!Number.isFinite(squaredNorm) || squaredNorm === 0) {
        throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入向量为零向量或数值溢出");
      }
      byIndex[index] = vector;
    }
    const vectors: number[][] = [];
    for (let index = 0; index < expectedCount; index += 1) {
      const vector = byIndex[index];
      if (!vector) {
        throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务缺少响应索引");
      }
      vectors.push(vector);
    }
    let actualTokens: number | null = null;
    if (record.usage !== undefined && record.usage !== null) {
      if (typeof record.usage !== "object" || Array.isArray(record.usage)) {
        throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务 usage 结构无效");
      }
      const usage = record.usage as Record<string, unknown>;
      if (
        typeof usage.total_tokens === "number" &&
        Number.isFinite(usage.total_tokens) &&
        usage.total_tokens >= 0
      ) {
        actualTokens = usage.total_tokens;
      }
    }
    return { vectors, actualTokens };
  }

  private async requestBatch(texts: readonly string[]): Promise<number[][]> {
    const estimatedTokens = Math.max(
      1,
      texts.reduce((total, text) => total + Math.ceil(text.length / 4), 0)
    );
    this.reserveBudget(texts);
    await this.waitForRateSlot();
    const releaseSlot = await this.acquireConcurrencySlot();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;
    const controller = new AbortController();
    try {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.config.timeoutMs);
      const payload = JSON.stringify({
        model: this.config.model,
        input: texts,
        dimensions: this.config.dimensions,
        encoding_format: "float"
      });
      let response: Response;
      try {
        response = await this.fetchImpl(this.config.endpointUrl, {
          method: "POST",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "content-type": "application/json",
            accept: "application/json",
            ...(this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {})
          },
          body: payload
        });
      } catch (error) {
        if (timedOut || (error as { name?: string } | null)?.name === "AbortError") {
          throw embeddingError("EMBEDDING_TIMEOUT", "嵌入服务请求超时", 504);
        }
        throw embeddingError("EMBEDDING_NETWORK_ERROR", "无法连接嵌入服务");
      }
      if (response.status >= 300 && response.status < 400) {
        throw embeddingError("EMBEDDING_REDIRECT_BLOCKED", "嵌入服务重定向被拒绝");
      }
      if (response.status !== 200) {
        throw embeddingError("EMBEDDING_HTTP_ERROR", "嵌入服务返回非成功状态", 502);
      }
      let responseUrl: URL;
      try {
        responseUrl = new URL(response.url);
      } catch {
        throw embeddingError("EMBEDDING_ORIGIN_MISMATCH", "嵌入服务响应来源无效");
      }
      if (
        responseUrl.origin !== new URL(this.config.baseUrl).origin ||
        responseUrl.pathname !== new URL(this.config.endpointUrl).pathname
      ) {
        throw embeddingError("EMBEDDING_ORIGIN_MISMATCH", "嵌入服务响应来源与固定端点不一致");
      }
      const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
      if (!contentType.startsWith("application/json")) {
        throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务未返回 JSON");
      }
      let parsed: unknown;
      try {
        const text = await readBoundedBody(response, this.config.maxResponseBytes);
        parsed = JSON.parse(text);
      } catch (error) {
        if (error instanceof CallerWikiError) {
          throw error;
        }
        if (timedOut) {
          throw embeddingError("EMBEDDING_TIMEOUT", "嵌入服务请求超时", 504);
        }
        throw embeddingError("EMBEDDING_RESPONSE_INVALID", "嵌入服务响应不是合法 JSON");
      }
      const validated = this.validateBatchResponse(parsed, texts.length);
      this.adjustBudget(validated.actualTokens, estimatedTokens);
      return validated.vectors;
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
      releaseSlot();
    }
  }

  async embed(
    texts: readonly string[],
    purpose: EmbeddingPurpose
  ): Promise<number[][]> {
    if (!embeddingPermissionAllowed(this.config, purpose)) {
      throw embeddingError(
        "EMBEDDING_EGRESS_NOT_AUTHORIZED",
        purpose === "knowledge"
          ? "尚未授权将已发布知识发送至嵌入服务"
          : "尚未授权将查询发送至嵌入服务",
        403
      );
    }
    if (texts.length === 0) {
      return [];
    }
    for (const text of texts) {
      if (typeof text !== "string" || text.trim() === "") {
        throw embeddingError("EMBEDDING_INPUT_INVALID", "嵌入输入不能为空", 422);
      }
      if (text.length > this.config.maxInputChars) {
        throw embeddingError("EMBEDDING_INPUT_TOO_LARGE", "嵌入输入超过长度限制", 413);
      }
      if (containsSecretLikeContent(text)) {
        throw embeddingError("EMBEDDING_SECRET_BLOCKED", "疑似密钥内容不得发送至嵌入服务", 403);
      }
    }
    const vectors: number[][] = [];
    const batchSize = Math.min(this.config.maxBatch, EMBEDDING_MAX_BATCH);
    for (let offset = 0; offset < texts.length; offset += batchSize) {
      const batch = texts.slice(offset, offset + batchSize);
      const embedded = await this.requestBatch(batch);
      vectors.push(...embedded);
    }
    return vectors;
  }
}
