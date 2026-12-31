/**
 * Local-only graph QA server. It builds synthetic fixtures, starts the real
 * demo HTTP server on loopback, prints one JSON line, and stays alive until
 * terminated. It never reads production data, credentials, or external URLs.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startP1HttpServer } from "../src/http-p1.ts";
import { FIXTURE_VAULT, approveCleanCandidates, createTestContext, principal, seedAndCompile } from "../tests/helpers.ts";

const args = process.argv.slice(2);
const flag = (name: string, fallback = ""): string => {
  const index = args.indexOf(name);
  return index >= 0 ? (args[index + 1] ?? fallback) : fallback;
};
const syntheticNodes = Number(flag("--synthetic-nodes", "0"));
const syntheticEdges = Number(flag("--synthetic-edges", "0"));
const mode = flag("--fixture", "demo");
const reuse = args.includes("--reuse");
const dataDir = path.resolve(flag("--data", fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-graph-qa-"))));
if (flag("--reset", "") === "1") {
  fs.rmSync(dataDir, { recursive: true, force: true });
}
fs.mkdirSync(dataDir, { recursive: true });

function writeSyntheticVault(root: string, nodeCount: number, edgeCount: number): void {
  fs.mkdirSync(path.join(root, "notes"), { recursive: true });
  const links = Array.from({ length: nodeCount }, () => [] as number[]);
  const seen = Array.from({ length: nodeCount }, () => new Set<number>());
  for (let edge = 0; edge < edgeCount; edge += 1) {
    const source = edge % nodeCount;
    let offset = 1 + Math.floor(edge / nodeCount);
    let target = (source + offset) % nodeCount;
    let guard = 0;
    while ((target === source || seen[source]!.has(target)) && guard < nodeCount) {
      offset += 1;
      target = (source + offset) % nodeCount;
      guard += 1;
    }
    if (target === source || seen[source]!.has(target)) continue;
    seen[source]!.add(target);
    links[source]!.push(target);
  }
  const types = ["note", "manual", "reference", "meeting"];
  for (let index = 0; index < nodeCount; index += 1) {
    const cluster = String(index % Math.max(1, Math.min(24, Math.ceil(Math.sqrt(nodeCount))))).padStart(2, "0");
    fs.mkdirSync(path.join(root, "notes", `cluster-${cluster}`), { recursive: true });
    const body = links[index]!.map((target) => `[[doc-syn-${target}]]`).join(" ");
    const raw = [
      "---",
      `id: doc-syn-${index}`,
      `title: 合成节点 ${index}`,
      `type: ${types[index % types.length]}`,
      "access: [team:alpha, team:beta, team:gamma]",
      "appliesTo:",
      "  product: synthetic",
      "tags: [synthetic, qa]",
      "---",
      "",
      `# 合成节点 ${index}`,
      "",
      body || "无链接的合成孤立节点。",
      ""
    ].join("\n");
    fs.writeFileSync(path.join(root, "notes", `cluster-${cluster}`, `doc-${index}.md`), raw, "utf8");
  }
}

const ctx = await createTestContext({ dataDir });
let scanned = 0;
try {
  if (reuse) {
    scanned = (await ctx.service.listDocs(principal("admin-reviewer"))).length;
  } else if (syntheticNodes > 0) {
    if (!Number.isInteger(syntheticNodes) || !Number.isInteger(syntheticEdges) || syntheticNodes < 1 || syntheticEdges < 0) {
      throw new Error("synthetic-node/edge counts must be positive integers");
    }
    const vault = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-graph-qa-vault-"));
    writeSyntheticVault(vault, syntheticNodes, syntheticEdges);
    await ctx.service.seedFromDirectory(vault);
    const report = await ctx.service.reconcileSources();
    scanned = report.scanned;
    fs.rmSync(vault, { recursive: true, force: true });
  } else if (mode === "demo") {
    await seedAndCompile(ctx);
    await approveCleanCandidates(ctx.service, principal("admin-reviewer"));
    scanned = (await ctx.service.listDocs(principal("admin-reviewer"))).length;
  } else if (mode === "demo-links") {
    // Real fixture plus a few safe cross-document Markdown links, written only
    // into this temporary QA data directory.
    const vault = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-graph-qa-links-"));
    fs.cpSync(FIXTURE_VAULT, vault, { recursive: true });
    const gatewayPath = path.join(vault, "notes", "aurora", "晨星网关接入.md");
    fs.appendFileSync(
      gatewayPath,
      "\n\n关联阅读：[青禾账本保留](青禾账本保留.md)、[[发布流程]]、[[不存在的合成目标]]。\n",
      "utf8"
    );
    fs.appendFileSync(
      path.join(vault, "notes", "aurora", "发布流程.md"),
      "\n\n返回 [青禾账本](../aurora/青禾账本保留.md)。\n",
      "utf8"
    );
    await ctx.service.seedFromDirectory(vault);
    await ctx.service.reconcileSources();
    const compile = await ctx.service.compileCandidates();
    for (const candidate of await ctx.service.listCandidates(principal("admin-reviewer"), "pending")) {
      if (!candidate.quarantined) {
        await ctx.service.approveCandidate(principal("admin-reviewer"), candidate.id, "合成 QA 审核");
      }
    }
    scanned = compile.scannedSources;
    fs.rmSync(vault, { recursive: true, force: true });
  } else {
    throw new Error(`unknown graph QA fixture: ${mode}`);
  }
} catch (error) {
  ctx.cleanup();
  throw error;
}

const started = await startP1HttpServer(ctx.service, { mode: "demo", host: "127.0.0.1", port: 0 });
process.stdout.write(`${JSON.stringify({ url: started.url, dataDir, scanned, syntheticNodes, syntheticEdges })}\n`);

let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  await new Promise<void>((resolve) => started.server.close(() => resolve()));
  ctx.cleanup();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
await new Promise(() => {});
