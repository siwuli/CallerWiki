# Public HTTPS Hardening, Opt-in TOTP, and FNS Public Routes

This guide covers the boundary hardening required before exposing CallerWiki
through a public HTTPS endpoint. The repository ships reviewable generic
templates and static checks; it does not include real hostnames, credentials,
keys, private data, or a production deployment. Everything in the automated
suite uses loopback services and synthetic fixtures.

## 1. Public topology and trust boundary

```text
Internet / native FNS clients / MCP clients
        | HTTPS (443) / WSS
        v
Public VPS: Caddy
   |-- callerwiki.<public-host> --> 127.0.0.1:18787 --+
   `-- fns.<public-host>        --> 127.0.0.1:19001 --+ FRP remote ports
                                                     | loopback-bound
        Internet --> FRP control 7000 (TLS + token; firewall allowlist)
                                                     v
Private host: frpc
   |-- 127.0.0.1:8787  (CallerWiki Compose host publication)
   `-- 127.0.0.1:19000 (FNS 3.7.2 Compose host publication)
```

- Public ingress is limited to Caddy `80/443` (port 80 only for ACME and
  redirects) and a firewall-restricted FRP control port. CallerWiki `8787`,
  FNS `19000`, FRP loopback ports `18787/19001`, the Caddy admin API, and FNS
  management interfaces must not be reachable from the public Internet.
- The FRP control and data connection uses TLS and a random token from the
  environment. Caddy terminates TLS on the public VPS and can see application
  traffic in plaintext at that boundary. Use a private tunnel such as
  WireGuard or Tailscale instead if that trust model is not acceptable.
- Caddy forwards only explicit matchers and returns `404` for every other
  path. Its default log encoder redacts `Authorization`, `Cookie`,
  `Set-Cookie`, and `Proxy-Authorization`. Do not enable `log_credentials` or
  log request bodies or credentials.
- The CallerWiki process never listens directly on a public interface. Compose
  still publishes only to host `127.0.0.1`. Inside the container the peer is the
  pinned Docker bridge gateway (`172.30.0.1` in the example overlay), so
  `CALLERWIKI_TRUSTED_PROXIES` must match `CALLERWIKI_DOCKER_GATEWAY` rather
  than an arbitrary private range or wildcard.

## 2. CallerWiki public configuration (fail closed)

The public overlay is `deploy/compose.public-edge.yaml`. It requires:

| Variable | Requirement | Effect |
|---|---|---|
| `CALLERWIKI_PUBLIC_ORIGIN` | Canonical `https://` origin with no path, query, or user information | Fixed Host/Origin/CSRF/Cookie anchor; never derived from request headers |
| `CALLERWIKI_TRUSTED_PROXIES` | Comma-separated exact IPs/CIDRs; no `*`, hostnames, or empty entries | Only `X-Forwarded-*` from these peers is checked or used for client IP resolution |
| `CALLERWIKI_SECURE_COOKIES` | Must be `1` for public HTTPS | Adds `Secure` and the `__Host-` prefix to session and MFA cookies |
| `CALLERWIKI_ALLOWED_HOSTS` | Explicitly includes the canonical public Host and any loopback name used for local health checks | Host allowlist |
| `CALLERWIKI_ALLOWED_ORIGINS` | Explicitly includes the canonical public Origin; non-loopback `http://` origins are rejected | Browser Origin/Referer allowlist |
| `CALLERWIKI_MFA_KEY` or `CALLERWIKI_MFA_KEY_FILE` | Optional: 32 random bytes (64 hex characters or base64); a file must be owner-only `0600` | Needed only for TOTP enrollment and verification; without it non-MFA flows still work and MFA fails closed |

Startup is rejected when:

- a public origin is set but `CALLERWIKI_TRUSTED_PROXIES` is empty;
- trusted proxies are configured without a `CALLERWIKI_PUBLIC_ORIGIN`;
- the public origin is not HTTPS;
- secure cookies are not enabled with a public HTTPS origin;
- the allowlists omit the canonical Host/Origin or contain a non-loopback
  plaintext `http://` origin; or
- the proxy list or host allowlist contains a wildcard, empty entry, hostname
  where an IP is required, or invalid CIDR.

**Loopback compatibility:** without `CALLERWIKI_PUBLIC_ORIGIN` and
`CALLERWIKI_TRUSTED_PROXIES`, CallerWiki keeps the existing
`callerwiki_session` cookie without `Secure` or the `__Host-` prefix, derives
the scheme from the socket, validates the local Host, and ignores forwarding
headers. This is a private/loopback mode, not a public deployment mode.

## 3. Request, browser, and log hardening

- **Canonical origin:** public mode always uses `CALLERWIKI_PUBLIC_ORIGIN`.
  From a trusted peer, `X-Forwarded-Proto` must be a single `https` value and
  `X-Forwarded-Host` must equal the canonical Host. Host and Origin headers do
  not create or override the public origin.
- **CSRF:** session writes require a same-origin `Origin` or `Referer` and the
  session-bound `x-csrf-token`. Login and MFA verification also require a
  same-origin source. API-token requests do not rely on ambient cookies, but
  any Origin they send is still checked.
- **Cookies:** `HttpOnly`, `SameSite=Strict`, `Path=/`, and no `Domain`.
  HTTPS uses `Secure` and the `__Host-` prefix (`__Host-callerwiki_session`,
  `__Host-callerwiki_mfa`). Duplicate cookie names, invalid characters, and
  oversized values are rejected. Logout and verification clear the matching
  cookie.
- **Sessions:** 256-bit random tokens, stored only as hashes server-side. Each
  user has a bounded number of active sessions; the oldest sessions are
  revoked when the limit is exceeded. Disabling an account or enabling,
  disabling, or locally resetting MFA revokes other or all sessions. Password
  changes also revoke sessions. Session and MFA challenge records carry a
  `credentialVersion`; a password change increments that epoch, so an old
  session or challenge that races the revocation sweep still cannot validate.
  MFA and password changes affect browser login only, not existing minimally
  scoped bearer API or MCP tokens (unless the owner explicitly revokes them).
- **Request bounds:** URL 2048 characters, headers 16 KiB, at most 100 request
  headers, and request body 1 MiB (MCP also caps responses at 1 MiB). The
  server rejects conflicting `Content-Length`/`Transfer-Encoding`, compressed
  or unknown `Content-Encoding`, non-JSON session writes, and malformed or
  array JSON. It sets header/request/keep-alive timeouts and a per-connection
  request limit.
- **Logs and errors:** unexpected exceptions return only a fixed
  `INTERNAL_ERROR` payload. Server logs contain only low-cardinality error
  codes/names. CLI error text and audit details pass through
  `redactSensitiveText`/`redactSensitiveValue`, covering bearer values,
  cookies, CallerWiki token prefixes, query parameters, and key/value
  credentials. Audit details have depth, count, and length bounds. Caddy keeps
  its default credential redaction.

## 4. Login throttling and account enumeration

The implementation lives in `src/rate-limit.ts` and `src/auth.ts`.

- Per account (a hash bucket of the normalized username): 5 failures per 15
  minutes, followed by a 15-minute lock. Distributed attempts from different
  IPs share the account budget.
- Per client (the client IP resolved through trusted proxies): 20 failures per
  15 minutes, followed by a 15-minute lock. Username-spraying attempts share
  the client budget.
- In-flight reservations prevent concurrent attempts from bypassing the check.
  A successful login clears only the account failure count, not the client
  failure count. Both account and client maps have a `maxEntries` bound and
  evict the oldest entries so memory cannot grow without limit.
- Unknown users, wrong passwords, and disabled accounts all return
  `401 AUTH_INVALID_CREDENTIALS` with the same message. Unknown users still
  perform a dummy scrypt verification. Throttling returns
  `429 AUTH_RATE_LIMITED` with `Retry-After` in seconds and does not reveal
  account existence or MFA enrollment.
- A client IP is taken from the direct peer when it is not in the trusted
  proxy list. For a trusted peer, the chain is read from right to left, the
  trusted hops are stripped, and the right-most untrusted address is used.
  Invalid, oversized, or multi-valued chains fall back to the peer address.
- MFA verification, enrollment confirmation, disable, and recovery-code
  regeneration use separate MFA budgets (8 account / 25 client failures per
  15 minutes). One-time challenges expire after 5 minutes, allow at most 5
  attempts, and are consumed atomically on success.

## 5. Opt-in local TOTP, recovery, and local reset

TOTP is **opt-in**. Password login for accounts that do not enroll it is
unchanged. The implementation uses only Node's built-in crypto and adds no
runtime dependency.

### 5.1 Flow

1. An authenticated session calls `POST /api/auth/mfa/totp/begin` with the
   current password. The server generates a 20-byte random TOTP seed (shown
   once in Base32) and an `otpauth://totp/...` URI, stored in a **pending**
   state that expires after 10 minutes.
2. `POST /api/auth/mfa/totp/confirm` submits the current 6-digit code. MFA
   becomes enabled only after successful verification, when the server also
   generates 8 one-time recovery codes. MFA is not active before confirmation.
3. After enrollment, password login returns
   `200 {mfaRequired:true, expiresInSeconds:300}` and sets only a 5-minute
   `HttpOnly` MFA challenge cookie, not a session. The client must call
   `POST /api/auth/mfa/verify` with `{code}` or `{recoveryCode}` to create a
   session.
4. `POST /api/auth/mfa/disable` requires the current password plus a current
   TOTP code or unused recovery code. `POST /api/auth/mfa/recovery/regenerate`
   requires the current password and a current TOTP code. Both rotate or
   revoke affected sessions.
5. Each recovery code works once. Regeneration invalidates all old codes.
   TOTP uses a +/-1 step window and rejects a previously consumed counter.

### 5.2 Seed and recovery-code storage

- The TOTP seed is encrypted with **AES-256-GCM** inside the user record. The
  key comes from `CALLERWIKI_MFA_KEY` or `CALLERWIKI_MFA_KEY_FILE`; a file must
  be owner-only `0600`. AAD binds `callerwiki:mfa:v1:totp:<userId>:<username>`.
  A wrong key or user cannot decrypt the seed.
- The key id is a short SHA-256 fingerprint, not the key itself. The repository
  contains no real key.
- Recovery codes are 16-character random values (about 80 bits of entropy)
  displayed in four groups. The server stores only an independent salt and
  SHA-256 hash per code plus its use time, never the plaintext.
- Challenge tokens are stored only as hashes. User records and public API
  responses never return encrypted seeds, recovery-code plaintext, or
  challenge plaintext.

### 5.3 Independent recovery and limits

- If the authenticator is lost but one unused recovery code remains, sign in
  with that code at `/api/auth/mfa/verify` and generate or save new recovery
  codes.
- If both the authenticator and all recovery codes are lost, an operator can
  run on the private host and data volume:
  `node src/server.ts auth-mfa-reset --data <data> --username <name>` with
  `CALLERWIKI_AUTH_PASSWORD` or `CALLERWIKI_AUTH_PASSWORD_FILE`. The account
  password is still verified. There is no HTTP route for this operation; it
  clears MFA/recovery codes and revokes all sessions for that user. Access to
  the server files and password already places the operator inside the trust
  boundary; this is not a remote bypass.
- If `CALLERWIKI_MFA_KEY` and its file are both lost, users with MFA enabled
  cannot complete the second factor (fail closed with `MFA_NOT_CONFIGURED`).
  Restore the key backup or use the local reset above, which does not require
  decrypting the seed. Store key and recovery-code backups separately in
  controlled storage.
- This project does not implement passkey/WebAuthn. It remains a possible
  later stage with its own browser ceremony, RP ID/Origin binding, challenge
  storage, and dependency review. If TOTP is not needed, keep it disabled and
  rely on strong unique passwords, minimally scoped tokens, rate limits, and a
  staged rollout.
- No owner password rotation is forced.

### 5.4 MFA API and CLI summary

| Entry point | Authentication | Action |
|---|---|---|
| `GET /api/auth/mfa/status` | Local session | Returns enabled/pending state, remaining recovery codes, and whether the key is configured; never returns the seed |
| `POST /api/auth/mfa/totp/begin` | Session + CSRF + current password | Generates a pending seed, displayed once |
| `POST /api/auth/mfa/totp/confirm` | Session + CSRF + code | Enables MFA only after confirmation and returns one-time recovery codes |
| `POST /api/auth/mfa/verify` | MFA challenge cookie + same origin | Exchanges a TOTP or recovery code for a session |
| `POST /api/auth/mfa/disable` | Session + CSRF + password + second factor | Disables MFA and revokes other sessions |
| `POST /api/auth/mfa/recovery/regenerate` | Session + CSRF + password + TOTP | Generates new recovery codes and invalidates old ones |
| `auth-mfa-reset` CLI | Private host + data access + account password | Local last-resort recovery with no HTTP entry point |

When MFA is enabled, the `auth-token` CLI cannot bypass it either. The
restricted process must provide `CALLERWIKI_AUTH_TOTP` or
`CALLERWIKI_AUTH_RECOVERY_CODE`. Passwords and codes are not accepted as
command-line arguments or printed by the command.

### 5.5 Self-service password change and local CLI rotation

**HTTP self-service (local owner/member session)**

- `POST /api/auth/password/change` accepts JSON
  `{currentPassword, newPassword, code?, recoveryCode?}`.
- Only `kind=session` is allowed. The common mutation guard requires a
  same-origin `Origin` or `Referer` and the session-bound `x-csrf-token`;
  API-token calls return `403`.
- The current password is checked first using the `reauth` limiter budget
  (5 account / 20 client failures per 15 minutes), then rechecked under the
  `credential:<userId>` lock. When MFA is enabled, exactly one current TOTP
  code or one unused recovery code is required, using the MFA budget (8/25).
- New-password rules: 12-128 characters, not all whitespace, at least three of
  uppercase, lowercase, digit, and symbol, no common weak password or
  single-character/short repeated pattern, and not equal to the current
  password or a case-only variation. The hash is checked again immediately
  before writing.
- On success, a single user-record write replaces the scrypt password hash,
  increments `credentialVersion`, and persists the consumed TOTP counter or
  recovery code. All sessions and all unconsumed MFA challenges for the user are
  then revoked. Session validation also checks the credential epoch, so an old
  session or challenge that races the cleanup pass is immediately invalid.
- The response contains only
  `{changed, reauthenticate, sessionsRevoked, credentialVersion, mfaChallengesRevoked, apiTokensPreserved}`;
  it never contains passwords, codes, recovery codes, or hashes. It also sets
  cookies that clear the browser session and MFA challenge.
- The Account/Security settings page adds a change-password form (current
  password, new password, confirmation, and current code or recovery code).
  Success clears the form and frontend session/document state, then returns to
  the login page with a message to sign in using the new password. An account
  with MFA still needs its second factor on the next login.
- API and MCP tokens are not rotated or revoked. Existing read, author,
  proposal, and review scoped tokens in the same data volume retain their
  capability and data scope after the password change. Revoke them separately
  through token management if needed.

**Local CLI rotation**

```bash
# Current password and MFA factor come only from restricted process env or
# owner-only files. New password may come only from CALLERWIKI_NEW_PASSWORD or
# CALLERWIKI_NEW_PASSWORD_FILE; command-line password arguments are rejected.
export CALLERWIKI_AUTH_PASSWORD_FILE=<owner-only 0600 current-password file>
export CALLERWIKI_NEW_PASSWORD_FILE=<owner-only 0600 new-password file>
# With MFA enabled, provide exactly one factor; omitting both is rejected:
# export CALLERWIKI_AUTH_TOTP=<current 6-digit code>
# export CALLERWIKI_AUTH_RECOVERY_CODE=<one unused recovery code>
export CALLERWIKI_MFA_KEY_FILE=<0600 mfa key file>   # only when TOTP is enabled
node src/server.ts auth-password-rotate --data <data-dir> --username owner
```

- `--new-password`, `--current-password`, `--password`, and equivalent
  camel-case arguments are rejected explicitly. `readBootstrapPassword` uses
  `lstat` and rejects symlinks, non-regular files, and POSIX group/other
  permission bits.
- The CLI and HTTP paths share the same `credentialVersion`, user-record
  write, and session/challenge revocation logic. Failure counts persist in the
  `authCliThrottle` collection (keyed by a username hash) in the data
  directory: five failures across independent CLI processes block the operation
  for 15 minutes. A correct password that became stale because of a concurrent
  change also records a failure. Failures never change the password or revoke
  tokens.
- `auth-token` and `auth-password-rotate` never write passwords or factors to
  standard output, errors, or audit records. Failed new-password validation,
  wrong passwords, and wrong factors leave every credential record unchanged.

### 5.6 Staged local MFA enrollment before public exposure

If an actual phone or hardware authenticator has not yet been enrolled through a
private tunnel, do not expose an unenrolled owner through the public UI first.
The recommended sequence is exercised by `tests/p4-password.test.ts` with
synthetic data:

1. **Private/loopback stage:** start only the private `compose.yaml` (and
   optional FNS), or access it through a private VPN or controlled loopback
   tunnel. `CALLERWIKI_PUBLIC_ORIGIN` is not enabled yet. Sign in as owner,
   begin TOTP in security settings, scan or enter the secret with the intended
   authenticator, confirm with a current code, and save the one-time recovery
   codes. Existing read/author scoped API tokens can be created at this stage.
2. **Stop the private entry point:** keep the data volume, the
   `CALLERWIKI_MFA_KEY` value or file, FNS, and secrets unchanged. Never put
   the MFA seed, recovery codes, or new password into the repository, logs, or
   chat.
3. **HTTPS public stage:** enable `compose.public-edge.yaml`, explicit
   `CALLERWIKI_PUBLIC_ORIGIN`, trusted proxies, secure cookies, and the
   Caddy/FRP allowlist. Log in over HTTPS, confirm the response returns only an
   `mfaRequired` challenge, then complete login with a current TOTP code or a
   single-use recovery code. Check for the `__Host-callerwiki_session` cookie
   with `Secure`.
4. **Verify native bearer access is unaffected:** before and after the switch,
   existing scoped bearer tokens continue to reach `/mcp` with the same
   capability and data scope. Do not modify or rotate those tokens for MFA.
5. **Password change:** perform `currentPassword + MFA -> newPassword` in the
   private or HTTPS settings page or through the CLI. All browser sessions and
   challenges become invalid; sign in again with the new password plus a new
   TOTP or recovery code, and confirm the old scoped API token still works.

This sequence was exercised locally with synthetic data only: private loopback
enrollment, stopping the listener, starting with an explicit public origin,
trusted proxy, and secure cookies, MFA login, and a successful `/mcp` bearer
request. It did not validate a real authenticator, a real tunnel, or a real
HTTPS client device.

## 6. FNS 3.7.2 protocol and public routes

The review is based on the upstream fixed tag 3.7.2
[router.go](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/internal/routers/router.go),
[router_api.go](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/internal/routers/router_api.go),
[REST_API.md](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/docs/REST_API.md),
and [ws_api.md](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/docs/ws_api.md).
No real FNS service was run by the local test suite.

### 6.1 HTTPS/WSS and native clients

- The official WebSocket endpoint is **`GET /api/user/sync`**, not `/api/ws`
  or a separate port 9001. After HTTP Upgrade, the client's first
  `Authorization|<token>` message authenticates the user. Native WSS clients
  must use a narrowly scoped token issued through a private FNS path; the public
  edge does not provide login, password change, or token creation.
- Native Obsidian plug-ins (desktop and Android share the official plug-in
  protocol) use `https://<FNS public host>` as the server. REST uses HTTPS and
  WebSocket automatically uses WSS when the certificate is trusted by Android
  and the proxy preserves Upgrade and does not strip `Connection`, `Upgrade`,
  `Authorization`, or `X-Client`.
- Caddy `reverse_proxy` forwards WebSocket Upgrade transparently.
  `Caddyfile.example` includes `/api/user/sync` in the exact GET allowlist and
  does not rewrite the path or strip upgrade headers.
- **Not verified locally:** real Android or desktop Obsidian, certificate
  chains, offline merging, chunked attachment uploads, or the FNS 3.7.2
  container. Protocol review and the static allowlist are not device
  acceptance.

### 6.2 Exact FNS public allowlist

The machine-readable source is `deploy/public-edge/fns-route-allowlist.json`.
`scripts/check-public-edge-policy.ts` compares it with
`Caddyfile.example` item by item so the documentation and configuration cannot
drift.

| Method | Public path | Purpose |
|---|---|---|
| GET | `/api/health`, `/api/version` | Unauthenticated read-only health/version metadata without user data |
| GET | `/api/user/info`, `/api/user/sync`, `/api/vault` | User information, official WebSocket, and vault discovery; the latter two authenticate as described by the protocol |
| GET/POST/DELETE | `/api/note` | Read, create/update, or delete notes with an authenticated user token |
| GET | `/api/notes` | Paginated note list |
| POST | `/api/note/rename` | Rename |
| PUT | `/api/note/restore` | Restore from the recycle bin |
| GET/POST/DELETE | `/api/file` | Download, upload, or delete attachments with an authenticated user token |
| GET | `/api/file/info`, `/api/files` | Attachment metadata and list |
| POST | `/api/file/rename` | Attachment rename |
| PUT | `/api/file/restore` | Restore an attachment |
| GET | `/api/folder`, `/api/folders`, `/api/folder/notes`, `/api/folder/files`, `/api/folder/tree` | Folder reads and discovery |
| POST/DELETE | `/api/folder` | Create/update or delete folders |
| GET | `/api/setting`, `/api/settings` | Read/list Obsidian `.obsidian` settings |
| POST/DELETE | `/api/setting` | Create/update or delete settings |
| POST | `/api/setting/rename` | Rename settings |

Public login and password-change routes are intentionally absent from the
default allowlist. Native WSS clients need a narrowly scoped token issued
privately; FNS accounts, tokens, and password changes are managed through a
private path, not through the public edge.

**Explicitly excluded** (public requests should receive `404`):

- `/api/user/login` and `/api/user/change_password` (public FNS login and
  password change), `/api/user/register` (registration),
  `/api/user/auth/oidc/*`, `/api/oauth/*`, `/api/webgui/config`
- `/api/admin/*` (configuration, user management, restart/upgrade/GC, WS
  clients/forced logout)
- `/api/token`, `/api/tokens*`, `/api/token/:id/*` (FNS token management)
- `/api/share*` (anonymous shares and Share-Token reads)
- `/api/mcp*` (FNS native MCP read/write endpoints)
- `/api/backup/*`, `/api/storage*`, `/api/git-sync/*`, `/api/sync-logs`,
  `/api/support`, `/api/version/probe`
- `/api/vault` write/delete/rebuild/force-delete operations;
  `/api/note/histories`, `history/restore`,
  `append/prepend/replace/frontmatter/backlinks/outlinks`, `recycle-clear`,
  and unlisted `/api/folder/*` write operations
- WebGUI/share pages such as `/`, `/webgui/*`, and `/share/*`; manage them
  through a separate private port or path, not the public FNS host

Why the policy matters:

- The only anonymous reads allowed are the `/api/health` and `/api/version`
  metadata. No anonymous note, attachment, or share data route is allowed.
- User data routes require an FNS user token. FNS users, administrators,
  CallerWiki owners, and CallerWiki's FNS service token are independent.
  CallerWiki's internal service token does not need to traverse the public FNS
  proxy; native clients use their own FNS accounts and a narrowly scoped token
  issued privately.
- FNS administration, registration, public login/password change, and token
  management use only a private VPN, loopback, or controlled management path. `render-config` continues to
  disable the `webgui-port`, `share-port`, and registration by default. The
  public proxy does not add or forge `X-Client: WebGui`; it preserves the
  native plug-in's client scope.
- The existing FNS config renderer keeps `trusted-proxies` empty (3.7.2 trusts
  loopback by default). On the Docker+FRP path the peer visible to FNS is not a
  stable public client, so XFF trust should not be enabled blindly. CrowdSec
  and firewall rules supplement the built-in FNS limiter; CallerWiki's own
  per-account and per-client limits are described in section 4. Never set FNS
  `trusted-proxies` to `*`.

## 7. Caddy, FRP, and CrowdSec generic examples

Templates live under `deploy/public-edge/`:

- `Caddyfile.example`: TLS termination, exact CallerWiki/FNS allowlists,
  security headers, deny-by-default, log rotation, and default credential
  redaction.
- `frps.toml.example` / `frpc.toml.example`: TLS and environment-supplied
  token; FRP remote proxies bind only public-VPS loopback ports
  `127.0.0.1:18787/19001`.
- `env.public-edge.example`: placeholder hostnames and environment values,
  with no real secrets.
- `crowdsec/`: Caddy JSON-log collection example and firewall-bouncer notes.

Generic steps (replace placeholders; none of these were executed by the local
automated checks):

1. On the private host, create secret files such as `secrets/fns_token`,
   `secrets/bootstrap_password`, and optionally `secrets/mfa_key`. They must be
   regular files, mode `0600`, owned by UID/GID 10001. Never place values in
   `.env`, shell history, chat, or the repository.
2. Fill private deployment environment values from
   `deploy/public-edge/env.public-edge.example`. Generate `FRP_AUTH_TOKEN` and
   inject it from the process environment or a secret manager, not a committed
   `.toml` or example file. `CALLERWIKI_PUBLIC_HOST` and `FNS_PUBLIC_HOST` use
   real public TLS names; `CALLERWIKI_PUBLIC_ORIGIN` is the canonical
   `https://` value.
3. Run `frpc.toml` on the private host and `frps.toml` plus Caddy on the public
   VPS. The public VPS allows the FRP control port only from the private host's
   fixed egress IP and opens `80/443` publicly. `proxyBindAddr=127.0.0.1` keeps
   `18787/19001` on loopback; the host firewall must not allow them.
4. Start CallerWiki/FNS with the existing deployment runbook. Example public
   overlay command:

   ```bash
   cd <checkout>/deploy
   docker compose -f compose.yaml -f compose.fns.yaml \
     -f compose.public-edge.yaml [-f compose.mfa.yaml] up -d --build
   node ../scripts/check-public-edge-policy.ts
   ```

5. Verify `https://<callerwiki-public-host>` and `https://<fns-public-host>`
   from the public edge. Start with health checks and negative checks that
   `/api/user/login`, `/api/user/change_password`, and `/api/user/register`
   return `404`, then run positive FNS native-protocol and CallerWiki MCP tests.
   Validate Caddy with `caddy validate --config ... --adapter caddyfile` and
   reload it; use the matching `frps verify`/`frpc verify` commands for the
   installed FRP version.
6. For CrowdSec, follow `deploy/public-edge/crowdsec/README.md`: collect only
   Caddy logs and enforce decisions with a host firewall bouncer. Do not
   publish CrowdSec API or management ports.

Firewall principles (examples, not automatic changes):

- Public VPS ingress: `80/tcp` and `443/tcp`; `7000/tcp` only from the private
  host's egress IP; deny everything else, especially
  `18787/19001/8787/19000`.
- Private host: `8787/19000` bind only to `127.0.0.1`; Compose publications
  never use `0.0.0.0`, `::`, or `network_mode: host`.
- FNS 3.7.2 administration, registration, public login/password change, and
  tokens are not in the public Caddy allowlist. Manage them through a loopback
  SSH tunnel or VPN.

## 8. Static policy checks and negative cases

`npm run public-edge:check` (`node scripts/check-public-edge-policy.ts`)
checks that:

- every Compose file has no host network and publishes every port with
  `host_ip` `127.0.0.1`; there is no short-syntax public publication. The public
  overlay adds no ports and forces the canonical origin, secure cookies, and
  an explicit trusted-proxy CIDR;
- Caddy has no literal plaintext public site, keeps the admin API off, does
  not log credentials, exposes only `/`, `/assets/app.css`, `/assets/app.js`,
  `/api/*`, and `/mcp` for CallerWiki, matches the JSON FNS allowlist exactly,
  denies unmatched paths on both hosts, and excludes public login and
  password change, registration, management, tokens, shares, backups, storage,
  git-sync, native MCP, and WebGUI routes;
- FRP binds its proxy listener to loopback, enables TLS, allows only
  `18787/19001`, never maps `8787/19000` directly to a public port, and takes
  its token from the environment template;
- the public environment example uses an HTTPS origin, secure cookies, a
  non-wildcard trusted proxy, placeholder hostnames, and CrowdSec log paths
  that match Caddy's output.

`tests/p4-public-edge-policy.test.ts` mutates the templates (public host IP,
added port, public login/password-change route, registration/management route,
removed `404`, wildcard proxy, credential logging, direct FRP port) and asserts
that the policy rejects each change.

## 9. Validation plan and limits

### 9.1 Checks executed in this repository

- The default Node test suite (110 total: 99 passed, 11 optional external
  compiler tests skipped, 0 failed) covers TOTP RFC 6238 vectors, AES-256-GCM
  seed and user binding, recovery-code hashing and single use, pending
  enrollment, replay rejection, MFA disable/regenerate/local reset,
  missing-key fail-closed behavior, API-token/MCP independence, fail-closed
  public startup configuration, `__Host-`/Secure cookies,
  Host/Forwarded/Origin/CSRF negative cases, XFF spoof resistance, per-account
  distributed and per-client throttling with `Retry-After`, bounded limiter
  maps, malformed/oversized request framing, audit/log redaction, FNS allowlist
  exactness, and policy rejection of unsafe templates.
- Password rotation tests reject missing CSRF, wrong current passwords, wrong
  MFA factors, weak passwords, and password reuse. They verify that successful
  rotation invalidates old sessions and outstanding MFA challenges, that the
  new password plus a new factor can log in, and that read/author scoped MCP
  tokens remain usable. They also cover concurrent rotations (only one commits,
  and a stale session cannot commit), CLI restricted files/environment,
  rejection of command-line password arguments, persistent failure throttling,
  single-use recovery codes, and no credential change on a wrong factor. A
  staged loopback-MFA to public-HTTPS login and existing bearer access through
  `/mcp` are covered, as are UI entry points and re-login state clearing.
- `npm run public-edge:check` runs the static policy assertions.
- `node --check assets/app.js` checks the browser asset syntax.

The local suite does **not** run Docker, Caddy, FRP, or CrowdSec, connect to a
real FNS service, or exercise Android/Obsidian devices, real network paths, or
real model requests.

### 9.2 Independent validation required before public exposure

1. `docker compose config`, build/start, `/api/health/live|ready`, and
   data-volume/secret ownership, non-root, and read-only-root behavior.
2. `caddy validate`, FRP `verify`, certificates/ACME/DNS, Caddy log
   redaction, CrowdSec decisions, and the firewall bouncer.
3. From the public network, confirm that `8787/19000/18787/19001/7000` are
   unreachable and that FNS `/api/user/login`, `/api/user/change_password`,
   `/api/user/register`, `/api/admin/*`, `/api/token*`, `/api/share*`,
   `/api/mcp*`, and `/api/webgui/*` all return `404`; confirm non-allowlisted
   CallerWiki paths also return `404`.
4. Negative tests for Host/Forwarded/Origin spoofing, left-most XFF spoofing,
   duplicate cookies, missing CSRF, login throttling with `Retry-After`, and
   consistent responses for unknown accounts.
5. With a real FNS 3.7.2 instance, disable registration, create an isolated
   user and vault, and issue a narrowly scoped token through a private path.
   Then connect desktop and Android Obsidian clients using HTTPS + WSS at
   `/api/user/sync`. Verify notes, attachments, and reconnect behavior; keep
   login, password change, and management on a private path.
6. With a compatible external MCP client, use publicly exposed minimally
   scoped bearer tokens for read, source write, proposal, and independent
   review. Verify that revocation takes effect immediately and MFA does not
   block API tokens.
7. If TOTP is enabled, test enrollment, confirmation, logout/login, recovery
   codes, regeneration, disable, wrong/replayed codes, fail-closed behavior
   after key loss, and local `auth-mfa-reset`. Confirm that no owner password
   rotation is forced.
8. Test real browser and CLI password rotation: current password plus MFA,
   negative cases for CSRF, password, and factor, rejection of weak passwords
   and reuse, invalidation of old sessions and outstanding challenges, login
   with the new password plus MFA, and continued access for existing scoped
   API/MCP tokens. Enroll MFA privately before switching to HTTPS, as described
   in section 5.6.
9. Back up keys, recovery codes, and data volumes, restore them through the
   deployment runbook, and verify MFA, sessions, API tokens, and withdrawn
   content afterward.

## 10. Staged rollout and unverified items

Recommended order: **private/loopback baseline** -> **FNS with registration
disabled and management private; native Obsidian against a test vault** ->
**exact public FNS allowlist + WSS** -> **public CallerWiki HTTPS with secure
cookies, Origin/CSRF checks, and throttling** -> **optional TOTP with a
recovery drill** -> **CrowdSec/firewall policy** -> **controlled monitoring and
backup drills before expanding traffic**. If any stage fails, return to the
last validated image/configuration and its compatible data backup. Loopback or
static-policy success is not public acceptance.

Unverified items and limits:

- No local run of Docker, Caddy, FRP, or CrowdSec; template syntax must be
  checked against the versions installed in the real environment.
- No connection to a real FNS 3.7.2 service and no real Android/desktop
  Obsidian validation of WSS, chunked attachments, or offline merging. Upstream
  still uses last-write-wins/non-strong consistency semantics for WebSocket
  and attachment operations.
- No passkey/WebAuthn support; TOTP is opt-in. Losing all MFA material without
  access to local data and the account password has no remote recovery path;
  this is a security boundary, not a defect.
- FNS native MCP, administration, registration, public login and password
  change, token management, shares, backups, storage, and git-sync are not
  public. Any future need for one of
  them requires a separate review and allowlist/test change; do not open
  `/api/*` broadly.
- Real certificates/ACME, CrowdSec hub downloads, mobile trust chains, and
  privacy/data-retention policy were not validated here.
