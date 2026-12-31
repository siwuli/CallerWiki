# Caller MCP Operations and Security

The caller-model workflow lets a compatible MCP client use **its own model** to
read scoped sources, draft or conditionally edit sources, submit knowledge
candidates, and review candidates. The CallerWiki server provides deterministic
storage, authorization, revision checks, evidence validation, review lifecycle,
and audit state. It does not call a server-side LLM for this workflow and does
not need a server model API key.

The optional external compiler is independent of this path. If it is not
configured, the caller workflow remains available.

## Transport and protocol

- Endpoint: `POST /mcp` on the same server and host/origin boundary as `/api`.
- Transport: Streamable HTTP JSON responses (`application/json`). There is no
  server-sent SSE stream, no server-initiated request, and no `GET`/`DELETE`
  transport.
- Session model: stateless per request. Every request authenticates the bearer
  token and checks revocation, capabilities, and data scopes again.
- Supported protocol versions: `2025-03-26`, `2025-06-18`, `2025-11-25`, and
  `2026-07-28`.
- Supported methods include `initialize`, `notifications/*`, `ping`,
  `tools/list`, `tools/call`, `resources/list`, `resources/read`, and
  `resources/templates/list`.
- Body limit: 1 MiB; response limit: 4 MiB; a returned source copy is limited
  to 512 KiB. `list_sources` returns at most 20 matches and candidate lists at
  most 50 entries.
- JSON-RPC batch arrays are rejected. MCP sampling, elicitation, and arbitrary
  URL or filesystem tools are not supported.

Authentication is only `Authorization: Bearer <callerwiki_pat_...>`. Cookie
sessions, URL query tokens, and demo principal headers are not accepted by the
HTTP MCP endpoint. A revoked token fails on the next request.

The server does not set a wildcard CORS policy. Clients that send an `Origin`
must match the configured allowlist; the `Host` must also pass the existing
allowlist. Remote deployment should use a loopback-bound backend behind a
private TLS reverse proxy or VPN, never a public wildcard bind.

## Capabilities and tools

| Capability | Tools | Boundary |
|---|---|---|
| `knowledge:read` | `search_knowledge`, `get_item`, `get_related`, `get_context_pack`, read-only resources | Published knowledge only; cannot read sources, candidates, or review state |
| `sources:read` | `list_sources`, `get_source` | Current, accessible, policy-safe source metadata and lines |
| `sources:write` | `create_source`, `update_source` | Conditional writes through the configured FNS authority; no delete, rename, batch, or clear tool |
| `proposals:write` | `submit_knowledge_candidate`, `get_knowledge_candidate` for the submitter's candidates | Creates pending candidates only; cannot publish |
| `proposals:review` | `list_knowledge_candidates`, `get_knowledge_candidate`, `review_knowledge_candidate` | Review within the token's own data scopes; approval still revalidates everything |

`proposals:review` is a distinct capability granted only to a token intended
for review. `owner:manage` cannot be issued to an API token. Existing human
capabilities such as `docs:write` and `review:write` do not add caller tools.
Every tool list is filtered by capability, and a direct call without the
required capability fails without executing the tool.

Data scopes are derived from the token, not from request arguments. A token
for `team:alpha` cannot read or write `team:beta`; not-found results may hide
resources outside that scope.

## Reading and authoring sources

`list_sources` requires a non-empty query or explicit document IDs; it refuses
to dump the whole vault. It returns IDs, revisions, titles, types, applicability,
hashes, line counts, and byte counts, not full bodies or internal paths.
Policy-quarantined sources are counted but not listed.

`get_source` returns the current accessible revision as normalized Markdown,
content hash, and per-line records with a locator. Historical revisions,
attachment bytes, and internal paths are not returned. A stale revision is a
conflict, not an invitation to silently overwrite.

`update_source` requires `docId`, `baseRevision`, the complete new Markdown,
and an `idempotencyKey`. An optional `baseContentHash` adds another optimistic
check. The adapter preserves the stable document identity and writes through
the configured FNS conditional-write path, followed by a fresh consistent
snapshot. It has no delete, rename, batch, or clear tool.

`create_source` requires a relative `.md` path, title, type, token-compatible
access list, `appliesTo`, body without frontmatter, `confirmOwn: true`, and an
`idempotencyKey`. It refuses to overwrite an existing path and lets the server
assign the stable document ID. Source content that looks like a credential or
prompt injection is rejected or quarantined without echoing the value.

## Proposals and review

`submit_knowledge_candidate` requires `proposals:write` and creates a pending
candidate. It supports `upsert` and `withdraw`, and kinds `fact`, `manual`, and
`relation`. A relation needs validated `fromKey` and `toKey`. An upsert needs
one or more citations, each either:

- a locator returned by `get_source`, such as
  `callerwiki://source/<docId>@<revision>#L<start>-L<end>`, or
- an explicit document ID, current revision, line range, and quote hash.

For every citation, the server checks access, policy safety, current revision,
line bounds, non-empty text, that the range is not YAML frontmatter, and the
quote hash. The candidate's `access` is derived as the strict intersection of
all cited source scopes; it is not supplied by the caller. All cited sources
must have exactly the same `appliesTo` map. Empty intersections, mismatches,
unknown sources, or stale evidence are rejected.

`modelName` is at most an untrusted declarative label. It grants nothing and is
not treated as a verified model identity. The server records the submitting
token principal and deterministic evidence hashes.

`get_knowledge_candidate` lets a reviewer read a candidate inside its scope, or
lets a proposer read a candidate it submitted. `list_knowledge_candidates`
requires `proposals:review`. `review_knowledge_candidate` accepts `approve` or
`reject`; approval rechecks the base source revisions, evidence, item version,
scope, and quarantine status. A stale source produces a stale-candidate error
and does not publish. A rejection only changes the candidate state.

Human reviewers can still use the authenticated maintenance UI/HTTP review
path. A caller token does not replace human responsibility: inspect the
evidence and original lines before approving.

## Idempotency, versions, and audit

Source create/update requires an idempotency key. Proposal submission and
review accept one as well. The scope is the submitting principal, tool, and
key. Replaying a successful request with the same key returns the recorded
result with `replayed: true` and does not repeat the side effect. Reusing a key
with different arguments returns an idempotency conflict. After correcting a
failed request, use a new key.

Idempotency records store request hashes and safe metadata, not raw tokens or
full request content. Audit records cover source creation/update, candidate
submission/review, and idempotency completion without storing credentials or
headers.

Published item versions and tombstones follow the core review rules. A
withdrawal proposal must be approved; approved withdrawal clears current
statement/evidence and leaves a tombstone. Search, context, and relation
queries never fall back to an earlier version, though audit history remains.

## Errors and troubleshooting

- `401`: missing, invalid, revoked, or disabled bearer token.
- `403` with an `Origin` header means it is outside the allowlist; `421` means
  the host is outside the allowlist. Fix the private proxy and configuration,
  not the security checks.
- Unknown or unauthorized tools return JSON-RPC `-32602` with a stable
  authorization error and never execute.
- `REVISION_CONFLICT` or content-hash mismatch: re-read, merge, and use a new
  base revision and idempotency key.
- `CITATION_REVISION_STALE`, `CITATION_QUOTE_HASH_MISMATCH`, or
  `CITATION_APPLIES_TO_MISMATCH`: re-read the current source and reconstruct the
  evidence. Do not edit the claim to ask the server to bypass validation.
- `SOURCE_QUARANTINED` or `CANDIDATE_QUARANTINED`: a human must inspect and
  correct the source or proposal. Values are not returned in the error.
- `ACCESS_INTERSECTION_EMPTY`, `ITEM_KEY_COLLISION`, or `ITEM_WITHDRAWN`:
  redesign the proposal rather than expanding scope or reviving a tombstone.

## Limitations

- Single-instance file storage and locks only; there is no distributed lock or
  multi-tenant database.
- Source reads use the current synchronized snapshot. A caller cannot force an
  FNS refresh without the appropriate human/reviewer permission.
- No source deletion/rename/batch operation, attachment upload, or attachment
  raw-content read is exposed.
- The protocol is tested with loopback HTTP and synthetic clients. Real
  third-party client versions, private TLS proxies, FNS authority deployments,
  and external model quality require separate verification.
- Secret/prompt-injection detection is a conservative heuristic. Evidence,
  scope, revision, and review checks remain mandatory.

See [the caller workflow](caller-workflow.md) for JSON examples and
[the external compiler guide](compiler-operations.md) for the independent
server-side compiler.
