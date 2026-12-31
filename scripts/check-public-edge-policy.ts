import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export interface PublicEdgePolicyResult {
  ok: boolean;
  checks: string[];
  errors: string[];
}

function read(rootDir: string, relative: string): string {
  return fs.readFileSync(path.join(rootDir, relative), "utf8").replace(/\r\n/g, "\n");
}

function withoutComments(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trimStart();
      if (trimmed.startsWith("#")) return "";
      // The templates only use # for whole-line comments; keep inline text so
      // a stray value cannot hide behind a comment-like suffix.
      return line;
    })
    .join("\n");
}

function parseNamedMatchers(caddy: string): Map<string, { method: string | null; paths: string[] }> {
  const result = new Map<string, { method: string | null; paths: string[] }>();
  const lines = caddy.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const header = /^\s*(@[A-Za-z0-9_]+)\s*\{\s*$/.exec(lines[index]!);
    if (!header) continue;
    const name = header[1]!;
    const matcher = { method: null as string | null, paths: [] as string[] };
    for (let inner = index + 1; inner < lines.length; inner += 1) {
      const line = lines[inner]!.trim();
      if (line === "}") {
        index = inner;
        break;
      }
      const method = /^method\s+([A-Z]+)\s*$/.exec(line);
      if (method) {
        matcher.method = method[1]!;
      }
      const pathLine = /^path\s+(.+)$/.exec(line);
      if (pathLine) {
        matcher.paths.push(...pathLine[1]!.trim().split(/\s+/).filter(Boolean));
      }
    }
    result.set(name, matcher);
  }
  return result;
}

export function checkPublicEdgePolicy(rootDir: string): PublicEdgePolicyResult {
  const checks: string[] = [];
  const errors: string[] = [];
  const check = (condition: boolean, message: string) => {
    if (condition) checks.push(message);
    else errors.push(message);
  };

  const composeFiles = [
    "deploy/compose.yaml",
    "deploy/compose.fns.yaml",
    "deploy/compose.compiler.yaml",
    "deploy/compose.public-edge.yaml",
    "deploy/compose.mfa.yaml",
    "deploy/compose.vault.yaml",
    "deploy/compose.data-dir.yaml"
  ];
  for (const file of composeFiles) {
    const active = withoutComments(read(rootDir, file));
    check(!/^\s*network_mode:\s*["']?host/m.test(active), `${file}: no host network mode`);
    const hostIps = [...active.matchAll(/^\s*host_ip:\s*["']?([^"'\s]+)["']?/gm)].map((match) => match[1]);
    check(
      hostIps.every((value) => value === "127.0.0.1"),
      `${file}: every published port is bound to 127.0.0.1`
    );
    const shortPorts = active
      .split("\n")
      .filter((line) => /^\s*-\s*["']?(?:0\.0\.0\.0:|\[::\]:|::)?\d+:\d+["']?\s*$/.test(line));
    check(shortPorts.length === 0, `${file}: no short-syntax public port publication`);
    if (/^\s*ports:\s*$/m.test(active)) {
      check(hostIps.length > 0, `${file}: a ports block must have explicit loopback host_ip`);
    }
  }
  const publicEdgeCompose = withoutComments(read(rootDir, "deploy/compose.public-edge.yaml"));
  check(!/^\s*ports:\s*$/m.test(publicEdgeCompose), "public-edge overlay adds no ports");
  check(publicEdgeCompose.includes("CALLERWIKI_PUBLIC_ORIGIN: ${CALLERWIKI_PUBLIC_ORIGIN:?"), "public-edge requires canonical HTTPS origin");
  check(publicEdgeCompose.includes('CALLERWIKI_SECURE_COOKIES: "1"'), "public-edge forces secure cookies");
  check(publicEdgeCompose.includes("CALLERWIKI_TRUSTED_PROXIES: ${CALLERWIKI_TRUSTED_PROXIES:?"), "public-edge requires explicit trusted proxy CIDR");
  check(publicEdgeCompose.includes("CALLERWIKI_DOCKER_SUBNET") && publicEdgeCompose.includes("CALLERWIKI_DOCKER_GATEWAY"), "public-edge pins the Docker network gateway");

  const caddy = withoutComments(read(rootDir, "deploy/public-edge/Caddyfile.example"));
  check(!/^\s*(?:https?:\/\/|0\.0\.0\.0|:80\b|:443\b|localhost)\b/m.test(caddy), "Caddyfile: no literal/public plaintext site or wildcard bind");
  check(caddy.includes("{$CALLERWIKI_PUBLIC_HOST} {") && caddy.includes("{$FNS_PUBLIC_HOST} {"), "Caddyfile: public hostnames come from explicit environment placeholders");
  check(caddy.includes("admin off"), "Caddyfile: Caddy admin API disabled");
  check(!caddy.includes("log_credentials"), "Caddyfile: sensitive credential logging stays disabled");
  check(caddy.includes("reverse_proxy 127.0.0.1:18787"), "Caddyfile: CallerWiki upstream is loopback-only");
  check(caddy.includes("reverse_proxy 127.0.0.1:19001"), "Caddyfile: FNS upstream is loopback-only");
  check(!caddy.includes("/assets/verify.js") && !caddy.includes("/assets/verify.css"), "Caddyfile: demo assets are not exposed");
  check((caddy.match(/respond 404/g) ?? []).length >= 2, "Caddyfile: both public hosts deny unmatched paths by default");
  check(caddy.includes("handle @callerwiki_allowed"), "Caddyfile: CallerWiki only uses its explicit matcher");

  const callerwikiMatcher = parseNamedMatchers(caddy).get("@callerwiki_allowed");
  const expectedCallerWikiPaths = [
    "/",
    "/assets/app.css",
    "/assets/app.js",
    "/assets/graph.css",
    "/assets/graph.js",
    "/assets/graph-worker.js",
    "/mcp",
    "/api/health",
    "/api/health/live",
    "/api/health/ready",
    "/api/auth/session",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/auth/password/change",
    "/api/auth/mfa/status",
    "/api/auth/mfa/disable",
    "/api/auth/mfa/totp/begin",
    "/api/auth/mfa/totp/confirm",
    "/api/auth/mfa/recovery/regenerate",
    "/api/auth/users",
    "/api/auth/users/*",
    "/api/auth/tokens",
    "/api/auth/tokens/*",
    "/api/me",
    "/api/mcp/info",
    "/api/fns/status",
    "/api/fns/sync",
    "/api/folders",
    "/api/folders/rename",
    "/api/folders/operations/*",
    "/api/docs",
    "/api/docs/*",
    "/api/files",
    "/api/file",
    "/api/compiler/*",
    "/api/compile",
    "/api/candidates",
    "/api/candidates/*",
    "/api/items/*",
    "/api/graph",
    "/api/search",
    "/api/context-pack",
    "/api/source-locator"
  ];
  check(
    Boolean(callerwikiMatcher) &&
      callerwikiMatcher!.paths.length === expectedCallerWikiPaths.length &&
      expectedCallerWikiPaths.every((value) => callerwikiMatcher!.paths.includes(value)),
    "Caddyfile: exact CallerWiki public path allowlist"
  );

  const allowlist = JSON.parse(read(rootDir, "deploy/public-edge/fns-route-allowlist.json")) as {
    protocol: string;
    websocket: { method: string; path: string };
    groups: Array<{ matcher: string; method: string; paths: string[] }>;
    deniedPrefixes: string[];
    excludedExamples: string[];
  };
  check(allowlist.protocol === "fast-note-sync-service 3.7.2", "FNS route allowlist is pinned to 3.7.2");
  check(allowlist.websocket.path === "/api/user/sync", "FNS WebSocket route is the official /api/user/sync");
  const matchers = parseNamedMatchers(caddy);
  const fnsMatchers = [...matchers.entries()].filter(([name]) => name.startsWith("@fns_"));
  check(fnsMatchers.length === allowlist.groups.length, "Caddyfile: one FNS matcher per allowlist group");
  const allowedFnsPaths: string[] = [];
  for (const group of allowlist.groups) {
    const actual = matchers.get(group.matcher);
    const exact =
      Boolean(actual) &&
      actual!.method === group.method &&
      actual!.paths.length === group.paths.length &&
      group.paths.every((value) => actual!.paths.includes(value));
    check(exact, `Caddyfile: exact FNS ${group.method} allowlist for ${group.matcher}`);
    if (actual) allowedFnsPaths.push(...actual.paths);
    check(caddy.includes(`handle ${group.matcher} {`), `Caddyfile: FNS matcher ${group.matcher} is proxied`);
  }
  check(
    allowlist.websocket.path !== undefined && allowedFnsPaths.includes(allowlist.websocket.path),
    "Caddyfile: FNS WebSocket path is in the GET allowlist"
  );
  const publicUserAuthPaths = ["/api/user/login", "/api/user/change_password"];
  for (const path of publicUserAuthPaths) {
    check(!allowedFnsPaths.includes(path), `FNS public allowlist excludes ${path} by default`);
  }
  check(
    !caddy.includes("@fns_user_post") &&
      !allowlist.groups.some((group) => group.paths.some((path) => publicUserAuthPaths.includes(path))),
    "FNS public allowlist has no login/password-change group"
  );
  check(
    publicUserAuthPaths.every((path) => allowlist.deniedPrefixes.includes(path)),
    "FNS route allowlist denies public login and password change"
  );
  const deniedInAllowlist = allowedFnsPaths.filter((allowed) =>
    allowlist.deniedPrefixes.some((prefix) => allowed === prefix || allowed.startsWith(`${prefix}/`) || allowed.startsWith(prefix))
  );
  check(deniedInAllowlist.length === 0, "FNS route allowlist excludes public login/password change, registration, management, tokens, shares, backup, storage, git-sync, MCP and WebGUI");
  for (const excluded of allowlist.excludedExamples) {
    const exactPath = excluded.replace(/\/:[^/]+.*$/, "");
    if (allowedFnsPaths.includes(exactPath)) {
      errors.push(`FNS public allowlist unexpectedly includes ${excluded}`);
    }
  }
  checks.push("FNS public allowlist excludes anonymous share/data routes and FNS native MCP");

  const frps = withoutComments(read(rootDir, "deploy/public-edge/frps.toml.example"));
  const frpc = withoutComments(read(rootDir, "deploy/public-edge/frpc.toml.example"));
  check(/proxyBindAddr\s*=\s*"127\.0\.0\.1"/.test(frps), "FRP server proxy listener is loopback-only");
  check(/transport\.tls\.force\s*=\s*true/.test(frps), "FRP control/data transport requires TLS");
  check(/webServer\.addr\s*=\s*"127\.0\.0\.1"/.test(frps), "FRP dashboard is loopback-only");
  check(/bindPort\s*=\s*7000/.test(frps), "FRP control port is the explicit tunnel port, not an application port");
  check(frps.includes("start = 18787") && frps.includes("start = 19001"), "FRP server allows only the two Caddy origin ports");
  check(!/remotePort\s*=\s*(?:8787|19000)\b/.test(frpc), "FRP client never maps a public port directly to 8787/19000");
  const remotePorts = [...frpc.matchAll(/remotePort\s*=\s*(\d+)/g)].map((match) => Number(match[1]));
  check(remotePorts.length === 2 && remotePorts.includes(18787) && remotePorts.includes(19001), "FRP client publishes only the loopback-bound 18787/19001 origin ports");
  check(/transport\.tls\.enable\s*=\s*true/.test(frpc), "FRP client enables TLS");
  check(frpc.includes("{{ .Envs.FRP_AUTH_TOKEN }}"), "FRP auth token comes from the environment, not a committed literal");

  const publicEnv = withoutComments(read(rootDir, "deploy/public-edge/env.public-edge.example"));
  check(publicEnv.includes("CALLERWIKI_PUBLIC_ORIGIN=https://"), "public env example uses an explicit HTTPS origin");
  check(publicEnv.includes("CALLERWIKI_SECURE_COOKIES=1"), "public env example enables secure cookies");
  check(/CALLERWIKI_TRUSTED_PROXIES=(?!\*)\S+/.test(publicEnv), "public env example has an explicit non-wildcard trusted proxy");
  check(!/CALLERWIKI_TRUSTED_PROXIES=\s*\*/m.test(publicEnv), "public env example rejects wildcard trusted proxies");
  check(publicEnv.includes("CALLERWIKI_ALLOWED_HOSTS=wiki.example.invalid") && publicEnv.includes("CALLERWIKI_ALLOWED_ORIGINS=https://wiki.example.invalid"), "public env example has explicit canonical host/origin allowlists");

  const acquis = withoutComments(read(rootDir, "deploy/public-edge/crowdsec/acquis.yaml.example"));
  check(acquis.includes("/var/log/caddy/callerwiki-access.log") && acquis.includes("/var/log/caddy/fns-access.log"), "CrowdSec acquisition uses the Caddy access logs");
  check(caddy.includes("/var/log/caddy/callerwiki-access.log") && caddy.includes("/var/log/caddy/fns-access.log"), "Caddy writes the logs consumed by CrowdSec");

  return { ok: errors.length === 0, checks, errors };
}

function main(): void {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const result = checkPublicEdgePolicy(root);
  for (const check of result.checks) {
    process.stdout.write(`[ok] ${check}\n`);
  }
  for (const error of result.errors) {
    process.stderr.write(`[error] ${error}\n`);
  }
  if (!result.ok) {
    process.exitCode = 1;
  } else {
    process.stdout.write(`public-edge policy: ${result.checks.length} checks passed\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
