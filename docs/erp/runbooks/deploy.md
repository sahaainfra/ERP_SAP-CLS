# Runbook: deploy a release (blue-green, zero downtime)

**Who:** the pipeline (`pipeline:release`), started by DevOps (ITADM) after the release is approved (RELEASE.md §8). **When:** a release window agreed with the business; never on payroll day or during the month-end close (see those runbooks). **BR-01:** production changes only through the pipeline; the Operations page refuses a production deployment recorded by a person.

## Before
1. The release is green in CI (`verify`, `security`, `dast`, `perf-smoke`) and its artefact checksum is in the release record.
2. Staging runs the same build: the zero-downtime rehearsal passed (`node scripts/rehearse_zero_downtime.mjs --post <staging>`) and the smoke test of staging is green.
3. **Operations → Environments**: production shows parity **OK** and its active slot (blue or green).
4. The on-call L2 for the window is on the rota.

## Steps (what the pipeline runs)
1. Verify the artefact (`verifyArtifact`: every file against `SHA256SUMS`).
2. Back up the database to a restore point and verify the copy (integrity check, same row count in every table).
3. Apply the new migrations while the active slot serves (migrations are additive: the old build works on the new schema).
4. Start the new build on the idle slot, live (`NODE_ENV=production`, `AUTH_MODE=iam`, secrets from the pipeline's shell). Smoke-test it there (health, build ID, migrations), signed in with `ERP_SMOKE_TOKEN`. A missing token fails the smoke test and the deploy stops (RELEASE.md §4).
5. Switch nginx: rewrite `active-upstream.conf`, `nginx -s reload` (in-flight requests finish on the old workers).
6. Keep the old slot running until the next deploy, so a rollback is a switch.
7. Record the deployment: `POST /api/v1/tst/ops/deployments` with the pipeline run and the artefact's SHA-256.

## After
- Watch **Operations** and the alert dashboard for 30 minutes: 5xx rate, p95, memory.
- If anything is wrong: **rollback.md** (one command; under a minute).

## If a step fails
The pipeline stops before the switch: the active slot keeps serving, the new migrations are undone (down-migrations, else the restore point), and the failed deployment is recorded with its reason. Nothing else to do but read the reason in the deployment's steps.

## Image pipeline (PACK-50)

`.github/workflows/release.yml` runs after a green CI run on `main` (or by hand):

1. **image** builds the Docker image once from that commit (`BUILD_ID=sha-<12 hex>`), pushes it to `ghcr.io/<owner>/erp` and passes on
   its digest; every later job uses that digest, never a rebuild.
2. **notes** writes the release notes from the commits (`scripts/release.mjs patch --dry-run`) to the run summary and an artifact.
3. **staging** runs `infra/deploy/deploy_image.sh deploy staging <digest>` on the staging host over SSH (the script remembers the running
   image and how many migrations the new one adds), then `scripts/remote_smoke.mjs` (health, readiness with `HEALTH_TOKEN`, the build in
   `/api/v1/core/about` with `ERP_SMOKE_TOKEN`). A failed smoke test runs `deploy_image.sh rollback staging`: the new image's down
   scripts revert its migrations, then the previous image starts.
4. **production** waits for the approval of the reviewers of the `production` environment, then does the same with the same digest.
5. **rollback** (manual run with `rollback: staging|production`) rolls an environment back to its previous image the same way.

Until the owner creates the hosts and the GitHub environments (D-009), the deploy jobs are skipped (`vars.STAGING_URL` /
`vars.PRODUCTION_URL` empty) and only the image and the notes are made. The down scripts of a release are proven on a copy of a
populated database by `node scripts/rollback_drill.mjs` (PACK-50) and the mechanism by `npm run rehearse`.
