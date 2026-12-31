import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadAtomicCompilerConfig } from "../src/atomic-compiler.ts";
import { P2_FIXTURE_ROOT, P2_RUNTIME_CLI_PATH, P2_RUNTIME_SKIP } from "./p2-helpers.ts";

test("P2b 模型端点安全：公网 HTTP 拒绝，HTTPS 与回环/私有 HTTP 才允许，provider 仅白名单", { skip: P2_RUNTIME_SKIP }, () => {
  fs.mkdirSync(P2_FIXTURE_ROOT, { recursive: true });
  const root = fs.mkdtempSync(path.join(P2_FIXTURE_ROOT, "p2b-config-"));
  const keyFile = path.join(root, "provider-key.txt");
  fs.writeFileSync(keyFile, "synthetic-config-test-key-not-real\n", { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(keyFile, 0o600);
  } catch {
    // Windows does not expose POSIX modes; tests still use an explicitly synthetic key.
  }
  const baseEnv: Record<string, string> = {
    CALLERWIKI_COMPILER_PROVIDER: "anthropic",
    CALLERWIKI_COMPILER_MODEL: "mock-local",
    CALLERWIKI_COMPILER_BASE_URL: "http://provider.example.com",
    CALLERWIKI_COMPILER_API_KEY_FILE: keyFile,
    CALLERWIKI_COMPILER_WORK_DIR: path.join(root, "work"),
    CALLERWIKI_COMPILER_CLI_PATH: P2_RUNTIME_CLI_PATH
  };
  try {
    const publicHttp = loadAtomicCompilerConfig(baseEnv);
    assert.equal(publicHttp.config, null);
    assert.equal(publicHttp.unavailableReasons.includes("compiler_base_url_requires_https"), true);

    const publicHttps = loadAtomicCompilerConfig({ ...baseEnv, CALLERWIKI_COMPILER_BASE_URL: "https://provider.example.com/v1" });
    assert.ok(publicHttps.config, publicHttps.unavailableReasons.join(","));
    assert.equal(publicHttps.config?.baseUrl, "https://provider.example.com/v1");

    const loopbackHttp = loadAtomicCompilerConfig({ ...baseEnv, CALLERWIKI_COMPILER_BASE_URL: "http://127.0.0.1:9999" });
    assert.ok(loopbackHttp.config, loopbackHttp.unavailableReasons.join(","));
    const privateHttp = loadAtomicCompilerConfig({ ...baseEnv, CALLERWIKI_COMPILER_BASE_URL: "http://compiler-host:9999" });
    assert.ok(privateHttp.config, privateHttp.unavailableReasons.join(","));

    const unknownProvider = loadAtomicCompilerConfig({ ...baseEnv, CALLERWIKI_COMPILER_PROVIDER: "some-other-provider" });
    assert.equal(unknownProvider.config, null);
    assert.equal(unknownProvider.unavailableReasons.includes("compiler_provider_not_allowed"), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

