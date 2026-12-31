import fs from "node:fs";
import path from "node:path";
import { CallerWikiError, ValidationError, toErrorPayload } from "./errors.ts";
import { startHttpServer } from "./http-server.ts";
import { startP1HttpServer } from "./http-p1.ts";
import { runMcpStdio } from "./mcp.ts";
import { CALLER_ACCESS_CAPABILITIES } from "./mcp-caller.ts";
import { getDemoPrincipal } from "./principals.ts";
import { CallerWikiService } from "./service.ts";
import { FileStorageAdapter } from "./storage.ts";
import { AuthService, readBootstrapPassword } from "./auth.ts";
import { loadMfaKeyFromEnv } from "./mfa.ts";
import { redactSensitiveText, redactSensitiveValue } from "./redact.ts";
import { FnsClient, fnsConfigFromEnv, validateFnsConfig } from "./fns-client.ts";
import { FnsFixture } from "./fns-fixture.ts";
import { FnsSyncCoordinator } from "./fns-sync.ts";
import { createHybridSearchEngine } from "./retrieval.ts";
import {
  AtomicCompileCoordinator,
  AtomicStrataCompiler,
  loadAtomicCompilerConfig
} from "./atomic-compiler.ts";
import type { AppliesTo, CandidateStatus, Principal, SearchRequestMode } from "./types.ts";

export interface CliIo {
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
}

const USAGE = `CallerWiki Wiki P1 CLI（零运行时依赖，Node.js 24+）

用法：
  node src/server.ts seed --fixtures <dir> --data <dir>
  node src/server.ts compile --data <dir>
  node src/server.ts candidates --data <dir> --principal <demo-id> [--status pending]
  node src/server.ts approve --data <dir> --principal <demo-id> --id <candidate-id> [--reason <text>]
  node src/server.ts reject --data <dir> --principal <demo-id> --id <candidate-id> [--reason <text>]
  node src/server.ts withdraw --data <dir> --principal <demo-id> --item <item-id> --reason <text>
  node src/server.ts search --data <dir> --principal <demo-id> --query <text> [--appliesTo product=aurora,region=north] [--include-stale] [--top-k 20] [--search-mode auto|hybrid|bm25]
  node src/server.ts retrieval-status --data <dir> --principal <demo-id> [--appliesTo ...]
  node src/server.ts retrieval-rebuild --data <dir> --principal <demo-id> [--appliesTo ...]
  node src/server.ts get --data <dir> --principal <demo-id> --item <item-id>
  node src/server.ts related --data <dir> --principal <demo-id> --item <item-id> [--appliesTo ...] [--include-stale]
  node src/server.ts locator --data <dir> --principal <demo-id> --locator <callerwiki://source/...>
  node src/server.ts fns-sync --data <dir>       # FNS URL/vault/token 只从环境/secret file 读取
  node src/server.ts auth-bootstrap --data <dir> --username owner --scopes team:alpha,team:beta
  node src/server.ts auth-token --data <dir> --username owner --label <text> [--capabilities ...] [--scopes ...]
  node src/server.ts auth-mfa-reset --data <dir> --username owner
  node src/server.ts auth-password-rotate --data <dir> --username owner
  node src/server.ts serve --data <dir> [--mode production|demo] [--host 127.0.0.1] [--port 8787]
  node src/server.ts preview --fixtures fixtures/demo-vault --data runtime/p1-preview [--port 8788] [--reset]
  node src/server.ts mcp --data <dir> --principal <demo-id> [--p1]
  node src/server.ts mcp --data <dir> --token-env CALLERWIKI_MCP_TOKEN
  node src/server.ts compiler-status --data <dir> --principal <reviewer>
  node src/server.ts compiler-consent --data <dir> --principal <reviewer> --sources <docId@rev,...>
  node src/server.ts compiler-revoke-consent --data <dir> --principal <reviewer>
  node src/server.ts compiler-dry-run --data <dir> --principal <reviewer>
  node src/server.ts compiler-compile --data <dir> --principal <reviewer>
  node src/server.ts compiler-cancel --data <dir> --principal <reviewer>

演示身份：alpha-reader / beta-reader / gamma-reader / admin-reviewer（仅 --mode demo / preview 的 loopback 合成身份）。
生产 serve 默认 fail closed：需要已有本地 owner、FNS 权威来源与内部私有 URL；不接受 x-demo-principal。
密码/token 只从环境变量或 secret file 读取；旧 compile 命令仅用于合成确定性 mock（deterministic-mock-v1）。
真实模型编译器只在显式 CALLERWIKI_COMPILER_* 配置和当前 revision 的 reviewer 出站同意后由 compiler-compile 调用；生产 serve 不会回退到 mock。`;

function parseFlags(args: string[]): { flags: Map<string, string>; booleans: Set<string> } {
  const flags = new Map<string, string>();
  const booleans = new Set<string>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (arg === "--include-stale" || arg === "--help" || arg === "-h" || arg === "--p1" || arg === "--reset") {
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

async function openService(
  dataDir: string,
  env: Record<string, string | undefined> = {}
): Promise<CallerWikiService> {
  const adapter = new FileStorageAdapter(dataDir);
  const retrieval = createHybridSearchEngine(adapter, env);
  const service = new CallerWikiService(adapter, { retrieval });
  await service.init();
  return service;
}

function parseSearchMode(value: string | undefined): SearchRequestMode | undefined {
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  if (value === "auto" || value === "hybrid" || value === "bm25") {
    return value;
  }
  throw new ValidationError("--search-mode 只允许 auto、hybrid 或 bm25");
}

function parseTopKFlag(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new ValidationError("--top-k 必须是整数");
  }
  return parsed;
}

function csvFlag(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function openFnsCoordinator(service: CallerWikiService, env: Record<string, string | undefined>): FnsSyncCoordinator {
  const config = fnsConfigFromEnv(env);
  return new FnsSyncCoordinator(service, new FnsClient(config));
}

function openCompilerCoordinator(
  service: CallerWikiService,
  env: Record<string, string | undefined>,
  mode: "production" | "demo"
): AtomicCompileCoordinator {
  const { config, unavailableReasons } = loadAtomicCompilerConfig(env);
  const compiler = config ? new AtomicStrataCompiler(config) : null;
  return new AtomicCompileCoordinator(service, compiler, unavailableReasons, { mode });
}

function compilerSelections(raw: string): Array<{ docId: string; revision: number }> {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const at = part.lastIndexOf("@");
      const docId = at > 0 ? part.slice(0, at) : "";
      const revision = at > 0 ? Number(part.slice(at + 1)) : NaN;
      if (!docId || !Number.isInteger(revision) || revision < 1) {
        throw new ValidationError("--sources 格式应为 docId@revision,docId@revision");
      }
      return { docId, revision };
    });
}

function printJson(io: CliIo, value: unknown): void {
  io.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export async function runCli(
  argv: string[],
  io: CliIo = { stdout: process.stdout, stderr: process.stderr },
  env: Record<string, string | undefined> = process.env
): Promise<number> {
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
    if (command.startsWith("compiler-")) {
      const service = await openService(requireFlag(flags, "data"));
      const principal = requirePrincipal(flags);
      const coordinator = openCompilerCoordinator(service, env, "production");
      if (command === "compiler-status") {
        printJson(io, await coordinator.getStatus(principal));
        return 0;
      }
      if (command === "compiler-consent") {
        printJson(io, await coordinator.grantConsent(principal, compilerSelections(requireFlag(flags, "sources"))));
        return 0;
      }
      if (command === "compiler-revoke-consent") {
        printJson(io, await coordinator.revokeConsent(principal, flags.get("reason")));
        return 0;
      }
      if (command === "compiler-dry-run") {
        printJson(io, await coordinator.dryRun(principal));
        return 0;
      }
      if (command === "compiler-compile") {
        printJson(io, await coordinator.compile(principal));
        return 0;
      }
      if (command === "compiler-cancel") {
        printJson(io, await coordinator.cancelCompile(principal));
        return 0;
      }
      throw new ValidationError(`未知编译命令：${command}`);
    }
    if (command === "fns-sync") {
      const service = await openService(requireFlag(flags, "data"));
      const sync = openFnsCoordinator(service, env);
      const report = await sync.sync();
      printJson(io, report);
      return 0;
    }
    if (command === "auth-bootstrap") {
      const service = await openService(requireFlag(flags, "data"));
      const auth = new AuthService(service.adapter);
      const user = await auth.bootstrapOwner({
        username: flags.get("username") ?? "owner",
        displayName: flags.get("name") ?? "本地所有者",
        password: readBootstrapPassword(env),
        dataScopes: csvFlag(requireFlag(flags, "scopes"))
      });
      printJson(io, user);
      return 0;
    }
    if (command === "auth-token") {
      const service = await openService(requireFlag(flags, "data"));
      const auth = new AuthService(service.adapter, { mfaKey: loadMfaKeyFromEnv(env) });
      const username = requireFlag(flags, "username");
      const password = readBootstrapPassword(env, {
        valueKey: "CALLERWIKI_AUTH_PASSWORD",
        fileKey: "CALLERWIKI_AUTH_PASSWORD_FILE"
      });
      const login = await auth.login(username, password, "local-cli");
      let context;
      if (login.mfaRequired) {
        const totp = env.CALLERWIKI_AUTH_TOTP?.trim() ?? "";
        const recoveryCode = env.CALLERWIKI_AUTH_RECOVERY_CODE?.trim() ?? "";
        if (totp && recoveryCode) {
          throw new ValidationError("CALLERWIKI_AUTH_TOTP 与 CALLERWIKI_AUTH_RECOVERY_CODE 只能配置一个");
        }
        if (!totp && !recoveryCode) {
          throw new CallerWikiError("MFA_REQUIRED", "该账户已启用 MFA；请在受限环境中为 auth-token 设置 CALLERWIKI_AUTH_TOTP 或 CALLERWIKI_AUTH_RECOVERY_CODE", 401);
        }
        const verified = await auth.verifyMfaChallenge(
          login.challengeToken,
          totp ? { code: totp } : { recoveryCode },
          "local-cli"
        );
        await auth.revokeSession(verified.sessionToken);
        context = verified.context;
      } else {
        await auth.revokeSession(login.sessionToken);
        context = login.context;
      }
      const issued = await auth.issueApiToken(context, {
        label: flags.get("label") ?? "只读客户端",
        capabilities: csvFlag(flags.get("capabilities") ?? "knowledge:read"),
        dataScopes: csvFlag(requireFlag(flags, "scopes"))
      });
      printJson(io, issued);
      return 0;
    }
    if (command === "auth-mfa-reset") {
      const service = await openService(requireFlag(flags, "data"));
      const auth = new AuthService(service.adapter, { mfaKey: loadMfaKeyFromEnv(env) });
      const password = readBootstrapPassword(env, {
        valueKey: "CALLERWIKI_AUTH_PASSWORD",
        fileKey: "CALLERWIKI_AUTH_PASSWORD_FILE"
      });
      const user = await auth.resetMfaForLocalRecovery(requireFlag(flags, "username"), password);
      printJson(io, { username: user.username, mfaEnabled: user.mfaEnabled, sessionsRevoked: true });
      return 0;
    }
    if (command === "auth-password-rotate") {
      if (
        flags.has("new-password") ||
        flags.has("newPassword") ||
        flags.has("current-password") ||
        flags.has("currentPassword") ||
        flags.has("password")
      ) {
        throw new ValidationError(
          "密码不得作为 CLI 参数提供；请使用 CALLERWIKI_AUTH_PASSWORD/FILE 与 CALLERWIKI_NEW_PASSWORD/FILE"
        );
      }
      const service = await openService(requireFlag(flags, "data"));
      const auth = new AuthService(service.adapter, { mfaKey: loadMfaKeyFromEnv(env) });
      const currentPassword = readBootstrapPassword(env, {
        valueKey: "CALLERWIKI_AUTH_PASSWORD",
        fileKey: "CALLERWIKI_AUTH_PASSWORD_FILE"
      });
      const newPassword = readBootstrapPassword(env, {
        valueKey: "CALLERWIKI_NEW_PASSWORD",
        fileKey: "CALLERWIKI_NEW_PASSWORD_FILE"
      });
      const totp = env.CALLERWIKI_AUTH_TOTP?.trim() ?? "";
      const recoveryCode = env.CALLERWIKI_AUTH_RECOVERY_CODE?.trim() ?? "";
      if (totp && recoveryCode) {
        throw new ValidationError("CALLERWIKI_AUTH_TOTP 与 CALLERWIKI_AUTH_RECOVERY_CODE 只能配置一个");
      }
      const result = await auth.rotatePasswordForLocalOperator({
        username: requireFlag(flags, "username"),
        currentPassword,
        newPassword,
        ...(totp ? { code: totp } : {}),
        ...(recoveryCode ? { recoveryCode } : {})
      });
      printJson(io, result);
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
      const service = await openService(requireFlag(flags, "data"), env);
      const principal = requirePrincipal(flags);
      const topK = parseTopKFlag(flags.get("top-k"));
      const searchMode = parseSearchMode(flags.get("search-mode"));
      printJson(
        io,
        await service.searchKnowledge(principal, flags.get("query") ?? "", {
          appliesTo: parseAppliesTo(flags.get("appliesTo")),
          includeStale: booleans.has("--include-stale"),
          ...(topK !== undefined ? { topK } : {}),
          ...(searchMode !== undefined ? { searchMode } : {})
        })
      );
      return 0;
    }
    if (command === "retrieval-status") {
      const service = await openService(requireFlag(flags, "data"), env);
      const principal = requirePrincipal(flags);
      const searchMode = parseSearchMode(flags.get("search-mode"));
      printJson(
        io,
        await service.getRetrievalStatus(principal, {
          appliesTo: parseAppliesTo(flags.get("appliesTo")),
          ...(searchMode !== undefined ? { searchMode } : {})
        })
      );
      return 0;
    }
    if (command === "retrieval-rebuild") {
      const service = await openService(requireFlag(flags, "data"), env);
      const principal = requirePrincipal(flags);
      const report = await service.rebuildRetrieval(principal, {
        appliesTo: parseAppliesTo(flags.get("appliesTo"))
      });
      printJson(io, report);
      return report.rebuilt ? 0 : 1;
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
      const service = await openService(requireFlag(flags, "data"), env);
      const mode = flags.get("mode") ?? "production";
      const host = flags.get("host") ?? "127.0.0.1";
      const port = Number(flags.get("port") ?? "8787");
      if (mode === "demo") {
        const started = await startHttpServer(service, { host, port });
        io.stdout.write(`CallerWiki P0 合成演示已启动（仅回环，x-demo-principal 仅在此模式有效）：${started.url}\n`);
        return 0;
      }
      if (mode !== "production") {
        throw new ValidationError("--mode 只允许 production 或 demo");
      }
      const auth = new AuthService(service.adapter, { mfaKey: loadMfaKeyFromEnv(env) });
      const sync = openFnsCoordinator(service, env);
      // If the first sync cannot be confirmed, the service still starts with an explicit
      // error status and the previous complete snapshot; it never serves a partial page set.
      try {
        await sync.sync();
      } catch (error) {
        const safe = error instanceof CallerWikiError ? error.code : "FNS_SYNC_FAILED";
        io.stderr.write(`[callerwiki] 启动时 FNS 同步失败（${safe}），服务将以显式错误状态启动并保留上一完整快照\n`);
      }
      const started = await startP1HttpServer(service, {
        mode: "production",
        auth,
        fns: sync,
        compiler: openCompilerCoordinator(service, env, "production"),
        host,
        port,
        secureCookies: env.CALLERWIKI_SECURE_COOKIES === "1",
        allowNonLoopback: env.CALLERWIKI_ALLOW_NON_LOOPBACK === "1",
        allowedHosts: csvFlag(env.CALLERWIKI_ALLOWED_HOSTS),
        allowedOrigins: csvFlag(env.CALLERWIKI_ALLOWED_ORIGINS),
        trustedProxies: env.CALLERWIKI_TRUSTED_PROXIES,
        publicOrigin: env.CALLERWIKI_PUBLIC_ORIGIN
      });
      io.stdout.write(`CallerWiki P1 服务已启动（${mode}）：${started.url}\n`);
      return 0;
    }
    if (command === "preview") {
      const dataDir = path.resolve(requireFlag(flags, "data"));
      const cwd = path.resolve(".");
      if (dataDir === cwd || dataDir === path.parse(dataDir).root) {
        throw new ValidationError("拒绝将项目根目录或盘符根目录用作预览数据目录");
      }
      if (booleans.has("--reset")) {
        fs.rmSync(dataDir, { recursive: true, force: true });
      }
      const fixture = new FnsFixture();
      fixture.loadDirectory(requireFlag(flags, "fixtures"));
      await fixture.start();
      const service = await openService(dataDir);
      const client = new FnsClient(
        validateFnsConfig({
          baseUrl: fixture.url,
          vault: fixture.vault,
          token: fixture.token,
          pageSize: 5
        })
      );
      const sync = new FnsSyncCoordinator(service, client);
      await sync.sync();
      await service.compileCandidates();
      const admin = getDemoPrincipal("admin-reviewer");
      if (!admin) {
        throw new ValidationError("缺少内置合成 reviewer 身份");
      }
      for (const candidate of await service.listCandidates(admin, "pending")) {
        if (!candidate.quarantined) {
          await service.approveCandidate(admin, candidate.id, "合成本地预览自动通过");
        }
      }
      const host = flags.get("host") ?? "127.0.0.1";
      const port = Number(flags.get("port") ?? "8788");
      const started = await startP1HttpServer(service, {
        mode: "demo",
        fns: sync,
        host,
        port
      });
      printJson(io, {
        mode: "demo",
        synthetic: true,
        url: started.url,
        notes: fixture.notes.size,
        attachments: fixture.files.size,
        message: "仅 loopback 合成预览；页面切换身份使用 x-demo-principal，绝不是正式认证。"
      });
      return 0;
    }
    if (command === "mcp") {
      const service = await openService(requireFlag(flags, "data"), env);
      const p1 = booleans.has("--p1");
      const tokenEnv = flags.get("token-env");
      if (tokenEnv) {
        const rawToken = env[tokenEnv]?.trim() ?? "";
        if (!rawToken) {
          throw new ValidationError(`环境变量 ${tokenEnv} 中没有 API token`);
        }
        const auth = new AuthService(service.adapter);
        const context = await auth.authenticateBearer(rawToken);
        if (!context) {
          throw new CallerWikiError("UNAUTHENTICATED", "MCP token 无效、已撤销或其账户停用", 401);
        }
        const needsCallerFns = CALLER_ACCESS_CAPABILITIES.some((capability) => context.capabilities.has(capability));
        if (!context.capabilities.has("knowledge:read") && !needsCallerFns) {
          throw new CallerWikiError("FORBIDDEN", "MCP token 缺少可用的 MCP 能力（knowledge:read 或调用方作者/提案能力）", 403);
        }
        let fnsForMcp: FnsSyncCoordinator | undefined;
        if (needsCallerFns) {
          // A caller/author/reviewer stdio server is only enabled with the real
          // authoritative FNS sync; demo principals never get source write tools.
          fnsForMcp = openFnsCoordinator(service, env);
        }
        await runMcpStdio(service, context.principal, {
          p1: true,
          capabilities: context.capabilities,
          ...(fnsForMcp ? { fns: fnsForMcp } : {})
        });
      } else {
        const principal = requirePrincipal(flags);
        await runMcpStdio(service, principal, { p1 });
      }
      return 0;
    }
    io.stderr.write(`未知命令：${command}\n${USAGE}\n`);
    return 2;
  } catch (error) {
    const payload = toErrorPayload(error);
    io.stderr.write(`[callerwiki] ${payload.code}: ${redactSensitiveText(payload.message)}\n`);
    if (error instanceof CallerWikiError && error.details) {
      io.stderr.write(`${JSON.stringify(redactSensitiveValue(error.details), null, 2)}\n`);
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
