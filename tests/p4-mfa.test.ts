import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  base32Decode,
  base32Encode,
  createMfaKeyMaterial,
  decryptMfaSecret,
  encryptMfaSecret,
  formatRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  parseMfaKey,
  totpCode,
  totpCodeForCounter,
  verifyRecoveryCode,
  verifyTotpCode
} from "../src/mfa.ts";

test("P4 MFA: RFC 6238 TOTP 向量、时间窗口与重放计数器", () => {
  // RFC 6238 Appendix B seed: ASCII "12345678901234567890".
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  const vectors: Array<[number, string]> = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"]
  ];
  for (const [timestamp, expected] of vectors) {
    assert.equal(totpCode(secret, timestamp * 1000, { digits: 8, periodSeconds: 30 }), expected);
  }

  const generated = generateTotpSecret();
  assert.equal(base32Decode(generated).length, 20);
  assert.equal(base32Encode(base32Decode(generated)), generated);
  assert.equal(base32Encode(Buffer.from("foo")), "MZXW6");
  assert.equal(base32Decode("MZXW6").toString("utf8"), "foo");

  const at = 1_800_000_000_000;
  const code = totpCode(generated, at);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(generated, code, at).valid, true);
  assert.equal(verifyTotpCode(generated, code, at + 30_000).valid, true, "one-step drift is accepted");
  assert.equal(verifyTotpCode(generated, code, at + 60_000).valid, false, "outside the drift window is rejected");
  assert.equal(verifyTotpCode(generated, "12345", at).valid, false);
  assert.equal(verifyTotpCode(generated, "abcdef", at).valid, false);

  const currentCounter = Math.floor(at / 1000 / 30);
  assert.equal(totpCodeForCounter(generated, currentCounter), code);
  const stale = verifyTotpCode(generated, code, at);
  assert.ok(stale.counter !== null && stale.counter <= currentCounter);
});

test("P4 MFA: AES-256-GCM seed 加密绑定用户，错误密钥/用户不可解密", () => {
  const material = createMfaKeyMaterial(randomBytes(32));
  const otherMaterial = createMfaKeyMaterial(randomBytes(32));
  const secret = generateTotpSecret();
  const encrypted = encryptMfaSecret(secret, material, "user-synthetic", "owner");

  assert.equal(JSON.stringify(encrypted).includes(secret), false);
  assert.equal(encrypted.algorithm, "aes-256-gcm");
  assert.equal(encrypted.keyId, material.keyId);
  assert.equal(decryptMfaSecret(encrypted, material, "user-synthetic", "owner"), secret);
  assert.throws(
    () => decryptMfaSecret(encrypted, otherMaterial, "user-synthetic", "owner"),
    (error: any) => error.code === "MFA_SECRET_UNREADABLE"
  );
  assert.throws(
    () => decryptMfaSecret(encrypted, material, "user-other", "owner"),
    (error: any) => error.code === "MFA_SECRET_UNREADABLE"
  );
  assert.throws(
    () => decryptMfaSecret(encrypted, material, "user-synthetic", "other"),
    (error: any) => error.code === "MFA_SECRET_UNREADABLE"
  );
  assert.equal(parseMfaKey(material.key.toString("hex")).length, 32);
  assert.equal(parseMfaKey(material.key.toString("base64")).length, 32);
  assert.throws(() => parseMfaKey("not-a-32-byte-key"), (error: any) => error.code === "MFA_KEY_INVALID");
});

test("P4 MFA: 独立恢复码只存哈希、单次使用且格式规范", () => {
  const recovery = generateRecoveryCodes();
  assert.equal(recovery.codes.length, 8);
  assert.equal(new Set(recovery.codes).size, 8);
  for (const code of recovery.codes) {
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const normalized = normalizeRecoveryCode(code);
    assert.ok(normalized);
    assert.equal(formatRecoveryCode(normalized), code);
    assert.equal(normalized.length, 16);
  }
  const storedText = JSON.stringify(recovery.records);
  for (const code of recovery.codes) {
    assert.equal(storedText.includes(code), false);
    assert.equal(storedText.includes(normalizeRecoveryCode(code)!), false);
  }
  const match = verifyRecoveryCode(recovery.codes[0] as string, recovery.records);
  assert.ok(match);
  assert.equal(match!.index, 0);
  assert.equal(recovery.records[0]!.hash.length, 64);
  const consumed = recovery.records.map((entry, index) =>
    index === match!.index ? { ...entry, usedAt: "2026-01-01T00:00:00.000Z" } : entry
  );
  assert.equal(verifyRecoveryCode(recovery.codes[0] as string, consumed), null);
  assert.equal(verifyRecoveryCode("AAAA-AAAA-AAAA-AAAA", recovery.records), null);
  assert.equal(verifyRecoveryCode("invalid", recovery.records), null);
  assert.equal(normalizeRecoveryCode("abcd efgh jklm npqr"), "ABCDEFGHJKLMNPQR");
  assert.equal(normalizeRecoveryCode("ABCD-EFGH-IJKL-MN0O"), null);
});
