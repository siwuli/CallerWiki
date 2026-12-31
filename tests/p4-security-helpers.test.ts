import test from "node:test";
import assert from "node:assert/strict";
import {
  TrustedProxySet,
  assertAllowedHost,
  assertSafeForwardedHeaders,
  canonicalOriginForRequest,
  enforceRequestOrigin,
  normalizeAuthority,
  parseAllowedHosts,
  parseAllowedOrigins,
  parsePublicOrigin,
  readCookieValue,
  resolveClientAddress,
  secureCookieName
} from "../src/http-security.ts";
import { redactSensitiveText, redactSensitiveValue, safeErrorLog } from "../src/redact.ts";

function requestLike(options: {
  remoteAddress?: string;
  headers?: Record<string, string>;
  encrypted?: boolean;
} = {}): any {
  return {
    socket: { remoteAddress: options.remoteAddress ?? "127.0.0.1", encrypted: options.encrypted === true },
    headers: options.headers ?? {}
  };
}

test("P4 helper: 日志脱敏覆盖 Bearer、cookie、查询参数、前缀 token 并限制长度", () => {
  const raw = [
    "Authorization: Bearer synthetic.header.value",
    "Cookie: callerwiki_session=callerwiki_sess_A1b2C3d4E5f6; other=value",
    "password=synthetic-password-2026",
    '{"totp":"123456","api_key":"synthetic-api-key"}',
    "https://wiki.invalid/mcp?token=callerwiki_pat_A1b2C3d4E5f6&x=1",
    "callerwiki_csrf_A1b2C3d4E5f6"
  ].join("\n");
  const redacted = redactSensitiveText(raw);
  assert.equal(redacted.includes("synthetic.header.value"), false);
  assert.equal(redacted.includes("callerwiki_sess_A1b2C3d4E5f6"), false);
  assert.equal(redacted.includes("synthetic-password-2026"), false);
  assert.equal(redacted.includes("123456"), false);
  assert.equal(redacted.includes("synthetic-api-key"), false);
  assert.equal(redacted.includes("callerwiki_pat_A1b2C3d4E5f6"), false);
  assert.equal(redacted.includes("callerwiki_csrf_A1b2C3d4E5f6"), false);
  assert.match(redacted, /\[REDACTED\]/);
  assert.match(redacted, /x=1/);
  assert.equal(redactSensitiveText("x".repeat(2000), 80).length <= 80, true);

  const details = redactSensitiveValue({
    docId: "doc-synthetic",
    reason: "contains token=callerwiki_pat_A1b2C3d4E5f6",
    password: "synthetic-password-2026",
    nested: { authorization: "Bearer opaque-value", count: 2 }
  }) as Record<string, any>;
  assert.equal(details.docId, "doc-synthetic");
  assert.equal(details.password, "[REDACTED]");
  assert.equal(details.nested.authorization, "[REDACTED]");
  assert.equal(details.nested.count, 2);
  assert.equal(JSON.stringify(details).includes("callerwiki_pat_"), false);
  assert.equal(JSON.stringify(details).includes("synthetic-password-2026"), false);

  const log = safeErrorLog("callerwiki-p1", Object.assign(new Error("token=must-not-appear"), { code: "SYNTHETIC_ERROR" }));
  assert.equal(log, "[callerwiki-p1] internal_error=SYNTHETIC_ERROR\n");
  assert.equal(log.includes("must-not-appear"), false);
});

test("P4 helper: 可信代理配置 fail-closed，转发地址只从右侧可信链解析", () => {
  assert.equal(TrustedProxySet.parse(undefined).size, 0);
  assert.equal(TrustedProxySet.parse(["127.0.0.1", "10.0.0.0/8", "::1"]).size, 3);
  assert.equal(TrustedProxySet.parse(["10.0.0.0/8"]).has("10.9.8.7"), true);
  assert.equal(TrustedProxySet.parse(["127.0.0.1"]).has("::ffff:127.0.0.1"), true);
  assert.equal(TrustedProxySet.parse(["::1"]).has("0:0:0:0:0:0:0:1"), true);
  for (const invalid of ["*", "proxy.example", "127.0.0.1/", "127.0.0.1/33", "10.0.0.0/999", "127.0.0.1,", "", "127.0.0.1, *"]) {
    if (invalid === "") {
      assert.equal(TrustedProxySet.parse(invalid).size, 0);
    } else {
      assert.throws(() => TrustedProxySet.parse(invalid), (error: any) => error.code === "TRUSTED_PROXY_CONFIG_INVALID");
    }
  }

  const trusted = TrustedProxySet.parse(["10.0.0.1", "10.0.0.0/24"]);
  const proxied = requestLike({
    remoteAddress: "10.0.0.1",
    headers: { "x-forwarded-for": "198.51.100.7, 203.0.113.9, 10.0.0.8" }
  });
  assert.equal(resolveClientAddress(proxied, trusted), "203.0.113.9", "spoofed left entry cannot hide the right-most real client");
  const direct = requestLike({
    remoteAddress: "203.0.113.44",
    headers: { "x-forwarded-for": "198.51.100.7" }
  });
  assert.equal(resolveClientAddress(direct, trusted), "203.0.113.44", "untrusted peers cannot spoof X-Forwarded-For");
  const malformed = requestLike({ remoteAddress: "10.0.0.1", headers: { "x-forwarded-for": "203.0.113.9, not-an-ip" } });
  assert.equal(resolveClientAddress(malformed, trusted), "10.0.0.1");
});

test("P4 helper: Host/Origin 规范化和公网 origin fail-closed", () => {
  assert.equal(normalizeAuthority("Wiki.Example.Invalid:443", "https"), "wiki.example.invalid");
  assert.equal(normalizeAuthority("[::1]:8787", "http"), "[::1]:8787");
  assert.throws(() => normalizeAuthority("evil.example/path", "https"), (error: any) => error.code === "HOST_NOT_ALLOWED");
  assert.throws(() => normalizeAuthority("user@evil.example", "https"), (error: any) => error.code === "HOST_NOT_ALLOWED");

  const hosts = parseAllowedHosts(["127.0.0.1:8787", "wiki.example.invalid", "::1"]);
  assert.equal(assertAllowedHost(requestLike({ headers: { host: "wiki.example.invalid" } }), hosts, "https"), "wiki.example.invalid");
  assert.equal(assertAllowedHost(requestLike({ headers: { host: "127.0.0.1:8787" } }), hosts, "http"), "127.0.0.1:8787");
  assert.throws(
    () => assertAllowedHost(requestLike({ headers: { host: "evil.example" } }), hosts, "https"),
    (error: any) => error.code === "HOST_NOT_ALLOWED" && error.httpStatus === 421
  );
  assert.throws(() => parseAllowedHosts(["*.example.invalid"]), (error: any) => error.code === "HOST_ALLOWLIST_INVALID");

  const publicOrigin = parsePublicOrigin("https://Wiki.Example.invalid/");
  assert.equal(publicOrigin.origin, "https://wiki.example.invalid");
  assert.equal(publicOrigin.host, "wiki.example.invalid");
  assert.equal(publicOrigin.secure, true);
  assert.throws(() => parsePublicOrigin("http://wiki.example.invalid"), (error: any) => error.code === "PUBLIC_ORIGIN_INSECURE");
  assert.throws(() => parsePublicOrigin("https://wiki.example.invalid/path"), (error: any) => error.code === "PUBLIC_ORIGIN_INVALID");
  assert.throws(
    () => parseAllowedOrigins(["http://wiki.example.invalid"], { publicHttps: true }),
    (error: any) => error.code === "PUBLIC_ORIGIN_INSECURE"
  );
  assert.equal(parseAllowedOrigins(["http://127.0.0.1:8787", "https://wiki.example.invalid"], { publicHttps: true }).size, 2);
});

test("P4 helper: 规范 origin 不信任 Host/X-Forwarded-*，会话 Origin 与 Cookie 严格校验", () => {
  const publicOrigin = parsePublicOrigin("https://wiki.example.invalid");
  const publicRequest = requestLike({
    remoteAddress: "10.0.0.1",
    encrypted: false,
    headers: {
      host: "attacker.example",
      "x-forwarded-host": "attacker.example",
      "x-forwarded-proto": "http"
    }
  });
  assert.equal(canonicalOriginForRequest(publicRequest, publicOrigin), "https://wiki.example.invalid");
  const trusted = TrustedProxySet.parse(["10.0.0.1"]);
  assert.throws(
    () => assertSafeForwardedHeaders(publicRequest, trusted, publicOrigin),
    (error: any) => error.code === "FORWARDED_PROTO_INVALID"
  );
  assert.doesNotThrow(() =>
    assertSafeForwardedHeaders(
      requestLike({ remoteAddress: "10.0.0.1", headers: { "x-forwarded-proto": "https", "x-forwarded-host": "wiki.example.invalid" } }),
      trusted,
      publicOrigin
    )
  );
  // An untrusted peer's forwarding headers are ignored, not trusted.
  assert.doesNotThrow(() =>
    assertSafeForwardedHeaders(
      requestLike({ remoteAddress: "203.0.113.50", headers: { "x-forwarded-proto": "http", "x-forwarded-host": "attacker.example" } }),
      trusted,
      publicOrigin
    )
  );

  const allowed = new Set(["https://wiki.example.invalid"]);
  const canonical = "https://wiki.example.invalid";
  assert.doesNotThrow(() =>
    enforceRequestOrigin(requestLike({ headers: { origin: "https://wiki.example.invalid" } }), {
      canonicalOrigin: canonical,
      allowedOrigins: allowed,
      requireOrigin: true
    })
  );
  assert.doesNotThrow(() =>
    enforceRequestOrigin(requestLike({ headers: { referer: "https://wiki.example.invalid/#/doc/x" } }), {
      canonicalOrigin: canonical,
      allowedOrigins: allowed,
      requireOrigin: true
    })
  );
  assert.throws(
    () =>
      enforceRequestOrigin(requestLike({ headers: {} }), {
        canonicalOrigin: canonical,
        allowedOrigins: allowed,
        requireOrigin: true
      }),
    (error: any) => error.httpStatus === 403
  );
  for (const origin of ["https://evil.invalid", "null", "https://wiki.example.invalid/path", "http://wiki.example.invalid"]) {
    assert.throws(
      () =>
        enforceRequestOrigin(requestLike({ headers: { origin } }), {
          canonicalOrigin: canonical,
          allowedOrigins: allowed,
          requireOrigin: true
        }),
      (error: any) => error.httpStatus === 403
    );
  }

  assert.equal(readCookieValue("callerwiki_session=abc.def; other=1", "callerwiki_session"), "abc.def");
  assert.equal(readCookieValue("callerwiki_session=first; callerwiki_session=second", "callerwiki_session"), null);
  assert.equal(readCookieValue("callerwiki_session=bad value", "callerwiki_session"), null);
  assert.equal(secureCookieName(true, "callerwiki_session"), "__Host-callerwiki_session");
  assert.equal(secureCookieName(false, "callerwiki_session"), "callerwiki_session");
});
