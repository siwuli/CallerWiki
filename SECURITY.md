# Security Policy

## Reporting

Do not open a public issue for a vulnerability that could expose credentials,
private data, or unauthorized write access. Once the final hosting location is
chosen, use its private vulnerability-reporting channel and provide a minimal
reproduction with synthetic data only.

Never include real tokens, passwords, cookies, private keys, personal data,
or production endpoints in a report, log excerpt, or screenshot. Replace them
with clearly marked synthetic values.

## Scope and security model

CallerWiki is a self-hosted tool. It does not provide a hosted account, a
default password, a default owner, or public registration. Production mode is
expected to fail closed when the initial owner or required FNS configuration is
missing or invalid.

Important boundaries:

- Human sessions use host/origin allowlists, CSRF protection for state-changing
  requests, and owner-only account management.
- API and MCP tokens are bearer secrets; only a hash is stored, and revocation
  applies to the next request. Use distinct, minimal tokens for read, author,
  proposal, and review capabilities.
- MCP authoring must go through the configured FNS authority or a future
  explicitly reviewed authority. Caller text is untrusted input.
- Evidence, source revision, content hash, scope, item version, and idempotency
  checks are security controls, not optional validation.
- The optional compiler receives only explicitly approved source revisions.
  Its output is a candidate, never directly published knowledge.
- Demo mode, sample principals, and synthetic credentials are for local
  evaluation only. They are not authentication.

Before exposing an instance beyond a trusted host, terminate TLS with a reviewed
reverse proxy, set explicit host and origin allowlists, protect secret files,
and verify backup and restore procedures.

## Supported versions and disclosure

The maintainer will define supported release lines and a disclosure timeline
when the first public release is cut. This candidate does not claim a security
review, legal clearance, or production readiness.
