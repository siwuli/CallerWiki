# Caller Workflow and JSON Templates

This guide shows one safe way to use a compatible MCP client against
`https://<private-host>/mcp`. The client uses its own model; CallerWiki does
not need a server model key. Issue a separate minimal token for each role and
keep token values in the client's external environment or secret store.

## Choose a minimal token

| Purpose | Capability | Data scope | Notes |
|---|---|---|---|
| Read published knowledge | `knowledge:read` | Required team scopes only | Safe default |
| Read current sources | `sources:read` | Required team scopes only | Needed before authoring |
| Draft or edit sources | `sources:write` | Sources to be changed | Add only for a dedicated authoring token |
| Propose knowledge | `proposals:write` | Required team scopes only | Creates pending candidates, not published items |
| Review proposals | `proposals:review` | The reviewer's scope | Separate token, not combined with authoring by default |

Do not create one token with every capability. A reader does not need source or
review access. A proposer does not need a review token. An authoring token can
write sources only through the configured FNS authority and must still pass
scope and policy checks.

## Read a source

1. Call `list_sources` with a narrow query or explicit document IDs:

   ```json
   {"query":"synthetic backup"}
   ```

   or:

   ```json
   {"docIds":["<docId>"]}
   ```

2. Read the current source and note its stable ID, revision, and content hash:

   ```json
   {"docId":"<docId>","revision":1}
   ```

   Use the `lines[].locator` values from the result when citing text. The
   locator format is
   `callerwiki://source/<docId>@<revision>#L<start>-L<end>`.

3. Re-read after any write. A source revision is not a cache key to reuse.

## Conditionally update or create a source

`sources:write` plus a valid FNS configuration is required. The content is
complete Markdown and must retain the original stable ID in frontmatter.

```json
{
  "docId": "<docId>",
  "baseRevision": 2,
  "baseContentHash": "<optional full 64-character content hash>",
  "content": "<complete updated Markdown, including the stable id>",
  "idempotencyKey": "author-change-001"
}
```

The successful result has a new revision. Replaying the exact successful
request with the same key returns `replayed: true` without another FNS write.
Changing the content under the same key returns `IDEMPOTENCY_CONFLICT`.

For a new source, send body Markdown without frontmatter:

```json
{
  "path": "notes/aurora/my-new-note.md",
  "title": "My synthetic note",
  "type": "note",
  "access": ["team:alpha"],
  "appliesTo": {"product":"aurora","region":"north"},
  "content": "# My synthetic note\n\nSynthetic text only.\n",
  "confirmOwn": true,
  "idempotencyKey": "author-create-001"
}
```

`access` must be drawn from the token's own data scopes. The server assigns the
stable document ID. There is no caller tool for deleting, renaming, or bulk
editing sources.

## Submit a pending knowledge candidate

`proposals:write` is sufficient; it cannot publish directly. Use the exact
current locator from `get_source`:

```json
{
  "operation": "upsert",
  "kind": "fact",
  "itemKey": "caller.backup.target",
  "title": "Synthetic backup target",
  "statement": "The synthetic backup target is demo-777.",
  "appliesTo": {"product":"aurora","region":"north"},
  "citations": [
    {"locator":"callerwiki://source/<docId>@3#L24-L24"}
  ],
  "modelName": "client-declared-model-label",
  "idempotencyKey": "proposal-001"
}
```

The explicit citation form is also accepted:

```json
{
  "docId": "<docId>",
  "revision": 3,
  "lineStart": 24,
  "lineEnd": 24,
  "quoteHash": "<lowercase SHA-256 of the trimmed line text in UTF-8>"
}
```

Relations need `fromKey` and `toKey`; facts and manuals must not include them.
Never cite frontmatter as substantive evidence. The server intersects the
scopes of all cited sources and requires all `appliesTo` maps to match the
candidate exactly. A caller cannot supply `access` to widen a proposal.

To propose a withdrawal of published knowledge, use the same `itemKey`, `kind`,
`appliesTo`, and current `baseItemVersion` with:

```json
{
  "operation": "withdraw",
  "kind": "fact",
  "itemKey": "caller.backup.target",
  "title": "Synthetic backup target",
  "statement": "The synthetic target was withdrawn.",
  "appliesTo": {"product":"aurora","region":"north"},
  "baseItemVersion": 1,
  "idempotencyKey": "withdraw-001"
}
```

A reviewer must still approve that proposal.

## Independent review

The reviewer token has `proposals:review` and its own data scope. List pending
items, inspect the candidate, then decide:

```json
{"status":"pending","limit":20}
```

```json
{"candidateId":"<candidateId>"}
```

```json
{
  "candidateId": "<candidateId>",
  "decision": "approve",
  "reason": "Checked the quoted line, current revision, and scope.",
  "idempotencyKey": "review-001"
}
```

Approval rechecks the current source revision, item version, evidence quote,
scope, and quarantine state. A stale candidate must be revised or re-proposed.
`reject` only marks the candidate rejected. Never approve solely because a
caller-declared model name or statement sounds plausible.

After approval, verify with a separate `knowledge:read` token using
`search_knowledge`, `get_item`, or `get_context_pack`. After withdrawal,
`get_item` returns a tombstone and read-only search does not return the old
statement.

## Generic client configuration

Field names differ by client. The following is a generic Streamable HTTP MCP
shape; adapt it to your client's schema and inject the token from the client's
environment rather than committing a literal value.

```json
{
  "mcpServers": {
    "callerwiki-read": {
      "type": "http",
      "url": "https://<private-host>/mcp",
      "headers": {
        "Authorization": "Bearer ${CALLERWIKI_READ_TOKEN}"
      }
    }
  }
}
```

Use separate client profiles or server entries for authoring, proposing, and
review. Do not place an authoring or review token in a general-purpose
read-only profile. Check the client's actual transport support before relying
on it; this project tests the protocol with loopback clients, not every
third-party product.

## Common failures

- **401**: token missing, invalid, revoked, or disabled. Issue a new minimal
  token; do not weaken authentication.
- **403/421**: origin/host is not allowed. Correct the private proxy or
  allowlist.
- **Tool absent or forbidden**: the token lacks that capability. Use a
  different token for that role.
- **Conflict or stale citation**: read the current source again, merge, and use
  a new revision and idempotency key.
- **Quarantined source/candidate**: a human must clean the source or proposal.
  The error deliberately does not reveal the sensitive value.
- **Client shows no tools**: first call `tools/list`, then check the client's
  loaded server entry, transport, URL, and token environment.

See [the caller operations guide](caller-operations.md) for protocol and
security details.
