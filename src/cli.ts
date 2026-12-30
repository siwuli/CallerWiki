import { CallerWikiError, ValidationError, toErrorPayload } from "./errors.ts";
import { startHttpServer } from "./http-server.ts";
import { runMcpStdio } from "./mcp.ts";
import { getDemoPrincipal } from "./principals.ts";
import { CallerWikiService } from "./service.ts";
import { FileStorageAdapter } from "./storage.ts";
import type { AppliesTo, CandidateStatus, Principal } from "./types.ts";

export interface CliIo {
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
}

const USAGE = `CallerWiki Wiki P0 CLI（零运行时依赖，Node.js 24+）

用法：
  node src/server.ts seed --fixtures <dir> --data <dir>
  node src/server.ts compile --data <dir>
  node src/server.ts candidates --data <dir> --principal <demo-id> [--status pending]
  node src/server.ts approve --data <dir> --principal <demo-id> --id <candidate-id> [--reason <text>]
  node src/server.ts reject --data <dir> --principal <demo-id> --id <candidate-id> [--reason <text>]
  node src/server.ts withdraw --data <dir> --principal <demo-id> --item <item-id> --reason <text>
  node src/server.ts search --data <dir> --principal <demo-id> --query <text> [--appliesTo product=aurora,region=north] [--include-stale]
  node src/server.ts get --data <dir> --principal <demo-id> --item <item-id>
  node src/server.ts related --data <dir> --principal <demo-id> --item <item-id> [--appliesTo ...] [--include-stale]
  node src/server.ts locator --data <dir> --principal <demo-id> --locator <callerwiki://source/...>
  node src/server.ts serve --data <dir> [--host 127.0.0.1] [--port 8787]
  node src/server.ts mcp --data <dir> --principal <demo-id>

演示身份：alpha-reader / beta-reader / gamma-reader / admin-reviewer。
注意：P0 演示身份不是生产认证；编译引擎是确定性 mock，不调用任何模型。`;

function parseFlags(args: string[]): { flags: Map<string, string>; booleans: Set<string> } {
  const flags = new Map<string, string>();
  const booleans = new Set<string>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (arg === "--include-stale" || arg === "--help" || arg === "-h") {
      booleans.add(arg);
      continue;
    }
    if (!arg.startsWith("--")) {
      throw new ValidationError(`无法解析参数：${arg}`);
    }
    const name = arg.slice(2);
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new ValidationError(`参数 --${name} 缺少值`);
    }
    flags.set(name, value);
    index += 1;
  }
  return { flags, booleans };
}

function requireFlag(flags: Map<string, string>, name: string): string {
  const value = flags.get(name);
  if (value === undefined || value === "") {
    throw new ValidationError(`缺少必需参数 --${name}`);
  }
  return value;
}

function parseAppliesTo(value: string | undefined): AppliesTo | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  const result: AppliesTo = {};
  const trimmed = value.trim();
  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new ValidationError("--appliesTo 的 JSON 无效");
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ValidationError("--appliesTo 必须是对象");
    }
    for (const [key, item] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof item !== "string") {
        throw new ValidationError("--appliesTo 的值必须为字符串");
      }
      result[key] = item;
    }
    return Object.keys(result).length === 0 ? undefined : result;
  }
  for (const part of trimmed.split(",")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      throw new ValidationError("--appliesTo 格式应为 key=value,key2=value2");
    }
    result[part.slice(0, separator).trim()] = part.slice(separator + 1).trim();
  }
  return result;
}

function requirePrincipal(flags: Map<string, string>): Principal {
  const id = requireFlag(flags, "principal");
  const principal = getDemoPrincipal(id);
  if (!principal) {
    throw new ValidationError(`未知演示身份：${id}`);
  }
  return principal;
}

async function openService(dataDir: string): Promise<CallerWikiService> {
  const adapter = new FileStorageAdapter(dataDir);
  const service = new CallerWikiService(adapter);
  await service.init();
  return service;
}

function printJson(io: CliIo, value: unknown): void {
  io.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export async function runCli(argv: string[], io: CliIo = { stdout: process.stdout, stderr: process.stderr }): Promise<number> {
  try {
    const args = [...argv];
    const command = args.shift();
    if (!command || command === "--help" || command === "-h" || command === "help") {
      io.stdout.write(`${USAGE}\n`);
      return 0;
    }
    const { flags, booleans } = parseFlags(args);
    if (booleans.has("--help") || booleans.has("-h")) {
      io.stdout.write(`${USAGE}\n`);
      return 0;
    }
    if (command === "seed") {
      const service = await openService(requireFlag(flags, "data"));
      printJson(io, await service.seedFromDirectory(requireFlag(flags, "fixtures")));
      return 0;
    }
    if (command === "compile") {
      const service = await openService(requireFlag(flags, "data"));
      printJson(io, await service.compileCandidates());
      return 0;
    }
    if (command === "candidates") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      const status = flags.get("status") as CandidateStatus | undefined;
      printJson(io, await service.listCandidates(principal, status));
      return 0;
    }
    if (command === "approve" || command === "reject") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      const candidateId = requireFlag(flags, "id");
      const reason = flags.get("reason");
      printJson(
        io,
        command === "approve"
          ? await service.approveCandidate(principal, candidateId, reason)
          : await service.rejectCandidate(principal, candidateId, reason)
      );
      return 0;
    }
    if (command === "withdraw") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      printJson(io, await service.withdrawItem(principal, requireFlag(flags, "item"), requireFlag(flags, "reason")));
      return 0;
    }
    if (command === "search") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      printJson(
        io,
        await service.searchKnowledge(principal, flags.get("query") ?? "", {
          appliesTo: parseAppliesTo(flags.get("appliesTo")),
          includeStale: booleans.has("--include-stale")
        })
      );
      return 0;
    }
    if (command === "get") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      printJson(io, await service.getItem(principal, requireFlag(flags, "item")));
      return 0;
    }
    if (command === "related") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      printJson(
        io,
        await service.getRelated(principal, requireFlag(flags, "item"), {
          appliesTo: parseAppliesTo(flags.get("appliesTo")),
          includeStale: booleans.has("--include-stale")
        })
      );
      return 0;
    }
    if (command === "locator") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      printJson(io, await service.resolveSourceLocator(principal, requireFlag(flags, "locator")));
      return 0;
    }
    if (command === "serve") {
      const service = await openService(requireFlag(flags, "data"));
      const host = flags.get("host") ?? "127.0.0.1";
      const port = Number(flags.get("port") ?? "8787");
      const started = await startHttpServer(service, { host, port });
      io.stdout.write(`CallerWiki P0 服务已启动（仅回环）：${started.url}\n`);
      return 0;
    }
    if (command === "mcp") {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      await runMcpStdio(service, principal);
      return 0;
    }
    io.stderr.write(`未知命令：${command}\n${USAGE}\n`);
    return 2;
  } catch (error) {
    const payload = toErrorPayload(error);
    io.stderr.write(`[callerwiki] ${payload.code}: ${payload.message}\n`);
    if (error instanceof CallerWikiError && error.details) {
      io.stderr.write(`${JSON.stringify(error.details, null, 2)}\n`);
    }
    return 1;
  }
}

export function createReadlineCollector(): { io: CliIo; output: () => string; errors: () => string } {
  let out = "";
  let err = "";
  return {
    io: {
      stdout: { write: (text: string) => (out += text) },
      stderr: { write: (text: string) => (err += text) }
    },
    output: () => out,
    errors: () => err
  };
}
