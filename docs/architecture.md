# Architecture and Data Model

CallerWiki separates **human-authored sources** from **derived knowledge**.
The core does not perform retrieval-augmented generation over raw notes. It
stores explicit, reviewable claims with citations, versions, scopes, and
withdrawal state.

## Layers

1. **Source documents** are Markdown files with frontmatter for a stable `id`,
   `title`, `type`, `access`, `appliesTo`, and optional attachment references.
   Attachments are human-facing files and are not returned as raw content to
   knowledge readers.
2. **Source snapshots** are immutable records keyed by document ID and revision.
   Each records normalized Markdown, content hash, metadata, attachment hashes,
   and whether the change was a create, update, rename, or delete. A deleted
   source leaves a tombstone revision.
3. **Candidates** are proposed changes to knowledge. They contain an operation
   (`upsert` or `withdraw`), a stable item anchor, statement, `appliesTo`,
   evidence, base source revisions, base item version, checks, and quarantine
   reasons. Candidates are never visible to read-only search.
4. **Published items** are versioned facts, relations, or manuals. Each points
   to immutable versions and records the reviewer decision. Withdrawal creates
   a new tombstone version and clears current statement and evidence while
   preserving audit history.
5. **Audit records** record source writes, review decisions, approvals,
   withdrawals, and relevant security events without storing raw secrets or
   full conversation content.

The local data directory contains a `vault/` view of synchronized snapshots and
a `.callerwiki-state/` directory with immutable records, version history,
candidate/audit metadata, authentication hashes, sync state, and protected
attachment blobs. The exact files are private runtime data, not source code.

## Evidence and freshness

An evidence reference binds a claim to a source document, revision, starting
and ending lines, the normalized quoted text, a quote hash, a source content
hash, and a stable locator. Approval rechecks the evidence against the stored
snapshot rather than trusting the compiler.

An item is **fresh** when every evidence reference still matches the current
source snapshot. A changed source makes it stale; a missing source produces a
missing-source state. Stale items are excluded by default and are returned only
when a caller explicitly asks for stale content. Changing a source never
silently rewrites a published item: it requires a new candidate and a new
review, or an explicit withdrawal.

## Scope and applicability

`access` is a list of team-like scopes. A principal can read a source or item
only when its scope set intersects the recorded access list. For multi-source
evidence, access is the strict intersection of all cited sources. `appliesTo`
is a key/value map such as product and region; filters must match exactly and
the complete map is returned with results.

Permission failures are reported as not found where that avoids revealing
whether a resource exists. Read checks cover the item, its evidence snapshots,
and the current source snapshots, so narrowing a source's scope can remove a
derived item immediately.

## Review and withdrawal

Compilation and caller proposals only create candidates. A reviewer must
approve a candidate before it changes published knowledge. Approval rechecks
source revisions, evidence, item versions, scope, and quarantine state. A
rejected or stale candidate does not change published items.

A withdrawal requires a reason when performed by a human reviewer. A compiler
or caller may propose a withdrawal, but it cannot publish it. Withdrawn items
remain retrievable as tombstones by item ID and are omitted from search,
relationships, and context packs. Historical versions remain available for
audit and read-only interfaces do not fall back to previously published text.

## Write path and consistency

When FNS is configured, it is the human-editable authority. Saving, creating,
renaming, or deleting a source goes through the adapter's conditional write
path and is followed by a complete consistent snapshot. The local mirror is
not a second writable source. A partial or failed read must never be treated as
a deletion.

The file storage adapter is used for synthetic fixtures, offline tests, and
demo mode. A single instance owns its data directory. File locks and idempotency
records reduce accidental concurrent writes; this is not a distributed
consistency guarantee.

## Interfaces

The core exposes a CLI, a local demo server, and a read-only stdio MCP server.
Later optional layers add:

- owner authentication, CSRF/origin/host checks, hashed bearer tokens, and a
  responsive web interface;
- an optional FNS adapter for external source authority;
- a caller-driven HTTP MCP endpoint for scoped source authoring, proposals, and
  independent review;
- an optional compiler adapter whose output remains a candidate subject to
  explicit per-revision egress consent and review.

The default caller workflow needs no server-side model credential. Optional
integrations must preserve the invariants above; they are not allowed to write
directly into published knowledge or bypass source and scope checks.

## Synthetic content and tests

All bundled notes, attachments, principals, and credentials are synthetic.
Tests run on loopback services. The deterministic mock compiler exists so the
review, versioning, and scope behavior can be tested without external models or
accounts. See [the README](../README.md) and [the security policy](../SECURITY.md).
