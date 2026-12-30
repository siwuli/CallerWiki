import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDemoPrincipal } from "../src/principals.ts";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import type { Candidate, KnowledgeItem, Principal, PublicItem } from "../src/types.ts";

export const FIXTURE_VAULT = fileURLToPath(new URL("../fixtures/demo-vault", import.meta.url));
export const FIXTURE_QUERIES = fileURLToPath(new URL("../fixtures/queries.json", import.meta.url));

export function principal(id: string): Principal {
  const found = getDemoPrincipal(id);
  if (!found) {
    throw new Error(`missing demo principal ${id}`);
  }
  return found;
}

export function makeTempDir(prefix = "callerwiki-p0-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function cleanupDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

export function createTestClock(start = "2026-01-01T00:00:00.000Z"): { clock: () => Date; set: (iso: string) => void; advanceSeconds: (seconds: number) => void } {
  let current = new Date(start).getTime();
  return {
    clock: () => new Date(current),
    set: (iso: string) => {
      current = new Date(iso).getTime();
    },
    advanceSeconds: (seconds: number) => {
      current += seconds * 1000;
    }
  };
}

export interface TestContext {
  dataDir: string;
  adapter: FileStorageAdapter;
  service: CallerWikiService;
  clock: ReturnType<typeof createTestClock>;
  cleanup: () => void;
}

export async function createTestContext(options: { dataDir?: string; clock?: ReturnType<typeof createTestClock> } = {}): Promise<TestContext> {
  const dataDir = options.dataDir ?? makeTempDir();
  const clock = options.clock ?? createTestClock();
  const adapter = new FileStorageAdapter(dataDir, { clock: clock.clock });
  const service = new CallerWikiService(adapter, { clock: clock.clock });
  await service.init();
  return {
    dataDir,
    adapter,
    service,
    clock,
    cleanup: () => cleanupDir(dataDir)
  };
}

export async function seedAndCompile(ctx: TestContext): Promise<ReturnType<CallerWikiService["compileCandidates"]>> {
  await ctx.service.seedFromDirectory(FIXTURE_VAULT);
  return ctx.service.compileCandidates();
}

export async function approveCleanCandidates(
  service: CallerWikiService,
  actor: Principal = principal("admin-reviewer")
): Promise<{ approved: Candidate[]; quarantined: Candidate[] }> {
  const pending = await service.listCandidates(actor, "pending");
  const approved: Candidate[] = [];
  const quarantined: Candidate[] = [];
  for (const candidate of pending) {
    if (candidate.quarantined) {
      quarantined.push(candidate);
      continue;
    }
    await service.approveCandidate(actor, candidate.id, "测试审核通过");
    approved.push(candidate);
  }
  return { approved, quarantined };
}

export async function publishedItems(service: CallerWikiService, actor: Principal = principal("admin-reviewer")): Promise<PublicItem[]> {
  const response = await service.searchKnowledge(actor, "", { includeStale: true });
  return response.results;
}

export async function itemIdByKey(service: CallerWikiService, key: string, actor: Principal = principal("admin-reviewer")): Promise<string> {
  const items = await publishedItems(service, actor);
  const found = items.find((item) => item.key === key);
  if (!found) {
    throw new Error(`published item not found for key ${key}`);
  }
  return found.itemId;
}

export interface Baseline extends TestContext {
  compileReport: Awaited<ReturnType<CallerWikiService["compileCandidates"]>>;
  approved: Candidate[];
  quarantined: Candidate[];
  withdrawnItemId: string;
}

export async function setupBaseline(): Promise<Baseline> {
  const ctx = await createTestContext();
  const compileReport = await seedAndCompile(ctx);
  const { approved, quarantined } = await approveCleanCandidates(ctx.service);
  const noticeItemId = await itemIdByKey(ctx.service, "aurora.notice.channel");
  await ctx.service.withdrawItem(principal("admin-reviewer"), noticeItemId, "基线：人工撤回过期通知");
  return { ...ctx, compileReport, approved, quarantined, withdrawnItemId: noticeItemId };
}

export async function currentItemRecord(service: CallerWikiService, itemId: string): Promise<KnowledgeItem> {
  const response = await service.getItem(principal("admin-reviewer"), itemId);
  if (response.status !== "published") {
    throw new Error(`item is ${response.status}`);
  }
  return response as unknown as KnowledgeItem;
}
