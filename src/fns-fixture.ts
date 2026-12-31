import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { listenOnAllowedPort } from "./ephemeral-port.ts";
import { normalizeFolderPath } from "./folder-domain.ts";
import { sha256Hex, stableStringify } from "./hash.ts";

export interface FnsFixtureNote {
  path: string;
  pathHash: string;
  content: string;
  revision: number;
  deleted: boolean;
}

export interface FnsFixtureFile {
  path: string;
  pathHash: string;
  contentHash: string;
  data: Buffer;
}

export interface FnsFixtureFolder {
  path: string;
  pathHash: string;
  deleted: boolean;
}

export interface FnsFixtureRequest {
  method: string;
  pathname: string;
  query: URLSearchParams;
  body: Record<string, unknown> | null;
  count: number;
}

export interface FnsFixtureHooks {
  beforeRequest?: (request: FnsFixtureRequest, fixture: FnsFixture) => void | Promise<void>;
  afterListPage?: (
    request: FnsFixtureRequest,
    payload: { list: unknown[] | null; pager?: { page: number; pageSize: number; totalRows: number } },
    fixture: FnsFixture
  ) => void | Promise<void>;
}

export type FnsEmptyListMode = "array" | "null";

export interface FnsFixtureOptions {
  vault?: string;
  token?: string;
  /**
   * "array" is the historical fixture shape. "null" reproduces the FNS 3.7.2
   * REST DTO exercised by the synthetic fixture: empty pages serialize list:null with exact pager.
   */
  emptyListMode?: FnsEmptyListMode;
}

export interface FnsFixtureFailure {
  pathname: string;
  page?: number;
  remaining: number;
  httpStatus?: number;
  code?: number;
  body?: unknown;
  match?: (request: FnsFixtureRequest) => boolean;
}

function pathHash(pathname: string): string {
  return sha256Hex(pathname.replaceAll("/", "|")).slice(0, 16);
}

function contentHash(data: Buffer): string {
  return sha256Hex(data).slice(0, 16);
}

function parentFolder(filePath: string): string {
  const separator = filePath.lastIndexOf("/");
  return separator < 0 ? "" : filePath.slice(0, separator);
}

function toPosix(relative: string): string {
  return relative.split(path.sep).join("/");
}

function jsonResponse(response: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  response.end(body);
}

function ok(data: unknown): Record<string, unknown> {
  return { code: 1, status: true, message: "Success", data };
}

function businessFailure(code: number, message: string, data: unknown = null): Record<string, unknown> {
  return { code, status: false, message, data };
}

function asInteger(value: string | null, fallback: number): number {
  if (value === null || value === "") {
    return fallback;
  }
  return /^\d+$/.test(value) ? Number(value) : Number.NaN;
}

async function readJson(request: http.IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (chunks.length === 0) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Loopback-only fake FNS 3.7.2 protocol server. It intentionally enforces the same
 * envelope, header, pagination and conditional-write rules used by the client.
 * All fixture notes, accounts and tokens are synthetic and isolated from real FNS.
 */
export class FnsFixture {
  readonly vault: string;
  readonly token: string;
  readonly emptyListMode: FnsEmptyListMode;
  readonly notes = new Map<string, FnsFixtureNote>();
  readonly files = new Map<string, FnsFixtureFile>();
  readonly folders = new Map<string, FnsFixtureFolder>();
  readonly requests: FnsFixtureRequest[] = [];
  readonly failures: FnsFixtureFailure[] = [];
  hooks: FnsFixtureHooks = {};
  private server: http.Server | null = null;
  private urlString: string | null = null;

  constructor(options: FnsFixtureOptions = {}) {
    this.vault = options.vault ?? "callerwiki_synthetic";
    this.token = options.token ?? "synthetic-fns-token-not-a-real-secret-0001";
    this.emptyListMode = options.emptyListMode ?? "array";
  }

  get url(): string {
    if (!this.urlString) {
      throw new Error("FNS fixture server is not started");
    }
    return this.urlString;
  }

  private noteDto(note: FnsFixtureNote, includeContent: boolean): Record<string, unknown> {
    return {
      id: Number.parseInt(sha256Hex(note.path).slice(0, 8), 16),
      path: note.path,
      pathHash: note.pathHash,
      revision: note.revision,
      version: note.revision,
      mtime: 1_700_000_000_000 + note.revision,
      size: Buffer.byteLength(note.content),
      ...(includeContent ? { content: note.content } : {})
    };
  }

  private fileDto(file: FnsFixtureFile): Record<string, unknown> {
    return {
      path: file.path,
      pathHash: file.pathHash,
      contentHash: file.contentHash,
      size: file.data.byteLength,
      mtime: 1_700_000_000_000
    };
  }

  setNote(notePath: string, content: string, options: { revision?: number; deleted?: boolean } = {}): FnsFixtureNote {
    const previous = this.notes.get(notePath);
    const revision = options.revision ?? (previous ? previous.revision + 1 : 1);
    const note: FnsFixtureNote = {
      path: notePath,
      pathHash: pathHash(notePath),
      content,
      revision,
      deleted: options.deleted === true
    };
    this.notes.set(notePath, note);
    if (!note.deleted) {
      this.ensureFolderHierarchy(parentFolder(notePath));
    }
    return note;
  }

  updateNote(notePath: string, content: string): FnsFixtureNote {
    const current = this.notes.get(notePath);
    if (!current || current.deleted) {
      return this.setNote(notePath, content, { revision: 1 });
    }
    return this.setNote(notePath, content, { revision: current.revision + 1 });
  }

  renameNote(oldPath: string, newPath: string): FnsFixtureNote {
    const current = this.notes.get(oldPath);
    if (!current || current.deleted) {
      throw new Error(`fixture note not found: ${oldPath}`);
    }
    this.notes.delete(oldPath);
    const renamed: FnsFixtureNote = {
      ...current,
      path: newPath,
      pathHash: pathHash(newPath),
      revision: current.revision + 1
    };
    this.notes.set(newPath, renamed);
    this.ensureFolderHierarchy(parentFolder(newPath));
    return renamed;
  }

  softDeleteNote(notePath: string): FnsFixtureNote {
    const current = this.notes.get(notePath);
    if (!current || current.deleted) {
      throw new Error(`fixture note not found: ${notePath}`);
    }
    const deleted: FnsFixtureNote = { ...current, revision: current.revision + 1, deleted: true };
    this.notes.set(notePath, deleted);
    return deleted;
  }

  setFile(filePath: string, data: string | Buffer): FnsFixtureFile {
    const bytes = Buffer.isBuffer(data) ? Buffer.from(data) : Buffer.from(data, "utf8");
    const file: FnsFixtureFile = {
      path: filePath,
      pathHash: pathHash(filePath),
      contentHash: contentHash(bytes),
      data: bytes
    };
    this.files.set(filePath, file);
    this.ensureFolderHierarchy(parentFolder(filePath));
    return file;
  }

  setFolder(folderPath: string, options: { deleted?: boolean } = {}): FnsFixtureFolder {
    const normalized = normalizeFolderPath(folderPath);
    const folder: FnsFixtureFolder = {
      path: normalized,
      pathHash: pathHash(normalized),
      deleted: options.deleted === true
    };
    this.folders.set(normalized, folder);
    return folder;
  }

  ensureFolderHierarchy(folderPath: string): void {
    if (!folderPath) {
      return;
    }
    const parts = normalizeFolderPath(folderPath).split("/");
    for (let index = 1; index <= parts.length; index += 1) {
      const current = parts.slice(0, index).join("/");
      const existing = this.folders.get(current);
      if (!existing || existing.deleted) {
        this.setFolder(current);
      }
    }
  }

  deleteFolder(folderPath: string): FnsFixtureFolder {
    const normalized = normalizeFolderPath(folderPath);
    const existing = this.folders.get(normalized);
    if (existing) {
      existing.deleted = true;
      return existing;
    }
    const deleted: FnsFixtureFolder = { path: normalized, pathHash: pathHash(normalized), deleted: true };
    this.folders.set(normalized, deleted);
    return deleted;
  }

  folderTree(): { folders: Array<Record<string, unknown>> | null; rootNoteCount: number; rootFileCount: number } {
    const active = [...this.folders.values()]
      .filter((folder) => !folder.deleted)
      .sort((left, right) => left.path.localeCompare(right.path));
    const noteCounts = new Map<string, number>();
    const fileCounts = new Map<string, number>();
    for (const note of this.notes.values()) {
      if (!note.deleted) {
        const parent = parentFolder(note.path);
        noteCounts.set(parent, (noteCounts.get(parent) ?? 0) + 1);
      }
    }
    for (const file of this.files.values()) {
      const parent = parentFolder(file.path);
      fileCounts.set(parent, (fileCounts.get(parent) ?? 0) + 1);
    }
    const children = new Map<string, FnsFixtureFolder[]>();
    for (const folder of active) {
      const parent = parentFolder(folder.path);
      const list = children.get(parent) ?? [];
      list.push(folder);
      children.set(parent, list);
    }
    const build = (folder: FnsFixtureFolder): Record<string, unknown> => ({
      path: folder.path,
      name: folder.path.split("/").pop() ?? folder.path,
      noteCount: noteCounts.get(folder.path) ?? 0,
      fileCount: fileCounts.get(folder.path) ?? 0,
      ...(children.get(folder.path)?.length
        ? { children: (children.get(folder.path) ?? []).map(build) }
        : {})
    });
    const roots = (children.get("") ?? []).map(build);
    return {
      folders: roots.length ? roots : null,
      rootNoteCount: noteCounts.get("") ?? 0,
      rootFileCount: fileCounts.get("") ?? 0
    };
  }

  loadDirectory(rootDir: string): { notes: number; files: number } {
    const root = path.resolve(rootDir);
    const walk = (dir: string, relative: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) {
          continue;
        }
        const child = relative === "" ? entry.name : `${relative}/${entry.name}`;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, child);
        } else if (entry.isFile()) {
          if (child.toLowerCase().endsWith(".md") && !child.startsWith("attachments/")) {
            this.setNote(toPosix(child), fs.readFileSync(full, "utf8"), { revision: 1 });
          } else {
            this.setFile(toPosix(child), fs.readFileSync(full));
          }
        }
      }
    };
    walk(root, "");
    return { notes: this.notes.size, files: this.files.size };
  }

  failNext(
    pathname: string,
    options: {
      page?: number;
      count?: number;
      httpStatus?: number;
      code?: number;
      body?: unknown;
      match?: (request: FnsFixtureRequest) => boolean;
    } = {}
  ): void {
    this.failures.push({
      pathname,
      page: options.page,
      remaining: options.count ?? 1,
      httpStatus: options.httpStatus ?? 500,
      code: options.code ?? 500,
      body: options.body,
      match: options.match
    });
  }

  fingerprint(): string {
    return sha256Hex(
      stableStringify({
        notes: [...this.notes.values()]
          .filter((note) => !note.deleted)
          .sort((left, right) => left.path.localeCompare(right.path))
          .map((note) => [note.path, note.revision, sha256Hex(note.content)]),
        files: [...this.files.values()]
          .sort((left, right) => left.path.localeCompare(right.path))
          .map((file) => [file.path, sha256Hex(file.data)])
      })
    );
  }

  private listPage(
    entries: Array<Record<string, unknown>>,
    query: URLSearchParams
  ): { list: Array<Record<string, unknown>> | null; pager: { page: number; pageSize: number; totalRows: number } } | null {
    const page = asInteger(query.get("page"), 1);
    const pageSize = asInteger(query.get("pageSize"), 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return null;
    }
    const start = (page - 1) * pageSize;
    const list = entries.slice(start, start + pageSize);
    return {
      list: list.length === 0 && this.emptyListMode === "null" ? null : list,
      pager: { page, pageSize, totalRows: entries.length }
    };
  }

  private async handle(request: http.IncomingMessage, response: http.ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const method = request.method ?? "GET";
    const body = method === "GET" ? null : await readJson(request);
    const record: FnsFixtureRequest = {
      method,
      pathname: url.pathname,
      query: url.searchParams,
      body,
      count: this.requests.length + 1
    };
    this.requests.push(record);
    if (this.hooks.beforeRequest) {
      await this.hooks.beforeRequest(record, this);
    }

    const authorization = request.headers.authorization;
    const clientHeader = request.headers["x-client"];
    const clientName = request.headers["x-client-name"];
    if (
      authorization !== `Bearer ${this.token}` ||
      clientHeader !== "WebGui" ||
      typeof clientName !== "string" ||
      clientName.trim() === ""
    ) {
      jsonResponse(response, 200, businessFailure(307, "unauthorized", { error: "invalid synthetic token or client headers" }));
      return;
    }

    const failure = this.failures.find(
      (entry) =>
        entry.remaining > 0 &&
        entry.pathname === url.pathname &&
        (entry.page === undefined || entry.page === Number(url.searchParams.get("page"))) &&
        (entry.match === undefined || entry.match(record))
    );
    if (failure) {
      failure.remaining -= 1;
      jsonResponse(
        response,
        failure.httpStatus ?? 500,
        failure.body ?? { code: failure.code ?? 500, status: false, message: "synthetic upstream failure", data: null }
      );
      return;
    }

    const vaultFromQuery = url.searchParams.get("vault") ?? (typeof body?.vault === "string" ? body.vault : null);
    if (vaultFromQuery !== this.vault) {
      jsonResponse(response, 200, businessFailure(414, "note vault does not exist", null));
      return;
    }

    if (method === "GET" && url.pathname === "/api/folder/tree") {
      jsonResponse(response, 200, ok(this.folderTree()));
      return;
    }

    if (method === "GET" && url.pathname === "/api/folders") {
      const parent = normalizeFolderPath(url.searchParams.get("path") ?? "root", "FNS 父文件夹路径");
      const normalizedParent = parent === "root" ? "" : parent;
      const folders = [...this.folders.values()]
        .filter((folder) => !folder.deleted && parentFolder(folder.path) === normalizedParent)
        .sort((left, right) => left.path.localeCompare(right.path))
        .map((folder) => ({
          path: folder.path,
          pathHash: folder.pathHash,
          ctime: 1_700_000_000_000,
          mtime: 1_700_000_000_000
        }));
      jsonResponse(response, 200, ok(folders));
      return;
    }

    if (method === "GET" && url.pathname === "/api/folder") {
      const folderPath = url.searchParams.get("path") ?? "";
      const folder = this.folders.get(folderPath);
      if (!folder || folder.deleted) {
        jsonResponse(response, 200, businessFailure(445, "folder does not exist", null));
        return;
      }
      jsonResponse(response, 200, ok({
        path: folder.path,
        pathHash: folder.pathHash,
        ctime: 1_700_000_000_000,
        mtime: 1_700_000_000_000
      }));
      return;
    }

    if (method === "POST" && url.pathname === "/api/folder") {
      if (!body || typeof body.path !== "string") {
        jsonResponse(response, 200, businessFailure(505, "invalid folder parameters", null));
        return;
      }
      let folderPath: string;
      try {
        folderPath = normalizeFolderPath(body.path, "FNS 文件夹路径");
      } catch {
        jsonResponse(response, 200, businessFailure(505, "invalid folder path", null));
        return;
      }
      this.ensureFolderHierarchy(folderPath);
      const folder = this.folders.get(folderPath) as FnsFixtureFolder;
      jsonResponse(response, 200, ok({
        path: folder.path,
        pathHash: folder.pathHash,
        ctime: 1_700_000_000_000,
        mtime: 1_700_000_000_000
      }));
      return;
    }

    if (method === "DELETE" && url.pathname === "/api/folder") {
      const contentType = request.headers["content-type"] ?? "";
      if (!contentType.toLowerCase().includes("application/json") || !body || typeof body.path !== "string") {
        jsonResponse(response, 200, businessFailure(305, "DELETE requires a JSON body with path", null));
        return;
      }
      let folderPath: string;
      try {
        folderPath = normalizeFolderPath(body.path, "FNS 文件夹路径");
      } catch {
        jsonResponse(response, 200, businessFailure(505, "invalid folder path", null));
        return;
      }
      this.deleteFolder(folderPath);
      jsonResponse(response, 200, ok(null));
      return;
    }

    if (method === "GET" && url.pathname === "/api/notes") {
      const payload = this.listPage(
        [...this.notes.values()]
          .filter((note) => !note.deleted)
          .sort((left, right) => left.path.localeCompare(right.path))
          .map((note) => this.noteDto(note, false)),
        url.searchParams
      );
      if (!payload) {
        jsonResponse(response, 200, businessFailure(505, "invalid pagination", null));
        return;
      }
      if (this.hooks.afterListPage) {
        await this.hooks.afterListPage(record, payload, this);
      }
      jsonResponse(response, 200, ok(payload));
      return;
    }

    if (method === "GET" && url.pathname === "/api/note") {
      const notePath = url.searchParams.get("path") ?? "";
      const note = this.notes.get(notePath);
      if (!note || note.deleted) {
        jsonResponse(response, 200, businessFailure(430, "note does not exist", null));
        return;
      }
      jsonResponse(response, 200, ok(this.noteDto(note, true)));
      return;
    }

    if (method === "POST" && url.pathname === "/api/note") {
      if (!body || typeof body.path !== "string" || typeof body.content !== "string") {
        jsonResponse(response, 200, businessFailure(505, "invalid note parameters", null));
        return;
      }
      const notePath = body.path;
      const existing = this.notes.get(notePath);
      const requestedRevision = body.revision;
      if (existing && existing.deleted) {
        jsonResponse(
          response,
          409,
          businessFailure(453, "note is in recycle bin", {
            path: existing.path,
            revision: existing.revision,
            pathHash: existing.pathHash,
            deleted: true,
            content: ""
          })
        );
        return;
      }
      if (body.createOnly === true && existing) {
        jsonResponse(
          response,
          409,
          businessFailure(452, "note already exists", {
            path: existing.path,
            revision: existing.revision,
            pathHash: existing.pathHash,
            deleted: false,
            content: existing.content
          })
        );
        return;
      }
      if (existing) {
        if (!Number.isInteger(requestedRevision) || requestedRevision !== existing.revision) {
          jsonResponse(
            response,
            409,
            businessFailure(452, "revision conflict", {
              path: existing.path,
              revision: existing.revision,
              pathHash: existing.pathHash,
              deleted: false,
              content: existing.content
            })
          );
          return;
        }
        const updated = this.setNote(notePath, body.content, { revision: existing.revision + 1, deleted: false });
        jsonResponse(response, 200, ok(this.noteDto(updated, false)));
        return;
      }
      const created = this.setNote(notePath, body.content, { revision: 1, deleted: false });
      jsonResponse(response, 200, ok(this.noteDto(created, false)));
      return;
    }

    if (method === "POST" && url.pathname === "/api/note/rename") {
      if (
        !body ||
        typeof body.oldPath !== "string" ||
        typeof body.path !== "string" ||
        !Number.isInteger(body.revision)
      ) {
        jsonResponse(response, 200, businessFailure(505, "invalid rename parameters", null));
        return;
      }
      const existing = this.notes.get(body.oldPath);
      if (!existing || existing.deleted) {
        jsonResponse(response, 200, businessFailure(430, "note does not exist", null));
        return;
      }
      if (body.revision !== existing.revision) {
        jsonResponse(
          response,
          409,
          businessFailure(452, "revision conflict", {
            path: existing.path,
            revision: existing.revision,
            pathHash: existing.pathHash,
            deleted: false,
            content: existing.content
          })
        );
        return;
      }
      const collision = this.notes.get(body.path);
      if (collision && !collision.deleted && body.path !== body.oldPath) {
        jsonResponse(response, 409, businessFailure(452, "destination exists", this.noteDto(collision, true)));
        return;
      }
      const renamed = this.renameNote(body.oldPath, body.path);
      jsonResponse(response, 200, ok(this.noteDto(renamed, false)));
      return;
    }

    if (method === "DELETE" && url.pathname === "/api/note") {
      const contentType = request.headers["content-type"] ?? "";
      if (
        !contentType.toLowerCase().includes("application/json") ||
        !body ||
        typeof body.path !== "string" ||
        typeof body.pathHash !== "string" ||
        !Number.isInteger(body.revision)
      ) {
        jsonResponse(response, 200, businessFailure(305, "DELETE requires a JSON body with path/pathHash/revision", null));
        return;
      }
      const existing = this.notes.get(body.path);
      if (!existing || existing.deleted || body.pathHash !== existing.pathHash) {
        jsonResponse(response, 200, businessFailure(430, "note does not exist", null));
        return;
      }
      if (body.revision !== existing.revision) {
        jsonResponse(
          response,
          409,
          businessFailure(452, "revision conflict", {
            path: existing.path,
            revision: existing.revision,
            pathHash: existing.pathHash,
            deleted: false,
            content: existing.content
          })
        );
        return;
      }
      const deleted = this.softDeleteNote(body.path);
      jsonResponse(response, 200, ok(this.noteDto(deleted, false)));
      return;
    }

    if (method === "PUT" && url.pathname === "/api/note/restore") {
      if (
        !body ||
        typeof body.path !== "string" ||
        typeof body.pathHash !== "string" ||
        !Number.isInteger(body.revision)
      ) {
        jsonResponse(response, 200, businessFailure(505, "invalid restore parameters", null));
        return;
      }
      const existing = this.notes.get(body.path);
      if (!existing || body.pathHash !== existing.pathHash) {
        jsonResponse(response, 200, businessFailure(430, "note does not exist", null));
        return;
      }
      if (!existing.deleted || body.revision !== existing.revision) {
        jsonResponse(
          response,
          409,
          businessFailure(existing.deleted ? 452 : 453, "revision conflict", this.noteDto(existing, true))
        );
        return;
      }
      const restored = this.setNote(body.path, existing.content, { revision: existing.revision + 1, deleted: false });
      jsonResponse(response, 200, ok(this.noteDto(restored, false)));
      return;
    }

    if (method === "GET" && url.pathname === "/api/files") {
      const payload = this.listPage(
        [...this.files.values()]
          .sort((left, right) => left.path.localeCompare(right.path))
          .map((file) => this.fileDto(file)),
        url.searchParams
      );
      if (!payload) {
        jsonResponse(response, 200, businessFailure(505, "invalid pagination", null));
        return;
      }
      if (this.hooks.afterListPage) {
        await this.hooks.afterListPage(record, payload, this);
      }
      jsonResponse(response, 200, ok(payload));
      return;
    }

    if (method === "GET" && url.pathname === "/api/file") {
      const filePath = url.searchParams.get("path") ?? "";
      const file = this.files.get(filePath);
      if (!file) {
        jsonResponse(response, 404, businessFailure(428, "file does not exist", null));
        return;
      }
      if (url.searchParams.get("pathHash") && url.searchParams.get("pathHash") !== file.pathHash) {
        jsonResponse(response, 404, businessFailure(428, "file does not exist", null));
        return;
      }
      response.writeHead(200, {
        "content-type": "application/octet-stream",
        "content-length": file.data.byteLength,
        "cache-control": "no-store"
      });
      response.end(file.data);
      return;
    }

    jsonResponse(response, 200, businessFailure(404, "unknown endpoint", null));
  }

  async start(host = "127.0.0.1", port = 0): Promise<{ url: string; host: string; port: number }> {
    if (host !== "127.0.0.1" && host !== "::1" && host !== "localhost") {
      throw new Error("FNS fixture must stay on loopback");
    }
    if (this.server) {
      throw new Error("FNS fixture server is already started");
    }
    const server = http.createServer((request, response) => {
      void this.handle(request, response).catch((error: unknown) => {
        if (!response.headersSent) {
          jsonResponse(response, 500, businessFailure(500, error instanceof Error ? error.message : "fixture failure", null));
        } else {
          response.destroy();
        }
      });
    });
    const address = await listenOnAllowedPort(server, port, host);
    this.server = server;
    const printableHost = address.family === "IPv6" ? `[${address.address}]` : address.address;
    this.urlString = `http://${printableHost}:${address.port}`;
    return { url: this.urlString, host, port: address.port };
  }

  async close(): Promise<void> {
    if (!this.server) {
      return;
    }
    const server = this.server;
    this.server = null;
    this.urlString = null;
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}
