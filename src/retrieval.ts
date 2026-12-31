import path from "node:path";
import {
  OpenAICompatibleEmbeddingClient,
  containsSecretLikeContent,
  embeddingConfigFingerprint,
  embeddingPermissionAllowed,
  loadEmbeddingConfig
} from "./embeddings.ts";
import type { EmbeddingConfig, EmbeddingUsage } from "./embeddings.ts";
import { CallerWikiError } from "./errors.ts";
import { sha256Hex, stableStringify } from "./hash.ts";
import {
  Bm25Index,
  cosineSimilarity,
  documentFromPublicItem,
  normalizeSearchText
} from "./search.ts";
import type { Bm25Result, Bm25IndexOptions } from "./search.ts";
import { FileStorageAdapter } from "./storage.ts";
import type { StorageAdapter } from "./storage.ts";
import {
  VectorCache,
  createEphemeralVectorCacheKey,
  createVectorCacheKeyFile,
  vectorCacheKeyFor
} from "./vector-cache.ts";
import type { VectorCacheIdentity } from "./vector-cache.ts";
import type {
  KnowledgeItem,
  PublicItem,
  QueryEmbeddingState,
  RetrievalIndexState,
  SearchIndexCoverage,
  SearchMode,
  SearchRequestMode,
  SearchStatus
} from "./types.ts";

const DEFAULT_TOP_K = 20;
const MAX_TOP_K = 100;
const DEFAULT_RRF_K = 60;
const DEFAULT_BM25_K1 = 1.2;
const DEFAULT_BM25_B = 0.75;
const DEFAULT_VECTOR_THRESHOLD = 0.6;
const DEFAULT_QUERY_CACHE_ENTRIES = 64;
const DEFAULT_MAX_CACHED_VECTORS = 5_000;

export interface RetrievalSettings {
  mode: SearchRequestMode;
  topK: number;
  rrfK: number;
  bm25K1: number;
  bm25B: number;
  vectorThreshold: number;
  queryCacheEntries: number;
  maxCachedVectors: number;
}

export interface RetrievalSettingsResult {
  settings: RetrievalSettings;
  warnings: string[];
}

export interface RetrievalCandidate {
  item: PublicItem;
  fresh: boolean;
}

export interface RetrievalSearchOptions {
  topK?: number;
  searchMode?: SearchRequestMode;
}

export interface RetrievalSearchOutcome {
  results: PublicItem[];
  searchMode: SearchMode;
  searchStatus: SearchStatus;
}

export interface RetrievalRebuildReport {
  rebuilt: boolean;
  searchMode: SearchMode;
  fallbackReason: string | null;
  fallbackReasons: string[];
  indexCoverage: SearchIndexCoverage;
  embeddedThisRun: number;
  cacheHits: number;
  invalidated: number;
  provider: string | null;
  model: string | null;
  dimensions: number | null;
  indexFingerprint: string | null;
  usage: EmbeddingUsage | null;
  warnings: string[];
}

function parseFloatSetting(
  raw: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number
): { value: number; invalid: boolean } {
  if (raw === undefined || raw.trim() === "") {
    return { value: fallback, invalid: false };
  }
  const value = Number(raw.trim());
  return {
    value,
    invalid: !Number.isFinite(value) || value < minimum || value > maximum
  };
}

function parseIntegerSetting(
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

export function loadRetrievalSettings(env: Record<string, string | undefined>): RetrievalSettingsResult {
  const warnings: string[] = [];
  const rawMode = (env.CALLERWIKI_SEARCH_MODE ?? "").trim().toLowerCase();
  const mode: SearchRequestMode =
    rawMode === "auto" || rawMode === "hybrid" || rawMode === "bm25" ? rawMode : "auto";
  if (rawMode !== "" && rawMode !== "auto" && rawMode !== "hybrid" && rawMode !== "bm25") {
    warnings.push("invalid_setting:CALLERWIKI_SEARCH_MODE");
  }
  const topK = parseIntegerSetting(env.CALLERWIKI_SEARCH_TOP_K, DEFAULT_TOP_K, 1, MAX_TOP_K);
  if (topK.invalid) {
    warnings.push("invalid_setting:CALLERWIKI_SEARCH_TOP_K");
  }
  const rrfK = parseIntegerSetting(env.CALLERWIKI_SEARCH_RRF_K, DEFAULT_RRF_K, 1, 1_000);
  if (rrfK.invalid) {
    warnings.push("invalid_setting:CALLERWIKI_SEARCH_RRF_K");
  }
  const bm25K1 = parseFloatSetting(env.CALLERWIKI_SEARCH_BM25_K1, DEFAULT_BM25_K1, 0.05, 10);
  if (bm25K1.invalid) {
    warnings.push("invalid_setting:CALLERWIKI_SEARCH_BM25_K1");
  }
  const bm25B = parseFloatSetting(env.CALLERWIKI_SEARCH_BM25_B, DEFAULT_BM25_B, 0, 1);
  if (bm25B.invalid) {
    warnings.push("invalid_setting:CALLERWIKI_SEARCH_BM25_B");
  }
  const vectorThreshold = parseFloatSetting(
    env.CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD,
    DEFAULT_VECTOR_THRESHOLD,
    0,
    1
  );
  if (vectorThreshold.invalid) {
    warnings.push("invalid_setting:CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD");
  }
  const queryCacheEntries = parseIntegerSetting(
    env.CALLERWIKI_EMBEDDING_QUERY_CACHE_ENTRIES,
    DEFAULT_QUERY_CACHE_ENTRIES,
    1,
    512
  );
  if (queryCacheEntries.invalid) {
    warnings.push("invalid_setting:CALLERWIKI_EMBEDDING_QUERY_CACHE_ENTRIES");
  }
  const maxCachedVectors = parseIntegerSetting(
    env.CALLERWIKI_EMBEDDING_MAX_CACHED_VECTORS,
    DEFAULT_MAX_CACHED_VECTORS,
    20,
    100_000
  );
  if (maxCachedVectors.invalid) {
    warnings.push("invalid_setting:CALLERWIKI_EMBEDDING_MAX_CACHED_VECTORS");
  }
  return {
    settings: {
      mode,
      topK: topK.invalid ? DEFAULT_TOP_K : topK.value,
      rrfK: rrfK.invalid ? DEFAULT_RRF_K : rrfK.value,
      bm25K1: bm25K1.invalid ? DEFAULT_BM25_K1 : bm25K1.value,
      bm25B: bm25B.invalid ? DEFAULT_BM25_B : bm25B.value,
      vectorThreshold: vectorThreshold.invalid ? DEFAULT_VECTOR_THRESHOLD : vectorThreshold.value,
      queryCacheEntries: queryCacheEntries.invalid
        ? DEFAULT_QUERY_CACHE_ENTRIES
        : queryCacheEntries.value,
      maxCachedVectors: maxCachedVectors.invalid
        ? DEFAULT_MAX_CACHED_VECTORS
        : maxCachedVectors.value
    },
    warnings: [...new Set(warnings)]
  };
}

export function resolveRetrievalTopK(raw: number | undefined, fallback: number): number {
  if (raw === undefined) {
    return fallback;
  }
  if (!Number.isInteger(raw) || raw < 1 || raw > MAX_TOP_K) {
    throw new RangeError(`topK must be an integer from 1 to ${MAX_TOP_K}`);
  }
  return raw;
}

function normalizedRequestMode(value: unknown, fallback: SearchRequestMode): SearchRequestMode {
  if (value === undefined) {
    return fallback;
  }
  if (value === "auto" || value === "hybrid" || value === "bm25") {
    return value;
  }
  throw new RangeError("searchMode must be auto, hybrid or bm25");
}

/**
 * Stable content hash of only the published AI knowledge that is eligible for
 * embedding. Evidence excerpts, source paths/revisions, attachment names and
 * provenance are deliberately excluded.
 */
export function publicItemEmbeddingContentHash(
  item: Pick<
    PublicItem,
    "itemId" | "key" | "kind" | "title" | "statement" | "appliesTo" | "currentVersion" | "fromKey" | "toKey"
  >
): string {
  return sha256Hex(
    stableStringify({
      schema: "callerwiki-published-ai-knowledge-v1",
      itemId: item.itemId,
      key: item.key,
      kind: item.kind,
      title: item.title,
      statement: item.statement,
      appliesTo: item.appliesTo,
      currentVersion: item.currentVersion,
      ...(item.fromKey ? { fromKey: item.fromKey } : {}),
      ...(item.toKey ? { toKey: item.toKey } : {})
    })
  );
}

/**
 * Embedding input is built only from the published AI knowledge item. It
 * never contains raw Markdown, source paths, evidence excerpts or attachments.
 */
export function embeddingTextForItem(
  item: Pick<PublicItem, "kind" | "key" | "title" | "statement" | "appliesTo" | "fromKey" | "toKey">
): string {
  const appliesTo = Object.keys(item.appliesTo)
    .sort()
    .map((key) => `${key}=${item.appliesTo[key] ?? ""}`)
    .join(", ");
  return [
    `kind: ${item.kind}`,
    `key: ${item.key}`,
    `title: ${item.title}`,
    `statement: ${item.statement}`,
    `appliesTo: ${appliesTo}`,
    ...(item.fromKey ? [`fromKey: ${item.fromKey}`] : []),
    ...(item.toKey ? [`toKey: ${item.toKey}`] : [])
  ].join("\n");
}

function errorCode(error: unknown): string {
  if (error instanceof CallerWikiError) {
    return error.code.toLowerCase();
  }
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{2,80}$/.test(code)
    ? code.toLowerCase()
    : "vector_pipeline_failed";
}

class BoundedQueryVectorCache {
  private readonly entries = new Map<string, number[]>();
  private readonly maxEntries: number;

  constructor(maxEntries: number) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  get(key: string): number[] | null {
    const value = this.entries.get(key);
    if (!value) {
      return null;
    }
    // LRU refresh; neither the raw query nor its text is stored here.
    this.entries.delete(key);
    this.entries.set(key, value);
    return value.slice();
  }

  set(key: string, vector: readonly number[]): void {
    this.entries.delete(key);
    this.entries.set(key, vector.slice());
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest === undefined) {
        break;
      }
      this.entries.delete(oldest);
    }
  }
}

interface PreparedDocument {
  item: PublicItem;
  fresh: boolean;
  contentHash: string;
  embeddingText: string;
  vectorEligible: boolean;
  identity: VectorCacheIdentity | null;
}

interface PreparedCorpus {
  candidates: RetrievalCandidate[];
  documents: PreparedDocument[];
  documentsById: Map<string, PreparedDocument>;
  bm25: Bm25Index;
  vectorCandidates: number;
  vectorEligible: number;
  skippedSecretLike: number;
  skippedOversize: number;
  staleExcludedFromVector: number;
}

interface VectorWorkState {
  indexed: Map<string, number[]>;
  coverage: SearchIndexCoverage;
  invalidated: number;
  failure: string | null;
}

interface Pagination {
  topK: number;
  requestedMode: SearchRequestMode;
}

export interface HybridSearchEngineOptions {
  settings?: RetrievalSettings;
  settingsWarnings?: string[];
  embeddingConfig?: EmbeddingConfig | null;
  embeddingUnavailableReasons?: string[];
  vectorCacheKey?: Buffer | null;
  vectorCache?: VectorCache;
  embeddingClient?: OpenAICompatibleEmbeddingClient;
}

/**
 * Hybrid retrieval engine. The service computes the authorization/appliesTo/
 * publication/freshness-filtered candidate list and passes only that list in;
 * this class never reads raw vault files, candidates, attachments or source
 * snapshots. BM25 and vector corpora are therefore built after those filters.
 */
export class HybridSearchEngine {
  readonly settings: RetrievalSettings;
  private readonly adapter: StorageAdapter;
  private readonly settingsWarnings: string[];
  private readonly embeddingConfig: EmbeddingConfig | null;
  private readonly embeddingUnavailableReasons: string[];
  private readonly embeddingClient: OpenAICompatibleEmbeddingClient | null;
  private readonly vectorCache: VectorCache | null;
  private readonly fingerprint: string | null;
  private readonly queryCache: BoundedQueryVectorCache;

  constructor(adapter: StorageAdapter, options: HybridSearchEngineOptions = {}) {
    const defaults = loadRetrievalSettings({});
    this.adapter = adapter;
    this.settings = options.settings ?? defaults.settings;
    this.settingsWarnings = [...new Set(options.settingsWarnings ?? [])];
    this.embeddingConfig = options.embeddingConfig ?? null;
    this.embeddingUnavailableReasons = [...new Set(options.embeddingUnavailableReasons ?? [])];
    this.fingerprint = this.embeddingConfig
      ? embeddingConfigFingerprint(this.embeddingConfig)
      : null;
    this.queryCache = new BoundedQueryVectorCache(this.settings.queryCacheEntries);
    if (this.embeddingConfig) {
      const cacheKey = options.vectorCacheKey ?? null;
      if (!options.vectorCache && !cacheKey) {
        throw new Error("embedding retrieval requires an owner-only vector cache key");
      }
      this.vectorCache =
        options.vectorCache ??
        new VectorCache(adapter, cacheKey as Buffer, {
          maxEntries: this.settings.maxCachedVectors
        });
      this.embeddingClient =
        options.embeddingClient ?? new OpenAICompatibleEmbeddingClient(this.embeddingConfig);
    } else {
      this.vectorCache = null;
      this.embeddingClient = null;
    }
  }

  private availability(): { available: boolean; reason: string | null; reasons: string[] } {
    if (!this.embeddingConfig) {
      const reasons =
        this.embeddingUnavailableReasons.length > 0
          ? this.embeddingUnavailableReasons
          : ["embedding_not_configured"];
      const structural = reasons.some((reason) =>
        [
          "embedding_base_url_missing",
          "embedding_model_missing_or_invalid",
          "embedding_dimensions_missing_or_invalid",
          "embedding_base_url_invalid",
          "embedding_base_url_requires_https"
        ].includes(reason)
      );
      return {
        available: false,
        reason: structural ? "embedding_not_configured" : (reasons[0] ?? "embedding_not_configured"),
        reasons
      };
    }
    if (!this.embeddingConfig.permissions.egressEnabled) {
      return { available: false, reason: "embedding_egress_disabled", reasons: ["embedding_egress_disabled"] };
    }
    if (!embeddingPermissionAllowed(this.embeddingConfig, "knowledge")) {
      return {
        available: false,
        reason: "knowledge_egress_not_authorized",
        reasons: ["knowledge_egress_not_authorized"]
      };
    }
    if (!embeddingPermissionAllowed(this.embeddingConfig, "query")) {
      return {
        available: false,
        reason: "query_egress_not_authorized",
        reasons: ["query_egress_not_authorized"]
      };
    }
    return { available: true, reason: null, reasons: [] };
  }

  private prepare(candidates: readonly RetrievalCandidate[]): PreparedCorpus {
    const sorted = candidates
      .slice()
      .sort((left, right) => left.item.itemId.localeCompare(right.item.itemId));
    const bm25 = new Bm25Index(
      sorted.map((candidate) => documentFromPublicItem(candidate.item)),
      { k1: this.settings.bm25K1, b: this.settings.bm25B } satisfies Bm25IndexOptions
    );
    const documents: PreparedDocument[] = [];
    let vectorCandidates = 0;
    let vectorEligible = 0;
    let skippedSecretLike = 0;
    let skippedOversize = 0;
    let staleExcludedFromVector = 0;
    for (const candidate of sorted) {
      const contentHash = publicItemEmbeddingContentHash(candidate.item);
      const embeddingText = embeddingTextForItem(candidate.item);
      let eligible = false;
      let identity: VectorCacheIdentity | null = null;
      if (!candidate.fresh) {
        staleExcludedFromVector += 1;
      } else {
        vectorCandidates += 1;
        if (containsSecretLikeContent(embeddingText)) {
          skippedSecretLike += 1;
        } else if (
          this.embeddingConfig &&
          embeddingText.length > this.embeddingConfig.maxInputChars
        ) {
          skippedOversize += 1;
        } else if (this.embeddingConfig && this.fingerprint) {
          eligible = true;
          vectorEligible += 1;
          identity = {
            itemId: candidate.item.itemId,
            itemVersion: candidate.item.currentVersion,
            contentHash,
            fingerprint: this.fingerprint,
            provider: this.embeddingConfig.provider,
            model: this.embeddingConfig.model,
            dimensions: this.embeddingConfig.dimensions
          };
        }
      }
      documents.push({
        item: candidate.item,
        fresh: candidate.fresh,
        contentHash,
        embeddingText,
        vectorEligible: eligible,
        identity
      });
    }
    return {
      candidates: sorted,
      documents,
      documentsById: new Map(documents.map((document) => [document.item.itemId, document])),
      bm25,
      vectorCandidates,
      vectorEligible,
      skippedSecretLike,
      skippedOversize,
      staleExcludedFromVector
    };
  }

  private emptyCoverage(prepared: PreparedCorpus): SearchIndexCoverage {
    return {
      corpusSize: prepared.candidates.length,
      vectorCandidates: prepared.vectorCandidates,
      indexed: 0,
      coverageRatio: 0,
      complete: prepared.vectorCandidates === 0,
      skippedSecretLike: prepared.skippedSecretLike,
      skippedOversize: prepared.skippedOversize,
      staleExcludedFromVector: prepared.staleExcludedFromVector,
      cacheHits: 0,
      newlyEmbedded: 0
    };
  }

  private coverageFor(
    prepared: PreparedCorpus,
    indexed: number,
    cacheHits: number,
    newlyEmbedded: number
  ): SearchIndexCoverage {
    return {
      corpusSize: prepared.candidates.length,
      vectorCandidates: prepared.vectorCandidates,
      indexed,
      coverageRatio:
        prepared.vectorCandidates > 0 ? Math.min(1, indexed / prepared.vectorCandidates) : 0,
      complete: indexed === prepared.vectorCandidates,
      skippedSecretLike: prepared.skippedSecretLike,
      skippedOversize: prepared.skippedOversize,
      staleExcludedFromVector: prepared.staleExcludedFromVector,
      cacheHits,
      newlyEmbedded
    };
  }

  private async inspectVectors(prepared: PreparedCorpus): Promise<VectorWorkState> {
    const indexed = new Map<string, number[]>();
    let cacheHits = 0;
    if (this.vectorCache) {
      for (const document of prepared.documents) {
        if (!document.vectorEligible || !document.identity) {
          continue;
        }
        try {
          const cached = await this.vectorCache.get(document.identity);
          if (cached) {
            indexed.set(document.item.itemId, cached.vector.slice());
            cacheHits += 1;
          }
        } catch {
          // A damaged/unreadable cache is a miss; BM25 remains available.
        }
      }
    }
    return {
      indexed,
      coverage: this.coverageFor(prepared, indexed.size, cacheHits, 0),
      invalidated: 0,
      failure: null
    };
  }

  private async loadVectors(prepared: PreparedCorpus): Promise<VectorWorkState> {
    const cache = this.vectorCache;
    const client = this.embeddingClient;
    const config = this.embeddingConfig;
    if (!cache || !client || !config) {
      return this.inspectVectors(prepared);
    }
    let invalidated = 0;
    try {
      const keepByItem = new Map<string, ReadonlySet<string>>();
      for (const document of prepared.documents) {
        if (document.vectorEligible && document.identity) {
          keepByItem.set(
            document.item.itemId,
            new Set([vectorCacheKeyFor(document.identity)])
          );
        } else {
          // Stale, secret-like or oversized published items must not keep old
          // encryption-cache vectors around as candidates for resurrection.
          keepByItem.set(document.item.itemId, new Set());
        }
      }
      invalidated += await cache.pruneForItems(keepByItem);
    } catch (error) {
      return {
        indexed: new Map(),
        coverage: this.emptyCoverage(prepared),
        invalidated,
        failure: errorCode(error)
      };
    }

    const indexed = new Map<string, number[]>();
    const missing: PreparedDocument[] = [];
    let cacheHits = 0;
    let newlyEmbedded = 0;
    for (const document of prepared.documents) {
      if (!document.vectorEligible || !document.identity) {
        continue;
      }
      try {
        const cached = await cache.get(document.identity);
        if (cached) {
          indexed.set(document.item.itemId, cached.vector.slice());
          cacheHits += 1;
        } else {
          missing.push(document);
        }
      } catch {
        missing.push(document);
      }
    }
    if (missing.length > 0) {
      let vectors: number[][];
      try {
        // Only filtered, published, fresh, non-secret-like AI knowledge text
        // reaches this call. Raw sources/evidence/attachments are never here.
        vectors = await client.embed(
          missing.map((document) => document.embeddingText),
          "knowledge"
        );
      } catch (error) {
        return {
          indexed,
          coverage: this.coverageFor(prepared, indexed.size, cacheHits, newlyEmbedded),
          invalidated,
          failure: errorCode(error)
        };
      }
      for (let index = 0; index < missing.length; index += 1) {
        const document = missing[index] as PreparedDocument;
        const identity = document.identity as VectorCacheIdentity;
        const vector = vectors[index] as number[];
        // The embedding call is asynchronous. Never write a vector for an item
        // that was withdrawn/updated while the provider request was in flight;
        // the service will revalidate and rerun against live state instead.
        const liveRecord = await this.adapter.getRecord<KnowledgeItem>(
          "items",
          document.item.itemId
        );
        if (
          !liveRecord ||
          liveRecord.value.status !== "published" ||
          liveRecord.value.version !== identity.itemVersion
        ) {
          return {
            indexed,
            coverage: this.coverageFor(prepared, indexed.size, cacheHits, newlyEmbedded),
            invalidated,
            failure: "candidate_changed_during_embedding"
          };
        }
        try {
          await cache.put({ ...identity, vector });
        } catch (error) {
          return {
            indexed,
            coverage: this.coverageFor(prepared, indexed.size, cacheHits, newlyEmbedded),
            invalidated,
            failure: errorCode(error)
          };
        }
        indexed.set(document.item.itemId, vector.slice());
        newlyEmbedded += 1;
      }
      try {
        await cache.enforceLimit();
      } catch {
        // Search can still use the verified in-memory vectors for this request;
        // the next request will treat missing records as enc cache misses.
      }
    }
    return {
      indexed,
      coverage: this.coverageFor(prepared, indexed.size, cacheHits, newlyEmbedded),
      invalidated,
      failure: null
    };
  }

  private deriveIndexState(
    coverage: SearchIndexCoverage,
    available: boolean
  ): RetrievalIndexState {
    if (!this.embeddingConfig) {
      return "not_configured";
    }
    if (!this.embeddingConfig.permissions.egressEnabled) {
      return "egress_disabled";
    }
    if (!available) {
      return "permission_denied";
    }
    if (coverage.vectorCandidates === 0) {
      return "unavailable";
    }
    if (coverage.indexed === 0) {
      return "not_built";
    }
    return coverage.complete ? "ready" : "partial";
  }

  private buildStatus(input: {
    prepared: PreparedCorpus;
    coverage: SearchIndexCoverage;
    requestedMode: SearchRequestMode;
    searchMode: SearchMode;
    fallbackReason: string | null;
    fallbackReasons?: string[];
    queryEmbedding: QueryEmbeddingState;
    queryCacheHit: boolean;
    vectorOnlyCandidateCount: number;
    topK: number;
    available: boolean;
    fusion: "rrf" | "none";
  }): SearchStatus {
    const reasons = new Set<string>();
    if (this.embeddingConfig && !this.embeddingConfig.permissions.egressEnabled) {
      reasons.add("embedding_egress_disabled");
    }
    if (!input.available) {
      if (!this.embeddingConfig) {
        const unavailable = this.availability();
        reasons.add(unavailable.reason ?? "embedding_not_configured");
        for (const reason of unavailable.reasons) {
          reasons.add(reason);
        }
      } else if (this.embeddingConfig.permissions.egressEnabled) {
        reasons.add(
          !embeddingPermissionAllowed(this.embeddingConfig, "knowledge")
            ? "knowledge_egress_not_authorized"
            : "query_egress_not_authorized"
        );
      }
    }
    if (input.fallbackReason) {
      reasons.add(input.fallbackReason);
    }
    for (const reason of input.fallbackReasons ?? []) {
      reasons.add(reason);
    }
    const warnings = new Set(this.settingsWarnings);
    if (input.coverage.skippedSecretLike > 0) {
      warnings.add(`skipped_secret_like_knowledge:${input.coverage.skippedSecretLike}`);
    }
    if (input.coverage.skippedOversize > 0) {
      warnings.add(`skipped_oversize_knowledge:${input.coverage.skippedOversize}`);
    }
    if (input.coverage.staleExcludedFromVector > 0) {
      warnings.add(`stale_items_not_embedded:${input.coverage.staleExcludedFromVector}`);
    }
    if (
      input.searchMode === "hybrid" &&
      input.coverage.indexed < input.coverage.vectorCandidates
    ) {
      warnings.add(
        `partial_vector_coverage:${input.coverage.indexed}/${input.coverage.vectorCandidates}`
      );
    }
    return {
      searchMode: input.searchMode,
      requestedMode: input.requestedMode,
      hybridActive: input.searchMode === "hybrid",
      fallbackReason: input.fallbackReason,
      fallbackReasons: [...reasons],
      indexState: this.deriveIndexState(input.coverage, input.available),
      bm25CorpusSize: input.prepared.candidates.length,
      fusion: input.fusion,
      revisionRechecked: false,
      attempts: 0,
      warnings: [...warnings],
      vector: {
        configured: this.embeddingConfig !== null,
        enabled: input.available,
        used: input.searchMode === "hybrid",
        provider: this.embeddingConfig?.provider ?? null,
        model: this.embeddingConfig?.model ?? null,
        dimensions: this.embeddingConfig?.dimensions ?? null,
        indexFingerprint: this.fingerprint,
        vectorOnlyThreshold: this.settings.vectorThreshold,
        topK: input.topK,
        rrfK: this.settings.rrfK,
        queryEmbedding: input.queryEmbedding,
        queryCacheHit: input.queryCacheHit,
        vectorOnlyCandidateCount: input.vectorOnlyCandidateCount,
        indexCoverage: input.coverage
      }
    };
  }

  private bm25Results(prepared: PreparedCorpus, query: string, topK: number): PublicItem[] {
    if (normalizeSearchText(query) === "") {
      return prepared.candidates
        .map((candidate) => candidate.item)
        .sort((left, right) => left.itemId.localeCompare(right.itemId))
        .slice(0, topK);
    }
    return prepared.bm25
      .search(query, { gate: true })
      .map((match) => prepared.documentsById.get(match.itemId)?.item)
      .filter((item): item is PublicItem => item !== undefined)
      .slice(0, topK);
  }

  private async fallbackOutcome(input: {
    prepared: PreparedCorpus;
    query: string;
    pagination: Pagination;
    fallbackReason: string;
    fallbackReasons?: string[];
    queryEmbedding: QueryEmbeddingState;
    available: boolean;
    coverage?: SearchIndexCoverage;
  }): Promise<RetrievalSearchOutcome> {
    const inspected = input.coverage ? null : await this.inspectVectors(input.prepared);
    const coverage = input.coverage ?? inspected!.coverage;
    return {
      results: this.bm25Results(input.prepared, input.query, input.pagination.topK),
      searchMode: "bm25",
      searchStatus: this.buildStatus({
        prepared: input.prepared,
        coverage,
        requestedMode: input.pagination.requestedMode,
        searchMode: "bm25",
        fallbackReason: input.fallbackReason,
        fallbackReasons: input.fallbackReasons,
        queryEmbedding: input.queryEmbedding,
        queryCacheHit: false,
        vectorOnlyCandidateCount: 0,
        topK: input.pagination.topK,
        available: input.available,
        fusion: "none"
      })
    };
  }

  async search(
    candidates: readonly RetrievalCandidate[],
    query: string,
    options: RetrievalSearchOptions = {}
  ): Promise<RetrievalSearchOutcome> {
    const prepared = this.prepare(candidates);
    const topK = resolveRetrievalTopK(options.topK, this.settings.topK);
    const requestedMode = normalizedRequestMode(options.searchMode, this.settings.mode);
    const pagination: Pagination = { topK, requestedMode };
    const availability = this.availability();
    const normalizedQuery = normalizeSearchText(query);

    if (requestedMode === "bm25") {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: "bm25_requested",
        queryEmbedding: "not_requested",
        available: availability.available
      });
    }
    if (normalizedQuery === "") {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: "empty_query",
        queryEmbedding: "not_requested",
        available: availability.available
      });
    }
    if (!availability.available) {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: availability.reason ?? "embedding_not_configured",
        fallbackReasons: availability.reasons,
        queryEmbedding: this.embeddingConfig ? "blocked_by_permission" : "not_configured",
        available: false
      });
    }
    const config = this.embeddingConfig as EmbeddingConfig;
    const client = this.embeddingClient as OpenAICompatibleEmbeddingClient;
    const trimmedQuery = query.trim();
    if (containsSecretLikeContent(trimmedQuery)) {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: "query_secret_like_blocked",
        queryEmbedding: "blocked_secret_like",
        available: true
      });
    }
    if (trimmedQuery.length > config.maxInputChars) {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: "query_too_large",
        queryEmbedding: "blocked_too_large",
        available: true
      });
    }
    if (prepared.vectorCandidates === 0) {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: "no_fresh_vector_candidates",
        queryEmbedding: "not_requested",
        available: true
      });
    }
    if (prepared.vectorEligible === 0) {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: "no_vector_indexable_documents",
        queryEmbedding: "not_requested",
        available: true
      });
    }

    const vectorWork = await this.loadVectors(prepared);
    if (vectorWork.failure) {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: vectorWork.failure,
        queryEmbedding: "not_requested",
        available: true,
        coverage: vectorWork.coverage
      });
    }
    if (vectorWork.coverage.indexed === 0) {
      return this.fallbackOutcome({
        prepared,
        query,
        pagination,
        fallbackReason: "no_vector_indexable_documents",
        queryEmbedding: "not_requested",
        available: true,
        coverage: vectorWork.coverage
      });
    }

    const fingerprint = this.fingerprint as string;
    const queryCacheKey = sha256Hex(`${fingerprint}\n${trimmedQuery}`);
    let queryVector = this.queryCache.get(queryCacheKey);
    let queryCacheHit = queryVector !== null;
    if (!queryVector) {
      try {
        const embedded = await client.embed([trimmedQuery], "query");
        queryVector = embedded[0] ?? null;
        if (!queryVector) {
          throw new Error("missing query vector");
        }
        this.queryCache.set(queryCacheKey, queryVector);
      } catch (error) {
        return this.fallbackOutcome({
          prepared,
          query,
          pagination,
          fallbackReason: errorCode(error),
          queryEmbedding: "failed",
          available: true,
          coverage: vectorWork.coverage
        });
      }
    }

    const depth = Math.min(Math.max(topK * 4, 40), 200);
    const lexical = prepared.bm25
      .search(query, { gate: true })
      .slice(0, depth) as Bm25Result[];
    const lexicalRank = new Map<string, number>();
    const lexicalById = new Map<string, Bm25Result>();
    lexical.forEach((match, index) => {
      lexicalRank.set(match.itemId, index + 1);
      lexicalById.set(match.itemId, match);
    });

    const cosineById = new Map<string, number>();
    for (const [itemId, vector] of vectorWork.indexed) {
      cosineById.set(itemId, cosineSimilarity(queryVector, vector));
    }
    const dense = [...cosineById.entries()]
      .filter(([, similarity]) => similarity >= this.settings.vectorThreshold)
      .sort(
        (left, right) =>
          right[1] - left[1] || left[0].localeCompare(right[0])
      )
      .slice(0, depth);
    const denseRank = new Map<string, number>();
    dense.forEach(([itemId], index) => denseRank.set(itemId, index + 1));
    const vectorOnlyCandidateCount = dense.filter(
      ([itemId]) => !lexicalRank.has(itemId)
    ).length;

    const unionIds = new Set<string>([...lexicalRank.keys(), ...denseRank.keys()]);
    const fused: Array<{
      item: PublicItem;
      exactTier: 0 | 1 | 2;
      rrf: number;
      bm25: number;
      cosine: number;
      itemId: string;
    }> = [];
    for (const itemId of unionIds) {
      const document = prepared.documentsById.get(itemId);
      if (!document) {
        continue;
      }
      const lexRank = lexicalRank.get(itemId);
      const vecRank = denseRank.get(itemId);
      const rrf =
        (lexRank !== undefined ? 1 / (this.settings.rrfK + lexRank) : 0) +
        (vecRank !== undefined ? 1 / (this.settings.rrfK + vecRank) : 0);
      const lexicalMatch = lexicalById.get(itemId);
      fused.push({
        item: document.item,
        exactTier: lexicalMatch?.exactTier ?? 0,
        rrf,
        bm25: lexicalMatch?.score ?? 0,
        cosine: cosineById.get(itemId) ?? 0,
        itemId
      });
    }
    fused.sort(
      (left, right) =>
        right.exactTier - left.exactTier ||
        right.rrf - left.rrf ||
        right.bm25 - left.bm25 ||
        right.cosine - left.cosine ||
        left.itemId.localeCompare(right.itemId)
    );
    return {
      results: fused.slice(0, topK).map((entry) => entry.item),
      searchMode: "hybrid",
      searchStatus: this.buildStatus({
        prepared,
        coverage: vectorWork.coverage,
        requestedMode,
        searchMode: "hybrid",
        fallbackReason: null,
        queryEmbedding: "used",
        queryCacheHit,
        vectorOnlyCandidateCount,
        topK,
        available: true,
        fusion: "rrf"
      })
    };
  }

  /**
   * CLI/status inspection only. Reads the encrypted local cache to count
   * coverage but never performs an embedding request and never prunes.
   */
  async status(
    candidates: readonly RetrievalCandidate[],
    options: { searchMode?: SearchRequestMode } = {}
  ): Promise<SearchStatus> {
    const prepared = this.prepare(candidates);
    const requestedMode = normalizedRequestMode(options.searchMode, this.settings.mode);
    const availability = this.availability();
    const inspected = await this.inspectVectors(prepared);
    const canUseVectors =
      availability.available &&
      requestedMode !== "bm25" &&
      inspected.coverage.indexed > 0;
    const searchMode: SearchMode = canUseVectors ? "hybrid" : "bm25";
    const fallbackReason = canUseVectors
      ? null
      : requestedMode === "bm25"
        ? "bm25_requested"
        : !availability.available
          ? availability.reason
          : inspected.coverage.indexed === 0
            ? "vector_index_not_built"
            : null;
    return this.buildStatus({
      prepared,
      coverage: inspected.coverage,
      requestedMode,
      searchMode,
      fallbackReason,
      fallbackReasons: availability.reasons,
      queryEmbedding: "not_requested",
      queryCacheHit: false,
      vectorOnlyCandidateCount: 0,
      topK: this.settings.topK,
      available: availability.available,
      fusion: searchMode === "hybrid" ? "rrf" : "none"
    });
  }

  /**
   * Explicit owner CLI rebuild/prewarm. It only sees the already-filtered
   * candidate list from the service. Missing vectors are embedded in batches
   * and old versions/fingerprints for the same items are invalidated.
   */
  async rebuild(candidates: readonly RetrievalCandidate[]): Promise<RetrievalRebuildReport> {
    const prepared = this.prepare(candidates);
    const availability = this.availability();
    const base = {
      provider: this.embeddingConfig?.provider ?? null,
      model: this.embeddingConfig?.model ?? null,
      dimensions: this.embeddingConfig?.dimensions ?? null,
      indexFingerprint: this.fingerprint
    };
    if (!availability.available) {
      const inspected = await this.inspectVectors(prepared);
      return {
        rebuilt: false,
        searchMode: "bm25",
        fallbackReason: availability.reason,
        fallbackReasons: availability.reasons,
        indexCoverage: inspected.coverage,
        embeddedThisRun: 0,
        cacheHits: inspected.coverage.cacheHits,
        invalidated: 0,
        ...base,
        usage: null,
        warnings: [...this.settingsWarnings]
      };
    }
    if (prepared.vectorCandidates === 0) {
      const inspected = await this.inspectVectors(prepared);
      return {
        rebuilt: false,
        searchMode: "bm25",
        fallbackReason: "no_fresh_vector_candidates",
        fallbackReasons: ["no_fresh_vector_candidates"],
        indexCoverage: inspected.coverage,
        embeddedThisRun: 0,
        cacheHits: inspected.coverage.cacheHits,
        invalidated: 0,
        ...base,
        usage: this.embeddingClient?.getUsage() ?? null,
        warnings: [...this.settingsWarnings]
      };
    }
    if (prepared.vectorEligible === 0) {
      const inspected = await this.inspectVectors(prepared);
      return {
        rebuilt: false,
        searchMode: "bm25",
        fallbackReason: "no_vector_indexable_documents",
        fallbackReasons: ["no_vector_indexable_documents"],
        indexCoverage: inspected.coverage,
        embeddedThisRun: 0,
        cacheHits: inspected.coverage.cacheHits,
        invalidated: 0,
        ...base,
        usage: this.embeddingClient?.getUsage() ?? null,
        warnings: [...this.settingsWarnings]
      };
    }
    const work = await this.loadVectors(prepared);
    const built = work.failure === null && work.coverage.indexed > 0;
    return {
      rebuilt: built,
      searchMode: built ? "hybrid" : "bm25",
      fallbackReason: work.failure,
      fallbackReasons: work.failure ? [work.failure] : [],
      indexCoverage: work.coverage,
      embeddedThisRun: work.coverage.newlyEmbedded,
      cacheHits: work.coverage.cacheHits,
      invalidated: work.invalidated,
      ...base,
      usage: this.embeddingClient?.getUsage() ?? null,
      warnings: [...this.settingsWarnings]
    };
  }

  async invalidateItem(itemId: string): Promise<number> {
    if (!this.vectorCache) {
      return 0;
    }
    try {
      return await this.vectorCache.removeItem(itemId);
    } catch {
      return 0;
    }
  }
}

/**
 * Factory used by CLI/serve. Key resolution order:
 *   1. explicit CALLERWIKI_EMBEDDING_CACHE_KEY_FILE (owner-only regular file);
 *   2. a data-dir owner-only key at .callerwiki-state/retrieval-vector-cache.key;
 *   3. an ephemeral key for in-memory/test adapters.
 */
export function createHybridSearchEngine(
  adapter: StorageAdapter,
  env: Record<string, string | undefined>,
  options: {
    settings?: RetrievalSettings;
    vectorCacheKey?: Buffer;
    embeddingClient?: OpenAICompatibleEmbeddingClient;
  } = {}
): HybridSearchEngine {
  const embedding = loadEmbeddingConfig(env);
  const settingsResult = options.settings
    ? { settings: options.settings, warnings: [] }
    : loadRetrievalSettings(env);
  let vectorCacheKey = options.vectorCacheKey ?? null;
  if (embedding.config && !vectorCacheKey) {
    const configuredKeyFile = (env.CALLERWIKI_EMBEDDING_CACHE_KEY_FILE ?? "").trim();
    if (configuredKeyFile !== "") {
      vectorCacheKey = createVectorCacheKeyFile(path.resolve(configuredKeyFile));
    } else if (adapter instanceof FileStorageAdapter) {
      vectorCacheKey = createVectorCacheKeyFile(
        path.join(adapter.rootDir, ".callerwiki-state", "retrieval-vector-cache.key")
      );
    } else {
      vectorCacheKey = createEphemeralVectorCacheKey();
    }
  }
  return new HybridSearchEngine(adapter, {
    settings: settingsResult.settings,
    settingsWarnings: settingsResult.warnings,
    embeddingConfig: embedding.config,
    embeddingUnavailableReasons: embedding.unavailableReasons,
    vectorCacheKey,
    embeddingClient: options.embeddingClient
  });
}
