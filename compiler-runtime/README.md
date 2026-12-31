# Optional Compiler Runtime

This directory is intentionally empty in tracked source. No package manifest,
lockfile, dependency tree, SDK binary, or proprietary runtime is distributed
by this repository.

The optional adapter expects a separately installed
`llm-wiki-compiler@1.8.0` CLI at the default location:

```text
compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js
```

or at the path supplied through `CALLERWIKI_COMPILER_CLI_PATH`.

Before installing it, review the upstream package and every transitive
dependency term. The upstream package is MIT, but its dependency graph includes
components with separate or proprietary terms. The project maintainer must
decide whether that runtime is acceptable; it is not part of the default
caller-only deployment.

If you choose to supply it yourself, install it outside version control after
that review, never commit `node_modules/`, and treat the installed directory as
an untrusted external dependency. Real-runtime compiler tests remain opt-in.
See [the compiler guide](../docs/compiler-operations.md).
