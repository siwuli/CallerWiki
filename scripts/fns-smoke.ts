#!/usr/bin/env node
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FnsClient, fnsConfigFromEnv, FnsClientError } from "../src/fns-client.ts";
import { FnsSyncCoordinator } from "../src/fns-sync.ts";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";

const args = process.argv.slice(2);
const dataIndex = args.indexOf("--data");
const dataDir = dataIndex >= 0 ? args[dataIndex + 1] : null;
const apply = args.includes("--apply");

/**
 * Error output is intentionally limited to stable codes and numeric provider
 * business status. Upstream messages/data, paths, vault names and tokens are
 * never echoed by the smoke entry point.
 */
export function formatFnsSmokeFailure(error: unknown): string {
  if (error instanceof FnsClientError) {
    const providerCode = error.upstreamCode === null ? "" : `, providerCode=${error.upstreamCode}`;
    return `FNS smoke failed: ${error.code} (HTTP ${error.httpStatus}${providerCode})`;
  }
  if (error instanceof Error && error.message.startsWith("--apply")) {
    return "FNS smoke failed: SMOKE_ARGUMENT_ERROR (--apply requires --data <isolated-dir>)";
  }
  return "FNS smoke failed: SMOKE_ERROR";
}

async function main(): Promise<void> {
  try {
    const config = fnsConfigFromEnv(process.env);
    const client = new FnsClient(config);
    if (apply) {
      if (!dataDir) {
        throw new Error("--apply 必须同时提供 --data <隔离快照目录>");
      }
      const adapter = new FileStorageAdapter(path.resolve(dataDir));
      const service = new CallerWikiService(adapter);
      await service.init();
      const coordinator = new FnsSyncCoordinator(service, client);
      const report = await coordinator.sync();
      process.stdout.write(`${JSON.stringify({
        mode: "apply",
        vault: config.vault,
        status: report.status,
        reconcile: report.commit.reconcile,
        sourceDocs: Object.keys(report.commit.sourceMeta).length
      }, null, 2)}\n`);
    } else {
      const snapshot = await client.fetchConsistentNotes();
      process.stdout.write(`${JSON.stringify({
        mode: "read-only",
        vault: config.vault,
        notes: snapshot.notes.length,
        pagesRead: snapshot.pagesRead,
        pageSize: snapshot.pageSize,
        fingerprint: snapshot.fingerprint,
        message: "已通过双读分页与逐条 revision 校验；未写入任何本地目录或 FNS。"
      }, null, 2)}\n`);
    }
  } catch (error) {
    process.stderr.write(`${formatFnsSmokeFailure(error)}\n`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  await main();
}
