# Optional External Compiler Integration

CallerWiki's optional compiler adapter can send explicitly approved source
revisions to a separately supplied `llm-wiki-compiler` 1.8.0 CLI and turn its
review output into pending knowledge candidates. It is not required for the
default caller-model workflow.

This repository does **not** bundle or install the upstream compiler, its
package lockfile, its dependency tree, any SDK, or a compiler container image.
The adapter code is original to this project; the upstream CLI is an external
dependency that an operator must obtain and review independently. The upstream
package is MIT, but its dependency graph contains components with separate or
proprietary terms. Complete that licensing review before installing or
redistributing it. See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Runtime location

By default the adapter looks for:

```text
compiler-runtime/node_modules/llm-wiki-compiler/package.json
compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js
```

The package must identify itself as `llm-wiki-compiler` at version `1.8.0`.
An operator can supply the CLI path explicitly with
`CALLERWIKI_COMPILER_CLI_PATH`. The optional Compose overlay mounts a
user-supplied compiler-runtime directory read-only at
`/app/compiler-runtime`; it does not build or download one.

Never commit `node_modules/`, a locally generated lockfile, or an upstream
runtime directory. If this location is absent, the compiler is reported as
unavailable and production compilation returns a stable configuration error.
It never silently falls back to the deterministic mock compiler or to a
server-side model without configuration.

## Configuration

The adapter reads only its own `CALLERWIKI_COMPILER_*` variables from the
server process environment:

| Variable | Required | Behavior |
|---|---|---|
| `CALLERWIKI_COMPILER_PROVIDER` | yes | Only `anthropic` is accepted |
| `CALLERWIKI_COMPILER_MODEL` | yes | Operator-selected model identifier |
| `CALLERWIKI_COMPILER_BASE_URL` | yes | Provider-compatible endpoint; public addresses require HTTPS; no embedded credentials, query, or fragment |
| `CALLERWIKI_COMPILER_API_KEY_FILE` | yes | Owner-only regular secret file; no inline key variable; POSIX mode must be 0600 and symlinks are rejected |
| `CALLERWIKI_COMPILER_CLI_PATH` | no | Explicit path to the external 1.8.0 CLI |
| `CALLERWIKI_COMPILER_TIMEOUT_MS` | no | Hard per-run timeout, default 120000 ms |
| `CALLERWIKI_COMPILER_MAX_SOURCES` | no | Maximum approved sources per run, default 16 |
| `CALLERWIKI_COMPILER_MAX_SOURCE_BYTES` | no | Maximum normalized bytes per source |
| `CALLERWIKI_COMPILER_MAX_TOTAL_BYTES` | no | Maximum total approved bytes |
| `CALLERWIKI_COMPILER_WORK_DIR` | no | Temporary work root; cleaned after each run |

Use a credential issued for this endpoint, not a user account password, an FNS
token, or a credential copied from another client. Error messages contain
stable codes and numeric details; they do not echo upstream messages, prompts,
paths, or the key.

## Explicit egress consent

Configuration makes the feature available; it does not approve any source for
egress.

1. A reviewer opens the compile panel. It lists current readable sources with
   document IDs, revisions, path/scope metadata, and policy reasons. It does
   not return source bodies, prompts, or credentials.
2. Only locally eligible sources can be selected. Sources with a suspected
   credential, a suspected prompt injection, no usable scope, or excessive
   size are shown as excluded with stable reason codes. The check is repeated
   when consent is stored and immediately before compilation.
3. The reviewer confirms specific `docId@revision` pairs. Consent is bound to
   the source review, provider, model, and endpoint fingerprint.
4. Editing, deleting, or narrowing a source invalidates that consent. A model
   or endpoint change also invalidates it. Compilation then fails with a
   consent-stale/configuration-mismatch error and no provider request occurs.
5. Revoking consent blocks future egress but does not delete already published
   knowledge. Withdraw published knowledge separately.

The API uses the existing reviewer session and CSRF/origin rules:

- `GET /api/compiler/status`
- `POST /api/compiler/consent` with `{ "sources": [{ "docId", "revision" }] }`
- `POST /api/compiler/consent/revoke`
- `POST /api/compiler/dry-run`
- `POST /api/compile`
- `POST /api/compiler/cancel`

The maintenance CLI has matching local commands (`compiler-status`,
`compiler-consent`, `compiler-dry-run`, `compiler-compile`,
`compiler-cancel`, and `compiler-revoke-consent`). Local `--principal` values
are synthetic demo identities, not production authentication. The real
production entry point is the authenticated reviewer session/API.

## Run staging and candidate handling

Each run creates an isolated temporary directory. Only the approved,
normalized Markdown copies and fixed compiler guard instructions are placed
in the project input. Attachments are not sent. The child process:

- receives an explicit argument vector and a minimal environment;
- does not inherit unrelated user credentials, provider keys, or profiles;
- has a hard timeout and can be cancelled;
- has its temporary project removed after success, failure, cancellation, or
  timeout.

The adapter reads only the upstream candidate JSON. A live wiki page emitted
by the upstream tool is rejected rather than imported. Candidate citations
must resolve to an approved source revision, current line range, and matching
quote hash; evidence from YAML frontmatter, unknown sources, or out-of-range
lines causes quarantine. Multi-source candidates use the strict intersection of
source scopes and require identical `appliesTo` values.

The deterministic mock compiler remains separate. A successful external run
produces pending candidates with an upstream engine marker, model/provenance
metadata, checks, and possible quarantine reasons. A reviewer must approve each
candidate through the normal review path; compilation never writes published
items directly. If an approved source revision is compiled and a previously
supported concept disappears, the adapter may propose a withdrawal candidate,
which also requires review.

## Status, cancellation, and recovery

Run records move through `running`, `succeeded`, `failed`, `cancelled`, and
`dry-run` states with stable error codes. Dry-run validates the plan without a
provider request. Cancellation aborts the child and imports no partial output.
A second active compile in the same process is rejected; use one writer per
data directory. A source or consent mismatch must be resolved by re-reading
and re-consenting, not by retrying a stale job.

## Limitations

- Only the configured `anthropic`-compatible endpoint is supported. Real model
  quality, cost, rate limits, and provider compatibility are not proven by
  loopback synthetic tests.
- No embeddings, semantic search, arbitrary tool calls, or live wiki import is
  implemented.
- The prompt-injection and credential checks are conservative heuristics, not
  complete classifiers. Human review remains the release gate.
- The optional Compose overlay has been checked by static tests only in this
  candidate; a real Docker/Linux build with a user-supplied runtime requires
  independent verification.
