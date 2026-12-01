# Runbook: restore the database

**Who:** DevOps (ITADM) executes; a production restore needs a documented incident and the approval of ITADM then a director (29.06, BR-01). **Backups:** daily full copy and a snapshot every 15 minutes, verified and copied encrypted off the host (29.06).

1. Declare the incident (**incident-response.md**) and put the company in read-only mode (**Administration → Control Center → Emergency**).
2. **Administration → Backups & Recovery**: choose the recovery point (the latest verified snapshot before the damage), request the restore with the incident number.
3. After the approvals, execute it: the service makes a safety copy of the current database, restores the point, runs the integrity check and the table counts, and restarts the slots.
4. Check: the about page, a few known records, the reconciliation suite (**Reconciliation Health → Run**).
5. Lift read-only mode; tell the users (announcement) what period of entries must be re-done, from the audit trail of the gap.

Rehearsed every quarter by the restore drill (`npm run db:rehearse`): the drill must restore within the RTO with data loss within the RPO.

## Restore on a clean machine from the off-site copy (PACK-49)

When the host itself is lost, only the off-site folder (`BACKUP_OFFSITE_DIR`) and the backup key are left. Each copy there is
`<name>.sqlite.enc` with `<name>.manifest.json` beside it (type, the moment the copy is consistent to, the hashes of the encrypted and the
plain file, each table's row count and checksum, the schema version).

1. On the new machine: `git clone` the repository at the release tag, `npm ci`, `npm run build`.
2. Pick the newest manifest (`consistentAt`); check the encrypted file's SHA-256 against `encryptedSha256`.
3. Decrypt with the key (`decryptFile` of `src/server/platform/backup/index.js`), check the plain SHA-256 against `plainSha256`, and
   compare the tables with the manifest (`compareWithManifest`). Stop if anything differs and take the copy before it.
4. Put the file at `DATABASE_PATH`, start the application with the environment's secrets, check `/health/ready`.

`node scripts/dr_clean_restore.mjs` rehearses exactly this end to end and records the timings in `docs/erp/dr/DRILL_LOG.md`.
