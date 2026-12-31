import fs from "node:fs";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual
} from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, CallerWikiError, ValidationError } from "./errors.ts";
import type { StorageAdapter } from "./storage.ts";
import type { Principal } from "./types.ts";

export const SESSION_COOKIE = "callerwiki_session";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const AUTH_CAPABILITIES = [
  "knowledge:read",
  "docs:read",
  "docs:write",
  "files:read",
  "review:write",
  "sources:read",
  "sources:write",
  "proposals:write",
  "proposals:review",
  "owner:manage"
] as const;
export type AuthCapability = (typeof AUTH_CAPABILITIES)[number];

export interface PasswordHash {
  algorithm: "scrypt";
  N: number;
  r: number;
  p: number;
  salt: string;
  hash: string;
}

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  role: "owner" | "member";
  scopes: string[];
  password: PasswordHash;
  disabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: "owner" | "member";
  scopes: string[];
  disabled: boolean;
  createdAt: string;
}

export interface ApiTokenRecord {
  id: string;
  label: string;
  ownerUserId: string;
  tokenHash: string;
  capabilities: AuthCapability[];
  dataScopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface PublicApiToken {
  id: string;
  label: string;
  capabilities: AuthCapability[];
  dataScopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface SessionRecord {
  id: string;
  userId: string;
  csrfToken: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface AuthContext {
  kind: "session" | "token" | "demo";
  principal: Principal;
  capabilities: Set<AuthCapability>;
  user: PublicUser | null;
  token: PublicApiToken | null;
  csrfToken: string | null;
  sessionId: string | null;
}

export interface LoginResult {
  sessionToken: string;
  context: AuthContext;
  maxAgeSeconds: number;
}

function nowMs(clock: () => Date): number {
  return clock().getTime();
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function randomToken(prefix: string): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

function hashPassword(password: string): PasswordHash {
  const N = 16_384;
  const r = 8;
  const p = 1;
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return {
    algorithm: "scrypt",
    N,
    r,
    p,
    salt: salt.toString("hex"),
    hash: derived.toString("hex")
  };
}

function verifyPassword(password: string, stored: PasswordHash): boolean {
  try {
    const derived = scryptSync(password, Buffer.from(stored.salt, "hex"), 64, {
      N: stored.N,
      r: stored.r,
      p: stored.p,
      maxmem: 64 * 1024 * 1024
    });
    const expected = Buffer.from(stored.hash, "hex");
    return expected.length === derived.length && timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

function validatePassword(password: string): void {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128 ||
    password.includes("\0") ||
    password.trim().length < 10
  ) {
    throw new ValidationError("密码必须为 12-128 个字符，且不能只由空白构成");
  }
}

function normalizeUsername(username: string): string {
  const normalized = username.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalized)) {
    throw new ValidationError("用户名必须为 3-32 位小写字母、数字、点、下划线或连字符");
  }
  return normalized;
}

function validateCapabilities(capabilities: unknown): AuthCapability[] {
  if (!Array.isArray(capabilities) || capabilities.length === 0) {
    throw new ValidationError("必须显式选择至少一个权限");
  }
  const allowed = new Set<string>(AUTH_CAPABILITIES);
  const result = [...new Set(capabilities.map((value) => String(value)))] as AuthCapability[];
  if (result.some((capability) => !allowed.has(capability))) {
    throw new ValidationError("包含未知权限");
  }
  return result.sort();
}

function validateDataScopes(dataScopes: unknown): string[] {
  if (!Array.isArray(dataScopes)) {
    throw new ValidationError("数据范围必须是数组");
  }
  const result = [...new Set(dataScopes.map((value) => String(value)))].sort();
  if (result.some((scope) => !/^[a-z][a-z0-9_-]*:[a-z0-9_-]+$/.test(scope))) {
    throw new ValidationError("数据范围格式无效");
  }
  return result;
}

function validateAccountScopes(scopes: unknown): string[] {
  if (!Array.isArray(scopes)) {
    throw new ValidationError("账户 scopes 必须是数组");
  }
  const values = [...new Set(scopes.map((value) => String(value)))];
  for (const value of values) {
    if (!(AUTH_CAPABILITIES as readonly string[]).includes(value) && !/^[a-z][a-z0-9_-]*:[a-z0-9_-]+$/.test(value)) {
      throw new ValidationError(`未知账户 scope：${value}`);
    }
  }
  return values.sort();
}

function capabilitiesFromScopes(scopes: string[]): AuthCapability[] {
  return AUTH_CAPABILITIES.filter((capability) => scopes.includes(capability));
}

function publicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    scopes: [...user.scopes],
    disabled: user.disabled,
    createdAt: user.createdAt
  };
}

function publicToken(token: ApiTokenRecord): PublicApiToken {
  return {
    id: token.id,
    label: token.label,
    capabilities: [...token.capabilities],
    dataScopes: [...token.dataScopes],
    createdAt: token.createdAt,
    lastUsedAt: token.lastUsedAt,
    revokedAt: token.revokedAt
  };
}

/**
 * A minimal local identity store. Password/token verifiers are persisted as one-way
 * hashes; raw session/API tokens exist only in the HTTP response that issued them.
 * There is no default account, no default owner password and no public registration.
 */
export class AuthService {
  readonly adapter: StorageAdapter;
  private clock: () => Date;
  private failedLogins = new Map<string, { count: number; windowStart: number; blockedUntil: number }>();
  private dummyPassword: PasswordHash;

  constructor(adapter: StorageAdapter, options: { clock?: () => Date } = {}) {
    this.adapter = adapter;
    this.clock = options.clock ?? (() => new Date());
    this.dummyPassword = hashPassword(randomToken("synthetic-dummy-"));
  }

  private now(): string {
    return this.clock().toISOString();
  }

  private async listUsersInternal(): Promise<Array<{ record: any; value: UserRecord }>> {
    const records = await this.adapter.listRecords<UserRecord>("users");
    return records.map((record) => ({ record, value: record.value }));
  }

  async listUsers(actor: AuthContext): Promise<PublicUser[]> {
    this.requireCapability(actor, "owner:manage");
    return (await this.listUsersInternal())
      .map((entry) => publicUser(entry.value))
      .sort((left, right) => left.username.localeCompare(right.username));
  }

  async isConfigured(): Promise<boolean> {
    return (await this.adapter.listRecords<UserRecord>("users")).some((record) => !record.value.disabled);
  }

  async assertConfigured(): Promise<void> {
    if (!(await this.isConfigured())) {
      throw new CallerWikiError(
        "AUTH_NOT_CONFIGURED",
        "认证尚未引导：没有可用本地账户，服务按 fail closed 拒绝启动。请先使用受限环境变量或 secret 文件执行 auth-bootstrap。",
        503
      );
    }
  }

  private async findUserByUsername(username: string): Promise<{ record: any; value: UserRecord } | null> {
    const normalized = username.trim().toLowerCase();
    return (await this.listUsersInternal()).find((entry) => entry.value.username === normalized) ?? null;
  }

  /**
   * Only works while the local store has no users. Callers must pass the password
   * from a server-side environment variable or a 0600 secret file; never a default.
   */
  async bootstrapOwner(input: {
    username: string;
    displayName?: string;
    password: string;
    dataScopes: string[];
  }): Promise<PublicUser> {
    const existing = await this.adapter.listRecords<UserRecord>("users");
    if (existing.length > 0) {
      throw new ConflictError("AUTH_ALREADY_BOOTSTRAPPED", "本地账户已存在，拒绝再次引导 owner");
    }
    validatePassword(input.password);
    const username = normalizeUsername(input.username);
    const dataScopes = validateDataScopes(input.dataScopes);
    const now = this.now();
    const user: UserRecord = {
      id: `user-${randomUUID()}`,
      username,
      displayName: (input.displayName ?? "本地所有者").trim().slice(0, 80) || "本地所有者",
      role: "owner",
      scopes: [...new Set([...dataScopes, "reviewer", ...AUTH_CAPABILITIES])].sort(),
      password: hashPassword(input.password),
      disabled: false,
      createdAt: now,
      updatedAt: now
    };
    await this.adapter.putRecord("users", user.id, user, null);
    return publicUser(user);
  }

  async createUser(
    actor: AuthContext,
    input: {
      username: string;
      displayName?: string;
      password: string;
      dataScopes: string[];
      capabilities: string[];
      role?: "member";
    }
  ): Promise<PublicUser> {
    this.requireCapability(actor, "owner:manage");
    validatePassword(input.password);
    const username = normalizeUsername(input.username);
    if (await this.findUserByUsername(username)) {
      throw new ConflictError("USERNAME_EXISTS", "用户名已存在");
    }
    const capabilities = validateCapabilities(input.capabilities);
    if (capabilities.includes("owner:manage")) {
      throw new ValidationError("成员账户不得被授予 owner:manage；请使用本地 owner 引导");
    }
    const dataScopes = validateDataScopes(input.dataScopes);
    const now = this.now();
    const user: UserRecord = {
      id: `user-${randomUUID()}`,
      username,
      displayName: (input.displayName ?? username).trim().slice(0, 80) || username,
      role: "member",
      scopes: [...new Set([...dataScopes, ...capabilities])].sort(),
      password: hashPassword(input.password),
      disabled: false,
      createdAt: now,
      updatedAt: now
    };
    await this.adapter.putRecord("users", user.id, user, null);
    return publicUser(user);
  }

  async setUserDisabled(actor: AuthContext, userId: string, disabled: boolean): Promise<PublicUser> {
    this.requireCapability(actor, "owner:manage");
    const record = await this.adapter.getRecord<UserRecord>("users", userId);
    if (!record) {
      throw new NotFoundError("账户不存在");
    }
    if (record.value.id === actor.principal.id && disabled) {
      throw new ConflictError("CANNOT_DISABLE_SELF", "不能禁用当前正在使用的 owner 账户");
    }
    if (record.value.role === "owner" && disabled) {
      const owners = (await this.listUsersInternal()).filter((entry) => entry.value.role === "owner" && !entry.value.disabled);
      if (owners.length <= 1) {
        throw new ConflictError("LAST_OWNER_PROTECTED", "不能禁用最后一个本地 owner");
      }
    }
    const updated: UserRecord = { ...record.value, disabled, updatedAt: this.now() };
    await this.adapter.putRecord("users", userId, updated, record.revision);
    return publicUser(updated);
  }

  private rateKeys(username: string, remoteKey: string): string[] {
    return [`user:${username.trim().toLowerCase()}`, `ip:${remoteKey}`];
  }

  private checkRateLimit(username: string, remoteKey: string): void {
    const now = nowMs(this.clock);
    for (const key of this.rateKeys(username, remoteKey)) {
      const entry = this.failedLogins.get(key);
      if (entry && entry.blockedUntil > now) {
        throw new CallerWikiError("AUTH_RATE_LIMITED", "登录失败次数过多，请稍后再试", 429);
      }
    }
  }

  private recordLoginFailure(username: string, remoteKey: string): void {
    const now = nowMs(this.clock);
    for (const key of this.rateKeys(username, remoteKey)) {
      let entry = this.failedLogins.get(key);
      if (!entry || now - entry.windowStart > 10 * 60 * 1000) {
        entry = { count: 0, windowStart: now, blockedUntil: 0 };
      }
      entry.count += 1;
      if (entry.count >= 5) {
        entry.blockedUntil = now + 10 * 60 * 1000;
      }
      this.failedLogins.set(key, entry);
    }
  }

  private clearLoginFailures(username: string, remoteKey: string): void {
    for (const key of this.rateKeys(username, remoteKey)) {
      this.failedLogins.delete(key);
    }
  }

  async login(username: string, password: string, remoteKey: string): Promise<LoginResult> {
    this.checkRateLimit(username, remoteKey);
    const found = await this.findUserByUsername(username);
    const candidateHash = found?.value.password ?? this.dummyPassword;
    const valid = verifyPassword(password, candidateHash);
    if (!found || found.value.disabled || !valid) {
      this.recordLoginFailure(username, remoteKey);
      throw new CallerWikiError("AUTH_INVALID_CREDENTIALS", "用户名或密码错误", 401);
    }
    this.clearLoginFailures(username, remoteKey);
    const now = nowMs(this.clock);
    const sessionToken = randomToken("callerwiki_sess_");
    const csrfToken = randomToken("callerwiki_csrf_");
    const session: SessionRecord = {
      id: tokenHash(sessionToken),
      userId: found.value.id,
      csrfToken,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
      revokedAt: null
    };
    await this.adapter.putRecord("sessions", session.id, session, null);
    const context = this.contextForUser(found.value, {
      kind: "session",
      csrfToken,
      sessionId: session.id,
      capabilities: capabilitiesFromScopes(found.value.scopes)
    });
    return { sessionToken, context, maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000) };
  }

  private contextForUser(
    user: UserRecord,
    source: {
      kind: "session" | "demo";
      csrfToken: string | null;
      sessionId: string | null;
      capabilities: AuthCapability[];
    }
  ): AuthContext {
    const effective = [...new Set([...user.scopes, ...(source.capabilities.includes("review:write") ? ["reviewer"] : [])])];
    return {
      kind: source.kind,
      principal: { id: user.id, scopes: effective },
      capabilities: new Set(source.capabilities),
      user: publicUser(user),
      token: null,
      csrfToken: source.csrfToken,
      sessionId: source.sessionId
    };
  }

  async authenticateSession(sessionToken: string): Promise<AuthContext | null> {
    if (!sessionToken || sessionToken.length > 300) {
      return null;
    }
    const id = tokenHash(sessionToken);
    const record = await this.adapter.getRecord<SessionRecord>("sessions", id);
    if (!record || record.value.revokedAt) {
      return null;
    }
    if (Date.parse(record.value.expiresAt) <= nowMs(this.clock)) {
      return null;
    }
    const userRecord = await this.adapter.getRecord<UserRecord>("users", record.value.userId);
    if (!userRecord || userRecord.value.disabled) {
      return null;
    }
    return this.contextForUser(userRecord.value, {
      kind: "session",
      csrfToken: record.value.csrfToken,
      sessionId: record.value.id,
      capabilities: capabilitiesFromScopes(userRecord.value.scopes)
    });
  }

  async revokeSession(sessionToken: string): Promise<boolean> {
    const id = tokenHash(sessionToken);
    const record = await this.adapter.getRecord<SessionRecord>("sessions", id);
    if (!record || record.value.revokedAt) {
      return false;
    }
    await this.adapter.putRecord(
      "sessions",
      id,
      { ...record.value, revokedAt: this.now() },
      record.revision
    );
    return true;
  }

  async issueApiToken(
    actor: AuthContext,
    input: { label: string; capabilities: string[]; dataScopes: string[] }
  ): Promise<{ token: string; record: PublicApiToken }> {
    this.requireCapability(actor, "owner:manage");
    const label = input.label.trim();
    if (label.length === 0 || label.length > 80 || /[\r\n\0]/.test(label)) {
      throw new ValidationError("令牌标签必须为 1-80 个字符");
    }
    const capabilities = validateCapabilities(input.capabilities);
    if (capabilities.includes("owner:manage")) {
      throw new ValidationError("API token 不得拥有 owner:manage，请使用本地 owner 会话管理账户");
    }
    const dataScopes = validateDataScopes(input.dataScopes);
    const raw = randomToken("callerwiki_pat_");
    const now = this.now();
    const record: ApiTokenRecord = {
      id: `tok-${randomUUID()}`,
      label,
      ownerUserId: actor.principal.id,
      tokenHash: tokenHash(raw),
      capabilities,
      dataScopes,
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null
    };
    await this.adapter.putRecord("apiTokens", record.id, record, null);
    return { token: raw, record: publicToken(record) };
  }

  async listApiTokens(actor: AuthContext): Promise<PublicApiToken[]> {
    this.requireCapability(actor, "owner:manage");
    return (await this.adapter.listRecords<ApiTokenRecord>("apiTokens"))
      .map((record) => publicToken(record.value))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async revokeApiToken(actor: AuthContext, tokenId: string): Promise<PublicApiToken> {
    this.requireCapability(actor, "owner:manage");
    const record = await this.adapter.getRecord<ApiTokenRecord>("apiTokens", tokenId);
    if (!record) {
      throw new NotFoundError("API token 不存在");
    }
    if (record.value.revokedAt) {
      return publicToken(record.value);
    }
    const revoked: ApiTokenRecord = { ...record.value, revokedAt: this.now() };
    await this.adapter.putRecord("apiTokens", tokenId, revoked, record.revision);
    return publicToken(revoked);
  }

  async authenticateBearer(rawToken: string): Promise<AuthContext | null> {
    if (!rawToken || !rawToken.startsWith("callerwiki_pat_") || rawToken.length > 300) {
      return null;
    }
    const hash = tokenHash(rawToken);
    const records = await this.adapter.listRecords<ApiTokenRecord>("apiTokens");
    const record = records.find((entry) => entry.value.tokenHash === hash);
    if (!record || record.value.revokedAt) {
      return null;
    }
    const userRecord = await this.adapter.getRecord<UserRecord>("users", record.value.ownerUserId);
    if (!userRecord || userRecord.value.disabled) {
      return null;
    }
    const effectiveScopes = [
      ...record.value.dataScopes,
      ...record.value.capabilities,
      ...(record.value.capabilities.includes("review:write") || record.value.capabilities.includes("proposals:review")
        ? ["reviewer"]
        : [])
    ];
    return {
      kind: "token",
      principal: { id: `token:${record.value.id}`, scopes: [...new Set(effectiveScopes)].sort() },
      capabilities: new Set(record.value.capabilities),
      user: null,
      token: publicToken(record.value),
      csrfToken: null,
      sessionId: null
    };
  }

  requireCapability(actor: AuthContext, capability: AuthCapability): void {
    if (!actor.capabilities.has(capability)) {
      throw new ForbiddenError(`当前主体缺少权限：${capability}`);
    }
  }

  requireUser(actor: AuthContext): PublicUser {
    if (!actor.user || actor.kind !== "session") {
      throw new ForbiddenError("该操作只允许已登录本地账户会话；AI/API token 不可读取人读源");
    }
    return actor.user;
  }

  verifyCsrf(actor: AuthContext, headerValue: string | undefined): void {
    if (actor.kind !== "session") {
      return;
    }
    if (!actor.csrfToken || !headerValue || headerValue.length !== actor.csrfToken.length) {
      throw new ForbiddenError("CSRF 校验失败");
    }
    const left = Buffer.from(actor.csrfToken, "utf8");
    const right = Buffer.from(headerValue, "utf8");
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new ForbiddenError("CSRF 校验失败");
    }
  }
}

export function readBootstrapPassword(
  env: Record<string, string | undefined> = process.env,
  options: { valueKey?: string; fileKey?: string } = {}
): string {
  const valueKey = options.valueKey ?? "CALLERWIKI_BOOTSTRAP_PASSWORD";
  const fileKey = options.fileKey ?? "CALLERWIKI_BOOTSTRAP_PASSWORD_FILE";
  const value = env[valueKey]?.trim() ?? "";
  const file = env[fileKey]?.trim() ?? "";
  if (value && file) {
    throw new CallerWikiError("AUTH_CONFIG_INVALID", `${valueKey} 与 ${fileKey} 只能配置一个`, 503);
  }
  if (value) {
    return value;
  }
  if (!file) {
    throw new CallerWikiError("AUTH_CONFIG_INVALID", `缺少 ${valueKey} 或 ${fileKey}，不会创建默认密码账户`, 503);
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    throw new CallerWikiError("AUTH_SECRET_UNREADABLE", "无法读取 bootstrap password secret 文件", 503);
  }
  if (!stat.isFile()) {
    throw new CallerWikiError("AUTH_SECRET_UNREADABLE", "bootstrap password secret 必须是普通文件", 503);
  }
  if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
    throw new CallerWikiError("AUTH_SECRET_PERMISSIONS", "bootstrap password secret 文件必须仅属主可读写（0600）", 503);
  }
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    throw new CallerWikiError("AUTH_SECRET_UNREADABLE", "无法读取 bootstrap password secret 文件", 503);
  }
}
