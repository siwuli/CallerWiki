import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { AuthService } from "../src/auth.ts";
import { createReadlineCollector, runCli } from "../src/cli.ts";
import { createMfaKeyMaterial, totpCode } from "../src/mfa.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import { createTestContext } from "./helpers.ts";
import { TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";

test("P4 CLI MFA: auth-token 需要真实第二因素，auth-mfa-reset 验证密码后本地恢复并撤销会话", async (t) => {
  const ctx = await createTestContext();
  t.after(() => ctx.cleanup());
  const mfaKey = createMfaKeyMaterial(randomBytes(32));
  const auth = new AuthService(ctx.adapter, { clock: ctx.clock.clock, mfaKey });
  await auth.bootstrapOwner({
    username: "owner",
    displayName: "合成 CLI MFA Owner",
    password: TEST_OWNER_PASSWORD,
    dataScopes: ["team:alpha"]
  });
  const login = await auth.login("owner", TEST_OWNER_PASSWORD, "p4-cli-setup");
  assert.equal(login.mfaRequired, false);
  const begin = await auth.beginTotpEnrollment(login.context, TEST_OWNER_PASSWORD, "p4-cli-setup");
  const confirm = await auth.confirmTotpEnrollment(
    login.context,
    totpCode(begin.secret, ctx.clock.clock().getTime()),
    "p4-cli-setup"
  );
  assert.equal(confirm.enabled, true);

  const env: Record<string, string | undefined> = {
    CALLERWIKI_BOOTSTRAP_PASSWORD: TEST_OWNER_PASSWORD,
    CALLERWIKI_AUTH_PASSWORD: TEST_OWNER_PASSWORD,
    CALLERWIKI_MFA_KEY: mfaKey.key.toString("hex")
  };
  async function run(args: string[], runEnv: Record<string, string | undefined> = env) {
    const collector = createReadlineCollector();
    const code = await runCli(args, collector.io, runEnv);
    return { code, out: collector.output(), err: collector.errors() };
  }
  const tokenArgs = [
    "auth-token",
    "--data",
    ctx.dataDir,
    "--username",
    "owner",
    "--label",
    "MFA CLI 只读",
    "--capabilities",
    "knowledge:read",
    "--scopes",
    "team:alpha"
  ];

  const noFactor = await run(tokenArgs);
  assert.equal(noFactor.code, 1);
  assert.match(noFactor.err, /MFA_REQUIRED/);
  assert.equal(noFactor.out, "");
  assert.equal(noFactor.err.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(noFactor.err.includes(begin.secret), false);

  const noKey = await run(tokenArgs, {
    CALLERWIKI_BOOTSTRAP_PASSWORD: TEST_OWNER_PASSWORD,
    CALLERWIKI_AUTH_PASSWORD: TEST_OWNER_PASSWORD,
    CALLERWIKI_AUTH_TOTP: totpCode(begin.secret, Date.now())
  });
  assert.equal(noKey.code, 1);
  assert.match(noKey.err, /MFA_NOT_CONFIGURED/);
  assert.equal(noKey.err.includes(TEST_OWNER_PASSWORD), false);

  const totpNow = totpCode(begin.secret, Date.now());
  const issued = await run(tokenArgs, { ...env, CALLERWIKI_AUTH_TOTP: totpNow });
  assert.equal(issued.code, 0, issued.err);
  const tokenPayload = JSON.parse(issued.out);
  assert.match(tokenPayload.token, /^callerwiki_pat_/);
  assert.equal(issued.out.includes(begin.secret), false);
  assert.equal(issued.out.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(issued.out.includes(totpNow), false);
  const bearer = await auth.authenticateBearer(tokenPayload.token);
  assert.ok(bearer);

  const wrongReset = await run(["auth-mfa-reset", "--data", ctx.dataDir, "--username", "owner"], {
    ...env,
    CALLERWIKI_AUTH_PASSWORD: "synthetic-wrong-password"
  });
  assert.equal(wrongReset.code, 1);
  assert.match(wrongReset.err, /AUTH_INVALID_CREDENTIALS/);
  const stillMfa = await auth.login("owner", TEST_OWNER_PASSWORD, "p4-cli-still-mfa");
  assert.equal(stillMfa.mfaRequired, true);

  const reset = await run(["auth-mfa-reset", "--data", ctx.dataDir, "--username", "owner"]);
  assert.equal(reset.code, 0, reset.err);
  const resetPayload = JSON.parse(reset.out);
  assert.equal(resetPayload.username, "owner");
  assert.equal(resetPayload.mfaEnabled, false);
  assert.equal(reset.out.includes(TEST_OWNER_PASSWORD), false);
  assert.equal(reset.out.includes(begin.secret), false);

  const afterReset = await auth.login("owner", TEST_OWNER_PASSWORD, "p4-cli-after-reset");
  assert.equal(afterReset.mfaRequired, false);
  assert.ok(afterReset.sessionToken);
  // API tokens created before MFA enrollment/reset still authenticate independently.
  assert.ok(await new AuthService(ctx.adapter).authenticateBearer(tokenPayload.token));
  const adapter = new FileStorageAdapter(ctx.dataDir);
  const users = await adapter.listRecords<any>("users");
  assert.equal(JSON.stringify(users).includes(begin.secret), false);
  assert.equal(JSON.stringify(users).includes(TEST_OWNER_PASSWORD), false);
});
