import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

test("混合检索 Compose overlay：独立 embedding secret、默认授权关闭、无内联 key 或端口改动", () => {
  const base = withoutComments(read("deploy/compose.yaml"));
  const overlay = withoutComments(read("deploy/compose.embeddings.yaml"));
  assert.match(overlay, /^name: callerwiki$/m);
  assert.match(overlay, /^  callerwiki:\s*$/m);
  assert.match(overlay, /CALLERWIKI_EMBEDDING_BASE_URL: \$\{CALLERWIKI_EMBEDDING_BASE_URL:\?/);
  assert.match(overlay, /CALLERWIKI_EMBEDDING_MODEL: \$\{CALLERWIKI_EMBEDDING_MODEL:\?/);
  assert.match(overlay, /CALLERWIKI_EMBEDDING_DIMENSIONS: \$\{CALLERWIKI_EMBEDDING_DIMENSIONS:\?/);
  assert.match(overlay, /CALLERWIKI_EMBEDDING_API_KEY_FILE: \/run\/secrets\/embedding_api_key/);
  assert.match(overlay, /CALLERWIKI_EMBEDDING_EGRESS_ENABLED: \$\{CALLERWIKI_EMBEDDING_EGRESS_ENABLED:-0\}/);
  assert.match(
    overlay,
    /CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE: \$\{CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE:-0\}/
  );
  assert.match(overlay, /CALLERWIKI_EMBEDDING_ALLOW_QUERY: \$\{CALLERWIKI_EMBEDDING_ALLOW_QUERY:-0\}/);
  assert.match(
    overlay,
    /- source: embedding_api_key\s*\n\s*target: embedding_api_key\s*\n\s*uid: "10001"\s*\n\s*gid: "10001"\s*\n\s*mode: 0400/
  );
  assert.match(overlay, /^secrets:\s*\n\s*embedding_api_key:\s*\n\s*file: \$\{CALLERWIKI_SECRETS_DIR:-\.\/secrets\}\/embedding_api_key/m);
  assert.equal(/^\s*CALLERWIKI_EMBEDDING_API_KEY\s*:/m.test(overlay), false, "embedding key must never be an inline env value");
  assert.equal(/host_ip|ports:|network_mode: host/.test(overlay), false, "overlay must not alter port publication or networking");
  assert.equal(base.includes("embedding_api_key"), false, "default caller deployment must not mount the optional secret");
  assert.equal(base.includes("CALLERWIKI_EMBEDDING_"), false);
});

test("混合检索示例与文档：仅保留占位配置，默认关闭远程出站并说明独立授权", () => {
  for (const relative of [".env.example", "deploy/.env.example"]) {
    const text = read(relative);
    assert.equal(/^\s*CALLERWIKI_EMBEDDING_API_KEY\s*[:=]/m.test(text), false, `${relative} must not have an inline key assignment`);
    assert.match(text, /CALLERWIKI_EMBEDDING_API_KEY_FILE=/);
    assert.match(text, /CALLERWIKI_EMBEDDING_EGRESS_ENABLED=0/);
    assert.match(text, /CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE=0/);
    assert.match(text, /CALLERWIKI_EMBEDDING_ALLOW_QUERY=0/);
    assert.match(text, /<approved-openai-compatible-origin>/);
    assert.match(text, /<approved-embedding-model>/);
  }
  const deployEnv = read("deploy/.env.example");
  assert.match(deployEnv, /embedding_api_key/);
  const doc = read("docs/hybrid-retrieval.md");
  assert.match(doc, /BM25/);
  assert.match(doc, /AES-256-GCM/);
  assert.match(doc, /compose\.embeddings\.yaml/);
  assert.match(doc, /CALLERWIKI_EMBEDDING_EGRESS_ENABLED/);
  assert.match(doc, /CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE/);
  assert.match(doc, /CALLERWIKI_EMBEDDING_ALLOW_QUERY/);
  assert.match(doc, /本地/);
  assert.equal(/\bsk-[A-Za-z0-9_-]{12,}\b/.test(doc), false, "docs must not contain a credential-shaped key");
});

test("公开文档：README 与新增指南使用简体中文并链接混合检索说明", () => {
  const readme = read("README.md");
  const hybrid = read("docs/hybrid-retrieval.md");
  const uiStyle = read("docs/ui-copy-style.md");
  assert.match(readme, /当前能力/);
  assert.match(readme, /安全模型/);
  assert.match(readme, /\[混合检索指南\]\(docs\/hybrid-retrieval\.md\)/);
  assert.match(hybrid, /^# 混合检索/m);
  assert.match(uiStyle, /^# CallerWiki 界面文案与密度规则/m);
});
