# Public Hardening Acceptance Record (Local and Synthetic Checks)

This record covers the public HTTPS, opt-in MFA, FNS route-policy, and password
rotation checkpoints. Everything automated here ran on loopback services with
synthetic identities, synthetic fixtures, and no external compiler runtime.
The repository does not claim a real production deployment, public DNS/ACME,
real FNS vault, or real client device validation.

## Incremental checkpoints

| Checkpoint | Scope | Validation |
|---|---|---|
| Public HTTP edge | Shared HTTP security helpers, strict trusted-proxy/canonical-origin/CSRF/cookie checks, request framing, redaction, bounded rate limiter | `tests/p4-security-helpers.test.ts`; retained through the full suite |
| Opt-in TOTP MFA | TOTP enrollment and verification, encrypted seed, single-use recovery codes, local password-checked reset, hardened sessions and limiter integration, MFA UI, redacted audit details | `tests/p4-mfa.test.ts`, `tests/p4-auth-mfa.test.ts`, `tests/p4-cli-mfa.test.ts`, `tests/p4-request-bounds.test.ts`; full suite at the deployment-policy checkpoint |
| Public FNS allowlist and deployment policy | Exact FNS 3.7.2 public route allowlist, generic Caddy/FRP/CrowdSec/Compose examples, CallerWiki public-edge overlay, static policy checker | `npm run public-edge:check` (90 checks), `tests/p4-public-edge.test.ts`, `tests/p4-public-edge-policy.test.ts` with mutation negative cases |
| Safe password rotation | Authenticated self-service change (current password plus real TOTP/recovery when enrolled, CSRF/same-origin, rate-limited re-authentication), credential-epoch session and challenge invalidation, preserved scoped API/MCP tokens, local `auth-password-rotate` with environment/0600-file-only secrets and persistent failure throttling, safe re-login UI | `tests/p4-password.test.ts` (6 tests: CSRF/password/factor validation, revoked sessions/challenges, concurrency, scoped MCP continuity, CLI throttling/files, private-loopback-to-HTTPS staged flow, UI wiring) |
| FNS default-exclusion tightening | Removed public `/api/user/login` and `/api/user/change_password` from the default FNS allowlist and Caddy example; retained registration and management exclusions; added policy checks and mutation cases | `npm run public-edge:check` (90 checks), `tests/p4-public-edge-policy.test.ts` |

The accompanying documentation commit changes only documentation. Code and
tests are not changed by it.

## Local test evidence

- `npm test`: 110 total, **99 passed**, 0 failed, **11 optional external
  compiler tests skipped** because no compiler CLI is installed. The default
  suite remains runnable without that dependency.
- `npm run public-edge:check`: **90 checks passed**.
- `node --check assets/app.js`: passed.
- `git diff --check`: passed.
- New tests cover: TOTP RFC 6238 vectors, AES-256-GCM seed and user binding,
  recovery-code hashing and single use, pending enrollment, replay rejection,
  MFA disable/regenerate/local reset, missing-key fail-closed behavior, API
  token/MCP independence, fail-closed public startup configuration,
  `__Host-`/Secure cookies, Host/Forwarded/Origin/CSRF negative cases, XFF
  spoof resistance, per-account distributed and per-client throttling with
  `Retry-After`, bounded limiter maps, malformed/oversized request framing,
  audit/log redaction, FNS allowlist exactness, policy rejection of public
  ports, wildcard proxies, registration/management routes, credential logging,
  and direct FRP ports, password-reuse/weak-password rejection, concurrent
  rotation serialization, stale session/challenge epoch invalidation, CLI
  persistent throttling, recovery-code consumption, token preservation, and
  staged private-to-HTTPS MFA enrollment.

## Independent validation status

- A separate maintainer validation on a real Linux host using a local synthetic
  TLS edge passed for the core password/REST flows, including password rotation.
  This is pre-production evidence, not acceptance of an actual production
  deployment.
- Docker/Compose runtime, Caddy/FRP/CrowdSec binaries, public TLS/ACME/DNS,
  firewall rules, a real FNS 3.7.2 service, native Obsidian desktop/Android
  HTTPS+WSS and attachments, external MCP clients, a real MFA authenticator or
  device, and backup/restore on production volumes were not verified by this
  local suite.
- Passkey/WebAuthn was not implemented; TOTP remains opt-in. The public
  templates and route allowlist require independent validation in an authorized
  isolated environment before public exposure.
