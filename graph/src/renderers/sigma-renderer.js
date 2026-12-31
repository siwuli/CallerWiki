import Graph from "graphology";
import Sigma from "sigma";
import { edgeColor, nodeColor } from "../theme.js";

const HOME_CAMERA = Object.freeze({ x: 0.5, y: 0.5, ratio: 1, angle: 0 });

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function supportsWebGL2() {
  try {
    const probe = document.createElement("canvas");
    return Boolean(probe.getContext("webgl2"));
  } catch {
    return false;
  }
}

function nodeSize(node) {
  const base = node.kind === "source" ? 5.4 : 6.4;
  return base + Math.min(8, Math.sqrt(Math.max(0, node.degree || 0)) * 2.05);
}

function buildNeighborhood(edges) {
  const neighbors = new Map();
  const edgesByNode = new Map();
  const edgeEnds = new Map();
  const edgeById = new Map();
  const connect = (left, right) => {
    if (left === right) return;
    const set = neighbors.get(left) ?? new Set();
    set.add(right);
    neighbors.set(left, set);
  };
  for (const edge of edges) {
    connect(edge.source, edge.target);
    connect(edge.target, edge.source);
    for (const id of [edge.source, edge.target]) {
      const set = edgesByNode.get(id) ?? new Set();
      set.add(edge.id);
      edgesByNode.set(id, set);
    }
    edgeEnds.set(edge.id, { source: edge.source, target: edge.target });
    edgeById.set(edge.id, edge);
  }
  return { neighbors, edgesByNode, edgeEnds, edgeById };
}

/**
 * Sigma.js WebGL renderer. Returns null when WebGL2 or Sigma initialization is
 * unavailable so the caller can fall back to the bounded Canvas renderer.
 */
export function createSigmaRenderer(options) {
  const { container, nodes, edges, positions, palette, callbacks } = options;
  if (!supportsWebGL2()) return null;

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const { neighbors, edgesByNode, edgeEnds, edgeById } = buildNeighborhood(edges);
  const graph = new Graph({ type: "directed", multi: true, allowSelfLoops: false });
  for (const node of nodes) {
    const position = positions.get(node.id) ?? { x: 0.5, y: 0.5 };
    graph.addNode(node.id, {
      x: position.x,
      y: position.y,
      label: node.label,
      size: nodeSize(node),
      color: nodeColor(node, palette),
      degree: node.degree || 0,
      kind: node.kind
    });
  }
  for (const edge of edges) {
    if (!graph.hasNode(edge.source) || !graph.hasNode(edge.target) || edge.source === edge.target) continue;
    if (graph.hasEdge(edge.id)) continue;
    try {
      graph.addEdgeWithKey(edge.id, edge.source, edge.target, {
        label: edge.label,
        color: edgeColor(edge, palette),
        size: edge.kind === "evidence" ? 0.7 : 1,
        kind: edge.kind
      });
    } catch {
      // Parallel/duplicate edges must never break the whole graph render.
    }
  }

  let sigma = null;
  let currentPalette = palette;
  let hovered = null;
  let selected = null;
  let cameraRatio = 1;
  let disposed = false;
  let highlightedNodes = new Set();
  let highlightedEdges = new Set();
  const compactViewport = window.matchMedia("(max-width: 760px)").matches;
  // Above this size a reducer-driven neighborhood highlight would repaint
  // thousands of primitives on every pointer transition. A lightweight 2D
  // overlay draws the same neighborhood without rebuilding WebGL textures.
  const overlayHighlight = nodes.length > 450 || edges.length > 1400;
  const overlay = overlayHighlight ? document.createElement("canvas") : null;
  const overlayContext = overlay ? overlay.getContext("2d") : null;
  let overlayRaf = 0;

  const isNeighbor = (anchor, key) => Boolean(anchor) && (anchor === key || neighbors.get(anchor)?.has(key));
  const labelsAllowedByZoom = () =>
    compactViewport ? cameraRatio <= 0.62 : cameraRatio <= 0.82 || nodes.length <= 34;
  const edgesAllowedByZoom = () => !(cameraRatio > 1.7 && edges.length > 150);

  function nodeReducer(key, data, attrs, nodeState, graphState) {
    const node = nodeById.get(key);
    if (!node) return data;
    const baseSize = nodeSize(node);
    const stateDriven = !overlayHighlight;
    const activeAnchor = stateDriven && Boolean(graphState?.hasHovered || graphState?.hasHighlighted);
    const active = stateDriven && Boolean(nodeState?.isHovered || nodeState?.isHighlighted);
    const isHovered = stateDriven && Boolean(nodeState?.isHovered);
    const forceLabel = stateDriven ? active || key === selected : false;
    const allowNormalLabel =
      labelsAllowedByZoom() && (node.kind !== "source" || cameraRatio <= 0.62);
    let color = nodeColor(node, currentPalette);
    let size = baseSize;
    let opacity = 1;
    if (activeAnchor && !active) {
      color = currentPalette.muted;
      opacity = 0.2;
      size = baseSize * 0.82;
    }
    if (isHovered || key === selected) {
      size = baseSize + (key === selected ? 3.2 : 2.2);
    }
    return {
      ...data,
      label: node.label,
      color,
      size,
      opacity,
      highlighted: forceLabel,
      labelColor: currentPalette.label,
      labelSize: 12,
      labelVisibility: forceLabel
        ? "visible"
        : allowNormalLabel
          ? nodes.length <= 80 && !compactViewport
            ? "visible"
            : "auto"
          : "hidden",
      backdropVisibility: stateDriven && key === selected ? "visible" : "hidden",
      backdropColor: currentPalette.backdrop,
      backdropLabelPadding: 4
    };
  }

  function edgeReducer(key, data, attrs, edgeState, graphState) {
    const edge = edgeEnds.get(key);
    if (!edge) return data;
    const activeAnchor = !overlayHighlight && Boolean(graphState?.hasHovered || graphState?.hasHighlighted);
    if (activeAnchor) {
      if (!edgeState?.isHighlighted) return { ...data, visibility: "hidden" };
      const kind = edgeById.get(key)?.kind;
      return {
        ...data,
        visibility: "visible",
        color: kind === "evidence" ? currentPalette.edgeEvidence : currentPalette.edgeStrong,
        size: Math.max(1.35, data.size || 1),
        opacity: 1
      };
    }
    if (!edgesAllowedByZoom()) {
      return { ...data, visibility: "hidden" };
    }
    return {
      ...data,
      visibility: "visible",
      color: edgeColor(edgeById.get(key) || { kind: "markdown" }, currentPalette),
      opacity: 0.9
    };
  }

  try {
    if (!graph.order) return null;
    sigma = new Sigma(graph, container, {
      settings: {
        renderLabels: true,
        renderEdgeLabels: false,
        // Sigma's move-deferral forces a full refresh when a gesture stops,
        // which is the main jank source above ~1k nodes. Our reducers already
        // hide edges/labels by zoom, and direct frame rendering stays fluid.
        hideEdgesOnMove: false,
        hideLabelsOnMove: false,
        enableEdgeEvents: false,
        enableNodeDrag: false,
        labelRenderedSizeThreshold: nodes.length <= 80 ? 1 : nodes.length <= 400 ? 5 : 7,
        labelDensity: 0.62,
        labelGridCellSize: 68,
        minCameraRatio: 0.18,
        maxCameraRatio: 8,
        autoRescale: true,
        autoRescaleContent: "positions",
        itemSizesReference: "screen",
        stagePadding: compactViewport ? 100 : 76,
        inertiaDuration: 140,
        doubleClickZoomingRatio: 1.6,
        doubleClickZoomingDuration: 180
      },
      nodeReducer,
      edgeReducer
    });
    // Sigma 4.1.4 re-runs function reducers for every node/edge whenever its
    // internal isPanning/isZooming graph flags toggle. Those flags only drive
    // move-deferral, which is disabled above, so filter just those two flags
    // (pinned version, browser bundle) to keep pan/zoom on large graphs fluid.
    const stateManager = sigma.stateManager;
    if (stateManager && typeof stateManager.setGraphState === "function") {
      const setGraphState = stateManager.setGraphState.bind(stateManager);
      stateManager.setGraphState = (next) => {
        if (!next || typeof next !== "object") return;
        const filtered = { ...next };
        delete filtered.isPanning;
        delete filtered.isZooming;
        delete filtered.isIdle;
        if (Object.keys(filtered).length > 0) setGraphState(filtered);
      };
    }
  } catch {
    try {
      sigma?.kill();
    } catch {
      // Ignore a partially initialized renderer.
    }
    container.replaceChildren();
    return null;
  }

  const camera = sigma.getCamera();
  const refresh = () => {
    if (!disposed && sigma) sigma.refresh({ schedule: true });
  };
  const drawOverlay = () => {
    overlayRaf = 0;
    if (disposed || !overlay || !overlayContext || !sigma) return;
    const anchor = hovered || selected;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (overlay.width !== Math.round(width * dpr) || overlay.height !== Math.round(height * dpr)) {
      overlay.width = Math.round(width * dpr);
      overlay.height = Math.round(height * dpr);
    }
    const ctx = overlayContext;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!anchor || !graph.hasNode(anchor)) return;

    ctx.globalAlpha = 0.7;
    ctx.fillStyle = currentPalette.surface;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    ctx.lineCap = "round";

    const anchorPoint = sigma.graphToViewport(graph.getNodeAttributes(anchor));
    for (const edgeId of edgesByNode.get(anchor) || []) {
      const ends = edgeEnds.get(edgeId);
      if (!ends) continue;
      const other = ends.source === anchor ? ends.target : ends.source;
      if (!graph.hasNode(other)) continue;
      const point = sigma.graphToViewport(graph.getNodeAttributes(other));
      const edge = edgeById.get(edgeId);
      ctx.beginPath();
      ctx.moveTo(anchorPoint.x, anchorPoint.y);
      ctx.lineTo(point.x, point.y);
      ctx.strokeStyle = edge?.kind === "evidence" ? currentPalette.edgeEvidence : currentPalette.edgeStrong;
      ctx.lineWidth = 1.8;
      ctx.setLineDash(edge?.kind === "evidence" ? [4, 4] : []);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const neighborIds = [...(neighbors.get(anchor) || [])];
    const labeled = new Set([anchor, ...neighborIds.slice(0, 18)]);
    const labelBoxes = [];
    const drawNode = (nodeId, isAnchor) => {
      if (!graph.hasNode(nodeId)) return;
      const node = nodeById.get(nodeId);
      if (!node) return;
      const point = sigma.graphToViewport(graph.getNodeAttributes(nodeId));
      const radius = nodeSize(node) * (isAnchor ? 1.35 : 1);
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = nodeColor(node, currentPalette);
      ctx.fill();
      ctx.lineWidth = isAnchor ? 2.4 : 1.2;
      ctx.strokeStyle = isAnchor ? currentPalette.selection : currentPalette.surfaceStrong;
      ctx.stroke();
      if (!labeled.has(nodeId)) return;
      ctx.font = '12px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textBaseline = "middle";
      const textWidth = ctx.measureText(node.label).width;
      const boxWidth = textWidth + 8;
      const boxHeight = 18;
      let x = point.x + radius + 4;
      if (x + boxWidth > width - 4) x = point.x - radius - 4 - boxWidth;
      if (x < 4) x = Math.max(4, Math.min(width - boxWidth - 4, point.x - boxWidth / 2));
      const y = Math.max(boxHeight / 2 + 4, Math.min(height - boxHeight / 2 - 4, point.y));
      ctx.fillStyle = currentPalette.backdrop;
      ctx.beginPath();
      ctx.roundRect(x, y - boxHeight / 2, boxWidth, boxHeight, 5);
      ctx.fill();
      ctx.fillStyle = currentPalette.label;
      ctx.fillText(node.label, x + 4, y);
      labelBoxes.push({ x, y: y - boxHeight / 2, width: boxWidth, height: boxHeight });
    };
    for (const neighborId of neighborIds) drawNode(neighborId, false);
    drawNode(anchor, true);
  };
  const scheduleOverlay = () => {
    if (!overlayHighlight || overlayRaf || disposed) return;
    overlayRaf = requestAnimationFrame(drawOverlay);
  };
  const applyAnchor = (anchor) => {
    if (disposed || !sigma) return;
    const nextNodes = new Set();
    const nextEdges = new Set();
    if (anchor && graph.hasNode(anchor)) {
      nextNodes.add(anchor);
      for (const neighbor of neighbors.get(anchor) || []) nextNodes.add(neighbor);
      for (const edgeId of edgesByNode.get(anchor) || []) nextEdges.add(edgeId);
    }
    const clearNodes = [...highlightedNodes].filter((key) => !nextNodes.has(key));
    const setNodes = [...nextNodes].filter((key) => !highlightedNodes.has(key));
    const clearEdges = [...highlightedEdges].filter((key) => !nextEdges.has(key));
    const setEdges = [...nextEdges].filter((key) => !highlightedEdges.has(key));
    if (clearNodes.length) sigma.setNodesState(clearNodes, { isHighlighted: false });
    if (setNodes.length) sigma.setNodesState(setNodes, { isHighlighted: true });
    if (clearEdges.length) sigma.setEdgesState(clearEdges, { isHighlighted: false });
    if (setEdges.length) sigma.setEdgesState(setEdges, { isHighlighted: true });
    highlightedNodes = nextNodes;
    highlightedEdges = nextEdges;
  };
  const onCameraUpdated = (state) => {
    if (disposed) return;
    cameraRatio = state?.ratio ?? camera.ratio ?? cameraRatio;
    if (overlayHighlight && (hovered || selected)) scheduleOverlay();
    callbacks.onCamera?.({ x: camera.x, y: camera.y, ratio: camera.ratio, angle: camera.angle });
  };
  camera.on("updated", onCameraUpdated);

  const onEnterNode = ({ node }) => {
    hovered = node;
    callbacks.onHover?.(node);
    if (overlayHighlight) scheduleOverlay();
    else applyAnchor(node);
  };
  const onLeaveNode = () => {
    hovered = null;
    callbacks.onHover?.(null);
    if (overlayHighlight) scheduleOverlay();
    else applyAnchor(selected);
  };
  const onClickNode = ({ node }) => callbacks.onSelect?.(node);
  const onDoubleClickNode = ({ node }) => callbacks.onFocus?.(node);
  const onClickStage = () => callbacks.onSelect?.(null);
  sigma.on("enterNode", onEnterNode);
  sigma.on("leaveNode", onLeaveNode);
  sigma.on("clickNode", onClickNode);
  sigma.on("doubleClickNode", onDoubleClickNode);
  sigma.on("clickStage", onClickStage);
  sigma.on("webglContextLost", () => callbacks.onError?.(new Error("webgl_context_lost")));
  if (overlay) {
    overlay.className = "graph-highlight-overlay";
    overlay.setAttribute("aria-hidden", "true");
    container.appendChild(overlay);
  }
  // For large graphs Sigma's own hover pipeline rebuilds too much state for
  // every pointer crossing. Keep drag/wheel/click untouched, block only the
  // hover-only pointer moves (no button pressed), and resolve hover ourselves
  // on a small throttle against live node coordinates.
  let hoverCheckedAt = 0;
  let mouseDrag = null;
  const onPointerDownCapture = (event) => {
    if (!overlayHighlight || disposed || event.pointerType !== "mouse" || event.button !== 0) return;
    if (!(event.target instanceof Node) || !container.contains(event.target)) return;
    const rect = container.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientY < rect.top ||
      event.clientX > rect.right ||
      event.clientY > rect.bottom
    ) return;
    mouseDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      camera: sigma.getCamera().getState(),
      moved: false
    };
  };
  const onPointerUpCapture = (event) => {
    if (mouseDrag && event.pointerId === mouseDrag.pointerId) mouseDrag = null;
  };
  const onPointerMoveCapture = (event) => {
    if (!overlayHighlight || disposed) return;
    if (mouseDrag && event.pointerId === mouseDrag.pointerId && event.buttons !== 0) {
      event.stopImmediatePropagation();
      const dx = event.clientX - mouseDrag.startX;
      const dy = event.clientY - mouseDrag.startY;
      if (!mouseDrag.moved && Math.hypot(dx, dy) > 3) mouseDrag.moved = true;
      if (!mouseDrag.moved) return;
      // Pan directly instead of letting Sigma enter its panning state, which
      // would dirty graph state and re-run reducers for the whole large graph.
      event.preventDefault();
      const ratio = sigma.getGraphToViewportRatio() || 1;
      sigma.getCamera().setState({
        x: mouseDrag.camera.x - dx / ratio,
        y: mouseDrag.camera.y - dy / ratio,
        ratio: mouseDrag.camera.ratio,
        angle: mouseDrag.camera.angle || 0
      });
      scheduleOverlay();
      return;
    }
    if (event.buttons !== 0) return;
    const rect = container.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
    event.stopImmediatePropagation();
    const now = performance.now();
    if (now - hoverCheckedAt < 50) return;
    hoverCheckedAt = now;
    let graphCoords;
    try {
      graphCoords = sigma.viewportToGraph({ x, y });
    } catch {
      return;
    }
    const ratio = sigma.getGraphToViewportRatio() || 1;
    const threshold = 13 / ratio;
    let best = null;
    let bestDistance = threshold * threshold;
    graph.forEachNode((key, attrs) => {
      const dx = attrs.x - graphCoords.x;
      const dy = attrs.y - graphCoords.y;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = key;
      }
    });
    if (best !== hovered) {
      hovered = best;
      callbacks.onHover?.(best);
      scheduleOverlay();
    }
  };
  const onPointerLeave = () => {
    if (!overlayHighlight || disposed || !hovered) return;
    hovered = null;
    callbacks.onHover?.(null);
    scheduleOverlay();
  };
  if (overlayHighlight) {
    document.addEventListener("pointerdown", onPointerDownCapture, true);
    document.addEventListener("pointerup", onPointerUpCapture, true);
    document.addEventListener("pointercancel", onPointerUpCapture, true);
    document.addEventListener("pointermove", onPointerMoveCapture, true);
    container.addEventListener("pointerleave", onPointerLeave);
  }

  camera.setState({ ...HOME_CAMERA });
  requestAnimationFrame(() => {
    if (!disposed) {
      callbacks.onReady?.();
    }
  });

  return {
    mode: "sigma",
    getCameraState() {
      const state = camera.getState();
      return { x: state.x, y: state.y, ratio: state.ratio, angle: state.angle };
    },
    setCameraState(state, { animate = false } = {}) {
      const next = {
        x: Number.isFinite(state?.x) ? state.x : HOME_CAMERA.x,
        y: Number.isFinite(state?.y) ? state.y : HOME_CAMERA.y,
        ratio: clamp(Number(state?.ratio) || HOME_CAMERA.ratio, 0.18, 8)
      };
      if (animate) void camera.animate(next, { duration: 220 });
      else camera.setState(next);
    },
    zoomBy(factor) {
      const next = clamp(camera.ratio / factor, 0.18, 8);
      void camera.animate({ ratio: next }, { duration: 180 });
    },
    fit() {
      void camera.animate({ ...HOME_CAMERA, ratio: 1 }, { duration: 220 });
    },
    reset() {
      void camera.animate({ ...HOME_CAMERA, ratio: 1 }, { duration: 220 });
    },
    focusNode(nodeId) {
      const node = graph.hasNode(nodeId) ? graph.getNodeAttributes(nodeId) : null;
      if (!node) return;
      void camera.animate(
        { x: node.x, y: node.y, ratio: clamp(Math.min(camera.ratio, 0.86), 0.18, 8) },
        { duration: 240 }
      );
    },
    setSelected(nodeId) {
      selected = nodeId || null;
      if (overlayHighlight) scheduleOverlay();
      else if (!hovered) applyAnchor(selected);
    },
    setHovered(nodeId) {
      hovered = nodeId || null;
      if (overlayHighlight) scheduleOverlay();
      else applyAnchor(hovered || selected);
    },
    updatePositions(nextPositions) {
      if (disposed) return;
      graph.updateEachNodeAttributes(
        (key, attrs) => {
          const next = nextPositions.get(key);
          return next ? { ...attrs, x: next.x, y: next.y } : attrs;
        },
        { attributes: ["x", "y"] }
      );
    },
    applyTheme(nextPalette) {
      currentPalette = nextPalette;
      graph.updateEachNodeAttributes((key, attrs) => {
        const node = nodeById.get(key);
        return node ? { ...attrs, color: nodeColor(node, currentPalette) } : attrs;
      });
      sigma.refresh();
      scheduleOverlay();
    },
    resize() {
      if (!disposed) {
        sigma.resize();
        scheduleOverlay();
      }
    },
    getDisplayedLabelCount() {
      try {
        return sigma.getNodeDisplayedLabels().size;
      } catch {
        return 0;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (overlayRaf) cancelAnimationFrame(overlayRaf);
      if (overlayHighlight) {
        document.removeEventListener("pointerdown", onPointerDownCapture, true);
        document.removeEventListener("pointerup", onPointerUpCapture, true);
        document.removeEventListener("pointercancel", onPointerUpCapture, true);
        document.removeEventListener("pointermove", onPointerMoveCapture, true);
        container.removeEventListener("pointerleave", onPointerLeave);
      }
      camera.off("updated", onCameraUpdated);
      sigma.off("enterNode", onEnterNode);
      sigma.off("leaveNode", onLeaveNode);
      sigma.off("clickNode", onClickNode);
      sigma.off("doubleClickNode", onDoubleClickNode);
      sigma.off("clickStage", onClickStage);
      sigma.kill();
      sigma = null;
      container.replaceChildren();
    }
  };
}
