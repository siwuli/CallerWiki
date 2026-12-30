# FNS Integration and Token Handling

CallerWiki can use a separately deployed
`haierkeys/fast-note-sync-service` (FNS) 3.7.2 instance as the authoritative
human-editable source. FNS is optional: the default caller-only workflow and
the bundled synthetic demo do not need it. When configured, FNS remains the
only writable source; CallerWiki stores a synchronized mirror and review state.

This guide describes the integration boundary. It is not a substitute for the
upstream FNS documentation or a production security review.

## Configuration

Set these variables in the CallerWiki server process, not in browser code:

| Variable | Required | Purpose |
|---|---|---|
| `CALLERWIKI_FNS_URL` | yes | Private FNS URL, normally a loopback, private-network, or internal service name |
| `CALLERWIKI_FNS_VAULT` | yes | The single vault this instance is allowed to read |
| `CALLERWIKI_FNS_TOKEN` | one token source | Service token supplied inline through the runtime environment |
| `CALLERWIKI_FNS_TOKEN_FILE` | one token source | Owner-readable regular file containing the service token |
| `CALLERWIKI_FNS_TIMEOUT_MS` | no | Request timeout |
| `CALLERWIKI_FNS_PAGE_SIZE` | no | Bounded upstream page size |
| `CALLERWIKI_FNS_MAX_ATTACHMENT_BYTES` | no | Per-attachment safety limit |

Configure exactly one of `CALLERWIKI_FNS_TOKEN` and
`CALLERWIKI_FNS_TOKEN_FILE`. Never commit either value. The URL may not contain
embedded credentials, query parameters, or fragments. Public FNS addresses are
rejected; a browser request, Host header, or query parameter cannot change the
configured URL or vault.

On POSIX systems the token file must be a regular, non-symlink file with no
group or other permissions. The service uses UID/GID 10001 in the container
examples, so host-side ownership must allow that UID to read the file. Keep
NTFS ACLs equally restrictive on Windows.

## FNS service tokens

Create a **manual service token** for the integration. It is not a login token.
On FNS 3.7.2, a login token can be bound to a User-Agent and is not suitable
for the backend adapter. Do not spoof a browser User-Agent to work around that
binding.

- Use a separate, low-privilege FNS automation role, not an administrator or
  owner role.
- Scope the token to the one target vault and the REST/client integration only.
- Read-only use needs note and file read permissions (`note_r`, `file_r`).
- Add note write permission (`note_w`) only when authorized users will save,
  create, rename, or delete sources through CallerWiki.
- Do not grant broader vault, administrative, or attachment-write permissions
  just to make the integration easier.
- Use a short lifetime and rotate promptly. Revoke a token after an incident
  or when it is replaced.

The adapter sends the client name header expected by FNS and never exposes the
token or URL to browser responses.

## First startup

1. Start a private FNS 3.7.2 instance and create its vault, automation role,
   and service token through the upstream interface.
2. Put the token in an owner-only file or the server environment. Set the URL
   and vault. Check that the FNS address resolves only on the intended private
   path.
3. Initialize a CallerWiki owner using a separately managed bootstrap password.
   The bootstrap command refuses to create another owner once one exists.
4. Run an FNS synchronization and inspect its status before enabling writes:

   ```sh
   CALLERWIKI_FNS_TOKEN_FILE=<secret-file> \
     node src/server.ts fns-sync --data <data-dir>
   ```

5. Start production mode with explicit host and origin allowlists:

   ```sh
   CALLERWIKI_FNS_TOKEN_FILE=<secret-file> \
     CALLERWIKI_ALLOWED_HOSTS=127.0.0.1:8787,localhost:8787 \
     CALLERWIKI_ALLOWED_ORIGINS=http://127.0.0.1:8787,http://localhost:8787 \
     node src/server.ts serve --data <data-dir> --mode production --host 127.0.0.1 --port 8787
   ```

Production startup fails closed without an initialized owner, a usable FNS
configuration, and acceptable secret-file permissions. Demo mode is a
loopback-only synthetic mode and is not production authentication.

## Synchronization semantics

The adapter reads a consistent snapshot using repeated paginated reads and
per-note revision checks. Empty pages are valid empty pages; they are not
interpreted as deletion. A partial or failed read preserves the previous
complete state and records an error. If requests overlap or the source changes
during a read, the snapshot is rejected rather than committed as a silent
partial state.

Once a source has been synchronized, creating, updating, renaming, or deleting
it on the authoritative path uses FNS conditional writes and then a fresh
complete snapshot. A revision or content-hash conflict is returned to the
caller; the server does not overwrite a newer source. Local snapshots and
review history are never accepted as a replacement for the FNS authority.

The local mirror is a read-only synchronization target. It contains immutable
document snapshots, review state, scope and item versions, and audit/hash
records. The file adapter is used for tests and demos and must not be pointed
at the same writable vault as FNS.

## Attachments and upstream limits

Attachment bytes are kept separate from knowledge readers. Supported synthetic
examples include plain text, CSV, SVG text, and common image formats within
size limits. Attachment write concurrency is not made strongly consistent by
this adapter, and attachment upload is not a CallerWiki feature. Do not let
multiple clients modify the same source or attachment at the same time.

FNS companion clients, WebSocket/offline merge behavior, complete attachment
recovery, FNS backups, and real FNS container execution are not proven by this
repository's automated tests. They require separate review and an
authenticated private deployment.

## Backup boundary

FNS is responsible for its own authority, configuration, signing keys, vault
data, and backups. A CallerWiki backup is not a substitute for an FNS backup,
and restoring a CallerWiki mirror does not restore FNS. Back up both at a
consistent point and verify restoration separately. See
the backup guide when it is available in the repository.

For an optional local FNS 3.7.2 development fixture, see
[the integration notes](../integration/fns/README.md).
