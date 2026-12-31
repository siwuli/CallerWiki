const MAX_DEPTH = 3;

function intInRange(value, min, max, fallback) {
  if (!/^\d+$/.test(String(value ?? ""))) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function isCompactViewport() {
  return window.matchMedia("(max-width: 760px)").matches;
}

export function canonicalQuery(state) {
  const params = new URLSearchParams();
  params.set("scope", state.scope);
  if (state.focus) {
    params.set("focus", state.focus);
    params.set("depth", String(Math.min(MAX_DEPTH, Math.max(1, state.depth || 1))));
  }
  if (state.scope === "documents" && state.folder) params.set("folder", state.folder);
  if (state.type) params.set("type", state.type);
  if (state.q) params.set("q", state.q);
  if (state.large) params.set("large", "1");
  return params.toString();
}

export function stateFromSearch(searchParams, currentDocId = null) {
  const graphKeys = ["scope", "focus", "depth", "folder", "type", "q", "status", "maxNodes", "maxEdges", "limit", "offset", "large"];
  const hasGraphParam = graphKeys.some((key) => searchParams.has(key));
  const scope = searchParams.get("scope") === "knowledge" ? "knowledge" : "documents";
  const namespace = scope === "knowledge" ? "item:" : "doc:";
  let focus = searchParams.get("focus") || null;
  if (focus && !focus.startsWith(namespace)) {
    focus = focus.startsWith("doc:") || focus.startsWith("item:") || focus.startsWith("source:")
      ? null
      : `${namespace}${focus}`;
  }

  // Opening the graph while reading a document defaults to a one-hop local
  // document graph. An explicit graph URL (scope/focus/...) always wins.
  if (!hasGraphParam && currentDocId && scope === "documents") {
    focus = `doc:${currentDocId}`;
  }

  const rawDepth = searchParams.get("depth");
  const depth = focus ? intInRange(rawDepth ?? "1", 1, MAX_DEPTH, 1) : 0;
  const folder = scope === "documents" ? searchParams.get("folder") || null : null;
  const type = searchParams.get("type") || null;
  const q = searchParams.get("q") || "";
  return {
    scope,
    focus,
    depth,
    folder,
    type,
    q,
    large: searchParams.get("large") === "1" || searchParams.get("large") === "true"
  };
}

export function requestUrl(state) {
  const params = new URLSearchParams();
  params.set("scope", state.scope);
  if (state.focus) {
    params.set("focus", state.focus);
    params.set("depth", String(Math.min(MAX_DEPTH, Math.max(1, state.depth || 1))));
  }
  if (state.scope === "documents" && state.folder) params.set("folder", state.folder);
  if (state.type) params.set("type", state.type);
  if (state.q) params.set("q", state.q);
  if (state.large) {
    params.set("large", "1");
  } else if (isCompactViewport()) {
    // The mobile first view is deliberately bounded before rendering.
    params.set("maxNodes", "200");
    params.set("maxEdges", "600");
  }
  return `/api/graph?${params.toString()}`;
}

export async function fetchGraph(request, state, signal) {
  const response = await request(requestUrl(state), { signal });
  if (!response || typeof response !== "object" || !Array.isArray(response.nodes) || !Array.isArray(response.edges)) {
    throw new Error("图谱响应格式无效");
  }
  return response;
}
