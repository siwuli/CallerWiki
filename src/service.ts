import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, CallerWikiError, ValidationError } from "./errors.ts";
import { extractClaims, normalizeMarkdown, parseMarkdownSource } from "./frontmatter.ts";
import { sha256Hex, stableStringify } from "./hash.ts";
import { redactSensitiveValue } from "./redact.ts";
import { MOCK_ENGINE, compileMock, itemContentHash, locatorFor } from "./mock-compiler.ts";
import { canAccess, matchesAppliesTo } from "./search.ts";
import {
  HybridSearchEngine,
  createHybridSearchEngine,
  resolveRetrievalTopK
} from "./retrieval.ts";
import type { RetrievalCandidate, RetrievalRebuildReport } from "./retrieval.ts";
import type {
  AppliesTo,
  AttachmentRef,
  Candidate,
  CandidateStatus,
  CompileReport,
  DocKind,
  DocState,
  EvidenceRef,
  Freshness,
  ItemVersionRecord,
  KnowledgeItem,
  Principal,
  PublicEvidence,
  PublicItem,
  RelatedResult,
  SearchStatus,
  SearchOptions,
  SearchResponse,
  SourceFrontmatter,
  SourceSnapshot,
  WithdrawnTombstone
} from "./types.ts";
import type { StorageAdapter } from "./storage.ts";

export interface ReconcileReport {
  scanned: number;
  created: number;
  updated: number;
  renamed: number;
  deleted: number;
  unchanged: number;
  errors: Array<{ path: string; code: string; message: string }>;
  conflicts: Array<{ docId: string; paths: string[]; message: string }>;
}

export interface SaveDocumentInput {
  baseRevision: number;
  content: string;
}

export interface FnsCommitNote {
  path: string;
  raw: string;
  fnsRevision: number;
  fnsPathHash: string | null;
}

export interface FnsCommitFile {
  name: string;
  data: Buffer;
  mime: string;
}

export interface FnsCommitInput {
  notes: FnsCommitNote[];
  attachments: FnsCommitFile[];
  snapshotFingerprint: string;
}

export interface FnsCommitReport {
  reconcile: ReconcileReport;
  revokedItemIds: string[];
  sourceMeta: Record<string, SourceSyncMeta>;
}

export interface SourceSyncMeta {
  docId: string;
  fnsPath: string;
  fnsPathHash: string | null;
  fnsRevision: number;
  syncedAt: string;
}

export interface AttachmentBlob {
  sha256: string;
  name: string;
  mime: string;
  size: number;
  base64: string;
}

export interface DocRevisionSummary {
  revision: number;
  path: string;
  present: boolean;
  title: string;
  createdAt: string;
  change: SourceSnapshot["change"] | null;
}

export interface ContextPack {
  query: string;
  generatedAt: string;
  appliesTo: AppliesTo | null;
  includeStale: boolean;
  results: PublicItem[];
  related: RelatedResult[];
  total: number;
  excludedStaleCount: number;
  searchMode: "hybrid" | "bm25";
  searchStatus: SearchStatus;
  warnings: string[];
}

export interface HumanDocument {
  docId: string;
  revision: number;
  path: string;
  title: string;
  type: DocKind;
  access: string[];
  appliesTo: AppliesTo;
  attachments: AttachmentRef[];
  content: string;
  contentHash: string;
}

export interface HumanDocumentSummary {
  docId: string;
  revision: number;
  path: string;
  title: string;
  type: DocKind;
  access: string[];
  appliesTo: AppliesTo;
}

export interface SourceLocatorView {
  locator: string;
  docId: string;
  revision: number;
  path: string;
  lineStart: number;
  lineEnd: number;
  excerpt: string;
  contentHash: string;
  currentRevision: number | null;
  isCurrent: boolean;
  present: boolean;
}

type Clock = () => Date;

function padRevision(revision: number): string {
  return String(revision).padStart(6, "0");
}

function snapshotKey(docId: string, revision: number): string {
  return `${docId}@${padRevision(revision)}`;
}

function itemVersionKey(itemId: string, version: number): string {
  return `${itemId}@${padRevision(version)}`;
}

function requireReviewer(principal: Principal): void {
  if (!principal.scopes.includes("reviewer")) {
    throw new ForbiddenError("需要 reviewer 范围才能执行审核或撤回操作");
  }
}

function normalizeAppliesToInput(input: unknown): AppliesTo | undefined {
  if (input === undefined || input === null) {
    return undefined;
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("appliesTo 过滤条件必须是键值对象");
  }
  const result: AppliesTo = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!/^[a-z][a-z0-9_-]*$/.test(key) || typeof value !== "string" || value.trim() === "") {
      throw new ValidationError(`appliesTo 过滤条件无效：${key}`);
    }
    result[key] = value.trim();
  }
  return Object.keys(result).length === 0 ? undefined : result;
}

export class CallerWikiService {
  readonly adapter: StorageAdapter;
  private readonly retrieval: HybridSearchEngine;
  private clock: Clock;

  constructor(
    adapter: StorageAdapter,
    options: { clock?: Clock; retrieval?: HybridSearchEngine } = {}
  ) {
    this.adapter = adapter;
    this.clock = options.clock ?? (() => new Date());
    this.retrieval = options.retrieval ?? createHybridSearchEngine(adapter, {});
  }

  private now(): string {
    return this.clock().toISOString();
  }

  async init(): Promise<void> {
    await this.adapter.init();
  }

  private async audit(actorId: string, action: string, details: Record<string, unknown>): Promise<void> {
    await this.adapter.putRecord(
      "audit",
      `audit-${randomUUID()}`,
      { actorId, action, at: this.now(), details: redactSensitiveValue(details) as Record<string, unknown> },
      null
    );
  }

  private async parseSourceWithAttachments(
    raw: string,
    attachmentOverride?: Map<string, { data: Buffer; mime: string }>
  ): Promise<{
    parsed: ReturnType<typeof parseMarkdownSource>;
    attachments: AttachmentRef[];
  }> {
    const parsed = parseMarkdownSource(raw);
    const attachments: AttachmentRef[] = [];
    for (const name of parsed.frontmatter.attachments) {
      const override = attachmentOverride?.get(name);
      let data: Buffer;
      let mime: string;
      if (override) {
        data = override.data;
        mime = override.mime;
      } else {
        const content = await this.adapter.readText(`vault/attachments/${name}`);
        if (content !== null) {
          data = Buffer.from(content, "utf8");
          mime = name.toLowerCase().endsWith(".csv")
            ? "text/csv"
            : name.toLowerCase().endsWith(".svg")
              ? "image/svg+xml"
              : "text/plain";
        } else {
          const index = await this.adapter.getRecord<{ sha256: string; mime: string; size: number }>(
            "attachmentIndex",
            name
          );
          const blobRecord = index
            ? await this.adapter.getRecord<AttachmentBlob>("attachmentBlobs", index.value.sha256)
            : null;
          if (!blobRecord) {
            throw new ValidationError(`附件不存在：attachments/${name}`);
          }
          data = Buffer.from(blobRecord.value.base64, "base64");
          mime = blobRecord.value.mime;
        }
      }
      const sha256 = await this.storeAttachmentBlob(data, name, mime);
      attachments.push({ name, sha256 });
    }
    return { parsed, attachments };
  }

  private async storeAttachmentBlob(data: Buffer, name: string, mime: string): Promise<string> {
    const hash = sha256Hex(data);
    const existing = await this.adapter.getRecord<AttachmentBlob>("attachmentBlobs", hash);
    if (existing) {
      return hash;
    }
    const blob: AttachmentBlob = {
      sha256: hash,
      name,
      mime,
      size: data.byteLength,
      base64: data.toString("base64")
    };
    await this.adapter.putRecord("attachmentBlobs", hash, blob, null).catch(async (error: unknown) => {
      if (error instanceof ConflictError) {
        return this.adapter.getRecord<AttachmentBlob>("attachmentBlobs", hash);
      }
      throw error;
    });
    return hash;
  }

  private async indexAttachment(name: string, data: Buffer, mime: string): Promise<void> {
    const sha256 = await this.storeAttachmentBlob(data, name, mime);
    const existing = await this.adapter.getRecord<{ sha256: string; mime: string; size: number }>(
      "attachmentIndex",
      name
    );
    await this.adapter.putRecord(
      "attachmentIndex",
      name,
      { sha256, mime, size: data.byteLength },
      existing?.revision ?? null
    );
  }

  private async putSnapshot(snapshot: SourceSnapshot): Promise<void> {
    const key = snapshotKey(snapshot.docId, snapshot.revision);
    const existing = await this.adapter.getRecord<SourceSnapshot>("snapshots", key);
    if (existing) {
      return;
    }
    await this.adapter.putRecord("snapshots", key, snapshot, null);
  }

  async getLatestSnapshot(docId: string): Promise<SourceSnapshot | null> {
    const state = await this.adapter.getRecord<DocState>("docs", docId);
    if (!state) {
      return null;
    }
    const snapshot = await this.adapter.getRecord<SourceSnapshot>(
      "snapshots",
      snapshotKey(docId, state.value.currentRevision)
    );
    return snapshot?.value ?? null;
  }

  async getSnapshot(docId: string, revision: number): Promise<SourceSnapshot | null> {
    const record = await this.adapter.getRecord<SourceSnapshot>("snapshots", snapshotKey(docId, revision));
    return record?.value ?? null;
  }

  async listLatestSnapshots(): Promise<SourceSnapshot[]> {
    const states = await this.adapter.listRecords<DocState>("docs");
    const snapshots: SourceSnapshot[] = [];
    const latest = await Promise.all(
      states.map((state) =>
        this.adapter.getRecord<SourceSnapshot>(
          "snapshots",
          snapshotKey(state.value.docId, state.value.currentRevision)
        )
      )
    );
    for (const record of latest) {
      if (record?.value) snapshots.push(record.value);
    }
    return snapshots.sort((left, right) => left.docId.localeCompare(right.docId));
  }

  private async listCurrentItems(): Promise<KnowledgeItem[]> {
    const records = await this.adapter.listRecords<KnowledgeItem>("items");
    return records.map((record) => record.value).sort((left, right) => left.itemId.localeCompare(right.itemId));
  }

  async seedFromDirectory(fixtureDir: string): Promise<{ seededFiles: number }> {
    const root = path.resolve(fixtureDir);
    if (!fs.existsSync(root)) {
      throw new ValidationError(`fixture 目录不存在：${fixtureDir}`);
    }
    return this.adapter.withLock("seed", async () => {
      const existingDocs = await this.adapter.listRecords<DocState>("docs");
      if (existingDocs.length > 0) {
        throw new ConflictError("DATA_NOT_EMPTY", "目标数据目录已有文档；请使用新的数据目录，避免覆盖现有源快照");
      }
      const files: Array<{ key: string; full: string }> = [];
      const walk = (dir: string, relative: string): void => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.isSymbolicLink()) {
            continue;
          }
          const childRelative = relative === "" ? entry.name : `${relative}/${entry.name}`;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full, childRelative);
          } else if (entry.isFile()) {
            files.push({ key: `vault/${childRelative}`, full });
          }
        }
      };
      walk(root, "");
      files.sort((left, right) => left.key.localeCompare(right.key));
      for (const file of files) {
        const text = fs.readFileSync(file.full, "utf8");
        await this.adapter.writeTextAtomic(file.key, text);
      }
      return { seededFiles: files.length };
    });
  }

  async reconcileSources(): Promise<ReconcileReport> {
    return this.adapter.withLock("sources", async () => this.reconcileSourcesLocked());
  }

  private async reconcileSourcesLocked(
    attachmentOverride?: Map<string, { data: Buffer; mime: string }>
  ): Promise<ReconcileReport> {
      const report: ReconcileReport = {
        scanned: 0,
        created: 0,
        updated: 0,
        renamed: 0,
        deleted: 0,
        unchanged: 0,
        errors: [],
        conflicts: []
      };
      const files = (await this.adapter.listText("vault/")).filter(
        (file) => file.key.endsWith(".md") && !file.key.startsWith("vault/attachments/")
      );
      report.scanned = files.length;
      interface ParsedFile {
        key: string;
        raw: string;
        contentHash: string;
        frontmatter: SourceFrontmatter;
        attachments: AttachmentRef[];
      }
      const parsedFiles: ParsedFile[] = [];
      const errorPaths = new Set<string>();
      for (const file of files) {
        try {
          const { parsed, attachments } = await this.parseSourceWithAttachments(file.text, attachmentOverride);
          parsedFiles.push({
            key: file.key,
            raw: parsed.raw,
            contentHash: sha256Hex(parsed.raw),
            frontmatter: parsed.frontmatter,
            attachments
          });
        } catch (error) {
          errorPaths.add(file.key);
          report.errors.push({
            path: file.key,
            code: error instanceof CallerWikiError ? error.code : "INVALID_SOURCE",
            message: error instanceof Error ? error.message : String(error)
          });
        }
      }

      const byDocId = new Map<string, ParsedFile[]>();
      for (const file of parsedFiles) {
        const list = byDocId.get(file.frontmatter.id) ?? [];
        list.push(file);
        byDocId.set(file.frontmatter.id, list);
      }
      const conflictDocIds = new Set<string>();
      for (const [docId, list] of byDocId.entries()) {
        if (list.length > 1) {
          conflictDocIds.add(docId);
          report.conflicts.push({
            docId,
            paths: list.map((entry) => entry.key).sort(),
            message: "同一稳定 ID 出现在多个源文件中，已拒绝自动选择"
          });
        }
      }

      const validFiles = parsedFiles
        .filter((file) => !conflictDocIds.has(file.frontmatter.id))
        .sort((left, right) => left.frontmatter.id.localeCompare(right.frontmatter.id));
      const now = this.now();

      for (const file of validFiles) {
        const docId = file.frontmatter.id;
        const latest = await this.getLatestSnapshot(docId);
        const stateRecord = await this.adapter.getRecord<DocState>("docs", docId);
        if (!latest) {
          const snapshot: SourceSnapshot = {
            docId,
            revision: 1,
            path: file.key,
            present: true,
            raw: file.raw,
            contentHash: file.contentHash,
            title: file.frontmatter.title,
            type: file.frontmatter.type,
            access: file.frontmatter.access,
            appliesTo: file.frontmatter.appliesTo,
            attachments: file.attachments,
            createdAt: now,
            change: "created"
          };
          await this.putSnapshot(snapshot);
          await this.adapter.putRecord<DocState>(
            "docs",
            docId,
            { docId, currentRevision: 1, path: file.key, present: true, title: file.frontmatter.title, updatedAt: now },
            null
          );
          report.created += 1;
          continue;
        }
        const changed = !latest.present || latest.path !== file.key || latest.contentHash !== file.contentHash;
        if (!changed) {
          report.unchanged += 1;
          continue;
        }
        let change: SourceSnapshot["change"];
        if (!latest.present) {
          change = "created";
          report.created += 1;
        } else if (latest.path !== file.key) {
          change = "renamed";
          report.renamed += 1;
        } else {
          change = "updated";
          report.updated += 1;
        }
        const revision = latest.revision + 1;
        await this.putSnapshot({
          docId,
          revision,
          path: file.key,
          present: true,
          raw: file.raw,
          contentHash: file.contentHash,
          title: file.frontmatter.title,
          type: file.frontmatter.type,
          access: file.frontmatter.access,
          appliesTo: file.frontmatter.appliesTo,
          attachments: file.attachments,
          createdAt: now,
          change
        });
        await this.adapter.putRecord<DocState>(
          "docs",
          docId,
          {
            docId,
            currentRevision: revision,
            path: file.key,
            present: true,
            title: file.frontmatter.title,
            updatedAt: now
          },
          stateRecord?.revision ?? null
        );
      }

      const currentDocIds = new Set(validFiles.map((file) => file.frontmatter.id));
      const states = (await this.adapter.listRecords<DocState>("docs"))
        .map((record) => record.value)
        .sort((left, right) => left.docId.localeCompare(right.docId));
      for (const state of states) {
        if (!state.present || currentDocIds.has(state.docId) || conflictDocIds.has(state.docId)) {
          continue;
        }
        if (errorPaths.has(state.path)) {
          continue;
        }
        const latest = await this.getLatestSnapshot(state.docId);
        if (!latest) {
          continue;
        }
        const stateRecord = await this.adapter.getRecord<DocState>("docs", state.docId);
        const revision = latest.revision + 1;
        await this.putSnapshot({
          docId: state.docId,
          revision,
          path: latest.path,
          present: false,
          raw: null,
          contentHash: null,
          title: latest.title,
          type: latest.type,
          access: latest.access,
          appliesTo: latest.appliesTo,
          attachments: latest.attachments,
          createdAt: now,
          change: "deleted"
        });
        await this.adapter.putRecord<DocState>(
          "docs",
          state.docId,
          { ...state, currentRevision: revision, present: false, updatedAt: now },
          stateRecord?.revision ?? null
        );
        report.deleted += 1;
      }
      return report;
  }

  /**
   * Replaces the human-readable offline mirror with one already validated complete FNS
   * snapshot, reconciles stable Markdown IDs, and immediately withdraws knowledge that
   * depended on a deleted note or an access scope that was downgraded. This method is
   * never used as a second write target: FNS remains authoritative and this mirror is
   * only the immutable-snapshot input for the governance chain.
   */
  async commitFnsSnapshot(input: FnsCommitInput): Promise<FnsCommitReport> {
    return this.adapter.withLock("sources", async () => {
      const seen = new Set<string>();
      for (const note of input.notes) {
        if (seen.has(note.path)) {
          throw new ConflictError("FNS_SNAPSHOT_INVALID", "FNS 快照包含重复笔记路径，已拒绝提交", {
            path: note.path
          });
        }
        seen.add(note.path);
        if (
          !note.path.toLowerCase().endsWith(".md") ||
          note.path.startsWith("/") ||
          note.path.split("/").some((segment) => segment === ".." || segment === "." || segment === "")
        ) {
          throw new ConflictError("FNS_SNAPSHOT_INVALID", "FNS 快照路径不合法，已拒绝提交", { path: note.path });
        }
      }
      const now = this.now();
      const override = new Map<string, { data: Buffer; mime: string }>();
      for (const attachment of input.attachments) {
        await this.indexAttachment(attachment.name, attachment.data, attachment.mime);
        override.set(attachment.name, { data: attachment.data, mime: attachment.mime });
      }
      const oldTexts = await this.adapter.listText("vault/");
      let reconcile: ReconcileReport;
      try {
        for (const old of oldTexts) {
          await this.adapter.removeText(old.key);
        }
        for (const note of [...input.notes].sort((left, right) => left.path.localeCompare(right.path))) {
          await this.adapter.writeTextAtomic(`vault/${note.path}`, note.raw);
        }
        reconcile = await this.reconcileSourcesLocked(override);
        if (reconcile.errors.length > 0 || reconcile.conflicts.length > 0) {
          throw new ConflictError("FNS_SNAPSHOT_NEEDS_REPAIR", "FNS 快照存在缺失/重复稳定 ID 或非法来源，已拒绝部分提交", {
            errors: reconcile.errors,
            conflicts: reconcile.conflicts
          });
        }
      } catch (error) {
        const current = await this.adapter.listText("vault/");
        for (const file of current) {
          await this.adapter.removeText(file.key);
        }
        for (const old of oldTexts) {
          await this.adapter.writeTextAtomic(old.key, old.text);
        }
        throw error;
      }

      const sourceMeta: Record<string, SourceSyncMeta> = {};
      for (const note of input.notes) {
        const docId = parseMarkdownSource(note.raw).frontmatter.id;
        const value: SourceSyncMeta = {
          docId,
          fnsPath: note.path,
          fnsPathHash: note.fnsPathHash,
          fnsRevision: note.fnsRevision,
          syncedAt: now
        };
        const existing = await this.adapter.getRecord<SourceSyncMeta>("sourceMeta", docId);
        await this.adapter.putRecord("sourceMeta", docId, value, existing?.revision ?? null);
        sourceMeta[docId] = value;
      }
      const revokedItemIds = await this.withdrawInvalidatedItems(
        "FNS 来源删除或访问范围降权；发布内容已立即失效"
      );
      await this.adapter.putRecord(
        "fnsSnapshots",
        "latest",
        {
          fingerprint: input.snapshotFingerprint,
          committedAt: now,
          notes: input.notes.length,
          attachments: input.attachments.length,
          revokedItemIds
        },
        (await this.adapter.getRecord("fnsSnapshots", "latest"))?.revision ?? null
      );
      return { reconcile, revokedItemIds, sourceMeta };
    });
  }

  async getSourceSyncMeta(docId: string): Promise<SourceSyncMeta | null> {
    return (await this.adapter.getRecord<SourceSyncMeta>("sourceMeta", docId))?.value ?? null;
  }

  private async withdrawInvalidatedItems(reason: string): Promise<string[]> {
    return this.adapter.withLock("knowledge-write", async () => {
      const items = await this.listCurrentItems();
      const withdrawnIds: string[] = [];
      const now = this.now();
      for (const item of items) {
        if (item.status !== "published") {
          continue;
        }
        let invalidated = false;
        for (const evidence of item.evidence) {
          const latest = await this.getLatestSnapshot(evidence.docId);
          if (!latest || !latest.present) {
            invalidated = true;
            break;
          }
          // A downgrade removes at least one scope that the published knowledge
          // inherited. Expansion alone does not revoke anything.
          if (item.access.some((scope) => !latest.access.includes(scope))) {
            invalidated = true;
            break;
          }
        }
        if (!invalidated) {
          continue;
        }
        const record = await this.adapter.getRecord<KnowledgeItem>("items", item.itemId);
        if (!record || record.value.status !== "published") {
          continue;
        }
        const current = record.value;
        const version = current.version + 1;
        const withdrawn: KnowledgeItem = {
          itemId: current.itemId,
          key: current.key,
          kind: current.kind,
          title: current.title,
          statement: "",
          appliesTo: current.appliesTo,
          access: current.access,
          ...(current.fromKey ? { fromKey: current.fromKey } : {}),
          ...(current.toKey ? { toKey: current.toKey } : {}),
          version,
          status: "withdrawn",
          evidence: [],
          previousVersion: current.version,
          publishedAt: current.publishedAt,
          updatedAt: now,
          withdrawnAt: now,
          withdrawalReason: reason,
          ...(current.compilerProvenance ? { compilerProvenance: current.compilerProvenance } : {}),
          ...(current.callerProvenance ? { callerProvenance: current.callerProvenance } : {}),
          simulated: current.simulated,
          engine: current.engine
        };
        await this.adapter.putRecord(
          "itemVersions",
          itemVersionKey(item.itemId, version),
          { ...withdrawn, archivedAt: now },
          null
        );
        await this.adapter.putRecord("items", item.itemId, withdrawn, record.revision);
        await this.audit("system:fns-sync", "item.auto.withdraw", {
          itemId: item.itemId,
          fromVersion: current.version,
          toVersion: version,
          reason
        });
        withdrawnIds.push(item.itemId);
      }
      return withdrawnIds.sort();
    });
  }

  async listDocRevisions(principal: Principal, docId: string): Promise<DocRevisionSummary[]> {
    const latest = await this.getLatestSnapshot(docId);
    if (!latest || !latest.present || !canAccess(latest.access, principal.scopes)) {
      throw new NotFoundError("文档不存在或当前身份无权访问");
    }
    const state = await this.adapter.getRecord<DocState>("docs", docId);
    if (!state) {
      throw new NotFoundError("文档不存在或当前身份无权访问");
    }
    const result: DocRevisionSummary[] = [];
    for (let revision = state.value.currentRevision; revision >= 1; revision -= 1) {
      const snapshot = await this.getSnapshot(docId, revision);
      if (!snapshot || !canAccess(snapshot.access, principal.scopes)) {
        continue;
      }
      result.push({
        revision: snapshot.revision,
        path: snapshot.path,
        present: snapshot.present,
        title: snapshot.title,
        createdAt: snapshot.createdAt,
        change: snapshot.change ?? null
      });
    }
    return result;
  }

  async getDocRevision(principal: Principal, docId: string, revision: number): Promise<HumanDocument> {
    const latest = await this.getLatestSnapshot(docId);
    if (!latest || !latest.present || !canAccess(latest.access, principal.scopes)) {
      throw new NotFoundError("文档不存在或当前身份无权访问");
    }
    const snapshot = await this.getSnapshot(docId, revision);
    if (!snapshot || !snapshot.present || snapshot.raw === null || !canAccess(snapshot.access, principal.scopes)) {
      throw new NotFoundError("历史版本不存在或当前身份无权访问");
    }
    return {
      docId,
      revision: snapshot.revision,
      path: snapshot.path,
      title: snapshot.title,
      type: snapshot.type,
      access: snapshot.access,
      appliesTo: snapshot.appliesTo,
      attachments: snapshot.attachments,
      content: snapshot.raw,
      contentHash: snapshot.contentHash ?? sha256Hex(snapshot.raw)
    };
  }

  async listDocAttachments(
    principal: Principal,
    docId: string
  ): Promise<Array<{ name: string; sha256: string; mime: string; size: number }>> {
    const snapshot = await this.getLatestSnapshot(docId);
    if (!snapshot || !snapshot.present || !canAccess(snapshot.access, principal.scopes)) {
      throw new NotFoundError("文档不存在或当前身份无权访问");
    }
    const result: Array<{ name: string; sha256: string; mime: string; size: number }> = [];
    for (const attachment of snapshot.attachments) {
      const record = await this.adapter.getRecord<AttachmentBlob>("attachmentBlobs", attachment.sha256);
      if (!record) {
        continue;
      }
      result.push({
        name: attachment.name,
        sha256: attachment.sha256,
        mime: record.value.mime,
        size: record.value.size
      });
    }
    return result.sort((left, right) => left.name.localeCompare(right.name));
  }

  async getDocAttachmentBlob(
    principal: Principal,
    docId: string,
    sha256: string
  ): Promise<AttachmentBlob & { data: Buffer }> {
    const snapshot = await this.getLatestSnapshot(docId);
    if (!snapshot || !snapshot.present || !canAccess(snapshot.access, principal.scopes)) {
      throw new NotFoundError("文档不存在或当前身份无权访问");
    }
    if (!snapshot.attachments.some((attachment) => attachment.sha256 === sha256 && attachment.name.length > 0)) {
      throw new NotFoundError("附件不存在或当前身份无权访问");
    }
    const record = await this.adapter.getRecord<AttachmentBlob>("attachmentBlobs", sha256);
    if (!record) {
      throw new NotFoundError("附件不存在或当前身份无权访问");
    }
    return { ...record.value, data: Buffer.from(record.value.base64, "base64") };
  }

  async listDocs(principal: Principal): Promise<HumanDocumentSummary[]> {
    const snapshots = await this.listLatestSnapshots();
    return snapshots
      .filter((snapshot) => snapshot.present && canAccess(snapshot.access, principal.scopes))
      .map((snapshot) => ({
        docId: snapshot.docId,
        revision: snapshot.revision,
        path: snapshot.path,
        title: snapshot.title,
        type: snapshot.type,
        access: snapshot.access,
        appliesTo: snapshot.appliesTo
      }));
  }

  /**
   * Read-only bulk view for the graph API. It applies the same current-snapshot
   * and ACL checks as listDocs/getDoc but avoids fetching each document twice.
   */
  async listReadableDocsWithContent(principal: Principal): Promise<HumanDocument[]> {
    const snapshots = await this.listLatestSnapshots();
    return snapshots
      .filter(
        (snapshot) =>
          snapshot.present && snapshot.raw !== null && canAccess(snapshot.access, principal.scopes)
      )
      .map((snapshot) => ({
        docId: snapshot.docId,
        revision: snapshot.revision,
        path: snapshot.path,
        title: snapshot.title,
        type: snapshot.type,
        access: snapshot.access,
        appliesTo: snapshot.appliesTo,
        attachments: snapshot.attachments,
        content: snapshot.raw as string,
        contentHash: snapshot.contentHash ?? sha256Hex(snapshot.raw as string)
      }));
  }

  async getDoc(principal: Principal, docId: string): Promise<HumanDocument> {
    const snapshot = await this.getLatestSnapshot(docId);
    if (!snapshot || !snapshot.present || snapshot.raw === null || !canAccess(snapshot.access, principal.scopes)) {
      throw new NotFoundError("文档不存在或当前身份无权访问");
    }
    return {
      docId,
      revision: snapshot.revision,
      path: snapshot.path,
      title: snapshot.title,
      type: snapshot.type,
      access: snapshot.access,
      appliesTo: snapshot.appliesTo,
      attachments: snapshot.attachments,
      content: snapshot.raw,
      contentHash: snapshot.contentHash ?? sha256Hex(snapshot.raw)
    };
  }

  async saveDocument(principal: Principal, docId: string, input: SaveDocumentInput): Promise<HumanDocument> {
    if (!Number.isInteger(input.baseRevision) || input.baseRevision < 1) {
      throw new ValidationError("baseRevision 必须为正整数");
    }
    if (typeof input.content !== "string") {
      throw new ValidationError("content 必须为 Markdown 字符串");
    }
    return this.adapter.withLock(`doc:${docId}`, async () => {
      const latest = await this.getLatestSnapshot(docId);
      const stateRecord = await this.adapter.getRecord<DocState>("docs", docId);
      if (!latest || !stateRecord) {
        throw new NotFoundError("文档不存在");
      }
      if (!canAccess(latest.access, principal.scopes)) {
        throw new NotFoundError("文档不存在或当前身份无权访问");
      }
      if (!latest.present || latest.raw === null) {
        throw new ConflictError("SOURCE_DELETED", "源文件已删除或缺失，不能通过网页写入复活", {
          docId,
          currentRevision: latest.revision,
          present: false
        });
      }
      const onDisk = await this.adapter.readText(latest.path);
      if (onDisk === null) {
        throw new ConflictError("SOURCE_MISSING", "磁盘上的源文件缺失，请先对账", {
          docId,
          currentRevision: latest.revision,
          path: latest.path
        });
      }
      const diskHash = sha256Hex(normalizeMarkdown(onDisk));
      if (diskHash !== latest.contentHash) {
        throw new ConflictError("SOURCE_DRIFT", "源文件已被 FNS 或其他写入者修改，已拒绝覆盖；请先对账或合并", {
          docId,
          currentRevision: latest.revision,
          diskDrift: true,
          currentHash: diskHash,
          currentContent: normalizeMarkdown(onDisk),
          path: latest.path
        });
      }
      if (input.baseRevision !== latest.revision) {
        throw new ConflictError("REVISION_CONFLICT", "版本冲突：网页编辑基于旧 revision，已拒绝静默覆盖", {
          docId,
          expectedRevision: input.baseRevision,
          currentRevision: latest.revision,
          currentHash: latest.contentHash,
          currentContent: latest.raw,
          path: latest.path
        });
      }
      const { parsed, attachments } = await this.parseSourceWithAttachments(input.content);
      if (parsed.frontmatter.id !== docId) {
        throw new ValidationError("稳定 ID 不可通过网页编辑更改");
      }
      const newRevision = latest.revision + 1;
      const newHash = sha256Hex(parsed.raw);
      await this.adapter.writeTextAtomic(latest.path, parsed.raw);
      const snapshot: SourceSnapshot = {
        docId,
        revision: newRevision,
        path: latest.path,
        present: true,
        raw: parsed.raw,
        contentHash: newHash,
        title: parsed.frontmatter.title,
        type: parsed.frontmatter.type,
        access: parsed.frontmatter.access,
        appliesTo: parsed.frontmatter.appliesTo,
        attachments,
        createdAt: this.now(),
        change: "updated"
      };
      await this.putSnapshot(snapshot);
      await this.adapter.putRecord<DocState>(
        "docs",
        docId,
        {
          docId,
          currentRevision: newRevision,
          path: latest.path,
          present: true,
          title: parsed.frontmatter.title,
          updatedAt: snapshot.createdAt
        },
        stateRecord.revision
      );
      await this.audit(principal.id, "source.save", { docId, revision: newRevision, contentHash: newHash });
      return {
        docId,
        revision: newRevision,
        path: snapshot.path,
        title: snapshot.title,
        type: snapshot.type,
        access: snapshot.access,
        appliesTo: snapshot.appliesTo,
        attachments: snapshot.attachments,
        content: parsed.raw,
        contentHash: newHash
      };
    });
  }

  async compileCandidates(): Promise<CompileReport> {
    const reconcile = await this.reconcileSources();
    return this.adapter.withLock("knowledge-write", async () => {
      const latestSnapshots = await this.listLatestSnapshots();
      const currentItems = await this.listCurrentItems();
      const candidateRecords = await this.adapter.listRecords<Candidate>("candidates");
      const existingCandidates = candidateRecords.map((record) => record.value);
      const output = compileMock({
        latestSnapshots,
        currentItems,
        existingCandidates,
        now: this.now()
      });
      const candidateRecordById = new Map(candidateRecords.map((record) => [record.key, record]));
      const now = this.now();
      for (const candidateId of output.supersededCandidateIds) {
        const record = candidateRecordById.get(candidateId);
        if (!record || record.value.status !== "pending") {
          continue;
        }
        await this.adapter.putRecord<Candidate>(
          "candidates",
          candidateId,
          {
            ...record.value,
            status: "superseded",
            decidedAt: now,
            decisionReason: "被同一知识项的新候选取代"
          },
          record.revision
        );
      }
      for (const candidate of output.candidates) {
        await this.adapter.putRecord("candidates", candidate.id, candidate, null);
      }
      const conflicts = [
        ...reconcile.errors.map((error) => `${error.path}: ${error.code} ${error.message}`),
        ...reconcile.conflicts.map((conflict) => `${conflict.docId}: DUPLICATE_STABLE_ID ${conflict.paths.join(", ")}`)
      ];
      return {
        ...output.report,
        scannedSources: latestSnapshots.length,
        conflicts
      };
    });
  }

  async listCandidates(principal: Principal, status?: CandidateStatus): Promise<Candidate[]> {
    requireReviewer(principal);
    const records = await this.adapter.listRecords<Candidate>("candidates");
    return records
      .map((record) => record.value)
      .filter((candidate) => status === undefined || candidate.status === status)
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  async getCandidate(principal: Principal, candidateId: string): Promise<Candidate> {
    requireReviewer(principal);
    const record = await this.adapter.getRecord<Candidate>("candidates", candidateId);
    if (!record) {
      throw new NotFoundError("候选不存在");
    }
    return record.value;
  }

  private async verifyCandidatePreconditions(candidate: Candidate, currentItem: KnowledgeItem | null): Promise<void> {
    if (candidate.operation === "upsert") {
      if (candidate.baseItemVersion === 0) {
        if (currentItem) {
          throw new ConflictError("ITEM_VERSION_CONFLICT", "目标知识项已存在，候选基于的版本已过期");
        }
      } else if (
        !currentItem ||
        currentItem.status !== "published" ||
        currentItem.version !== candidate.baseItemVersion ||
        itemContentHash(currentItem) !== candidate.previousHash
      ) {
        throw new ConflictError("ITEM_VERSION_CONFLICT", "目标知识项版本已变化，候选需要重新编译");
      }
    } else if (
      !currentItem ||
      currentItem.status !== "published" ||
      currentItem.version !== candidate.baseItemVersion ||
      itemContentHash(currentItem) !== candidate.previousHash
    ) {
      throw new ConflictError("ITEM_VERSION_CONFLICT", "撤回候选基于的知识项版本已变化");
    }

    for (const [docId, revision] of Object.entries(candidate.baseSourceRevisions)) {
      const latest = await this.getLatestSnapshot(docId);
      if (!latest || latest.revision !== revision) {
        throw new ConflictError("CANDIDATE_STALE_SOURCE", `候选生成后源 ${docId} 已变化，需要重新编译`, {
          docId,
          candidateBaseRevision: revision,
          currentRevision: latest?.revision ?? null
        });
      }
    }
    for (const evidence of candidate.evidence) {
      const snapshot = await this.getSnapshot(evidence.docId, evidence.revision);
      if (!snapshot || !snapshot.present || snapshot.raw === null || snapshot.contentHash !== evidence.sourceContentHash) {
        throw new ConflictError("CANDIDATE_STALE_EVIDENCE", "候选证据快照不存在或不匹配");
      }
      const evidenceLines = snapshot.raw.split("\n").slice(evidence.lineStart - 1, evidence.lineEnd);
      const evidenceQuote = evidence.lineEnd >= evidence.lineStart ? evidenceLines.join("\n").trim() : "";
      if (
        evidenceQuote === "" ||
        evidence.lineEnd < evidence.lineStart ||
        evidence.lineEnd > snapshot.raw.split("\n").length ||
        evidenceQuote !== evidence.quote ||
        sha256Hex(evidence.quote) !== evidence.quoteSha256
      ) {
        throw new ConflictError("CANDIDATE_STALE_EVIDENCE", "候选证据行与快照不一致");
      }
      if (candidate.operation === "upsert") {
        const latest = await this.getLatestSnapshot(evidence.docId);
        if (!latest || !latest.present || latest.revision !== evidence.revision) {
          throw new ConflictError("CANDIDATE_STALE_SOURCE", "候选证据不是当前源版本");
        }
      }
    }
  }

  async approveCandidate(principal: Principal, candidateId: string, reason?: string): Promise<KnowledgeItem> {
    requireReviewer(principal);
    return this.adapter.withLock("knowledge-write", async () => {
      const candidateRecord = await this.adapter.getRecord<Candidate>("candidates", candidateId);
      if (!candidateRecord) {
        throw new NotFoundError("候选不存在");
      }
      const candidate = candidateRecord.value;
      if (candidate.status !== "pending") {
        throw new ConflictError("CANDIDATE_NOT_PENDING", `候选当前状态为 ${candidate.status}，不能再次审批`);
      }
      if (candidate.quarantined) {
        throw new ConflictError("CANDIDATE_QUARANTINED", "候选被隔离（敏感信息/重复锚点/访问范围无效），不能发布", {
          quarantineReasons: candidate.quarantineReasons
        });
      }
      const currentItemRecord = await this.adapter.getRecord<KnowledgeItem>("items", candidate.itemId);
      const currentItem = currentItemRecord?.value ?? null;
      await this.verifyCandidatePreconditions(candidate, currentItem);

      const now = this.now();
      const versionRecord = await this.adapter.getRecord<ItemVersionRecord>(
        "itemVersions",
        itemVersionKey(candidate.itemId, candidate.proposedVersion)
      );
      if (versionRecord) {
        throw new ConflictError("ITEM_VERSION_EXISTS", "目标知识项版本记录已存在，拒绝重复发布");
      }

      let newItem: KnowledgeItem;
      if (candidate.operation === "upsert") {
        newItem = {
          itemId: candidate.itemId,
          key: candidate.itemKey,
          kind: candidate.kind,
          title: candidate.title,
          statement: candidate.statement,
          appliesTo: candidate.appliesTo,
          access: candidate.access,
          ...(candidate.fromKey ? { fromKey: candidate.fromKey } : {}),
          ...(candidate.toKey ? { toKey: candidate.toKey } : {}),
          version: candidate.proposedVersion,
          status: "published",
          evidence: candidate.evidence,
          previousVersion: candidate.baseItemVersion === 0 ? null : candidate.baseItemVersion,
          publishedAt: currentItem?.publishedAt ?? now,
          updatedAt: now,
          ...(candidate.compilerProvenance ? { compilerProvenance: candidate.compilerProvenance } : {}),
          ...(candidate.callerProvenance ? { callerProvenance: candidate.callerProvenance } : {}),
          simulated: candidate.simulated,
          engine: candidate.engine
        };
      } else {
        const base = currentItem as KnowledgeItem;
        newItem = {
          itemId: base.itemId,
          key: base.key,
          kind: base.kind,
          title: base.title,
          statement: "",
          appliesTo: base.appliesTo,
          access: base.access,
          ...(base.fromKey ? { fromKey: base.fromKey } : {}),
          ...(base.toKey ? { toKey: base.toKey } : {}),
          version: candidate.proposedVersion,
          status: "withdrawn",
          evidence: [],
          previousVersion: candidate.baseItemVersion,
          publishedAt: base.publishedAt,
          updatedAt: now,
          withdrawnAt: now,
          withdrawalReason: reason?.trim() || "源版本变更后锚点缺失，审核通过撤回候选",
          ...(base.compilerProvenance ? { compilerProvenance: base.compilerProvenance } : {}),
          ...(base.callerProvenance ? { callerProvenance: base.callerProvenance } : {}),
          simulated: base.simulated,
          engine: base.engine
        };
      }
      const versionValue: ItemVersionRecord = { ...newItem, archivedAt: now };
      await this.adapter.putRecord(
        "itemVersions",
        itemVersionKey(newItem.itemId, newItem.version),
        versionValue,
        null
      );
      await this.adapter.putRecord("items", newItem.itemId, newItem, currentItemRecord?.revision ?? null);
      await this.retrieval.invalidateItem(newItem.itemId);
      await this.adapter.putRecord<Candidate>(
        "candidates",
        candidate.id,
        {
          ...candidate,
          status: "approved",
          reviewer: principal.id,
          decisionReason: reason?.trim() || undefined,
          decidedAt: now
        },
        candidateRecord.revision
      );
      await this.audit(principal.id, candidate.operation === "upsert" ? "candidate.approve" : "candidate.approve.withdraw", {
        candidateId: candidate.id,
        itemId: newItem.itemId,
        version: newItem.version
      });
      return newItem;
    });
  }

  async rejectCandidate(principal: Principal, candidateId: string, reason?: string): Promise<Candidate> {
    requireReviewer(principal);
    return this.adapter.withLock("knowledge-write", async () => {
      const candidateRecord = await this.adapter.getRecord<Candidate>("candidates", candidateId);
      if (!candidateRecord) {
        throw new NotFoundError("候选不存在");
      }
      if (candidateRecord.value.status !== "pending") {
        throw new ConflictError("CANDIDATE_NOT_PENDING", `候选当前状态为 ${candidateRecord.value.status}，不能拒绝`);
      }
      const rejected: Candidate = {
        ...candidateRecord.value,
        status: "rejected",
        reviewer: principal.id,
        decisionReason: reason?.trim() || undefined,
        decidedAt: this.now()
      };
      await this.adapter.putRecord("candidates", candidateId, rejected, candidateRecord.revision);
      await this.audit(principal.id, "candidate.reject", { candidateId });
      return rejected;
    });
  }

  async withdrawItem(principal: Principal, itemId: string, reason: string): Promise<KnowledgeItem> {
    requireReviewer(principal);
    if (typeof reason !== "string" || reason.trim().length === 0) {
      throw new ValidationError("撤回必须提供原因");
    }
    return this.adapter.withLock("knowledge-write", async () => {
      const itemRecord = await this.adapter.getRecord<KnowledgeItem>("items", itemId);
      if (!itemRecord) {
        throw new NotFoundError("知识项不存在");
      }
      const item = itemRecord.value;
      if (!canAccess(item.access, principal.scopes)) {
        throw new NotFoundError("知识项不存在或当前身份无权访问");
      }
      if (item.status === "withdrawn") {
        throw new ConflictError("ITEM_ALREADY_WITHDRAWN", "知识项已经撤回");
      }
      const now = this.now();
      const version = item.version + 1;
      const withdrawn: KnowledgeItem = {
        itemId: item.itemId,
        key: item.key,
        kind: item.kind,
        title: item.title,
        statement: "",
        appliesTo: item.appliesTo,
        access: item.access,
        ...(item.fromKey ? { fromKey: item.fromKey } : {}),
        ...(item.toKey ? { toKey: item.toKey } : {}),
        version,
        status: "withdrawn",
        evidence: [],
        previousVersion: item.version,
        publishedAt: item.publishedAt,
        updatedAt: now,
        withdrawnAt: now,
        withdrawalReason: reason.trim(),
        ...(item.compilerProvenance ? { compilerProvenance: item.compilerProvenance } : {}),
        ...(item.callerProvenance ? { callerProvenance: item.callerProvenance } : {}),
        simulated: item.simulated,
        engine: item.engine
      };
      await this.adapter.putRecord(
        "itemVersions",
        itemVersionKey(itemId, version),
        { ...withdrawn, archivedAt: now },
        null
      );
      await this.adapter.putRecord("items", itemId, withdrawn, itemRecord.revision);
      await this.retrieval.invalidateItem(itemId);
      await this.audit(principal.id, "item.withdraw", { itemId, version, reason: reason.trim() });
      return withdrawn;
    });
  }

  private async evaluatePublishedItem(principal: Principal, item: KnowledgeItem): Promise<{
    readable: boolean;
    freshness: Freshness;
    evidence: PublicEvidence[];
  }> {
    if (!canAccess(item.access, principal.scopes)) {
      return { readable: false, freshness: "source-missing", evidence: [] };
    }
    if (item.evidence.length === 0) {
      return { readable: true, freshness: "source-missing", evidence: [] };
    }
    const publicEvidence: PublicEvidence[] = [];
    let stale = false;
    let missing = false;
    for (const evidence of item.evidence) {
      const snapshot = await this.getSnapshot(evidence.docId, evidence.revision);
      const latest = await this.getLatestSnapshot(evidence.docId);
      if (!snapshot || !snapshot.present || !canAccess(snapshot.access, principal.scopes)) {
        return { readable: false, freshness: "source-missing", evidence: [] };
      }
      if (latest && !canAccess(latest.access, principal.scopes)) {
        return { readable: false, freshness: "source-missing", evidence: [] };
      }
      let sourceState: PublicEvidence["sourceState"];
      if (!latest || !latest.present) {
        sourceState = "missing";
        missing = true;
      } else if (latest.revision !== evidence.revision || latest.contentHash !== evidence.sourceContentHash) {
        sourceState = "stale";
        stale = true;
      } else {
        sourceState = "current";
      }
      publicEvidence.push({
        locator: evidence.locator,
        docId: evidence.docId,
        revision: evidence.revision,
        lineStart: evidence.lineStart,
        lineEnd: evidence.lineEnd,
        excerpt: evidence.quote,
        excerptSha256: evidence.quoteSha256,
        sourceState,
        sourceCurrentRevision: latest?.revision ?? null
      });
    }
    return {
      readable: true,
      freshness: missing ? "source-missing" : stale ? "stale" : "fresh",
      evidence: publicEvidence
    };
  }

  private toPublicItem(item: KnowledgeItem, freshness: Freshness, evidence: PublicEvidence[]): PublicItem {
    return {
      itemId: item.itemId,
      key: item.key,
      kind: item.kind,
      title: item.title,
      statement: item.statement,
      appliesTo: item.appliesTo,
      currentVersion: item.version,
      status: "published",
      freshness,
      evidence,
      ...(item.fromKey ? { fromKey: item.fromKey } : {}),
      ...(item.toKey ? { toKey: item.toKey } : {}),
      ...(item.compilerProvenance ? { compilerProvenance: item.compilerProvenance } : {}),
      ...(item.callerProvenance ? { callerProvenance: item.callerProvenance } : {}),
      simulated: item.simulated,
      engine: item.engine
    };
  }

  /**
   * Graph-only bulk read: published, readable and explicitly fresh (never stale
   * or source-missing) items. No retrieval engine or model is involved.
   */
  async listFreshPublicItems(principal: Principal): Promise<PublicItem[]> {
    const items = await this.listCurrentItems();
    const result: PublicItem[] = [];
    for (const item of items) {
      if (item.status !== "published") {
        continue;
      }
      const evaluation = await this.evaluatePublishedItem(principal, item);
      if (!evaluation.readable || evaluation.freshness !== "fresh") {
        continue;
      }
      result.push(this.toPublicItem(item, evaluation.freshness, evaluation.evidence));
    }
    return result;
  }

  private async collectRetrievalCandidates(
    principal: Principal,
    appliesTo: AppliesTo | undefined,
    includeStale: boolean
  ): Promise<{ candidates: RetrievalCandidate[]; excludedStaleCount: number }> {
    const items = await this.listCurrentItems();
    const candidates: RetrievalCandidate[] = [];
    let excludedStaleCount = 0;
    for (const item of items) {
      if (item.status !== "published" || !matchesAppliesTo(item.appliesTo, appliesTo)) {
        continue;
      }
      const evaluation = await this.evaluatePublishedItem(principal, item);
      if (!evaluation.readable) {
        continue;
      }
      const publicItem = this.toPublicItem(item, evaluation.freshness, evaluation.evidence);
      if (evaluation.freshness !== "fresh") {
        // A stale/source-missing item is never a vector-egress candidate. Drop
        // cached vectors for it as soon as an authorized reader observes it,
        // and only include it in BM25 when the caller explicitly opted in.
        await this.retrieval.invalidateItem(item.itemId);
        if (!includeStale) {
          excludedStaleCount += 1;
          continue;
        }
        candidates.push({ item: publicItem, fresh: false });
        continue;
      }
      candidates.push({ item: publicItem, fresh: true });
    }
    return { candidates, excludedStaleCount };
  }

  private async revalidateRetrievedItems(
    principal: Principal,
    results: PublicItem[],
    appliesTo: AppliesTo | undefined,
    includeStale: boolean
  ): Promise<{ results: PublicItem[]; changed: boolean }> {
    const revalidated: PublicItem[] = [];
    const changedItemIds = new Set<string>();
    let changed = false;
    for (const item of results) {
      const record = await this.adapter.getRecord<KnowledgeItem>("items", item.itemId);
      if (!record) {
        changed = true;
        changedItemIds.add(item.itemId);
        continue;
      }
      const current = record.value;
      if (
        current.status !== "published" ||
        !canAccess(current.access, principal.scopes) ||
        !matchesAppliesTo(current.appliesTo, appliesTo)
      ) {
        changed = true;
        changedItemIds.add(item.itemId);
        continue;
      }
      const originalShape = stableStringify({
        key: item.key,
        kind: item.kind,
        title: item.title,
        statement: item.statement,
        appliesTo: item.appliesTo,
        version: item.currentVersion,
        fromKey: item.fromKey ?? null,
        toKey: item.toKey ?? null
      });
      const currentShape = stableStringify({
        key: current.key,
        kind: current.kind,
        title: current.title,
        statement: current.statement,
        appliesTo: current.appliesTo,
        version: current.version,
        fromKey: current.fromKey ?? null,
        toKey: current.toKey ?? null
      });
      if (originalShape !== currentShape) {
        changed = true;
        changedItemIds.add(item.itemId);
        continue;
      }
      const evaluation = await this.evaluatePublishedItem(principal, current);
      if (!evaluation.readable) {
        changed = true;
        changedItemIds.add(item.itemId);
        continue;
      }
      if (evaluation.freshness !== "fresh" && !includeStale) {
        changed = true;
        changedItemIds.add(item.itemId);
        continue;
      }
      revalidated.push(this.toPublicItem(current, evaluation.freshness, evaluation.evidence));
    }
    for (const itemId of changedItemIds) {
      // Scope/freshness can change without an item version bump during an async
      // embedding call. Drop any vector cached for the raced item before the
      // service reruns against live candidates.
      await this.retrieval.invalidateItem(itemId);
    }
    return { results: revalidated, changed };
  }

  async searchKnowledge(principal: Principal, query: string, options: SearchOptions = {}): Promise<SearchResponse> {
    if (typeof query !== "string") {
      throw new ValidationError("query 必须为字符串");
    }
    const appliesTo = normalizeAppliesToInput(options.appliesTo);
    const includeStale = options.includeStale === true;
    let topK: number | undefined;
    if (options.topK !== undefined) {
      try {
        topK = resolveRetrievalTopK(options.topK, 20);
      } catch {
        throw new ValidationError("topK 必须是 1-100 的整数");
      }
    }
    const searchMode = options.searchMode;
    if (
      searchMode !== undefined &&
      searchMode !== "auto" &&
      searchMode !== "hybrid" &&
      searchMode !== "bm25"
    ) {
      throw new ValidationError("searchMode 只允许 auto、hybrid 或 bm25");
    }

    // Up to two passes: the first pass may embed asynchronously; every result
    // is then checked against current item version/scope/appliesTo/freshness.
    // If anything changed, rebuild the candidate list from live state and
    // search once more, never returning the raced version.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const collected = await this.collectRetrievalCandidates(principal, appliesTo, includeStale);
      const outcome = await this.retrieval.search(collected.candidates, query, {
        topK,
        searchMode
      });
      const rechecked = await this.revalidateRetrievedItems(
        principal,
        outcome.results,
        appliesTo,
        includeStale
      );
      if (!rechecked.changed || attempt === 1) {
        outcome.searchStatus.attempts = attempt + 1;
        outcome.searchStatus.revisionRechecked = true;
        if (rechecked.changed) {
          const dropped = outcome.results.length - rechecked.results.length;
          outcome.searchStatus.warnings.push(`post_embedding_revalidation_dropped:${dropped}`);
        }
        return {
          query,
          principal: principal.id,
          results: rechecked.results,
          total: rechecked.results.length,
          excludedStaleCount: collected.excludedStaleCount,
          searchMode: outcome.searchMode,
          searchStatus: outcome.searchStatus
        };
      }
    }
    // The loop above either returns or reruns once; this is unreachable.
    throw new CallerWikiError("RETRIEVAL_RETRY_UNAVAILABLE", "检索重试失败", 503);
  }

  async getRetrievalStatus(principal: Principal, options: SearchOptions = {}): Promise<SearchStatus> {
    const appliesTo = normalizeAppliesToInput(options.appliesTo);
    if (
      options.searchMode !== undefined &&
      options.searchMode !== "auto" &&
      options.searchMode !== "hybrid" &&
      options.searchMode !== "bm25"
    ) {
      throw new ValidationError("searchMode 只允许 auto、hybrid 或 bm25");
    }
    const collected = await this.collectRetrievalCandidates(principal, appliesTo, false);
    return this.retrieval.status(collected.candidates, { searchMode: options.searchMode });
  }

  async rebuildRetrieval(principal: Principal, options: SearchOptions = {}): Promise<RetrievalRebuildReport> {
    const appliesTo = normalizeAppliesToInput(options.appliesTo);
    const collected = await this.collectRetrievalCandidates(principal, appliesTo, false);
    return this.retrieval.rebuild(collected.candidates);
  }

  async getContextPack(
    principal: Principal,
    query: string,
    options: SearchOptions = {},
    maxItems = 6
  ): Promise<ContextPack> {
    const limit = Number.isInteger(maxItems) ? Math.min(Math.max(maxItems, 1), 20) : 6;
    const search = await this.searchKnowledge(principal, query, options);
    const results = search.results.slice(0, limit);
    const related: RelatedResult[] = [];
    const seen = new Set<string>();
    for (const item of results) {
      const relatedItems = await this.getRelated(principal, item.itemId, options);
      for (const relation of relatedItems) {
        const identity = `${relation.relation.relationItemId}:${relation.item.itemId}`;
        if (seen.has(identity)) {
          continue;
        }
        seen.add(identity);
        related.push(relation);
      }
    }
    const warnings: string[] = [];
    if (search.results.length > results.length) {
      warnings.push(`context truncated: returned ${results.length} of ${search.results.length} current items`);
    }
    if (search.excludedStaleCount > 0) {
      warnings.push(`excluded ${search.excludedStaleCount} stale/source-missing item(s)`);
    }
    if (search.searchStatus.fallbackReason) {
      warnings.push(`retrieval ${search.searchMode}: ${search.searchStatus.fallbackReason}`);
    }
    for (const warning of search.searchStatus.warnings) {
      warnings.push(`retrieval warning: ${warning}`);
    }
    return {
      query,
      generatedAt: this.now(),
      appliesTo: options.appliesTo ?? null,
      includeStale: options.includeStale === true,
      results,
      related,
      total: results.length,
      excludedStaleCount: search.excludedStaleCount,
      searchMode: search.searchMode,
      searchStatus: search.searchStatus,
      warnings
    };
  }

  async getItem(principal: Principal, itemId: string): Promise<PublicItem | WithdrawnTombstone> {
    const record = await this.adapter.getRecord<KnowledgeItem>("items", itemId);
    if (!record) {
      throw new NotFoundError("知识项不存在或当前身份无权访问");
    }
    const item = record.value;
    if (!canAccess(item.access, principal.scopes)) {
      throw new NotFoundError("知识项不存在或当前身份无权访问");
    }
    if (item.status === "withdrawn") {
      return {
        itemId: item.itemId,
        key: item.key,
        status: "withdrawn",
        currentVersion: item.version,
        appliesTo: item.appliesTo,
        withdrawnAt: item.withdrawnAt ?? null,
        withdrawalReason: item.withdrawalReason ?? null
      };
    }
    const evaluation = await this.evaluatePublishedItem(principal, item);
    if (!evaluation.readable) {
      throw new NotFoundError("知识项不存在或当前身份无权访问");
    }
    return this.toPublicItem(item, evaluation.freshness, evaluation.evidence);
  }

  async getRelated(principal: Principal, itemId: string, options: SearchOptions = {}): Promise<RelatedResult[]> {
    const center = await this.getItem(principal, itemId);
    if (center.status !== "published") {
      throw new NotFoundError("已撤回的知识项没有可查询的关联");
    }
    const appliesTo = normalizeAppliesToInput(options.appliesTo);
    const includeStale = options.includeStale === true;
    const items = await this.listCurrentItems();
    const published: Array<{ item: KnowledgeItem; publicItem: PublicItem }> = [];
    for (const item of items) {
      if (item.status !== "published") {
        continue;
      }
      const evaluation = await this.evaluatePublishedItem(principal, item);
      if (!evaluation.readable) {
        continue;
      }
      if (evaluation.freshness !== "fresh" && !includeStale) {
        continue;
      }
      published.push({ item, publicItem: this.toPublicItem(item, evaluation.freshness, evaluation.evidence) });
    }
    const results: RelatedResult[] = [];
    const seen = new Set<string>();
    const pushTarget = (relation: KnowledgeItem, targetKey: string | undefined, direction: "outgoing" | "incoming"): void => {
      if (!targetKey) {
        return;
      }
      for (const candidate of published) {
        if (candidate.item.kind === "relation" || candidate.item.key !== targetKey) {
          continue;
        }
        if (!matchesAppliesTo(candidate.item.appliesTo, appliesTo)) {
          continue;
        }
        const key = `${relation.itemId}:${candidate.item.itemId}`;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        results.push({
          item: candidate.publicItem,
          relation: {
            relationItemId: relation.itemId,
            statement: relation.statement,
            direction,
            locator: relation.evidence[0]?.locator ?? ""
          }
        });
      }
    };
    if (center.kind === "relation") {
      const relation = items.find((item) => item.itemId === center.itemId);
      if (relation) {
        pushTarget(relation, relation.fromKey, "outgoing");
        pushTarget(relation, relation.toKey, "incoming");
      }
    } else {
      for (const candidate of published) {
        if (candidate.item.kind !== "relation") {
          continue;
        }
        if (!matchesAppliesTo(candidate.item.appliesTo, appliesTo)) {
          continue;
        }
        if (candidate.item.fromKey === center.key) {
          pushTarget(candidate.item, candidate.item.toKey, "outgoing");
        }
        if (candidate.item.toKey === center.key) {
          pushTarget(candidate.item, candidate.item.fromKey, "incoming");
        }
      }
    }
    results.sort(
      (left, right) =>
        left.relation.relationItemId.localeCompare(right.relation.relationItemId) ||
        left.item.itemId.localeCompare(right.item.itemId)
    );
    return results;
  }

  async resolveSourceLocator(principal: Principal, locator: string): Promise<SourceLocatorView> {
    const match = /^callerwiki:\/\/source\/([a-z0-9][a-z0-9-]{2,63})@(\d+)#L(\d+)-L(\d+)$/.exec(locator);
    if (!match) {
      throw new ValidationError("来源定位符格式无效");
    }
    const docId = match[1] as string;
    const revision = Number(match[2]);
    const lineStart = Number(match[3]);
    const lineEnd = Number(match[4]);
    const latest = await this.getLatestSnapshot(docId);
    if (!latest || !latest.present || !canAccess(latest.access, principal.scopes)) {
      throw new NotFoundError("来源已删除、撤回或当前身份无权访问");
    }
    const snapshot = await this.getSnapshot(docId, revision);
    if (!snapshot || snapshot.raw === null || !canAccess(snapshot.access, principal.scopes)) {
      throw new NotFoundError("来源不存在或当前身份无权访问");
    }
    const lines = snapshot.raw.split("\n");
    if (lineStart < 1 || lineEnd < lineStart || lineEnd > lines.length) {
      throw new ValidationError("来源定位行号越界");
    }
    return {
      locator,
      docId,
      revision,
      path: snapshot.path,
      lineStart,
      lineEnd,
      excerpt: lines.slice(lineStart - 1, lineEnd).join("\n"),
      contentHash: snapshot.contentHash ?? sha256Hex(snapshot.raw),
      currentRevision: latest?.revision ?? null,
      isCurrent: Boolean(latest && latest.revision === revision && latest.contentHash === snapshot.contentHash),
      present: snapshot.present
    };
  }

  async listItemVersionsForTest(itemId: string): Promise<ItemVersionRecord[]> {
    const records = await this.adapter.listRecords<ItemVersionRecord>("itemVersions");
    return records
      .map((record) => record.value)
      .filter((version) => version.itemId === itemId)
      .sort((left, right) => left.version - right.version);
  }
}

export { extractClaims, locatorFor };
