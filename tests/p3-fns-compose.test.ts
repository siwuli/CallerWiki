import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderFnsConfig } from "../integration/fns/render-config-core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relative: string): string {
  return fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/\r\n/g, "\n");
}

function withoutComments(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
}

test("P3 FNS 生产叠加层：固定版本、非 root、只读根、私有内部网络、回环发布、无默认凭据", () => {
  const compose = withoutComments(read("deploy/compose.fns.yaml"));
  assert.equal(/^name: callerwiki$/m.test(compose), true);
  assert.match(compose, /^  fns:\s*$/m);
  assert.match(compose, /image: haierkeys\/fast-note-sync-service:3\.7\.2/);
  assert.equal(compose.includes(":latest"), false);
  assert.match(compose, /user: "10001:10001"/);
  assert.match(compose, /read_only: true/);
  assert.match(compose, /cap_drop:\s*\n\s*- ALL/);
  assert.match(compose, /no-new-privileges:true/);
  assert.match(compose, /pids_limit: 256/);
  assert.match(compose, /LOG_CONSOLE_FILE_ENABLED: "false"/);

  assert.match(compose, /host_ip: "127\.0\.0\.1"/);
  assert.match(compose, /target: 9000/);
  assert.match(compose, /published: "\$\{FNS_PUBLISHED_PORT:-19000\}"/);
  assert.equal(/host_ip:\s*["']?(?:0\.0\.0\.0|::)/.test(compose), false);
  assert.equal(/network_mode: host/.test(compose), false);
  assert.match(compose, /source: \$\{FNS_CONFIG_DIR:-\.\/fns\/config\}/);
  assert.match(compose, /source: \$\{FNS_DATA_DIR:-\.\/fns\/storage\}/);
  assert.match(compose, /target: \/fast-note-sync\/config/);
  assert.match(compose, /target: \/fast-note-sync\/storage/);
  assert.match(compose, /http:\/\/127\.0\.0\.1:9000\/api\/health/);
  assert.match(compose, /"status"\[\[:space:\]\]\*:\[\[:space:\]\]\*"healthy"/);

  assert.match(compose, /CALLERWIKI_FNS_URL: http:\/\/fns:9000/);
  assert.match(compose, /depends_on:\s*\n\s*fns:\s*\n\s*condition: service_healthy/);
  assert.match(compose, /internal: true/);
  assert.match(compose, /- callerwiki-fns/);
  assert.equal(/^\s*CALLERWIKI_FNS_TOKEN\s*:/m.test(compose), false);
  assert.equal(/^\s*CALLERWIKI_BOOTSTRAP_PASSWORD\s*:/m.test(compose), false);
  assert.equal(/^\s*[A-Z_]*PASSWORD\s*:/m.test(compose), false, "FNS overlay must not contain a default account password");

  const gitignore = read(".gitignore");
  for (const ignored of ["deploy/secrets/", "deploy/fns/config/", "deploy/fns/storage/", "deploy/fns/backup/"]) {
    assert.ok(gitignore.includes(ignored), `${ignored} must never be committed`);
  }
});

test("P3 FNS 配置渲染：首次引导可开启注册，生产关闭后保留随机签名密钥并以 0600 写入", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-fns-config-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const upstream = path.join(root, "upstream-config.yaml");
  const out = path.join(root, "config", "config.yaml");
  fs.writeFileSync(
    upstream,
    [
      "server:",
      '  http-port: "9000"',
      '  webgui-port: ":8080"',
      '  share-port: ":8081"',
      "  mcp-disable-localhost-protection: false",
      "  trusted-proxies: []",
      "security:",
      "  auth-token-key: fast-note-sync-Auth-Token",
      "  share-token-key: fns",
      "user:",
      "  password-login-is-enable: true",
      "  register-is-enable: true",
      "  admin-uid: 0",
      "storage:",
      "  local-fs:",
      "    is-enable: true",
      "    httpfs-is-enable: true",
      "  aliyun-oss:",
      "    is-enable: true",
      "  aws-s3:",
      "    is-enable: true",
      "  cloudflare-r2:",
      "    is-enable: true",
      "  minio:",
      "    is-enable: true",
      "  webdav:",
      "    is-enable: true",
      "git:",
      "  allowed-private-hosts: ['*']",
      "short-link:",
      '  base-url: "https://example.invalid"',
      "  api-key: public",
      "  password: public",
      "  cloaking: true",
      "cloudflare:",
      "  enabled: true",
      "oauth:",
      "  enabled: true",
      "app:",
      '  pull-source: "local"',
      "  fts-bleve-enabled: false",
      ""
    ].join("\n"),
    "utf8"
  );

  function render(registration: "enabled" | "disabled"): { text: string } {
    renderFnsConfig({ upstream, out, registration });
    return { text: fs.readFileSync(out, "utf8") };
  }

  const bootstrap = render("enabled");
  assert.match(bootstrap.text, /register-is-enable: true/);
  const authKey = /auth-token-key: "([^"]+)"/.exec(bootstrap.text)?.[1];
  const shareKey = /share-token-key: "([^"]+)"/.exec(bootstrap.text)?.[1];
  assert.ok(authKey && authKey.length >= 32);
  assert.ok(shareKey && shareKey.length >= 32);
  assert.notEqual(authKey, "fast-note-sync-Auth-Token");
  assert.notEqual(shareKey, "fns");
  assert.notEqual(authKey, shareKey);
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(out).mode & 0o777, 0o600);
  }
  assert.match(bootstrap.text, /mcp-disable-localhost-protection: false/);
  assert.match(bootstrap.text, /trusted-proxies: \[\]/);
  assert.match(bootstrap.text, /httpfs-is-enable: false/);
  assert.match(bootstrap.text, /allowed-private-hosts: \[\]/);
  assert.match(bootstrap.text, /webgui-port: ""/);
  assert.match(bootstrap.text, /share-port: ""/);

  const production = render("disabled");
  assert.match(production.text, /register-is-enable: false/);
  assert.match(production.text, /password-login-is-enable: true/);
  assert.equal(/auth-token-key: "([^"]+)"/.exec(production.text)?.[1], authKey, "signing key must survive registration disable");
  assert.equal(/share-token-key: "([^"]+)"/.exec(production.text)?.[1], shareKey);
});
