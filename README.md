# CallerWiki

CallerWiki is a working project name for an evidence-first, self-hosted wiki. It keeps human-authored Markdown and derived knowledge separate: sources have stable IDs and immutable revisions, while generated or proposed knowledge stays pending until it is backed by verifiable citations and explicitly reviewed.

The default caller-model workflow does not require a server-side model API key. A compatible MCP client supplies its own model and connects to `/mcp` with a minimally scoped bearer token.

This repository is a sanitized open-source release candidate. The final name, copyright holder, and license require maintainer confirmation before publication.

## Current capabilities

- Stable Markdown document IDs with immutable revisions and conflict detection.
- Layered knowledge: human-authored sources, pending candidates, versioned published items, and withdrawal tombstones.
- Scope checks and evidence-bound review; a deterministic mock compiler for offline demos.
- Read-only stdio MCP tools and a synthetic fixture vault.
- Owner bootstrap, scrypt-based password storage, hashed bearer tokens, CSRF/Origin/Host checks, and a responsive web UI.
- Optional FNS 3.7.2 adapter for conditional source writes and consistent snapshots.
- Empty FNS pages are handled as empty pages; repeated pagination and per-note revision checks detect drift.
- An optional review-gated compiler adapter with per-revision egress consent and quarantine for unsafe or invalid candidates. The upstream compiler is not bundled.
- Caller-model MCP over stateless Streamable HTTP JSON at `POST /mcp`, with separate author, proposal, and review capabilities. No server-side model or API key is required for this workflow.
- A hardened caller-only container image: non-root UID 10001, read-only root filesystem, dropped capabilities, loopback port publication, and owner-only secret mounts.
- `/api/health/live` and `/api/health/ready` endpoints; compiler unavailability is reported without blocking caller MCP.
- Offline backup, verification, and restore commands with a SHA-256 manifest and safe restore checks.
- An optional FNS Compose overlay and configuration renderer for a separate user-managed FNS 3.7.2 service.
- A secret-free credential inventory schema and an offline validator that never reads SSH settings or secret values.

## Quick start

Requirements: Node.js 24 or newer and Git. The core runtime has no third-party npm dependencies.

```sh
npm run seed
npm run compile
npm run start
```

The demo commands use only the synthetic vault in `fixtures/demo-vault`. They write runtime state below `runtime/`, which is ignored by Git. Open `http://127.0.0.1:8787` after starting the demo server.

```sh
npm test
```

The default test command runs locally without real accounts, real credentials, external model calls, or private services.
See [the verification guide](docs/verification.md) for the complete reproducible check list and the limits of what it proves.


## Security model

- The core test suite uses only loopback services, synthetic identities, and synthetic data.
- No real user data, local secrets, logs, screenshots, or environment files are committed.
- Published knowledge remains evidence-bound and versioned; stale candidates cannot bypass review.
- Withdrawals create tombstones and do not resurrect prior content from version history.
- Production mode fails closed without an initialized owner and a valid private FNS configuration.
- Secrets come from the runtime environment or owner-only files; repository examples contain no usable credentials.
- MCP authoring, proposals, review, and read-only access are separated into independently scoped bearer tokens.
- The container examples publish ports only on host loopback; remote access requires an explicitly configured private TLS proxy or VPN.

Demo principals and `--mode demo` are loopback-only development tools. They must not be used as production authentication. Read [the architecture guide](docs/architecture.md) and [the security policy](SECURITY.md) before exposing an instance beyond a trusted host.

## Optional external compiler

The repository does not bundle, install, or redistribute the upstream compiler, its dependency tree, or any SDK. The source adapter targets a separately supplied `llm-wiki-compiler` 1.8.0 CLI. Review the upstream package and all of its transitive license terms before installing it.

Real-runtime compiler tests run only when a compatible CLI is supplied through `CALLERWIKI_COMPILER_CLI_PATH` or installed at `compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js`. Otherwise those tests report as skipped; the core caller workflow and its tests do not depend on the compiler.

See [the compiler guide](docs/compiler-operations.md) for the environment contract, consent flow, and limitations.

## Container templates

Container and Compose examples live under `deploy/`. They are checked by static tests in this candidate, but this workspace does not claim a real Docker, TLS, FNS, or third-party client verification. Review [the deployment guide](docs/deployment.md) and adapt every address, secret path, and allowlist to your private environment.

## Documentation

- [Architecture and data model](docs/architecture.md)
- [FNS integration and token handling](docs/fns-operations.md)
- [Optional external compiler integration](docs/compiler-operations.md)
- [Caller MCP operations and security](docs/caller-operations.md)
- [Caller workflow and JSON templates](docs/caller-workflow.md)
- [Backup, verification, and restore](docs/backup.md)
- [Optional FNS Compose overlay](docs/fns-overlay.md)
- [Secret-free credential inventory](docs/credential-inventory.md)
- [Deployment runbook](docs/deployment.md)
- [MCP client setup and verification](docs/caller-mcp.md)
- [Reproducible verification and limitations](docs/verification.md)
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

## License

Original source in this release candidate is offered under the MIT License in [LICENSE](LICENSE). This is a packaging recommendation, not a legal clearance. Third-party components, services, and upstream projects retain their own terms; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) before distributing a build or enabling an optional integration.
