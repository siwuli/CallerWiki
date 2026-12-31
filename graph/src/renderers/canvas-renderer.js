import { edgeColor, nodeColor } from "../theme.js";

const HOME_CAMERA = Object.freeze({ x: 0.5, y: 0.5, ratio: 1 });
const MIN_RATIO = 0.18;
const MAX_RATIO = 8;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function radiusFor(node, compact) {
  const base = node.kind === "source" ? 4.3 : 5;
  const degreeBoost = Math.min(5.5, Math.sqrt(Math.max(0, node.degree || 0)) * (compact ? 1.15 : 1.55));
  return base + degreeBoost;
}

export function createCanvasRenderer(options) {
  const { container, nodes, edges, positions, palette, callbacks } = options;
  const canvas = document.createElement("canvas");
  canvas.className = "graph-canvas-element";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Canvas 图谱，${nodes.length} 个节点，${edges.length} 条关系`);
  container.replaceChildren(canvas);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas_unavailable");

  let currentPositions = positions;
  let currentPalette = palette;
  let hovered = null;
  let selected = null;
  let disposed = false;
  let drawRaf = 0;
  let camera = { ...HOME_CAMERA };
  let cameraAnim = 0;
  let pointerGesture = null;
  let lastClick = null;
  let lastLabelCount = 0;
  let cssWidth = 1;
  let cssHeight = 1;
  let dpr = 1;

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const neighbors = new Map();
  const edgeEnds = new Map();
  const edgeById = new Map(edges.map((edge) => [edge.id, edge]));
  for (const edge of edges) {
    for (const [anchor, other] of [
      [edge.source, edge.target],
      [edge.target, edge.source]
    ]) {
      if (anchor === other) continue;
      const set = neighbors.get(anchor) ?? new Set();
      set.add(other);
      neighbors.set(anchor, set);
    }
    edgeEnds.set(edge.id, { source: edge.source, target: edge.target });
  }
  const drawOrder = [...nodes].sort((left, right) => (left.degree || 0) - (right.degree || 0) || left.id.localeCompare(right.id));
  const labelOrder = [...nodes].sort((left, right) => (right.degree || 0) - (left.degree || 0));
  const compact = nodes.length > 1000;
  const pointerMap = new Map();

  function baseScale() {
    return Math.min(cssWidth, cssHeight) * 0.8;
  }

  function worldToScreen(x, y) {
    const scale = baseScale() / camera.ratio;
    return { x: (x - camera.x) * scale + cssWidth / 2, y: (y - camera.y) * scale + cssHeight / 2 };
  }

  function hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (let index = drawOrder.length - 1; index >= 0; index -= 1) {
      const node = drawOrder[index];
      const position = currentPositions.get(node.id) ?? { x: 0.5, y: 0.5 };
      const point = worldToScreen(position.x, position.y);
      const radius = radiusFor(node, compact) + 5;
      const dx = point.x - x;
      const dy = point.y - y;
      if (dx * dx + dy * dy <= radius * radius) return node.id;
    }
    return null;
  }

  function isNeighbor(anchor, key) {
    return Boolean(anchor) && (anchor === key || neighbors.get(anchor)?.has(key));
  }

  function drawLabel(entry, color, background, boxes) {
    const text = entry.node.label;
    context.font = '12px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    const metrics = context.measureText(text);
    const width = metrics.width + 8;
    const height = 18;
    let x = entry.point.x + entry.radius + 4;
    if (x + width > cssWidth - 4) x = entry.point.x - entry.radius - 4 - width;
    if (x < 4) x = clamp(entry.point.x - width / 2, 4, Math.max(4, cssWidth - width - 4));
    const y = clamp(entry.point.y, height / 2 + 4, Math.max(height / 2 + 4, cssHeight - height / 2 - 4));
    const box = { x, y: y - height / 2, width, height };
    for (const existing of boxes) {
      if (
        box.x < existing.x + existing.width &&
        box.x + box.width > existing.x &&
        box.y < existing.y + existing.height &&
        box.y + box.height > existing.y
      ) {
        return false;
      }
    }
    boxes.push(box);
    context.fillStyle = background;
    context.beginPath();
    context.roundRect(box.x, box.y, box.width, box.height, 5);
    context.fill();
    context.fillStyle = color;
    context.textBaseline = "middle";
    context.fillText(text, x + 4, y);
    return true;
  }

  function draw() {
    drawRaf = 0;
    if (disposed) return;
    const rect = canvas.getBoundingClientRect();
    cssWidth = Math.max(1, Math.round(rect.width));
    cssHeight = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetWidth = Math.round(cssWidth * dpr);
    const targetHeight = Math.round(cssHeight * dpr);
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, cssWidth, cssHeight);

    const anchor = hovered || selected;
    const hideEdges = camera.ratio > 1.7 && edges.length > 150 && !anchor;
    context.lineCap = "round";
    if (!hideEdges) {
      for (const edge of edges) {
        const edgeData = edgeEnds.get(edge.id);
        if (!edgeData) continue;
        const active = anchor ? edgeData.source === anchor || edgeData.target === anchor : false;
        if (anchor && !active) continue;
        const source = currentPositions.get(edgeData.source);
        const target = currentPositions.get(edgeData.target);
        if (!source || !target) continue;
        const from = worldToScreen(source.x, source.y);
        const to = worldToScreen(target.x, target.y);
        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
        context.strokeStyle = active ? currentPalette.edgeStrong : edgeColor(edge, currentPalette);
        context.globalAlpha = edge.kind === "evidence" ? 0.5 : 0.72;
        context.lineWidth = active ? 1.6 : edge.kind === "evidence" ? 0.75 : 1;
        context.setLineDash(edge.kind === "evidence" ? [3, 3] : []);
        context.stroke();
      }
      context.setLineDash([]);
      context.globalAlpha = 1;
    }

    const visibleNodes = [];
    for (const node of drawOrder) {
      const position = currentPositions.get(node.id) ?? { x: 0.5, y: 0.5 };
      const point = worldToScreen(position.x, position.y);
      const margin = 24;
      if (point.x < -margin || point.y < -margin || point.x > cssWidth + margin || point.y > cssHeight + margin) {
        continue;
      }
      const highlighted = isNeighbor(hovered, node.id);
      const selectedOrNeighbor = isNeighbor(selected, node.id);
      let radius = radiusFor(node, compact);
      if (hovered && !highlighted) radius *= 0.8;
      if (node.id === hovered) radius += 1.5;
      if (node.id === selected) radius += 2;
      const isDim = Boolean(hovered) && !highlighted;
      context.globalAlpha = isDim ? 0.22 : 1;
      context.beginPath();
      context.arc(point.x, point.y, radius, 0, Math.PI * 2);
      context.fillStyle = isDim ? currentPalette.muted : nodeColor(node, currentPalette);
      context.fill();
      if (node.id === selected) {
        context.globalAlpha = 1;
        context.lineWidth = 2.2;
        context.strokeStyle = currentPalette.selection;
        context.stroke();
      } else if (node.id === hovered) {
        context.globalAlpha = 1;
        context.lineWidth = 1.5;
        context.strokeStyle = currentPalette.label;
        context.stroke();
      }
      visibleNodes.push({ node, point, radius, highlighted, selectedOrNeighbor });
    }
    context.globalAlpha = 1;

    const boxes = [];
    lastLabelCount = 0;
    const smallViewport = window.matchMedia("(max-width: 760px)").matches;
    const labelsByZoom = camera.ratio <= (smallViewport ? 0.62 : 0.82) || (!smallViewport && nodes.length <= 34);
    const labelsSources = camera.ratio <= 0.55;
    const addForced = (entry) => {
      if (lastLabelCount >= 90) return;
      if (drawLabel(entry, currentPalette.label, currentPalette.backdrop, boxes)) {
        lastLabelCount += 1;
      }
    };
    const forced = visibleNodes.filter(
      (entry) => entry.highlighted || entry.selectedOrNeighbor
    );
    forced.sort((left, right) => Number(right.node.id === selected) - Number(left.node.id === selected));
    for (const entry of forced) addForced(entry);
    if (labelsByZoom) {
      const visibleById = new Map(visibleNodes.map((entry) => [entry.node.id, entry]));
      for (const node of labelOrder) {
        if (lastLabelCount >= 80) break;
        if (forced.some((entry) => entry.node.id === node.id)) continue;
        const entry = visibleById.get(node.id);
        if (entry && (entry.node.kind !== "source" || labelsSources)) addForced(entry);
      }
    }
    canvas.setAttribute("aria-label", `Canvas 图谱，${nodes.length} 个节点，${edges.length} 条关系`);
  }

  function scheduleDraw() {
    if (!drawRaf && !disposed) drawRaf = requestAnimationFrame(draw);
  }

  function emitCamera() {
    callbacks.onCamera?.({ ...camera });
  }

  function setCamera(next) {
    camera = {
      x: clamp(Number.isFinite(next.x) ? next.x : HOME_CAMERA.x, -0.5, 1.5),
      y: clamp(Number.isFinite(next.y) ? next.y : HOME_CAMERA.y, -0.5, 1.5),
      ratio: clamp(Number(next.ratio) || HOME_CAMERA.ratio, MIN_RATIO, MAX_RATIO)
    };
    emitCamera();
    scheduleDraw();
  }

  function animateCamera(target, duration = 210) {
    if (cameraAnim) cancelAnimationFrame(cameraAnim);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || duration <= 0) {
      setCamera({ ...camera, ...target });
      return;
    }
    const start = { ...camera };
    const started = performance.now();
    const step = (now) => {
      const t = clamp((now - started) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      camera = {
        x: start.x + ((target.x ?? start.x) - start.x) * eased,
        y: start.y + ((target.y ?? start.y) - start.y) * eased,
        ratio: start.ratio + ((target.ratio ?? start.ratio) - start.ratio) * eased
      };
      emitCamera();
      scheduleDraw();
      if (t < 1) cameraAnim = requestAnimationFrame(step);
      else cameraAnim = 0;
    };
    cameraAnim = requestAnimationFrame(step);
  }

  function zoomAt(factor, x, y) {
    if (cameraAnim) {
      cancelAnimationFrame(cameraAnim);
      cameraAnim = 0;
    }
    const scale = baseScale();
    const newRatio = clamp(camera.ratio / factor, MIN_RATIO, MAX_RATIO);
    const worldX = (x - cssWidth / 2) * camera.ratio / scale + camera.x;
    const worldY = (y - cssHeight / 2) * camera.ratio / scale + camera.y;
    setCamera({
      x: worldX - (x - cssWidth / 2) * newRatio / scale,
      y: worldY - (y - cssHeight / 2) * newRatio / scale,
      ratio: newRatio
    });
  }

  function updateHover(clientX, clientY) {
    const next = hitTest(clientX, clientY);
    if (next !== hovered) {
      hovered = next;
      callbacks.onHover?.(next);
      scheduleDraw();
    }
  }

  function pointerPair() {
    const entries = [...pointerMap.values()];
    if (entries.length < 2) return null;
    const [a, b] = entries;
    const rect = canvas.getBoundingClientRect();
    const ax = a.x - rect.left;
    const ay = a.y - rect.top;
    const bx = b.x - rect.left;
    const by = b.y - rect.top;
    return {
      distance: Math.max(1, Math.hypot(bx - ax, by - ay)),
      centerX: (ax + bx) / 2,
      centerY: (ay + by) / 2
    };
  }

  function beginSingleGesture(pointer, pointerType) {
    const rect = canvas.getBoundingClientRect();
    const downNode = hitTest(pointer.x, pointer.y);
    pointerGesture = {
      mode: "pan",
      pointerId: pointer.id,
      pointerType,
      startCamera: { ...camera },
      startX: pointer.x,
      startY: pointer.y,
      moved: false,
      downNode,
      rectLeft: rect.left,
      rectTop: rect.top
    };
  }

  function onPointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can be unavailable in synthetic environments.
    }
    if (cameraAnim) {
      cancelAnimationFrame(cameraAnim);
      cameraAnim = 0;
    }
    const pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    pointerMap.set(event.pointerId, pointer);
    if (pointerMap.size === 2) {
      const pair = pointerPair();
      pointerGesture = {
        mode: "pinch",
        startCamera: { ...camera },
        startDistance: pair.distance,
        startCenterX: pair.centerX,
        startCenterY: pair.centerY
      };
    } else if (pointerMap.size === 1) {
      beginSingleGesture(pointer, event.pointerType);
    }
  }

  function onPointerMove(event) {
    const pointer = pointerMap.get(event.pointerId);
    if (!pointer) {
      if (event.pointerType === "mouse") updateHover(event.clientX, event.clientY);
      return;
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (pointerMap.size >= 2 && pointerGesture?.mode === "pinch") {
      const pair = pointerPair();
      const scale = baseScale();
      const factor = pair.distance / pointerGesture.startDistance;
      const start = pointerGesture.startCamera;
      const ratio = clamp(start.ratio / factor, MIN_RATIO, MAX_RATIO);
      const worldX = (pointerGesture.startCenterX - cssWidth / 2) * start.ratio / scale + start.x;
      const worldY = (pointerGesture.startCenterY - cssHeight / 2) * start.ratio / scale + start.y;
      setCamera({
        x: worldX - (pair.centerX - cssWidth / 2) * ratio / scale,
        y: worldY - (pair.centerY - cssHeight / 2) * ratio / scale,
        ratio
      });
      return;
    }
    if (pointerGesture?.mode === "pan" && pointerGesture.pointerId === event.pointerId) {
      const dx = event.clientX - pointerGesture.startX;
      const dy = event.clientY - pointerGesture.startY;
      if (!pointerGesture.moved && Math.hypot(dx, dy) > 4) {
        pointerGesture.moved = true;
        hovered = null;
        callbacks.onHover?.(null);
      }
      if (pointerGesture.moved) {
        const scale = baseScale();
        const dxWorld = dx * pointerGesture.startCamera.ratio / scale;
        const dyWorld = dy * pointerGesture.startCamera.ratio / scale;
        setCamera({
          x: pointerGesture.startCamera.x - dxWorld,
          y: pointerGesture.startCamera.y - dyWorld,
          ratio: pointerGesture.startCamera.ratio
        });
      }
    }
  }

  function finishPointer(event, cancelled = false) {
    const pointer = pointerMap.get(event.pointerId);
    pointerMap.delete(event.pointerId);
    if (pointerGesture?.mode === "pan" && pointerGesture.pointerId === event.pointerId) {
      const gesture = pointerGesture;
      pointerGesture = null;
      hovered = null;
      if (!cancelled && !gesture.moved) {
        const nodeId = gesture.downNode;
        if (nodeId) {
          const now = performance.now();
          callbacks.onSelect?.(nodeId);
          if (lastClick?.nodeId === nodeId && now - lastClick.time < 340) {
            lastClick = null;
            callbacks.onFocus?.(nodeId);
          } else {
            lastClick = { nodeId, time: now };
          }
        } else {
          callbacks.onSelect?.(null);
        }
        scheduleDraw();
      }
    }
    if (pointerMap.size === 1 && pointerGesture?.mode === "pinch") {
      const remaining = [...pointerMap.values()][0];
      beginSingleGesture(remaining, remaining.id === event.pointerId ? "touch" : "touch");
    } else if (pointerMap.size === 0) {
      pointerGesture = null;
    }
  }

  function onPointerUp(event) {
    finishPointer(event, false);
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture was never acquired.
    }
  }

  function onPointerCancel(event) {
    finishPointer(event, true);
  }

  function onPointerLeave(event) {
    if (event.pointerType === "mouse" && pointerMap.size === 0) {
      hovered = null;
      callbacks.onHover?.(null);
      scheduleDraw();
    }
  }

  function onWheel(event) {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const delta = event.deltaMode === 1 ? event.deltaY * 18 : event.deltaY;
    const factor = clamp(Math.exp(-delta * 0.0014), 0.6, 1.6);
    zoomAt(factor, event.clientX - rect.left, event.clientY - rect.top);
  }

  function onKeyDown(event) {
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      animateCamera({ ratio: clamp(camera.ratio / 1.25, MIN_RATIO, MAX_RATIO) }, 150);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      animateCamera({ ratio: clamp(camera.ratio / 0.8, MIN_RATIO, MAX_RATIO) }, 150);
    } else if (event.key === "0" || event.key === "Home") {
      event.preventDefault();
      animateCamera({ ...HOME_CAMERA });
    } else if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      const scale = baseScale();
      const step = 40 * camera.ratio / scale;
      const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      animateCamera({ x: camera.x + dx, y: camera.y + dy }, 120);
    } else if (event.key === "Escape") {
      callbacks.onSelect?.(null);
    }
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  // A real WebGL-disabled browser may have zero-size layout at first paint;
  // schedule once the element is measurable.
  requestAnimationFrame(() => {
    if (!disposed) {
      scheduleDraw();
      callbacks.onReady?.();
    }
  });

  return {
    mode: "canvas",
    getCameraState() {
      return { ...camera, angle: 0 };
    },
    setCameraState(state) {
      setCamera(state);
    },
    zoomBy(factor) {
      animateCamera({ ratio: clamp(camera.ratio / factor, MIN_RATIO, MAX_RATIO) }, 160);
    },
    fit() {
      animateCamera({ ...HOME_CAMERA });
    },
    reset() {
      animateCamera({ ...HOME_CAMERA });
    },
    focusNode(nodeId) {
      const position = currentPositions.get(nodeId);
      if (!position) return;
      animateCamera({ x: position.x, y: position.y, ratio: clamp(Math.min(camera.ratio, 0.86), MIN_RATIO, MAX_RATIO) }, 220);
    },
    setSelected(nodeId) {
      selected = nodeId || null;
      scheduleDraw();
    },
    setHovered(nodeId) {
      hovered = nodeId || null;
      scheduleDraw();
    },
    updatePositions(nextPositions) {
      currentPositions = nextPositions;
      scheduleDraw();
    },
    applyTheme(nextPalette) {
      currentPalette = nextPalette;
      scheduleDraw();
    },
    resize() {
      scheduleDraw();
    },
    getDisplayedLabelCount() {
      return lastLabelCount;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (drawRaf) cancelAnimationFrame(drawRaf);
      if (cameraAnim) cancelAnimationFrame(cameraAnim);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.remove();
      currentPositions = new Map();
    }
  };
}
