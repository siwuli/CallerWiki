# Self-Hosted Deployment Runbook

This runbook describes a single-host, caller-model deployment on Linux with
Docker Engine and Compose v2. The default stack does not include a server-side
model or API key: connected MCP clients use their own models. FNS 3.7.2 is an
optional authoritative source in the same private stack.

The templates and tests in this candidate are a reviewed starting point, not a
claim that a real deployment has been executed. Validate the image,
proxy, FNS version, credentials, and backup process in a controlled environment
before using anything important.

## Topology and security defaults

| Component | Default | Boundary |
|---|---|---|
| `callerwiki` | `compose.yaml` | Caller-only image; no third-party runtime dependencies and no compiler runtime; UID/GID 10001; read-only root filesystem |
| `fns` | optional `compose.fns.yaml` | Fixed upstream 3.7.2 image; separate vault/auth; UID/GID 10001; read-only root; internal network; no default account, password, vault, or token |
| Optional compiler | external only | A user-supplied runtime mounted read-only into the service; never installed by the image; requires explicit egress consent |

- CallerWiki publishes `127.0.0.1:8787`. FNS publishes `127.0.0.1:19000`.
  Do not use `0.0.0.0`, `::`, wildcard DNS, or host networking for either.
- Remote access requires a reviewed private TLS reverse proxy or private VPN.
  Set explicit `CALLERWIKI_ALLOWED_HOSTS` and
  `CALLERWIKI_ALLOWED_ORIGINS` values. Set `CALLERWIKI_SECURE_COOKIES=1` only
  after a trusted TLS terminator has been checked.
- Secrets come from owner-only files and the client's own environment or
  secret manager. Compose uses long-form secret entries with UID/GID 10001 and
  container mode 0400. Host files should be regular files, mode 0600, owned by
  UID 10001, and must never be committed.
- FNS is the only human-editable source authority. The CallerWiki `/data`
  volume is a recoverable mirror plus candidates, review state, authentication
  hashes, and attachment blobs. It is not an FNS backup.
- The optional compiler CLI is not distributed. Its upstream and transitive
  licensing must be reviewed before an operator supplies it. See
  [the compiler guide](compiler-operations.md).

## Prerequisites

- Linux Docker Engine and Compose v2 on the deployment host.
- Node.js 24 or newer on the administration host for rendering configuration.
- The upstream FNS 3.7.2 `config/config.yaml` obtained separately under its
  Apache-2.0 terms, stored outside Git.
- A private TLS reverse proxy/VPN plan, restricted secret storage, and a backup
  destination separate from the runtime volume.
- No real data in the first test vault. Begin with synthetic notes only.

## Prepare the stack

From `deploy/`:

```sh
export COMPOSE_FILES="-f compose.yaml -f compose.fns.yaml"
cp .env.example .env
```

Edit `.env` (never commit it):

- `CALLERWIKI_FNS_URL=http://fns:9000` for the in-network FNS service;
- `CALLERWIKI_FNS_VAULT=<the single production vault you create in FNS>`;
- `CALLERWIKI_ALLOWED_HOSTS=127.0.0.1:8787,localhost:8787,<private-wiki-host>`;
- `CALLERWIKI_ALLOWED_ORIGINS=http://127.0.0.1:8787,http://localhost:8787,https://<private-wiki-host>`;
- `CALLERWIKI_SECURE_COOKIES=1` only behind verified TLS;
- FNS bind paths and, if changed, `FNS_PUBLISHED_PORT` stay explicit.

Do not put a token or password in `.env`. Create the protected directories and
only the secret file you can populate from a trusted secret store:

```sh
umask 077
install -d -m 0700 secrets fns/config fns/storage
install -m 0600 -o 10001 -g 10001 /dev/null secrets/bootstrap_password
install -m 0600 -o 10001 -g 10001 /dev/null secrets/fns_token
```

Generate the owner bootstrap password with a trusted tool and write it directly
to the owner-only file; do not echo it into shell history, logs, or chat. The
FNS service token will be added after the one-time FNS bootstrap below.

## One-time FNS bootstrap

1. Render a local FNS config with fresh signing keys and registration enabled
   for the first bootstrap. The output is ignored by Git and may contain
   signing keys, so keep it owner-only:

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration enabled
   ```

   The renderer refuses missing expected fields and reuses existing generated
   signing keys on later runs. It never prints keys.

2. Start only FNS from loopback and check health:

   ```sh
   docker compose $COMPOSE_FILES up -d --no-deps fns
   docker compose $COMPOSE_FILES ps fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

3. Use the FNS 3.7.2 official management entry/API through a loopback or private
   administrative path to create an isolated automation account, one production
   vault, and a manual **service token** (`issueType=2`). Do not use a login
   token. Grant only the target vault, REST client access, and the minimal
   permissions described in [the FNS guide](fns-operations.md): normally
   `note_r,file_r`, adding `note_w` only if CallerWiki will edit sources. Do
   not grant administrative, other-vault, or attachment-write permission.
   Store the token only in the protected `secrets/fns_token` file.

   The renderer disables the FNS web UI and share ports by default. If the
   selected FNS version's management interface requires an extra port, expose
   it temporarily to loopback or a private proxy, complete the bootstrap, then
   close it and recreate FNS. Never publish the management interface publicly.

4. Disable registration while keeping the same signing keys, recreate FNS, and
   confirm health again:

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration disabled

   docker compose $COMPOSE_FILES up -d --no-deps --force-recreate fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

The `deploy/fns/config`, `deploy/fns/storage`, and `deploy/fns/backup`
directories are ignored by Git.

## Initialize and start CallerWiki

Run the one-time owner bootstrap. The image entry point is `serve`, so this
command explicitly overrides it with `node`. The password comes from the
mounted owner-only file and is never printed:

```sh
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node callerwiki \
  src/server.ts auth-bootstrap --data /data --username owner \
  --name "Wiki owner" --scopes team:alpha,team:beta,team:gamma
```

Replace the sample `team:*` scopes with your own. The command refuses a second
owner creation.

Start the stack. Run one synchronization if the first readiness check has no
successful sync state yet; then check liveness and readiness:

```sh
docker compose $COMPOSE_FILES up -d --build
docker compose $COMPOSE_FILES exec callerwiki node src/server.ts fns-sync --data /data
docker compose $COMPOSE_FILES ps
curl -fsS http://127.0.0.1:8787/api/health/live
curl -fsS http://127.0.0.1:8787/api/health/ready
```

`/api/health/live` only reports that the process is alive and does not depend
on FNS. `/api/health/ready` checks local owner state and the latest FNS sync
state without contacting FNS on every probe. Do not use `x-demo-principal` or
`--mode demo` in production.

## Issue minimal tokens

Prefer the owner's Accounts and Tokens page. If the server is private and you
need a one-time CLI issuance, the output includes a raw token exactly once;
move it directly into the client's secret store:

```sh
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -e CALLERWIKI_AUTH_PASSWORD_FILE=/run/secrets/bootstrap_password callerwiki \
  src/server.ts auth-token --data /data --username owner --label "MCP read" \
  --capabilities knowledge:read --scopes team:alpha
```

Issue separate tokens for authoring (`sources:read,sources:write`), proposals
(`proposals:write`), and independent review (`proposals:review`). The default
is read-only. Never combine all capabilities in a general-purpose token.
Revocation takes effect on the next request. Client setup is in
[the caller MCP guide](caller-mcp.md).

## Private access

- CallerWiki: terminate TLS for `https://<private-wiki-host>` at a reviewed
  reverse proxy and forward to `127.0.0.1:8787`. Preserve the external Host and
  include that exact host/origin in the allowlists.
- FNS/native clients: terminate TLS for a separate private host and forward to
  `127.0.0.1:19000`, or use a private VPN. Native FNS clients use their own FNS
  account, not the CallerWiki owner or MCP token.
- Do not expose ports 8787 or 19000 directly to the public Internet. Reverse
  proxy files, DNS, firewall rules, and certificates are deployment-specific
  and are not included in this repository.
- For public HTTPS exposure, follow
  [the public HTTPS hardening guide](public-https-hardening.md) and use
  `deploy/compose.public-edge.yaml` with the Caddy/FRP/CrowdSec examples in
  `deploy/public-edge/`. Set the canonical HTTPS origin, trusted-proxy CIDR,
  secure cookies, and explicit Host/Origin allowlists, then run
  `npm run public-edge:check`. FNS registration and management stay private;
  the public FNS host exposes only the exact reviewed protocol allowlist. These
  templates are statically checked here, not run in Docker or accepted for a
  real public deployment.

## FNS-native source workflow

1. In a test vault, use the FNS 3.7.2 companion client or API with an isolated
   FNS account to create synthetic Markdown files and attachments.
2. Source files need stable frontmatter IDs, title, type, access scopes,
   `appliesTo`, and explicit attachment references. Keep paths out of reserved
   tool directories such as `.obsidian`, `.trash`, and `node_modules`.
3. From an authenticated reviewer session, request an FNS synchronization, or:

   ```sh
   docker compose $COMPOSE_FILES exec callerwiki node src/server.ts fns-sync --data /data
   ```

4. Verify through a read-only MCP token that only in-scope knowledge is
   returned. FNS attachment writes and offline merges do not provide a strong
   cross-client revision lock, so avoid concurrent editing of the same
   attachment or note.

FNS companion-client behavior, WebSocket/offline merging, and attachment
conflict handling have not been executed by this candidate's tests.

## Backup, verification, and restore

### Backup boundary

- Stop CallerWiki and FNS, or use an atomic storage snapshot. The backup tool
  refuses when a CallerWiki lock is held; it is not a hot-backup tool.
- CallerWiki backups include `vault/`, `.callerwiki-state/` (authentication
  hashes, candidates, review state, source/item history, attachment blobs), and
  other sensitive runtime state. The manifest records only relative path, byte
  count, and SHA-256. The backup itself needs restricted storage.
- FNS configuration and storage are a separate authority: after stopping FNS,
  preserve `fns/config`, `fns/storage`, the FNS signing keys, and the protected
  service token according to FNS's own procedures. Include FNS-persisted files
  such as `.server_uuid`; follow upstream documentation for the complete set.
  Do not treat a CallerWiki backup as an FNS backup.

From `deploy/` with the stack stopped:

```sh
install -d -m 0700 -o 10001 -g 10001 backup restore
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -v "$PWD/backup:/backup" callerwiki \
  scripts/backup.ts backup --data /data --out "/backup/callerwiki-<timestamp>"
sudo tar -C . -czf "backup/fns-<timestamp>.tgz" fns/config fns/storage
```

### Verify and restore an isolated copy

```sh
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -v "$PWD/backup:/backup:ro" callerwiki \
  scripts/backup.ts verify --backup "/backup/callerwiki-<timestamp>"

docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -v "$PWD/backup:/backup:ro" -v "$PWD/restore:/restore" callerwiki \
  scripts/backup.ts restore --backup "/backup/callerwiki-<timestamp>" --data /restore
```

The restore tool writes only to a new or empty directory and rejects
overwrites, manifest entries not covered by verification, symlinks, traversal,
and hash mismatches. After restoring, start an isolated service and run
`fns-sync`, health checks, an owner login, candidate/item checks, attachment
checks, and a read-only query before replacing a live volume.

FNS restore is a separate operation: with FNS stopped, restore `fns/config` and
`fns/storage` into empty directories, correct ownership to 10001:10001 and
owner-only modes, start only FNS, check its health, and verify the vault,
revisions, and attachments through an FNS account/service token. Only then
start CallerWiki.

An older CallerWiki backup may contain knowledge that was later withdrawn.
Restoring it does not republish FNS history and must not automatically make
withdrawn items live again. Review the restored review state against the
current FNS authority and explicitly withdraw anything that should remain
withdrawn.

## Upgrade and rollback

1. Record the current Git revision, image ID/digest, FNS image tag and digest,
   and a verified backup. Keep the previous caller image available.
2. Build the caller-only image. The default build must not run npm or contain
   a compiler runtime. Add a server-side compiler only by reviewing terms and
   mounting a separately supplied runtime with `compose.compiler.yaml`.
3. Start the new stack, check `ps`, liveness/readiness, MCP `tools/list`, and a
   minimal read-only query. Upgrade FNS separately with a fixed tag/digest,
   upstream migration notes, and a verified FNS backup; never downgrade a
   database in place.
4. On failure, stop the service, restore the previous image and a compatible
   data backup, then verify again. Do not re-publish withdrawn items from
   `itemVersions`; preserve tombstones and audit history.

## Credential rotation and health

- To rotate the FNS service token, issue a new minimal token in FNS, update the
  owner-only `secrets/fns_token`, and recreate the `callerwiki` service. Check
  readiness and a synthetic read/write only; then revoke the old token.
  `secrets/bootstrap_password` is only for one-time owner bootstrap/token
  issuance, not an FNS token. Use distinct secrets for the FNS account and the
  CallerWiki owner.
- To change a private host or origin, edit only the explicit allowlists and
  `CALLERWIKI_SECURE_COOKIES` in `.env`, recreate `callerwiki`, and test a wrong
  Host (421) and wrong Origin (403). Never replace an allowlist with a wildcard.
- Liveness is `/api/health/live`. Readiness is `/api/health/ready`. The UI's
  maintenance panel reads compiler status and must continue to say that caller
  MCP works when the optional server compiler is absent.

```sh
export CALLERWIKI_BASE="https://<private-wiki-host>"
curl -fsS "$CALLERWIKI_BASE/api/health/ready"
curl -fsS "$CALLERWIKI_BASE/api/health"
curl -fsS "$CALLERWIKI_BASE/mcp" \
  -H "Authorization: Bearer ${CALLERWIKI_READ_TOKEN}" \
  -H "Content-Type: application/json" -H "Accept: application/json" \
  -H "MCP-Protocol-Version: 2026-07-28" \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

See [the caller MCP guide](caller-mcp.md) for client configuration and
[the credential inventory guide](credential-inventory.md) for the secret-free
reference schema.

## Optional server compiler

The source adapter can invoke a separately installed
`llm-wiki-compiler@1.8.0` when an operator supplies it at
`compiler-runtime/node_modules/llm-wiki-compiler`. No manifest, lockfile,
dependency tree, SDK, or compiler image is included. Review all upstream and
transitive license terms before installing it.

If the maintainer approves that use, set the compiler variables and key file,
install the CLI outside version control, and mount the runtime read-only with
the optional overlay:

```sh
CALLERWIKI_COMPILER_RUNTIME_DIR=../compiler-runtime \
  docker compose -f compose.yaml -f compose.fns.yaml -f compose.compiler.yaml up -d --build
```

The compiler overlay must keep loopback-only port publication and require
explicit per-revision consent. Removing the overlay and its environment must
leave the caller workflow working with an explicit compiler-unavailable state.

## Unverified items and limitations

- The repository does not claim a real Docker build, Compose runtime, FNS
  container run, Linux package install, TLS proxy, or FNS digest verification.
  Its deployment tests are static and use synthetic data.
- Private DNS, firewall rules, certificate management, reverse proxy headers,
  real FNS accounts/vaults/service tokens, and real third-party MCP clients
  require independent verification.
- FNS companion-client WebSocket/offline merge and attachment last-write-wins
  behavior remain upstream limitations. Avoid concurrent edits.
- A restored backup can contain state that was later withdrawn; reconciliation
  against the current FNS authority is required.
- The optional compiler's licensing and external runtime remain a release
  decision, not a cleared dependency of this candidate.
