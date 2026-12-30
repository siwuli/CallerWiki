# Third-Party Notices

This file is a draft notice inventory for the sanitized CallerWiki release
candidate. It is not legal advice, and it does not claim that every
redistribution term has been cleared. The maintainer must confirm the final
project identity, copyright ownership, and all third-party terms before any
publication or binary/container distribution.

## Summary

No third-party source tree, dependency directory, package archive, SDK binary,
proprietary runtime, container image, font, logo, screenshot, or real dataset is
vendored in this repository. The application's core tests use only Node.js
built-in modules and loopback fixtures. Node.js itself is a prerequisite and is
not distributed by this project.

The project's own source, tests, documentation, CSS, JavaScript, and synthetic
fixtures are offered as an MIT-licensed candidate. See [LICENSE](LICENSE).

## Optional FNS integration

- Upstream project: `haierkeys/fast-note-sync-service`
- Relevant upstream tag: `3.7.2`
- Upstream license: Apache License 2.0 (verified in the upstream repository's
  `LICENSE` at tag `3.7.2`)
- Upstream links:
  - https://github.com/haierkeys/fast-note-sync-service/tree/3.7.2
  - https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/LICENSE

The optional adapter, Compose examples, and configuration renderer refer to
the upstream service by name but do not copy its source, configuration, image,
or database. The Compose files pull an upstream image tag by reference; a
distributor of a container image or bundle involving that service must
independently verify the image's provenance, digest, notices, and Apache-2.0
obligations. FNS is not required for the default caller-only workflow.

## Optional compiler integration

- Upstream package: `llm-wiki-compiler`
- Relevant version: `1.8.0`
- Upstream project: https://github.com/atomicstrata/llm-wiki-compiler
- Package metadata license: MIT (as recorded by the public npm registry and
  the package's own `LICENSE` text at version `1.8.0`)

The repository contains only original adapter code and documentation. It does
not include the upstream compiler, its dependency tree, a package manifest,
a lockfile, an installed `node_modules` directory, any SDK, or a compiler
container image. A user may choose to install the upstream CLI separately.

The upstream package's transitive dependency graph includes components whose
public metadata uses non-SPDX, proprietary, or separately negotiated terms.
Those terms have not been reviewed or cleared for redistribution by this
candidate. Maintainers must complete that review before bundling, redistributing,
or advertising a compiler runtime or image. The repository's compiler tests
skip when a compatible external CLI is absent.

## Synthetic fixtures

Everything under `fixtures/demo-vault/` and the synthetic identities used by the
tests are authored for this project. They are fiction: names, organizations,
amounts, versions, addresses, tickets, and credentials are intentionally
unusable examples. They contain no real user, customer, employee, or account
data. They are offered under the project's MIT candidate license.

## Authored assets

Unless a file carries its own notice, the JavaScript, CSS, SVG illustration,
Markdown, and CSV fixtures in this repository were authored for the project
and are covered by the MIT candidate license above. Maintainers must still
confirm contributor and asset ownership before publication.
