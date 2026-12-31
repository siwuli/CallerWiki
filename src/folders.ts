import { randomUUID } from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, CallerWikiError } from "./errors.ts";
import {
  FnsClientError,
  type FnsFileListEntry,
  type FnsFolderNode,
  type FnsNote
} from "./fns-client.ts";
import type { FnsSyncCoordinator } from "./fns-sync.ts";
import {
  ancestorFolderPaths,
  coversScopes,
  documentRelativePath,
  folderMetaKey,
  folderOfDocumentPath,
  folderPathKey,
  isSameOrDescendantPath,
  isStrictDescendantPath,
  normalizeFolderPath,
  normalizeScopeList,
  replaceFolderPrefix,
  sameScopeSet,
  type FolderExplorer,
  type FolderExplorerDocument,
  type FolderExplorerNode,
  type FolderMeta,
  type PendingFolderOperation
} from "./folder-domain.ts";
import { parseMarkdownSource } from "./frontmatter.ts";
import { repairLinksAfterMoves } from "./link-repair.ts";
import { canAccess } from "./search.ts";
import type { CallerWikiService } from "./service.ts";
import type { Principal, SourceSnapshot } from "./types.ts";
import type { LinkRepairMove, LinkRepairReport } from "./wiki-links.ts";

const OPERATION_COLLECTION = "folderOperations";

export interface CreateFolderInput {
  path: string;
  access: string[];
  confirmOwn: boolean;
}

export interface MoveFolderInput {
  path: string;
  newPath: string;
}

interface FolderStepBase {
  status: "pending" | "done";
}

interface FolderCreateStep extends FolderStepBase {
  kind: "folder-create";
  path: string;
}

interface FolderDeleteStep extends FolderStepBase {
  kind: "folder-delete";
  path: string;
  existedBefore: boolean;
}

interface FolderNoteStep extends FolderStepBase {
  kind: "note-move";
  docId: string;
  title: string;
  fromPath: string;
  toPath: string;
  fromRevision: number;
  toRevision?: number;
  toPathHash?: string;
}

interface FolderMetaStep extends FolderStepBase {
  kind: "folder-meta";
  fromPath: string;
  toPath: string;
  ownerId: string;
  access: string[];
  createdAt: string;
}

type FolderOperationStep = FolderCreateStep | FolderDeleteStep | FolderNoteStep | FolderMetaStep;

type FolderOperationState = "applying" | "rolling_back" | "recovery_required" | "completed" | "rolled_back";

interface FolderOperationRecord {
  version: 1;
  id: string;
  kind: "folder-move";
  ownerId: string;
  access: string[];
  fromPath: string;
  toPath: string;
  state: FolderOperationState;
  recoveryAction: "forward" | "rollback" | null;
  steps: FolderOperationStep[];
  createdAt: string;
  updatedAt: string;
  lastError?: { code: string; message: string; at: string };
  result?: { movedDocuments: number; movedFolders: number; linkRepair: LinkRepairReport };
}

interface OperationContext {
  op: FolderOperationRecord;
  revision: number;
}

interface SourceAnalysis {
  scope: string[];
  docs: SourceSnapshot[];
  metas: FolderMeta[];
  sourceFolders: string[];
}

interface MovePlan {
  steps: FolderOperationStep[];
  scope: string[];
  movedDocuments: number;
  movedFolders: number;
}

interface BuiltMovePlan extends MovePlan {
  fromPath: string;
  toPath: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function flattenFolders(nodes: FnsFolderNode[], output: string[] = []): string[] {
  for (const node of nodes) {
    output.push(node.path);
    flattenFolders(node.children, output);
  }
  return output;
}

function depthOf(folderPath: string): number {
  return folderPath.split("/").length;
}

function sortFolders(paths: string[], deepestFirst = false): string[] {
  return [...new Set(paths)].sort((left, right) => {
    const depth = depthOf(left) - depthOf(right);
    if (depth !== 0) return deepestFirst ? -depth : depth;
    return left.localeCompare(right);
  });
}

function folderDocumentsUnder(
  snapshots: SourceSnapshot[],
  folderPath: string
): Array<{ snapshot: SourceSnapshot; relativePath: string }> {
  return snapshots
    .filter((snapshot) => snapshot.present && snapshot.raw !== null)
    .map((snapshot) => ({ snapshot, relativePath: documentRelativePath(snapshot.path) }))
    .filter((entry) => isSameOrDescendantPath(folderPath, entry.relativePath))
    .sort((left, right) => left.relativePath.localeCompare(right.relativePath));
}

function operationView(record: FolderOperationRecord): Record<string, unknown> {
  return {
    id: record.id,
    fromPath: record.fromPath,
    toPath: record.toPath,
    state: record.state,
    recoveryAction: record.recoveryAction,
    updatedAt: record.updatedAt,
    ...(record.result ? { result: record.result } : {}),
    ...(record.lastError ? { lastError: record.lastError } : {})
  };
}

function safeOperationError(error: unknown): { code: string; message: string; at: string } {
  if (error instanceof CallerWikiError) {
    return { code: error.code, message: error.message, at: nowIso() };
  }
  return { code: "FOLDER_OPERATION_FAILED", message: "文件夹操作失败；未报告成功", at: nowIso() };
}

/**
 * Folder Explorer backend. FNS remains authoritative for folder existence and
 * Markdown paths. Local records only hold scoped ownership metadata and a
 * resumable journal for composed folder moves.
 */
export class FolderManager {
  readonly service: CallerWikiService;
  readonly fns: FnsSyncCoordinator;

  constructor(service: CallerWikiService, fns: FnsSyncCoordinator) {
    this.service = service;
    this.fns = fns;
  }

  private async loadOperations(): Promise<Array<{ record: FolderOperationRecord; revision: number }>> {
    const records = await this.service.adapter.listRecords<FolderOperationRecord>(OPERATION_COLLECTION);
    return records.map((entry) => ({ record: entry.value, revision: entry.revision }));
  }

  private async saveOperation(context: OperationContext): Promise<void> {
    context.op.updatedAt = nowIso();
    const saved = await this.service.adapter.putRecord(
      OPERATION_COLLECTION,
      context.op.id,
      context.op,
      context.revision
    );
    context.revision = saved.revision;
  }

  private async assertNoPendingOperation(principal: Principal): Promise<void> {
    const pending = (await this.loadOperations()).find(
      (entry) =>
        entry.record.ownerId === principal.id &&
        ["applying", "rolling_back", "recovery_required"].includes(entry.record.state)
    );
    if (pending) {
      throw new ConflictError(
        "FOLDER_RECOVERY_PENDING",
        "存在未完成的文件夹操作，请先继续或回滚后再执行新的文件夹改动。",
        { operationId: pending.record.id }
      );
    }
  }

  private async analyzeSource(
    principal: Principal,
    fromPath: string,
    docsAll: SourceSnapshot[],
    metas: FolderMeta[],
    nativePaths: string[],
    files: FnsFileListEntry[]
  ): Promise<SourceAnalysis> {
    const rootMeta = metas.find((meta) => meta.path === fromPath) ?? null;
    const docsUnder = folderDocumentsUnder(docsAll, fromPath);
    const nativeUnder = nativePaths.filter((candidate) => isSameOrDescendantPath(fromPath, candidate));
    let scope: string[];
    if (rootMeta) {
      if (!canAccess(rootMeta.access, principal.scopes)) {
        throw new NotFoundError("文件夹不存在或当前身份无权访问");
      }
      if (!coversScopes(principal.scopes, rootMeta.access) || rootMeta.ownerId !== principal.id) {
        throw new ForbiddenError("只能管理由当前身份拥有且范围覆盖的文件夹");
      }
      scope = [...rootMeta.access].sort();
    } else {
      if (docsUnder.length === 0) {
        throw new NotFoundError("文件夹不存在或当前身份无权访问");
      }
      scope = [...docsUnder[0]!.snapshot.access].sort();
      if (!coversScopes(principal.scopes, scope)) {
        throw new ForbiddenError("只能管理同一访问范围内的文件夹");
      }
    }
    if (
      docsUnder.some(
        (entry) =>
          entry.snapshot.raw === null ||
          !canAccess(entry.snapshot.access, principal.scopes) ||
          !sameScopeSet(entry.snapshot.access, scope)
      )
    ) {
      throw new ConflictError(
        "FOLDER_SCOPE_MISMATCH",
        "文件夹包含不同访问范围或当前不可管理的内容，未执行任何改动。"
      );
    }
    const metasUnder = metas.filter((meta) => isSameOrDescendantPath(fromPath, meta.path));
    if (
      metasUnder.some(
        (meta) => meta.ownerId !== principal.id || !sameScopeSet(meta.access, scope)
      )
    ) {
      throw new ConflictError(
        "FOLDER_SCOPE_MISMATCH",
        "文件夹包含不同访问范围或当前不可管理的内容，未执行任何改动。"
      );
    }
    if (files.some((file) => isSameOrDescendantPath(fromPath, file.path))) {
      throw new ConflictError(
        "FOLDER_HAS_ATTACHMENTS",
        "文件夹包含附件或未纳入整体移动的文件，未执行任何改动。"
      );
    }
    for (const nativePath of nativeUnder) {
      if (nativePath === fromPath) continue;
      const hasMeta = metasUnder.some((meta) => meta.path === nativePath);
      const hasDocs = docsUnder.some((entry) => isSameOrDescendantPath(nativePath, entry.relativePath));
      if (!hasMeta && !hasDocs) {
        throw new ConflictError(
          "FOLDER_HAS_UNMANAGED_SUBFOLDER",
          "文件夹包含未纳入同一范围管理的子文件夹，未执行任何改动。"
        );
      }
    }

    const sourcePaths = new Set<string>([...nativeUnder, ...metasUnder.map((meta) => meta.path)]);
    const minimumDepth = depthOf(fromPath);
    for (const entry of docsUnder) {
      const parent = folderOfDocumentPath(entry.relativePath);
      const parts = parent.split("/");
      for (let index = minimumDepth; index <= parts.length; index += 1) {
        sourcePaths.add(parts.slice(0, index).join("/"));
      }
    }
    return {
      scope,
      docs: docsUnder.map((entry) => entry.snapshot),
      metas: metasUnder,
      sourceFolders: sortFolders([...sourcePaths])
    };
  }

  private async buildMovePlan(
    principal: Principal,
    fromPathInput: unknown,
    toPathInput: unknown
  ): Promise<BuiltMovePlan> {
    const fromPath = normalizeFolderPath(fromPathInput, "原文件夹路径");
    const toPath = normalizeFolderPath(toPathInput, "目标文件夹路径");
    if (fromPath === toPath) {
      throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标文件夹与原文件夹相同");
    }
    if (
      isSameOrDescendantPath(fromPath, toPath) ||
      isSameOrDescendantPath(toPath, fromPath)
    ) {
      throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标文件夹不能是原文件夹本身、子文件夹或父文件夹");
    }
    const [snapshots, metaRecords, tree, files, notes] = await Promise.all([
      this.service.listLatestSnapshots(),
      this.service.adapter.listRecords<FolderMeta>("folders"),
      this.fns.client.fetchFolderTree(),
      this.fns.client.listAllFiles(),
      this.fns.client.listAllNotes()
    ]);
    const docsAll = snapshots.filter((snapshot) => snapshot.present && snapshot.raw !== null);
    const metas = metaRecords.map((record) => record.value);
    const nativePaths = flattenFolders(tree.folders);
    const analysis = await this.analyzeSource(principal, fromPath, docsAll, metas, nativePaths, files);
    const syncMetaByDoc = new Map<string, Awaited<ReturnType<CallerWikiService["getSourceSyncMeta"]>>>();
    for (const doc of analysis.docs) {
      syncMetaByDoc.set(doc.docId, await this.service.getSourceSyncMeta(doc.docId));
    }

    const targetKey = folderPathKey(toPath);
    const targetPrefixes = [...ancestorFolderPaths(toPath), toPath];
    const targetConflictsWithDocument = (relativePath: string): boolean => {
      const key = folderPathKey(relativePath);
      return (
        isSameOrDescendantPath(toPath, relativePath) ||
        targetPrefixes.some((prefix) => key === `${folderPathKey(prefix)}.md`)
      );
    };
    if (nativePaths.some((candidate) => isSameOrDescendantPath(toPath, candidate))) {
      throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标路径已存在文件夹或其子文件夹，未执行任何改动");
    }
    if (docsAll.some((doc) => targetConflictsWithDocument(documentRelativePath(doc.path)))) {
      throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标路径已有文档或路径前缀冲突，未执行任何改动");
    }
    if (
      files.some((file) => {
        const key = folderPathKey(file.path);
        return (
          isSameOrDescendantPath(toPath, file.path) ||
          key === targetKey ||
          targetPrefixes.some((prefix) => key === folderPathKey(prefix))
        );
      })
    ) {
      throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标路径已有文件或路径前缀冲突，未执行任何改动");
    }
    const destinationDocs = analysis.docs.map((doc) =>
      replaceFolderPrefix(documentRelativePath(doc.path), fromPath, toPath)
    );
    const allDocKeys = new Set(docsAll.map((doc) => folderPathKey(documentRelativePath(doc.path))));
    const allFileKeys = new Set(files.map((file) => folderPathKey(file.path)));
    if (destinationDocs.some((candidate) => allDocKeys.has(folderPathKey(candidate)) || allFileKeys.has(folderPathKey(candidate)))) {
      throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标文档路径与现有内容冲突，未执行任何改动");
    }
    if (
      analysis.docs.some((doc) => {
        const relative = documentRelativePath(doc.path);
        const sourceMeta = syncMetaByDoc.get(doc.docId);
        const note = notes.find((entry) => folderPathKey(entry.path) === folderPathKey(relative));
        return !sourceMeta || !note || note.revision !== sourceMeta.fnsRevision;
      })
    ) {
      throw new ConflictError("FOLDER_OPERATION_CONFLICT", "文档在预检期间发生变化，请重新加载后再试");
    }

    const sourceNativeSet = new Set(nativePaths);
    const steps: FolderOperationStep[] = [];
    for (const sourceFolder of sortFolders(analysis.sourceFolders)) {
      steps.push({
        kind: "folder-create",
        path: replaceFolderPrefix(sourceFolder, fromPath, toPath),
        status: "pending"
      });
    }
    for (const doc of analysis.docs) {
      const relative = documentRelativePath(doc.path);
      const syncMeta = syncMetaByDoc.get(doc.docId);
      if (!syncMeta || !Number.isInteger(syncMeta.fnsRevision) || syncMeta.fnsRevision < 1) {
        throw new ConflictError("FOLDER_SOURCE_INCOMPLETE", "文档缺少 FNS revision 元数据，未执行任何改动");
      }
      steps.push({
        kind: "note-move",
        docId: doc.docId,
        title: doc.title,
        fromPath: relative,
        toPath: replaceFolderPrefix(relative, fromPath, toPath),
        fromRevision: syncMeta.fnsRevision,
        status: "pending"
      });
    }
    for (const sourceFolder of sortFolders(analysis.sourceFolders, true)) {
      steps.push({
        kind: "folder-delete",
        path: sourceFolder,
        existedBefore: sourceNativeSet.has(sourceFolder),
        status: "pending"
      });
    }
    for (const meta of analysis.metas.sort((left, right) => depthOf(left.path) - depthOf(right.path))) {
      steps.push({
        kind: "folder-meta",
        fromPath: meta.path,
        toPath: replaceFolderPrefix(meta.path, fromPath, toPath),
        ownerId: meta.ownerId,
        access: [...meta.access],
        createdAt: meta.createdAt,
        status: "pending"
      });
    }
    return {
      fromPath,
      toPath,
      scope: analysis.scope,
      steps,
      movedDocuments: analysis.docs.length,
      movedFolders: analysis.sourceFolders.length
    };
  }

  async listTree(principal: Principal): Promise<FolderExplorer> {
    const [snapshots, metaRecords, tree, operations] = await Promise.all([
      this.service.listLatestSnapshots(),
      this.service.adapter.listRecords<FolderMeta>("folders"),
      this.fns.client.fetchFolderTree(),
      this.loadOperations()
    ]);
    let files: FnsFileListEntry[] | null = null;
    try {
      files = await this.fns.client.listAllFiles();
    } catch {
      files = null;
    }
    const docsAll = snapshots.filter((snapshot) => snapshot.present && snapshot.raw !== null);
    const nativePaths = flattenFolders(tree.folders);
    const nativeSet = new Set(nativePaths);
    const metas = metaRecords.map((record) => record.value);
    const visibleDocs = docsAll.filter((doc) => canAccess(doc.access, principal.scopes));
    const visibleMeta = metas.filter(
      (meta) =>
        canAccess(meta.access, principal.scopes) &&
        (nativeSet.has(meta.path) ||
          visibleDocs.some((doc) => isSameOrDescendantPath(meta.path, documentRelativePath(doc.path))))
    );
    const visibleMetaByPath = new Map(visibleMeta.map((meta) => [meta.path, meta]));

    const relevant = new Set<string>();
    const addWithAncestors = (folderPath: string): void => {
      if (!folderPath) return;
      for (const candidate of [...ancestorFolderPaths(folderPath), folderPath]) {
        relevant.add(candidate);
      }
    };
    for (const doc of visibleDocs) {
      addWithAncestors(folderOfDocumentPath(documentRelativePath(doc.path)));
    }
    for (const meta of visibleMeta) {
      addWithAncestors(meta.path);
    }

    const explorerDocs: FolderExplorerDocument[] = visibleDocs.map((doc) => ({
      docId: doc.docId,
      title: doc.title,
      path: documentRelativePath(doc.path),
      revision: doc.revision,
      type: doc.type,
      access: [...doc.access],
      updatedAt: doc.createdAt ?? null
    }));
    const visibleExplorerDocs = explorerDocs;
    const nodeMap = new Map<string, FolderExplorerNode>();
    for (const folderPath of [...relevant].sort((left, right) => depthOf(left) - depthOf(right) || left.localeCompare(right))) {
      const meta = visibleMetaByPath.get(folderPath);
      let canManage = false;
      if (files !== null) {
        try {
          await this.analyzeSource(principal, folderPath, docsAll, metas, nativePaths, files);
          canManage = true;
        } catch {
          canManage = false;
        }
      }
      nodeMap.set(folderPath, {
        path: folderPath,
        name: folderPath.split("/").pop() ?? folderPath,
        access: meta ? [...meta.access] : null,
        owner: Boolean(meta && meta.ownerId === principal.id),
        canManage,
        canCreateDocument: canManage,
        updatedAt: meta?.updatedAt ?? null,
        documents: [],
        children: []
      });
    }
    const rootDocuments: FolderExplorerDocument[] = [];
    for (const doc of visibleExplorerDocs) {
      const parent = folderOfDocumentPath(doc.path);
      const node = parent ? nodeMap.get(parent) : undefined;
      if (node) {
        node.documents.push(doc);
        if (doc.updatedAt && (!node.updatedAt || doc.updatedAt > node.updatedAt)) node.updatedAt = doc.updatedAt;
      } else {
        rootDocuments.push(doc);
      }
    }
    const roots: FolderExplorerNode[] = [];
    for (const node of [...nodeMap.values()].sort((left, right) => depthOf(left.path) - depthOf(right.path) || left.path.localeCompare(right.path))) {
      const parent = folderOfDocumentPath(node.path);
      if (parent && nodeMap.has(parent)) {
        nodeMap.get(parent)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    const propagateUpdatedAt = (node: FolderExplorerNode): void => {
      for (const child of node.children) {
        propagateUpdatedAt(child);
        if (child.updatedAt && (!node.updatedAt || child.updatedAt > node.updatedAt)) {
          node.updatedAt = child.updatedAt;
        }
      }
      node.documents.sort((left, right) => left.title.localeCompare(right.title, "zh-CN"));
      node.children.sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));
    };
    for (const root of roots) propagateUpdatedAt(root);
    roots.sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));
    rootDocuments.sort((left, right) => left.title.localeCompare(right.title, "zh-CN"));

    const pendingOperations: PendingFolderOperation[] = operations
      .filter(
        (entry) =>
          entry.record.ownerId === principal.id &&
          ["applying", "rolling_back", "recovery_required"].includes(entry.record.state)
      )
      .map((entry) => ({
        id: entry.record.id,
        fromPath: entry.record.fromPath,
        toPath: entry.record.toPath,
        state: entry.record.state,
        recoveryAction: entry.record.recoveryAction,
        updatedAt: entry.record.updatedAt
      }));
    return { folders: roots, rootDocuments, pendingOperations };
  }

  async createFolder(
    principal: Principal,
    input: CreateFolderInput
  ): Promise<{ path: string; access: string[]; owner: true }> {
    if (input.confirmOwn !== true) {
      throw new ConflictError("FOLDER_OWNERSHIP_NOT_CONFIRMED", "创建文件夹需要显式确认由当前身份管理");
    }
    const folderPath = normalizeFolderPath(input.path);
    const access = normalizeScopeList(input.access);
    if (!coversScopes(principal.scopes, access)) {
      throw new ForbiddenError("只能创建自己有权覆盖的访问范围的文件夹");
    }
    return this.service.adapter.withLock("folder-ops", async () => {
      await this.assertNoPendingOperation(principal);
      const [snapshots, metaRecords, tree, files] = await Promise.all([
        this.service.listLatestSnapshots(),
        this.service.adapter.listRecords<FolderMeta>("folders"),
        this.fns.client.fetchFolderTree(),
        this.fns.client.listAllFiles()
      ]);
      const docsAll = snapshots.filter((snapshot) => snapshot.present && snapshot.raw !== null);
      const nativePaths = flattenFolders(tree.folders);
      const metas = metaRecords.map((record) => record.value);
      const key = folderPathKey(folderPath);
      if (nativePaths.some((candidate) => folderPathKey(candidate) === key)) {
        throw new ConflictError("FOLDER_ALREADY_EXISTS", "目标路径已存在文件夹");
      }
      if (nativePaths.some((candidate) => isSameOrDescendantPath(folderPath, candidate) && folderPathKey(candidate) !== key)) {
        throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标路径与已有子文件夹冲突");
      }
      const prefixes = [...ancestorFolderPaths(folderPath), folderPath];
      if (
        docsAll.some((doc) => {
          const relative = documentRelativePath(doc.path);
          const docKey = folderPathKey(relative);
          return (
            prefixes.some((prefix) => docKey === `${folderPathKey(prefix)}.md`) ||
            docKey === key ||
            docKey === `${key}.md`
          );
        }) ||
        files.some((file) => {
          const fileKey = folderPathKey(file.path);
          return isSameOrDescendantPath(folderPath, file.path) || prefixes.some((prefix) => fileKey === folderPathKey(prefix));
        })
      ) {
        throw new ConflictError("FOLDER_TARGET_CONFLICT", "目标路径与已有文档或文件冲突");
      }
      for (const ancestor of ancestorFolderPaths(folderPath)) {
        const ancestorMeta = metas.find((meta) => meta.path === ancestor);
        if (ancestorMeta) {
          if (
            ancestorMeta.ownerId !== principal.id ||
            !coversScopes(principal.scopes, ancestorMeta.access) ||
            !sameScopeSet(ancestorMeta.access, access)
          ) {
            throw new ConflictError("FOLDER_SCOPE_MISMATCH", "子文件夹访问范围必须与父文件夹一致");
          }
        }
      }
      const docsUnder = folderDocumentsUnder(docsAll, folderPath);
      if (
        docsUnder.some(
          (entry) =>
            !sameScopeSet(entry.snapshot.access, access) ||
            !coversScopes(principal.scopes, entry.snapshot.access)
        )
      ) {
        throw new ConflictError("FOLDER_SCOPE_MISMATCH", "目标路径已有不同范围或不可管理的内容");
      }
      const parent = folderOfDocumentPath(folderPath);
      if (parent) {
        const candidateParents = [parent, ...ancestorFolderPaths(parent)].filter(Boolean);
        for (const candidate of candidateParents) {
          const candidateMeta = metas.find((meta) => meta.path === candidate);
          if (candidateMeta) {
            if (!sameScopeSet(candidateMeta.access, access) || !coversScopes(principal.scopes, candidateMeta.access)) {
              throw new ConflictError("FOLDER_SCOPE_MISMATCH", "子文件夹访问范围必须与父文件夹一致");
            }
            break;
          }
          const directDocs = docsAll.filter(
            (doc) => folderPathKey(folderOfDocumentPath(doc.path)) === folderPathKey(candidate)
          );
          if (directDocs.length > 0) {
            if (
              directDocs.every((doc) => sameScopeSet(doc.access, directDocs[0]!.access)) &&
              !sameScopeSet(directDocs[0]!.access, access)
            ) {
              throw new ConflictError("FOLDER_SCOPE_MISMATCH", "子文件夹访问范围必须与所在文件夹的文档范围一致");
            }
            break;
          }
        }
      }
      const metaKey = folderMetaKey(folderPath);
      const existingMeta = metaRecords.find((entry) => entry.key === metaKey);
      if (
        existingMeta &&
        (existingMeta.value.ownerId !== principal.id || !sameScopeSet(existingMeta.value.access, access))
      ) {
        throw new ConflictError("FOLDER_META_CONFLICT", "该路径已有不同所有者的文件夹元数据");
      }
      await this.fns.client.createFolder(folderPath);
      const now = nowIso();
      const metaPaths = new Set<string>([folderPath]);
      for (const ancestor of ancestorFolderPaths(folderPath)) {
        if (nativePaths.some((candidate) => folderPathKey(candidate) === folderPathKey(ancestor))) continue;
        if (metaRecords.some((entry) => entry.key === folderMetaKey(ancestor))) continue;
        if (files.some((file) => isSameOrDescendantPath(ancestor, file.path))) continue;
        if (folderDocumentsUnder(docsAll, ancestor).length > 0) continue;
        metaPaths.add(ancestor);
      }
      for (const metaPath of sortFolders([...metaPaths])) {
        const targetKey = folderMetaKey(metaPath);
        const previous = metaRecords.find((entry) => entry.key === targetKey);
        await this.service.adapter.putRecord<FolderMeta>(
          "folders",
          targetKey,
          {
            path: metaPath,
            access,
            ownerId: principal.id,
            createdAt: previous?.value.createdAt ?? now,
            updatedAt: now
          },
          previous?.revision ?? null
        );
      }
      return { path: folderPath, access, owner: true };
    });
  }

  async deleteEmptyFolder(principal: Principal, pathInput: unknown): Promise<{ path: string; deleted: true }> {
    const folderPath = normalizeFolderPath(pathInput);
    return this.service.adapter.withLock("folder-ops", async () => {
      await this.assertNoPendingOperation(principal);
      const [metaRecord, metaRecords, tree, docsAll, files, notes] = await Promise.all([
        this.service.adapter.getRecord<FolderMeta>("folders", folderMetaKey(folderPath)),
        this.service.adapter.listRecords<FolderMeta>("folders"),
        this.fns.client.fetchFolderTree(),
        this.service.listLatestSnapshots(),
        this.fns.client.listAllFiles(),
        this.fns.client.listAllNotes()
      ]);
      if (!metaRecord || !canAccess(metaRecord.value.access, principal.scopes)) {
        throw new NotFoundError("文件夹不存在或当前身份无权访问");
      }
      if (metaRecord.value.ownerId !== principal.id || !coversScopes(principal.scopes, metaRecord.value.access)) {
        throw new ForbiddenError("只能删除由当前身份拥有的空文件夹");
      }
      const nativePaths = flattenFolders(tree.folders);
      const docsUnder = folderDocumentsUnder(
        docsAll.filter((snapshot) => snapshot.present && snapshot.raw !== null),
        folderPath
      );
      const hasContent =
        docsUnder.length > 0 ||
        files.some((file) => isSameOrDescendantPath(folderPath, file.path)) ||
        notes.some((note) => isSameOrDescendantPath(folderPath, note.path)) ||
        nativePaths.some((candidate) => isStrictDescendantPath(folderPath, candidate)) ||
        metaRecords.some((entry) => isStrictDescendantPath(folderPath, entry.value.path));
      if (hasContent) {
        throw new ConflictError("FOLDER_NOT_EMPTY", "只能删除空文件夹；未删除任何内容。");
      }
      await this.fns.client.deleteFolder(folderPath);
      await this.service.adapter.deleteRecord("folders", metaRecord.key);
      return { path: folderPath, deleted: true };
    });
  }

  private async tryGetNote(path: string): Promise<FnsNote | null> {
    try {
      return await this.fns.client.getNote(path);
    } catch (error) {
      // FNS 3.7.2 uses note-domain code 430 for ErrorNoteNotFound (428 is a
      // vault-domain code). Treat only 430 as an absent note.
      if (error instanceof FnsClientError && error.upstreamCode === 430) {
        return null;
      }
      throw error;
    }
  }

  private async pathHasContent(folderPath: string): Promise<boolean> {
    const [notes, files, tree] = await Promise.all([
      this.fns.client.listAllNotes(),
      this.fns.client.listAllFiles(),
      this.fns.client.fetchFolderTree()
    ]);
    const nativePaths = flattenFolders(tree.folders);
    return (
      notes.some((note) => isSameOrDescendantPath(folderPath, note.path)) ||
      files.some((file) => isSameOrDescendantPath(folderPath, file.path)) ||
      nativePaths.some((candidate) => isStrictDescendantPath(folderPath, candidate))
    );
  }

  private async executeForward(context: OperationContext, principal: Principal): Promise<void> {
    for (let index = 0; index < context.op.steps.length; index += 1) {
      const step = context.op.steps[index]!;
      if (step.status === "done") continue;
      if (step.kind === "folder-create") {
        await this.fns.client.createFolder(step.path);
        step.status = "done";
        await this.saveOperation(context);
        continue;
      }
      if (step.kind === "note-move") {
        const [oldNote, newNote] = await Promise.all([
          this.tryGetNote(step.fromPath),
          this.tryGetNote(step.toPath)
        ]);
        if (newNote && !oldNote) {
          if (parseMarkdownSource(newNote.content).frontmatter.id !== step.docId) {
            throw new ConflictError("FOLDER_OPERATION_CONFLICT", "目标路径的稳定文档 ID 与恢复日志不一致");
          }
          step.status = "done";
          step.toRevision = newNote.revision;
          step.toPathHash = newNote.pathHash;
          await this.saveOperation(context);
          continue;
        }
        if (!oldNote || newNote) {
          throw new ConflictError("FOLDER_OPERATION_CONFLICT", "源或目标文档状态与恢复日志不一致");
        }
        if (oldNote.revision !== step.fromRevision) {
          throw new ConflictError("FOLDER_OPERATION_CONFLICT", "文档在移动前发生变化，未覆盖远端内容");
        }
        await this.fns.client.renameNote(step.fromPath, step.toPath, oldNote.revision);
        const moved = await this.fns.client.getNote(step.toPath);
        if (parseMarkdownSource(moved.content).frontmatter.id !== step.docId) {
          throw new ConflictError("FOLDER_OPERATION_CONFLICT", "移动后的稳定文档 ID 不一致");
        }
        step.status = "done";
        step.toRevision = moved.revision;
        step.toPathHash = moved.pathHash;
        await this.saveOperation(context);
        continue;
      }
      if (step.kind === "folder-delete") {
        if (await this.pathHasContent(step.path)) {
          throw new ConflictError("FOLDER_OPERATION_CONFLICT", "待删除的旧文件夹仍包含内容，未执行删除");
        }
        await this.fns.client.deleteFolder(step.path);
        step.status = "done";
        await this.saveOperation(context);
        continue;
      }
      const oldRecord = await this.service.adapter.getRecord<FolderMeta>(
        "folders",
        folderMetaKey(step.fromPath)
      );
      const newRecord = await this.service.adapter.getRecord<FolderMeta>(
        "folders",
        folderMetaKey(step.toPath)
      );
      if (!oldRecord && newRecord && newRecord.value.path === step.toPath) {
        step.status = "done";
        await this.saveOperation(context);
        continue;
      }
      if (oldRecord && !newRecord) {
        await this.service.adapter.putRecord<FolderMeta>(
          "folders",
          folderMetaKey(step.toPath),
          {
            ...oldRecord.value,
            path: step.toPath,
            updatedAt: nowIso()
          },
          null
        );
        await this.service.adapter.deleteRecord("folders", oldRecord.key);
        step.status = "done";
        await this.saveOperation(context);
        continue;
      }
      if (
        oldRecord &&
        newRecord &&
        oldRecord.value.path === step.fromPath &&
        newRecord.value.path === step.toPath &&
        oldRecord.value.ownerId === step.ownerId &&
        newRecord.value.ownerId === step.ownerId
      ) {
        await this.service.adapter.deleteRecord("folders", oldRecord.key);
        step.status = "done";
        await this.saveOperation(context);
        continue;
      }
      throw new ConflictError("FOLDER_OPERATION_CONFLICT", "文件夹元数据状态与恢复日志不一致");
    }

    await this.fns.sync();
    const moves: LinkRepairMove[] = context.op.steps
      .filter((step): step is FolderNoteStep => step.kind === "note-move")
      .map((step) => ({ docId: step.docId, fromPath: step.fromPath, toPath: step.toPath }));
    let linkRepair: LinkRepairReport;
    try {
      linkRepair = await repairLinksAfterMoves(
        this.service,
        this.fns,
        principal,
        moves,
        context.op.access
      );
    } catch {
      linkRepair = {
        updated: [],
        conflicts: [],
        hiddenConflicts: false,
        error: "链接检查未完成"
      };
    }
    const noteCount = context.op.steps.filter((step) => step.kind === "note-move").length;
    const folderCount = context.op.steps.filter((step) => step.kind === "folder-create").length;
    context.op.state = "completed";
    context.op.recoveryAction = null;
    context.op.result = { movedDocuments: noteCount, movedFolders: folderCount, linkRepair };
    await this.saveOperation(context);
  }

  private async executeRollback(context: OperationContext): Promise<void> {
    context.op.state = "rolling_back";
    context.op.recoveryAction = "rollback";
    await this.saveOperation(context);
    for (let index = context.op.steps.length - 1; index >= 0; index -= 1) {
      const step = context.op.steps[index]!;
      if (step.kind === "folder-meta") {
        const oldRecord = await this.service.adapter.getRecord<FolderMeta>(
          "folders",
          folderMetaKey(step.fromPath)
        );
        const newRecord = await this.service.adapter.getRecord<FolderMeta>(
          "folders",
          folderMetaKey(step.toPath)
        );
        if (oldRecord && !newRecord) continue;
        if (!oldRecord && newRecord) {
          if (newRecord.value.path !== step.toPath || newRecord.value.ownerId !== step.ownerId) {
            throw new ConflictError("FOLDER_OPERATION_CONFLICT", "文件夹元数据已在操作期间变化，无法自动回滚");
          }
          await this.service.adapter.putRecord<FolderMeta>(
            "folders",
            folderMetaKey(step.fromPath),
            {
              ...newRecord.value,
              path: step.fromPath,
              updatedAt: nowIso()
            },
            null
          );
          await this.service.adapter.deleteRecord("folders", newRecord.key);
          continue;
        }
        if (
          oldRecord &&
          newRecord &&
          oldRecord.value.path === step.fromPath &&
          newRecord.value.path === step.toPath &&
          oldRecord.value.ownerId === step.ownerId &&
          newRecord.value.ownerId === step.ownerId
        ) {
          await this.service.adapter.deleteRecord("folders", newRecord.key);
          continue;
        }
        throw new ConflictError("FOLDER_OPERATION_CONFLICT", "文件夹元数据已在操作期间变化，无法自动回滚");
      }
      if (step.kind === "folder-delete") {
        if (!step.existedBefore) continue;
        const tree = await this.fns.client.fetchFolderTree();
        if (flattenFolders(tree.folders).includes(step.path)) continue;
        await this.fns.client.createFolder(step.path);
        continue;
      }
      if (step.kind === "note-move") {
        const [oldNote, newNote] = await Promise.all([
          this.tryGetNote(step.fromPath),
          this.tryGetNote(step.toPath)
        ]);
        if (oldNote && !newNote) {
          step.status = "pending";
          delete step.toRevision;
          delete step.toPathHash;
          await this.saveOperation(context);
          continue;
        }
        if (!oldNote && newNote) {
          if (step.toRevision !== undefined && newNote.revision !== step.toRevision) {
            throw new ConflictError("FOLDER_OPERATION_CONFLICT", "文档在操作期间发生变化，无法自动回滚");
          }
          if (parseMarkdownSource(newNote.content).frontmatter.id !== step.docId) {
            throw new ConflictError("FOLDER_OPERATION_CONFLICT", "文档稳定 ID 已变化，无法自动回滚");
          }
          await this.fns.client.renameNote(step.toPath, step.fromPath, newNote.revision);
          step.status = "pending";
          delete step.toRevision;
          delete step.toPathHash;
          await this.saveOperation(context);
          continue;
        }
        throw new ConflictError("FOLDER_OPERATION_CONFLICT", "源或目标文档状态与恢复日志不一致，无法自动回滚");
      }
      const tree = await this.fns.client.fetchFolderTree();
      if (!flattenFolders(tree.folders).includes(step.path)) continue;
      if (await this.pathHasContent(step.path)) {
        throw new ConflictError("FOLDER_OPERATION_CONFLICT", "目标文件夹仍包含内容，无法自动回滚");
      }
      await this.fns.client.deleteFolder(step.path);
    }
    await this.fns.sync();
    context.op.state = "rolled_back";
    context.op.recoveryAction = null;
    delete context.op.result;
    await this.saveOperation(context);
  }

  private async failAndRollback(context: OperationContext, error: unknown): Promise<never> {
    context.op.lastError = safeOperationError(error);
    await this.saveOperation(context);
    try {
      await this.executeRollback(context);
    } catch (rollbackError) {
      context.op.state = "recovery_required";
      context.op.recoveryAction = "rollback";
      context.op.lastError = safeOperationError(rollbackError);
      await this.saveOperation(context);
      throw new ConflictError(
        "FOLDER_OPERATION_RECOVERY_REQUIRED",
        "文件夹操作未完成，已保留恢复日志；未报告部分成功。",
        { operationId: context.op.id, state: "recovery_required" }
      );
    }
    throw new ConflictError(
      "FOLDER_OPERATION_ROLLED_BACK",
      "文件夹操作未完成，已按恢复日志回滚；未报告部分成功。",
      {
        operationId: context.op.id,
        state: "rolled_back",
        rolledBack: true,
        reasonCode: error instanceof CallerWikiError ? error.code : "FOLDER_OPERATION_FAILED"
      }
    );
  }

  async moveFolder(principal: Principal, input: MoveFolderInput): Promise<Record<string, unknown>> {
    return this.service.adapter.withLock("folder-ops", async () => {
      await this.assertNoPendingOperation(principal);
      const plan = await this.buildMovePlan(principal, input.path, input.newPath);
      const now = nowIso();
      const record: FolderOperationRecord = {
        version: 1,
        id: `folder-op-${randomUUID().replaceAll("-", "").slice(0, 16)}`,
        kind: "folder-move",
        ownerId: principal.id,
        access: [...plan.scope],
        fromPath: plan.fromPath,
        toPath: plan.toPath,
        state: "applying",
        recoveryAction: "forward",
        steps: plan.steps,
        createdAt: now,
        updatedAt: now
      };
      const saved = await this.service.adapter.putRecord<FolderOperationRecord>(
        OPERATION_COLLECTION,
        record.id,
        record,
        null
      );
      const context: OperationContext = { op: record, revision: saved.revision };
      try {
        await this.executeForward(context, principal);
      } catch (error) {
        await this.failAndRollback(context, error);
      }
      return operationView(context.op);
    });
  }

  private async loadOwnedOperation(
    principal: Principal,
    operationId: string
  ): Promise<{ record: FolderOperationRecord; revision: number }> {
    const stored = await this.service.adapter.getRecord<FolderOperationRecord>(
      OPERATION_COLLECTION,
      operationId
    );
    if (!stored || stored.value.ownerId !== principal.id) {
      throw new NotFoundError("恢复日志不存在或当前身份无权操作");
    }
    if (!coversScopes(principal.scopes, stored.value.access)) {
      throw new ForbiddenError("当前身份不再覆盖该操作的数据范围");
    }
    return { record: stored.value, revision: stored.revision };
  }

  async resumeOperation(principal: Principal, operationId: string): Promise<Record<string, unknown>> {
    return this.service.adapter.withLock("folder-ops", async () => {
      const loaded = await this.loadOwnedOperation(principal, operationId);
      const context: OperationContext = { op: structuredClone(loaded.record), revision: loaded.revision };
      if (context.op.state === "completed" || context.op.state === "rolled_back") {
        return operationView(context.op);
      }
      if (context.op.state === "recovery_required" || context.op.recoveryAction === "rollback") {
        try {
          await this.executeRollback(context);
          return operationView(context.op);
        } catch (error) {
          context.op.state = "recovery_required";
          context.op.recoveryAction = "rollback";
          context.op.lastError = safeOperationError(error);
          await this.saveOperation(context);
          throw new ConflictError(
            "FOLDER_OPERATION_RECOVERY_REQUIRED",
            "恢复仍未完成，恢复日志已保留；未报告部分成功。",
            { operationId: context.op.id, state: "recovery_required" }
          );
        }
      }
      try {
        await this.executeForward(context, principal);
      } catch (error) {
        await this.failAndRollback(context, error);
      }
      return operationView(context.op);
    });
  }

  async rollbackOperation(principal: Principal, operationId: string): Promise<Record<string, unknown>> {
    return this.service.adapter.withLock("folder-ops", async () => {
      const loaded = await this.loadOwnedOperation(principal, operationId);
      const context: OperationContext = { op: structuredClone(loaded.record), revision: loaded.revision };
      if (context.op.state === "rolled_back") {
        return operationView(context.op);
      }
      if (context.op.state === "completed") {
        throw new ConflictError("FOLDER_OPERATION_ALREADY_COMPLETED", "已完成的文件夹操作不能通过恢复日志回滚");
      }
      try {
        await this.executeRollback(context);
        return operationView(context.op);
      } catch (error) {
        context.op.state = "recovery_required";
        context.op.recoveryAction = "rollback";
        context.op.lastError = safeOperationError(error);
        await this.saveOperation(context);
        throw new ConflictError(
          "FOLDER_OPERATION_RECOVERY_REQUIRED",
          "恢复仍未完成，恢复日志已保留；未报告部分成功。",
          { operationId: context.op.id, state: "recovery_required" }
        );
      }
    });
  }
}
