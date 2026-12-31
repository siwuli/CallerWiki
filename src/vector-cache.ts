import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CallerWikiError } from "./errors.ts";
import type { StorageAdapter } from "./storage.ts";

const COLLECTION = "retrievalVectors";
const FORMAT = "callerwiki-vector-cache-v1" as const;
const ALGORITHM = "aes-256-gcm" as const;

export interface VectorCacheIdentity {
  itemId: string;
  itemVersion: number;
  contentHash: string;
  fingerprint: string;
  provider: string;
  model: string;
  dimensions: number;
}

export interface VectorCacheEntry extends VectorCacheIdentity {
  vector: number[];
}

interface EncryptedVectorRecord {
  format: typeof FORMAT;
  alg: typeof ALGORITHM;
  iv: string;
  tag: string;
  ciphertext: string;
}

function assertIdentity(identity: VectorCacheIdentity): void {
  if (
    identity.itemId === "" ||
    !Number.isSafeInteger(identity.itemVersion) ||
    identity.itemVersion < 1 ||
    !/^[0-9a-f]{64}$/.test(identity.contentHash) ||
    !/^[0-9a-f]{64}$/.test(identity.fingerprint) ||
    identity.provider === "" ||
    identity.model === "" ||
    !Number.isSafeInteger(identity.dimensions) ||
    identity.dimensions < 1
  ) {
    throw new CallerWikiError("VECTOR_CACHE_IDENTITY_INVALID", "向量缓存身份无效", 422);
  }
}

function vectorCacheRecordKey(identity: Omit<VectorCacheIdentity, "provider" | "model" | "dimensions">): string {
  // itemId + current version + content hash + provider/model/dim/config
  // fingerprint. The fingerprint itself includes provider/model/dimensions.
  return `${identity.itemId}@v${identity.itemVersion}#${identity.contentHash}#${identity.fingerprint}`;
}

export function vectorCacheKeyFor(identity: Omit<VectorCacheIdentity, "provider" | "model" | "dimensions">): string {
  return vectorCacheRecordKey(identity);
}

function assertVector(vector: readonly number[], dimensions: number): void {
  if (!Array.isArray(vector) || vector.length !== dimensions) {
    throw new CallerWikiError("VECTOR_CACHE_DIMENSION_MISMATCH", "向量缓存维度与配置不一致", 500);
  }
  let squaredNorm = 0;
  for (const component of vector) {
    if (typeof component !== "number" || !Number.isFinite(component)) {
      throw new CallerWikiError("VECTOR_CACHE_VECTOR_INVALID", "向量缓存包含非有限数值", 500);
    }
    squaredNorm += component * component;
  }
  if (!Number.isFinite(squaredNorm) || squaredNorm === 0) {
    throw new CallerWikiError("VECTOR_CACHE_VECTOR_INVALID", "向量缓存为零向量或数值溢出", 500);
  }
}

function constantTimeKeyCheck(actual: Buffer): Buffer {
  if (actual.length !== 32) {
    throw new CallerWikiError("VECTOR_CACHE_KEY_INVALID", "向量缓存密钥必须为 32 字节", 500);
  }
  return Buffer.from(actual);
}

export function createEphemeralVectorCacheKey(): Buffer {
  return crypto.randomBytes(32);
}

/**
 * Read a 32-byte base64 key from a regular owner-only file. Symlinks,
 * group/world-readable files and files owned by another UID are rejected on
 * POSIX. The key is never logged or returned in status output.
 */
export function readVectorCacheKeyFile(file: string): Buffer {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(file);
  } catch {
    throw new CallerWikiError("VECTOR_CACHE_KEY_UNREADABLE", "无法读取向量缓存密钥文件", 500);
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new CallerWikiError("VECTOR_CACHE_KEY_INVALID", "向量缓存密钥文件必须为普通文件且不能是符号链接", 500);
  }
  if (process.platform !== "win32") {
    if ((stat.mode & 0o077) !== 0) {
      throw new CallerWikiError("VECTOR_CACHE_KEY_PERMISSIONS", "向量缓存密钥文件必须仅属主可读写", 500);
    }
    if (typeof process.getuid === "function" && stat.uid !== process.getuid()) {
      throw new CallerWikiError("VECTOR_CACHE_KEY_OWNER", "向量缓存密钥文件必须属于当前进程用户", 500);
    }
  }
  let decoded: Buffer;
  try {
    decoded = Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64");
  } catch {
    throw new CallerWikiError("VECTOR_CACHE_KEY_UNREADABLE", "无法读取向量缓存密钥文件", 500);
  }
  return constantTimeKeyCheck(decoded);
}

export function createVectorCacheKeyFile(file: string): Buffer {
  const resolved = path.resolve(file);
  try {
    fs.lstatSync(resolved);
    return readVectorCacheKeyFile(resolved);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  const parent = path.dirname(resolved);
  let parentExisted = false;
  try {
    parentExisted = fs.existsSync(parent);
    fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32" && !parentExisted) {
      fs.chmodSync(parent, 0o700);
    }
    const key = crypto.randomBytes(32);
    fs.writeFileSync(resolved, `${key.toString("base64")}\n`, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx"
    });
    if (process.platform !== "win32") {
      fs.chmodSync(resolved, 0o600);
    }
    return key;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      return readVectorCacheKeyFile(resolved);
    }
    throw new CallerWikiError("VECTOR_CACHE_KEY_UNWRITABLE", "无法创建向量缓存密钥文件", 500);
  }
}

/**
 * AES-256-GCM encrypted vector cache backed by the existing storage adapter.
 * Ciphertext is bound to its cache record key via AAD, so moving a vector to
 * another item/version/fingerprint cannot authenticate. Invalid records are
 * deleted and treated as misses; an old version is never reused.
 */
export class VectorCache {
  private readonly adapter: StorageAdapter;
  private readonly key: Buffer;
  private readonly maxEntries: number;

  constructor(adapter: StorageAdapter, key: Buffer, options: { maxEntries?: number } = {}) {
    this.adapter = adapter;
    this.key = constantTimeKeyCheck(key);
    this.maxEntries = options.maxEntries ?? 5_000;
    if (!Number.isSafeInteger(this.maxEntries) || this.maxEntries < 1) {
      throw new RangeError("maxEntries must be a positive integer");
    }
  }

  private encryptionKey(recordKey: string): Buffer {
    return crypto.createHash("sha256").update(`callerwiki-vector-cache-key-v1\n${recordKey}`).digest();
  }

  private aad(recordKey: string): Buffer {
    return Buffer.from(`${FORMAT}\0${recordKey}`, "utf8");
  }

  private encrypt(recordKey: string, entry: VectorCacheEntry): EncryptedVectorRecord {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.encryptionKey(recordKey), iv, {
      authTagLength: 16
    });
    cipher.setAAD(this.aad(recordKey));
    const plaintext = Buffer.from(JSON.stringify(entry), "utf8");
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      format: FORMAT,
      alg: ALGORITHM,
      iv: iv.toString("base64"),
      tag: tag.toString("base64"),
      ciphertext: ciphertext.toString("base64")
    };
  }

  private decrypt(recordKey: string, record: EncryptedVectorRecord): unknown {
    if (
      record === null ||
      typeof record !== "object" ||
      record.format !== FORMAT ||
      record.alg !== ALGORITHM ||
      typeof record.iv !== "string" ||
      typeof record.tag !== "string" ||
      typeof record.ciphertext !== "string"
    ) {
      throw new CallerWikiError("VECTOR_CACHE_RECORD_INVALID", "向量缓存记录格式无效", 500);
    }
    const iv = Buffer.from(record.iv, "base64");
    const tag = Buffer.from(record.tag, "base64");
    if (iv.length !== 12 || tag.length !== 16) {
      throw new CallerWikiError("VECTOR_CACHE_RECORD_INVALID", "向量缓存记录格式无效", 500);
    }
    const decipher = crypto.createDecipheriv("aes-256-gcm", this.encryptionKey(recordKey), iv, {
      authTagLength: 16
    });
    decipher.setAAD(this.aad(recordKey));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(record.ciphertext, "base64")),
      decipher.final()
    ]);
    return JSON.parse(plaintext.toString("utf8")) as unknown;
  }

  private validateEntry(entry: unknown, identity: VectorCacheIdentity): VectorCacheEntry | null {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      return null;
    }
    const candidate = entry as Record<string, unknown>;
    if (
      candidate.itemId !== identity.itemId ||
      candidate.itemVersion !== identity.itemVersion ||
      candidate.contentHash !== identity.contentHash ||
      candidate.fingerprint !== identity.fingerprint ||
      candidate.provider !== identity.provider ||
      candidate.model !== identity.model ||
      candidate.dimensions !== identity.dimensions ||
      !Array.isArray(candidate.vector) ||
      candidate.vector.length !== identity.dimensions
    ) {
      return null;
    }
    try {
      assertVector(candidate.vector as number[], identity.dimensions);
    } catch {
      return null;
    }
    return {
      ...identity,
      vector: (candidate.vector as number[]).slice()
    };
  }

  async get(identity: VectorCacheIdentity): Promise<VectorCacheEntry | null> {
    assertIdentity(identity);
    const recordKey = vectorCacheRecordKey(identity);
    const record = await this.adapter.getRecord<EncryptedVectorRecord>(COLLECTION, recordKey);
    if (!record) {
      return null;
    }
    try {
      const decrypted = this.decrypt(recordKey, record.value);
      const validated = this.validateEntry(decrypted, identity);
      if (validated) {
        return validated;
      }
    } catch {
      // Corrupt, wrong-key or moved ciphertext is a cache miss. Never reuse it.
    }
    await this.adapter.deleteRecord(COLLECTION, recordKey);
    return null;
  }

  async put(entry: VectorCacheEntry): Promise<void> {
    assertIdentity(entry);
    assertVector(entry.vector, entry.dimensions);
    const recordKey = vectorCacheRecordKey(entry);
    const encrypted = this.encrypt(recordKey, { ...entry, vector: entry.vector.slice() });
    await this.adapter.withLock("retrieval-vector-cache", async () => {
      const existing = await this.adapter.getRecord<EncryptedVectorRecord>(COLLECTION, recordKey);
      await this.adapter.putRecord(COLLECTION, recordKey, encrypted, existing?.revision ?? null);
    });
  }

  async delete(identity: VectorCacheIdentity): Promise<boolean> {
    assertIdentity(identity);
    return this.adapter.deleteRecord(COLLECTION, vectorCacheRecordKey(identity));
  }

  async removeItem(itemId: string): Promise<number> {
    if (itemId === "") {
      return 0;
    }
    return this.adapter.withLock("retrieval-vector-cache", async () => {
      const prefix = `${itemId}@v`;
      const records = await this.adapter.listRecords<EncryptedVectorRecord>(COLLECTION);
      let removed = 0;
      for (const record of records) {
        if (record.key.startsWith(prefix) && (await this.adapter.deleteRecord(COLLECTION, record.key))) {
          removed += 1;
        }
      }
      return removed;
    });
  }

  async removeItemExcept(itemId: string, keepRecordKey: string): Promise<number> {
    if (itemId === "") {
      return 0;
    }
    return this.adapter.withLock("retrieval-vector-cache", async () => {
      const prefix = `${itemId}@v`;
      const records = await this.adapter.listRecords<EncryptedVectorRecord>(COLLECTION);
      let removed = 0;
      for (const record of records) {
        if (
          record.key.startsWith(prefix) &&
          record.key !== keepRecordKey &&
          (await this.adapter.deleteRecord(COLLECTION, record.key))
        ) {
          removed += 1;
        }
      }
      return removed;
    });
  }

  /**
   * One-pass invalidation for a set of current items. For every keyed item,
   * records whose key is not in its current keep set (old version, old content
   * hash, old provider/model/dim/config fingerprint) are removed. Items absent
   * from the map are left alone so a principal-specific search never purges
   * vectors belonging to another authorization scope.
   */
  async pruneForItems(keepByItem: ReadonlyMap<string, ReadonlySet<string>>): Promise<number> {
    if (keepByItem.size === 0) {
      return 0;
    }
    return this.adapter.withLock("retrieval-vector-cache", async () => {
      const records = await this.adapter.listRecords<EncryptedVectorRecord>(COLLECTION);
      let removed = 0;
      for (const record of records) {
        const separator = record.key.indexOf("@v");
        if (separator <= 0) {
          continue;
        }
        const itemId = record.key.slice(0, separator);
        const keep = keepByItem.get(itemId);
        if (
          keep !== undefined &&
          !keep.has(record.key) &&
          (await this.adapter.deleteRecord(COLLECTION, record.key))
        ) {
          removed += 1;
        }
      }
      return removed;
    });
  }

  async listKeys(): Promise<string[]> {
    const records = await this.adapter.listRecords<EncryptedVectorRecord>(COLLECTION);
    return records.map((record) => record.key);
  }

  async enforceLimit(): Promise<number> {
    return this.adapter.withLock("retrieval-vector-cache", async () => {
      const records = await this.adapter.listRecords<EncryptedVectorRecord>(COLLECTION);
      if (records.length <= this.maxEntries) {
        return 0;
      }
      const ordered = records
        .slice()
        .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt) || left.key.localeCompare(right.key));
      let removed = 0;
      for (const record of ordered.slice(0, records.length - this.maxEntries)) {
        if (await this.adapter.deleteRecord(COLLECTION, record.key)) {
          removed += 1;
        }
      }
      return removed;
    });
  }

  async pruneExcept(keepRecordKeys: ReadonlySet<string>): Promise<number> {
    return this.adapter.withLock("retrieval-vector-cache", async () => {
      const records = await this.adapter.listRecords<EncryptedVectorRecord>(COLLECTION);
      let removed = 0;
      for (const record of records) {
        if (!keepRecordKeys.has(record.key) && (await this.adapter.deleteRecord(COLLECTION, record.key))) {
          removed += 1;
        }
      }
      return removed;
    });
  }
}
