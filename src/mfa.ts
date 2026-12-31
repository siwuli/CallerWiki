import fs from "node:fs";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual
} from "node:crypto";
import { CallerWikiError } from "./errors.ts";

export const MFA_TOTP_PERIOD_SECONDS = 30;
export const MFA_TOTP_DIGITS = 6;
export const MFA_TOTP_WINDOW = 1;
export const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const MFA_ENROLLMENT_TTL_MS = 10 * 60 * 1000;
export const MFA_MAX_CHALLENGE_ATTEMPTS = 5;
export const MFA_RECOVERY_CODE_COUNT = 8;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const RECOVERY_CODE_LENGTH = 16;

export interface MfaKeyMaterial {
  key: Buffer;
  keyId: string;
}

export interface EncryptedMfaSecret {
  algorithm: "aes-256-gcm";
  keyId: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface StoredRecoveryCode {
  id: string;
  salt: string;
  hash: string;
  usedAt: string | null;
}

export function createMfaKeyMaterial(key: Buffer): MfaKeyMaterial {
  if (key.length !== 32) {
    throw new CallerWikiError("MFA_KEY_INVALID", "MFA 密钥必须为 32 字节", 503);
  }
  return {
    key: Buffer.from(key),
    keyId: `k_${createHash("sha256").update(key).digest("hex").slice(0, 16)}`
  };
}

export function parseMfaKey(raw: string): Buffer {
  const value = raw.trim();
  if (value.length === 0 || value.length > 512) {
    throw new CallerWikiError("MFA_KEY_INVALID", "MFA 密钥格式无效", 503);
  }
  let key: Buffer;
  if (/^[a-f0-9]{64}$/i.test(value)) {
    key = Buffer.from(value, "hex");
  } else {
    key = Buffer.from(value, "base64url");
    if (key.length !== 32) {
      key = Buffer.from(value, "base64");
    }
  }
  if (key.length !== 32) {
    throw new CallerWikiError("MFA_KEY_INVALID", "MFA 密钥必须为 32 字节（64 位 hex 或 base64）", 503);
  }
  return key;
}

/**
 * MFA is opt-in. No key means enrollment/verification is unavailable and fails
 * closed, while all non-MFA login and API-token flows remain unchanged.
 */
export function loadMfaKeyFromEnv(
  env: Record<string, string | undefined> = process.env
): MfaKeyMaterial | null {
  const inline = env.CALLERWIKI_MFA_KEY?.trim() ?? "";
  const file = env.CALLERWIKI_MFA_KEY_FILE?.trim() ?? "";
  if (inline && file) {
    throw new CallerWikiError("MFA_CONFIG_INVALID", "CALLERWIKI_MFA_KEY 与 CALLERWIKI_MFA_KEY_FILE 只能配置一个", 503);
  }
  if (!inline && !file) {
    return null;
  }
  let value = inline;
  if (file) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(file);
    } catch {
      throw new CallerWikiError("MFA_KEY_UNREADABLE", "无法读取 CALLERWIKI_MFA_KEY_FILE", 503);
    }
    if (!stat.isFile()) {
      throw new CallerWikiError("MFA_KEY_UNREADABLE", "CALLERWIKI_MFA_KEY_FILE 必须指向普通 secret 文件", 503);
    }
    if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
      throw new CallerWikiError("MFA_KEY_PERMISSIONS", "CALLERWIKI_MFA_KEY_FILE 必须仅属主可读写（0600）", 503);
    }
    try {
      value = fs.readFileSync(file, "utf8");
    } catch {
      throw new CallerWikiError("MFA_KEY_UNREADABLE", "无法读取 CALLERWIKI_MFA_KEY_FILE", 503);
    }
  }
  return createMfaKeyMaterial(parseMfaKey(value));
}

function mfaAad(userId: string, username: string, purpose: "totp"): Buffer {
  return Buffer.from(`callerwiki:mfa:v1:${purpose}:${userId}:${username.toLowerCase()}`, "utf8");
}

export function encryptMfaSecret(
  secret: string,
  material: MfaKeyMaterial,
  userId: string,
  username: string
): EncryptedMfaSecret {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", material.key, iv, { authTagLength: 16 });
  cipher.setAAD(mfaAad(userId, username, "totp"));
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return {
    algorithm: "aes-256-gcm",
    keyId: material.keyId,
    iv: iv.toString("base64url"),
    tag: cipher.getAuthTag().toString("base64url"),
    ciphertext: ciphertext.toString("base64url")
  };
}

export function decryptMfaSecret(
  encrypted: EncryptedMfaSecret,
  material: MfaKeyMaterial,
  userId: string,
  username: string
): string {
  try {
    if (
      encrypted.algorithm !== "aes-256-gcm" ||
      encrypted.keyId !== material.keyId
    ) {
      throw new Error("key mismatch");
    }
    const decipher = createDecipheriv(
      "aes-256-gcm",
      material.key,
      Buffer.from(encrypted.iv, "base64url"),
      { authTagLength: 16 }
    );
    decipher.setAAD(mfaAad(userId, username, "totp"));
    decipher.setAuthTag(Buffer.from(encrypted.tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted.ciphertext, "base64url")),
      decipher.final()
    ]).toString("utf8");
  } catch {
    throw new CallerWikiError("MFA_SECRET_UNREADABLE", "无法解密 MFA seed；请检查 MFA 密钥配置，未绕过 MFA", 503);
  }
}

export function base32Encode(data: Buffer): string {
  let buffer = 0;
  let bits = 0;
  let output = "";
  for (const byte of data) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += BASE32_ALPHABET[(buffer >>> bits) & 31];
    }
    if (bits === 0) {
      buffer = 0;
    } else {
      buffer &= (1 << bits) - 1;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(buffer << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[\s=-]/g, "");
  if (cleaned.length === 0 || !/^[A-Z2-7]+$/.test(cleaned)) {
    throw new CallerWikiError("MFA_SECRET_INVALID", "MFA seed 不是合法 base32", 503);
  }
  let buffer = 0;
  let bits = 0;
  const output: number[] = [];
  for (const character of cleaned) {
    const value = BASE32_ALPHABET.indexOf(character);
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >>> bits) & 0xff);
    }
    if (bits === 0) {
      buffer = 0;
    } else {
      buffer &= (1 << bits) - 1;
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpCodeForCounter(
  secretBase32: string,
  counter: number,
  digits = MFA_TOTP_DIGITS
): string {
  if (!Number.isSafeInteger(counter) || counter < 0) {
    throw new CallerWikiError("MFA_COUNTER_INVALID", "TOTP counter 无效", 503);
  }
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secretBase32))
    .update(counterBuffer)
    .digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function totpCode(
  secretBase32: string,
  timestampMs: number,
  options: { digits?: number; periodSeconds?: number } = {}
): string {
  const periodSeconds = options.periodSeconds ?? MFA_TOTP_PERIOD_SECONDS;
  const counter = Math.floor(timestampMs / 1000 / periodSeconds);
  return totpCodeForCounter(secretBase32, counter, options.digits ?? MFA_TOTP_DIGITS);
}

/**
 * Verify a 6-digit TOTP with a small clock-drift window and return the matched
 * counter so callers can reject replays (same or older code) transactionally.
 */
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  timestampMs: number,
  options: { window?: number; digits?: number; periodSeconds?: number } = {}
): { valid: boolean; counter: number | null } {
  const digits = options.digits ?? MFA_TOTP_DIGITS;
  if (typeof code !== "string" || !new RegExp(`^\\d{${digits}}$`).test(code)) {
    return { valid: false, counter: null };
  }
  const periodSeconds = options.periodSeconds ?? MFA_TOTP_PERIOD_SECONDS;
  const window = options.window ?? MFA_TOTP_WINDOW;
  const current = Math.floor(timestampMs / 1000 / periodSeconds);
  const expected = Buffer.from(code, "utf8");
  for (let drift = window; drift >= -window; drift -= 1) {
    const counter = current + drift;
    if (counter < 0) {
      continue;
    }
    const candidate = Buffer.from(totpCodeForCounter(secretBase32, counter, digits), "utf8");
    if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
      return { valid: true, counter };
    }
  }
  return { valid: false, counter: null };
}

export function buildOtpAuthUri(input: {
  secret: string;
  username: string;
  issuer?: string;
}): string {
  const issuer = input.issuer ?? "CallerWiki Wiki";
  const label = encodeURIComponent(`${issuer}:${input.username}`);
  const params = new URLSearchParams({
    secret: input.secret,
    issuer,
    algorithm: "SHA1",
    digits: String(MFA_TOTP_DIGITS),
    period: String(MFA_TOTP_PERIOD_SECONDS)
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function normalizeRecoveryCode(code: string): string | null {
  if (typeof code !== "string") {
    return null;
  }
  const normalized = code.toUpperCase().replace(/[\s-]/g, "");
  if (normalized.length !== RECOVERY_CODE_LENGTH) {
    return null;
  }
  for (const character of normalized) {
    if (!RECOVERY_ALPHABET.includes(character)) {
      return null;
    }
  }
  return normalized;
}

export function formatRecoveryCode(normalized: string): string {
  return normalized.match(/.{1,4}/g)?.join("-") ?? normalized;
}

export function hashRecoveryCode(normalized: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${normalized}`).digest("hex");
}

export function generateRecoveryCodes(count = MFA_RECOVERY_CODE_COUNT): {
  codes: string[];
  records: StoredRecoveryCode[];
} {
  const codes: string[] = [];
  const records: StoredRecoveryCode[] = [];
  for (let index = 0; index < count; index += 1) {
    const bytes = randomBytes(RECOVERY_CODE_LENGTH);
    let normalized = "";
    for (const byte of bytes) {
      normalized += RECOVERY_ALPHABET[byte & 31] as string;
    }
    const salt = randomBytes(16).toString("hex");
    codes.push(formatRecoveryCode(normalized));
    records.push({
      id: `rc-${randomUUID()}`,
      salt,
      hash: hashRecoveryCode(normalized, salt),
      usedAt: null
    });
  }
  return { codes, records };
}

export function verifyRecoveryCode(
  candidate: string,
  records: readonly StoredRecoveryCode[]
): { id: string; index: number } | null {
  const normalized = normalizeRecoveryCode(candidate);
  if (!normalized) {
    return null;
  }
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]!;
    if (record.usedAt) {
      continue;
    }
    const expected = Buffer.from(record.hash, "utf8");
    const actual = Buffer.from(hashRecoveryCode(normalized, record.salt), "utf8");
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
      return { id: record.id, index };
    }
  }
  return null;
}
