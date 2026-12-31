#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CallerWikiError } from "../src/errors.ts";
import { parseCredentialInventory } from "../src/credential-inventory.ts";

const USAGE = `CallerWiki Wiki 无秘密凭据清单校验（不连接 SSH/FNS/网络）

用法：
  node scripts/check-credential-inventory.ts --file <inventory.json> \\
    [--known-ssh-aliases <操作者提供的 SSH 配置别名，逗号分隔>]

清单只允许操作者提供的 SSH 配置别名、工作目录环境变量名以及 provider/file/env
引用；禁止 password/token/私钥/bearer 等内联值。已知别名由操作者从当前 SSH
插件传入，本工具不会读取 SSH 配置或访问任何主机。
`;

function parseFlags(args: string[]): Map<string, string> {
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (!arg.startsWith("--")) {
      throw new CallerWikiError("INVENTORY_ARGUMENT_ERROR", "无法解析参数", 422);
    }
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new CallerWikiError("INVENTORY_ARGUMENT_ERROR", `参数 ${arg} 缺少值`, 422);
    }
    flags.set(arg.slice(2), value);
    index += 1;
  }
  return flags;
}

export function runCredentialInventoryCli(
  argv: string[],
  io: { stdout: { write(text: string): unknown }; stderr: { write(text: string): unknown } }
): number {
  const args = [...argv];
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    io.stdout.write(`${USAGE}\n`);
    return 0;
  }
  try {
    const flags = parseFlags(args);
    for (const key of flags.keys()) {
      if (!["file", "known-ssh-aliases"].includes(key)) {
        throw new CallerWikiError("INVENTORY_ARGUMENT_ERROR", `未知参数 --${key}`, 422);
      }
    }
    const file = flags.get("file");
    if (!file) {
      throw new CallerWikiError("INVENTORY_ARGUMENT_ERROR", "缺少必需参数 --file", 422);
    }
    const known = flags.get("known-ssh-aliases");
    const aliases = known === undefined ? undefined : known.split(",").map((value) => value.trim()).filter(Boolean);
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
    } catch {
      throw new CallerWikiError("CREDENTIAL_INVENTORY_INVALID", "凭据清单不是可读的合法 JSON", 422);
    }
    const inventory = parseCredentialInventory(parsed, aliases ? { knownSshAliases: aliases } : {});
    io.stdout.write(`${JSON.stringify({
      valid: true,
      schemaVersion: inventory.schemaVersion,
      hosts: inventory.hosts.map((host) => ({
        id: host.id,
        role: host.role,
        sshAliasSource: host.sshAliasSource,
        referenceCount: Object.keys(host.secretRefs).length
      })),
      knownSshAliasesChecked: Boolean(aliases),
      inlineSecretsAccepted: false,
      note: "仅校验清单结构和引用；未读取任何 SSH 配置、秘密值或真实主机。"
    }, null, 2)}\n`);
    return 0;
  } catch (error) {
    if (error instanceof CallerWikiError) {
      io.stderr.write(`[callerwiki-inventory] ${error.code}: ${error.message}\n`);
    } else {
      io.stderr.write("[callerwiki-inventory] INVENTORY_IO_ERROR: 清单读取失败\n");
    }
    return 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  process.exitCode = runCredentialInventoryCli(process.argv.slice(2), { stdout: process.stdout, stderr: process.stderr });
}
