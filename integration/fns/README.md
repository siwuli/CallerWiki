# Optional FNS Integration Fixture

This directory provides an optional local development setup for evaluating the
FNS adapter against a separate FNS 3.7.2 instance. It is not required by the
default caller-only workflow and it is not a production runbook.

## Upstream boundary

The fixture refers to `haierkeys/fast-note-sync-service` at the fixed upstream
tag `3.7.2`; it does not vendor that project. The upstream repository is
Apache-2.0 licensed. Review the upstream source and license before obtaining or
running it:

- https://github.com/haierkeys/fast-note-sync-service/tree/3.7.2
- https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/LICENSE

The optional compiler is a separate integration and is not installed here.

## Local setup

1. Obtain the upstream 3.7.2 source and its `config/config.yaml` into a
   directory you control, outside version control.
2. Render a local config with fresh signing keys. The output can contain
   generated signing keys, so keep it untracked and owner-readable:

   ```sh
   node integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out integration/fns/runtime/fns/config/config.yaml \
     --registration enabled
   ```

   Use `--registration disabled` after the one-time bootstrap. The renderer
   reuses existing generated keys and exits with an error if expected upstream
   fields are missing.

3. Start only the isolated FNS service:

   ```sh
   docker compose -f integration/fns/compose.yaml up -d
   docker compose -f integration/fns/compose.yaml ps
   curl -fsS http://127.0.0.1:19000/api/health
   ```

4. From a loopback-only or private administrative path, use the upstream FNS
   interface to create an isolated vault and a manual service token with the
   minimal permissions described in
   [the FNS guide](../../docs/fns-operations.md). Never use a login token as a
   service token, and never place the token in this repository.
5. Point a local `CALLERWIKI_FNS_URL` at `http://127.0.0.1:19000`, set
   `CALLERWIKI_FNS_VAULT`, and supply the token through
   `CALLERWIKI_FNS_TOKEN` or `CALLERWIKI_FNS_TOKEN_FILE`. Run a read-only smoke
   check before any write:

   ```sh
   npm run fns:read
   ```

## Boundaries

- Use synthetic notes only. Do not connect this fixture to real notes, accounts,
  vaults, or production FNS data.
- FNS is published on host loopback only. Do not change the bound address to a
  wildcard or add host networking.
- FNS companion clients and WebSocket sync are not covered by this repository's
  automated checks. FNS attachment writes remain last-write-wins; do not let
  multiple clients edit the same attachment or note concurrently.
- Runtime data created below `integration/fns/runtime/` is ignored by Git and
  must not be committed.
