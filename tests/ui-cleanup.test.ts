import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const appJs = fs.readFileSync(new URL("../assets/app.js", import.meta.url), "utf8");
const appCss = fs.readFileSync(new URL("../assets/app.css", import.meta.url), "utf8");
const styleDoc = fs.readFileSync(new URL("../docs/ui-copy-style.md", import.meta.url), "utf8");

test("UI copy hygiene: no static helper-caption patterns or verbose page subtitles", () => {
  assert.doesNotMatch(appJs, /class="[^"]*\bhint\b/);
  assert.doesNotMatch(appJs, /class="[^"]*context-note\b/);
  assert.doesNotMatch(appCss, /(^|\n)\.hint\b|\.context-note\b|\.login-foot\b|\.field small\b/);
  for (const removed of [
    "首次引导",
    "auth-bootstrap",
    "人读文档",
    "按路径分组",
    "显式包含 stale / source-missing",
    "当前为本地合成 demo",
    "请立刻保存这些独立恢复码",
    "本地 owner 管理人类账户",
    "来源同步、编译候选、人工审核与撤回都在这里完成",
    "这里把需要你关注的审核待办",
    "从左侧目录进入阅读",
    "确定性中文短词/别名"
  ]) {
    assert.equal(appJs.includes(removed), false, `removed helper copy returned: ${removed}`);
  }
});

test("UI safety copy: critical warnings, destructive confirmations and permissions remain", () => {
  for (const required of [
    "仅显示一次，请立即保存。",
    "每个恢复码仅可使用一次",
    "auth-mfa-reset",
    "无法使用验证器？",
    "MFA 与恢复码",
    "密码要求与会话",
    "删除并立即撤回",
    "撤销后该 token 立即失效。",
    "保存冲突，未覆盖远端。",
    "草稿已保留。",
    "历史快照",
    "仅发送已勾选的来源 revision；敏感或疑似提示注入来源不会发送。",
    "服务器编译器未启用",
    "调用方模型仍可用，无需服务器模型或 API key",
    "当前身份缺少 <code>review:write</code> 权限"
  ]) {
    assert.ok(appJs.includes(required), `critical UI copy missing: ${required}`);
  }
  for (const required of [
    'id="login-form"',
    'id="mfa-login-form"',
    'id="password-section"',
    'id="password-factor-field"',
    'id="mfa-section"',
    'id="caller-model-available-status"',
    "data-candidate-approve",
    "data-candidate-reject",
    "data-revoke-token",
    'id="delete-doc-btn"',
    'id="confirm-ok"',
    "/api/auth/login",
    "/api/auth/password/change",
    "/api/auth/mfa/verify",
    "/api/candidates/",
    "/api/compiler/consent",
    "/api/fns/sync"
  ]) {
    assert.ok(appJs.includes(required), `UI/auth/MCP control missing: ${required}`);
  }
});

test("UI style rules: responsive breakpoints, help disclosure and wrapping guards remain documented", () => {
  assert.match(appCss, /@media \(max-width: 420px\)/);
  assert.match(appCss, /@media \(max-width: 760px\)/);
  assert.match(appCss, /@media \(max-width: 980px\)/);
  assert.match(appCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(appCss, /\.help-details\s*\{/);
  assert.match(appCss, /\.empty-state \.button\s*\{/);
  assert.match(appCss, /\.caller-workflow-steps li\s*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.ok(styleDoc.includes("禁止的写法"));
  assert.ok(styleDoc.includes("推荐模式"));
  assert.ok(styleDoc.includes("必须保留"));
  assert.ok(styleDoc.includes("本地验证"));
});

test("UI navigation: documents and AI knowledge are direct, distinct destinations with one new-document entry", () => {
  const mobileNav = appJs.match(/<nav class="mobile-bottom"[\s\S]*?<\/nav>/)?.[0] ?? "";
  const labels = [...mobileNav.matchAll(/<span>([^<]+)<\/span>/g)].map((match) => match[1]);
  assert.deepEqual(labels, ["文档", "搜索", "AI知识", "图谱"]);
  assert.match(mobileNav, /data-nav="ai" href="#\/ai"/);
  assert.match(mobileNav, /data-nav="graph" href="#\/graph"/);
  assert.match(appJs, /<a class="side-link" data-nav="library" href="#\/library"><span>⌂ 文档<\/span>/);
  assert.match(appJs, /<a class="side-link" data-nav="ai" href="#\/ai"><span>✦ AI知识<\/span><\/a>/);
  const primaryNav = appJs.match(/<nav class="primary-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.match(primaryNav, /data-nav="library"[\s\S]*data-nav="ai"[\s\S]*data-nav="graph"/);
  assert.match(appJs, /<div class="sidebar-scroll" id="sidebar-scroll">/);
  assert.doesNotMatch(primaryNav, /id="sidebar-tree"/);
  assert.match(appCss, /\.sidebar\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(appCss, /\.primary-nav\s*\{[^}]*flex:\s*0 0 auto/s);
  assert.match(appCss, /\.sidebar-scroll\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(appCss, /\.mobile-bottom\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
  assert.equal(appJs.includes('id="library-new-doc"'), false);
  assert.equal((appJs.match(/id="new-doc-btn"/g) ?? []).length, 1);
  assert.match(appJs, /id="new-doc-btn" title="新建文档" aria-label="新建文档"/);
  assert.match(appJs, /setAttribute\("aria-current", "page"\)/);
});
