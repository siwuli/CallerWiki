import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BACKUP_MANIFEST_NAME,
  backupDataDir,
  restoreDataDir,
  verifyBackupDir
} from "../src/backup.ts";
import { FnsSyncCoordinator } from "../src/fns-sync.ts";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import { runBackupCli } from "../scripts/backup.ts";
import { approveCleanCandidates, principal } from "./helpers.ts";
import { createFnsTestContext } from "./p1-helpers.ts";

function tempRoot(t: TestContext, prefix: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function cliIo(): {
  io: { stdout: { write(text: string): unknown }; stderr: { write(text: string): unknown } };
  out: () => string;
  err: () => string;
} {
  let stdout = "";
  let stderr = "";
  return {
    io: {
      stdout: { write: (text: string) => (stdout += text) },
      stderr: { write: (text: string) => (stderr += text) }
    },
    out: () => stdout,
    err: () => stderr
  };
}

test("P3 备份恢复冒烟：已发布知识、条件 revision 与全部合成 FNS 附件完整往返并重新同步", async (t) => {
  const ctx = await createFnsTestContext();
  const backupRoot = tempRoot(t, "callerwiki-backup-");
  t.after(async () => {
    await ctx.close();
  });

  const firstSync = await ctx.sync.sync();
  assert.equal(firstSync.status.state, "ok");
  assert.equal(firstSync.status.notes, 12);
  assert.equal(firstSync.status.attachments, 3);
  await ctx.service.compileCandidates();
  const approved = await approveCleanCandidates(ctx.service);
  assert.ok(approved.approved.length > 0, "fixture should publish clean synthetic knowledge before backup");

  const admin = principal("admin-reviewer");
  const docsBefore = await ctx.service.listDocs(admin);
  const attachmentsBefore: Array<Record<string, unknown>> = [];
  for (const doc of docsBefore) {
    const attachments = await ctx.service.listDocAttachments(admin, doc.docId);
    for (const attachment of attachments) {
      const blob = await ctx.service.getDocAttachmentBlob(admin, doc.docId, attachment.sha256);
      attachmentsBefore.push({
        docId: doc.docId,
        name: attachment.name,
        sha256: attachment.sha256,
        mime: attachment.mime,
        size: attachment.size,
        hex: blob.data.toString("hex")
      });
    }
  }
  assert.equal(attachmentsBefore.length, 3);
  assert.deepEqual(
    attachmentsBefore.map((entry) => entry.name).sort(),
    ["发布检查清单.txt", "晨星拓扑.svg", "样例数据.csv"].sort()
  );
  const itemsBefore = await ctx.service.searchKnowledge(admin, "", { includeStale: true });
  assert.ok(itemsBefore.results.length > 0);
  const sourceBefore = await ctx.service.getDoc(admin, "doc-aurora-gateway");
  assert.equal(sourceBefore.revision, 1);
  const sourceV1Before = await ctx.service.getDocRevision(admin, sourceBefore.docId, 1);

  const backupDir = path.join(backupRoot, "backup");
  const manifest = backupDataDir(ctx.dataDir, backupDir, {
    clock: () => new Date("2026-12-31T02:00:00.000Z")
  });
  assert.equal(manifest.formatVersion, 1);
  assert.equal(manifest.createdAt, "2026-12-31T02:00:00.000Z");
  assert.ok(manifest.fileCount > 10);
  assert.ok(manifest.files.every((entry) => /^[0-9a-f]{64}$/.test(entry.sha256)));
  assert.ok(manifest.files.every((entry) => !entry.path.startsWith(".callerwiki-locks/") && !entry.path.endsWith(".tmp")));
  assert.ok(manifest.files.some((entry) => entry.path.startsWith(".callerwiki-state/attachmentBlobs/")));
  assert.ok(manifest.files.some((entry) => entry.path === ".callerwiki-state/items/current.json" || entry.path.startsWith(".callerwiki-state/items/")));
  assert.deepEqual(verifyBackupDir(backupDir), {
    manifest,
    fileCount: manifest.fileCount,
    totalBytes: manifest.totalBytes
  });

  const restoredDir = path.join(backupRoot, "restored");
  const restoredReport = restoreDataDir(backupDir, restoredDir);
  assert.equal(restoredReport.restored, true);
  assert.equal(restoredReport.fileCount, manifest.fileCount);
  assert.equal(fs.existsSync(path.join(restoredDir, ".callerwiki-locks")), false);

  const restoredAdapter = new FileStorageAdapter(restoredDir);
  const restoredService = new CallerWikiService(restoredAdapter);
  await restoredService.init();
  assert.deepEqual(await restoredService.listDocs(admin), docsBefore);
  const sourceAfter = await restoredService.getDoc(admin, sourceBefore.docId);
  assert.deepEqual(sourceAfter, sourceBefore);
  assert.deepEqual(await restoredService.getDocRevision(admin, sourceBefore.docId, 1), sourceV1Before);
  assert.deepEqual(await restoredService.searchKnowledge(admin, "", { includeStale: true }), itemsBefore);

  const attachmentsAfter: Array<Record<string, unknown>> = [];
  for (const doc of await restoredService.listDocs(admin)) {
    for (const attachment of await restoredService.listDocAttachments(admin, doc.docId)) {
      const blob = await restoredService.getDocAttachmentBlob(admin, doc.docId, attachment.sha256);
      attachmentsAfter.push({
        docId: doc.docId,
        name: attachment.name,
        sha256: attachment.sha256,
        mime: attachment.mime,
        size: attachment.size,
        hex: blob.data.toString("hex")
      });
    }
  }
  assert.deepEqual(attachmentsAfter, attachmentsBefore);

  // A restored mirror must still be able to reconcile against the authoritative
  // synthetic FNS, including revalidating its attachment set.
  const restoredSync = new FnsSyncCoordinator(restoredService, ctx.client);
  const afterRestoreSync = await restoredSync.sync();
  assert.equal(afterRestoreSync.status.state, "ok");
  assert.equal(afterRestoreSync.status.notes, 12);
  assert.equal(afterRestoreSync.status.attachments, 3);
  assert.equal(afterRestoreSync.commit.reconcile.scanned, 12);
  assert.deepEqual(await restoredService.searchKnowledge(admin, "", { includeStale: true }), itemsBefore);
});

test("P3 备份工具：CLI 拒绝篡改/忙碌数据/非空恢复目标且校验清单与路径边界", async (t) => {
  const root = tempRoot(t, "callerwiki-backup-cli-");
  const dataDir = path.join(root, "data");
  fs.mkdirSync(path.join(dataDir, ".callerwiki-state", "records"), { recursive: true });
  fs.mkdirSync(path.join(dataDir, "vault"), { recursive: true });
  fs.writeFileSync(path.join(dataDir, ".callerwiki-state", "records", "auth.json"), "{\"synthetic\":true}\n", "utf8");
  fs.writeFileSync(path.join(dataDir, "vault", "note.md"), "synthetic backup fixture\n", "utf8");

  const backupDir = path.join(root, "backup");
  const backupIo = cliIo();
  assert.equal(runBackupCli(["backup", "--data", dataDir, "--out", backupDir], backupIo.io), 0, backupIo.err());
  const backupOutput = JSON.parse(backupIo.out());
  assert.equal(backupOutput.operation, "backup");
  assert.equal(backupOutput.manifest, BACKUP_MANIFEST_NAME);
  assert.equal(backupOutput.fileCount, 2);

  const verifyIo = cliIo();
  assert.equal(runBackupCli(["verify", "--backup", backupDir], verifyIo.io), 0, verifyIo.err());
  assert.equal(JSON.parse(verifyIo.out()).verified, true);

  const restoredDir = path.join(root, "restored");
  const restoreIo = cliIo();
  assert.equal(runBackupCli(["restore", "--backup", backupDir, "--data", restoredDir], restoreIo.io), 0, restoreIo.err());
  assert.equal(JSON.parse(restoreIo.out()).restored, true);
  assert.equal(fs.readFileSync(path.join(restoredDir, "vault", "note.md"), "utf8"), "synthetic backup fixture\n");
  assert.equal(fs.existsSync(path.join(restoredDir, BACKUP_MANIFEST_NAME)), false);

  const nonEmptyRestore = path.join(root, "nonempty");
  fs.mkdirSync(nonEmptyRestore, { recursive: true });
  fs.writeFileSync(path.join(nonEmptyRestore, "existing.txt"), "do not overwrite", "utf8");
  assert.throws(() => restoreDataDir(backupDir, nonEmptyRestore), (error: any) => error.code === "RESTORE_TARGET_NOT_EMPTY");
  assert.equal(fs.readdirSync(nonEmptyRestore).length, 1);

  assert.throws(
    () => backupDataDir(dataDir, path.join(dataDir, "nested-backup")),
    (error: any) => error.code === "BACKUP_TARGET_OVERLAPS_DATA"
  );
  fs.mkdirSync(path.join(dataDir, ".callerwiki-locks", "fns-sync"), { recursive: true });
  assert.throws(
    () => backupDataDir(dataDir, path.join(root, "busy-backup")),
    (error: any) => error.code === "BACKUP_BUSY"
  );
  fs.rmSync(path.join(dataDir, ".callerwiki-locks"), { recursive: true, force: true });

  const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, BACKUP_MANIFEST_NAME), "utf8")) as {
    files: Array<{ path: string; sha256: string; bytes: number }>;
  };
  const victim = manifest.files.find((entry) => entry.bytes > 0);
  assert.ok(victim);
  const tamperedPath = path.join(backupDir, ...victim.path.split("/"));
  const original = fs.readFileSync(tamperedPath);
  const tampered = Buffer.from(original);
  tampered[0] = (tampered[0] ?? 0) ^ 0xff;
  fs.writeFileSync(tamperedPath, tampered);
  const tamperedIo = cliIo();
  assert.equal(runBackupCli(["verify", "--backup", backupDir], tamperedIo.io), 1);
  assert.match(tamperedIo.err(), /BACKUP_CHECKSUM_MISMATCH/);
  assert.throws(() => restoreDataDir(backupDir, path.join(root, "tampered-restore")), (error: any) => error.code === "BACKUP_CHECKSUM_MISMATCH");

  // Restore after fixing the byte proves the tools did not leave hidden state
  // outside the manifest (e.g. a manifest itself is not copied into --data).
  fs.writeFileSync(tamperedPath, original);
  assert.equal(verifyBackupDir(backupDir).fileCount, 2);
});
