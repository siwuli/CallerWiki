import { ValidationError } from "./errors.ts";
import { sha256Hex } from "./hash.ts";

/**
 * The explorer treats folders as authoritative FNS paths. CallerWiki stores only the
 * scoped ownership metadata needed to show empty folders and enforce ACLs.
 */
export interface FolderMeta {
  path: string;
  access: string[];
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface FolderExplorerDocument {
  docId: string;
  title: string;
  path: string;
  revision: number;
  type: string;
  access: string[];
  updatedAt: string | null;
}

export interface FolderExplorerNode {
  path: string;
  name: string;
  access: string[] | null;
  owner: boolean;
  canManage: boolean;
  canCreateDocument: boolean;
  updatedAt: string | null;
  documents: FolderExplorerDocument[];
  children: FolderExplorerNode[];
}

export interface PendingFolderOperation {
  id: string;
  fromPath: string;
  toPath: string;
  state: string;
  recoveryAction: "forward" | "rollback" | null;
  updatedAt: string;
}

export interface FolderExplorer {
  folders: FolderExplorerNode[];
  rootDocuments: FolderExplorerDocument[];
  pendingOperations: PendingFolderOperation[];
}

const RESERVED_SEGMENTS = new Set([
  ".git",
  ".obsidian",
  ".trash",
  "node_modules",
  "dist",
  "build",
  "target",
  "__pycache__"
]);

const MAX_FOLDER_PATH_LENGTH = 240;
const MAX_SEGMENT_LENGTH = 120;

/** Case-insensitive comparison key used only for collision checks, never for storage. */
export function folderPathKey(value: string): string {
  return value.normalize("NFC").toLowerCase();
}

export function normalizeFolderPath(input: unknown, label = "文件夹路径"): string {
  if (typeof input !== "string") {
    throw new ValidationError(`${label}必须为字符串`);
  }
  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_FOLDER_PATH_LENGTH) {
    throw new ValidationError(`${label}不能为空或超过 ${MAX_FOLDER_PATH_LENGTH} 个字符`);
  }
  if (/[\x00-\x1f\x7f\\]/.test(trimmed) || trimmed.startsWith("/") || trimmed.endsWith("/") || /^[A-Za-z]:/.test(trimmed)) {
    throw new ValidationError(`${label}必须是普通相对路径，不能含反斜杠、绝对前缀或首尾斜杠`);
  }
  if (trimmed.includes("://")) {
    throw new ValidationError(`${label}不能是 URL`);
  }
  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === "." ||
      segment === ".." ||
      segment !== segment.trim() ||
      segment.length > MAX_SEGMENT_LENGTH
    ) {
      throw new ValidationError(`${label}包含空段、遍历段、首尾空格或过长的目录名`);
    }
    const lower = segment.toLowerCase();
    if (
      RESERVED_SEGMENTS.has(lower) ||
      lower.startsWith(".callerwiki-") ||
      lower.endsWith(".tmp") ||
      lower.endsWith(".md")
    ) {
      throw new ValidationError(`${label}落在保留目录或与 Markdown 文档同名的路径中`);
    }
  }
  return segments.join("/");
}

export function normalizeFolderName(input: unknown, label = "文件夹名称"): string {
  if (typeof input !== "string") {
    throw new ValidationError(`${label}必须为字符串`);
  }
  const value = input.trim();
  if (value.includes("/") || value.includes("\\")) {
    throw new ValidationError(`${label}只能包含一个目录名`);
  }
  return normalizeFolderPath(value, label);
}

export function joinFolderPath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

export function isSameOrDescendantPath(prefix: string, candidate: string): boolean {
  const left = folderPathKey(prefix);
  const right = folderPathKey(candidate);
  return right === left || right.startsWith(`${left}/`);
}

export function isStrictDescendantPath(prefix: string, candidate: string): boolean {
  return folderPathKey(candidate).startsWith(`${folderPathKey(prefix)}/`);
}

export function replaceFolderPrefix(candidate: string, fromPath: string, toPath: string): string {
  const candidateSegments = candidate.split("/");
  const fromSegments = fromPath.split("/");
  const matchesPrefix =
    candidateSegments.length >= fromSegments.length &&
    fromSegments.every(
      (segment, index) => folderPathKey(candidateSegments[index] ?? "") === folderPathKey(segment)
    );
  if (!matchesPrefix) {
    throw new ValidationError("目标路径前缀不一致，未改写路径");
  }
  const remainder = candidateSegments.slice(fromSegments.length).join("/");
  return remainder ? `${toPath}/${remainder}` : toPath;
}

export function ancestorFolderPaths(path: string): string[] {
  const parts = path.split("/");
  const result: string[] = [];
  for (let index = 1; index < parts.length; index += 1) {
    result.push(parts.slice(0, index).join("/"));
  }
  return result;
}

export function normalizeScopeList(input: unknown, label = "访问范围"): string[] {
  if (!Array.isArray(input) || input.length === 0) {
    throw new ValidationError(`${label}至少包含一个范围`);
  }
  const scopes = new Set<string>();
  for (const value of input) {
    if (typeof value !== "string" || !/^[a-z][a-z0-9_-]*:[a-z0-9_-]+$/.test(value)) {
      throw new ValidationError(`${label}格式无效`);
    }
    scopes.add(value);
  }
  return [...scopes].sort();
}

export function sameScopeSet(left: readonly string[], right: readonly string[]): boolean {
  const a = [...new Set(left)].sort();
  const b = [...new Set(right)].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function coversScopes(granted: readonly string[], required: readonly string[]): boolean {
  return required.every((scope) => granted.includes(scope));
}

export function folderMetaKey(path: string): string {
  return `folder-${sha256Hex(folderPathKey(path)).slice(0, 40)}`;
}

export function documentRelativePath(mirrorPath: string): string {
  return mirrorPath.startsWith("vault/") ? mirrorPath.slice("vault/".length) : mirrorPath;
}

export function folderOfDocumentPath(mirrorPath: string): string {
  const relative = documentRelativePath(mirrorPath);
  const separator = relative.lastIndexOf("/");
  return separator < 0 ? "" : relative.slice(0, separator);
}
