# Contributing

Thank you for considering a contribution. This repository is a sanitized
release candidate; keep changes easy to review and keep the repository safe
to publish.

## Ground rules

- Do not commit credentials, private endpoints, real customer data, local
  absolute paths, private workflow notes, logs, screenshots, backups, databases,
  or environment files.
- Keep fixtures synthetic and label them as such. Never copy a real note,
  attachment, username, ticket, or account into a fixture.
- Use the Node.js 24 built-in test runner: `npm test`.
- Separate security-relevant behavior from prose-only changes and include tests
  for permission, evidence, revision, and idempotency behavior.
- Preserve the evidence-bound review model: generated or proposed knowledge is
  pending until a reviewer approves it, and withdrawals must not be silently
  undone from history.

## Optional integrations

The optional compiler runtime is not part of this repository's tracked source.
Do not add its installed dependency tree, package lockfile, SDK binaries, or
container image unless the maintainer has completed a licensing and
redistribution review. Keep it user-supplied and keep tests opt-in.

## Pull requests and history

The public history is a fresh reconstruction of development milestones, not a
copy of a private repository. Use clear, generic commit messages, avoid private
names or internal delivery language, and do not rewrite published history.

By contributing, you confirm that you have the right to submit the material
under the project's chosen license and that it contains no confidential or
third-party material without compatible terms.
