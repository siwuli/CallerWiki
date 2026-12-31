# Changelog

This history records one coherent development milestone per commit. Dates and author metadata use a generic public identity.

1. Initial knowledge core: immutable source snapshots, deterministic mock compiler, evidence-bound approval, versioned items, withdrawal tombstones, scope filtering, read-only stdio MCP, a synthetic demo vault, and core tests.
2. Added owner authentication, hashed bearer tokens, the responsive web UI, and optional FNS 3.7.2 sync with conditional source writes.
3. Fixed FNS pagination handling for empty pages and strengthened double-read consistency checks.
4. Added the optional, review-gated compiler adapter with explicit per-revision egress consent and unsafe-candidate quarantine; the upstream runtime remains externally supplied.
5. Added caller-model Streamable HTTP MCP for authoring, proposals, and independent review, plus client setup documentation.
6. Hardened the caller-only container image and separated it from optional integrations, with stronger Compose secret and allowlist defaults.
7. Added liveness and readiness endpoints and clearer caller-model status.
8. Added offline backup, verification, and restore commands.
9. Added the optional hardened FNS Compose overlay and upstream-config renderer.
10. Added the secret-free credential inventory schema and offline validator.
11. Added deployment, caller MCP, and credential inventory guides.
12. Clarified FNS bootstrap access and backup directory ownership.
13. Added the reproducible verification guide and explicit limitations.
