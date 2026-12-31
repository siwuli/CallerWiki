# Optional FNS 3.7.2 Compose Overlay

The `deploy/compose.fns.yaml` overlay adds a separately managed
`haierkeys/fast-note-sync-service` 3.7.2 container to the loopback-only
CallerWiki stack. It is optional. The base caller-only Compose stack and the
caller MCP workflow do not require it.

The FNS project is Apache-2.0 licensed and is not vendored here. Review the
upstream source and license, then supply the upstream configuration yourself.
See [the integration notes](../integration/fns/README.md).

## Prerequisites

- Linux with Docker Engine and Compose v2.
- Node.js 24 or newer on the host for the config renderer.
- The upstream FNS 3.7.2 `config/config.yaml` stored outside Git.
- A private TLS reverse proxy or VPN if access is needed beyond loopback.
- No real notes in the test vault.

The overlay fixes the FNS image tag to `3.7.2`. It does not pin an image digest
because digest selection is a deployment-owner decision; record and verify the
digest before using the image in a sensitive environment.

## Prepare directories and secrets

From `deploy/`:

```sh
umask 077
install -d -m 0700 secrets fns/config fns/storage
```

The container examples run as UID/GID 10001 and require an owner-only secret
file for the FNS service token. Create the file through your secret-management
process; do not echo the value into shell history, logs, or the repository.
The host file should be mode 0600 and readable by UID 10001.

Copy `.env.example` to `.env` and adapt at least:

- `CALLERWIKI_FNS_URL=http://fns:9000`
- `CALLERWIKI_FNS_VAULT=<the one vault you create in FNS>`
- `CALLERWIKI_ALLOWED_HOSTS` and `CALLERWIKI_ALLOWED_ORIGINS` for the explicit
  private host names you use
- `CALLERWIKI_SECURE_COOKIES=1` only after a trusted TLS terminator is verified

Do not write an FNS token or owner password into `.env`.

## Bootstrap FNS once

1. Render a deterministic local config with generated signing keys. Use an
   output path under `deploy/fns/config/`, which is ignored by Git:

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration enabled
   ```

   The renderer refuses unknown-upstream fields and fails if required fields
   are missing. It reuses existing generated signing keys on later runs and
   never prints them.

2. Start only FNS and check its loopback health endpoint:

   ```sh
   docker compose -f compose.yaml -f compose.fns.yaml up -d --no-deps fns
   docker compose -f compose.yaml -f compose.fns.yaml ps fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

3. Use the FNS 3.7.2 management interface through a loopback or private path to
   create a dedicated automation account, one production vault, and a manual
   service token. Do not use a login token. Grant only the target vault and the
   minimal read/write permissions described in
   [the FNS guide](fns-operations.md). Store the token in the protected file
   read by `CALLERWIKI_FNS_TOKEN_FILE`.

   If the selected FNS version's management UI requires an extra port, expose
   it temporarily only to loopback or a private proxy, then close it and
   recreate FNS after bootstrap. Never publish the management UI publicly.

4. Disable registration while retaining the generated signing keys, then
   recreate only FNS:

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration disabled
   docker compose -f compose.yaml -f compose.fns.yaml up -d --no-deps --force-recreate fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

## Start the stack

Initialize the CallerWiki owner once using the bootstrap command and secret
file, then start the callers-only container and FNS:

```sh
docker compose -f compose.yaml -f compose.fns.yaml run --rm --no-deps \
  --entrypoint node callerwiki src/server.ts auth-bootstrap \
  --data /data --username owner --name "Wiki owner" \
  --scopes team:alpha,team:beta,team:gamma

docker compose -f compose.yaml -f compose.fns.yaml up -d --build
curl -fsS http://127.0.0.1:8787/api/health/ready
```

The `team:*` values are examples and should be replaced with your own scopes.
`auth-bootstrap` refuses to run again after an owner exists. Readiness requires
an initialized owner and a successful initial FNS synchronization.

## Network and security boundaries

- FNS is published only on host loopback (`127.0.0.1:19000`). The app stays on
  host loopback (`127.0.0.1:8787`). Do not bind either to a wildcard address or
  use host networking.
- The FNS overlay uses a separate internal network. FNS has no public network
  and no outbound Internet path.
- FNS data and config directories are host bind mounts owned by UID 10001 and
  are ignored by Git. Back them up separately from CallerWiki state.
- The FNS container runs read-only with dropped capabilities and a no-new-
  privileges policy. Only the upstream service and a private proxy should be
  able to reach its port.
- Real FNS containers, TLS reverse proxies, companion clients, WebSocket sync,
  attachment recovery, and digest pinning remain operator verification items;
  the repository's tests only inspect configuration and synthetic fixtures.

See [the FNS integration guide](fns-operations.md) for token and sync rules.
