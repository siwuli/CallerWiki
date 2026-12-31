import type { AppliesTo, PublicItem } from "./types.ts";

export function normalizeSearchText(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function tokenizeForSearch(text: string): string[] {
  const normalized = normalizeSearchText(text);
  const tokens = new Set<string>();
  for (const match of normalized.matchAll(/[a-z0-9][a-z0-9._-]*/g)) {
    const word = match[0];
    if (word.length >= 2) {
      tokens.add(word);
    }
  }
  for (const match of normalized.matchAll(/\p{Script=Han}+/gu)) {
    const run = match[0];
    if (run.length <= 2) {
      tokens.add(run);
      continue;
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.add(run.slice(index, index + 2));
    }
    if (run.length <= 8) {
      tokens.add(run);
    }
  }
  return [...tokens].sort();
}

export interface SearchScore {
  score: number;
  distinctMatched: number;
  tokenCount: number;
  fullPhrase: boolean;
}

export function evaluateSearchQuery(
  query: string,
  item: Pick<PublicItem, "title" | "statement" | "key" | "appliesTo">
): SearchScore {
  const normalizedQuery = normalizeSearchText(query);
  const tokens = tokenizeForSearch(query);
  if (normalizedQuery === "") {
    return { score: 0, distinctMatched: 0, tokenCount: 0, fullPhrase: false };
  }
  const statementText = normalizeSearchText(item.statement);
  const titleText = normalizeSearchText(item.title);
  const keyText = normalizeSearchText(item.key);
  const appliesText = normalizeSearchText(Object.entries(item.appliesTo).flat().join(" "));
  let score = 0;
  let distinctMatched = 0;
  for (const token of tokens) {
    let matched = false;
    if (statementText.includes(token)) {
      score += 4;
      matched = true;
    }
    if (titleText.includes(token)) {
      score += 2;
      matched = true;
    }
    if (keyText.includes(token)) {
      score += 1;
      matched = true;
    }
    if (appliesText.includes(token)) {
      score += 1;
      matched = true;
    }
    if (matched) {
      distinctMatched += 1;
    }
  }
  let fullPhrase = false;
  if (statementText.includes(normalizedQuery)) {
    score += 4;
    fullPhrase = true;
  } else if (titleText.includes(normalizedQuery)) {
    score += 2;
    fullPhrase = true;
  } else if (keyText.includes(normalizedQuery)) {
    score += 1;
    fullPhrase = true;
  }
  return { score, distinctMatched, tokenCount: tokens.length, fullPhrase };
}

export function scoreItem(query: string, item: Pick<PublicItem, "title" | "statement" | "key" | "appliesTo">): number {
  return evaluateSearchQuery(query, item).score;
}

export function matchesAppliesTo(itemAppliesTo: AppliesTo, filter?: AppliesTo): boolean {
  if (!filter) {
    return true;
  }
  return Object.entries(filter).every(([key, value]) => itemAppliesTo[key] === value);
}

export function canAccess(accessScopes: string[], grantedScopes: string[]): boolean {
  if (accessScopes.length === 0) {
    return false;
  }
  const granted = new Set(grantedScopes);
  return accessScopes.some((scope) => granted.has(scope));
}

export function filterByAppliesTo(items: PublicItem[], filter?: AppliesTo): PublicItem[] {
  return items.filter((item) => matchesAppliesTo(item.appliesTo, filter));
}

export interface Bm25Document {
  itemId: string;
  title: string;
  statement: string;
  key: string;
  appliesTo: AppliesTo;
}

export interface Bm25IndexOptions {
  k1?: number;
  b?: number;
}

export interface Bm25Result {
  itemId: string;
  score: number;
  bm25Score: number;
  exactScore: number;
  exactTier: 0 | 1 | 2;
  matchedIdentifiers: string[];
  distinctMatched: number;
  tokenCount: number;
  fullPhrase: boolean;
}

export interface ExactSearchMatch {
  score: number;
  tier: 0 | 1 | 2;
  matchedIdentifiers: string[];
}

const BM25_FIELDS: ReadonlyArray<{ name: "title" | "statement" | "key" | "appliesTo"; weight: number }> = [
  { name: "statement", weight: 4 },
  { name: "title", weight: 2 },
  { name: "key", weight: 2 },
  { name: "appliesTo", weight: 1 }
];

const LATIN_TOKEN_RE = /[a-z0-9]+(?:[._:/-][a-z0-9]+)*/g;
const IDENTIFIER_TERM_RE = /^[a-z0-9][a-z0-9._:/-]*$/;

function isMeaningfulLatinToken(token: string): boolean {
  return /^\d+$/.test(token) || token.length >= 2;
}

function isTechnicalIdentifier(token: string): boolean {
  return IDENTIFIER_TERM_RE.test(token) && (token.length >= 4 || /[0-9]/.test(token) || /[._:/-]/.test(token));
}

function appliesToSearchText(appliesTo: AppliesTo): string {
  return Object.keys(appliesTo)
    .sort()
    .map((key) => `${key} ${appliesTo[key] ?? ""}`)
    .join(" ");
}

function containsIdentifierToken(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9._:/-])${escaped}(?:$|[^a-z0-9._:/-])`).test(text);
}

/**
 * BM25 tokenizer. Normalization is NFKC + lowercase. A full Latin identifier
 * (for example `ERR_TLS_CERT_ALTNAME_INVALID` or `v2.4.1`) is indexed as one
 * term and its meaningful components are indexed too, so exact identifiers
 * remain strong matches without discarding partial recall. Han runs use
 * overlapping bigrams (a single Han character remains a unigram).
 */
export function tokenizeBm25(text: string): string[] {
  const normalized = normalizeSearchText(text);
  if (normalized === "") {
    return [];
  }
  const tokens: string[] = [];
  for (const match of normalized.matchAll(LATIN_TOKEN_RE)) {
    const full = match[0];
    const emitted = new Set<string>();
    if (isMeaningfulLatinToken(full)) {
      emitted.add(full);
    }
    if (/[._:/-]/.test(full)) {
      for (const part of full.split(/[._:/-]+/)) {
        if (isMeaningfulLatinToken(part)) {
          emitted.add(part);
        }
      }
    }
    for (const token of emitted) {
      tokens.push(token);
    }
  }
  for (const match of normalized.matchAll(/\p{Script=Han}+/gu)) {
    const run = match[0];
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.push(run.slice(index, index + 2));
    }
  }
  return tokens;
}

export function documentFromPublicItem(item: Pick<PublicItem, "itemId" | "title" | "statement" | "key" | "appliesTo">): Bm25Document {
  return {
    itemId: item.itemId,
    title: item.title,
    statement: item.statement,
    key: item.key,
    appliesTo: item.appliesTo
  };
}

/**
 * Exact key, phrase and technical-identifier scoring is kept separate from
 * BM25 so rank fusion can preserve exact matches without pretending BM25 did
 * substring matching. A complete key match gets tier 2; an exact phrase or
 * exact technical identifier gets tier 1.
 */
export function evaluateExactSearchMatch(query: string, item: Pick<Bm25Document, "title" | "statement" | "key" | "appliesTo">): ExactSearchMatch {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery === "") {
    return { score: 0, tier: 0, matchedIdentifiers: [] };
  }
  const statementText = normalizeSearchText(item.statement);
  const titleText = normalizeSearchText(item.title);
  const keyText = normalizeSearchText(item.key);
  const appliesText = normalizeSearchText(appliesToSearchText(item.appliesTo));
  let score = 0;
  let tier: 0 | 1 | 2 = 0;
  if (normalizedQuery === keyText) {
    score += 50;
    tier = 2;
  } else if (keyText.includes(normalizedQuery)) {
    score += 12;
    tier = Math.max(tier, 1) as 1 | 2;
  }
  if (titleText.includes(normalizedQuery)) {
    score += 8;
    tier = Math.max(tier, 1) as 1 | 2;
  }
  if (statementText.includes(normalizedQuery)) {
    score += 10;
    tier = Math.max(tier, 1) as 1 | 2;
  }
  if (appliesText.includes(normalizedQuery)) {
    score += 3;
    tier = Math.max(tier, 1) as 1 | 2;
  }
  const matchedIdentifiers: string[] = [];
  for (const token of new Set(tokenizeBm25(query))) {
    if (!isTechnicalIdentifier(token)) {
      continue;
    }
    let matched = false;
    if (containsIdentifierToken(keyText, token)) {
      score += 8;
      matched = true;
    }
    if (containsIdentifierToken(titleText, token)) {
      score += 3;
      matched = true;
    }
    if (containsIdentifierToken(statementText, token)) {
      score += 4;
      matched = true;
    }
    if (containsIdentifierToken(appliesText, token)) {
      score += 1;
      matched = true;
    }
    if (matched) {
      matchedIdentifiers.push(token);
      tier = Math.max(tier, 1) as 1 | 2;
    }
  }
  return { score, tier, matchedIdentifiers: matchedIdentifiers.sort() };
}

interface Bm25FieldIndex {
  weight: number;
  documentCount: number;
  averageLength: number;
  lengths: Map<string, number>;
  postings: Map<string, Map<string, number>>;
}

/**
 * Exact in-memory BM25 index. Scoring uses the standard positive-IDF form
 *   idf(t) = ln(1 + (N - df(t) + 0.5) / (df(t) + 0.5))
 * and
 *   tfNorm(t,d) = tf * (k1 + 1) / (tf + k1 * (1 - b + b * |d| / avgdl)).
 * Each published field has its own DF/length statistics and is combined with
 * a fixed field weight. This is intended for exact cosine/BM25 corpora of the
 * current size; the corpus construction is linear in documents + tokens.
 */
export class Bm25Index {
  readonly size: number;
  readonly k1: number;
  readonly b: number;
  private readonly documents: Bm25Document[];
  private readonly documentsById: Map<string, Bm25Document>;
  private readonly fields: Bm25FieldIndex[];

  constructor(documents: Bm25Document[], options: Bm25IndexOptions = {}) {
    this.documents = documents.slice().sort((left, right) => left.itemId.localeCompare(right.itemId));
    this.documentsById = new Map(this.documents.map((document) => [document.itemId, document]));
    this.k1 = options.k1 ?? 1.2;
    this.b = options.b ?? 0.75;
    if (!Number.isFinite(this.k1) || this.k1 <= 0 || !Number.isFinite(this.b) || this.b < 0 || this.b > 1) {
      throw new RangeError("BM25 parameters must satisfy k1 > 0 and 0 <= b <= 1");
    }
    this.size = this.documents.length;
    this.fields = BM25_FIELDS.map((field) => {
      const lengths = new Map<string, number>();
      const postings = new Map<string, Map<string, number>>();
      let totalLength = 0;
      for (const document of this.documents) {
        const raw = field.name === "appliesTo" ? appliesToSearchText(document.appliesTo) : document[field.name];
        const tokens = tokenizeBm25(raw);
        lengths.set(document.itemId, tokens.length);
        totalLength += tokens.length;
        const frequencies = new Map<string, number>();
        for (const token of tokens) {
          frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
        }
        for (const [token, frequency] of frequencies) {
          let posting = postings.get(token);
          if (!posting) {
            posting = new Map<string, number>();
            postings.set(token, posting);
          }
          posting.set(document.itemId, frequency);
        }
      }
      return {
        weight: field.weight,
        documentCount: this.documents.length,
        averageLength: this.documents.length > 0 ? totalLength / this.documents.length : 1,
        lengths,
        postings
      };
    });
  }

  /**
   * Return raw BM25 scores for every document with at least one matched term.
   * Query term frequency is applied to the standard BM25 term contribution.
   */
  scoreBm25(query: string): Map<string, number> {
    const queryTokens = tokenizeBm25(query);
    const scores = new Map<string, number>();
    if (queryTokens.length === 0) {
      return scores;
    }
    const queryFrequency = new Map<string, number>();
    for (const token of queryTokens) {
      queryFrequency.set(token, (queryFrequency.get(token) ?? 0) + 1);
    }
    for (const field of this.fields) {
      for (const [term, queryTermFrequency] of queryFrequency) {
        const postings = field.postings.get(term);
        if (!postings || postings.size === 0) {
          continue;
        }
        const documentFrequency = postings.size;
        const idf = Math.log(
          1 + (field.documentCount - documentFrequency + 0.5) / (documentFrequency + 0.5)
        );
        for (const [itemId, termFrequency] of postings) {
          const documentLength = field.lengths.get(itemId) ?? 0;
          const averageLength = field.averageLength > 0 ? field.averageLength : 1;
          const normalization = 1 - this.b + this.b * (documentLength / averageLength);
          const termScore =
            (termFrequency * (this.k1 + 1)) / (termFrequency + this.k1 * normalization);
          const contribution = field.weight * queryTermFrequency * idf * termScore;
          scores.set(itemId, (scores.get(itemId) ?? 0) + contribution);
        }
      }
    }
    return scores;
  }

  /**
   * Rank with BM25 plus the separate exact scorer. With `gate: true`, the
   * historical recall gate (a full phrase or at least two distinct matched
   * tokens, capped by query length) is retained for the lexical candidate list.
   * The gate is not applied to vector-only or fused results.
   */
  search(query: string, options: { gate?: boolean } = {}): Bm25Result[] {
    const queryTokens = tokenizeBm25(query);
    if (normalizeSearchText(query) === "" || queryTokens.length === 0) {
      return [];
    }
    const bm25Scores = this.scoreBm25(query);
    const results: Bm25Result[] = [];
    for (const document of this.documents) {
      const bm25Score = bm25Scores.get(document.itemId) ?? 0;
      const exact = evaluateExactSearchMatch(query, document);
      const score = bm25Score + exact.score;
      if (score <= 0) {
        continue;
      }
      const legacyMatch = evaluateSearchQuery(query, document);
      const tokenSet = new Set(queryTokens);
      const documentText = normalizeSearchText(
        `${document.statement}\n${document.title}\n${document.key}\n${appliesToSearchText(document.appliesTo)}`
      );
      let matchedQueryTerms = 0;
      for (const token of tokenSet) {
        if (documentText.includes(token)) {
          matchedQueryTerms += 1;
        }
      }
      if (options.gate === true) {
        const requiredMatches = Math.min(2, legacyMatch.tokenCount);
        if (!legacyMatch.fullPhrase && legacyMatch.distinctMatched < requiredMatches) {
          continue;
        }
      }
      results.push({
        itemId: document.itemId,
        score,
        bm25Score,
        exactScore: exact.score,
        exactTier: exact.tier,
        matchedIdentifiers: exact.matchedIdentifiers,
        distinctMatched: Math.max(legacyMatch.distinctMatched, matchedQueryTerms),
        tokenCount: legacyMatch.tokenCount,
        fullPhrase: legacyMatch.fullPhrase
      });
    }
    results.sort(
      (left, right) =>
        right.score - left.score ||
        right.exactTier - left.exactTier ||
        right.bm25Score - left.bm25Score ||
        left.itemId.localeCompare(right.itemId)
    );
    return results;
  }
}

export function buildBm25Index(documents: Bm25Document[], options: Bm25IndexOptions = {}): Bm25Index {
  return new Bm25Index(documents, options);
}

export function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  if (left.length === 0 || left.length !== right.length) {
    return 0;
  }
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] as number;
    const b = right[index] as number;
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return 0;
    }
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (leftNorm === 0 || rightNorm === 0) {
    return 0;
  }
  const similarity = dot / Math.sqrt(leftNorm * rightNorm);
  return Math.max(-1, Math.min(1, similarity));
}
