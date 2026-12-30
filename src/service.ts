import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, CallerWikiError, ValidationError } from "./errors.ts";
import { extractClaims, lineAt, normalizeMarkdown, parseMarkdownSource } from "./frontmatter.ts";
import { sha256Hex } from "./hash.ts";
import { MOCK_ENGINE, compileMock, itemContentHash, locatorFor } from "./mock-compiler.ts";
import { canAccess, evaluateSearchQuery, matchesAppliesTo } from "./search.ts";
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
  private clock: Clock;

  constructor(adapter: StorageAdapter, options: { clock?: Clock } = {}) {
    this.adapter = adapter;
    this.clock = options.clock ?? (() => new Date());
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
      { actorId, action, at: this.now(), details },
      null
    );
  }

  private async parseSourceWithAttachments(raw: string): Promise<{
    parsed: ReturnType<typeof parseMarkdownSource>;
    attachments: AttachmentRef[];
  }> {
    const parsed = parseMarkdownSource(raw);
    const attachments: AttachmentRef[] = [];
    for (const name of parsed.frontmatter.attachments) {
      const content = await this.adapter.readText(`vault/attachments/${name}`);
      if (content === null) {
        throw new ValidationError(`附件不存在：attachments/${name}`);
      }
      attachments.push({ name, sha256: sha256Hex(content) });
    }
    return { parsed, attachments };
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

  private async listLatestSnapshots(): Promise<SourceSnapshot[]> {
    const states = await this.adapter.listRecords<DocState>("docs");
    const snapshots: SourceSnapshot[] = [];
    for (const state of states) {
      const snapshot = await this.getLatestSnapshot(state.value.docId);
      if (snapshot) {
        snapshots.push(snapshot);
      }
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
    return this.adapter.withLock("sources", async () => {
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
          const { parsed, attachments } = await this.parseSourceWithAttachments(file.text);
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
    });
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
      const rawLine = lineAt(snapshot.raw, evidence.lineStart);
      if (rawLine === null || rawLine.trim() !== evidence.quote) {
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
          simulated: true,
          engine: MOCK_ENGINE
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
          simulated: true,
          engine: MOCK_ENGINE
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
        simulated: true,
        engine: MOCK_ENGINE
      };
      await this.adapter.putRecord(
        "itemVersions",
        itemVersionKey(itemId, version),
        { ...withdrawn, archivedAt: now },
        null
      );
      await this.adapter.putRecord("items", itemId, withdrawn, itemRecord.revision);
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
      simulated: true,
      engine: MOCK_ENGINE
    };
  }

  async searchKnowledge(principal: Principal, query: string, options: SearchOptions = {}): Promise<SearchResponse> {
    if (typeof query !== "string") {
      throw new ValidationError("query 必须为字符串");
    }
    const appliesTo = normalizeAppliesToInput(options.appliesTo);
    const includeStale = options.includeStale === true;
    const items = await this.listCurrentItems();
    const scored: Array<{ item: PublicItem; score: number }> = [];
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
      const match = evaluateSearchQuery(query, publicItem);
      if (query.trim() !== "") {
        const requiredMatches = Math.min(2, match.tokenCount);
        if (!match.fullPhrase && match.distinctMatched < requiredMatches) {
          continue;
        }
      }
      if (evaluation.freshness !== "fresh" && !includeStale) {
        excludedStaleCount += 1;
        continue;
      }
      scored.push({ item: publicItem, score: match.score });
    }
    scored.sort((left, right) => right.score - left.score || left.item.itemId.localeCompare(right.item.itemId));
    return {
      query,
      principal: principal.id,
      results: scored.map((entry) => entry.item),
      total: scored.length,
      excludedStaleCount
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
    const snapshot = await this.getSnapshot(docId, revision);
    if (!snapshot || snapshot.raw === null || !canAccess(snapshot.access, principal.scopes)) {
      throw new NotFoundError("来源不存在或当前身份无权访问");
    }
    const lines = snapshot.raw.split("\n");
    if (lineStart < 1 || lineEnd < lineStart || lineEnd > lines.length) {
      throw new ValidationError("来源定位行号越界");
    }
    const latest = await this.getLatestSnapshot(docId);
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
