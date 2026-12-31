# Reproducible Verification and Limitations

This guide documents reproducible checks that anyone can run from a clean
checkout. It does not claim access to a real deployment, real
FNS account, external model provider, or third-party client. Every bundled
fixture and test identity is synthetic.

## Core suite

Requirements: Node.js 24 or newer and Git. No `npm install` is needed for the
core suite.

```sh
npm test
```

The suite starts only loopback services. It covers:

- synthetic fixture import, deterministic compilation, evidence validation,
  scope and `appliesTo` filtering, stale/withdrawn behavior, and secret
  redaction/quarantine;
- owner bootstrap, session cookies, CSRF/origin/host checks, hashed bearer
  tokens, revocation, role limits, and the responsive web assets;
- FNS pagination including null/empty pages, double-read consistency, revision
  conflicts, conditional source writes, and snapshot recovery;
- caller MCP initialization, stateless authentication, capability-filtered
  tools, authoring, proposal evidence checks, stale-candidate rejection,
  idempotency, and review;
- backup manifest generation, safe restore, path traversal/symlink rejection,
  and offline restore behavior;
- secret-free credential inventory validation and synthetic deployment/config
  templates.

The deployment tests inspect files and generated configuration; they do not run
Docker or connect to FNS.

## Optional compiler checks

The real compiler runtime is not distributed. The source adapter and its tests
can be exercised only after an operator independently supplies
`llm-wiki-compiler@1.8.0` at the documented path, or sets an explicit CLI path.

```sh
CALLERWIKI_COMPILER_CLI_PATH=/path/to/compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js \
  npm test
```

Without that external CLI, real-runtime compiler tests are reported as skipped;
the rest of the suite still runs. Those tests use a loopback synthetic provider
fixture and never send anything to a real model, so they prove protocol and
lifecycle behavior, not model quality, cost, or provider compatibility.

The optional Compose overlay has been statically checked only. Docker, Linux
ownership, FNS image behavior, private TLS, and real client handshakes remain
deployment-side verification.

## Manual read-only verification

After starting a private instance with a synthetic vault:

```sh
curl -fsS http://127.0.0.1:8787/api/health/live
curl -fsS http://127.0.0.1:8787/api/health/ready
```

Then use a minimally scoped reader token to call `tools/list` on `/mcp` as
shown in [the caller MCP guide](caller-mcp.md), and query a synthetic item.
Confirm that the reader cannot see a synthetic item in an unrelated scope and
cannot see pending candidates. Never paste a token value into a command line
history, repository file, issue, screenshot, or report.

For backup verification, use only synthetic data and follow
[the backup guide](backup.md). For the optional FNS overlay, follow
[the FNS overlay guide](fns-overlay.md) on a private test host.

## Limits

- No real FNS deployment, account, vault, service token, database, or
  attachment recovery is covered by this repository's automated checks.
- No real Docker build, Compose runtime, Linux package install, container
  digest, private DNS, firewall, TLS proxy, or secret-manager integration is
  proven by the offline tests.
- No real model endpoint, quota, provider bill, or account credential is used.
  The optional compiler's external dependency licenses require maintainer
  review before distribution.
- Third-party MCP clients may differ in protocol version, headers, tool
  loading, or Streamable HTTP support. Test the exact client version you use.
- Source/attachment concurrency limits and FNS companion-client offline/merge
  behavior remain upstream concerns. Avoid concurrent writes to one source or
  attachment.
- Restoring an older backup can restore old review state. Reconcile it with
  current FNS authority and retain tombstones; never silently republish
  withdrawn content.

These tests support a reproducible source release. They do not constitute a
security certification, legal clearance, or production readiness statement.
