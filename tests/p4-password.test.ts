import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { AuthService } from "../src/auth.ts";
import { createReadlineCollector, runCli } from "../src/cli.ts";
import { startP1HttpServer } from "../src/http-p1.ts";
import { createMfaKeyMaterial, totpCode } from "../src/mfa.ts";
import {
  createP1TestContext,
  P1HttpClient,
  rawHttpRequest,
  TEST_OWNER_PASSWORD
} from "./p1-http-helpers.ts";
import { approveAllClean } from "./p1-helpers.ts";
import { cleanupDir, createTestContext, makeTempDir } from "./helpers.ts";

const NEW_PASSWORD = "Synthetic-New-Password-2027#";
const NEW_PASSWORD_ALT = "Synthetic-New-Password-2028#";
const WRONG_PASSWORD = "Synthetic-Wrong-Password-2026!";

function mcpTools(baseUrl: string, token: string): Promise<Response> {
  return fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json",
      "mcp-protocol-version": "2026-07-28"
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
  });
}

function cookieFromSetCookie(setCookies: string[], name: string): string {
  for (const value of setCookies) {
    const first = value.split(";")[0] ?? "";
    if (first.startsWith(`${name}=`)) {
      return first;
    }
  }
  return "";
}

function edgeHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    host: "wiki.example.test",
    origin: "https://wiki.example.test",
    "x-forwarded-proto": "https",
    "x-forwarded-host": "wiki.example.test",
    "x-forwarded-for": "203.0.113.10",
    ...extra
  };
}

test("P4 password: self-service change needs CSRF, current password and MFA; revokes sessions/challenges but keeps scoped MCP tokens", async (t) => {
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
  const readTokenResponse = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label: "password-change read", capabilities: ["knowledge:read"], dataScopes: ["team:alpha"] }
  });
  assert.equal(readTokenResponse.status, 201, readTokenResponse.text);
  const readToken = readTokenResponse.json.token as string;
  const authorTokenResponse = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label: "password-change author", capabilities: ["sources:read", "sources:write"], dataScopes: ["team:alpha"] }
  });
  assert.equal(authorTokenResponse.status, 201, authorTokenResponse.text);
  const authorToken = authorTokenResponse.json.token as string;

  const beforeTools = await mcpTools(ctx.baseUrl, readToken);
  assert.equal(beforeTools.status, 200);
  const beforeToolsJson = await beforeTools.json();
  assert.ok(beforeToolsJson.result.tools.some((tool: any) => tool.name === "search_knowledge"));

  // Opt-in MFA is enrolled and confirmed on the private/loopback server first.
  const begin = await owner.request("/api/auth/mfa/totp/begin", {
    method: "POST",
    body: { password: TEST_OWNER_PASSWORD }
  });
  assert.equal(begin.status, 200, begin.text);
  const secret = begin.json.secret as string;
  const confirm = await owner.request("/api/auth/mfa/totp/confirm", {
    method: "POST",
    body: { code: totpCode(secret, ctx.clock.clock().getTime()) }
  });
  assert.equal(confirm.status, 200, confirm.text);
  const recoveryCodes = confirm.json.recoveryCodes as string[];
  assert.equal(recoveryCodes.length, 8);

  // A second browser session and an outstanding MFA challenge must both be
  // invalidated by a successful password rotation.
  const secondClient = new P1HttpClient(ctx.baseUrl);
  const secondPasswordStep = await secondClient.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(secondPasswordStep.json.mfaRequired, true);
  const secondVerify = await secondClient.verifyMfa({ recoveryCode: recoveryCodes[0] });
  assert.equal(secondVerify.status, 200, secondVerify.text);
  assert.equal((await secondClient.request("/api/me")).status, 200);
  const oldSecondCookie = secondClient.cookie;

  const pendingClient = new P1HttpClient(ctx.baseUrl);
  const pendingPasswordStep = await pendingClient.login("owner", TEST_OWNER_PASSWORD);
  assert.equal(pendingPasswordStep.json.mfaRequired, true);
  assert.match(pendingClient.mfaCookie, /^callerwiki_mfa=/);

  ctx.clock.advanceSeconds(30);
  const nextCode = totpCode(secret, ctx.clock.clock().getTime());
  const badCode = nextCode === "000000" ? "000001" : "000000";
  const body = (extra: Record<string, unknown> = {}) => ({
    currentPassword: TEST_OWNER_PASSWORD,
    newPassword: NEW_PASSWORD,
    code: nextCode,
    ...extra
  });

  const invalidCsrf = await owner.request("/api/auth/password/change", {
    method: "POST",
    body: body(),
    csrf: false
  });
  assert.equal(invalidCsrf.status, 403);
  assert.equal(invalidCsrf.json.error.code, "FORBIDDEN");

  const wrongPassword = await owner.request("/api/auth/password/change", {
    method: "POST",
    body: body({ currentPassword: WRONG_PASSWORD })
  });
  assert.equal(wrongPassword.status, 403);
  assert.equal(wrongPassword.json.error.code, "FORBIDDEN");

  const wrongFactor = await owner.request("/api/auth/password/change", {
    method: "POST",
    body: body({ code: badCode })
  });
  assert.equal(wrongFactor.status, 401);
  assert.equal(wrongFactor.json.error.code, "AUTH_MFA_INVALID");

  const weakNew = await owner.request("/api/auth/password/change", {
    method: "POST",
    body: body({ newPassword: "short" })
  });
  assert.equal(weakNew.status, 422);
  assert.equal(weakNew.json.error.code, "VALIDATION_ERROR");

  const sameOld = await owner.request("/api/auth/password/change", {
    method: "POST",
    body: body({ newPassword: TEST_OWNER_PASSWORD })
  });
  assert.equal(sameOld.status, 422);
  assert.equal(sameOld.json.error.code, "VALIDATION_ERROR");

  // None of the rejected attempts above consumed the still-valid TOTP step,
  // changed the password, or revoked the live sessions.
  assert.equal((await owner.request("/api/me")).status, 200);
  assert.equal((await secondClient.request("/api/me")).status, 200);
  const oldOwnerCookie = owner.cookie;

  const changed = await owner.request("/api/auth/password/change", {
    method: "POST",
    body: body()
  });
  assert.equal(changed.status, 200, changed.text);
  assert.equal(changed.json.changed, true);
  assert.equal(changed.json.reauthenticate, true);
  assert.equal(changed.json.sessionsRevoked, true);
  assert.equal(changed.json.apiTokensPreserved, true);
  assert.equal(changed.json.credentialVersion, 1);
  assert.equal(changed.json.mfaChallengesRevoked >= 1, true);
  assert.equal(changed.text.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(changed.text.includes(NEW_PASSWORD), false);
  assert.equal(owner.cookie, "", "the browser session cookie must be cleared in the change response");
  assert.equal(changed.headers.get("set-cookie")?.includes("callerwiki_session="), true);
  assert.equal(changed.headers.get("set-cookie")?.includes("Max-Age=0"), true);

  assert.equal(
    (await rawHttpRequest(ctx.baseUrl, "/api/me", { headers: { cookie: oldOwnerCookie } })).status,
    401
  );
  assert.equal((await secondClient.request("/api/me")).status, 401);
  assert.equal((await pendingClient.verifyMfa({ recoveryCode: recoveryCodes[1] })).status, 401);

  const sessions = await ctx.adapter.listRecords<any>("sessions");
  const ownerUser = (await ctx.adapter.listRecords<any>("users")).find((record) => record.value.username === "owner")!;
  const ownerSessions = sessions.filter((record) => record.value.userId === ownerUser.value.id);
  assert.ok(ownerSessions.length >= 2);
  assert.equal(ownerSessions.every((record) => Boolean(record.value.revokedAt)), true);
  const challenges = (await ctx.adapter.listRecords<any>("mfaChallenges")).filter(
    (record) => record.value.userId === ownerUser.value.id
  );
  assert.ok(challenges.length >= 1);
  assert.equal(challenges.every((record) => Boolean(record.value.consumedAt)), true);

  // Existing narrow API/MCP tokens are preserved, not converted to sessions.
  const afterReadTools = await mcpTools(ctx.baseUrl, readToken);
  assert.equal(afterReadTools.status, 200);
  const afterReadToolsJson = await afterReadTools.json();
  assert.ok(afterReadToolsJson.result.tools.some((tool: any) => tool.name === "search_knowledge"));
  const afterAuthorTools = await mcpTools(ctx.baseUrl, authorToken);
  assert.equal(afterAuthorTools.status, 200);
  const afterAuthorToolsJson = await afterAuthorTools.json();
  assert.ok(afterAuthorToolsJson.result.tools.some((tool: any) => tool.name === "update_source"));
  const authorContext = await ctx.auth.authenticateBearer(authorToken);
  assert.ok(authorContext?.capabilities.has("sources:write"));

  // Old password no longer works; new password + a fresh second factor does.
  const oldLogin = new P1HttpClient(ctx.baseUrl);
  assert.equal((await oldLogin.login("owner", TEST_OWNER_PASSWORD)).status, 401);
  const newLogin = new P1HttpClient(ctx.baseUrl);
  const newPasswordStep = await newLogin.login("owner", NEW_PASSWORD);
  assert.equal(newPasswordStep.status, 200, newPasswordStep.text);
  assert.equal(newPasswordStep.json.mfaRequired, true);
  ctx.clock.advanceSeconds(30);
  const newVerify = await newLogin.verifyMfa({ code: totpCode(secret, ctx.clock.clock().getTime()) });
  assert.equal(newVerify.status, 200, newVerify.text);
  assert.equal((await newLogin.request("/api/me")).status, 200);

  const storedUsers = await ctx.adapter.listRecords<any>("users");
  const storedText = JSON.stringify(storedUsers);
  assert.equal(storedText.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(storedText.includes(NEW_PASSWORD), false);
});

test("P4 password: concurrent rotations cannot both win; a stale session cannot commit", async (t) => {
  const ctx = await createTestContext();
  t.after(() => ctx.cleanup());
  const auth = new AuthService(ctx.adapter, { clock: ctx.clock.clock });
  await auth.bootstrapOwner({
    username: "owner",
    displayName: "合成并发密码 Owner",
    password: TEST_OWNER_PASSWORD,
    dataScopes: ["team:alpha"]
  });
  const first = await auth.login("owner", TEST_OWNER_PASSWORD, "race-a");
  const second = await auth.login("owner", TEST_OWNER_PASSWORD, "race-b");
  assert.equal(first.mfaRequired, false);
  assert.equal(second.mfaRequired, false);
  const outcomes = await Promise.allSettled([
    auth.changePassword(first.context, { currentPassword: TEST_OWNER_PASSWORD, newPassword: NEW_PASSWORD }, "race-a"),
    auth.changePassword(second.context, { currentPassword: TEST_OWNER_PASSWORD, newPassword: NEW_PASSWORD_ALT }, "race-b")
  ]);
  const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
  assert.equal(fulfilled.length, 1, "exactly one concurrent rotation must win");
  const winnerNew = outcomes[0].status === "fulfilled" ? NEW_PASSWORD : NEW_PASSWORD_ALT;
  const loserNew = winnerNew === NEW_PASSWORD ? NEW_PASSWORD_ALT : NEW_PASSWORD;

  assert.equal(await auth.authenticateSession(first.sessionToken), null);
  assert.equal(await auth.authenticateSession(second.sessionToken), null);
  await assert.rejects(
    () => auth.login("owner", TEST_OWNER_PASSWORD, "race-old"),
    (error: any) => error.code === "AUTH_INVALID_CREDENTIALS"
  );
  await assert.rejects(
    () => auth.login("owner", loserNew, "race-loser"),
    (error: any) => error.code === "AUTH_INVALID_CREDENTIALS"
  );
  const winner = await auth.login("owner", winnerNew, "race-winner");
  assert.equal(winner.mfaRequired, false);
  assert.ok(winner.sessionToken);
});

test("P4 password: local operator rotation enforces persistent failure throttling and MFA recovery", async (t) => {
  const mfaKey = createMfaKeyMaterial(randomBytes(32));
  const ctx = await createTestContext();
  t.after(() => ctx.cleanup());
  const auth = new AuthService(ctx.adapter, { clock: ctx.clock.clock, mfaKey });
  await auth.bootstrapOwner({
    username: "owner",
    displayName: "合成本地轮换 Owner",
    password: TEST_OWNER_PASSWORD,
    dataScopes: ["team:alpha"]
  });

  // Five wrong current passwords persist across separate AuthService instances
  // (the CLI process model) and block even a subsequent correct password.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const attemptAuth = new AuthService(ctx.adapter, { clock: ctx.clock.clock, mfaKey });
    await assert.rejects(
      () => attemptAuth.rotatePasswordForLocalOperator({
        username: "owner",
        currentPassword: WRONG_PASSWORD,
        newPassword: NEW_PASSWORD
      }),
      (error: any) => error.code === "AUTH_INVALID_CREDENTIALS"
    );
  }
  const blockedAuth = new AuthService(ctx.adapter, { clock: ctx.clock.clock, mfaKey });
  await assert.rejects(
    () => blockedAuth.rotatePasswordForLocalOperator({
      username: "owner",
      currentPassword: TEST_OWNER_PASSWORD,
      newPassword: NEW_PASSWORD
    }),
    (error: any) => error.code === "AUTH_RATE_LIMITED" && error.retryAfterSeconds > 0
  );
  const stillOld = await auth.login("owner", TEST_OWNER_PASSWORD, "local-still-old");
  assert.equal(stillOld.mfaRequired, false);
  ctx.clock.advanceSeconds(15 * 60 + 1);

  const login = await auth.login("owner", TEST_OWNER_PASSWORD, "local-mfa-setup");
  assert.equal(login.mfaRequired, false);
  const begin = await auth.beginTotpEnrollment(login.context, TEST_OWNER_PASSWORD, "local-mfa-setup");
  const confirm = await auth.confirmTotpEnrollment(
    login.context,
    totpCode(begin.secret, ctx.clock.clock().getTime()),
    "local-mfa-setup"
  );
  const recoveryCodes = confirm.recoveryCodes;
  const token = await auth.issueApiToken(confirm.enabled ? (await auth.authenticateSession(login.sessionToken))! : login.context, {
    label: "local rotation native bearer",
    capabilities: ["knowledge:read"],
    dataScopes: ["team:alpha"]
  });
  const pending = await auth.login("owner", TEST_OWNER_PASSWORD, "local-pending-challenge");
  assert.equal(pending.mfaRequired, true);

  const badFactor = totpCode(begin.secret, ctx.clock.clock().getTime()) === "000000" ? "000001" : "000000";
  await assert.rejects(
    () => auth.rotatePasswordForLocalOperator({
      username: "owner",
      currentPassword: TEST_OWNER_PASSWORD,
      newPassword: NEW_PASSWORD,
      code: badFactor
    }),
    (error: any) => error.code === "AUTH_MFA_INVALID"
  );
  assert.equal((await auth.login("owner", TEST_OWNER_PASSWORD, "local-after-bad-factor")).mfaRequired, true);

  const rotated = await auth.rotatePasswordForLocalOperator({
    username: "owner",
    currentPassword: TEST_OWNER_PASSWORD,
    newPassword: NEW_PASSWORD,
    recoveryCode: recoveryCodes[0]
  });
  assert.equal(rotated.changed, true);
  assert.equal(rotated.apiTokensPreserved, true);
  assert.equal(rotated.mfaChallengesRevoked >= 1, true);
  assert.equal(await auth.authenticateSession(login.sessionToken), null);
  await assert.rejects(
    () => auth.verifyMfaChallenge(pending.challengeToken, { recoveryCode: recoveryCodes[1] }, "local-pending-challenge"),
    (error: any) => error.code === "MFA_CHALLENGE_INVALID"
  );
  assert.ok(await auth.authenticateBearer(token.token));
  await assert.rejects(
    () => auth.login("owner", TEST_OWNER_PASSWORD, "local-old-login"),
    (error: any) => error.code === "AUTH_INVALID_CREDENTIALS"
  );
  const newPasswordLogin = await auth.login("owner", NEW_PASSWORD, "local-new-login");
  assert.equal(newPasswordLogin.mfaRequired, true);
  ctx.clock.advanceSeconds(30);
  const verified = await auth.verifyMfaChallenge(
    newPasswordLogin.challengeToken,
    { code: totpCode(begin.secret, ctx.clock.clock().getTime()) },
    "local-new-login"
  );
  assert.ok(verified.sessionToken);
  assert.ok(await auth.authenticateSession(verified.sessionToken));

  const stored = JSON.stringify(await ctx.adapter.listRecords<any>("users"));
  assert.equal(stored.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(stored.includes(NEW_PASSWORD), false);
  assert.equal(stored.includes(begin.secret), false);
  assert.equal(stored.includes(recoveryCodes[0]), false);
});

test("P4 password: CLI rotation uses only env/0600 files, requires MFA, and rejects plaintext/CLI arguments", async (t) => {
  const ctx = await createTestContext();
  t.after(() => ctx.cleanup());
  const mfaKey = createMfaKeyMaterial(randomBytes(32));
  const auth = new AuthService(ctx.adapter, { clock: ctx.clock.clock, mfaKey });
  await auth.bootstrapOwner({
    username: "owner",
    displayName: "合成 CLI 轮换 Owner",
    password: TEST_OWNER_PASSWORD,
    dataScopes: ["team:alpha"]
  });
  const login = await auth.login("owner", TEST_OWNER_PASSWORD, "cli-password-setup");
  assert.equal(login.mfaRequired, false);
  const begin = await auth.beginTotpEnrollment(login.context, TEST_OWNER_PASSWORD, "cli-password-setup");
  const confirm = await auth.confirmTotpEnrollment(
    login.context,
    totpCode(begin.secret, ctx.clock.clock().getTime()),
    "cli-password-setup"
  );
  const recoveryCodes = confirm.recoveryCodes;
  const token = await auth.issueApiToken(login.context, {
    label: "CLI rotation native bearer",
    capabilities: ["knowledge:read"],
    dataScopes: ["team:alpha"]
  });

  const secretDir = makeTempDir("callerwiki-p4-password-secret-");
  t.after(() => cleanupDir(secretDir));
  const newPasswordFile = path.join(secretDir, "new-password.txt");
  fs.writeFileSync(newPasswordFile, NEW_PASSWORD, { encoding: "utf8", mode: 0o600 });
  const weakPasswordFile = path.join(secretDir, "weak-password.txt");
  fs.writeFileSync(weakPasswordFile, "short", { encoding: "utf8", mode: 0o600 });
  const baseEnv: Record<string, string | undefined> = {
    CALLERWIKI_AUTH_PASSWORD: TEST_OWNER_PASSWORD,
    CALLERWIKI_NEW_PASSWORD_FILE: newPasswordFile,
    CALLERWIKI_MFA_KEY: mfaKey.key.toString("hex"),
    CALLERWIKI_AUTH_RECOVERY_CODE: recoveryCodes[0]
  };
  async function run(args: string[], env: Record<string, string | undefined> = baseEnv) {
    const collector = createReadlineCollector();
    const code = await runCli(args, collector.io, env);
    return { code, out: collector.output(), err: collector.errors() };
  }
  const command = ["auth-password-rotate", "--data", ctx.dataDir, "--username", "owner"];

  const viaArg = await run([...command, "--new-password", NEW_PASSWORD]);
  assert.equal(viaArg.code, 1);
  assert.match(viaArg.err, /不得作为 CLI 参数提供/);
  assert.equal(viaArg.out, "");
  assert.equal(viaArg.err.includes(NEW_PASSWORD), false);

  const missingNew = await run(command, {
    ...baseEnv,
    CALLERWIKI_NEW_PASSWORD_FILE: undefined
  });
  assert.equal(missingNew.code, 1);
  assert.match(missingNew.err, /AUTH_CONFIG_INVALID/);
  assert.equal(missingNew.out, "");

  const weak = await run(command, { ...baseEnv, CALLERWIKI_NEW_PASSWORD_FILE: weakPasswordFile });
  assert.equal(weak.code, 1);
  assert.match(weak.err, /VALIDATION_ERROR/);
  assert.equal(weak.out, "");

  const wrongCurrent = await run(command, {
    ...baseEnv,
    CALLERWIKI_AUTH_PASSWORD: WRONG_PASSWORD
  });
  assert.equal(wrongCurrent.code, 1);
  assert.match(wrongCurrent.err, /AUTH_INVALID_CREDENTIALS/);
  assert.equal(wrongCurrent.err.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(wrongCurrent.err.includes(NEW_PASSWORD), false);

  const wrongFactor = await run(command, {
    ...baseEnv,
    CALLERWIKI_AUTH_RECOVERY_CODE: "AAAA-BBBB-CCCC-DDDD"
  });
  assert.equal(wrongFactor.code, 1);
  assert.match(wrongFactor.err, /AUTH_MFA_INVALID/);
  assert.equal(wrongFactor.err.includes(NEW_PASSWORD), false);

  const rotated = await run(command);
  assert.equal(rotated.code, 0, rotated.err);
  const payload = JSON.parse(rotated.out);
  assert.equal(payload.changed, true);
  assert.equal(payload.reauthenticate, true);
  assert.equal(payload.apiTokensPreserved, true);
  assert.equal(rotated.out.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(rotated.out.includes(NEW_PASSWORD), false);
  assert.equal(rotated.out.includes(recoveryCodes[0]), false);
  assert.ok(await auth.authenticateBearer(token.token));
  assert.equal(await auth.authenticateSession(login.sessionToken), null);
  await assert.rejects(
    () => auth.login("owner", TEST_OWNER_PASSWORD, "cli-old-password"),
    (error: any) => error.code === "AUTH_INVALID_CREDENTIALS"
  );
  const newLogin = await auth.login("owner", NEW_PASSWORD, "cli-new-password");
  assert.equal(newLogin.mfaRequired, true);
  const afterFactor = await auth.verifyMfaChallenge(
    newLogin.challengeToken,
    { recoveryCode: recoveryCodes[1] },
    "cli-new-password"
  );
  assert.ok(await auth.authenticateSession(afterFactor.sessionToken));
});

test("P4 password: private/loopback MFA enrollment then public HTTPS login keeps local native bearer usable", async (t) => {
  const mfaKey = createMfaKeyMaterial(randomBytes(32));
  const ctx = await createP1TestContext({ mfaKey });
  let publicServer: Awaited<ReturnType<typeof startP1HttpServer>> | null = null;
  t.after(async () => {
    if (publicServer) {
      await new Promise<void>((resolve, reject) =>
        publicServer!.server.close((error) => (error ? reject(error) : resolve()))
      );
    }
    await ctx.close();
  });

  // Stage 1: enroll physical/authenticator MFA on loopback/private mode.
  const privateClient = new P1HttpClient(ctx.baseUrl);
  assert.equal((await privateClient.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const tokenResponse = await privateClient.request("/api/auth/tokens", {
    method: "POST",
    body: { label: "staged local native bearer", capabilities: ["knowledge:read"], dataScopes: ["team:alpha"] }
  });
  assert.equal(tokenResponse.status, 201, tokenResponse.text);
  const readToken = tokenResponse.json.token as string;
  const begin = await privateClient.request("/api/auth/mfa/totp/begin", {
    method: "POST",
    body: { password: TEST_OWNER_PASSWORD }
  });
  assert.equal(begin.status, 200, begin.text);
  const secret = begin.json.secret as string;
  const confirm = await privateClient.request("/api/auth/mfa/totp/confirm", {
    method: "POST",
    body: { code: totpCode(secret, ctx.clock.clock().getTime()) }
  });
  assert.equal(confirm.status, 200, confirm.text);
  const recoveryCodes = confirm.json.recoveryCodes as string[];

  // Stage 2: stop the private listener and expose the same data/auth through
  // the explicit public HTTPS origin/trusted-proxy configuration.
  await ctx.closeServer();
  publicServer = await startP1HttpServer(ctx.service, {
    mode: "production",
    auth: ctx.auth,
    fns: ctx.sync,
    host: "127.0.0.1",
    port: 0,
    publicOrigin: "https://wiki.example.test",
    trustedProxies: "127.0.0.1/32",
    allowedHosts: ["wiki.example.test", "127.0.0.1"],
    allowedOrigins: ["https://wiki.example.test", "http://127.0.0.1"],
    secureCookies: true
  });
  const base = publicServer.url;

  const login = await rawHttpRequest(base, "/api/auth/login", {
    method: "POST",
    headers: edgeHeaders({ "content-type": "application/json" }),
    body: JSON.stringify({ username: "owner", password: TEST_OWNER_PASSWORD })
  });
  assert.equal(login.status, 200, login.text);
  assert.equal(JSON.parse(login.text).mfaRequired, true);
  const loginSetCookies = Array.isArray(login.headers["set-cookie"])
    ? login.headers["set-cookie"]!
    : login.headers["set-cookie"]
      ? [login.headers["set-cookie"]!]
      : [];
  const mfaCookie = cookieFromSetCookie(loginSetCookies, "__Host-callerwiki_mfa");
  assert.match(mfaCookie, /^__Host-callerwiki_mfa=/);
  assert.equal(loginSetCookies.some((value) => value.includes("Secure") && value.includes("HttpOnly")), true);

  const verify = await rawHttpRequest(base, "/api/auth/mfa/verify", {
    method: "POST",
    headers: edgeHeaders({
      "content-type": "application/json",
      cookie: mfaCookie
    }),
    body: JSON.stringify({ recoveryCode: recoveryCodes[0] })
  });
  assert.equal(verify.status, 200, verify.text);
  const verifySetCookies = Array.isArray(verify.headers["set-cookie"])
    ? verify.headers["set-cookie"]!
    : verify.headers["set-cookie"]
      ? [verify.headers["set-cookie"]!]
      : [];
  const sessionCookie = cookieFromSetCookie(verifySetCookies, "__Host-callerwiki_session");
  assert.match(sessionCookie, /^__Host-callerwiki_session=/);
  assert.equal(verifySetCookies.some((value) => value.includes("Secure") && value.includes("HttpOnly")), true);

  const me = await rawHttpRequest(base, "/api/me", {
    headers: edgeHeaders({ cookie: sessionCookie })
  });
  assert.equal(me.status, 200, me.text);
  const meJson = JSON.parse(me.text);
  assert.equal(meJson.user?.username ?? meJson.username, "owner");

  // The narrow local/native Bearer token issued before the staged switch is
  // still authenticated over public MCP after the session/MFA change.
  const tools = await rawHttpRequest(base, "/mcp", {
    method: "POST",
    headers: edgeHeaders({
      authorization: `Bearer ${readToken}`,
      "content-type": "application/json",
      accept: "application/json",
      "mcp-protocol-version": "2026-07-28"
    }),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
  });
  assert.equal(tools.status, 200, tools.text);
  const toolsJson = JSON.parse(tools.text);
  assert.ok(toolsJson.result.tools.some((tool: any) => tool.name === "search_knowledge"));
  assert.ok(await ctx.auth.authenticateBearer(readToken));
});

test("P4 password UI: account settings exposes password rotation and safe re-login state clearing", () => {
  const source = fs.readFileSync(new URL("../assets/app.js", import.meta.url), "utf8");
  assert.match(source, /id="password-section"/);
  assert.match(source, /\/api\/auth\/password\/change/);
  assert.match(source, /passwordSectionHtml\(\)/);
  assert.match(source, /state\.session = null;/);
  assert.match(source, /showLogin\("密码已修改/);
});
