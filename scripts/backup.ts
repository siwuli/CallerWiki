#!/usr/bin/env node
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CallerWikiError } from "../src/errors.ts";
import { backupDataDir, restoreDataDir, verifyBackupDir } from "../src/backup.ts";

const USAGE = `CallerWiki Wiki 离线数据备份（Node.js 24+，不访问网络/FNS）

用法：
  node scripts/backup.ts backup --data <CallerWiki数据目录> --out <新的或空备份目录>
  node scripts/backup.ts verify --backup <备份目录>
  node scripts/backup.ts restore --backup <备份目录> --data <新的或空恢复目录>

执行前先停止 CallerWiki 服务（或在存储层做一致性卷快照）。锁目录非空会拒绝备份。
备份只覆盖 CallerWiki 本地镜像/候选/审核/认证状态；FNS 权威 vault、数据库及附件必须按 FNS 官方流程单独备份。
`;

function parseFlags(args: string[]): Map<string, string> {
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (!arg.startsWith("--")) {
      throw new CallerWikiError("BACKUP_ARGUMENT_ERROR", `无法解析参数：${arg}`, 422);
    }
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new CallerWikiError("BACKUP_ARGUMENT_ERROR", `参数 ${arg} 缺少值`, 422);
    }
    flags.set(arg.slice(2), value);
    index += 1;
  }
  return flags;
}

function required(flags: Map<string, string>, name: string): string {
  const value = flags.get(name);
  if (!value) {
    throw new CallerWikiError("BACKUP_ARGUMENT_ERROR", `缺少必需参数 --${name}`, 422);
  }
  return value;
}

function rejectExtraFlags(flags: Map<string, string>, allowed: string[]): void {
  for (const key of flags.keys()) {
    if (!allowed.includes(key)) {
      throw new CallerWikiError("BACKUP_ARGUMENT_ERROR", `未知参数 --${key}`, 422);
    }
  }
}

export function runBackupCli(argv: string[], io: { stdout: { write(text: string): unknown }; stderr: { write(text: string): unknown } }): number {
  const args = [...argv];
  const command = args.shift();
  if (!command || command === "--help" || command === "-h" || command === "help") {
    io.stdout.write(`${USAGE}\n`);
    return 0;
  }
  try {
    const flags = parseFlags(args);
    if (command === "backup") {
      rejectExtraFlags(flags, ["data", "out"]);
      const manifest = backupDataDir(required(flags, "data"), required(flags, "out"));
      io.stdout.write(`${JSON.stringify({
        operation: "backup",
        formatVersion: manifest.formatVersion,
        fileCount: manifest.fileCount,
        totalBytes: manifest.totalBytes,
        manifest: "manifest.json",
        note: "备份包含认证哈希、候选与来源内容；限制访问权限，并与 FNS 权威备份分开保存。"
      }, null, 2)}\n`);
      return 0;
    }
    if (command === "verify") {
      rejectExtraFlags(flags, ["backup"]);
      const verified = verifyBackupDir(required(flags, "backup"));
      io.stdout.write(`${JSON.stringify({
        operation: "verify",
        verified: true,
        formatVersion: verified.manifest.formatVersion,
        fileCount: verified.fileCount,
        totalBytes: verified.totalBytes
      }, null, 2)}\n`);
      return 0;
    }
    if (command === "restore") {
      rejectExtraFlags(flags, ["backup", "data"]);
      const restored = restoreDataDir(required(flags, "backup"), required(flags, "data"));
      io.stdout.write(`${JSON.stringify({
        operation: "restore",
        restored: true,
        formatVersion: restored.manifest.formatVersion,
        fileCount: restored.fileCount,
        totalBytes: restored.totalBytes,
        note: "已恢复到新的/空目录；继续执行 FNS 双读同步、健康检查和关键查询后才切换线上卷。"
      }, null, 2)}\n`);
      return 0;
    }
    throw new CallerWikiError("BACKUP_ARGUMENT_ERROR", `未知命令：${command}`, 422);
  } catch (error) {
    if (error instanceof CallerWikiError) {
      io.stderr.write(`[backup] ${error.code}: ${error.message}\n`);
    } else {
      io.stderr.write("[backup] BACKUP_IO_ERROR: 文件系统操作失败；请检查目录权限和可用空间\n");
    }
    return 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  process.exitCode = runBackupCli(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr });
}
