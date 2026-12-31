const MAX_RATIO = 8;
const MIN_RATIO = 0.18;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createLayoutController(callbacks) {
  let worker = null;
  let jobId = 0;
  let activeJob = 0;
  let raf = 0;
  let pending = null;
  let state = "idle";
  let meta = { progress: 0, batches: 0, batchDurationMs: 0, totalIterations: 0, engine: "forceatlas2", barnesHut: true };

  function cancelRaf() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    pending = null;
  }

  function terminate(messageJobId, keepPending = false) {
    if (worker) {
      try {
        worker.postMessage({ type: "cancel", jobId: messageJobId });
      } catch {
        // The worker may already be gone.
      }
      worker.terminate();
      worker = null;
    }
    if (!keepPending) cancelRaf();
  }

  function setState(next) {
    state = next;
    callbacks.onState?.(next);
  }

  function flush() {
    raf = 0;
    if (!pending) return;
    const current = pending;
    pending = null;
    callbacks.onPositions(current.ids, current.positions, current.meta);
  }

  return {
    getState() {
      return { state, meta: { ...meta } };
    },
    start(payload) {
      this.cancel();
      if (typeof Worker === "undefined") {
        setState("unavailable");
        callbacks.onUnavailable?.();
        return false;
      }
      jobId += 1;
      activeJob = jobId;
      meta = {
        progress: 0,
        batches: 0,
        batchDurationMs: 0,
        totalIterations: payload.maxIterationsHint || 0,
        engine: "forceatlas2",
        barnesHut: true
      };
      setState("running");
      try {
        worker = new Worker("/assets/graph-worker.js");
      } catch {
        setState("unavailable");
        callbacks.onUnavailable?.();
        return false;
      }
      const currentWorker = worker;
      currentWorker.onmessage = (event) => {
        if (activeJob !== jobId || worker !== currentWorker) return;
        const message = event.data;
        if (!message || typeof message !== "object" || message.jobId !== jobId) return;
        if (message.type === "layout-error") {
          terminate(jobId);
          setState("failed");
          callbacks.onError?.(new Error(message.message || "layout_failed"));
          return;
        }
        if (message.type === "positions" || message.type === "done") {
          const positions = new Float32Array(message.positions);
          meta.progress = message.totalIterations > 0 ? clamp(message.iteration / message.totalIterations, 0, 1) : 1;
          meta.batches += 1;
          meta.batchDurationMs = message.batchDurationMs || 0;
          meta.totalIterations = message.totalIterations || meta.totalIterations;
          pending = {
            ids: payload.ids,
            positions,
            meta: { ...meta, done: message.type === "done", iteration: message.iteration }
          };
          if (!raf) raf = requestAnimationFrame(flush);
          callbacks.onProgress?.({ ...meta, done: message.type === "done" });
          if (message.type === "done") {
            // A finished layout must not leave an idle worker alive.
            const finalPending = pending;
            terminate(jobId, true);
            activeJob = 0;
            if (raf) {
              cancelAnimationFrame(raf);
              raf = 0;
            }
            pending = finalPending;
            if (pending) flush();
            setState("done");
            callbacks.onDone?.({ ...meta });
          }
        }
      };
      currentWorker.onerror = () => {
        if (worker !== currentWorker) return;
        terminate(jobId);
        setState("failed");
        callbacks.onError?.(new Error("layout_worker_error"));
      };
      try {
        const nodes = payload.nodes;
        const edges = payload.edges;
        const positions = payload.positions ? new Float32Array(payload.positions) : null;
        currentWorker.postMessage(
          {
            type: "start",
            job: {
              jobId,
              nodes,
              edges,
              initialPositions: positions ? positions.buffer : null,
              maxIterationsHint: payload.maxIterationsHint || 0
            }
          },
          positions ? [positions.buffer] : []
        );
      } catch {
        terminate(jobId);
        setState("failed");
        callbacks.onError?.(new Error("layout_worker_post_failed"));
        return false;
      }
      return true;
    },
    cancel() {
      if (activeJob) {
        terminate(activeJob);
        activeJob = 0;
      }
      cancelRaf();
      if (state === "running") setState("cancelled");
    },
    dispose() {
      terminate(activeJob || jobId);
      activeJob = 0;
      setState("idle");
    }
  };
}

export const LAYOUT_LIMITS = Object.freeze({ minRatio: MIN_RATIO, maxRatio: MAX_RATIO });
