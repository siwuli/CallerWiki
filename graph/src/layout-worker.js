import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";

let activeJob = null;

function spiralPosition(index, total) {
  const angle = index * 2.399963229728653;
  const radius = total <= 1 ? 0 : Math.sqrt((index + 1) / total) * 0.46;
  return [0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius];
}

function settingsFor(order) {
  const inferred = forceAtlas2.inferSettings(order);
  return {
    ...inferred,
    // Barnes-Hut is an explicit requirement of the graph layout, not only an
    // automatic threshold. It keeps repulsion near O(n log n) for large views.
    barnesHutOptimize: true,
    barnesHutTheta: 0.5,
    adjustSizes: false,
    linLogMode: false,
    outboundAttractionDistribution: false,
    strongGravityMode: true
  };
}

function iterationsFor(order) {
  if (order <= 200) return 80;
  if (order <= 1000) return 56;
  if (order <= 5000) return 36;
  return 24;
}

function batchSizeFor(order) {
  if (order > 2500) return 1;
  if (order > 800) return 2;
  if (order > 200) return 4;
  return 6;
}

function collectPositions(graph, order) {
  const positions = new Float32Array(order * 2);
  for (let index = 0; index < order; index += 1) {
    const attrs = graph.getNodeAttributes(`n${index}`);
    positions[index * 2] = attrs.x;
    positions[index * 2 + 1] = attrs.y;
  }
  return positions;
}

function runJob(job) {
  if (activeJob !== job || job.cancelled) return;
  const started = performance.now();
  try {
    const iterations = Math.min(job.batchSize, job.maxIterations - job.iteration);
    if (iterations > 0) {
      forceAtlas2.assign(job.graph, { iterations, settings: job.settings });
      job.iteration += iterations;
    }
    const positions = collectPositions(job.graph, job.ids.length);
    const durationMs = Math.round((performance.now() - started) * 10) / 10;
    if (activeJob !== job || job.cancelled) return;
    const done = job.iteration >= job.maxIterations;
    const message = {
      type: done ? "done" : "positions",
      jobId: job.jobId,
      engine: "ForceAtlas2",
      iteration: job.iteration,
      totalIterations: job.maxIterations,
      batchDurationMs: durationMs,
      positions: positions.buffer
    };
    self.postMessage(message, [positions.buffer]);
    if (done) {
      activeJob = null;
      return;
    }
    // Yield between batches so cancel/stop messages can be observed promptly.
    setTimeout(() => runJob(job), 0);
  } catch (error) {
    if (activeJob === job && !job.cancelled) {
      self.postMessage({
        type: "layout-error",
        jobId: job.jobId,
        message: error instanceof Error ? error.message.slice(0, 160) : "layout_failed"
      });
    }
    if (activeJob === job) activeJob = null;
  }
}

self.onmessage = (event) => {
  const message = event.data;
  if (!message || typeof message !== "object") return;
  if (message.type === "cancel" || message.type === "stop") {
    if (activeJob && (message.type === "stop" || activeJob.jobId === message.jobId)) {
      activeJob.cancelled = true;
      activeJob = null;
    }
    return;
  }
  if (message.type !== "start" || !message.job) return;
  if (activeJob) activeJob.cancelled = true;

  const { jobId, nodes, edges, initialPositions } = message.job;
  const graph = new Graph({ type: "undirected", multi: true, allowSelfLoops: false });
  const ids = new Array(nodes.length);
  const order = nodes.length;
  for (let index = 0; index < nodes.length; index += 1) {
    const id = String(nodes[index]);
    ids[index] = id;
    let x;
    let y;
    if (initialPositions && initialPositions.length === nodes.length * 2) {
      x = initialPositions[index * 2];
      y = initialPositions[index * 2 + 1];
    } else {
      [x, y] = spiralPosition(index, order);
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      [x, y] = spiralPosition(index, order);
    }
    graph.addNode(`n${index}`, { x, y });
  }
  for (const [source, target] of edges) {
    if (!Number.isInteger(source) || !Number.isInteger(target)) continue;
    if (source < 0 || target < 0 || source >= order || target >= order || source === target) continue;
    try {
      graph.addEdge(`n${source}`, `n${target}`);
    } catch {
      // A duplicate edge cannot add useful repulsion/attraction.
    }
  }
  const maxIterations = iterationsFor(order);
  const job = {
    jobId,
    graph,
    ids,
    iteration: 0,
    maxIterations,
    batchSize: batchSizeFor(order),
    settings: settingsFor(order),
    cancelled: false
  };
  activeJob = job;
  // Let the start message finish before the first synchronous batch begins.
  setTimeout(() => runJob(job), 0);
};
