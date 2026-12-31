import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createMfaKeyMaterial, totpCode } from "../src/mfa.ts";
import { createP1TestContext, P1HttpClient, TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";
import { approveAllClean } from "./p1-helpers.ts";

function errorOf(error: unknown): any {
  return error as any;
}

test("P4 MFA: opt-in TOTP 确认后生效、恢复码独立可用、无密码绕过且 MCP/API token 不受影响", async (t) => {
  const mfaKey = createMfaKeyMaterial(randomBytes(32));
  const ctx = await createP1TestContext({ mfaKey });
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.sync.sync();
  await ctx.service.compileCandidates();
  await approveAllClean(ctx.service);

  const owner = new P1HttpClient(ctx.baseUrl);
  assert.equal((await owner.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const issued = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label: "MFA 期间的只读 API token", capabilities: ["knowledge:read"], dataScopes: ["team:alpha"] }
  });
  assert.equal(issued.status, 201, issued.text);
  const rawToken = issued.json.token as string;

  const initialStatus = await owner.request("/api/auth/mfa/status");
  assert.equal(initialStatus.status, 200);
  assert.equal(initialStatus.json.enabled, false);
  assert.equal(initialStatus.json.pending, false);
  assert.equal(initialStatus.json.configured, true);

  const wrongPasswordBegin = await owner.request("/api/auth/mfa/totp/begin", {
    method: "POST",
    body: { password: "wrong-synthetic-password" }
  });
  assert.equal(wrongPasswordBegin.status, 403);
  assert.equal(wrongPasswordBegin.json.error.code, "FORBIDDEN");

  const begin = await owner.request("/api/auth/mfa/totp/begin", {
    method: "POST",
    body: { password: TEST_OWNER_PASSWORD }
  });
  assert.equal(begin.status, 200, begin.text);
  const secret = begin.json.secret as string;
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.match(begin.json.otpauthUri, /^otpauth:\/\/totp\//);
  assert.match(begin.json.otpauthUri, new RegExp(`secret=${secret}`));
  assert.ok(begin.json.expiresAt);

  const storedBeforeConfirm = await ctx.adapter.listRecords<any>("users");
  const ownerRecordBefore = storedBeforeConfirm.find((record) => record.value.username === "owner")!;
  assert.ok(ownerRecordBefore.value.mfa.secretEncrypted);
  assert.equal(ownerRecordBefore.value.mfa.enabled, false);
  assert.equal(JSON.stringify(storedBeforeConfirm).includes(secret), false, "TOTP seed must not be stored in clear");

  const firstCode = totpCode(secret, ctx.clock.clock().getTime());
  const badCode = firstCode === "000000" ? "000001" : "000000";
  const confirmBad = await owner.request("/api/auth/mfa/totp/confirm", {
    method: "POST",
    body: { code: badCode }
  });
  assert.equal(confirmBad.status, 422);
  const statusAfterBadConfirm = await owner.request("/api/auth/mfa/status");
  assert.equal(statusAfterBadConfirm.json.enabled, false, "enrollment must not enable before a valid TOTP confirmation");
  assert.equal(statusAfterBadConfirm.json.pending, true);

  // Pending enrollment does not affect ordinary password login.
  const pendingClient = new P1HttpClient(ctx.baseUrl);
  const pendingLogin = await pendingClient.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(pendingLogin.status, 200);
  assert.equal(pendingLogin.json.mfaRequired, undefined);
  assert.ok(pendingLogin.json.csrfToken);

  const confirm = await owner.request("/api/auth/mfa/totp/confirm", {
    method: "POST",
    body: { code: firstCode }
  });
  assert.equal(confirm.status, 200, confirm.text);
  assert.equal(confirm.json.enabled, true);
  assert.equal(confirm.json.recoveryCodes.length, 8);
  const recoveryCodes = confirm.json.recoveryCodes as string[];
  assert.equal(new Set(recoveryCodes).size, 8);

  const storedAfterConfirm = await ctx.adapter.listRecords<any>("users");
  const ownerRecordAfter = storedAfterConfirm.find((record) => record.value.username === "owner")!;
  assert.equal(ownerRecordAfter.value.mfa.enabled, true);
  assert.ok(ownerRecordAfter.value.mfa.secretEncrypted.ciphertext);
  assert.equal(JSON.stringify(storedAfterConfirm).includes(secret), false);
  for (const recoveryCode of recoveryCodes) {
    assert.equal(JSON.stringify(storedAfterConfirm).includes(recoveryCode), false, "recovery codes must only be stored hashed");
  }

  // Confirming MFA revokes older sessions, but keeps the confirming session.
  assert.equal((await pendingClient.request("/api/me")).status, 401);
  assert.equal((await owner.request("/api/me")).status, 200);

  // API tokens remain independently usable and are not forced through human MFA.
  const tokenClient = new P1HttpClient(ctx.baseUrl);
  const tokenSearch = await tokenClient.request("/api/search?q=" + encodeURIComponent("默认端口"), {
    headers: { Authorization: `Bearer ${rawToken}` }
  });
  assert.equal(tokenSearch.status, 200, tokenSearch.text);
  assert.equal(tokenSearch.json.total >= 1, true);

  // Password step returns only a short-lived MFA challenge cookie, never a session.
  const mfaClient = new P1HttpClient(ctx.baseUrl);
  const passwordStep = await mfaClient.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(passwordStep.status, 200, passwordStep.text);
  assert.equal(passwordStep.json.mfaRequired, true);
  assert.equal(passwordStep.json.authenticated, undefined);
  assert.equal(passwordStep.json.user, undefined);
  assert.equal(passwordStep.json.csrfToken, undefined);
  assert.equal(mfaClient.cookie, "");
  assert.match(mfaClient.mfaCookie, /^callerwiki_mfa=/);
  const challengeSetCookie = passwordStep.headers.get("set-cookie") ?? "";
  assert.match(challengeSetCookie, /HttpOnly/i);
  assert.match(challengeSetCookie, /SameSite=Strict/i);
  assert.match(challengeSetCookie, /Max-Age=\d+/i);
  assert.equal(challengeSetCookie.includes("callerwiki_session="), false);
  assert.equal((await mfaClient.request("/api/me")).status, 401);
  assert.equal((await mfaClient.request("/api/docs")).status, 401);

  const invalidVerify = await mfaClient.verifyMfa({ code: "abcdef" });
  assert.equal(invalidVerify.status, 401);
  assert.equal(invalidVerify.json.error.code, "AUTH_MFA_INVALID");
  assert.equal(mfaClient.cookie, "");

  ctx.clock.advanceSeconds(30);
  const secondCode = totpCode(secret, ctx.clock.clock().getTime());
  const verified = await mfaClient.verifyMfa({ code: secondCode });
  assert.equal(verified.status, 200, verified.text);
  assert.equal(verified.json.authenticated, true);
  assert.ok(verified.json.csrfToken);
  assert.match(mfaClient.cookie, /^callerwiki_session=/);
  assert.equal(mfaClient.mfaCookie, "", "successful verification consumes and clears the challenge cookie");
  assert.equal((await mfaClient.request("/api/me")).status, 200);

  // Same TOTP counter cannot be replayed, even inside the drift window.
  const replayClient = new P1HttpClient(ctx.baseUrl);
  assert.equal((await replayClient.login("owner", TEST_OWNER_PASSWORD)).json.mfaRequired, true);
  const replay = await replayClient.verifyMfa({ code: secondCode });
  assert.equal(replay.status, 401);
  assert.equal(replay.json.error.code, "AUTH_MFA_INVALID");

  // Recovery code is independent of the authenticator and single-use.
  const recoveryLogin = await replayClient.verifyMfa({ recoveryCode: recoveryCodes[0] as string });
  assert.equal(recoveryLogin.status, 200, recoveryLogin.text);
  assert.equal(recoveryLogin.json.authenticated, true);
  const recoveryReuseClient = new P1HttpClient(ctx.baseUrl);
  assert.equal((await recoveryReuseClient.login("owner", TEST_OWNER_PASSWORD)).json.mfaRequired, true);
  const recoveryReuse = await recoveryReuseClient.verifyMfa({ recoveryCode: recoveryCodes[0] as string });
  assert.equal(recoveryReuse.status, 401);
  assert.equal(recoveryReuse.json.error.code, "AUTH_MFA_INVALID");

  // Regenerate recovery codes only with a fresh TOTP; old unused codes stop working.
  ctx.clock.advanceSeconds(30);
  const thirdCode = totpCode(secret, ctx.clock.clock().getTime());
  const regenerated = await replayClient.request("/api/auth/mfa/recovery/regenerate", {
    method: "POST",
    body: { password: TEST_OWNER_PASSWORD, code: thirdCode }
  });
  assert.equal(regenerated.status, 200, regenerated.text);
  assert.equal(regenerated.json.recoveryCodes.length, 8);
  assert.notEqual(regenerated.json.recoveryCodes[1], recoveryCodes[1]);
  const oldRecoveryClient = new P1HttpClient(ctx.baseUrl);
  assert.equal((await oldRecoveryClient.login("owner", TEST_OWNER_PASSWORD)).json.mfaRequired, true);
  const oldRecovery = await oldRecoveryClient.verifyMfa({ recoveryCode: recoveryCodes[1] as string });
  assert.equal(oldRecovery.status, 401);

  // Disabling requires password plus a current second factor and revokes other sessions.
  const disableWrong = await mfaClient.request("/api/auth/mfa/disable", {
    method: "POST",
    body: { password: TEST_OWNER_PASSWORD, code: "abcdef" }
  });
  assert.equal(disableWrong.status, 401);
  assert.equal((await mfaClient.request("/api/auth/mfa/status")).json.enabled, true);
  ctx.clock.advanceSeconds(30);
  const fourthCode = totpCode(secret, ctx.clock.clock().getTime());
  const disable = await mfaClient.request("/api/auth/mfa/disable", {
    method: "POST",
    body: { password: TEST_OWNER_PASSWORD, code: fourthCode }
  });
  assert.equal(disable.status, 200, disable.text);
  assert.equal(disable.json.enabled, false);
  assert.equal((await replayClient.request("/api/me")).status, 401, "other MFA sessions are revoked on disable");
  assert.equal((await mfaClient.request("/api/me")).status, 200);
  assert.equal((await mfaClient.request("/api/auth/mfa/status")).json.enabled, false);

  const afterDisable = new P1HttpClient(ctx.baseUrl);
  const plain = await afterDisable.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(plain.status, 200, plain.text);
  assert.equal(plain.json.mfaRequired, undefined);
  assert.ok(plain.json.csrfToken);
});

test("P4 login: 账户存在性不泄漏、每账户分布式限速与每客户端限速有界且返回 Retry-After", async (t) => {
  const ctx = await createP1TestContext({ mfaKey: createMfaKeyMaterial(randomBytes(32)) });
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });

  let knownError: any = null;
  let unknownError: any = null;
  try {
    await ctx.auth.login("owner", "synthetic-wrong-password", "203.0.113.201");
  } catch (error) {
    knownError = errorOf(error);
  }
  try {
    await ctx.auth.login("no-such-synthetic-account", "synthetic-wrong-password", "203.0.113.202");
  } catch (error) {
    unknownError = errorOf(error);
  }
  assert.ok(knownError && unknownError);
  assert.equal(knownError.code, "AUTH_INVALID_CREDENTIALS");
  assert.equal(unknownError.code, knownError.code);
  assert.equal(knownError.httpStatus, 401);
  assert.equal(unknownError.httpStatus, knownError.httpStatus);
  assert.equal(knownError.message, unknownError.message);
  assert.equal(JSON.stringify(knownError).includes("owner"), false);
  assert.equal(JSON.stringify(unknownError).includes("owner"), false);

  // Clear owner's failure count through a successful login (no MFA is enabled here).
  const ownerSession = await ctx.auth.login("owner", TEST_OWNER_PASSWORD, "203.0.113.203");
  assert.equal(ownerSession.mfaRequired, false);

  // Same account from five different clients: per-account budget still blocks the sixth.
  for (let index = 0; index < 5; index += 1) {
    await assert.rejects(
      () => ctx.auth.login("distributed-ghost", "synthetic-wrong-password", `203.0.113.${10 + index}`),
      (error: any) => error.code === "AUTH_INVALID_CREDENTIALS" && error.httpStatus === 401
    );
  }
  await assert.rejects(
    () => ctx.auth.login("distributed-ghost", "synthetic-wrong-password", "203.0.113.99"),
    (error: any) =>
      error.code === "AUTH_RATE_LIMITED" &&
      error.httpStatus === 429 &&
      error.retryAfterSeconds >= 1
  );

  // Same client trying many different accounts: per-client budget is independent.
  const client = "198.51.100.77";
  for (let index = 0; index < 20; index += 1) {
    await assert.rejects(
      () => ctx.auth.login(`client-budget-${index}`, "synthetic-wrong-password", client),
      (error: any) => error.code === "AUTH_INVALID_CREDENTIALS"
    );
  }
  await assert.rejects(
    () => ctx.auth.login("client-budget-final", "synthetic-wrong-password", client),
    (error: any) => error.code === "AUTH_RATE_LIMITED" && error.httpStatus === 429
  );

  // Bounded maps never grow without limit for arbitrary remote keys.
  const bounded = new (await import("../src/auth.ts")).AuthService(ctx.adapter, {
    clock: ctx.clock.clock,
    maxLoginEntries: 32
  });
  for (let index = 0; index < 80; index += 1) {
    await bounded.login(`bounded-account-${index}`, "synthetic-wrong-password", `198.51.100.${index % 256}`).catch(() => undefined);
  }
  for (const limiter of [
    (bounded as any).loginAccountLimiter,
    (bounded as any).loginClientLimiter,
    (bounded as any).mfaAccountLimiter,
    (bounded as any).mfaClientLimiter
  ]) {
    assert.ok(limiter.size <= limiter.maxEntries, "limiter maps must remain bounded");
  }
});

test("P4 login HTTP: 429 响应带 Retry-After，且 MFA 密钥缺失时 fail closed", async (t) => {
  const ctx = await createP1TestContext({ mfaKey: createMfaKeyMaterial(randomBytes(32)) });
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  const client = new P1HttpClient(ctx.baseUrl);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await client.login("retry-ghost", "synthetic-wrong-password");
    assert.equal(result.status, 401);
    assert.equal(result.json.error.code, "AUTH_INVALID_CREDENTIALS");
  }
  const limited = await client.login("retry-ghost", "synthetic-wrong-password");
  assert.equal(limited.status, 429);
  assert.equal(limited.json.error.code, "AUTH_RATE_LIMITED");
  const retryAfter = Number(limited.headers.get("retry-after"));
  assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1);

  // An MFA-enabled account fails closed if the server operator removes the key.
  const keyed = await createP1TestContext({ mfaKey: createMfaKeyMaterial(randomBytes(32)) });
  try {
    const keyedOwner = new P1HttpClient(keyed.baseUrl);
    assert.equal((await keyedOwner.login("owner", TEST_OWNER_PASSWORD)).status, 200);
    const begin = await keyedOwner.request("/api/auth/mfa/totp/begin", {
      method: "POST",
      body: { password: TEST_OWNER_PASSWORD }
    });
    assert.equal(begin.status, 200, begin.text);
    const secret = begin.json.secret as string;
    const confirm = await keyedOwner.request("/api/auth/mfa/totp/confirm", {
      method: "POST",
      body: { code: totpCode(secret, keyed.clock.clock().getTime()) }
    });
    assert.equal(confirm.status, 200, confirm.text);

    // Same data dir, restarted service without a key: password is valid but no session.
    const { AuthService } = await import("../src/auth.ts");
    const { startP1HttpServer } = await import("../src/http-p1.ts");
    const noKeyAuth = new AuthService(keyed.adapter, { clock: keyed.clock.clock, mfaKey: null });
    const started = await startP1HttpServer(keyed.service, {
      mode: "production",
      auth: noKeyAuth,
      fns: keyed.sync,
      host: "127.0.0.1",
      port: 0
    });
    try {
      const noKeyClient = new P1HttpClient(started.url);
      const result = await noKeyClient.login("owner", TEST_OWNER_PASSWORD);
      assert.equal(result.status, 503);
      assert.equal(result.json.error.code, "MFA_NOT_CONFIGURED");
      assert.equal(noKeyClient.cookie, "");
      assert.equal(noKeyClient.mfaCookie, "");
    } finally {
      started.server.closeAllConnections();
      await new Promise<void>((resolve) => started.server.close(() => resolve()));
    }
  } finally {
    keyed.server.closeAllConnections();
    await keyed.closeServer();
    await keyed.close();
  }
});
