import {
  canonicalQuery,
  fetchGraph,
  isCompactViewport,
  requestUrl,
  stateFromSearch
} from "./api.js";
import { createLayoutController } from "./layout-controller.js";
import { createCanvasRenderer } from "./renderers/canvas-renderer.js";
import { createSigmaRenderer, supportsWebGL2 } from "./renderers/sigma-renderer.js";
import { EDGE_LABELS, NODE_LABELS, edgeColor, getPalette, nodeColor, nodeColorKey } from "./theme.js";

const HOME_CAMERA = Object.freeze({ x: 0.5, y: 0.5, ratio: 1, angle: 0 });
const LIST_PAGE = 150;
const DEPTH_LABELS = { 1: "1 跳", 2: "2 跳", 3: "3 跳" };

let stylePromise = null;

function ensureStylesheet() {
  if (stylePromise) return stylePromise;
  stylePromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('link[data-callerwiki-graph-style="1"]');
    if (existing) {
      resolve();
      return;
    }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/assets/graph.css";
    link.dataset.callerwikiGraphStyle = "1";
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener("error", () => reject(new Error("图谱样式加载失败")), { once: true });
    document.head.appendChild(link);
  });
  return stylePromise;
}

function normalizeSearch(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hashPosition(id) {
  const hash = hashString(id);
  const angle = ((hash % 3600) / 3600) * Math.PI * 2;
  const radius = 0.12 + ((hash >>> 8) % 1000) / 1000 * 0.32;
  return { x: 0.5 + Math.cos(angle) * radius, y: 0.5 + Math.sin(angle) * radius };
}

function spiralPositions(nodes) {
  const map = new Map();
  const golden = 2.399963229728653;
  for (let index = 0; index < nodes.length; index += 1) {
    const radius = nodes.length <= 1 ? 0 : Math.sqrt((index + 1) / nodes.length) * 0.4;
    const angle = index * golden;
    map.set(nodes[index].id, { x: 0.5 + Math.cos(angle) * radius, y: 0.5 + Math.sin(angle) * radius });
  }
  return map;
}

function normalizeWorkerPositions(ids, raw) {
  const result = new Map();
  if (!ids.length) return result;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let valid = 0;
  for (let index = 0; index < ids.length; index += 1) {
    const x = raw[index * 2];
    const y = raw[index * 2 + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    valid += 1;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (valid === 0) return spiralPositions(ids.map((id) => ({ id })));
  const span = Math.max(maxX - minX, maxY - minY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  for (let index = 0; index < ids.length; index += 1) {
    const x = raw[index * 2];
    const y = raw[index * 2 + 1];
    if (span < 1e-9 || !Number.isFinite(x) || !Number.isFinite(y)) {
      result.set(ids[index], { x: 0.5, y: 0.5 });
    } else {
      result.set(ids[index], {
        x: 0.5 + ((x - centerX) / span) * 0.94,
        y: 0.5 + ((y - centerY) / span) * 0.94
      });
    }
  }
  return result;
}

function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== "") node.textContent = text;
  return node;
}

function typeLabelForNode(node) {
  if (node.kind === "document") return NODE_LABELS[node.docType] || node.docType || "文档";
  return NODE_LABELS[node.kind] || node.kind;
}

const SHELL_TEMPLATE = `
  <div class="graph-shell" data-scope="documents" data-renderer="pending" data-layout="idle">
    <header class="graph-header">
      <div class="graph-tabs" role="tablist" aria-label="图谱类型">
        <button class="graph-tab" id="graph-tab-documents" type="button" role="tab" data-graph-tab="documents" aria-selected="true" aria-controls="graph-stage">文档图谱</button>
        <button class="graph-tab" id="graph-tab-knowledge" type="button" role="tab" data-graph-tab="knowledge" aria-selected="false" aria-controls="graph-stage">AI 知识图谱</button>
      </div>
      <div class="graph-header-chips">
        <button class="graph-chip graph-diag-chip" id="graph-diag" type="button" hidden></button>
        <span class="chip graph-count-chip" id="graph-count" role="status" aria-live="polite">…</span>
      </div>
    </header>
    <div class="graph-toolbar">
      <form class="graph-search" id="graph-search-form" role="search">
        <label class="sr-only" for="graph-search-input">搜索并聚焦节点</label>
        <input id="graph-search-input" type="search" placeholder="搜索并聚焦…" autocomplete="off" spellcheck="false" />
        <button class="graph-icon-button graph-search-submit" type="submit" aria-label="聚焦搜索结果" title="聚焦">⌖</button>
      </form>
      <select id="graph-folder" class="graph-select" aria-label="文件夹筛选"></select>
      <select id="graph-type" class="graph-select" aria-label="类型筛选"></select>
      <select id="graph-depth" class="graph-select" aria-label="局部深度" hidden></select>
      <div class="graph-tools" role="group" aria-label="图谱工具">
        <button class="graph-tool" id="graph-back" type="button" title="返回上一个图谱视图" hidden>返回</button>
        <button class="graph-tool" id="graph-large" type="button" aria-pressed="false" title="大图模式：最多 5000 节点 / 15000 关系">大图</button>
        <button class="graph-tool" id="graph-relayout" type="button" title="重新布局" aria-label="重新布局">布局</button>
        <span class="graph-tool-sep" aria-hidden="true"></span>
        <button class="graph-icon-button" id="graph-zoom-in" type="button" title="放大" aria-label="放大">＋</button>
        <button class="graph-icon-button" id="graph-zoom-out" type="button" title="缩小" aria-label="缩小">－</button>
        <button class="graph-icon-button graph-icon-text" id="graph-fit" type="button" title="适配全部节点" aria-label="适配全部节点">适配</button>
        <button class="graph-icon-button graph-icon-text" id="graph-reset" type="button" title="重置视图" aria-label="重置视图">重置</button>
        <span class="graph-tool-sep" aria-hidden="true"></span>
        <button class="graph-tool" id="graph-list-toggle" type="button" aria-expanded="false" aria-controls="graph-list-panel">列表</button>
      </div>
    </div>
    <div class="graph-stage" id="graph-stage" role="tabpanel" aria-labelledby="graph-tab-documents">
      <div class="graph-viewport" id="graph-viewport"></div>
      <div class="graph-status" id="graph-status" role="status" aria-live="polite" hidden></div>
      <div class="graph-legend" id="graph-legend" aria-label="图例"></div>
      <div class="graph-empty" id="graph-empty" hidden>
        <h2 id="graph-empty-title">没有可显示的节点</h2>
        <button class="button secondary small" id="graph-empty-action" type="button">刷新</button>
      </div>
      <aside class="graph-panel graph-list-panel" id="graph-list-panel" aria-label="节点列表" hidden>
        <div class="graph-panel-head">
          <h2>节点</h2>
          <span class="chip" id="graph-list-count"></span>
          <button class="graph-icon-button graph-panel-close" id="graph-list-close" type="button" aria-label="关闭节点列表">×</button>
        </div>
        <div class="graph-list-body" id="graph-list"></div>
        <button class="button secondary small graph-list-more" id="graph-list-more" type="button" hidden>加载更多</button>
      </aside>
      <aside class="graph-panel graph-detail-panel" id="graph-detail-panel" aria-label="节点详情" hidden>
        <div class="graph-panel-head">
          <span class="chip" id="graph-detail-kind"></span>
          <h2 id="graph-detail-title"></h2>
          <button class="graph-icon-button graph-panel-close" id="graph-detail-close" type="button" aria-label="关闭节点详情">×</button>
        </div>
        <div class="graph-detail-body" id="graph-detail-body"></div>
      </aside>
    </div>
  </div>`;

export async function mountGraph(adapter) {
  const container = adapter.container;
  const abortController = new AbortController();
  let disposed = false;
  const idleWaiters = [];
  const resolveIdleWaiters = () => {
    for (const resolve of idleWaiters.splice(0)) resolve();
  };
  let markStarted = "callerwiki-graph:start";
  try {
    performance.mark(markStarted);
  } catch {
    markStarted = "";
  }

  await ensureStylesheet();
  if (disposed || !location.hash.startsWith("#/graph")) return { dispose() {} };

  const capabilities = new Set(adapter.capabilities || []);
  const canRead = (capability) => capabilities.has(capability);
  const initialParams = adapter.query instanceof URLSearchParams ? adapter.query : new URLSearchParams();
  const initial = stateFromSearch(initialParams, adapter.currentDocId || null);
  if (initial.scope === "documents" && !canRead("docs:read") && canRead("knowledge:read")) {
    initial.scope = "knowledge";
    initial.focus = null;
    initial.depth = 0;
    initial.folder = null;
    initial.type = null;
  }

  document.body.classList.add("graph-mode");
  container.innerHTML = SHELL_TEMPLATE;
  const shell = container.querySelector(".graph-shell");
  const stage = container.querySelector("#graph-stage");
  const viewport = container.querySelector("#graph-viewport");
  const countChip = container.querySelector("#graph-count");
  const diagChip = container.querySelector("#graph-diag");
  const statusChip = container.querySelector("#graph-status");
  const legend = container.querySelector("#graph-legend");
  const empty = container.querySelector("#graph-empty");
  const emptyTitle = container.querySelector("#graph-empty-title");
  const emptyAction = container.querySelector("#graph-empty-action");
  const tabs = [...container.querySelectorAll("[data-graph-tab]")];
  const searchForm = container.querySelector("#graph-search-form");
  const searchInput = container.querySelector("#graph-search-input");
  const folderSelect = container.querySelector("#graph-folder");
  const typeSelect = container.querySelector("#graph-type");
  const depthSelect = container.querySelector("#graph-depth");
  const backButton = container.querySelector("#graph-back");
  const largeButton = container.querySelector("#graph-large");
  const relayoutButton = container.querySelector("#graph-relayout");
  const zoomInButton = container.querySelector("#graph-zoom-in");
  const zoomOutButton = container.querySelector("#graph-zoom-out");
  const fitButton = container.querySelector("#graph-fit");
  const resetButton = container.querySelector("#graph-reset");
  const listToggle = container.querySelector("#graph-list-toggle");
  const listPanel = container.querySelector("#graph-list-panel");
  const listBody = container.querySelector("#graph-list");
  const listCount = container.querySelector("#graph-list-count");
  const listMore = container.querySelector("#graph-list-more");
  const listClose = container.querySelector("#graph-list-close");
  const detailPanel = container.querySelector("#graph-detail-panel");
  const detailKind = container.querySelector("#graph-detail-kind");
  const detailTitle = container.querySelector("#graph-detail-title");
  const detailBody = container.querySelector("#graph-detail-body");
  const detailClose = container.querySelector("#graph-detail-close");

  const state = {
    ...initial,
    searchDraft: initial.q || "",
    data: null,
    nodeMap: new Map(),
    neighborMap: new Map(),
    neighborEdges: new Map(),
    positions: new Map(),
    palette: getPalette(),
    renderer: null,
    forceCanvas: false,
    loadSeq: 0,
    selectedId: null,
    hoveredId: null,
    detailOpen: false,
    listOpen: false,
    listLimit: LIST_PAGE,
    layoutState: "idle",
    layoutProgress: 0,
    loading: false,
    error: null,
    canGoBack: false,
    pendingSelectId: null,
    pendingCamera: null,
    pendingKeepPositions: false,
    detailToken: 0,
    detailCache: new Map(),
    ready: false,
    interactiveMarked: false,
    statusTimer: 0,
    persistTimer: 0,
    workerUnavailable: false,
    disposed: false
  };

  const isMobile = () => window.matchMedia("(max-width: 760px)").matches;
  const currentQuery = () => canonicalQuery(state);

  function setStatus(text, { tone = "", hideAfter = 0 } = {}) {
    if (state.statusTimer) {
      clearTimeout(state.statusTimer);
      state.statusTimer = 0;
    }
    if (!text) {
      statusChip.hidden = true;
      statusChip.textContent = "";
      statusChip.dataset.tone = "";
      return;
    }
    statusChip.hidden = false;
    statusChip.textContent = text;
    statusChip.dataset.tone = tone;
    if (hideAfter > 0) {
      state.statusTimer = window.setTimeout(() => {
        state.statusTimer = 0;
        if (state.layoutState !== "running") setStatus("");
      }, hideAfter);
    }
  }

  function currentCamera() {
    return state.renderer?.getCameraState() || state.pendingCamera || { ...HOME_CAMERA };
  }

  function persistCamera() {
    if (state.persistTimer) {
      clearTimeout(state.persistTimer);
      state.persistTimer = 0;
    }
    if (state.disposed || !location.hash.startsWith("#/graph")) return;
    const query = currentQuery();
    try {
      history.replaceState(
        { ...(history.state || {}), graph: true, graphQuery: query, graphCamera: currentCamera() },
        "",
        `#/graph?${query}`
      );
    } catch {
      // History state is best-effort in restricted embedders.
    }
  }

  function schedulePersistCamera() {
    if (state.disposed) return;
    if (state.persistTimer) clearTimeout(state.persistTimer);
    state.persistTimer = window.setTimeout(() => {
      state.persistTimer = 0;
      persistCamera();
    }, 180);
  }

  function markInteractiveOnce() {
    if (state.interactiveMarked) return;
    state.interactiveMarked = true;
    state.ready = true;
    shell.dataset.ready = "1";
    try {
      performance.mark("callerwiki-graph:interactive");
      if (markStarted) {
        performance.measure("callerwiki-graph:first-interactive", markStarted, "callerwiki-graph:interactive");
      }
    } catch {
      // Performance marks are optional.
    }
  }

  function buildMaps(data) {
    const nodeMap = new Map(data.nodes.map((node) => [node.id, node]));
    const neighborMap = new Map();
    const neighborEdges = new Map();
    const connect = (left, right) => {
      const set = neighborMap.get(left) ?? new Set();
      set.add(right);
      neighborMap.set(left, set);
    };
    for (const edge of data.edges) {
      connect(edge.source, edge.target);
      connect(edge.target, edge.source);
      for (const [anchor, other, direction] of [
        [edge.source, edge.target, "out"],
        [edge.target, edge.source, "in"]
      ]) {
        const list = neighborEdges.get(anchor) ?? [];
        list.push({ edge, neighborId: other, direction });
        neighborEdges.set(anchor, list);
      }
    }
    return { nodeMap, neighborMap, neighborEdges };
  }

  function reconcilePositions({ keepPositions }) {
    const nodes = state.data.nodes;
    if (!keepPositions || state.positions.size === 0) {
      return spiralPositions(nodes);
    }
    const next = new Map();
    for (const node of nodes) {
      const old = state.positions.get(node.id);
      if (old) {
        next.set(node.id, old);
        continue;
      }
      const anchors = [...(state.neighborMap.get(node.id) || [])]
        .map((id) => state.positions.get(id))
        .filter(Boolean);
      if (anchors.length > 0) {
        const base = anchors.reduce((acc, item) => ({ x: acc.x + item.x, y: acc.y + item.y }), { x: 0, y: 0 });
        const offset = hashPosition(node.id);
        next.set(node.id, {
          x: base.x / anchors.length + (offset.x - 0.5) * 0.1,
          y: base.y / anchors.length + (offset.y - 0.5) * 0.1
        });
      } else {
        next.set(node.id, hashPosition(node.id));
      }
    }
    return next;
  }

  const layout = createLayoutController({
    onState(next) {
      state.layoutState = next;
      shell.dataset.layout = next;
      if (next === "running") {
        setStatus(`布局中 ${Math.round(state.layoutProgress * 100)}%`);
      } else if (next === "failed") {
        setStatus("布局失败", { tone: "warn", hideAfter: 2600 });
      } else if (next === "cancelled" || next === "done" || next === "idle") {
        refreshPersistentStatus();
      }
    },
    onPositions(ids, raw) {
      if (state.disposed) return;
      state.positions = normalizeWorkerPositions(ids, raw);
      state.renderer?.updatePositions(state.positions);
    },
    onProgress(meta) {
      state.layoutProgress = meta.progress || 0;
      if (state.layoutState === "running") {
        setStatus(`布局中 ${Math.round(state.layoutProgress * 100)}%`);
      }
    },
    onDone() {
      if (state.disposed) return;
      try {
        performance.mark("callerwiki-graph:layout-settled");
      } catch {
        // Optional mark only.
      }
      resolveIdleWaiters();
      refreshPersistentStatus();
    },
    onError() {
      if (state.disposed) return;
      refreshPersistentStatus();
    },
    onUnavailable() {
      state.workerUnavailable = true;
      refreshPersistentStatus();
      resolveIdleWaiters();
    }
  });

  function refreshPersistentStatus() {
    if (state.loading) {
      setStatus("载入中");
      return;
    }
    if (state.error) {
      setStatus("图谱不可用", { tone: "danger" });
      return;
    }
    if (state.layoutState === "running") return;
    if (!state.renderer) {
      setStatus(state.data ? "列表模式" : "", { tone: "warn" });
      return;
    }
    if (state.renderer.mode === "canvas") {
      setStatus(state.workerUnavailable ? "Canvas · 静态" : "Canvas", { tone: "canvas" });
      return;
    }
    setStatus(state.workerUnavailable ? "静态布局" : "");
  }

  function updateTabs() {
    for (const tab of tabs) {
      const active = tab.dataset.graphTab === state.scope;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      tab.disabled =
        (tab.dataset.graphTab === "documents" && !canRead("docs:read")) ||
        (tab.dataset.graphTab === "knowledge" && !canRead("knowledge:read"));
    }
    const activeTab = container.querySelector(`#graph-tab-${state.scope}`);
    if (activeTab) stage.setAttribute("aria-labelledby", activeTab.id);
  }

  function updateLegend() {
    legend.replaceChildren();
    const nodeKinds = state.scope === "documents" ? ["note", "manual", "reference", "meeting"] : ["fact", "manual", "relation", "source"];
    for (const kind of nodeKinds) {
      const item = el("span", "graph-legend-item");
      const dot = el("span", "graph-dot");
      dot.dataset.kind = kind;
      item.append(dot, el("span", "", NODE_LABELS[kind] || kind));
      legend.appendChild(item);
    }
    for (const kind of state.scope === "documents" ? ["wiki", "markdown", "relative"] : ["relation", "evidence"]) {
      const item = el("span", "graph-legend-item");
      const line = el("span", "graph-line");
      line.dataset.kind = kind;
      item.append(line, el("span", "", EDGE_LABELS[kind] || kind));
      legend.appendChild(item);
    }
  }

  function populateFolderOptions() {
    const current = state.folder || "";
    const folders = new Set();
    if (state.scope === "documents" && Array.isArray(adapter.docs)) {
      for (const doc of adapter.docs) {
        const rel = String(doc.path || "").replace(/^vault\//, "").replace(/\\/g, "/");
        const folder = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
        folders.add(folder.toLowerCase());
      }
    }
    if (state.data?.scope === "documents") {
      for (const node of state.data.nodes) {
        if (node.folder !== undefined) folders.add(String(node.folder).toLowerCase());
      }
    }
    if (current) folders.add(current.toLowerCase());
    const sorted = [...folders].filter(Boolean).sort((left, right) => left.localeCompare(right, "zh-CN"));
    folderSelect.replaceChildren();
    const all = el("option", "", "全部文件夹");
    all.value = "";
    folderSelect.appendChild(all);
    for (const folder of sorted) {
      const option = el("option", "", folder);
      option.value = folder;
      folderSelect.appendChild(option);
    }
    folderSelect.value = current;
    folderSelect.hidden = state.scope !== "documents";
  }

  function populateTypeOptions() {
    const kinds = state.scope === "documents" ? ["note", "manual", "reference", "meeting"] : ["fact", "manual", "relation"];
    typeSelect.replaceChildren();
    const all = el("option", "", state.scope === "documents" ? "全部类型" : "全部知识类型");
    all.value = "";
    typeSelect.appendChild(all);
    for (const kind of kinds) {
      const option = el("option", "", NODE_LABELS[kind] || kind);
      option.value = kind;
      typeSelect.appendChild(option);
    }
    if (state.type && !kinds.includes(state.type)) state.type = null;
    typeSelect.value = state.type || "";
  }

  function updateCountChip() {
    if (state.loading || !state.data) {
      countChip.textContent = "…";
      countChip.classList.remove("is-truncated");
      countChip.removeAttribute("title");
      diagChip.hidden = true;
      return;
    }
    const { summary, page } = state.data;
    const truncated = summary.truncatedNodes > 0 || summary.truncatedEdges > 0 || page.hasMore;
    countChip.textContent = `${state.data.nodes.length} 节点 · ${state.data.edges.length} 关系${truncated ? " · 截断" : ""}`;
    countChip.classList.toggle("is-truncated", truncated);
    countChip.title = truncated
      ? `可用 ${summary.eligibleNodes} 节点 / ${summary.eligibleEdges} 关系；本次选择 ${summary.selectedNodes} 节点 / ${summary.selectedEdges} 关系`
      : `${summary.eligibleNodes} 节点 / ${summary.eligibleEdges} 关系`;
    const unresolved = summary.unresolvedLinks || 0;
    const ambiguous = summary.ambiguousLinks || 0;
    if (state.scope === "documents" && (unresolved > 0 || ambiguous > 0)) {
      diagChip.hidden = false;
      diagChip.textContent = `未解析 ${unresolved + ambiguous}`;
      diagChip.title = `未找到 ${unresolved} · 歧义 ${ambiguous}`;
    } else {
      diagChip.hidden = true;
    }
  }

  function updateControls() {
    shell.dataset.scope = state.scope;
    shell.dataset.focus = state.focus || "";
    shell.dataset.renderer = state.renderer?.mode || (state.loading ? "pending" : "list");
    updateTabs();
    updateLegend();
    populateFolderOptions();
    populateTypeOptions();
    depthSelect.replaceChildren();
    for (const depth of [1, 2, 3]) {
      const option = el("option", "", DEPTH_LABELS[depth]);
      option.value = String(depth);
      depthSelect.appendChild(option);
    }
    depthSelect.value = String(state.depth || 1);
    depthSelect.hidden = !state.focus;
    testSearchInput();
    largeButton.setAttribute("aria-pressed", String(state.large));
    largeButton.classList.toggle("active", state.large);
    backButton.hidden = !state.canGoBack;
    listToggle.setAttribute("aria-expanded", String(state.listOpen));
    listToggle.classList.toggle("active", state.listOpen);
    detailPanel.hidden = !(state.detailOpen && state.selectedId);
    listPanel.hidden = !state.listOpen;
    const hasRenderer = Boolean(state.renderer);
    zoomInButton.disabled = !hasRenderer;
    zoomOutButton.disabled = !hasRenderer;
    fitButton.disabled = !hasRenderer;
    resetButton.disabled = !hasRenderer;
    relayoutButton.disabled = !state.data || state.data.nodes.length === 0;
    updateCountChip();
    renderList();
  }

  function testSearchInput() {
    if (searchInput.value !== state.searchDraft) searchInput.value = state.searchDraft;
  }

  function renderLegendColors() {
    // Legend colors are CSS-driven; this hook is kept for theme refreshes.
  }

  function showEmpty(title, actionLabel, action) {
    emptyTitle.textContent = title;
    emptyAction.textContent = actionLabel;
    emptyAction.onclick = () => {
      if (state.disposed) return;
      action();
    };
    empty.hidden = false;
  }

  function hideEmpty() {
    empty.hidden = true;
    emptyAction.onclick = null;
  }

  function disposeRenderer() {
    if (state.renderer) {
      try {
        state.renderer.dispose();
      } catch {
        // A lost context must not prevent route cleanup.
      }
      state.renderer = null;
    }
    viewport.replaceChildren();
  }

  function createRenderer() {
    disposeRenderer();
    const options = {
      container: viewport,
      nodes: state.data.nodes,
      edges: state.data.edges,
      positions: state.positions,
      palette: state.palette,
      callbacks: {
        onSelect(nodeId) {
          selectNode(nodeId);
        },
        onHover(nodeId) {
          state.hoveredId = nodeId;
        },
        onFocus(nodeId) {
          focusNode(nodeId, { select: false });
        },
        onCamera() {
          schedulePersistCamera();
        },
        onReady() {
          markInteractiveOnce();
        },
        onError(error) {
          if (error?.message === "webgl_context_lost" && !state.disposed) {
            state.forceCanvas = true;
            createRenderer();
          }
        }
      }
    };
    let renderer = null;
    if (!state.forceCanvas) {
      renderer = createSigmaRenderer(options);
    }
    if (!renderer) {
      try {
        renderer = createCanvasRenderer(options);
      } catch {
        renderer = null;
      }
    }
    state.renderer = renderer;
    if (!renderer) {
      if (!state.listOpen) state.listOpen = true;
      refreshPersistentStatus();
      return;
    }
    renderer.setSelected(state.selectedId);
    if (state.pendingCamera) {
      renderer.setCameraState(state.pendingCamera, { animate: false });
      state.pendingCamera = null;
    } else {
      renderer.setCameraState(HOME_CAMERA, { animate: false });
    }
    shell.dataset.renderer = renderer.mode;
  }

  function startLayout() {
    layout.cancel();
    if (!state.data || state.data.nodes.length === 0) {
      refreshPersistentStatus();
      resolveIdleWaiters();
      return;
    }
    const ids = state.data.nodes.map((node) => node.id);
    const indexById = new Map(ids.map((id, index) => [id, index]));
    const edges = state.data.edges
      .map((edge) => [indexById.get(edge.source), indexById.get(edge.target)])
      .filter(([source, target]) => Number.isInteger(source) && Number.isInteger(target));
    const positions = new Float32Array(ids.length * 2);
    for (let index = 0; index < ids.length; index += 1) {
      const position = state.positions.get(ids[index]) || { x: 0.5, y: 0.5 };
      positions[index * 2] = position.x;
      positions[index * 2 + 1] = position.y;
    }
    state.layoutProgress = 0;
    layout.start({ ids, nodes: ids, edges, positions });
  }

  async function loadGraph({ keepPositions = false, cameraState = null } = {}) {
    if (state.disposed) return;
    const seq = ++state.loadSeq;
    state.loading = true;
    state.error = null;
    state.ready = false;
    layout.cancel();
    refreshPersistentStatus();
    hideEmpty();
    updateCountChip();
    shell.setAttribute("aria-busy", "true");
    try {
      const data = await fetchGraph(adapter.request, state, abortController.signal);
      if (state.disposed || seq !== state.loadSeq) return;
      const oldCamera = state.pendingCamera || cameraState || (state.renderer ? state.renderer.getCameraState() : null);
      state.data = data;
      state.listLimit = LIST_PAGE;
      const maps = buildMaps(data);
      state.nodeMap = maps.nodeMap;
      state.neighborMap = maps.neighborMap;
      state.neighborEdges = maps.neighborEdges;
      state.positions = reconcilePositions({ keepPositions });
      state.detailCache.clear();
      state.loading = false;
      shell.removeAttribute("aria-busy");
      state.pendingCamera = cameraState || (keepPositions ? oldCamera : null);
      if (state.pendingSelectId && state.nodeMap.has(state.pendingSelectId)) {
        state.selectedId = state.pendingSelectId;
        state.detailOpen = true;
      } else if (!state.selectedId || !state.nodeMap.has(state.selectedId)) {
        state.selectedId = null;
        state.detailOpen = false;
      }
      state.pendingSelectId = null;
      if (state.data.nodes.length === 0) {
        disposeRenderer();
        hideEmpty();
        const hasFilter = Boolean(state.focus || state.folder || state.type || state.q);
        if (hasFilter) {
          showEmpty("没有匹配的节点", "清除筛选", () => clearFilters());
        } else {
          showEmpty(state.scope === "knowledge" ? "还没有已发布知识" : "还没有可读文档", "刷新", () => void loadGraph());
        }
        resolveIdleWaiters();
      } else {
        hideEmpty();
        createRenderer();
      }
      updateControls();
      if (state.selectedId) renderDetail(state.nodeMap.get(state.selectedId));
      else clearDetail();
      if (state.data.nodes.length > 0) startLayout();
      persistCamera();
      markInteractiveOnceIfNeeded();
    } catch (error) {
      if (state.disposed || seq !== state.loadSeq) return;
      state.loading = false;
      shell.removeAttribute("aria-busy");
      if (error?.name === "AbortError") return;
      state.error = error;
      state.data = null;
      state.nodeMap = new Map();
      state.neighborMap = new Map();
      state.neighborEdges = new Map();
      disposeRenderer();
      refreshPersistentStatus();
      updateControls();
      showEmpty(error?.message ? String(error.message) : "图谱载入失败", "重试", () => void loadGraph({ keepPositions: false }));
      resolveIdleWaiters();
    }
  }

  function markInteractiveOnceIfNeeded() {
    if (!state.renderer) markInteractiveOnce();
  }

  function clearDetail() {
    state.detailToken += 1;
    detailBody.replaceChildren();
    detailKind.textContent = "";
    detailTitle.textContent = "";
  }

  function updatePanelVisibility() {
    detailPanel.hidden = !(state.detailOpen && state.selectedId);
    listPanel.hidden = !state.listOpen;
    listToggle.setAttribute("aria-expanded", String(state.listOpen));
    listToggle.classList.toggle("active", state.listOpen);
  }

  function selectNode(nodeId, { center = false, fromList = false } = {}) {
    if (state.disposed) return;
    if (!nodeId) {
      state.selectedId = null;
      state.detailOpen = false;
      state.renderer?.setSelected(null);
      clearDetail();
      updatePanelVisibility();
      return;
    }
    const node = state.nodeMap.get(nodeId);
    if (!node) return;
    if (fromList && isMobile()) state.listOpen = false;
    state.selectedId = nodeId;
    state.detailOpen = true;
    state.renderer?.setSelected(nodeId);
    renderDetail(node);
    updatePanelVisibility();
    renderList();
    if (center) state.renderer?.focusNode(nodeId);
  }

  function addChipRow(parent, entries) {
    const row = el("div", "chip-row graph-chip-row");
    for (const entry of entries.filter(Boolean)) {
      row.appendChild(el("span", "chip", entry));
    }
    if (row.childElementCount > 0) parent.appendChild(row);
  }

  function neighborsFor(nodeId) {
    const entries = state.neighborEdges.get(nodeId) || [];
    const priority = { relation: 0, wiki: 1, markdown: 2, relative: 3, evidence: 4 };
    return [...entries].sort((left, right) => {
      const p = (priority[left.edge.kind] ?? 9) - (priority[right.edge.kind] ?? 9);
      if (p !== 0) return p;
      return (state.nodeMap.get(left.neighborId)?.title || "").localeCompare(state.nodeMap.get(right.neighborId)?.title || "", "zh-CN");
    });
  }

  function renderNeighbors(parent, node) {
    const entries = neighborsFor(node.id);
    const section = el("section", "graph-detail-section");
    const heading = el("h3", "", "相邻节点");
    heading.appendChild(el("span", "chip", String(entries.length)));
    section.appendChild(heading);
    if (entries.length === 0) {
      section.appendChild(el("div", "graph-detail-empty", "暂无关联"));
      parent.appendChild(section);
      return;
    }
    const list = el("div", "graph-neighbor-list");
    for (const entry of entries.slice(0, 12)) {
      const neighbor = state.nodeMap.get(entry.neighborId);
      if (!neighbor) continue;
      const button = el("button", "graph-neighbor");
      button.type = "button";
      const dot = el("span", "graph-dot");
      dot.dataset.kind = nodeColorKey(neighbor);
      const copy = el("span", "graph-neighbor-copy");
      copy.appendChild(el("strong", "", neighbor.title));
      const direction = entry.direction === "out" ? "→" : "←";
      copy.appendChild(el("small", "", `${direction} ${EDGE_LABELS[entry.edge.kind] || entry.edge.kind}`));
      button.append(dot, copy);
      button.addEventListener("click", () => {
        selectNode(neighbor.id, { center: true });
      });
      list.appendChild(button);
    }
    section.appendChild(list);
    if (entries.length > 12) {
      section.appendChild(el("span", "graph-detail-more", `另 ${entries.length - 12} 条`));
    }
    parent.appendChild(section);
  }

  function renderDiagnostics(parent, node) {
    if (!state.data || state.scope !== "documents") return;
    const unresolved = state.data.diagnostics.unresolved.filter((item) => item.sourceId === node.id);
    const ambiguous = state.data.diagnostics.ambiguous.filter((item) => item.sourceId === node.id);
    if (unresolved.length === 0 && ambiguous.length === 0) return;
    const section = el("section", "graph-detail-section");
    const heading = el("h3", "", "未解析链接");
    heading.appendChild(el("span", "chip warn", String(unresolved.length + ambiguous.length)));
    section.appendChild(heading);
    const list = el("div", "graph-diagnostic-list");
    for (const [index, item] of [...unresolved, ...ambiguous].entries()) {
      const row = el("div", "graph-diagnostic-row");
      const text = el(
        "span",
        "graph-diagnostic-target",
        item.target || (item.reason === "ambiguous" ? "同名链接" : `未解析链接 ${index + 1}`)
      );
      const chip = el("span", `chip ${item.reason === "ambiguous" ? "accent" : "warn"}`, item.reason === "ambiguous" ? `歧义 ${item.candidates?.length || 0}` : "未找到");
      row.append(text, chip);
      list.appendChild(row);
    }
    section.appendChild(list);
    parent.appendChild(section);
  }

  function renderEvidenceList(evidence) {
    const section = el("section", "graph-detail-section");
    const heading = el("h3", "", "来源证据");
    heading.appendChild(el("span", "chip", String(evidence.length)));
    section.appendChild(heading);
    const list = el("div", "graph-evidence-list");
    for (const entry of evidence) {
      const row = el("div", "graph-evidence");
      const head = el("div", "graph-evidence-head");
      head.appendChild(el("span", `chip ${entry.sourceState === "current" ? "teal" : "warn"}`, entry.sourceState === "current" ? "当前" : entry.sourceState));
      const locator = el("code", "", entry.locator);
      head.appendChild(locator);
      row.appendChild(head);
      row.appendChild(el("p", "", entry.excerpt));
      if (canRead("docs:read") && adapter.openDoc) {
        const button = el("button", "button secondary small", "查看原文");
        button.type = "button";
        button.addEventListener("click", () => {
          persistCamera();
          adapter.openDoc(entry.docId, entry.revision);
        });
        row.appendChild(button);
      }
      list.appendChild(row);
    }
    section.appendChild(list);
    return section;
  }

  async function loadItemDetail(itemId) {
    if (state.detailCache.has(itemId)) return state.detailCache.get(itemId);
    const promise = adapter.request(`/api/items/${encodeURIComponent(itemId)}`);
    state.detailCache.set(itemId, promise);
    try {
      return await promise;
    } catch (error) {
      state.detailCache.delete(itemId);
      throw error;
    }
  }

  function renderDetail(node) {
    if (!node) {
      clearDetail();
      return;
    }
    const token = ++state.detailToken;
    detailKind.textContent = typeLabelForNode(node);
    detailTitle.textContent = node.title;
    detailBody.replaceChildren();

    addChipRow(detailBody, [
      node.kind === "document" || node.kind === "source" ? (node.folder || "根目录") : node.key,
      node.kind === "document" ? `r${node.revision}` : node.kind === "source" ? (node.path || node.docId) : `v${node.currentVersion}`,
      node.kind === "source" ? "来源" : ""
    ]);
    if (node.statement) {
      detailBody.appendChild(el("p", "graph-detail-statement", node.statement));
    }
    if (node.appliesTo && Object.keys(node.appliesTo).length > 0) {
      addChipRow(
        detailBody,
        Object.entries(node.appliesTo).map(([key, value]) => `${key}=${value}`)
      );
    }

    const actions = el("div", "graph-detail-actions");
    if ((node.kind === "document" || node.kind === "source") && node.docId && canRead("docs:read") && adapter.openDoc) {
      const open = el("button", "button small", "打开文档");
      open.type = "button";
      open.addEventListener("click", () => {
        persistCamera();
        adapter.openDoc(node.docId);
      });
      actions.appendChild(open);
    }
    if ((node.kind === "fact" || node.kind === "manual" || node.kind === "relation") && node.itemId && adapter.openKnowledge) {
      const open = el("button", "button small", "打开知识");
      open.type = "button";
      open.addEventListener("click", () => {
        void adapter.openKnowledge(node.itemId);
      });
      actions.appendChild(open);
    }
    if (state.focus === node.id && node.kind !== "source") {
      if (state.depth < 3) {
        const deeper = el("button", "button secondary small", "深一度");
        deeper.type = "button";
        deeper.addEventListener("click", () => increaseDepth());
        actions.appendChild(deeper);
      }
    } else if (node.kind !== "source") {
      const focus = el("button", "button secondary small", "聚焦此节点");
      focus.type = "button";
      focus.addEventListener("click", () => focusNode(node.id, { select: true }));
      actions.appendChild(focus);
    }
    if (actions.childElementCount > 0) detailBody.appendChild(actions);

    renderNeighbors(detailBody, node);
    renderDiagnostics(detailBody, node);

    if (node.kind === "fact" || node.kind === "manual" || node.kind === "relation") {
      const evidenceHost = el("div", "graph-evidence-host");
      detailBody.appendChild(evidenceHost);
      void loadItemDetail(node.itemId).then(
        (detail) => {
          if (state.disposed || token !== state.detailToken || state.selectedId !== node.id) return;
          if (detail?.status === "published" && Array.isArray(detail.evidence)) {
            evidenceHost.replaceChildren(renderEvidenceList(detail.evidence));
          }
        },
        () => {
          if (state.disposed || token !== state.detailToken || state.selectedId !== node.id) return;
          evidenceHost.replaceChildren(el("span", "chip warn", "证据不可用"));
        }
      );
    }
    detailBody.scrollTop = 0;
    updatePanelVisibility();
  }

  function listMatches(node, query) {
    if (!query) return true;
    return [node.title, node.label, node.key, node.path, node.docId, node.itemId, node.statement, node.kind, node.docType]
      .filter(Boolean)
      .join(" ")
      .normalize("NFKC")
      .toLowerCase()
      .includes(query);
  }

  function renderList() {
    if (!listPanel || listPanel.hidden) return;
    const nodes = state.data?.nodes || [];
    const query = normalizeSearch(state.searchDraft);
    const matched = nodes.filter((node) => listMatches(node, query));
    const shown = matched.slice(0, state.listLimit);
    listBody.replaceChildren();
    for (const node of shown) {
      const button = el("button", `graph-list-row${node.id === state.selectedId ? " active" : ""}`);
      button.type = "button";
      button.dataset.nodeId = node.id;
      const dot = el("span", "graph-dot");
      dot.dataset.kind = nodeColorKey(node);
      const copy = el("span", "graph-list-copy");
      copy.appendChild(el("strong", "", node.title));
      const meta = node.kind === "document" || node.kind === "source"
        ? node.path || node.folder || node.docId
        : `${typeLabelForNode(node)} · ${node.key}`;
      copy.appendChild(el("small", "", meta));
      button.append(dot, copy, el("span", "graph-list-degree", String(node.degree || 0)));
      listBody.appendChild(button);
    }
    listCount.textContent = query ? `${matched.length} / ${nodes.length}` : String(nodes.length);
    listMore.hidden = shown.length >= matched.length;
    listMore.textContent = "加载更多";
    if (matched.length === 0 && nodes.length > 0) {
      listBody.appendChild(el("div", "graph-detail-empty", "没有匹配的节点"));
    }
  }

  function openList() {
    state.listOpen = true;
    if (isMobile()) {
      state.detailOpen = false;
      state.renderer?.setSelected(state.selectedId);
    }
    updatePanelVisibility();
    renderList();
  }

  function closeList() {
    state.listOpen = false;
    updatePanelVisibility();
  }

  function closeDetail() {
    state.detailOpen = false;
    updatePanelVisibility();
  }

  function syncHashForState(next, mode) {
    const query = canonicalQuery(next);
    if (mode === "push") {
      history.pushState({ graph: true, fromGraph: true, graphQuery: query }, "", `#/graph?${query}`);
      state.canGoBack = true;
    } else if (mode === "replace") {
      history.replaceState({ ...(history.state || {}), graph: true, graphQuery: query }, "", `#/graph?${query}`);
    }
  }

  function applyState(next, { historyMode = "replace", keepPositions = true, cameraState = null } = {}) {
    if (historyMode === "push" || historyMode === "replace") persistCamera();
    Object.assign(state, {
      scope: next.scope,
      focus: next.focus || null,
      depth: next.focus ? next.depth || 1 : 0,
      folder: next.scope === "documents" ? next.folder || null : null,
      type: next.type || null,
      q: next.q || "",
      large: Boolean(next.large)
    });
    if (Object.prototype.hasOwnProperty.call(next, "searchDraft")) {
      state.searchDraft = String(next.searchDraft ?? "");
    }
    syncHashForState(state, historyMode);
    backButton.hidden = !state.canGoBack;
    void loadGraph({ keepPositions, cameraState });
  }

  function switchScope(scope) {
    if (scope === state.scope) return;
    if ((scope === "documents" && !canRead("docs:read")) || (scope === "knowledge" && !canRead("knowledge:read"))) return;
    state.pendingSelectId = null;
    applyState(
      { scope, focus: null, depth: 0, folder: null, type: null, q: "", searchDraft: "", large: false },
      { historyMode: "push", keepPositions: false, cameraState: null }
    );
    state.pendingCamera = null;
  }

  function focusNode(nodeId, { select = true } = {}) {
    const node = state.nodeMap.get(nodeId);
    if (!node) return;
    if (state.scope === "knowledge" && node.kind === "source") {
      selectNode(nodeId, { center: true });
      return;
    }
    if (!nodeId.startsWith(state.scope === "documents" ? "doc:" : "item:")) return;
    if (state.focus === nodeId) {
      if (select) selectNode(nodeId, { center: true });
      return;
    }
    state.pendingSelectId = select ? nodeId : null;
    applyState({ ...state, focus: nodeId, depth: 1, q: "" }, { historyMode: "push", keepPositions: true });
  }

  function increaseDepth() {
    if (!state.focus || state.depth >= 3) return;
    state.pendingSelectId = state.selectedId || state.focus;
    applyState({ ...state, depth: state.depth + 1 }, { historyMode: "push", keepPositions: true });
  }

  function clearFilters() {
    state.pendingSelectId = null;
    applyState(
      { ...state, focus: null, depth: 0, folder: null, type: null, q: "", searchDraft: "" },
      { historyMode: "push", keepPositions: false, cameraState: null }
    );
  }

  function bestNodeMatch(nodes, query) {
    const q = normalizeSearch(query);
    if (!q) return null;
    let best = null;
    let bestScore = 0;
    for (const node of nodes) {
      if (state.scope === "knowledge" && node.kind === "source") continue;
      const title = normalizeSearch(node.title);
      const key = normalizeSearch(node.key || "");
      const path = normalizeSearch(node.path || "");
      const statement = normalizeSearch(node.statement || "");
      let score = 0;
      if (title === q) score = 120;
      else if (key && key === q) score = 110;
      else if (title.startsWith(q)) score = 90;
      else if (key.startsWith(q)) score = 86;
      else if (title.includes(q)) score = 70;
      else if (key.includes(q)) score = 66;
      else if (path.includes(q)) score = 50;
      else if (statement.includes(q)) score = 30;
      if (score > bestScore) {
        best = node;
        bestScore = score;
      }
    }
    return best;
  }

  async function focusBySearch() {
    const query = normalizeSearch(searchInput.value);
    if (!query) {
      searchInput.focus();
      return;
    }
    const local = bestNodeMatch(state.data?.nodes || [], query);
    if (local) {
      focusNode(local.id, { select: true });
      return;
    }
    const params = new URLSearchParams();
    params.set("scope", state.scope);
    params.set("q", query);
    params.set("maxNodes", "30");
    params.set("maxEdges", "1");
    if (state.scope === "documents" && state.folder) params.set("folder", state.folder);
    if (state.type) params.set("type", state.type);
    try {
      const result = await adapter.request(`/api/graph?${params.toString()}`);
      if (state.disposed) return;
      const found = bestNodeMatch(result?.nodes || [], query);
      if (found) {
        state.searchDraft = searchInput.value;
        focusNode(found.id, { select: true });
      } else {
        setStatus("未找到", { tone: "warn", hideAfter: 2400 });
      }
    } catch {
      if (!state.disposed) setStatus("搜索失败", { tone: "danger", hideAfter: 2600 });
    }
  }

  function updateSearchDraft(value) {
    state.searchDraft = value;
    state.listLimit = LIST_PAGE;
    renderList();
  }

  function applyLocationState(event, { fromHashChange = false } = {}) {
    if (state.disposed || !location.hash.startsWith("#/graph")) return;
    const raw = location.hash.replace(/^#\/?/, "");
    const queryIndex = raw.indexOf("?");
    const params = new URLSearchParams(queryIndex >= 0 ? raw.slice(queryIndex + 1) : "");
    const next = stateFromSearch(params, null);
    if (
      fromHashChange &&
      state.scope === next.scope &&
      state.focus === (next.focus || null) &&
      state.depth === (next.focus ? next.depth || 1 : 0) &&
      state.folder === (next.scope === "documents" ? next.folder || null : null) &&
      state.type === (next.type || null) &&
      state.q === (next.q || "") &&
      state.large === Boolean(next.large)
    ) {
      return;
    }
    const camera = event.state?.graphCamera || null;
    state.pendingSelectId = null;
    state.canGoBack = event.state?.fromGraph === true;
    next.searchDraft = next.q || "";
    applyState(next, { historyMode: "none", keepPositions: false, cameraState: camera });
  }
  const onPopState = (event) => applyLocationState(event);
  const onHashChange = () => applyLocationState({ state: history.state }, { fromHashChange: true });

  const onKeyDown = (event) => {
    if (state.disposed) return;
    if (event.key === "Escape") {
      if (state.listOpen || state.detailOpen) {
        state.listOpen = false;
        state.detailOpen = false;
        updatePanelVisibility();
      }
    }
  };

  const onVisibility = () => {
    if (document.hidden && state.layoutState === "running") {
      layout.cancel();
      resolveIdleWaiters();
    }
  };

  const themeObserver = new MutationObserver(() => {
    if (state.disposed) return;
    state.palette = getPalette();
    state.renderer?.applyTheme(state.palette);
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  const resizeObserver = new ResizeObserver(() => {
    if (!state.disposed) state.renderer?.resize();
  });
  resizeObserver.observe(stage);
  window.addEventListener("popstate", onPopState);
  window.addEventListener("hashchange", onHashChange);
  window.addEventListener("keydown", onKeyDown);
  document.addEventListener("visibilitychange", onVisibility);

  // Event wiring.
  for (const tab of tabs) {
    tab.addEventListener("click", () => switchScope(tab.dataset.graphTab));
  }
  container.querySelector(".graph-tabs").addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const enabled = tabs.filter((tab) => !tab.disabled);
    const index = enabled.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next = enabled[(index + (event.key === "ArrowRight" ? 1 : enabled.length - 1)) % enabled.length];
    next.focus();
    switchScope(next.dataset.graphTab);
  });
  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void focusBySearch();
  });
  searchInput.addEventListener("input", () => updateSearchDraft(searchInput.value));
  folderSelect.addEventListener("change", () => {
    if (state.scope !== "documents") return;
    state.pendingSelectId = null;
    applyState({ ...state, folder: folderSelect.value || null }, { historyMode: "push", keepPositions: true });
  });
  typeSelect.addEventListener("change", () => {
    state.pendingSelectId = null;
    applyState({ ...state, type: typeSelect.value || null }, { historyMode: "push", keepPositions: true });
  });
  depthSelect.addEventListener("change", () => {
    if (!state.focus) return;
    state.pendingSelectId = state.selectedId;
    applyState({ ...state, depth: Number(depthSelect.value) || 1 }, { historyMode: "push", keepPositions: true });
  });
  backButton.addEventListener("click", () => {
    persistCamera();
    history.back();
  });
  largeButton.addEventListener("click", () => {
    state.pendingSelectId = null;
    applyState({ ...state, large: !state.large }, { historyMode: "push", keepPositions: false, cameraState: null });
  });
  relayoutButton.addEventListener("click", () => {
    state.pendingCamera = null;
    void loadGraph({ keepPositions: false, cameraState: null });
  });
  zoomInButton.addEventListener("click", () => state.renderer?.zoomBy(1.28));
  zoomOutButton.addEventListener("click", () => state.renderer?.zoomBy(0.78));
  fitButton.addEventListener("click", () => state.renderer?.fit());
  resetButton.addEventListener("click", () => state.renderer?.reset());
  listToggle.addEventListener("click", () => {
    if (state.listOpen) closeList();
    else openList();
  });
  listClose.addEventListener("click", closeList);
  detailClose.addEventListener("click", closeDetail);
  listMore.addEventListener("click", () => {
    state.listLimit += LIST_PAGE;
    renderList();
  });
  listBody.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-node-id]") : null;
    if (!target) return;
    selectNode(target.dataset.nodeId, { center: true, fromList: true });
  });
  diagChip.addEventListener("click", () => {
    if (!state.data) return;
    const allDiagnostics = [...state.data.diagnostics.unresolved, ...state.data.diagnostics.ambiguous];
    const first = allDiagnostics.find((item) => state.nodeMap.has(item.sourceId));
    if (!first) return;
    openList();
    selectNode(first.sourceId, { center: true });
  });

  // Initial history entry and optional camera restore when returning from a
  // document via browser back.
  const initialQuery = currentQuery();
  const restoredCamera =
    history.state?.graphQuery === initialQuery && history.state?.graphCamera
      ? history.state.graphCamera
      : null;
  state.canGoBack = history.state?.fromGraph === true;
  try {
    history.replaceState(
      {
        ...(history.state || {}),
        graph: true,
        graphQuery: initialQuery,
        fromGraph: history.state?.fromGraph === true,
        ...(restoredCamera ? { graphCamera: restoredCamera } : {})
      },
      "",
      `#/graph?${initialQuery}`
    );
  } catch {
    // Hash still carries the canonical query even if history state is not writable.
    history.replaceState(null, "", `#/graph?${initialQuery}`);
  }

  updateTabs();
  updateLegend();
  populateFolderOptions();
  populateTypeOptions();
  testSearchInput();
  backButton.hidden = !state.canGoBack;
  state.pendingCamera = restoredCamera;
  refreshPersistentStatus();
  updateCountChip();
  void loadGraph({ keepPositions: false, cameraState: restoredCamera });

  const handle = {
    getState() {
      return {
        scope: state.scope,
        focus: state.focus,
        depth: state.depth,
        folder: state.folder,
        type: state.type,
        q: state.q,
        large: state.large,
        selectedId: state.selectedId,
        renderer: state.renderer?.mode || null,
        layoutState: state.layoutState,
        loading: state.loading,
        ready: state.ready,
        workerUnavailable: state.workerUnavailable,
        canGoBack: state.canGoBack,
        camera: currentCamera(),
        displayedLabels: state.renderer?.getDisplayedLabelCount?.() ?? 0,
        data: state.data
          ? {
              scope: state.data.scope,
              nodeCount: state.data.nodes.length,
              edgeCount: state.data.edges.length,
              nodeIds: state.data.nodes.map((node) => node.id),
              edgeIds: state.data.edges.map((edge) => edge.id),
              summary: state.data.summary,
              page: state.data.page,
              limits: state.data.limits,
              filters: state.data.filters
            }
          : null
      };
    },
    getCamera() {
      return currentCamera();
    },
    setCamera(camera) {
      state.renderer?.setCameraState(camera, { animate: false });
    },
    selectNode(nodeId) {
      selectNode(nodeId, { center: true });
    },
    focusNode(nodeId) {
      focusNode(nodeId, { select: true });
    },
    waitForIdle() {
      if (!state.loading && (state.layoutState === "done" || state.layoutState === "idle" || state.layoutState === "unavailable")) {
        return Promise.resolve(handle.getState());
      }
      return new Promise((resolve) => {
        idleWaiters.push(() => resolve(handle.getState()));
      });
    },
    dispose() {
      if (state.disposed) return;
      persistCamera();
      state.disposed = true;
      state.loadSeq += 1;
      abortController.abort();
      layout.dispose();
      disposeRenderer();
      themeObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibility);
      if (state.statusTimer) clearTimeout(state.statusTimer);
      if (state.persistTimer) clearTimeout(state.persistTimer);
      document.body.classList.remove("graph-mode");
      container.replaceChildren();
      if (container.__callerwikiGraphHandle === handle) delete container.__callerwikiGraphHandle;
      resolveIdleWaiters();
    }
  };
  container.__callerwikiGraphHandle = handle;
  return handle;
}
