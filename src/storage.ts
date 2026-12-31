import fs from "node:fs";
import path from "node:path";
import { OptimisticLockError, CallerWikiError, ValidationError } from "./errors.ts";

export interface StoredRecord<T> {
  key: string;
  revision: number;
  value: T;
  updatedAt: string;
}

export interface TextFile {
  key: string;
  text: string;
}

export interface StorageAdapter {
  init(): Promise<void>;
  getRecord<T>(collection: string, key: string): Promise<StoredRecord<T> | null>;
  putRecord<T>(
    collection: string,
    key: string,
    value: T,
    expectedRevision: number | null
  ): Promise<StoredRecord<T>>;
  deleteRecord(collection: string, key: string): Promise<boolean>;
  listRecords<T>(collection: string): Promise<StoredRecord<T>[]>;
  readText(key: string): Promise<string | null>;
  writeTextAtomic(key: string, text: string): Promise<void>;
  removeText(key: string): Promise<boolean>;
  listText(prefix: string): Promise<TextFile[]>;
  withLock<T>(name: string, fn: () => Promise<T>): Promise<T>;
}

type Clock = () => Date;

function nowIso(clock: Clock): string {
  return clock().toISOString();
}

function assertCollection(collection: string): void {
  if (!/^[a-zA-Z][a-zA-Z0-9-]{0,40}$/.test(collection)) {
    throw new ValidationError(`非法集合名：${collection}`);
  }
}

function assertRecordKey(key: string): void {
  if (key.length === 0 || key.length > 300 || key.includes("\0")) {
    throw new ValidationError("非法记录键");
  }
}

function normalizeTextKey(key: string): string {
  if (key.length === 0 || key.length > 500 || key.includes("\0") || key.includes("\\") || key.startsWith("/")) {
    throw new ValidationError(`非法文件键：${key}`);
  }
  const segments = key.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new ValidationError(`文件键不允许空段或上级引用：${key}`);
  }
  if (segments[0] === ".callerwiki-state" || segments[0] === ".callerwiki-locks" || segments[0]?.startsWith(".callerwiki-")) {
    throw new ValidationError("文件键不得访问内部状态目录");
  }
  return segments.join("/");
}

function normalizePrefix(prefix: string): string {
  if (prefix.includes("\\") || prefix.includes("\0") || prefix.startsWith("/")) {
    throw new ValidationError(`非法列表前缀：${prefix}`);
  }
  const normalized = prefix.replace(/\/+$/, "");
  if (normalized !== "") {
    normalizeTextKey(normalized);
  }
  return normalized === "" ? "" : `${normalized}/`;
}

function validateCollection(collection: string, key: string): void {
  assertCollection(collection);
  assertRecordKey(key);
}

export class MemoryStorageAdapter implements StorageAdapter {
  private records = new Map<string, Map<string, StoredRecord<unknown>>>();
  private texts = new Map<string, string>();
  private locks = new Map<string, Promise<void>>();
  private clock: Clock;

  constructor(options: { clock?: Clock } = {}) {
    this.clock = options.clock ?? (() => new Date());
  }

  async init(): Promise<void> {
    return;
  }

  private bucket(collection: string): Map<string, StoredRecord<unknown>> {
    let bucket = this.records.get(collection);
    if (!bucket) {
      bucket = new Map<string, StoredRecord<unknown>>();
      this.records.set(collection, bucket);
    }
    return bucket;
  }

  async getRecord<T>(collection: string, key: string): Promise<StoredRecord<T> | null> {
    assertCollection(collection);
    assertRecordKey(key);
    const record = this.bucket(collection).get(key);
    return record ? (structuredClone(record) as StoredRecord<T>) : null;
  }

  async putRecord<T>(
    collection: string,
    key: string,
    value: T,
    expectedRevision: number | null
  ): Promise<StoredRecord<T>> {
    validateCollection(collection, key);
    return this.withLock(`record:${collection}:${key}`, async () => {
      const bucket = this.bucket(collection);
      const existing = bucket.get(key);
      const actual = existing?.revision ?? 0;
      const expected = expectedRevision ?? 0;
      if (expected !== actual) {
        throw new OptimisticLockError(key, expectedRevision, actual, existing?.value);
      }
      const next: StoredRecord<T> = {
        key,
        revision: actual + 1,
        value: structuredClone(value),
        updatedAt: nowIso(this.clock)
      };
      bucket.set(key, structuredClone(next) as StoredRecord<unknown>);
      return structuredClone(next);
    });
  }

  async listRecords<T>(collection: string): Promise<StoredRecord<T>[]> {
    assertCollection(collection);
    return [...this.bucket(collection).values()]
      .map((record) => structuredClone(record) as StoredRecord<T>)
      .sort((left, right) => left.key.localeCompare(right.key));
  }

  async deleteRecord(collection: string, key: string): Promise<boolean> {
    validateCollection(collection, key);
    return this.withLock(`record:${collection}:${key}`, async () => this.bucket(collection).delete(key));
  }

  async readText(key: string): Promise<string | null> {
    const normalized = normalizeTextKey(key);
    const value = this.texts.get(normalized);
    return value === undefined ? null : value;
  }

  async writeTextAtomic(key: string, text: string): Promise<void> {
    const normalized = normalizeTextKey(key);
    await this.withLock(`text:${normalized}`, async () => {
      this.texts.set(normalized, text);
    });
  }

  async removeText(key: string): Promise<boolean> {
    const normalized = normalizeTextKey(key);
    return this.withLock(`text:${normalized}`, async () => this.texts.delete(normalized));
  }

  async listText(prefix: string): Promise<TextFile[]> {
    const normalizedPrefix = normalizePrefix(prefix);
    return [...this.texts.entries()]
      .filter(([key]) => key.startsWith(normalizedPrefix))
      .map(([key, text]) => ({ key, text }))
      .sort((left, right) => left.key.localeCompare(right.key));
  }

  async withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
    if (name.length === 0 || name.includes("\0")) {
      throw new ValidationError("非法锁名");
    }
    const previous = this.locks.get(name) ?? Promise.resolve();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.locks.set(name, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(name) === tail) {
        this.locks.delete(name);
      }
    }
  }
}

export class FileStorageAdapter implements StorageAdapter {
  private root: string;
  private stateRoot: string;
  private lockRoot: string;
  private clock: Clock;

  constructor(rootDir: string, options: { clock?: Clock } = {}) {
    this.root = path.resolve(rootDir);
    this.stateRoot = path.join(this.root, ".callerwiki-state");
    this.lockRoot = path.join(this.root, ".callerwiki-locks");
    this.clock = options.clock ?? (() => new Date());
  }

  get rootDir(): string {
    return this.root;
  }

  async init(): Promise<void> {
    fs.mkdirSync(this.stateRoot, { recursive: true, mode: 0o700 });
    fs.mkdirSync(this.lockRoot, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      fs.chmodSync(this.stateRoot, 0o700);
      fs.chmodSync(this.lockRoot, 0o700);
    }
  }

  private resolveTextPath(key: string): { key: string; full: string } {
    const normalized = normalizeTextKey(key);
    const full = path.resolve(this.root, ...normalized.split("/"));
    if (full !== this.root && !full.startsWith(this.root + path.sep)) {
      throw new ValidationError(`文件键越出数据目录：${key}`);
    }
    return { key: normalized, full };
  }

  private recordFile(collection: string, key: string): string {
    return path.join(this.stateRoot, collection, `${encodeURIComponent(key)}.json`);
  }

  async getRecord<T>(collection: string, key: string): Promise<StoredRecord<T> | null> {
    validateCollection(collection, key);
    try {
      const raw = fs.readFileSync(this.recordFile(collection, key), "utf8");
      return JSON.parse(raw) as StoredRecord<T>;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  async putRecord<T>(
    collection: string,
    key: string,
    value: T,
    expectedRevision: number | null
  ): Promise<StoredRecord<T>> {
    validateCollection(collection, key);
    return this.withLock(`record:${collection}:${key}`, async () => {
      const file = this.recordFile(collection, key);
      let existing: StoredRecord<T> | null = null;
      try {
        existing = JSON.parse(fs.readFileSync(file, "utf8")) as StoredRecord<T>;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
      const actual = existing?.revision ?? 0;
      const expected = expectedRevision ?? 0;
      if (expected !== actual) {
        throw new OptimisticLockError(key, expectedRevision, actual, existing?.value);
      }
      const next: StoredRecord<T> = {
        key,
        revision: actual + 1,
        value,
        updatedAt: nowIso(this.clock)
      };
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
      try {
        fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
        fs.renameSync(tmp, file);
      } catch (error) {
        fs.rmSync(tmp, { force: true });
        throw error;
      }
      return next;
    });
  }

  async deleteRecord(collection: string, key: string): Promise<boolean> {
    validateCollection(collection, key);
    return this.withLock(`record:${collection}:${key}`, async () => {
      try {
        fs.unlinkSync(this.recordFile(collection, key));
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return false;
        }
        throw error;
      }
    });
  }

  async listRecords<T>(collection: string): Promise<StoredRecord<T>[]> {
    assertCollection(collection);
    const dir = path.join(this.stateRoot, collection);
    let entries: string[];
    try {
      entries = fs.readdirSync(dir).filter((entry) => entry.endsWith(".json"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }
    const records = entries.map((entry) => JSON.parse(fs.readFileSync(path.join(dir, entry), "utf8")) as StoredRecord<T>);
    return records.sort((left, right) => left.key.localeCompare(right.key));
  }

  async readText(key: string): Promise<string | null> {
    const { full } = this.resolveTextPath(key);
    try {
      return fs.readFileSync(full, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  async writeTextAtomic(key: string, text: string): Promise<void> {
    const { key: normalized, full } = this.resolveTextPath(key);
    await this.withLock(`text:${normalized}`, async () => {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      const tmp = `${full}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
      try {
        fs.writeFileSync(tmp, text, "utf8");
        fs.renameSync(tmp, full);
      } catch (error) {
        fs.rmSync(tmp, { force: true });
        throw error;
      }
    });
  }

  async removeText(key: string): Promise<boolean> {
    const { key: normalized, full } = this.resolveTextPath(key);
    return this.withLock(`text:${normalized}`, async () => {
      try {
        fs.unlinkSync(full);
        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return false;
        }
        throw error;
      }
    });
  }

  async listText(prefix: string): Promise<TextFile[]> {
    const normalizedPrefix = normalizePrefix(prefix);
    const result: TextFile[] = [];
    const walk = (dir: string, relative: string): void => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return;
        }
        throw error;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) {
          continue;
        }
        if (relative === "" && (entry.name === ".callerwiki-state" || entry.name === ".callerwiki-locks" || entry.name.startsWith(".callerwiki-"))) {
          continue;
        }
        const childRelative = relative === "" ? entry.name : `${relative}/${entry.name}`;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, childRelative);
        } else if (entry.isFile() && `${childRelative}`.startsWith(normalizedPrefix)) {
          result.push({ key: childRelative, text: fs.readFileSync(full, "utf8") });
        }
      }
    };
    walk(this.root, "");
    return result.sort((left, right) => left.key.localeCompare(right.key));
  }

  async withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
    if (name.length === 0 || name.includes("\0")) {
      throw new ValidationError("非法锁名");
    }
    const lockDir = path.join(this.lockRoot, encodeURIComponent(name));
    fs.mkdirSync(this.lockRoot, { recursive: true });
    const deadline = Date.now() + 10_000;
    while (true) {
      try {
        fs.mkdirSync(lockDir);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
          throw error;
        }
        try {
          const stat = fs.statSync(lockDir);
          if (Date.now() - stat.mtimeMs > 30_000) {
            fs.rmSync(lockDir, { recursive: true, force: true });
            continue;
          }
        } catch {
          continue;
        }
        if (Date.now() > deadline) {
          throw new CallerWikiError("LOCK_TIMEOUT", `获取文件锁超时：${name}`, 503);
        }
        await new Promise((resolve) => setTimeout(resolve, 8));
      }
    }
    try {
      return await fn();
    } finally {
      fs.rmSync(lockDir, { recursive: true, force: true });
    }
  }
}
