# Runbook: object storage (S3-compatible bucket) and ClamAV

PACK-57, ADR-811. Moves stored files from the local folder (`STORAGE_PATH/files`) to an S3-compatible bucket, and makes sure ClamAV runs.
Nothing here deletes local files or changes the database; the way back is one setting.

## 1. ClamAV (every staging and production host)
1. `docker compose --env-file infra/environments/<env>.env up -d clamav` (the `clamav` service of `docker-compose.yml`: clamd and freshclam).
   First start downloads or loads the signatures; allow up to 5 minutes and about 3 GB of memory.
2. `CLAMAV_HOST=clamav` and `CLAMAV_PORT=3310` are already in `infra/environments/*.env`. Without `CLAMAV_HOST` a staging or production
   start is refused.
3. Check: `curl -H "x-health-token: $HEALTH_TOKEN" https://<host>/health/ready` shows `checks.antivirus.status = ok` and the engine and
   signature date. `fail` means clamd does not answer (uploads stay unavailable until it does); `degraded` means signatures are older
   than 3 days (check that freshclam can reach its mirror).

## 2. The bucket (once, by the owner of the cloud account)
1. Create a bucket in the chosen region (default `ap-south-1`, Mumbai), with Block Public Access on, default encryption on (SSE-S3 or
   SSE-KMS), **versioning on** and **replication to a second region or provider** (the file backup of 29.06 does not copy bucket objects,
   D-926), and a lifecycle rule that aborts incomplete multipart uploads after 7 days.
2. Credentials for the application, allowed only `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject`, `s3:AbortMultipartUpload`,
   `s3:ListBucket` (for HEAD of the bucket) on that bucket (and prefix, if `S3_PREFIX` is used), plus `kms:Encrypt`/`kms:Decrypt`/
   `kms:GenerateDataKey` on the key for SSE-KMS. They go into the vault as `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`.
3. Prove the provider (D-927): from a machine that reaches it,
   `S3_TEST_ENDPOINT=https://<endpoint> S3_TEST_REGION=<region> S3_TEST_BUCKET=<a test bucket> S3_TEST_ACCESS_KEY=... S3_TEST_SECRET_KEY=... S3_TEST_SSE=AES256 node --test tests/storage-contract.test.js`
   Every `[s3]` test must pass (none skipped).

## 3. Copy the files (can run while the application is still on local)
Settings for the run (from the vault; the application itself is not changed yet):
`STORAGE_DRIVER=s3 S3_BUCKET=... S3_REGION=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... [S3_ENDPOINT=...] [S3_SSE=aws:kms S3_SSE_KMS_KEY_ID=...]`
plus the installation's `NODE_ENV`, `DATABASE_PATH`, `STORAGE_PATH` (and `CLAMAV_HOST` etc. as for a start).
1. `node scripts/storage_migrate.mjs --dry-run` lists what would be copied.
2. `node scripts/storage_migrate.mjs` copies every object with its sha256, compares it with `core_files.sha256` where the database
   records the key, checks the server-side encryption, and reads each object back to hash it again. Exit 0 = everything copied or
   already present and verified; exit 1 = see the lines printed and the manifest (`reports/storage-migration-<time>.json`).
   `LOCAL_MISMATCH` (the disk file is not what was recorded) and `MISSING_LOCAL` (recorded, not on disk) are not copied: investigate them
   before the switch.
3. Repeat step 2 just before the switch: it skips what is already there (same size and sha256) and copies only new files.
   The rehearsal (25 files, 41.8 MB, one 40 MB drawing as a multipart upload) took 0.7 s against a local MinIO.

## 4. Switch
1. Stop uploads for a moment (maintenance page) and run step 3.2 a last time: `0 failed`, `copied` small.
2. Add the S3 settings to the environment of the application slots and set `STORAGE_DRIVER=s3`. Keep `FILE_DELIVERY=proxy` unless the
   bucket or its CDN adds the security headers (D-925).
3. Deploy (blue/green as usual). `/health/ready` now has `checks.objectStore.status = ok`.
4. Check: open a few old and new attachments; upload a file and see it become Clean; the File Storage page shows storage `s3`.

## 5. Way back
Set `STORAGE_DRIVER=local` and deploy. Files uploaded while on the bucket exist only in the bucket: copy them back first (for example
`aws s3 sync s3://<bucket>/<prefix> $STORAGE_PATH/files` or `mc mirror`), then switch. The local folder was never changed by the migration.
