# Backup, Verification, and Restore

CallerWiki includes an offline backup utility for its own data directory. It
does not perform live hot backups, and it is not a backup of the separate FNS
authority. Use a storage-layer consistent snapshot in addition to this tool if
continuous operation is required.

## What is covered

The data directory contains `vault/` and `.callerwiki-state/`. A backup includes
the synchronized mirror, immutable snapshots, candidates, review state,
authentication hashes, source/item history, and protected attachment blobs. It
can contain sensitive content and authentication records even though no raw
tokens are intentionally stored. Protect the backup with the same care as the
running data volume.

FNS configuration, signing keys, its source vault, database, and attachment
authority must be backed up separately by the FNS operator. Restoring
CallerWiki does not restore FNS, and a CallerWiki mirror is not an authoritative
FNS backup.

## Commands

Stop CallerWiki before backing up, or ensure a storage snapshot is consistent.
The tool refuses a data directory with an active lock. Choose an output
directory that is new or empty and does not overlap the data directory.

```sh
node scripts/backup.ts backup --data <data-dir> --out <new-backup-dir>
node scripts/backup.ts verify --backup <backup-dir>
node scripts/backup.ts restore --backup <backup-dir> --data <new-restore-dir>
```

`backup` writes a `manifest.json` containing the format version, creation time,
relative path, byte count, and SHA-256 for every file. Runtime lock files and
`*.tmp` files are not included. Symlinks and unsupported entry types cause a
failure rather than an incomplete backup.

`verify` validates the manifest shape, relative paths, counts, sizes, and every
file hash. It rejects traversal, absolute paths, duplicate entries, missing
files, and extra files. `restore` first verifies the backup, then writes only to
a new or empty destination and rechecks the restored content. It never
overwrites an existing data directory.

## Restore drill

1. Stop CallerWiki and preserve the current data volume as a rollback point.
2. Restore into an isolated empty directory.
3. Verify the restored directory with a read-only FNS synchronization, the
   service health checks, an owner login, and key read-only queries.
4. Only after those checks succeed, switch the production data volume. Keep
   the previous volume until the new one is accepted.

An older CallerWiki backup can contain knowledge that was published at that
time and later withdrawn. Restoring the backup does not restore FNS history and
must not be treated as approval to republish withdrawn claims. Review the
restored review state and reconcile it with the current FNS authority before
serving it. Retain item versions and tombstones for audit; do not resurrect
withdrawn statements from historical versions.

## Verification limits

The automated tests cover manifest generation, hash verification, overlap and
traversal rejection, symlink handling, and restore to an isolated directory.
They do not prove compatibility with real Docker volumes, FNS storage,
attachments managed by FNS, or a complete disaster-recovery exercise.

See [the FNS guide](fns-operations.md) for the separate FNS authority boundary.
