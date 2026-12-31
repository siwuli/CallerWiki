import fs from "node:fs";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual
} from "node:crypto";
import { ConflictError, ForbiddenError, NotFoundError, RateLimitError, CallerWikiError, ValidationError } from "./errors.ts";
import {
  MFA_CHALLENGE_TTL_MS,
  MFA_ENROLLMENT_TTL_MS,
  MFA_MAX_CHALLENGE_ATTEMPTS,
  buildOtpAuthUri,
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  verifyRecoveryCode,
  verifyTotpCode,
  type EncryptedMfaSecret,
  type MfaKeyMaterial,
  type StoredRecoveryCode
} from "./mfa.ts";
import { AttemptLimiter, type AttemptLease, type AttemptRule } from "./rate-limit.ts";
import type { StorageAdapter } from "./storage.ts";
import type { Principal } from "./types.ts";

export const SESSION_COOKIE = "callerwiki_session";
export const MFA_COOKIE = "callerwiki_mfa";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const SESSION_MAX_PER_USER = 10;
const LOGIN_ACCOUNT_RULE = { maxFailures: 5, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000 };
const LOGIN_CLIENT_RULE = { maxFailures: 20, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000 };
const MFA_ACCOUNT_RULE = { maxFailures: 8, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000 };
const MFA_CLIENT_RULE = { maxFailures: 25, windowMs: 15 * 60 * 1000, blockMs: 15 * 60 * 1000 };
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
  mfa?: UserMfaRecord;
  /** Incremented on password rotation; sessions/challenges from older epochs are invalid. */
  credentialVersion?: number;
  disabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserMfaRecord {
  enabled: boolean;
  secretEncrypted: EncryptedMfaSecret | null;
  pendingCreatedAt: string | null;
  pendingExpiresAt: string | null;
  enabledAt: string | null;
  lastTotpCounter: number | null;
  recoveryCodes: StoredRecoveryCode[];
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: "owner" | "member";
  scopes: string[];
  mfaEnabled: boolean;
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
  credentialVersion?: number;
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
  mfaRequired: false;
  sessionToken: string;
  context: AuthContext;
  maxAgeSeconds: number;
}

export interface MfaChallengeLoginResult {
  mfaRequired: true;
  challengeToken: string;
  expiresInSeconds: number;
}

export type LoginOutcome = LoginResult | MfaChallengeLoginResult;

export interface MfaChallengeRecord {
  id: string;
  userId: string;
  credentialVersion?: number;
  createdAt: string;
  expiresAt: string;
  attempts: number;
  consumedAt: string | null;
}

export interface MfaStatus {
  enabled: boolean;
  pending: boolean;
  recoveryCodesRemaining: number;
  configured: boolean;
}

export interface PasswordRotationResult {
  changed: true;
  reauthenticate: true;
  sessionsRevoked: true;
  credentialVersion: number;
  mfaChallengesRevoked: number;
  apiTokensPreserved: true;
}

interface CliAuthThrottleRecord {
  id: string;
  failures: number;
  windowStart: number;
  blockedUntil: number;
  updatedAt: string;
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

/**
 * Password rotation uses a stronger rule than initial bootstrap so a change
 * cannot weaken the account. It also rejects the same secret and trivial
 * repetitions before any credential record is touched.
 */
function validateChangedPassword(newPassword: string, previousPassword: string): void {
  validatePassword(newPassword);
  const normalizedNew = newPassword.normalize("NFKC");
  const normalizedOld = previousPassword.normalize("NFKC");
  if (normalizedNew === normalizedOld || normalizedNew.toLowerCase() === normalizedOld.toLowerCase()) {
    throw new ValidationError("新密码不能与当前密码相同或仅大小写不同");
  }
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(normalizedNew)).length;
  if (classes < 3) {
    throw new ValidationError("新密码必须至少包含大写字母、小写字母、数字和符号中的三类");
  }
  const compact = normalizedNew.trim().toLowerCase();
  if (/^(.)\1+$/.test(compact) || /^(.{1,8})\1+$/.test(compact)) {
    throw new ValidationError("新密码不能是重复或过于简单的模式");
  }
  const common = new Set([
    "password",
    "password123",
    "123456789012",
    "qwertyuiop12",
    "letmein12345",
    "admin12345678"
  ]);
  if (common.has(compact)) {
    throw new ValidationError("新密码过于常见；请使用不重复的强密码");
  }
}

function credentialVersionOf(user: Pick<UserRecord, "credentialVersion">): number {
  return user.credentialVersion ?? 0;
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
    mfaEnabled: Boolean(user.mfa?.enabled),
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

function rateKeyFingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function invalidCredentialsError(): CallerWikiError {
  return new CallerWikiError("AUTH_INVALID_CREDENTIALS", "用户名或密码错误", 401);
}

function authRateLimitedError(retryAfterSeconds: number): RateLimitError {
  return new RateLimitError("AUTH_RATE_LIMITED", "登录失败次数过多，请稍后再试", retryAfterSeconds);
}

/**
 * A minimal local identity store. Password/token verifiers are persisted as one-way
 * hashes; raw session/API tokens exist only in the HTTP response that issued them.
 * There is no default account, no default owner password and no public registration.
 */
export class AuthService {
  readonly adapter: StorageAdapter;
  private clock: () => Date;
  private dummyPassword: PasswordHash;
  private loginAccountLimiter: AttemptLimiter;
  private loginClientLimiter: AttemptLimiter;
  private mfaAccountLimiter: AttemptLimiter;
  private mfaClientLimiter: AttemptLimiter;
  private mfaKey: MfaKeyMaterial | null;

  constructor(
    adapter: StorageAdapter,
    options: {
      clock?: () => Date;
      mfaKey?: MfaKeyMaterial | null;
      maxLoginEntries?: number;
    } = {}
  ) {
    this.adapter = adapter;
    this.clock = options.clock ?? (() => new Date());
    this.dummyPassword = hashPassword(randomToken("synthetic-dummy-"));
    this.mfaKey = options.mfaKey ?? null;
    const maxEntries = Math.max(64, options.maxLoginEntries ?? 20_000);
    this.loginAccountLimiter = new AttemptLimiter({ clock: this.clock, maxEntries, clearOnSuccess: true });
    this.loginClientLimiter = new AttemptLimiter({ clock: this.clock, maxEntries: maxEntries * 2, clearOnSuccess: false });
    this.mfaAccountLimiter = new AttemptLimiter({ clock: this.clock, maxEntries, clearOnSuccess: true });
    this.mfaClientLimiter = new AttemptLimiter({ clock: this.clock, maxEntries: maxEntries * 2, clearOnSuccess: false });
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

  private async findUserById(userId: string): Promise<{ record: any; value: UserRecord } | null> {
    const record = await this.adapter.getRecord<UserRecord>("users", userId);
    return record ? { record, value: record.value } : null;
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
    if (disabled) {
      await this.revokeUserSessions(userId, actor.sessionId);
    }
    return publicUser(updated);
  }

  private accountKey(prefix: string, value: string): string {
    return `${prefix}:acct:${rateKeyFingerprint(value)}`;
  }

  private clientKey(prefix: string, remoteKey: string): string {
    return `${prefix}:client:${rateKeyFingerprint(remoteKey || "unknown")}`;
  }

  private acquireAttemptPair(
    accountLimiter: AttemptLimiter,
    clientLimiter: AttemptLimiter,
    accountKey: string,
    clientKey: string,
    accountRule: AttemptRule,
    clientRule: AttemptRule
  ): { account: AttemptLease; client: AttemptLease } {
    const account = accountLimiter.begin(accountKey, accountRule);
    if (!account.allowed) {
      throw authRateLimitedError(account.retryAfterSeconds);
    }
    const client = clientLimiter.begin(clientKey, clientRule);
    if (!client.allowed) {
      account.cancel();
      throw authRateLimitedError(client.retryAfterSeconds);
    }
    return { account, client };
  }

  private async createSessionResult(user: UserRecord): Promise<LoginResult> {
    await this.revokeExcessSessions(user.id);
    const version = credentialVersionOf(user);
    const before = await this.findUserById(user.id);
    if (
      !before ||
      before.value.disabled ||
      credentialVersionOf(before.value) !== version
    ) {
      throw new CallerWikiError("AUTH_CREDENTIAL_CHANGED", "账户凭据已变化，请重新登录", 409);
    }
    const now = nowMs(this.clock);
    const sessionToken = randomToken("callerwiki_sess_");
    const csrfToken = randomToken("callerwiki_csrf_");
    const session: SessionRecord = {
      id: tokenHash(sessionToken),
      userId: user.id,
      csrfToken,
      credentialVersion: version,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
      revokedAt: null
    };
    const stored = await this.adapter.putRecord("sessions", session.id, session, null);
    // Close the window between a concurrent password rotation and this
    // insertion: the epoch is authoritative, and a just-created stale session
    // is revoked immediately rather than being handed to the client.
    const after = await this.findUserById(user.id);
    if (
      !after ||
      after.value.disabled ||
      credentialVersionOf(after.value) !== version
    ) {
      await this.adapter.putRecord(
        "sessions",
        session.id,
        { ...stored.value, revokedAt: this.now() },
        stored.revision
      );
      throw new CallerWikiError("AUTH_CREDENTIAL_CHANGED", "账户凭据已变化，请重新登录", 409);
    }
    const context = this.contextForUser(user, {
      kind: "session",
      csrfToken,
      sessionId: session.id,
      capabilities: capabilitiesFromScopes(user.scopes)
    });
    return {
      mfaRequired: false,
      sessionToken,
      context,
      maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000)
    };
  }

  private async revokeExcessSessions(userId: string): Promise<void> {
    const records = (await this.adapter.listRecords<SessionRecord>("sessions"))
      .filter(
        (record) =>
          record.value.userId === userId &&
          !record.value.revokedAt &&
          Date.parse(record.value.expiresAt) > nowMs(this.clock)
      )
      .sort((left, right) => left.value.createdAt.localeCompare(right.value.createdAt));
    const excess = records.length - (SESSION_MAX_PER_USER - 1);
    for (const record of records.slice(0, Math.max(0, excess))) {
      await this.adapter.putRecord(
        "sessions",
        record.key,
        { ...record.value, revokedAt: this.now() },
        record.revision
      );
    }
  }

  private async revokeUserSessions(userId: string, exceptSessionId: string | null = null): Promise<number> {
    const records = await this.adapter.listRecords<SessionRecord>("sessions");
    let revoked = 0;
    for (const record of records) {
      if (
        record.value.userId === userId &&
        !record.value.revokedAt &&
        record.key !== exceptSessionId &&
        Date.parse(record.value.expiresAt) > nowMs(this.clock)
      ) {
        await this.adapter.putRecord(
          "sessions",
          record.key,
          { ...record.value, revokedAt: this.now() },
          record.revision
        );
        revoked += 1;
      }
    }
    return revoked;
  }

  private async beginMfaChallenge(user: UserRecord): Promise<MfaChallengeLoginResult> {
    if (!user.mfa?.enabled || !user.mfa.secretEncrypted) {
      throw new CallerWikiError("MFA_STATE_INVALID", "MFA 状态不完整；拒绝绕过第二因素", 503);
    }
    if (!this.mfaKey) {
      throw new CallerWikiError("MFA_NOT_CONFIGURED", "该账户已启用 TOTP，但服务端未配置 MFA 密钥；拒绝登录", 503);
    }
    const now = nowMs(this.clock);
    const challengeToken = randomToken("callerwiki_mfa_");
    const challenge: MfaChallengeRecord = {
      id: tokenHash(challengeToken),
      userId: user.id,
      credentialVersion: credentialVersionOf(user),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + MFA_CHALLENGE_TTL_MS).toISOString(),
      attempts: 0,
      consumedAt: null
    };
    await this.adapter.putRecord("mfaChallenges", challenge.id, challenge, null);
    return {
      mfaRequired: true,
      challengeToken,
      expiresInSeconds: Math.floor(MFA_CHALLENGE_TTL_MS / 1000)
    };
  }

  async login(username: string, password: string, remoteKey: string): Promise<LoginOutcome> {
    const normalizedUsername = typeof username === "string" ? username.trim().toLowerCase() : "";
    const leases = this.acquireAttemptPair(
      this.loginAccountLimiter,
      this.loginClientLimiter,
      this.accountKey("login", normalizedUsername || "invalid"),
      this.clientKey("login", remoteKey),
      LOGIN_ACCOUNT_RULE,
      LOGIN_CLIENT_RULE
    );
    let accountSettled = false;
    let clientSettled = false;
    const finish = (success: boolean) => {
      if (!accountSettled) {
        leases.account.finish(success);
        accountSettled = true;
      }
      if (!clientSettled) {
        leases.client.finish(success);
        clientSettled = true;
      }
    };
    try {
      const oversizedInput =
        normalizedUsername.length > 128 || typeof password !== "string" || password.length > 1024;
      const found = oversizedInput ? null : await this.findUserByUsername(normalizedUsername);
      const candidateHash = found?.value.password ?? this.dummyPassword;
      const candidatePassword = typeof password === "string" ? password.slice(0, 1024) : "";
      const valid = verifyPassword(candidatePassword, candidateHash);
      if (oversizedInput || !found || found.value.disabled || !valid) {
        finish(false);
        throw invalidCredentialsError();
      }
      finish(true);
      if (found.value.mfa?.enabled) {
        return await this.beginMfaChallenge(found.value);
      }
      return await this.createSessionResult(found.value);
    } catch (error) {
      if (error instanceof CallerWikiError && error.code === "AUTH_MFA_INVALID") {
        if (!accountSettled) {
          leases.account.finish(false);
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.finish(false);
          clientSettled = true;
        }
      } else {
        if (!accountSettled) {
          leases.account.cancel();
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.cancel();
          clientSettled = true;
        }
      }
      throw error;
    }
  }

  private async verifyCurrentPassword(
    actor: AuthContext,
    password: string,
    remoteKey: string
  ): Promise<{ record: any; value: UserRecord }> {
    const publicUser = this.requireUser(actor);
    const found = await this.findUserById(publicUser.id);
    if (!found || found.value.disabled) {
      throw new ForbiddenError("当前密码校验失败");
    }
    const leases = this.acquireAttemptPair(
      this.loginAccountLimiter,
      this.loginClientLimiter,
      this.accountKey("reauth", found.value.id),
      this.clientKey("reauth", remoteKey),
      LOGIN_ACCOUNT_RULE,
      LOGIN_CLIENT_RULE
    );
    let accountSettled = false;
    let clientSettled = false;
    const settle = (success: boolean) => {
      if (!accountSettled) {
        leases.account.finish(success);
        accountSettled = true;
      }
      if (!clientSettled) {
        leases.client.finish(success);
        clientSettled = true;
      }
    };
    try {
      const valid =
        typeof password === "string" &&
        password.length <= 1024 &&
        verifyPassword(password, found.value.password);
      settle(valid);
      if (!valid) {
        throw new ForbiddenError("当前密码校验失败");
      }
      return found;
    } catch (error) {
      if (error instanceof CallerWikiError && error.code === "AUTH_MFA_INVALID") {
        if (!accountSettled) {
          leases.account.finish(false);
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.finish(false);
          clientSettled = true;
        }
      } else {
        if (!accountSettled) {
          leases.account.cancel();
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.cancel();
          clientSettled = true;
        }
      }
      throw error;
    }
  }

  private decryptUserSeed(user: UserRecord): string {
    if (!this.mfaKey) {
      throw new CallerWikiError("MFA_NOT_CONFIGURED", "服务端未配置 MFA 密钥", 503);
    }
    if (!user.mfa?.secretEncrypted) {
      throw new CallerWikiError("MFA_STATE_INVALID", "MFA 状态不完整；拒绝绕过第二因素", 503);
    }
    return decryptMfaSecret(user.mfa.secretEncrypted, this.mfaKey, user.id, user.username);
  }

  private verifySecondFactor(
    user: UserRecord,
    input: { code?: string; recoveryCode?: string }
  ): UserMfaRecord {
    const mfa = user.mfa;
    if (!mfa?.enabled || !mfa.secretEncrypted) {
      throw new CallerWikiError("MFA_STATE_INVALID", "MFA 状态不完整；拒绝绕过第二因素", 503);
    }
    const hasCode = typeof input.code === "string" && input.code.length > 0;
    const hasRecovery = typeof input.recoveryCode === "string" && input.recoveryCode.length > 0;
    if (hasCode === hasRecovery) {
      throw new ValidationError("请只提供一个 TOTP 验证码或一个恢复码");
    }
    if (hasCode) {
      const secret = this.decryptUserSeed(user);
      const result = verifyTotpCode(secret, input.code as string, nowMs(this.clock));
      if (!result.valid || result.counter === null) {
        throw new CallerWikiError("AUTH_MFA_INVALID", "验证码或恢复码无效", 401);
      }
      if (mfa.lastTotpCounter !== null && result.counter <= mfa.lastTotpCounter) {
        throw new CallerWikiError("AUTH_MFA_INVALID", "验证码或恢复码无效", 401);
      }
      return { ...mfa, lastTotpCounter: result.counter };
    }
    const match = verifyRecoveryCode(input.recoveryCode as string, mfa.recoveryCodes);
    if (!match) {
      throw new CallerWikiError("AUTH_MFA_INVALID", "验证码或恢复码无效", 401);
    }
    return {
      ...mfa,
      recoveryCodes: mfa.recoveryCodes.map((entry, index) =>
        index === match.index ? { ...entry, usedAt: this.now() } : entry
      )
    };
  }

  async getMfaStatus(actor: AuthContext): Promise<MfaStatus> {
    const user = this.requireUser(actor);
    const found = await this.findUserById(user.id);
    if (!found) {
      throw new NotFoundError("账户不存在");
    }
    const mfa = found.value.mfa;
    return {
      enabled: Boolean(mfa?.enabled),
      pending: Boolean(
        mfa &&
          !mfa.enabled &&
          mfa.secretEncrypted &&
          mfa.pendingExpiresAt &&
          Date.parse(mfa.pendingExpiresAt) > nowMs(this.clock)
      ),
      recoveryCodesRemaining: (mfa?.recoveryCodes ?? []).filter((entry) => !entry.usedAt).length,
      configured: Boolean(this.mfaKey)
    };
  }

  async beginTotpEnrollment(
    actor: AuthContext,
    password: string,
    remoteKey: string
  ): Promise<{ secret: string; otpauthUri: string; expiresAt: string }> {
    await this.verifyCurrentPassword(actor, password, remoteKey);
    const publicUser = this.requireUser(actor);
    const found = await this.findUserById(publicUser.id);
    if (!found) {
      throw new NotFoundError("账户不存在");
    }
    if (found.value.mfa?.enabled) {
      throw new ConflictError("MFA_ALREADY_ENABLED", "该账户已启用 MFA；请先验证当前第二因素后停用或重新注册");
    }
    if (!this.mfaKey) {
      throw new CallerWikiError("MFA_NOT_CONFIGURED", "服务端未配置 MFA 密钥，不能开始 TOTP 注册", 503);
    }
    const secret = generateTotpSecret();
    const now = nowMs(this.clock);
    const mfa: UserMfaRecord = {
      enabled: false,
      secretEncrypted: encryptMfaSecret(secret, this.mfaKey, found.value.id, found.value.username),
      pendingCreatedAt: new Date(now).toISOString(),
      pendingExpiresAt: new Date(now + MFA_ENROLLMENT_TTL_MS).toISOString(),
      enabledAt: null,
      lastTotpCounter: null,
      recoveryCodes: []
    };
    await this.adapter.putRecord(
      "users",
      found.value.id,
      { ...found.value, mfa, updatedAt: this.now() },
      found.record.revision
    );
    return {
      secret,
      otpauthUri: buildOtpAuthUri({ secret, username: found.value.username }),
      expiresAt: mfa.pendingExpiresAt as string
    };
  }

  async confirmTotpEnrollment(
    actor: AuthContext,
    code: string,
    remoteKey: string
  ): Promise<{ enabled: true; recoveryCodes: string[]; enabledAt: string }> {
    const publicUser = this.requireUser(actor);
    const found = await this.findUserById(publicUser.id);
    if (!found) {
      throw new NotFoundError("账户不存在");
    }
    if (found.value.mfa?.enabled) {
      throw new ConflictError("MFA_ALREADY_ENABLED", "MFA 已经启用");
    }
    const pending = found.value.mfa;
    if (
      !pending?.secretEncrypted ||
      !pending.pendingExpiresAt ||
      Date.parse(pending.pendingExpiresAt) <= nowMs(this.clock)
    ) {
      throw new ConflictError("MFA_ENROLLMENT_EXPIRED", "MFA 注册已过期或尚未开始，请重新开始");
    }
    const leases = this.acquireAttemptPair(
      this.mfaAccountLimiter,
      this.mfaClientLimiter,
      this.accountKey("mfa-enroll", found.value.id),
      this.clientKey("mfa-enroll", remoteKey),
      MFA_ACCOUNT_RULE,
      MFA_CLIENT_RULE
    );
    let accountSettled = false;
    let clientSettled = false;
    const settle = (success: boolean) => {
      if (!accountSettled) {
        leases.account.finish(success);
        accountSettled = true;
      }
      if (!clientSettled) {
        leases.client.finish(success);
        clientSettled = true;
      }
    };
    try {
      const secret = this.decryptUserSeed(found.value);
      const verified = verifyTotpCode(secret, code, nowMs(this.clock));
      if (!verified.valid || verified.counter === null) {
        settle(false);
        throw new ValidationError("TOTP 验证码无效");
      }
      const recovery = generateRecoveryCodes();
      const enabledAt = this.now();
      const mfa: UserMfaRecord = {
        ...pending,
        enabled: true,
        pendingCreatedAt: null,
        pendingExpiresAt: null,
        enabledAt,
        lastTotpCounter: verified.counter,
        recoveryCodes: recovery.records
      };
      await this.adapter.putRecord(
        "users",
        found.value.id,
        { ...found.value, mfa, updatedAt: enabledAt },
        found.record.revision
      );
      await this.revokeUserSessions(found.value.id, actor.sessionId);
      settle(true);
      return { enabled: true, recoveryCodes: recovery.codes, enabledAt };
    } catch (error) {
      if (!accountSettled) {
        leases.account.cancel();
        accountSettled = true;
      }
      if (!clientSettled) {
        leases.client.cancel();
        clientSettled = true;
      }
      throw error;
    }
  }

  async verifyMfaChallenge(
    challengeToken: string,
    input: { code?: string; recoveryCode?: string },
    remoteKey: string
  ): Promise<LoginResult> {
    if (
      typeof challengeToken !== "string" ||
      !challengeToken.startsWith("callerwiki_mfa_") ||
      challengeToken.length > 300
    ) {
      throw new CallerWikiError("MFA_CHALLENGE_INVALID", "MFA 登录挑战无效或已过期，请重新登录", 401);
    }
    const challengeId = tokenHash(challengeToken);
    const initialChallenge = await this.adapter.getRecord<MfaChallengeRecord>("mfaChallenges", challengeId);
    if (
      !initialChallenge ||
      initialChallenge.value.consumedAt ||
      Date.parse(initialChallenge.value.expiresAt) <= nowMs(this.clock)
    ) {
      throw new CallerWikiError("MFA_CHALLENGE_INVALID", "MFA 登录挑战无效或已过期，请重新登录", 401);
    }
    const found = await this.findUserById(initialChallenge.value.userId);
    if (
      !found ||
      found.value.disabled ||
      (initialChallenge.value.credentialVersion ?? 0) !== credentialVersionOf(found.value)
    ) {
      throw new CallerWikiError("MFA_CHALLENGE_INVALID", "MFA 登录挑战无效或已过期，请重新登录", 401);
    }
    const hasCode = typeof input.code === "string" && input.code.length > 0;
    const hasRecovery = typeof input.recoveryCode === "string" && input.recoveryCode.length > 0;
    if (hasCode === hasRecovery) {
      throw new ValidationError("请只提供一个 TOTP 验证码或一个恢复码");
    }
    const leases = this.acquireAttemptPair(
      this.mfaAccountLimiter,
      this.mfaClientLimiter,
      this.accountKey("mfa-verify", found.value.id),
      this.clientKey("mfa-verify", remoteKey),
      MFA_ACCOUNT_RULE,
      MFA_CLIENT_RULE
    );
    let accountSettled = false;
    let clientSettled = false;
    const settle = (mode: "success" | "failure" | "cancel") => {
      if (!accountSettled) {
        if (mode === "cancel") leases.account.cancel();
        else leases.account.finish(mode === "success");
        accountSettled = true;
      }
      if (!clientSettled) {
        if (mode === "cancel") leases.client.cancel();
        else leases.client.finish(mode === "success");
        clientSettled = true;
      }
    };
    try {
      const verified = await this.adapter.withLock(`mfa-challenge:${challengeId}`, async () => {
        const challengeRecord = await this.adapter.getRecord<MfaChallengeRecord>("mfaChallenges", challengeId);
        if (
          !challengeRecord ||
          challengeRecord.value.consumedAt ||
          Date.parse(challengeRecord.value.expiresAt) <= nowMs(this.clock) ||
          challengeRecord.value.attempts >= MFA_MAX_CHALLENGE_ATTEMPTS
        ) {
          throw new CallerWikiError("MFA_CHALLENGE_INVALID", "MFA 登录挑战无效或已过期，请重新登录", 401);
        }
        const currentUser = await this.findUserById(challengeRecord.value.userId);
        if (
          !currentUser ||
          currentUser.value.disabled ||
          (challengeRecord.value.credentialVersion ?? 0) !== credentialVersionOf(currentUser.value)
        ) {
          throw new CallerWikiError("MFA_CHALLENGE_INVALID", "MFA 登录挑战无效或已过期，请重新登录", 401);
        }
        try {
          const updatedMfa = this.verifySecondFactor(currentUser.value, input);
          const nowIso = this.now();
          const updatedUser: UserRecord = { ...currentUser.value, mfa: updatedMfa, updatedAt: nowIso };
          await this.adapter.putRecord("users", currentUser.value.id, updatedUser, currentUser.record.revision);
          await this.adapter.putRecord(
            "mfaChallenges",
            challengeId,
            { ...challengeRecord.value, consumedAt: nowIso },
            challengeRecord.revision
          );
          return updatedUser;
        } catch (error) {
          if (
            error instanceof CallerWikiError &&
            (error.httpStatus === 503 || error.httpStatus === 422 || error.code === "AUTH_MFA_INVALID")
          ) {
            const attempts = challengeRecord.value.attempts + 1;
            await this.adapter.putRecord(
              "mfaChallenges",
              challengeId,
              {
                ...challengeRecord.value,
                attempts,
                consumedAt:
                  attempts >= MFA_MAX_CHALLENGE_ATTEMPTS ? this.now() : challengeRecord.value.consumedAt
              },
              challengeRecord.revision
            );
            if (error.code === "AUTH_MFA_INVALID" && attempts >= MFA_MAX_CHALLENGE_ATTEMPTS) {
              throw new RateLimitError(
                "AUTH_MFA_RATE_LIMITED",
                "MFA 验证尝试过多，请重新登录",
                60
              );
            }
          }
          throw error;
        }
      });
      const stillValid = await this.findUserById(verified.id);
      if (
        !stillValid ||
        stillValid.value.disabled ||
        (initialChallenge.value.credentialVersion ?? 0) !== credentialVersionOf(stillValid.value)
      ) {
        settle("failure");
        throw new CallerWikiError("MFA_CHALLENGE_INVALID", "MFA 登录挑战无效或已过期，请重新登录", 401);
      }
      settle("success");
      return await this.createSessionResult(stillValid.value);
    } catch (error) {
      if (
        error instanceof CallerWikiError &&
        (error.httpStatus === 503 || error.httpStatus === 422 || error.httpStatus === 409)
      ) {
        settle("cancel");
      } else if (error instanceof CallerWikiError && error.httpStatus === 429) {
        // The attempt already failed and was counted; do not double-count.
        settle("failure");
      } else {
        settle("failure");
      }
      throw error;
    }
  }

  async disableMfa(
    actor: AuthContext,
    input: { password: string; code?: string; recoveryCode?: string },
    remoteKey: string
  ): Promise<{ enabled: false }> {
    await this.verifyCurrentPassword(actor, input.password, remoteKey);
    const publicUser = this.requireUser(actor);
    const found = await this.findUserById(publicUser.id);
    if (!found) {
      throw new NotFoundError("账户不存在");
    }
    if (!found.value.mfa?.enabled) {
      throw new ConflictError("MFA_NOT_ENABLED", "该账户尚未启用 MFA");
    }
    const leases = this.acquireAttemptPair(
      this.mfaAccountLimiter,
      this.mfaClientLimiter,
      this.accountKey("mfa-disable", found.value.id),
      this.clientKey("mfa-disable", remoteKey),
      MFA_ACCOUNT_RULE,
      MFA_CLIENT_RULE
    );
    let accountSettled = false;
    let clientSettled = false;
    const settle = (success: boolean) => {
      if (!accountSettled) {
        leases.account.finish(success);
        accountSettled = true;
      }
      if (!clientSettled) {
        leases.client.finish(success);
        clientSettled = true;
      }
    };
    try {
      const updatedMfa = this.verifySecondFactor(found.value, input);
      const { mfa: _removed, ...rest } = found.value;
      const updated: UserRecord = { ...rest, updatedAt: this.now() };
      await this.adapter.putRecord("users", found.value.id, updated, found.record.revision);
      await this.revokeUserSessions(found.value.id, actor.sessionId);
      settle(true);
      return { enabled: false };
    } catch (error) {
      if (error instanceof CallerWikiError && error.code === "AUTH_MFA_INVALID") {
        if (!accountSettled) {
          leases.account.finish(false);
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.finish(false);
          clientSettled = true;
        }
      } else {
        if (!accountSettled) {
          leases.account.cancel();
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.cancel();
          clientSettled = true;
        }
      }
      throw error;
    }
  }

  async regenerateRecoveryCodes(
    actor: AuthContext,
    input: { password: string; code: string },
    remoteKey: string
  ): Promise<{ recoveryCodes: string[] }> {
    await this.verifyCurrentPassword(actor, input.password, remoteKey);
    const publicUser = this.requireUser(actor);
    const found = await this.findUserById(publicUser.id);
    if (!found) {
      throw new NotFoundError("账户不存在");
    }
    if (!found.value.mfa?.enabled) {
      throw new ConflictError("MFA_NOT_ENABLED", "该账户尚未启用 MFA");
    }
    const leases = this.acquireAttemptPair(
      this.mfaAccountLimiter,
      this.mfaClientLimiter,
      this.accountKey("mfa-regenerate", found.value.id),
      this.clientKey("mfa-regenerate", remoteKey),
      MFA_ACCOUNT_RULE,
      MFA_CLIENT_RULE
    );
    let accountSettled = false;
    let clientSettled = false;
    const settle = (success: boolean) => {
      if (!accountSettled) {
        leases.account.finish(success);
        accountSettled = true;
      }
      if (!clientSettled) {
        leases.client.finish(success);
        clientSettled = true;
      }
    };
    try {
      const updatedMfa = this.verifySecondFactor(found.value, { code: input.code });
      const recovery = generateRecoveryCodes();
      await this.adapter.putRecord(
        "users",
        found.value.id,
        { ...found.value, mfa: { ...updatedMfa, recoveryCodes: recovery.records }, updatedAt: this.now() },
        found.record.revision
      );
      settle(true);
      return { recoveryCodes: recovery.codes };
    } catch (error) {
      if (error instanceof CallerWikiError && error.code === "AUTH_MFA_INVALID") {
        if (!accountSettled) {
          leases.account.finish(false);
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.finish(false);
          clientSettled = true;
        }
      } else {
        if (!accountSettled) {
          leases.account.cancel();
          accountSettled = true;
        }
        if (!clientSettled) {
          leases.client.cancel();
          clientSettled = true;
        }
      }
      throw error;
    }
  }

  private async assertLiveSession(actor: AuthContext): Promise<void> {
    const user = this.requireUser(actor);
    if (!actor.sessionId) {
      throw new ForbiddenError("该操作只允许已登录本地账户会话");
    }
    const session = await this.adapter.getRecord<SessionRecord>("sessions", actor.sessionId);
    if (
      !session ||
      session.value.userId !== user.id ||
      session.value.revokedAt ||
      Date.parse(session.value.expiresAt) <= nowMs(this.clock)
    ) {
      throw new CallerWikiError("AUTH_SESSION_REVOKED", "会话已失效，请重新登录", 401);
    }
    const current = await this.findUserById(user.id);
    if (
      !current ||
      current.value.disabled ||
      (session.value.credentialVersion ?? 0) !== credentialVersionOf(current.value)
    ) {
      throw new CallerWikiError("AUTH_SESSION_REVOKED", "会话已失效，请重新登录", 401);
    }
  }

  private async revokeUserMfaChallenges(userId: string): Promise<number> {
    const records = await this.adapter.listRecords<MfaChallengeRecord>("mfaChallenges");
    let revoked = 0;
    for (const record of records) {
      if (record.value.userId !== userId || record.value.consumedAt) {
        continue;
      }
      const changed = await this.adapter.withLock(`mfa-challenge:${record.key}`, async () => {
        const current = await this.adapter.getRecord<MfaChallengeRecord>("mfaChallenges", record.key);
        if (!current || current.value.userId !== userId || current.value.consumedAt) {
          return false;
        }
        await this.adapter.putRecord(
          "mfaChallenges",
          record.key,
          { ...current.value, consumedAt: this.now() },
          current.revision
        );
        return true;
      });
      if (changed) {
        revoked += 1;
      }
    }
    return revoked;
  }

  /**
   * Must be called while holding `credential:<userId>`. The user-record write
   * is the atomic epoch transition; session/challenge revocation then cleans
   * up records, and version checks make those records unusable even if a
   * concurrent request races the cleanup pass.
   */
  private async commitPasswordRotation(
    current: { record: any; value: UserRecord },
    newPassword: string,
    updatedMfa: UserMfaRecord | undefined
  ): Promise<PasswordRotationResult> {
    const version = credentialVersionOf(current.value) + 1;
    const updated: UserRecord = {
      ...current.value,
      password: hashPassword(newPassword),
      mfa: updatedMfa,
      credentialVersion: version,
      updatedAt: this.now()
    };
    await this.adapter.putRecord("users", current.value.id, updated, current.record.revision);
    await this.revokeUserSessions(current.value.id);
    const mfaChallengesRevoked = await this.revokeUserMfaChallenges(current.value.id);
    return {
      changed: true,
      reauthenticate: true,
      sessionsRevoked: true,
      credentialVersion: version,
      mfaChallengesRevoked,
      apiTokensPreserved: true
    };
  }

  /**
   * Authenticated self-service password rotation. It requires a live browser
   * session, the current password, and (when enrolled) a real TOTP code or a
   * single-use recovery code. All sessions and outstanding MFA challenges are
   * invalidated; scoped API/MCP tokens are intentionally untouched.
   */
  async changePassword(
    actor: AuthContext,
    input: {
      currentPassword: string;
      newPassword: string;
      code?: string;
      recoveryCode?: string;
    },
    remoteKey: string
  ): Promise<PasswordRotationResult> {
    const publicUser = this.requireUser(actor);
    if (
      !input ||
      typeof input.currentPassword !== "string" ||
      typeof input.newPassword !== "string"
    ) {
      throw new ValidationError("修改密码需要 currentPassword 与 newPassword 字符串");
    }
    await this.verifyCurrentPassword(actor, input.currentPassword, remoteKey);
    validateChangedPassword(input.newPassword, input.currentPassword);
    return await this.adapter.withLock(`credential:${publicUser.id}`, async () => {
      // A stale session/context that authenticated before another rotation
      // must not be allowed to rotate again.
      await this.assertLiveSession(actor);
      const current = await this.findUserById(publicUser.id);
      if (!current || current.value.disabled) {
        throw new ForbiddenError("当前密码校验失败");
      }
      if (!verifyPassword(input.currentPassword, current.value.password)) {
        throw new ConflictError(
          "AUTH_CREDENTIAL_CHANGED",
          "账户凭据已变化，请重新登录后再试"
        );
      }
      if (verifyPassword(input.newPassword, current.value.password)) {
        throw new ValidationError("新密码不能与当前密码相同");
      }

      const hasCode = typeof input.code === "string" && input.code.length > 0;
      const hasRecovery = typeof input.recoveryCode === "string" && input.recoveryCode.length > 0;
      let updatedMfa = current.value.mfa;
      const mfaEnabled = Boolean(current.value.mfa?.enabled);
      if (mfaEnabled) {
        if (hasCode === hasRecovery) {
          throw new ValidationError("已启用 MFA 时必须且只能提供 TOTP 验证码或恢复码之一");
        }
        const leases = this.acquireAttemptPair(
          this.mfaAccountLimiter,
          this.mfaClientLimiter,
          this.accountKey("password-change", current.value.id),
          this.clientKey("password-change", remoteKey),
          MFA_ACCOUNT_RULE,
          MFA_CLIENT_RULE
        );
        try {
          updatedMfa = this.verifySecondFactor(current.value, {
            code: input.code,
            recoveryCode: input.recoveryCode
          });
        } catch (error) {
          if (error instanceof CallerWikiError && error.code === "AUTH_MFA_INVALID") {
            leases.account.finish(false);
            leases.client.finish(false);
          } else {
            leases.account.cancel();
            leases.client.cancel();
          }
          throw error;
        }
        leases.account.finish(true);
        leases.client.finish(true);
      } else if (hasCode || hasRecovery) {
        throw new ValidationError("账户未启用 MFA，不需要第二因素");
      }

      await this.assertLiveSession(actor);
      return await this.commitPasswordRotation(current, input.newPassword, updatedMfa);
    });
  }

  private async assertCliAuthAllowed(throttleKey: string): Promise<void> {
    const existing = await this.adapter.getRecord<CliAuthThrottleRecord>("authCliThrottle", throttleKey);
    if (!existing) {
      return;
    }
    const now = nowMs(this.clock);
    if (existing.value.blockedUntil > now) {
      throw authRateLimitedError(Math.ceil((existing.value.blockedUntil - now) / 1000));
    }
  }

  private async recordCliAuthFailure(throttleKey: string): Promise<void> {
    await this.adapter.withLock(`cli-auth:${throttleKey}`, async () => {
      const existing = await this.adapter.getRecord<CliAuthThrottleRecord>("authCliThrottle", throttleKey);
      const now = nowMs(this.clock);
      const expired =
        Boolean(existing) && now - existing!.value.windowStart >= LOGIN_ACCOUNT_RULE.windowMs;
      const failures = existing ? (expired ? 1 : existing.value.failures + 1) : 1;
      const windowStart = existing && !expired ? existing.value.windowStart : now;
      let blockedUntil = existing && existing.value.blockedUntil > now ? existing.value.blockedUntil : 0;
      if (failures >= LOGIN_ACCOUNT_RULE.maxFailures) {
        blockedUntil = now + LOGIN_ACCOUNT_RULE.blockMs;
      }
      const value: CliAuthThrottleRecord = {
        id: throttleKey,
        failures,
        windowStart,
        blockedUntil,
        updatedAt: new Date(now).toISOString()
      };
      await this.adapter.putRecord("authCliThrottle", throttleKey, value, existing?.revision ?? null);
    });
  }

  private async clearCliAuthFailures(throttleKey: string): Promise<void> {
    const existing = await this.adapter.getRecord<CliAuthThrottleRecord>("authCliThrottle", throttleKey);
    if (!existing) {
      return;
    }
    await this.adapter.withLock(`cli-auth:${throttleKey}`, async () => {
      const current = await this.adapter.getRecord<CliAuthThrottleRecord>("authCliThrottle", throttleKey);
      if (!current) {
        return;
      }
      await this.adapter.putRecord(
        "authCliThrottle",
        throttleKey,
        {
          id: throttleKey,
          failures: 0,
          windowStart: nowMs(this.clock),
          blockedUntil: 0,
          updatedAt: this.now()
        },
        current.revision
      );
    });
  }

  /**
   * Local operator rotation for a host with data-directory access. It still
   * verifies the current password and, when enabled, the second factor. The
   * failure throttle is persisted in the data store so repeated CLI processes
   * cannot bypass it. API/MCP tokens are deliberately not revoked.
   */
  async rotatePasswordForLocalOperator(input: {
    username: string;
    currentPassword: string;
    newPassword: string;
    code?: string;
    recoveryCode?: string;
  }): Promise<PasswordRotationResult & { username: string }> {
    if (
      !input ||
      typeof input.username !== "string" ||
      typeof input.currentPassword !== "string" ||
      typeof input.newPassword !== "string"
    ) {
      throw new ValidationError("本地密码轮换需要用户名、当前密码和新密码");
    }
    const normalizedUsername = input.username.trim().toLowerCase();
    const throttleKey = rateKeyFingerprint(`cli-password:${normalizedUsername}`);
    await this.assertCliAuthAllowed(throttleKey);
    const found = await this.findUserByUsername(normalizedUsername);
    const currentValid =
      Boolean(found) &&
      !found!.value.disabled &&
      input.currentPassword.length <= 1024 &&
      verifyPassword(input.currentPassword, found!.value.password);
    if (!found || !currentValid) {
      await this.recordCliAuthFailure(throttleKey);
      throw invalidCredentialsError();
    }
    validateChangedPassword(input.newPassword, input.currentPassword);
    if (verifyPassword(input.newPassword, found.value.password)) {
      throw new ValidationError("新密码不能与当前密码相同");
    }

    return await this.adapter.withLock(`credential:${found.value.id}`, async () => {
      const current = await this.findUserById(found.value.id);
      if (
        !current ||
        current.value.disabled ||
        !verifyPassword(input.currentPassword, current.value.password)
      ) {
        await this.recordCliAuthFailure(throttleKey);
        throw invalidCredentialsError();
      }
      if (verifyPassword(input.newPassword, current.value.password)) {
        throw new ValidationError("新密码不能与当前密码相同");
      }
      const hasCode = typeof input.code === "string" && input.code.length > 0;
      const hasRecovery = typeof input.recoveryCode === "string" && input.recoveryCode.length > 0;
      let updatedMfa = current.value.mfa;
      const mfaEnabled = Boolean(current.value.mfa?.enabled);
      if (mfaEnabled) {
        if (hasCode === hasRecovery) {
          throw new ValidationError("已启用 MFA 时必须且只能提供 TOTP 验证码或恢复码之一");
        }
        try {
          updatedMfa = this.verifySecondFactor(current.value, {
            code: input.code,
            recoveryCode: input.recoveryCode
          });
        } catch (error) {
          if (error instanceof CallerWikiError && error.code === "AUTH_MFA_INVALID") {
            await this.recordCliAuthFailure(throttleKey);
          }
          throw error;
        }
      } else if (hasCode || hasRecovery) {
        throw new ValidationError("账户未启用 MFA，不需要第二因素");
      }
      const result = await this.commitPasswordRotation(current, input.newPassword, updatedMfa);
      await this.clearCliAuthFailures(throttleKey);
      return { ...result, username: current.value.username };
    });
  }

  /**
   * Local operator-only recovery for a lost authenticator and lost recovery
   * codes. It is not exposed over HTTP; it still verifies the account password
   * and removes all sessions/MFA material so a later login is password-only.
   */
  async resetMfaForLocalRecovery(username: string, password: string): Promise<PublicUser> {
    const found = await this.findUserByUsername(username);
    const valid =
      Boolean(found) &&
      !found!.value.disabled &&
      typeof password === "string" &&
      password.length <= 1024 &&
      verifyPassword(password, found!.value.password);
    if (!found || !valid) {
      throw invalidCredentialsError();
    }
    const { mfa: _removed, ...rest } = found.value;
    const updated: UserRecord = { ...rest, updatedAt: this.now() };
    await this.adapter.putRecord("users", found.value.id, updated, found.record.revision);
    await this.revokeUserSessions(found.value.id);
    return publicUser(updated);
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
    if ((record.value.credentialVersion ?? 0) !== credentialVersionOf(userRecord.value)) {
      // A password rotation increments the user's credential epoch. Even if a
      // session record raced the revocation pass, it is unusable immediately.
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
    stat = fs.lstatSync(file);
  } catch {
    throw new CallerWikiError("AUTH_SECRET_UNREADABLE", `无法读取 ${fileKey} secret 文件`, 503);
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new CallerWikiError("AUTH_SECRET_UNREADABLE", `${fileKey} 必须是非符号链接的普通文件`, 503);
  }
  if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
    throw new CallerWikiError("AUTH_SECRET_PERMISSIONS", `${fileKey} 必须仅属主可读写（0600）`, 503);
  }
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    throw new CallerWikiError("AUTH_SECRET_UNREADABLE", `无法读取 ${fileKey} secret 文件`, 503);
  }
}
