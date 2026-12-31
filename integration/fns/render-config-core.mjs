import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

// Renders a pinned upstream 3.7.2 config to an explicit local path.
// The output can contain random signing keys; POSIX mode is always 0600.
function extractExistingKey(text, key) {
  const pattern = new RegExp(`^\\s*${key}:\\s*(.+?)\\s*$`, "m");
  const match = pattern.exec(text);
  if (!match) {
    return null;
  }
  const value = match[1].trim();
  if (value === "" || value === '""' || value === "''") {
    return null;
  }
  let unquoted = value;
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    unquoted = value.slice(1, -1);
  }
  // Never keep upstream's public placeholder values as production keys.
  if (["fast-note-sync-Auth-Token", "fns"].includes(unquoted)) {
    return null;
  }
  return value;
}

export function renderFnsConfig(input) {
  const upstream = path.resolve(input.upstream ?? "");
  const out = path.resolve(input.out ?? "");
  const registration = input.registration ?? "enabled";
  if (!input.upstream || !input.out) {
    throw new Error("用法：node render-config.mjs --upstream <3.7.2 config.yaml> --out <path/to/config.yaml> --registration enabled|disabled");
  }
  if (!["enabled", "disabled"].includes(registration)) {
    throw new Error("--registration 只能是 enabled 或 disabled");
  }
  if (!fs.existsSync(upstream)) {
    throw new Error(`找不到上游固定版本配置：${upstream}；see integration/fns/README.md for obtaining the upstream 3.7.2 source`);
  }
  const source = fs.readFileSync(upstream, "utf8");
  const existingOut = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
  const authKey = extractExistingKey(existingOut, "auth-token-key") ?? `"${randomBytes(32).toString("base64")}"`;
  const shareKey = extractExistingKey(existingOut, "share-token-key") ?? `"${randomBytes(32).toString("base64")}"`;

  const replacements = {
    "server.http-port": '":9000"',
    "server.webgui-port": '""',
    "server.share-port": '""',
    "server.mcp-disable-localhost-protection": "false",
    "server.trusted-proxies": "[]",
    "security.auth-token-key": authKey,
    "security.share-token-key": shareKey,
    "user.password-login-is-enable": "true",
    "user.register-is-enable": registration === "enabled" ? "true" : "false",
    "user.admin-uid": "1",
    "storage.local-fs.is-enable": "false",
    "storage.local-fs.httpfs-is-enable": "false",
    "storage.aliyun-oss.is-enable": "false",
    "storage.aws-s3.is-enable": "false",
    "storage.cloudflare-r2.is-enable": "false",
    "storage.minio.is-enable": "false",
    "storage.webdav.is-enable": "false",
    "git.allowed-private-hosts": "[]",
    "short-link.base-url": '"http://127.0.0.1:9/disabled"',
    "short-link.api-key": '""',
    "short-link.password": '""',
    "short-link.cloaking": "false",
    "cloudflare.enabled": "false",
    "oauth.enabled": "false",
    "app.pull-source": '"github"',
    "app.fts-bleve-enabled": "true"
  };

  const stack = [];
  const seen = new Set();
  const output = [];
  for (const line of source.split(/\r?\n/)) {
    const match = /^(\s*)([A-Za-z0-9_-]+):(.*)$/.exec(line);
    if (!match) {
      output.push(line);
      continue;
    }
    const indentText = match[1];
    const key = match[2];
    const rest = match[3] ?? "";
    const indent = indentText.length;
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }
    const fullPath = [...stack.map((entry) => entry.key), key].join(".");
    if (Object.prototype.hasOwnProperty.call(replacements, fullPath)) {
      seen.add(fullPath);
      output.push(`${indentText}${key}: ${replacements[fullPath]}`);
    } else {
      output.push(line);
    }
    if (rest.trim() === "") {
      stack.push({ indent, key });
    }
  }
  const missing = Object.keys(replacements).filter((key) => !seen.has(key));
  if (missing.length > 0) {
    throw new Error(`上游配置缺少预期字段（拒绝静默生成不完整配置）：${missing.join(", ")}`);
  }
  fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
  fs.writeFileSync(out, `${output.join("\n").replace(/\n*$/, "")}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(out, 0o600);
  } catch {
    // POSIX-only hardening; Windows deployments rely on NTFS ACLs.
  }
  return {
    rendered: true,
    out,
    registration,
    keys: existingOut ? "reused-existing-local-keys" : "generated-local-ephemeral-keys",
    note: "密钥只写入已忽略的配置目录，不打印、不进入仓库"
  };
}
