/**
 * Log-safe redaction helpers. These are deliberately independent from the HTTP
 * and authentication layers so every CLI/HTTP/internal-error path can share
 * the same conservative rules without importing credentials into logs.
 */

const SECRET_KEY_RE =
  /(password|passwd|secret|token|api[_-]?key|authorization|cookie|csrf|totp|mfa|recovery)/i;
const REDACTED = "[REDACTED]";

function redactQueryValue(match: string, prefix: string): string {
  return `${prefix}${REDACTED}`;
}

/**
 * Remove common credential shapes from a single untrusted string before it is
 * written to stderr or persisted as an audit reason. This is defence in depth,
 * never a substitute for not placing secrets in logs in the first place.
 */
export function redactSensitiveText(input: unknown, maxLength = 512): string {
  let text = typeof input === "string" ? input : String(input ?? "");

  // Whole header values: Authorization/Cookie can contain opaque schemes that
  // are not guaranteed to match the token-prefix patterns below.
  text = text.replace(
    /\b(authorization|proxy-authorization|cookie|set-cookie)\s*[:=]\s*[^\r\n]+/gi,
    (_match, name: string) => `${name}: ${REDACTED}`
  );
  // URL query credentials.
  text = text.replace(
    /([?&](?:token|access_token|refresh_token|password|pass|secret|code|recovery|recovery_code|totp|authorization|api[_-]?key)=)[^&#\s]*/gi,
    redactQueryValue
  );
  // Bearer and other opaque credential schemes.
  text = text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`);
  // CallerWiki-issued raw credentials and common well-known token prefixes.
  text = text.replace(/\bcallerwiki_(?:pat|sess|csrf|mfa)_[A-Za-z0-9_-]{4,}\b/g, REDACTED);
  text = text.replace(
    /\b(?:gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|sk-[A-Za-z0-9_-]{8,}|xox[baprs]-[A-Za-z0-9-]{8,})\b/g,
    REDACTED
  );
  // Three-part JSON Web Tokens are usually credentials even without a key name.
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, REDACTED);
  // JSON or key=value credentials, including quoted forms.
  text = text.replace(
    /("(?:password|passwd|pwd|secret|token|api[_-]?key|totp|mfa[_-]?code|recovery[_-]?code|csrf[_-]?token)"\s*:\s*)("?)([^",\s}]+)/gi,
    (_match, prefix: string, quote: string) => `${prefix}${quote}${REDACTED}`
  );
  text = text.replace(
    /\b(password|passwd|pwd|secret|token|api[_-]?key|totp|mfa[_-]?code|recovery[_-]?code|csrf[_-]?token)\b(\s*[:=]\s*)(["']?)([^"'\s,;&]+)/gi,
    (_match, key: string, separator: string, quote: string) =>
      `${key}${separator}${quote}${REDACTED}`
  );

  if (text.length > maxLength) {
    text = `${text.slice(0, Math.max(0, maxLength - 14))}...[truncated]`;
  }
  return text;
}

/**
 * Recursively sanitize audit-style detail objects. Sizes and depth are bounded
 * so a malicious caller cannot turn an audit record into a large data copy.
 */
export function redactSensitiveValue(value: unknown, depth = 0): unknown {
  if (depth > 6) {
    return "[TRUNCATED]";
  }
  if (typeof value === "string") {
    return redactSensitiveText(value, 1000);
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 64).map((entry) => redactSensitiveValue(entry, depth + 1));
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 128)) {
      result[key] = SECRET_KEY_RE.test(key)
        ? REDACTED
        : redactSensitiveValue(entry, depth + 1);
    }
    return result;
  }
  return redactSensitiveText(value, 1000);
}

/**
 * Return a stable, low-cardinality error identifier for logs. Never include an
 * arbitrary exception message because it may contain a token, URL, or source
 * document content from an upstream parser.
 */
export function safeErrorLabel(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z][A-Z0-9_]{1,79}$/.test(code)) {
      return code;
    }
    const name = (error as { name?: unknown }).name;
    if (typeof name === "string" && /^[A-Za-z][A-Za-z0-9_]{1,79}$/.test(name)) {
      return name;
    }
  }
  return "non_error";
}

export function safeErrorLog(scope: string, error: unknown): string {
  const safeScope = scope.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 60) || "callerwiki";
  return `[${safeScope}] internal_error=${safeErrorLabel(error)}\n`;
}
