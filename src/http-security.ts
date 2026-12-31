import { BlockList, isIP } from "node:net";
import type http from "node:http";
import { ForbiddenError, CallerWikiError } from "./errors.ts";

const LOOPBACK_HOSTNAMES = new Set(["127.0.0.1", "localhost", "::1"]);
const HOST_FORBIDDEN_RE = /[\s,/\\@?#%*]/;

function configError(code: string, message: string): CallerWikiError {
  return new CallerWikiError(code, message, 503);
}

function singleHeader(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value.length === 1 ? (value[0] ?? null) : null;
  }
  return typeof value === "string" ? value : null;
}

export function normalizeIpAddress(value: string | undefined | null): string | null {
  if (typeof value !== "string") {
    return null;
  }
  let candidate = value.trim();
  if (candidate.startsWith("[") && candidate.endsWith("]")) {
    candidate = candidate.slice(1, -1);
  }
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(candidate);
  if (mapped) {
    candidate = mapped[1] as string;
  }
  if (candidate.length === 0 || candidate.includes("%")) {
    return null;
  }
  if (isIP(candidate) === 0) {
    return null;
  }
  return candidate.toLowerCase();
}

function ipFamily(address: string): "ipv4" | "ipv6" {
  return isIP(address) === 4 ? "ipv4" : "ipv6";
}

/**
 * A strict IP/CIDR allowlist. Hostnames, wildcards, and empty list entries are
 * rejected instead of silently skipped: a typo must never turn into "trust
 * nobody" while the operator believes proxy headers are configured.
 */
export class TrustedProxySet {
  readonly entries: readonly string[];
  private readonly blockList: BlockList;

  private constructor(entries: readonly string[], blockList: BlockList) {
    this.entries = entries;
    this.blockList = blockList;
  }

  static parse(input: string | readonly string[] | undefined): TrustedProxySet {
    const rawEntries: string[] =
      input === undefined
        ? []
        : typeof input === "string"
          ? input.trim() === ""
            ? []
            : input.split(",")
          : [...input];
    if (rawEntries.length === 0) {
      return new TrustedProxySet([], new BlockList());
    }
    const normalized: string[] = [];
    const blockList = new BlockList();
    for (const rawEntry of rawEntries) {
      const entry = typeof rawEntry === "string" ? rawEntry.trim() : "";
      if (entry.length === 0 || entry.length > 128 || /[\s*]/.test(entry)) {
        throw configError(
          "TRUSTED_PROXY_CONFIG_INVALID",
          "CALLERWIKI_TRUSTED_PROXIES 必须是逗号分隔的精确 IP 或 CIDR；不允许通配符、主机名或空项"
        );
      }
      const parts = entry.split("/");
      if (parts.length > 2) {
        throw configError("TRUSTED_PROXY_CONFIG_INVALID", "CALLERWIKI_TRUSTED_PROXIES 包含无效 CIDR");
      }
      const address = normalizeIpAddress(parts[0]);
      if (!address) {
        throw configError(
          "TRUSTED_PROXY_CONFIG_INVALID",
          "CALLERWIKI_TRUSTED_PROXIES 只能包含精确 IP/CIDR，不允许主机名、通配符或域名"
        );
      }
      const family = ipFamily(address);
      if (parts.length === 2) {
        const prefixText = parts[1] as string;
        if (!/^\d{1,3}$/.test(prefixText)) {
          throw configError("TRUSTED_PROXY_CONFIG_INVALID", "CALLERWIKI_TRUSTED_PROXIES 包含无效 CIDR 前缀");
        }
        const prefix = Number(prefixText);
        const maximum = family === "ipv4" ? 32 : 128;
        if (prefix < 0 || prefix > maximum) {
          throw configError("TRUSTED_PROXY_CONFIG_INVALID", "CALLERWIKI_TRUSTED_PROXIES CIDR 前缀越界");
        }
        blockList.addSubnet(address, prefix, family);
        normalized.push(`${address}/${prefix}`);
      } else {
        blockList.addAddress(address, family);
        normalized.push(address);
      }
    }
    return new TrustedProxySet([...new Set(normalized)], blockList);
  }

  get size(): number {
    return this.entries.length;
  }

  has(remoteAddress: string | undefined | null): boolean {
    const address = normalizeIpAddress(remoteAddress);
    if (!address) {
      return false;
    }
    return this.blockList.check(address, ipFamily(address));
  }
}

export function normalizeAuthority(raw: string, scheme: "http" | "https"): string {
  const value = raw.trim().toLowerCase();
  if (
    value.length === 0 ||
    value.length > 255 ||
    HOST_FORBIDDEN_RE.test(value) ||
    value.endsWith(".")
  ) {
    throw new CallerWikiError("HOST_NOT_ALLOWED", "Host 头无效", 421);
  }
  let url: URL;
  try {
    url = new URL(`${scheme}://${value}`);
  } catch {
    throw new CallerWikiError("HOST_NOT_ALLOWED", "Host 头无效", 421);
  }
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.host.length === 0
  ) {
    throw new CallerWikiError("HOST_NOT_ALLOWED", "Host 头无效", 421);
  }
  return url.host.toLowerCase();
}

function hostnameOfAuthority(authority: string, scheme: "http" | "https"): string {
  return new URL(`${scheme}://${authority}`).hostname.toLowerCase().replace(/^\[|\]$/g, "");
}

export interface HostPolicy {
  /** Exact host:port entries, plus bare hostnames, normalized at startup. */
  readonly entries: readonly string[];
  readonly authorities: ReadonlySet<string>;
  readonly hostnames: ReadonlySet<string>;
}

export function parseAllowedHosts(input: readonly string[] | undefined): HostPolicy {
  const entries: string[] = [];
  const authorities = new Set<string>();
  const hostnames = new Set<string>();
  for (const rawEntry of input ?? []) {
    let entry = String(rawEntry).trim();
    if (entry.length === 0) {
      throw configError("HOST_ALLOWLIST_INVALID", "CALLERWIKI_ALLOWED_HOSTS 不得包含空项");
    }
    if (isIP(entry) === 6) {
      entry = `[${entry}]`;
    }
    let authority: string;
    try {
      authority = normalizeAuthority(entry, "http");
    } catch {
      throw configError("HOST_ALLOWLIST_INVALID", "CALLERWIKI_ALLOWED_HOSTS 包含无效主机名或端口");
    }
    entries.push(entry.toLowerCase());
    authorities.add(authority);
    hostnames.add(hostnameOfAuthority(authority, "http"));
  }
  return { entries, authorities, hostnames };
}

export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname.toLowerCase());
}

export function assertAllowedHost(
  request: http.IncomingMessage,
  policy: HostPolicy,
  scheme: "http" | "https"
): string {
  const rawHost = request.headers.host;
  if (typeof rawHost !== "string" || rawHost.length === 0 || rawHost.length > 255) {
    throw new CallerWikiError("HOST_NOT_ALLOWED", "Host 头无效", 421);
  }
  const authority = normalizeAuthority(rawHost, scheme);
  const hostname = hostnameOfAuthority(authority, scheme);
  if (
    isLoopbackHostname(hostname) ||
    policy.authorities.has(authority) ||
    policy.hostnames.has(hostname)
  ) {
    return authority;
  }
  throw new CallerWikiError("HOST_NOT_ALLOWED", "Host 不在允许的本地部署列表中", 421);
}

export function normalizeOrigin(raw: string): string {
  const value = raw.trim();
  if (!value || value === "null" || value.includes(",")) {
    throw new CallerWikiError("ORIGIN_NOT_ALLOWED", "Origin 不在允许来源中", 403);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CallerWikiError("ORIGIN_NOT_ALLOWED", "Origin 不在允许来源中", 403);
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search ||
    url.hash
  ) {
    throw new CallerWikiError("ORIGIN_NOT_ALLOWED", "Origin 不在允许来源中", 403);
  }
  return url.origin.toLowerCase();
}

export function parseAllowedOrigins(
  input: readonly string[] | undefined,
  options: { publicHttps?: boolean } = {}
): Set<string> {
  const result = new Set<string>();
  for (const rawEntry of input ?? []) {
    let origin: string;
    try {
      origin = normalizeOrigin(String(rawEntry));
    } catch {
      throw configError("ORIGIN_ALLOWLIST_INVALID", "CALLERWIKI_ALLOWED_ORIGINS 包含无效来源");
    }
    const url = new URL(origin);
    if (options.publicHttps && url.protocol === "http:" && !isLoopbackHostname(url.hostname)) {
      throw configError(
        "PUBLIC_ORIGIN_INSECURE",
        "公网部署的允许 Origin 不能包含非回环明文 http:// 来源"
      );
    }
    result.add(origin);
  }
  return result;
}

export interface CanonicalOrigin {
  readonly origin: string;
  readonly host: string;
  readonly hostname: string;
  readonly secure: boolean;
}

export function parsePublicOrigin(raw: string): CanonicalOrigin {
  let origin: string;
  try {
    origin = normalizeOrigin(raw);
  } catch {
    throw configError("PUBLIC_ORIGIN_INVALID", "CALLERWIKI_PUBLIC_ORIGIN 必须是一个合法来源（协议+主机[+端口]）");
  }
  const url = new URL(origin);
  if (url.protocol !== "https:") {
    throw configError("PUBLIC_ORIGIN_INSECURE", "CALLERWIKI_PUBLIC_ORIGIN 必须使用 https://");
  }
  return {
    origin,
    host: url.host.toLowerCase(),
    hostname: url.hostname.toLowerCase().replace(/^\[|\]$/g, ""),
    secure: true
  };
}

/**
 * For local/direct requests the canonical origin comes from the peer socket and
 * the already-validated Host header. For a public deployment it comes only from
 * the operator's explicit CALLERWIKI_PUBLIC_ORIGIN, never from Host/X-Forwarded-*.
 */
export function canonicalOriginForRequest(
  request: http.IncomingMessage,
  publicOrigin: CanonicalOrigin | null
): string {
  if (publicOrigin) {
    return publicOrigin.origin;
  }
  const secure = (request.socket as { encrypted?: boolean }).encrypted === true;
  const scheme: "http" | "https" = secure ? "https" : "http";
  const rawHost = request.headers.host;
  if (typeof rawHost !== "string") {
    throw new CallerWikiError("HOST_NOT_ALLOWED", "Host 头无效", 421);
  }
  return `${scheme}://${normalizeAuthority(rawHost, scheme)}`;
}

/**
 * Resolve a rate-limit client key without letting arbitrary clients spoof it.
 * Forwarded chains are consulted only when the direct peer is a configured
 * trusted proxy. The right-most untrusted hop is chosen, which is the address
 * appended by our trusted edge after any client-supplied chain.
 */
export function resolveClientAddress(
  request: http.IncomingMessage,
  trustedProxies: TrustedProxySet
): string {
  const remote = normalizeIpAddress(request.socket.remoteAddress) ?? "unknown";
  if (!trustedProxies.has(remote)) {
    return remote;
  }
  const rawHeader = request.headers["x-forwarded-for"];
  const header = Array.isArray(rawHeader) ? null : rawHeader;
  if (!header || header.length > 4096) {
    return remote;
  }
  const parts = header.split(",").map((part) => part.trim());
  if (parts.length === 0 || parts.length > 32) {
    return remote;
  }
  let leftMostTrusted = remote;
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const address = normalizeIpAddress(parts[index]);
    if (!address) {
      return remote;
    }
    leftMostTrusted = address;
    if (!trustedProxies.has(address)) {
      return address;
    }
  }
  return leftMostTrusted;
}

/**
 * When a public origin is active, validate forwarding metadata from trusted
 * peers. The origin itself remains fixed to CALLERWIKI_PUBLIC_ORIGIN, so a forged
 * header cannot change cookie scope, CSRF comparison, or generated URLs.
 */
export function assertSafeForwardedHeaders(
  request: http.IncomingMessage,
  trustedProxies: TrustedProxySet,
  publicOrigin: CanonicalOrigin | null
): void {
  if (!publicOrigin || !trustedProxies.has(request.socket.remoteAddress)) {
    return;
  }
  const rawProto = request.headers["x-forwarded-proto"];
  if (rawProto !== undefined) {
    const proto = Array.isArray(rawProto) ? null : rawProto;
    const normalized = proto?.trim().toLowerCase();
    if (
      normalized !== "https" ||
      (proto?.includes(",") ?? false)
    ) {
      throw new CallerWikiError("FORWARDED_PROTO_INVALID", "可信反代必须使用单一 https 的 X-Forwarded-Proto", 400);
    }
  }
  const rawHost = request.headers["x-forwarded-host"];
  if (rawHost !== undefined) {
    const host = Array.isArray(rawHost) ? null : rawHost;
    if (!host || host.includes(",")) {
      throw new CallerWikiError("FORWARDED_HOST_INVALID", "X-Forwarded-Host 无效", 421);
    }
    const authority = normalizeAuthority(host, "https");
    if (authority !== publicOrigin.host) {
      throw new CallerWikiError("FORWARDED_HOST_INVALID", "X-Forwarded-Host 与规范公网 Host 不一致", 421);
    }
  }
}

export function requestOriginFromHeader(request: http.IncomingMessage): string | null {
  const rawOrigin = request.headers.origin;
  if (rawOrigin !== undefined) {
    if (typeof rawOrigin !== "string") {
      throw new ForbiddenError("Origin 不在允许来源中");
    }
    return normalizeOrigin(rawOrigin);
  }
  return null;
}

export function requestOriginFromReferer(request: http.IncomingMessage): string | null {
  const referer = request.headers.referer;
  if (typeof referer !== "string" || referer.length === 0 || referer.length > 2048) {
    return null;
  }
  try {
    const url = new URL(referer);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function enforceRequestOrigin(
  request: http.IncomingMessage,
  options: {
    canonicalOrigin: string;
    allowedOrigins: ReadonlySet<string>;
    requireOrigin: boolean;
  }
): void {
  let origin = requestOriginFromHeader(request);
  if (origin === null && options.requireOrigin) {
    origin = requestOriginFromReferer(request);
  }
  if (origin === null) {
    if (options.requireOrigin) {
      throw new ForbiddenError("会话写入请求需要同源 Origin 或 Referer");
    }
    return;
  }
  if (origin !== options.canonicalOrigin && !options.allowedOrigins.has(origin)) {
    throw new ForbiddenError("Origin 不在允许来源中");
  }
}

/**
 * Strict cookie extraction. Duplicate names, control characters, and
 * unexpectedly long values are treated as absent so cookie-tossing cannot
 * select an unintended session.
 */
export function readCookieValue(header: string | undefined, name: string): string | null {
  if (typeof header !== "string" || header.length === 0 || header.length > 8192) {
    return null;
  }
  let found: string | null = null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const key = part.slice(0, separator).trim();
    if (key !== name) {
      continue;
    }
    if (found !== null) {
      return null;
    }
    const raw = part.slice(separator + 1).trim();
    if (
      raw.length === 0 ||
      raw.length > 512 ||
      !/^[\x21-\x7e]+$/.test(raw) ||
      /[;,]/.test(raw)
    ) {
      return null;
    }
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded.length === 0 || decoded.length > 512 || /[\x00-\x1f\x7f;,]/.test(decoded)) {
        return null;
      }
      found = decoded;
    } catch {
      return null;
    }
  }
  return found;
}

export function secureCookieName(secure: boolean, baseName: string): string {
  return secure ? `__Host-${baseName}` : baseName;
}

/**
 * Reject ambiguous or oversized HTTP framing before any body parser or
 * authentication work. Node already protects against conflicting duplicate
 * headers, but explicit checks keep this fail-closed across Node versions and
 * make the bounded body limit observable to tests.
 */
export function assertSafeRequestFraming(
  request: http.IncomingMessage,
  maxBodyBytes: number
): number | null {
  const rawLength = request.headers["content-length"];
  const rawTransfer = request.headers["transfer-encoding"];
  const rawEncoding = request.headers["content-encoding"];
  if (Array.isArray(rawLength) || Array.isArray(rawTransfer) || Array.isArray(rawEncoding)) {
    throw new CallerWikiError("INVALID_REQUEST_FRAMING", "请求的传输长度或编码头无效", 400);
  }
  if (rawTransfer !== undefined) {
    if (rawLength !== undefined || rawTransfer.trim().toLowerCase() !== "chunked") {
      throw new CallerWikiError("INVALID_REQUEST_FRAMING", "请求的传输长度或编码头无效", 400);
    }
  }
  if (rawEncoding !== undefined && rawEncoding.trim().toLowerCase() !== "identity") {
    throw new CallerWikiError("UNSUPPORTED_CONTENT_ENCODING", "请求不得使用压缩或未知 Content-Encoding", 415);
  }
  if (rawLength === undefined) {
    return null;
  }
  if (!/^(?:0|[1-9]\d*)$/.test(rawLength)) {
    throw new CallerWikiError("INVALID_CONTENT_LENGTH", "Content-Length 必须是非负整数", 400);
  }
  if (rawLength.length > 20) {
    throw new CallerWikiError("PAYLOAD_TOO_LARGE", "请求体超过 1 MiB 限制", 413);
  }
  const declared = Number(rawLength);
  if (!Number.isSafeInteger(declared) || declared < 0) {
    throw new CallerWikiError("INVALID_CONTENT_LENGTH", "Content-Length 必须是非负整数", 400);
  }
  if (declared > maxBodyBytes) {
    throw new CallerWikiError("PAYLOAD_TOO_LARGE", "请求体超过 1 MiB 限制", 413);
  }
  return declared;
}
