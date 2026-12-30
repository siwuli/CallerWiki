#!/usr/bin/env node
import path from "node:path";
import { FnsClient, fnsConfigFromEnv, FnsClientError } from "../src/fns-client.ts";
import { FnsSyncCoordinator } from "../src/fns-sync.ts";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";

const args = process.argv.slice(2);
const dataIndex = args.indexOf("--data");
const dataDir = dataIndex >= 0 ? args[dataIndex + 1] : null;
const apply = args.includes("--apply");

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
  if (error instanceof FnsClientError) {
    process.stderr.write(`FNS smoke failed: ${error.code} (HTTP ${error.httpStatus})\n`);
    process.exitCode = 1;
  } else {
    process.stderr.write(`FNS smoke failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
    process.exitCode = 1;
  }
}
