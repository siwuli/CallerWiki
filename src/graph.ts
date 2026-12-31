import { ValidationError } from "./errors.ts";
import type { HumanDocument, CallerWikiService } from "./service.ts";
import type { AppliesTo, DocKind, Principal, PublicEvidence, PublicItem } from "./types.ts";
import {
  buildDocumentLinkIndex,
  maskCodeForLinks,
  parseInlineMarkdownLinks,
  parseWikiLinks,
  resolveLinkTarget
} from "./wiki-links.ts";

export type GraphScope = "documents" | "knowledge";
export type GraphNodeKind = "document" | "fact" | "manual" | "relation" | "source";
export type GraphEdgeKind = "wiki" | "markdown" | "relative" | "relation" | "evidence";

export interface GraphLimits {
  defaultMaxNodes: number;
  defaultMaxEdges: number;
  hardMaxNodes: number;
  hardMaxEdges: number;
}

/**
 * Hard ceilings are part of the wire contract: a graph response can never be
 * larger than this, regardless of corpus size or query parameters.
 */
export const GRAPH_ABSOLUTE_LIMITS = Object.freeze({
  defaultMaxNodes: 1000,
  defaultMaxEdges: 3000,
  hardMaxNodes: 5000,
  hardMaxEdges: 15000
});

const MAX_GRAPH_DEPTH = 3;
const MAX_DIAGNOSTIC_ITEMS = 50;

export interface GraphRequestParams {
  scope: GraphScope;
  focus: string | null;
  depth: number;
  folder: string | null;
  type: string | null;
  q: string;
  status: "current" | "fresh";
  maxNodes: number;
  maxEdges: number;
  offset: number;
  limit: number;
  large: boolean;
}

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  scope: GraphScope;
  label: string;
  title: string;
  docId?: string;
  itemId?: string;
  path?: string;
  folder?: string;
  docType?: DocKind;
  key?: string;
  statement?: string;
  appliesTo?: AppliesTo;
  revision?: number;
  currentVersion?: number;
  evidenceCount?: number;
  freshness?: "fresh";
  degree: number;
}

export interface GraphEvidence {
  locator: string;
  docId: string;
  revision: number;
  lineStart: number;
  lineEnd: number;
  sourceState: PublicEvidence["sourceState"];
  excerpt: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: GraphEdgeKind;
  label: string;
  directed: true;
  count: number;
  relationItemId?: string;
  role?: "from" | "to";
  statement?: string;
  evidence?: GraphEvidence[];
}

export interface GraphDiagnostic {
  sourceId: string;
  sourceTitle: string;
  kind: "wiki" | "markdown";
  /**
   * Only ambiguous targets are echoed: they matched visible graph nodes.
   * Unresolved target text is deliberately omitted so a visible document's
   * raw link text can never echo an inaccessible document name through the
   * API diagnostics channel.
   */
  target?: string;
  reason: "not-found" | "ambiguous";
  candidates?: string[];
}

export interface GraphResponse {
  scope: GraphScope;
  generatedAt: string;
  filters: {
    focus: string | null;
    depth: number;
    folder: string | null;
    type: string | null;
    q: string;
    status: "current" | "fresh";
  };
  focus: { id: string | null; included: boolean };
  nodes: GraphNode[];
  edges: GraphEdge[];
  summary: {
    eligibleNodes: number;
    eligibleEdges: number;
    selectedNodes: number;
    selectedEdges: number;
    returnedNodes: number;
    returnedEdges: number;
    truncatedNodes: number;
    truncatedEdges: number;
    unresolvedLinks: number;
    ambiguousLinks: number;
  };
  page: {
    offset: number;
    limit: number;
    total: number;
    hasMore: boolean;
    nextOffset: number | null;
  };
  diagnostics: {
    unresolved: GraphDiagnostic[];
    ambiguous: GraphDiagnostic[];
  };
  limits: GraphLimits & { large: boolean };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function positiveEnvInt(value: string | undefined, fallback: number): number {
  if (value === undefined || !/^\d+$/.test(value.trim())) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Deployment knobs can only narrow (or promote within) the absolute graph
 * ceilings. Invalid values fall back to safe defaults rather than disabling
 * the bound.
 */
export function resolveGraphLimits(env: Record<string, string | undefined> = process.env): GraphLimits {
  const hardMaxNodes = clamp(
    positiveEnvInt(env.CALLERWIKI_GRAPH_HARD_MAX_NODES, GRAPH_ABSOLUTE_LIMITS.hardMaxNodes),
    1,
    GRAPH_ABSOLUTE_LIMITS.hardMaxNodes
  );
  const hardMaxEdges = clamp(
    positiveEnvInt(env.CALLERWIKI_GRAPH_HARD_MAX_EDGES, GRAPH_ABSOLUTE_LIMITS.hardMaxEdges),
    1,
    GRAPH_ABSOLUTE_LIMITS.hardMaxEdges
  );
  const requestedDefaultNodes = positiveEnvInt(
    env.CALLERWIKI_GRAPH_DEFAULT_MAX_NODES,
    GRAPH_ABSOLUTE_LIMITS.defaultMaxNodes
  );
  const requestedDefaultEdges = positiveEnvInt(
    env.CALLERWIKI_GRAPH_DEFAULT_MAX_EDGES,
    GRAPH_ABSOLUTE_LIMITS.defaultMaxEdges
  );
  return {
    defaultMaxNodes: clamp(
      requestedDefaultNodes > hardMaxNodes
        ? Math.min(GRAPH_ABSOLUTE_LIMITS.defaultMaxNodes, hardMaxNodes)
        : requestedDefaultNodes,
      1,
      hardMaxNodes
    ),
    defaultMaxEdges: clamp(
      requestedDefaultEdges > hardMaxEdges
        ? Math.min(GRAPH_ABSOLUTE_LIMITS.defaultMaxEdges, hardMaxEdges)
        : requestedDefaultEdges,
      1,
      hardMaxEdges
    ),
    hardMaxNodes,
    hardMaxEdges
  };
}

function parseIntegerParam(
  raw: string | null,
  name: string,
  min: number,
  max: number,
  fallback: number
): number {
  if (raw === null || raw.trim() === "") {
    return fallback;
  }
  if (!/^\d+$/.test(raw.trim())) {
    throw new ValidationError(`${name} 必须为整数`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new ValidationError(`${name} 必须在 ${min}-${max} 之间`);
  }
  return value;
}

function parseBooleanParam(raw: string | null, name: string, fallback = false): boolean {
  if (raw === null || raw.trim() === "") {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true") return true;
  if (normalized === "0" || normalized === "false") return false;
  throw new ValidationError(`${name} 只允许 true/false/1/0`);
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ");
}

function normalizeFolder(raw: string): string | null {
  let value = normalizeText(raw).replace(/\\/g, "/");
  if (!value) return null;
  value = value.replace(/^\.\/+/, "").replace(/^\/+/, "").replace(/^vault\/+/i, "");
  value = value.replace(/\/+/g, "/").replace(/\/+$/, "");
  if (!value) return null;
  if (value.length > 200 || value.split("/").some((part) => part === ".." || part === "." || /[\u0000-\u001f\u007f]/.test(part))) {
    throw new ValidationError("folder 过滤条件无效");
  }
  return value.toLowerCase();
}

/**
 * Parse and normalize every graph query parameter before any data access.
 * Unsupported combinations fail with 400 instead of silently broadening scope.
 */
export function parseGraphRequest(
  searchParams: URLSearchParams,
  limits: GraphLimits = resolveGraphLimits()
): GraphRequestParams {
  const rawScope = (searchParams.get("scope") ?? "documents").trim().toLowerCase() || "documents";
  if (rawScope !== "documents" && rawScope !== "knowledge") {
    throw new ValidationError("scope 只允许 documents 或 knowledge");
  }
  const scope: GraphScope = rawScope;
  const large = parseBooleanParam(searchParams.get("large"), "large");
  const maxNodesFallback = large ? limits.hardMaxNodes : limits.defaultMaxNodes;
  const maxEdgesFallback = large ? limits.hardMaxEdges : limits.defaultMaxEdges;
  const maxNodes = parseIntegerParam(searchParams.get("maxNodes"), "maxNodes", 1, limits.hardMaxNodes, maxNodesFallback);
  const maxEdges = parseIntegerParam(searchParams.get("maxEdges"), "maxEdges", 1, limits.hardMaxEdges, maxEdgesFallback);
  const rawLimit = searchParams.get("limit");
  const limit = parseIntegerParam(rawLimit, "limit", 1, maxNodes, maxNodes);
  const offset = parseIntegerParam(searchParams.get("offset"), "offset", 0, 100_000, 0);

  const rawFocus = (searchParams.get("focus") ?? "").trim();
  let focus: string | null = null;
  let focusRawId: string | null = null;
  if (rawFocus) {
    if (rawFocus.length > 160 || !/^[^\s\u0000-\u001f\u007f]+$/.test(rawFocus)) {
      throw new ValidationError("focus 过滤条件无效");
    }
    const namespace = scope === "documents" ? "doc:" : "item:";
    const otherNamespace = scope === "documents" ? "item:" : "doc:";
    if (rawFocus.startsWith(otherNamespace) || rawFocus.startsWith("source:")) {
      throw new ValidationError("focus 与 scope 不匹配");
    }
    focusRawId = rawFocus.startsWith(namespace) ? rawFocus.slice(namespace.length) : rawFocus;
    if (!focusRawId) {
      throw new ValidationError("focus 过滤条件无效");
    }
    focus = `${namespace}${focusRawId}`;
  }

  const depthRaw = searchParams.get("depth");
  const parsedDepth = parseIntegerParam(depthRaw, "depth", 0, MAX_GRAPH_DEPTH, focus ? 1 : 0);
  const depth = focus ? parsedDepth : 0;

  const folder = scope === "documents" ? normalizeFolder(searchParams.get("folder") ?? "") : null;
  if (scope === "knowledge" && (searchParams.get("folder") ?? "").trim() !== "") {
    throw new ValidationError("folder 仅适用于文档图谱");
  }

  const rawType = (searchParams.get("type") ?? "").trim().toLowerCase();
  let type: string | null = null;
  if (rawType && rawType !== "all") {
    const allowed =
      scope === "documents"
        ? new Set(["note", "manual", "reference", "meeting"])
        : new Set(["fact", "manual", "relation"]);
    if (!allowed.has(rawType)) {
      throw new ValidationError(`type 过滤条件无效；${scope === "documents" ? "允许 note、manual、reference、meeting" : "允许 fact、manual、relation"}`);
    }
    type = rawType;
  }

  const q = normalizeText(searchParams.get("q") ?? "").toLowerCase().slice(0, 120);

  const rawStatus = (searchParams.get("status") ?? "").trim().toLowerCase();
  let status: "current" | "fresh";
  if (scope === "documents") {
    if (rawStatus && rawStatus !== "current" && rawStatus !== "all") {
      throw new ValidationError("文档图谱 status 只允许 current");
    }
    status = "current";
  } else {
    if (rawStatus && rawStatus !== "fresh" && rawStatus !== "current") {
      throw new ValidationError("AI 知识图谱只提供 fresh 的已发布知识");
    }
    status = "fresh";
  }

  return {
    scope,
    focus: focusRawId === null ? null : (focus as string),
    depth,
    folder,
    type,
    q,
    status,
    maxNodes,
    maxEdges,
    offset,
    limit,
    large
  };
}

function stripVaultPrefix(filePath: string): string {
  let value = filePath.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^vault\/+/i, "");
  value = value.replace(/\/+/g, "/").replace(/^\/+/, "");
  return value;
}

function normalizeRefLabel(value: string): string {
  return normalizeText(value).toLowerCase();
}

interface LinkAttempt {
  kind: "wiki" | "markdown";
  target: string;
}

function extractLinkAttempts(content: string): LinkAttempt[] {
  const attempts: LinkAttempt[] = [];

  for (const link of parseWikiLinks(content)) {
    attempts.push({ kind: "wiki", target: link.target });
  }
  for (const link of parseInlineMarkdownLinks(content)) {
    attempts.push({ kind: "markdown", target: link.target });
  }

  const text = maskCodeForLinks(content);
  const references = new Map<string, string>();
  const withoutDefinitions = text.replace(
    /^ {0,3}\[([^\]\n]+)\]:\s*(<[^>\n]+>|\S+).*$/gm,
    (_line, label: string, target: string) => {
      references.set(normalizeRefLabel(label), target.replace(/^<|>$/g, ""));
      return " ";
    }
  );

  for (const match of withoutDefinitions.matchAll(/(?<!!)\[([^\]\n]+)\]\[([^\]\n]*)\]/g)) {
    const label = match[2]?.trim() || match[1]?.trim() || "";
    const target = references.get(normalizeRefLabel(label));
    if (target) {
      attempts.push({ kind: "markdown", target });
    }
  }

  return attempts;
}

interface ParsedDocument {
  doc: HumanDocument;
  relPath: string;
  folder: string;
  links: Array<{ docId: string; kind: "wiki" | "markdown" | "relative"; label: string }>;
  diagnostics: Array<{
    kind: "wiki" | "markdown";
    target: string;
    reason: "not-found" | "ambiguous";
    candidates?: string[];
  }>;
}

function parseVisibleDocuments(docs: HumanDocument[]): ParsedDocument[] {
  const indexes = buildDocumentLinkIndex(docs);
  return docs.map((doc) => {
    const relPath = stripVaultPrefix(doc.path);
    const folder = relPath.includes("/") ? relPath.slice(0, relPath.lastIndexOf("/")) : "";
    const links: ParsedDocument["links"] = [];
    const diagnostics: ParsedDocument["diagnostics"] = [];
    for (const attempt of extractLinkAttempts(doc.content)) {
      const resolution = resolveLinkTarget(indexes, doc, attempt);
      const label = normalizeText(attempt.target.split("|")[0]!.split("#")[0] ?? attempt.target).slice(0, 160);
      if (resolution.status === "resolved") {
        links.push({ docId: resolution.doc.docId, kind: resolution.kind, label });
      } else if (resolution.status === "ambiguous") {
        diagnostics.push({
          kind: attempt.kind,
          target: label || "(empty)",
          reason: "ambiguous",
          candidates: resolution.candidates.map((candidate) => candidate.docId)
        });
      } else if (resolution.status === "unresolved") {
        diagnostics.push({
          kind: attempt.kind,
          target: label || "(empty)",
          reason: "not-found"
        });
      }
    }
    return { doc, relPath, folder, links, diagnostics };
  });
}

function normalizeSearchIncludes(parts: Array<string | undefined>, q: string): boolean {
  if (!q) return true;
  const haystack = parts.filter(Boolean).join(" ").normalize("NFKC").toLowerCase();
  return haystack.includes(q);
}

function itemMatchesFilters(item: PublicItem, params: GraphRequestParams): boolean {
  if (params.type && item.kind !== params.type) return false;
  return normalizeSearchIncludes(
    [
      item.title,
      item.statement,
      item.key,
      item.kind,
      ...Object.entries(item.appliesTo).flat()
    ],
    params.q
  );
}

function docMatchesFilters(parsed: ParsedDocument, params: GraphRequestParams): boolean {
  const doc = parsed.doc;
  if (params.type && doc.type !== params.type) return false;
  if (params.folder) {
    const folder = parsed.folder.toLowerCase();
    if (folder !== params.folder && !folder.startsWith(`${params.folder}/`)) return false;
  }
  return normalizeSearchIncludes(
    [doc.title, parsed.relPath, doc.docId, doc.type, ...Object.entries(doc.appliesTo).flat()],
    params.q
  );
}

function buildDegrees(edges: GraphEdge[]): Map<string, number> {
  const degrees = new Map<string, number>();
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1);
    degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1);
  }
  return degrees;
}

function buildUndirectedAdjacency(edges: GraphEdge[]): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>();
  const connect = (left: string, right: string): void => {
    if (left === right) return;
    const set = adjacency.get(left) ?? new Set<string>();
    set.add(right);
    adjacency.set(left, set);
  };
  for (const edge of edges) {
    connect(edge.source, edge.target);
    connect(edge.target, edge.source);
  }
  return adjacency;
}

function bfsDistances(
  focusId: string,
  adjacency: Map<string, Set<string>>,
  allowedIds: Set<string>,
  maxDepth: number
): Map<string, number> {
  const distances = new Map<string, number>();
  if (!allowedIds.has(focusId)) return distances;
  distances.set(focusId, 0);
  const queue = [focusId];
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]!;
    const depth = distances.get(current)!;
    if (depth >= maxDepth) continue;
    for (const neighbor of adjacency.get(current) ?? []) {
      if (!allowedIds.has(neighbor) || distances.has(neighbor)) continue;
      distances.set(neighbor, depth + 1);
      queue.push(neighbor);
    }
  }
  return distances;
}

function graphEvidence(evidence: PublicEvidence[]): GraphEvidence[] {
  return evidence.map((entry) => ({
    locator: entry.locator,
    docId: entry.docId,
    revision: entry.revision,
    lineStart: entry.lineStart,
    lineEnd: entry.lineEnd,
    sourceState: entry.sourceState,
    excerpt: entry.excerpt.length > 180 ? `${entry.excerpt.slice(0, 177)}…` : entry.excerpt
  }));
}

interface Selection {
  nodes: GraphNode[];
  edges: GraphEdge[];
  eligibleNodes: number;
  eligibleEdges: number;
  focusIncluded: boolean;
  diagnostics: {
    unresolved: GraphDiagnostic[];
    ambiguous: GraphDiagnostic[];
    unresolvedCount: number;
    ambiguousCount: number;
  };
}

function finalizeGraphResponse(
  params: GraphRequestParams,
  limits: GraphLimits,
  selection: Selection
): GraphResponse {
  const pageNodes = selection.nodes.slice(params.offset, params.offset + params.limit);
  const pageIds = new Set(pageNodes.map((node) => node.id));
  const pageEdges = selection.edges.filter((edge) => pageIds.has(edge.source) && pageIds.has(edge.target));
  const pageDegrees = buildDegrees(pageEdges);
  const nodes = pageNodes.map((node) => ({ ...node, degree: pageDegrees.get(node.id) ?? 0 }));
  const hasMore = params.offset + pageNodes.length < selection.nodes.length;
  return {
    scope: params.scope,
    generatedAt: new Date().toISOString(),
    filters: {
      focus: params.focus,
      depth: params.depth,
      folder: params.folder,
      type: params.type,
      q: params.q,
      status: params.status
    },
    focus: { id: params.focus, included: selection.focusIncluded },
    nodes,
    edges: pageEdges,
    summary: {
      eligibleNodes: selection.eligibleNodes,
      eligibleEdges: selection.eligibleEdges,
      selectedNodes: selection.nodes.length,
      selectedEdges: selection.edges.length,
      returnedNodes: nodes.length,
      returnedEdges: pageEdges.length,
      truncatedNodes: Math.max(0, selection.eligibleNodes - selection.nodes.length),
      truncatedEdges: Math.max(0, selection.eligibleEdges - selection.edges.length),
      unresolvedLinks: selection.diagnostics.unresolvedCount,
      ambiguousLinks: selection.diagnostics.ambiguousCount
    },
    page: {
      offset: params.offset,
      limit: params.limit,
      total: selection.nodes.length,
      hasMore,
      nextOffset: hasMore ? params.offset + pageNodes.length : null
    },
    diagnostics: {
      unresolved: selection.diagnostics.unresolved.slice(0, MAX_DIAGNOSTIC_ITEMS),
      ambiguous: selection.diagnostics.ambiguous.slice(0, MAX_DIAGNOSTIC_ITEMS)
    },
    limits: { ...limits, large: params.large }
  };
}

function buildDocumentsGraph(
  parsedDocs: ParsedDocument[],
  params: GraphRequestParams,
  limits: GraphLimits,
  focusRawId: string | null
): GraphResponse {
  const eligibleParsed = parsedDocs.filter((parsed) => docMatchesFilters(parsed, params));
  const eligibleById = new Map(eligibleParsed.map((parsed) => [parsed.doc.docId, parsed]));

  const edgeMap = new Map<string, GraphEdge>();
  for (const parsed of eligibleParsed) {
    for (const link of parsed.links) {
      if (link.docId === parsed.doc.docId || !eligibleById.has(link.docId)) continue;
      const source = `doc:${parsed.doc.docId}`;
      const target = `doc:${link.docId}`;
      const id = `link:${parsed.doc.docId}:${link.kind}:${link.docId}`;
      const existing = edgeMap.get(id);
      if (existing) {
        existing.count += 1;
      } else {
        edgeMap.set(id, {
          id,
          source,
          target,
          kind: link.kind,
          label: link.label,
          directed: true,
          count: 1
        });
      }
    }
  }
  const allEligibleEdges = [...edgeMap.values()].sort((left, right) => left.id.localeCompare(right.id));

  const nodesByRawId = new Map<string, { node: GraphNode; parsed: ParsedDocument }>();
  for (const parsed of eligibleParsed) {
    const doc = parsed.doc;
    nodesByRawId.set(doc.docId, {
      parsed,
      node: {
        id: `doc:${doc.docId}`,
        kind: "document",
        scope: "documents",
        label: doc.title,
        title: doc.title,
        docId: doc.docId,
        path: parsed.relPath,
        folder: parsed.folder,
        docType: doc.type,
        appliesTo: doc.appliesTo,
        revision: doc.revision,
        degree: 0
      }
    });
  }

  const focusNodeId = focusRawId ? `doc:${focusRawId}` : null;
  let scopeNodeIds = new Set(nodesByRawId.keys());
  let scopeEdges = allEligibleEdges;
  let distances: Map<string, number> | null = null;

  if (focusNodeId) {
    if (!nodesByRawId.has(focusRawId as string)) {
      return finalizeGraphResponse(params, limits, {
        nodes: [],
        edges: [],
        eligibleNodes: 0,
        eligibleEdges: 0,
        focusIncluded: false,
        diagnostics: { unresolved: [], ambiguous: [], unresolvedCount: 0, ambiguousCount: 0 }
      });
    }
    const adjacency = buildUndirectedAdjacency(allEligibleEdges);
    const allowed = new Set([...nodesByRawId.values()].map((entry) => entry.node.id));
    distances = bfsDistances(focusNodeId, adjacency, allowed, params.depth);
    scopeNodeIds = new Set([...distances.keys()].map((id) => id.slice("doc:".length)));
    scopeEdges = allEligibleEdges.filter((edge) => scopeNodeIds.has(edge.source.slice(4)) && scopeNodeIds.has(edge.target.slice(4)));
  }

  const degrees = buildDegrees(scopeEdges);
  const ranked = [...scopeNodeIds].map((rawId) => {
    const entry = nodesByRawId.get(rawId)!;
    return {
      ...entry,
      node: { ...entry.node, degree: degrees.get(entry.node.id) ?? 0 },
      distance: distances?.get(entry.node.id) ?? 0
    };
  });
  ranked.sort((left, right) => {
    return (
      left.distance - right.distance ||
      right.node.degree - left.node.degree ||
      left.node.id.localeCompare(right.node.id)
    );
  });

  const selected = ranked.slice(0, params.maxNodes);
  const selectedIds = new Set(selected.map((entry) => entry.node.id));
  const selectedEdges = scopeEdges
    .filter((edge) => selectedIds.has(edge.source) && selectedIds.has(edge.target))
    .slice(0, params.maxEdges);

  const unresolved: GraphDiagnostic[] = [];
  const ambiguous: GraphDiagnostic[] = [];
  for (const entry of selected) {
    for (const diagnostic of entry.parsed.diagnostics) {
      const item: GraphDiagnostic = {
        sourceId: entry.node.id,
        sourceTitle: entry.node.title,
        kind: diagnostic.kind,
        reason: diagnostic.reason,
        ...(diagnostic.reason === "ambiguous" ? { target: diagnostic.target.slice(0, 200) } : {}),
        ...(diagnostic.candidates
          ? { candidates: diagnostic.candidates.slice(0, 8).map((id) => `doc:${id}`) }
          : {})
      };
      if (diagnostic.reason === "ambiguous") ambiguous.push(item);
      else unresolved.push(item);
    }
  }

  return finalizeGraphResponse(params, limits, {
    nodes: selected.map((entry) => entry.node),
    edges: selectedEdges,
    eligibleNodes: ranked.length,
    eligibleEdges: scopeEdges.length,
    focusIncluded: focusRawId ? scopeNodeIds.has(focusRawId) : false,
    diagnostics: {
      unresolved,
      ambiguous,
      unresolvedCount: unresolved.length,
      ambiguousCount: ambiguous.length
    }
  });
}

function buildKnowledgeGraph(
  items: PublicItem[],
  visibleDocs: HumanDocument[],
  docsRead: boolean,
  params: GraphRequestParams,
  limits: GraphLimits,
  focusRawId: string | null
): GraphResponse {
  const eligibleItems = items.filter((item) => itemMatchesFilters(item, params));
  const docsById = new Map(visibleDocs.map((doc) => [doc.docId, doc]));

  const itemNodes = new Map<string, GraphNode>();
  for (const item of eligibleItems) {
    itemNodes.set(`item:${item.itemId}`, {
      id: `item:${item.itemId}`,
      kind: item.kind,
      scope: "knowledge",
      label: item.title,
      title: item.title,
      itemId: item.itemId,
      key: item.key,
      statement: item.statement,
      appliesTo: item.appliesTo,
      currentVersion: item.currentVersion,
      evidenceCount: item.evidence.length,
      freshness: "fresh",
      degree: 0
    });
  }

  const edges: GraphEdge[] = [];
  const relationEdges: GraphEdge[] = [];
  const evidenceEdges: GraphEdge[] = [];
  const byKey = new Map<string, PublicItem>();
  for (const item of eligibleItems) {
    if (item.kind !== "relation" && !byKey.has(item.key)) {
      byKey.set(item.key, item);
    }
  }
  for (const item of eligibleItems) {
    if (item.kind !== "relation") continue;
    for (const [role, targetKey] of [["from", item.fromKey], ["to", item.toKey]] as const) {
      const target = targetKey ? byKey.get(targetKey) : undefined;
      if (!target) continue;
      const edge: GraphEdge = {
        id: `relation:${item.itemId}:${role}:${target.itemId}`,
        source: `item:${item.itemId}`,
        target: `item:${target.itemId}`,
        kind: "relation",
        label: item.title,
        directed: true,
        count: 1,
        relationItemId: item.itemId,
        role,
        statement: item.statement
      };
      relationEdges.push(edge);
      edges.push(edge);
    }
  }

  const sourceNodes = new Map<string, GraphNode>();
  for (const item of eligibleItems) {
    const evidenceByDoc = new Map<string, PublicEvidence[]>();
    for (const evidence of item.evidence) {
      const list = evidenceByDoc.get(evidence.docId) ?? [];
      list.push(evidence);
      evidenceByDoc.set(evidence.docId, list);
    }
    for (const [docId, evidence] of evidenceByDoc) {
      const sourceId = `source:${docId}`;
      if (!sourceNodes.has(sourceId)) {
        const doc = docsRead ? docsById.get(docId) : undefined;
        const relPath = doc ? stripVaultPrefix(doc.path) : undefined;
        const folder = relPath ? (relPath.includes("/") ? relPath.slice(0, relPath.lastIndexOf("/")) : "") : undefined;
        sourceNodes.set(sourceId, {
          id: sourceId,
          kind: "source",
          scope: "knowledge",
          label: doc?.title ?? docId,
          title: doc?.title ?? docId,
          docId,
          ...(relPath ? { path: relPath } : {}),
          ...(folder !== undefined ? { folder } : {}),
          ...(doc ? { docType: doc.type, revision: doc.revision } : {}),
          degree: 0
        });
      }
      const edge: GraphEdge = {
        id: `evidence:${item.itemId}:${docId}`,
        source: `item:${item.itemId}`,
        target: sourceId,
        kind: "evidence",
        label: "来源证据",
        directed: true,
        count: evidence.length,
        evidence: graphEvidence(evidence)
      };
      evidenceEdges.push(edge);
      edges.push(edge);
    }
  }

  edges.sort((left, right) => left.id.localeCompare(right.id));
  relationEdges.sort((left, right) => left.id.localeCompare(right.id));
  evidenceEdges.sort((left, right) => left.id.localeCompare(right.id));
  const allNodeIds = new Set<string>([...itemNodes.keys(), ...sourceNodes.keys()]);
  const allEdges = edges;
  const relationAdjacency = buildUndirectedAdjacency(relationEdges);

  const focusNodeId = focusRawId ? `item:${focusRawId}` : null;
  let includedKnowledgeIds = new Set<string>(itemNodes.keys());
  let distances: Map<string, number> | null = null;
  let attachedSourceIds = new Set<string>();

  const sourcesByItem = new Map<string, Set<string>>();
  for (const edge of evidenceEdges) {
    const set = sourcesByItem.get(edge.source) ?? new Set<string>();
    set.add(edge.target);
    sourcesByItem.set(edge.source, set);
  }

  if (focusNodeId) {
    if (!itemNodes.has(focusNodeId)) {
      return finalizeGraphResponse(params, limits, {
        nodes: [],
        edges: [],
        eligibleNodes: 0,
        eligibleEdges: 0,
        focusIncluded: false,
        diagnostics: { unresolved: [], ambiguous: [], unresolvedCount: 0, ambiguousCount: 0 }
      });
    }
    distances = bfsDistances(focusNodeId, relationAdjacency, allNodeIds, params.depth);
    includedKnowledgeIds = new Set([...distances.keys()]);
    for (const itemId of includedKnowledgeIds) {
      for (const sourceId of sourcesByItem.get(itemId) ?? []) {
        attachedSourceIds.add(sourceId);
        const parentDistance = distances.get(itemId)!;
        const sourceDistance = parentDistance + 0.25;
        const existing = distances.get(sourceId);
        if (existing === undefined || sourceDistance < existing) {
          distances.set(sourceId, sourceDistance);
        }
      }
    }
  } else {
    attachedSourceIds = new Set(sourceNodes.keys());
  }

  const includedNodeIds = focusNodeId
    ? new Set<string>([...includedKnowledgeIds, ...attachedSourceIds])
    : allNodeIds;
  const includedEdges = edges.filter((edge) => {
    if (!includedNodeIds.has(edge.source) || !includedNodeIds.has(edge.target)) return false;
    if (edge.kind === "evidence") {
      return includedKnowledgeIds.has(edge.source);
    }
    return true;
  });
  const degrees = buildDegrees(includedEdges);
  const nodeById = new Map<string, GraphNode>([...itemNodes, ...sourceNodes]);
  const ranked = [...includedNodeIds].map((id) => {
    const node = nodeById.get(id)!;
    return {
      node: { ...node, degree: degrees.get(id) ?? 0 },
      distance: distances?.get(id) ?? 0,
      sourceGroup: node.kind === "source" ? 1 : 0
    };
  });
  ranked.sort((left, right) => {
    return (
      left.distance - right.distance ||
      left.sourceGroup - right.sourceGroup ||
      right.node.degree - left.node.degree ||
      left.node.id.localeCompare(right.node.id)
    );
  });

  const selected = ranked.slice(0, params.maxNodes);
  const selectedIds = new Set(selected.map((entry) => entry.node.id));
  const selectedEdges = includedEdges
    .filter((edge) => selectedIds.has(edge.source) && selectedIds.has(edge.target))
    .slice(0, params.maxEdges);

  return finalizeGraphResponse(params, limits, {
    nodes: selected.map((entry) => entry.node),
    edges: selectedEdges,
    eligibleNodes: ranked.length,
    eligibleEdges: includedEdges.length,
    focusIncluded: focusRawId ? includedKnowledgeIds.has(focusRawId ? `item:${focusRawId}` : "") : false,
    diagnostics: { unresolved: [], ambiguous: [], unresolvedCount: 0, ambiguousCount: 0 }
  });
}

/**
 * Build one bounded, evidence-aware read-only graph.
 *
 * Ordering is intentional: authorize/read current state -> filter -> resolve
 * links once -> select within budgets -> paginate -> decorate degrees. Counts
 * and diagnostics are therefore derived only from content the caller may see.
 */
export async function buildGraph(
  service: CallerWikiService,
  principal: Principal,
  params: GraphRequestParams,
  options: { docsRead: boolean },
  limits: GraphLimits = resolveGraphLimits()
): Promise<GraphResponse> {
  if (params.scope === "documents") {
    const docs = await service.listReadableDocsWithContent(principal);
    const parsed = parseVisibleDocuments(docs);
    const focusRawId = params.focus ? params.focus.slice("doc:".length) : null;
    return buildDocumentsGraph(parsed, params, limits, focusRawId);
  }

  const items = await service.listFreshPublicItems(principal);
  const visibleDocs = options.docsRead ? await service.listDocs(principal) : [];
  const focusRawId = params.focus ? params.focus.slice("item:".length) : null;
  return buildKnowledgeGraph(items, visibleDocs, options.docsRead, params, limits, focusRawId);
}
