# MCP Client Setup and Verification

Any client that supports Streamable HTTP MCP with JSON responses can connect to
`https://<private-host>/mcp`. The client supplies its own model; CallerWiki
does not need a server-side model key for this workflow. Do not copy a
server-provider credential into CallerWiki or a client token into the server.

This guide assumes the private deployment and host/origin allowlists are
already configured. The protocol and tool details are in
[the caller operations guide](caller-operations.md); JSON templates are in
[the workflow guide](caller-workflow.md).

## Four minimal roles

| Role | Token capabilities | Data scope | Main tools |
|---|---|---|---|
| Reader | `knowledge:read` | Only required scopes | `search_knowledge`, `get_item`, `get_related`, `get_context_pack`, read-only resources |
| Author | `sources:read`, `sources:write` | Sources being changed | `list_sources`, `get_source`, `create_source`, `update_source` |
| Proposer | `proposals:write` | Proposal scope | `submit_knowledge_candidate`, own candidate lookup |
| Reviewer | `proposals:review` | Review scope | Candidate list/get, `review_knowledge_candidate` |

Start with a reader token only. Load an author token only in a client profile
specifically intended to edit synthetic or approved sources. Keep authoring,
proposal, review, and read tokens in separate entries or profiles. The server
also enforces capability and scope, but minimizing client-side exposure reduces
the chance of accidental writes.

## Verify the server without a model

Use a temporary reader token from the client's secret store. These commands do
not write data:

```sh
export CALLERWIKI_BASE="https://<private-host>"
curl -fsS "$CALLERWIKI_BASE/api/health/ready"
curl -fsS "$CALLERWIKI_BASE/api/health"
curl -fsS "$CALLERWIKI_BASE/mcp" \
  -H "Authorization: Bearer ${CALLERWIKI_READ_TOKEN}" \
  -H "Content-Type: application/json" -H "Accept: application/json" \
  -H "MCP-Protocol-Version: 2026-07-28" \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

A read-only token should list only the four read tools and read-only
resources. The health response should report the caller workflow as available
even when the optional server compiler is unavailable. A missing bearer token
returns 401; a disallowed origin returns 403; a disallowed host returns 421.
Cookie sessions, query-string tokens, and demo headers do not authenticate this
endpoint.

## Generic client configuration

Exact field names and token injection syntax vary by product. The following is
a generic Streamable HTTP MCP shape, not a claim that every client accepts it:

```json
{
  "mcpServers": {
    "callerwiki-read": {
      "type": "http",
      "url": "https://<private-host>/mcp",
      "headers": {
        "Authorization": "Bearer ${CALLERWIKI_READ_TOKEN}"
      }
    },
    "callerwiki-propose": {
      "type": "http",
      "url": "https://<private-host>/mcp",
      "headers": {
        "Authorization": "Bearer ${CALLERWIKI_PROPOSAL_TOKEN}"
      }
    }
  }
}
```

Use only the entries needed by a given profile. Create a separate profile or
entry for an author or reviewer rather than placing every token in one client.
The client must expand the `${...}` variables from its own environment or secret
store; the repository provides no literal token.

## Verification sequence

Use synthetic data for every check:

1. **Read-only handshake.** Load the reader entry. Call `tools/list` and then
   `search_knowledge` with a synthetic query. Confirm the result item has a
   stable ID, freshness, and an evidence locator. Confirm no authoring or
   review tools are listed.
2. **Authoring.** In a dedicated client profile with an author token, call
   `list_sources` and `get_source`. Update a dedicated synthetic note with its
   current `baseRevision` and a fresh idempotency key. Reuse the old base
   revision with a new key and confirm the server reports a conflict rather
   than overwriting. The author token should not be present in the normal
   reader profile.
3. **Proposal.** With a proposal-only token, submit a candidate using an exact
   current locator. Confirm it returns `pending` and that read-only search does
   not show it yet. Verify the candidate cites the current source and scope.
4. **Independent review.** With a separate reviewer token, list and inspect the
   pending candidate, then approve or reject it. Verify the source revision and
   evidence match the candidate. Submit a deliberately stale candidate and
   confirm approval is refused.
5. **Withdrawal.** Propose a withdrawal for a synthetic published item, approve
   it with the reviewer token, and confirm the read-only search no longer
   returns the statement while `get_item` returns a tombstone. Historical
   versions must not be served as current content.
6. **Failure boundaries.** Confirm missing bearer, revoked token, wrong scope,
   unsupported method, and unavailable capability fail closed. Do not relax
   host/origin restrictions or grant write capabilities to a reader token to
   make a client appear to work.

## Common failures

- **No tools appear:** check `tools/list` directly and inspect the client's
  loaded server entry, URL, transport, protocol version, and token environment.
- **401:** the bearer token is missing, revoked, disabled, or wrong. Issue a new
  minimal token; do not reuse a cookie or demo principal.
- **403/421:** correct the private reverse proxy Host/Origin and the explicit
  allowlist.
- **Tool absent or forbidden:** use a token with the required capability. A
  read token must remain read-only.
- **Conflict or stale citation:** re-read the current source, merge changes, and
  use a new revision/idempotency key. Quarantine errors require a human to
  clean the source or proposal; error text does not reveal the sensitive value.

The protocol is exercised by loopback tests, not by every third-party client.
Validate the actual client version, transport behavior, proxy, and model
workflow in your own private environment. The optional compiler's absence does
not block this setup.
