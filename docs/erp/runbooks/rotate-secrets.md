# Runbook: rotate secrets

**Secrets:**
- `AUTH_SECRET`: sign-in tokens.
- `FILE_URL_SECRET`: signed file links.
- `HEALTH_TOKEN`: monitoring.
- `BACKUP_KEY`: off-site copies.
- `VAULT_KEY`: encrypted values in the database.
- `REDIS_PASSWORD`: the real-time layer's Redis.
- `PUSH_VAPID_PRIVATE_KEY`: Web Push, with its public half.
- `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and `S3_SESSION_TOKEN`: only for an object store outside AWS.
- Connector credentials, which live in the application's vault.

They live in the secret store, never in a repository, an environment file or a ticket (`node scripts/secrets_check.mjs` checks the environment files and this list). The secret store is AWS Secrets Manager, with one JSON secret per environment, `erp/<env>/app` (PACK-58, `infra/terraform/secrets.tf`). Before every start the host reads it with its own role and writes `/etc/erp/secrets.env` (0600, root): `erp.service` runs `/usr/local/sbin/erp-fetch-secrets`, which refuses to start the service if a required key is missing.

**When:** every 90 days, at once when a person with access leaves, and at once on any suspicion of exposure.

1. Create the new value as a new version of the secret. AWS keeps the old one as `AWSPREVIOUS`. Update one key and keep the others:
   ```
   aws secretsmanager get-secret-value --secret-id erp/<env>/app --query SecretString --output text > /dev/shm/s.json   # memory only
   # edit the one key in /dev/shm/s.json (new value from: openssl rand -base64 48)
   aws secretsmanager put-secret-value --secret-id erp/<env>/app --secret-string file:///dev/shm/s.json && shred -u /dev/shm/s.json
   ```
2. Deploy the same build again (**deploy.md**). The idle slot starts with the new value, then the switch happens. The secrets are read at start, so this is the rotation (D-108). Without a deploy, `systemctl restart erp` re-reads the secret and restarts everything.
3. `AUTH_SECRET`: signed-in people sign in again — rotate out of hours and announce it. `FILE_URL_SECRET`: old download links stop working (they expire in minutes anyway). `HEALTH_TOKEN`: update the monitoring at the same time.
4. `VAULT_KEY`: re-encrypt first. The procedure is in `docs/erp/SECRETS.md` (`npm run erp:rotate-vault-key`).
5. `REDIS_PASSWORD`: restart with `systemctl restart erp`, which restarts Redis and both slots together. Real-time connections reconnect by themselves.
6. `PUSH_VAPID_PRIVATE_KEY`: rotate it together with `PUSH_VAPID_PUBLIC_KEY`, then restart. Every device subscribes again the next time it opens the application.
7. `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_SESSION_TOKEN`: these exist only when the object store is outside AWS.
   1. Create the new key at the provider.
   2. Put it in the secret and restart.
   3. Delete the old key at the provider.

   On AWS the host's role is used instead, and there is no key to rotate.
8. After one day, remove the `AWSPREVIOUS` version (`aws secretsmanager update-secret-version-stage`). Record the rotation (who, which secret, when) in the change record.
