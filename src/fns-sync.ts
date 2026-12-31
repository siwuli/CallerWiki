import { randomUUID } from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "./errors.ts";
import {
  FnsClient,
  FnsClientError,
  type FnsDownloadedFile,
  type FnsFilesSnapshot,
  type FnsNote,
  type FnsNotesSnapshot,
  validateFnsPath
} from "./fns-client.ts";
import { normalizeMarkdown, parseMarkdownSource } from "./frontmatter.ts";
import {
  ancestorFolderPaths,
  coversScopes,
  documentRelativePath,
  folderPathKey,
  folderMetaKey,
  folderOfDocumentPath,
  isSameOrDescendantPath,
  sameScopeSet,
  type FolderMeta
} from "./folder-domain.ts";
import { sha256Hex } from "./hash.ts";
import { repairLinksAfterMoves } from "./link-repair.ts";
import type { FnsCommitFile, FnsCommitNote, FnsCommitReport, CallerWikiService } from "./service.ts";
import type { AppliesTo, DocKind, Principal } from "./types.ts";
import type { LinkRepairReport } from "./wiki-links.ts";

export interface FnsRepairItem {
  path: string;
  code: string;
}

export interface FnsSyncStatus {
  configured: true;
  state: "never" | "syncing" | "ok" | "error";
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: { code: string; message: string; at: string } | null;
  needsRepair: FnsRepairItem[];
  notes: number;
  attachments: number;
  fingerprint: string | null;
  pagesRead: number;
  autoWithdrawn: number;
}

export interface FnsSyncReport {
  status: FnsSyncStatus;
  commit: FnsCommitReport;
}

export interface CreateDocumentDraft {
  path: string;
  title: string;
  type: DocKind;
  access: string[];
  appliesTo: AppliesTo;
  content: string;
  confirmOwn: boolean;
}

interface ValidatedNote {
  note: FnsNote;
  raw: string;
  id: string;
}

interface PreparedSnapshot {
  notesSnapshot: FnsNotesSnapshot;
  filesSnapshot: FnsFilesSnapshot;
  notes: FnsCommitNote[];
  attachments: FnsCommitFile[];
  pagesRead: number;
}

function toIso(now: string): string {
  return now;
}

function noteAttachmentNames(raw: string): string[] {
  return parseMarkdownSource(raw).frontmatter.attachments;
}

function rawFrontmatterId(raw: string): string | null {
  const normalized = normalizeMarkdown(raw);
  if (!normalized.startsWith("---\n")) {
    return null;
  }
  const end = normalized.indexOf("\n---", 4);
  if (end < 0) {
    return null;
  }
  const match = /^id:\s*(.*)$/m.exec(normalized.slice(4, end));
  if (!match) {
    return null;
  }
  return (match[1] ?? "").trim().replace(/^["']|["']$/g, "") || null;
}

function validateNotes(notes: FnsNote[]): { valid: ValidatedNote[]; needsRepair: FnsRepairItem[] } {
  const valid: ValidatedNote[] = [];
  const needsRepair: FnsRepairItem[] = [];
  for (const note of notes) {
    try {
      const parsed = parseMarkdownSource(note.content);
      valid.push({ note, raw: parsed.raw, id: parsed.frontmatter.id });
    } catch {
      const rawId = rawFrontmatterId(note.content);
      needsRepair.push({
        path: note.path,
        code: rawId ? "INVALID_STABLE_ID_OR_FRONTMATTER" : "MISSING_STABLE_ID"
      });
    }
  }
  const byId = new Map<string, ValidatedNote[]>();
  for (const entry of valid) {
    const group = byId.get(entry.id) ?? [];
    group.push(entry);
    byId.set(entry.id, group);
  }
  const duplicateIds = new Set<string>();
  for (const [id, group] of byId) {
    if (group.length > 1) {
      duplicateIds.add(id);
      for (const entry of group) {
        needsRepair.push({ path: entry.note.path, code: `DUPLICATE_STABLE_ID:${id}` });
      }
    }
  }
  return {
    valid: valid.filter((entry) => !duplicateIds.has(entry.id)),
    needsRepair: needsRepair.sort((left, right) => left.path.localeCompare(right.path) || left.code.localeCompare(right.code))
  };
}

function decodeUtf8(data: Buffer): string | null {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    return text.includes("\0") ? null : text;
  } catch {
    return null;
  }
}

function mimeForAttachment(name: string, data: Buffer): string | null {
  const lower = name.toLowerCase();
  if (lower.endsWith(".txt")) {
    return decodeUtf8(data) === null ? null : "text/plain";
  }
  if (lower.endsWith(".csv")) {
    return decodeUtf8(data) === null ? null : "text/csv";
  }
  if (lower.endsWith(".svg")) {
    const text = decodeUtf8(data);
    return text !== null && /<svg[\s>]/i.test(text) ? "image/svg+xml" : null;
  }
  if (lower.endsWith(".png")) {
    return data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? "image/png"
      : null;
  }
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff ? "image/jpeg" : null;
  }
  if (lower.endsWith(".webp")) {
    return data.length >= 12 &&
      data.subarray(0, 4).toString("ascii") === "RIFF" &&
      data.subarray(8, 12).toString("ascii") === "WEBP"
      ? "image/webp"
      : null;
  }
  return null;
}

function fnsPathFromMirrorPath(mirrorPath: string): string {
  if (!mirrorPath.startsWith("vault/")) {
    throw new ValidationError("当前文档不是 FNS 镜像来源");
  }
  return validateFnsPath(mirrorPath.slice("vault/".length), "note");
}

function normalizeNewNotePath(input: string): string {
  const stripped = input.trim().replace(/^vault\//, "");
  if (!input.trim().toLowerCase().endsWith(".md")) {
    throw new ValidationError("新文档路径必须以 .md 结尾");
  }
  return validateFnsPath(stripped, "note");
}

function safeSingleLine(value: string, field: string, max = 120): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > max || /[\r\n"\\]/.test(trimmed)) {
    throw new ValidationError(`${field} 不能为空、过长或包含换行/引号/反斜杠`);
  }
  return trimmed;
}

function buildNewDocument(docId: string, draft: CreateDocumentDraft): string {
  const title = safeSingleLine(draft.title, "标题", 120);
  const allowedKinds = new Set<DocKind>(["note", "manual", "reference", "meeting"]);
  if (!allowedKinds.has(draft.type)) {
    throw new ValidationError("文档类型无效");
  }
  if (!Array.isArray(draft.access) || draft.access.length === 0) {
    throw new ValidationError("至少选择一个访问范围");
  }
  const access = [...new Set(draft.access)].sort();
  if (access.some((scope) => !/^[a-z][a-z0-9_-]*:[a-z0-9_-]+$/.test(scope))) {
    throw new ValidationError("访问范围格式无效");
  }
  const applies = Object.entries(draft.appliesTo ?? {});
  if (applies.length === 0) {
    throw new ValidationError("至少填写一个适用范围");
  }
  for (const [key, value] of applies) {
    if (!/^[a-z][a-z0-9_-]*$/.test(key) || typeof value !== "string" || value.trim() === "" || /[\r\n]/.test(value)) {
      throw new ValidationError("适用范围格式无效");
    }
  }
  const yaml = [
    "---",
    `id: ${docId}`,
    `title: ${title}`,
    `type: ${draft.type}`,
    `access: [${access.join(", ")}]`,
    "appliesTo:",
    ...applies.map(([key, value]) => `  ${key}: ${value.trim()}`),
    "attachments: []",
    "tags: []",
    "---",
    ""
  ].join("\n");
  const raw = `${yaml}\n${normalizeMarkdown(draft.content ?? "")}`;
  parseMarkdownSource(raw);
  return raw;
}

export class FnsSyncCoordinator {
  readonly service: CallerWikiService;
  readonly client: FnsClient;
  private clock: () => Date;

  constructor(service: CallerWikiService, client: FnsClient, options: { clock?: () => Date } = {}) {
    this.service = service;
    this.client = client;
    this.clock = options.clock ?? (() => new Date());
  }

  private now(): string {
    return this.clock().toISOString();
  }

  private async setStatus(value: FnsSyncStatus): Promise<void> {
    const existing = await this.service.adapter.getRecord<FnsSyncStatus>("fnsStatus", "status");
    await this.service.adapter.putRecord("fnsStatus", "status", value, existing?.revision ?? null);
  }

  async getStatus(): Promise<FnsSyncStatus> {
    const existing = await this.service.adapter.getRecord<FnsSyncStatus>("fnsStatus", "status");
    return (
      existing?.value ?? {
        configured: true,
        state: "never",
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastError: null,
        needsRepair: [],
        notes: 0,
        attachments: 0,
        fingerprint: null,
        pagesRead: 0,
        autoWithdrawn: 0
      }
    );
  }

  private async prepareSnapshot(): Promise<PreparedSnapshot> {
    let lastChanged: FnsClientError | null = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let notesSnapshot: FnsNotesSnapshot;
      try {
        notesSnapshot = await this.client.fetchConsistentNotes();
      } catch (error) {
        if (error instanceof FnsClientError && error.retryable) {
          lastChanged = error;
          continue;
        }
        throw error;
      }
      const validation = validateNotes(notesSnapshot.notes);
      if (validation.needsRepair.length > 0) {
        const error = new FnsClientError(
          "FNS_SNAPSHOT_NEEDS_REPAIR",
          "FNS 快照存在缺失或重复的稳定 ID；待修复，未提交任何来源变更",
          409
        );
        error.details = { needsRepair: validation.needsRepair };
        throw error;
      }
      const names = [...new Set(validation.valid.flatMap((entry) => noteAttachmentNames(entry.raw)))].sort();
      let filesSnapshot: FnsFilesSnapshot;
      try {
        filesSnapshot = await this.client.fetchConsistentFiles(names);
      } catch (error) {
        if (error instanceof FnsClientError && error.retryable) {
          lastChanged = error;
          continue;
        }
        throw error;
      }
      const attachments: FnsCommitFile[] = [];
      for (const file of filesSnapshot.files) {
        const name = file.path.split("/").pop() ?? "";
        if (!names.includes(name)) {
          throw new FnsClientError("FNS_ATTACHMENT_UNEXPECTED", "FNS 附件与 frontmatter 引用不匹配", 502);
        }
        const mime = mimeForAttachment(name, file.data);
        if (!mime) {
          throw new FnsClientError("FNS_ATTACHMENT_TYPE_FORBIDDEN", `FNS 附件类型或内容未通过安全预览白名单：${name}`, 415);
        }
        attachments.push({ name, data: file.data, mime });
      }
      let after: FnsNotesSnapshot;
      try {
        after = await this.client.fetchConsistentNotes();
      } catch (error) {
        if (error instanceof FnsClientError && error.retryable) {
          lastChanged = error;
          continue;
        }
        throw error;
      }
      if (after.fingerprint !== notesSnapshot.fingerprint) {
        lastChanged = new FnsClientError("FNS_SNAPSHOT_CHANGED", "FNS 笔记列表在完整快照读取期间发生变化", 502, null, true);
        continue;
      }
      return {
        notesSnapshot,
        filesSnapshot,
        notes: validation.valid.map((entry) => ({
          path: entry.note.path,
          raw: entry.raw,
          fnsRevision: entry.note.revision,
          fnsPathHash: entry.note.pathHash ?? null
        })),
        attachments,
        pagesRead: notesSnapshot.pagesRead + filesSnapshot.pagesRead + after.pagesRead
      };
    }
    throw lastChanged ?? new FnsClientError("FNS_SNAPSHOT_CHANGED", "FNS 快照在重试后仍不一致", 502);
  }

  /**
   * The only FNS snapshot entry point. Any pagination/business/protocol error leaves
   * previously committed sources and published knowledge untouched.
   */
  async sync(): Promise<FnsSyncReport> {
    return this.service.adapter.withLock("fns-sync", async () => {
      const previous = await this.getStatus();
      const attemptAt = this.now();
      await this.setStatus({
        ...previous,
        state: "syncing",
        lastAttemptAt: attemptAt,
        lastError: null
      });
      try {
        const prepared = await this.prepareSnapshot();
        const commit = await this.service.commitFnsSnapshot({
          notes: prepared.notes,
          attachments: prepared.attachments,
          snapshotFingerprint: `notes:${prepared.notesSnapshot.fingerprint};files:${prepared.filesSnapshot.fingerprint}`
        });
        const status: FnsSyncStatus = {
          configured: true,
          state: "ok",
          lastAttemptAt: attemptAt,
          lastSuccessAt: this.now(),
          lastError: null,
          needsRepair: [],
          notes: prepared.notes.length,
          attachments: prepared.attachments.length,
          fingerprint: commit.reconcile.scanned === prepared.notes.length
            ? `notes:${prepared.notesSnapshot.fingerprint};files:${prepared.filesSnapshot.fingerprint}`
            : null,
          pagesRead: prepared.pagesRead,
          autoWithdrawn: commit.revokedItemIds.length
        };
        await this.setStatus(status);
        return { status, commit };
      } catch (error) {
        const safe =
          error instanceof FnsClientError
            ? { code: error.code, message: error.message, at: this.now() }
            : { code: "FNS_SYNC_FAILED", message: "FNS 快照同步失败；未提交部分结果", at: this.now() };
        const repair =
          error instanceof FnsClientError &&
          error.code === "FNS_SNAPSHOT_NEEDS_REPAIR" &&
          error.details &&
          Array.isArray(error.details.needsRepair)
            ? (error.details.needsRepair as FnsRepairItem[])
            : [];
        await this.setStatus({
          ...previous,
          state: "error",
          lastAttemptAt: attemptAt,
          lastError: safe,
          needsRepair: repair,
          autoWithdrawn: 0
        });
        if (error instanceof FnsClientError) {
          if (repair.length > 0) {
            error.details = { needsRepair: repair };
          }
          throw error;
        }
        if (error instanceof ConflictError) {
          throw error;
        }
        throw new FnsClientError("FNS_SYNC_FAILED", "FNS 快照同步失败；未提交部分结果", 503);
      }
    });
  }

  async compileCandidates(): Promise<{ sync: FnsSyncReport; compile: Awaited<ReturnType<CallerWikiService["compileCandidates"]>> }> {
    const sync = await this.sync();
    const compile = await this.service.compileCandidates();
    return { sync, compile };
  }

  async saveDocument(
    principal: Principal,
    docId: string,
    input: { baseRevision: number; content: string }
  ): Promise<Awaited<ReturnType<CallerWikiService["getDoc"]>>> {
    if (!Number.isInteger(input.baseRevision) || input.baseRevision < 1) {
      throw new ValidationError("baseRevision 必须为正整数");
    }
    if (typeof input.content !== "string") {
      throw new ValidationError("content 必须为 Markdown 字符串");
    }
    const current = await this.service.getDoc(principal, docId);
    if (current.revision !== input.baseRevision) {
      throw new ConflictError("REVISION_CONFLICT", "版本冲突：网页编辑基于旧 revision，已拒绝静默覆盖", {
        docId,
        expectedRevision: input.baseRevision,
        currentRevision: current.revision,
        currentContent: current.content,
        currentHash: current.contentHash,
        path: current.path
      });
    }
    const parsed = parseMarkdownSource(input.content);
    if (parsed.frontmatter.id !== docId) {
      throw new ValidationError("稳定 ID 不可通过网页编辑更改");
    }
    const currentAttachmentNames = new Set(current.attachments.map((attachment) => attachment.name));
    for (const name of parsed.frontmatter.attachments) {
      if (!currentAttachmentNames.has(name)) {
        throw new ValidationError("网页编辑不能新增未知附件；附件上传不在 P1 REST 契约内，请使用 FNS 原生客户端");
      }
    }
    if (sha256Hex(parsed.raw) === current.contentHash) {
      return current;
    }
    const meta = await this.service.getSourceSyncMeta(docId);
    if (!meta) {
      throw new ConflictError("FNS_SOURCE_UNKNOWN", "当前文档没有 FNS 同步元数据；请先完成一次 FNS 同步再编辑");
    }
    const fnsPath = fnsPathFromMirrorPath(current.path);
    await this.client.updateNote(fnsPath, parsed.raw, meta.fnsRevision);
    await this.sync();
    return this.service.getDoc(principal, docId);
  }

  async createDocument(
    principal: Principal,
    draft: CreateDocumentDraft
  ): Promise<Awaited<ReturnType<CallerWikiService["getDoc"]>>> {
    if (draft.confirmOwn !== true) {
      throw new ValidationError("创建新文档必须显式确认这是当前用户自己的新文档（confirmOwn=true）");
    }
    if (!Array.isArray(draft.access) || draft.access.length === 0 || draft.access.some((scope) => !principal.scopes.includes(scope))) {
      throw new ForbiddenError("只能为自己有权访问的范围创建新文档");
    }
    const fnsPath = normalizeNewNotePath(draft.path);
    const allSnapshots = await this.service.listLatestSnapshots();
    if (
      allSnapshots.some(
        (snapshot) =>
          snapshot.present && folderPathKey(documentRelativePath(snapshot.path)) === folderPathKey(fnsPath)
      )
    ) {
      throw new ConflictError("SOURCE_ALREADY_EXISTS", "该路径已有文档，不能静默覆盖", { path: fnsPath });
    }
    const access = [...new Set(draft.access)].sort();
    const parent = folderOfDocumentPath(fnsPath);
    const candidateFolders = [parent, ...ancestorFolderPaths(parent)].filter(Boolean);
    for (const folderPath of candidateFolders) {
      const metaRecord = await this.service.adapter.getRecord<FolderMeta>("folders", folderMetaKey(folderPath));
      if (metaRecord) {
        if (!sameScopeSet(access, metaRecord.value.access) || !coversScopes(principal.scopes, metaRecord.value.access)) {
          throw new ConflictError("FOLDER_SCOPE_MISMATCH", "新文档必须与所在文件夹保持一致且可管理的访问范围");
        }
        break;
      }
      const directDocs = allSnapshots.filter(
        (snapshot) =>
          snapshot.present &&
          folderOfDocumentPath(snapshot.path).toLowerCase() === folderPathKey(folderPath)
      );
      if (directDocs.length > 0) {
        const first = [...directDocs[0]!.access].sort();
        if (directDocs.every((doc) => sameScopeSet(doc.access, first)) && !sameScopeSet(access, first)) {
          throw new ConflictError("FOLDER_SCOPE_MISMATCH", "新文档访问范围与所在文件夹的文档范围不一致");
        }
        break;
      }
    }
    const docId = `doc-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const raw = buildNewDocument(docId, draft);
    await this.client.createNote(fnsPath, raw);
    await this.sync();
    return this.service.getDoc(principal, docId);
  }

  async renameDocument(
    principal: Principal,
    docId: string,
    newPathInput: string,
    baseRevision: number
  ): Promise<Awaited<ReturnType<CallerWikiService["getDoc"]>> & { linkRepair?: LinkRepairReport }> {
    const current = await this.service.getDoc(principal, docId);
    if (current.revision !== baseRevision) {
      throw new ConflictError("REVISION_CONFLICT", "版本冲突：改名前请重新加载当前文档", {
        docId,
        expectedRevision: baseRevision,
        currentRevision: current.revision,
        currentContent: current.content
      });
    }
    const newPath = normalizeNewNotePath(newPathInput);
    const oldPath = fnsPathFromMirrorPath(current.path);
    if (newPath === oldPath) {
      return current;
    }
    if (folderPathKey(newPath) === folderPathKey(oldPath)) {
      throw new ConflictError("SOURCE_CASE_CONFLICT", "目标路径只改变了大小写；请使用不同的名称，避免大小写不敏感文件系统发生碰撞");
    }
    const snapshots = await this.service.listLatestSnapshots();
    const targetKey = folderPathKey(newPath);
    for (const snapshot of snapshots) {
      if (!snapshot.present || snapshot.docId === docId) continue;
      const relative = fnsPathFromMirrorPath(snapshot.path);
      if (folderPathKey(relative) === targetKey) {
        throw new ConflictError("SOURCE_ALREADY_EXISTS", "目标路径已有文档，未执行改名或移动", { path: newPath });
      }
      for (const ancestor of ancestorFolderPaths(newPath)) {
        if (folderPathKey(relative) === `${folderPathKey(ancestor)}.md`) {
          throw new ConflictError("SOURCE_PREFIX_CONFLICT", "目标文件夹路径与已有文档冲突，未执行改名或移动", {
            path: newPath
          });
        }
      }
    }
    const targetParent = folderOfDocumentPath(newPath);
    for (const candidateFolder of [targetParent, ...ancestorFolderPaths(targetParent)].filter(Boolean)) {
      const metaRecord = await this.service.adapter.getRecord<FolderMeta>(
        "folders",
        folderMetaKey(candidateFolder)
      );
      if (metaRecord) {
        if (
          !sameScopeSet(current.access, metaRecord.value.access) ||
          !coversScopes(principal.scopes, metaRecord.value.access)
        ) {
          throw new ConflictError("FOLDER_SCOPE_MISMATCH", "目标文件夹的访问范围与文档不一致，未执行移动");
        }
        break;
      }
      const directDocs = snapshots.filter(
        (snapshot) =>
          snapshot.present &&
          folderOfDocumentPath(snapshot.path).toLowerCase() === folderPathKey(candidateFolder)
      );
      if (directDocs.length > 0) {
        const first = [...directDocs[0]!.access].sort();
        if (directDocs.every((doc) => sameScopeSet(doc.access, first)) && !sameScopeSet(current.access, first)) {
          throw new ConflictError("FOLDER_SCOPE_MISMATCH", "目标文件夹的文档访问范围与当前文档不一致，未执行移动");
        }
        break;
      }
    }
    const folderTree = await this.client.fetchFolderTree();
    const targetFolderKey = folderPathKey(newPath.replace(/\.md$/i, ""));
    const conflictsWithFolder = (nodes: typeof folderTree.folders): boolean =>
      nodes.some((node) => {
        const key = folderPathKey(node.path);
        return (
          key === targetKey ||
          key === targetFolderKey ||
          isSameOrDescendantPath(targetKey, node.path) ||
          conflictsWithFolder(node.children)
        );
      });
    if (conflictsWithFolder(folderTree.folders)) {
      throw new ConflictError("SOURCE_FOLDER_CONFLICT", "目标路径与现有文件夹冲突，未执行改名或移动", { path: newPath });
    }
    const meta = await this.service.getSourceSyncMeta(docId);
    if (!meta) {
      throw new ConflictError("FNS_SOURCE_UNKNOWN", "当前文档没有 FNS 同步元数据，不能改名");
    }
    await this.client.renameNote(oldPath, newPath, meta.fnsRevision);
    await this.sync();
    const linkRepair = await repairLinksAfterMoves(
      this.service,
      this,
      principal,
      [{ docId, fromPath: oldPath, toPath: newPath }],
      [...current.access]
    );
    const renamed = await this.service.getDoc(principal, docId);
    return { ...renamed, linkRepair };
  }

  async deleteDocument(
    principal: Principal,
    docId: string,
    baseRevision: number
  ): Promise<{ docId: string; deleted: true; revokedItemIds: string[] }> {
    const current = await this.service.getDoc(principal, docId);
    if (current.revision !== baseRevision) {
      throw new ConflictError("REVISION_CONFLICT", "版本冲突：删除前请重新加载当前文档", {
        docId,
        expectedRevision: baseRevision,
        currentRevision: current.revision
      });
    }
    const meta = await this.service.getSourceSyncMeta(docId);
    if (!meta || !meta.fnsPathHash) {
      throw new ConflictError("FNS_SOURCE_UNKNOWN", "缺少 FNS pathHash/revision，拒绝无条件删除");
    }
    const fnsPath = fnsPathFromMirrorPath(current.path);
    await this.client.deleteNote(fnsPath, meta.fnsPathHash, meta.fnsRevision);
    const synced = await this.sync();
    return { docId, deleted: true, revokedItemIds: synced.commit.revokedItemIds };
  }
}
