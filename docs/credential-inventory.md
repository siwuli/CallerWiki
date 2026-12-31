# Secret-Free Credential Inventory

An operator may need a machine-readable list of hosts and the secret
references they require. The credential inventory records **locations and
names only**: it never stores passwords, tokens, private keys, bearer headers,
or the contents of a password-manager entry.

This is an offline schema validator. It does not read SSH configuration, open a
network connection, resolve a secret, or perform deployment.

## Files

- `deploy/credential-inventory.example.json` is a synthetic template with
  placeholder aliases and references.
- `src/credential-inventory.ts` validates the strict schema.
- `scripts/check-credential-inventory.ts` is the offline CLI.

Keep a real inventory outside the repository, for example at
`~/.config/callerwiki/credential-inventory.private.json` with mode 0600 or in a
team secret manager. The ignore rules exclude
`deploy/credential-inventory.private.json` and `*.private.json`.

## Shape

```json
{
  "schemaVersion": 1,
  "description": "Synthetic template only.",
  "hosts": [
    {
      "id": "wiki-prod",
      "role": "callerwiki-and-fns",
      "sshAlias": "synthetic-ssh-alias",
      "sshAliasSource": "operator-ssh-config",
      "workspacePathEnv": "CALLERWIKI_DEPLOY_DIR",
      "secretRefs": {
        "fnsServiceToken": {
          "kind": "docker-secret-file",
          "ref": "secrets/fns_token"
        },
        "readClientBearer": {
          "kind": "client-env",
          "ref": "CALLERWIKI_READ_TOKEN"
        }
      }
    }
  ]
}
```

- `id` is a short lowercase slug.
- `role` is one of `callerwiki-runtime`, `fns-authority`, `callerwiki-and-fns`,
  or `operator-workstation`.
- `sshAlias` is a bare alias supplied by your SSH configuration or automation
  tool. It is not a `user@host` destination, URL, port, private key path, or
  shell command.
- `sshAliasSource` is currently `operator-ssh-config`, making clear that the
  alias came from an operator-controlled alias list.
- `workspacePathEnv` stores the **name** of an environment variable holding a
  deployment directory, not the directory path itself.
- `secretRefs` maps reference names to `{ "kind", "ref" }`. The only supported
  kinds are:

| Kind | Reference shape | Example reference |
|---|---|---|
| `docker-secret-file` | A restricted relative path below `secrets/` | `secrets/fns_token` |
| `client-env` | An uppercase environment-variable name | `CALLERWIKI_READ_TOKEN` |
| `password-manager-ref` | `provider:path`, with no URL form or traversal | `vault:callerwiki/fns-token` |
| `systemd-credential` | A systemd credential name | `callerwiki-fns-token` |
| `client-config-ref` | `mcp-client/<safe-name>` | `mcp-client/callerwiki-read` |

References cannot contain whitespace, newlines, `Bearer`, `..`, absolute paths,
or `REPLACE_` placeholders. Validation errors name the field or structure and
do not echo the submitted value.

## Usage

1. Confirm the target alias with your own SSH configuration or automation tool.
   Put the current alias list in a temporary environment variable; do not put
   passwords or key material there:

   ```sh
   export CALLERWIKI_KNOWN_SSH_ALIASES="<current-alias-one>,<current-alias-two>"
   ```

2. Copy the template to a private file outside the repository and replace the
   placeholder alias and references. Keep only references, never values.
3. Validate the structure. Passing the alias list also verifies that each
   alias is still current:

   ```sh
   node scripts/check-credential-inventory.ts \
     --file ~/.config/callerwiki/credential-inventory.private.json \
     --known-ssh-aliases "$CALLERWIKI_KNOWN_SSH_ALIASES"
   ```

   Omit `--known-ssh-aliases` for shape validation only. The command reports
   validity, schema version, host IDs/roles, reference counts, and whether the
   alias list was checked. It does not print aliases, references, values, or
   host connections.

4. Resolve values only at runtime from the trusted provider: a secret file for
   `docker-secret-file`, the client environment for `client-env`, a supported
   password manager for `password-manager-ref`, systemd credentials for
   `systemd-credential`, or the referenced client configuration mechanism for
   `client-config-ref`. Never copy a resolved value back into the inventory.

## Explicit non-goals

- No SSH connection, reachability check, configuration read, or private-key
  access.
- No acceptance of inline credentials, unknown fields, raw destinations,
  absolute secret-file paths, cookies, or URLs carrying user information.
- No automatic deployment, secret distribution, or approval. Use the inventory
  only as an operator-facing reference map.
