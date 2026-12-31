import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { CallerWikiError } from "./errors.ts";

export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_MANIFEST_NAME = "manifest.json";

export interface BackupFileEntry {
  path: string;
  bytes: number;
  sha256: string;
}

export interface BackupManifest {
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  createdAt: string;
  fileCount: number;
  totalBytes: number;
  files: BackupFileEntry[];
}

export interface VerifiedBackup {
  manifest: BackupManifest;
  fileCount: number;
  totalBytes: number;
}

export interface RestoredBackup extends VerifiedBackup {
  restored: true;
}

function backupError(code: string, message: string): CallerWikiError {
  return new CallerWikiError(code, message, 500);
}

function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function comparePath(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isSameOrWithin(parent: string, child: string): boolean {
  const relative = path.relative(comparePath(parent), comparePath(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function assertDisjoint(first: string, second: string, code: string, message: string): void {
  if (isSameOrWithin(first, second) || isSameOrWithin(second, first)) {
    throw backupError(code, message);
  }
}

/**
 * Manifest paths are canonical POSIX-style relative paths. Reject traversal,
 * absolute paths, drive prefixes, backslashes and ephemeral lock paths even when
 * the manifest comes from a file outside this process's control.
 */
function validateManifestPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 1_000 ||
    value.includes("\0") ||
    value.includes("\\") ||
    value.startsWith("/") ||
    /^[A-Za-z]:/.test(value)
  ) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单包含非法路径");
  }
  const segments = value.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单包含空路径段或上级引用");
  }
  if (segments[0] === ".callerwiki-locks") {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单不得包含运行期锁目录");
  }
  return value;
}

function validateManifest(value: unknown): BackupManifest {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单必须是 JSON 对象");
  }
  const raw = value as Record<string, unknown>;
  if (raw.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw backupError("BACKUP_FORMAT_UNSUPPORTED", "备份格式版本不受支持");
  }
  if (typeof raw.createdAt !== "string" || Number.isNaN(Date.parse(raw.createdAt))) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单缺少有效的创建时间");
  }
  if (!Array.isArray(raw.files) || !Number.isInteger(raw.fileCount) || !Number.isInteger(raw.totalBytes)) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单缺少文件列表或计数");
  }
  if (raw.fileCount !== raw.files.length) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单的文件计数不一致");
  }
  const seen = new Set<string>();
  const files: BackupFileEntry[] = [];
  let totalBytes = 0;
  for (const entry of raw.files) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      throw backupError("BACKUP_MANIFEST_INVALID", "备份清单包含无效文件项");
    }
    const item = entry as Record<string, unknown>;
    const relative = validateManifestPath(item.path);
    if (seen.has(relative)) {
      throw backupError("BACKUP_MANIFEST_INVALID", "备份清单包含重复路径");
    }
    if (!Number.isInteger(item.bytes) || (item.bytes as number) < 0) {
      throw backupError("BACKUP_MANIFEST_INVALID", "备份清单包含无效文件大小");
    }
    if (typeof item.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(item.sha256)) {
      throw backupError("BACKUP_MANIFEST_INVALID", "备份清单包含无效 SHA-256");
    }
    seen.add(relative);
    totalBytes += item.bytes as number;
    files.push({ path: relative, bytes: item.bytes as number, sha256: item.sha256 });
  }
  if (totalBytes !== raw.totalBytes) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单的总字节数不一致");
  }
  files.sort((left, right) => left.path.localeCompare(right.path));
  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: raw.createdAt,
    fileCount: files.length,
    totalBytes,
    files
  };
}

interface CollectedFile {
  relative: string;
  full: string;
  bytes: number;
}

function collectDataFiles(root: string): CollectedFile[] {
  const result: CollectedFile[] = [];
  const walk = (dir: string, relativeDir: string): void => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const relative = relativeDir === "" ? entry.name : `${relativeDir}/${entry.name}`;
      const full = path.join(dir, entry.name);
      const stat = fs.lstatSync(full);
      if (stat.isSymbolicLink()) {
        throw backupError("BACKUP_SYMLINK_UNSUPPORTED", "数据目录包含符号链接；拒绝生成不完整备份");
      }
      if (stat.isDirectory()) {
        if (relative === ".callerwiki-locks") {
          continue;
        }
        walk(full, relative);
        continue;
      }
      if (!stat.isFile()) {
        throw backupError("BACKUP_ENTRY_UNSUPPORTED", "数据目录包含不支持的条目类型");
      }
      if (entry.name.endsWith(".tmp")) {
        // FileStorage uses *.tmp plus rename for atomic writes. The backup is
        // only valid while quiescent, so these are never authoritative state.
        continue;
      }
      result.push({ relative, full, bytes: stat.size });
    }
  };
  walk(root, "");
  return result.sort((left, right) => left.relative.localeCompare(right.relative));
}

function assertQuiescentDataDir(dataDir: string): void {
  let lockEntries: string[] = [];
  try {
    lockEntries = fs.readdirSync(path.join(dataDir, ".callerwiki-locks"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  if (lockEntries.length > 0) {
    throw backupError("BACKUP_BUSY", "检测到 CallerWiki 正在持锁；请停止服务或等待后重试，不能在线拷贝一致性边界");
  }
}

function writeManifest(backupDir: string, manifest: BackupManifest): void {
  const target = path.join(backupDir, BACKUP_MANIFEST_NAME);
  const temporary = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temporary, target);
}

/**
 * Creates an offline, manifest-protected copy of one CallerWiki --data directory.
 * It is intentionally not a live-volume snapshot: lock detection and the
 * operator runbook require the service to be stopped (or a storage snapshot).
 * FNS's own vault/database remain a separate authoritative backup.
 */
export function backupDataDir(
  dataDirInput: string,
  backupDirInput: string,
  options: { clock?: () => Date } = {}
): BackupManifest {
  const dataDir = path.resolve(dataDirInput);
  const backupDir = path.resolve(backupDirInput);
  assertDisjoint(dataDir, backupDir, "BACKUP_TARGET_OVERLAPS_DATA", "备份目录不得位于数据目录内，数据目录也不得位于备份目录内");
  if (!fs.existsSync(dataDir) || !fs.statSync(dataDir).isDirectory()) {
    throw backupError("BACKUP_DATA_DIR_MISSING", "CallerWiki 数据目录不存在或不是目录");
  }
  if (!fs.existsSync(path.join(dataDir, ".callerwiki-state")) || !fs.statSync(path.join(dataDir, ".callerwiki-state")).isDirectory()) {
    throw backupError("BACKUP_DATA_DIR_INVALID", "指定的目录不是已初始化的 CallerWiki 数据目录");
  }
  assertQuiescentDataDir(dataDir);

  let targetExisted = false;
  if (fs.existsSync(backupDir)) {
    if (!fs.statSync(backupDir).isDirectory()) {
      throw backupError("BACKUP_TARGET_NOT_EMPTY", "备份输出路径已存在且不是空目录");
    }
    if (fs.readdirSync(backupDir).length > 0) {
      throw backupError("BACKUP_TARGET_NOT_EMPTY", "备份输出目录必须不存在或为空，拒绝覆盖旧备份");
    }
    targetExisted = true;
  }

  const collected = collectDataFiles(dataDir);
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const files: BackupFileEntry[] = [];
  try {
    for (const item of collected) {
      const destination = path.join(backupDir, ...item.relative.split("/"));
      fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
      fs.copyFileSync(item.full, destination);
      const sha256 = sha256File(destination);
      if (fs.statSync(destination).size !== item.bytes) {
        throw backupError("BACKUP_COPY_MISMATCH", "备份复制后的文件大小与源不一致");
      }
      try {
        fs.chmodSync(destination, 0o600);
      } catch {
        // POSIX-only hardening; Windows uses NTFS ACLs on the backup location.
      }
      files.push({ path: item.relative, bytes: item.bytes, sha256 });
    }
    const manifest: BackupManifest = {
      formatVersion: BACKUP_FORMAT_VERSION,
      createdAt: (options.clock?.() ?? new Date()).toISOString(),
      fileCount: files.length,
      totalBytes: files.reduce((total, entry) => total + entry.bytes, 0),
      files
    };
    writeManifest(backupDir, manifest);
    return manifest;
  } catch (error) {
    if (!targetExisted) {
      fs.rmSync(backupDir, { recursive: true, force: true });
    }
    throw error;
  }
}

function readManifest(backupDir: string): BackupManifest {
  const manifestPath = path.join(backupDir, BACKUP_MANIFEST_NAME);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(manifestPath);
  } catch {
    throw backupError("BACKUP_MANIFEST_MISSING", "备份目录缺少 manifest.json");
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单必须是普通文件");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    throw backupError("BACKUP_MANIFEST_INVALID", "备份清单不是合法 JSON");
  }
  return validateManifest(parsed);
}

/** Verifies manifest integrity, exact file set, byte counts and SHA-256 digests. */
export function verifyBackupDir(backupDirInput: string): VerifiedBackup {
  const backupDir = path.resolve(backupDirInput);
  if (!fs.existsSync(backupDir) || !fs.statSync(backupDir).isDirectory()) {
    throw backupError("BACKUP_DIR_MISSING", "备份目录不存在或不是目录");
  }
  const manifest = readManifest(backupDir);
  const collected = collectDataFiles(backupDir).filter((entry) => entry.relative !== BACKUP_MANIFEST_NAME);
  const expected = new Map(manifest.files.map((entry) => [entry.path, entry]));
  const actual = new Map(collected.map((entry) => [entry.relative, entry]));
  for (const entry of manifest.files) {
    const present = actual.get(entry.path);
    if (!present) {
      throw backupError("BACKUP_FILE_MISSING", `备份缺少清单中的文件：${entry.path}`);
    }
    if (present.bytes !== entry.bytes) {
      throw backupError("BACKUP_SIZE_MISMATCH", `备份文件大小与清单不一致：${entry.path}`);
    }
    if (sha256File(present.full) !== entry.sha256) {
      throw backupError("BACKUP_CHECKSUM_MISMATCH", `备份文件 SHA-256 与清单不一致：${entry.path}`);
    }
  }
  for (const entry of collected) {
    if (!expected.has(entry.relative)) {
      throw backupError("BACKUP_EXTRA_FILE", `备份包含清单之外的文件：${entry.relative}`);
    }
  }
  return { manifest, fileCount: manifest.fileCount, totalBytes: manifest.totalBytes };
}

/**
 * Restores into a new or empty directory only. It never deletes, merges, or
 * overwrites existing data. The caller still must verify against authoritative
 * FNS and switch the live volume explicitly.
 */
export function restoreDataDir(backupDirInput: string, targetDirInput: string): RestoredBackup {
  const backupDir = path.resolve(backupDirInput);
  const targetDir = path.resolve(targetDirInput);
  const verified = verifyBackupDir(backupDir);
  assertDisjoint(backupDir, targetDir, "RESTORE_TARGET_OVERLAPS_BACKUP", "恢复目标不得位于备份目录内，备份目录也不得位于恢复目标内");
  if (fs.existsSync(targetDir)) {
    if (!fs.statSync(targetDir).isDirectory() || fs.readdirSync(targetDir).length > 0) {
      throw backupError("RESTORE_TARGET_NOT_EMPTY", "恢复目标必须不存在或为空目录，拒绝覆盖现有数据");
    }
  }
  fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
  for (const entry of verified.manifest.files) {
    const relative = validateManifestPath(entry.path);
    const destination = path.resolve(targetDir, ...relative.split("/"));
    if (!isSameOrWithin(targetDir, destination) || comparePath(destination) === comparePath(targetDir)) {
      throw backupError("BACKUP_MANIFEST_INVALID", "备份清单路径越出恢复目录");
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    fs.copyFileSync(path.join(backupDir, ...relative.split("/")), destination);
    if (sha256File(destination) !== entry.sha256 || fs.statSync(destination).size !== entry.bytes) {
      throw backupError("RESTORE_COPY_MISMATCH", "恢复后的文件未通过清单校验");
    }
    try {
      fs.chmodSync(destination, 0o600);
    } catch {
      // POSIX-only hardening; Windows uses NTFS ACLs on the target location.
    }
  }
  return { ...verified, restored: true };
}
