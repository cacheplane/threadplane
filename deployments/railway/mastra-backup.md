# Back up Mastra before changing Railway settings

The camping demo keeps conversation history and suspended tool calls in
`/data/mastra.db`. Keep a recovery copy outside Railway. A configuration export
doesn't contain the database. Copying just the live file can miss committed
writes in its write-ahead log.

On December 19, 2026 the Hobby workspace had no managed backups or schedules.
If [managed backups](https://docs.railway.com/volumes/backups) are available,
take one and verify a restore into a separate service before proceeding.
Otherwise use the [SQLite online backup API](https://www.sqlite.org/backup.html)
as described below. This backs up the database only.

## Take an online snapshot

Coordinate a quiet window. Pause deployments and avoid new demo sessions.
Agree on a restore point, an owner and a retention period for the copy.
Treat it as private user data. Use an approved encrypted location outside any
checkout or synced folder. Never put database files in Git or CI artifacts.

Use an authorized [Railway SSH key](https://docs.railway.com/cli/ssh), OpenSSH
9+ and Node 22.16+ locally and on the service. Confirm the service domain,
volume and database path in Railway. Check available space in the container's
`/tmp` before writing the temporary snapshot. Keep the same deployment running
until the off-platform copy is verified.

Run this from your terminal. The remote process checks its identity, opens
the live database read-only and writes a new private copy under `/tmp`.

```sh
host=ag-ui-mastra-production.up.railway.app@ssh.railway.com
ssh -T "$host" 'node --input-type=module' <<'NODE'
import { DatabaseSync, backup } from 'node:sqlite';
import { mkdtempSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

assert.equal(process.env.RAILWAY_PROJECT_ID, '5d9f70b9-895c-4319-b1e2-9a433d68b57c');
assert.equal(process.env.RAILWAY_ENVIRONMENT_NAME, 'production');
assert.equal(process.env.RAILWAY_SERVICE_NAME, 'ag-ui-mastra');
assert.equal(process.env.RAILWAY_VOLUME_MOUNT_PATH, '/data');
assert.equal(process.env.AG_UI_MASTRA_DB_PATH, '/data/mastra.db');

process.umask(0o077);
const path = mkdtempSync('/tmp/mastra-backup-') + '/mastra.db';
const source = new DatabaseSync(process.env.AG_UI_MASTRA_DB_PATH, { readOnly: true });
try {
  await backup(source, path);
} finally {
  source.close();
}
const hash = createHash('sha256');
for await (const chunk of createReadStream(path)) hash.update(chunk);
console.log(path, hash.digest('hex'));
NODE
```

## Verify a restore

Set `BACKUP_ROOT` to the approved private directory. Set `remote_copy` and
`expected_sha256` to the path and digest printed above. Stop on any failure.
Run these commands in the same local shell. Keep the original snapshot intact
and test a separate restore in a new directory with no old journal files.

```sh
umask 077
dest=$(mktemp -d "${BACKUP_ROOT:?}/mastra-XXXXXXXX") &&
  scp "$host:${remote_copy:?}" "$dest/snapshot.db" &&
  (cd "$dest" && printf '%s  snapshot.db\n' "${expected_sha256:?}" | shasum -a 256 -c -) &&
  mkdir "$dest/restore" &&
  cp "$dest/snapshot.db" "$dest/restore/mastra.db"
```

```sh
node --input-type=module - "$dest/restore/mastra.db" <<'NODE'
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';

const db = new DatabaseSync(process.argv[2], { readOnly: true });
try {
  const results = db.prepare('PRAGMA integrity_check').all();
  assert.equal(results.length, 1);
  assert.equal(results[0].integrity_check, 'ok');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
  for (const name of ['mastra_threads', 'mastra_messages', 'mastra_workflow_snapshot']) {
    assert.ok(table.get(name), 'Missing ' + name);
  }
  console.log('Mastra restore checks passed');
} finally {
  db.close();
}
NODE
```

Record the UTC time, deployment, checksum and verification result in the
private operations record. Confirm the backup owner can retrieve the copy.
Remove only the temporary snapshot directory created for this run and the
disposable restore after verification. Keep the verified backup under the
agreed retention policy.

If recovery is necessary, stop writes first. Retain the original volume.
Restore into a clean, isolated location using the same application version.
Verify integrity and exercise a synthetic suspend/resume flow before switching
traffic with approval. Never replay a user's pending action as a test.
