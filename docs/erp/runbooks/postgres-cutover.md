# Runbook: SQLite → PostgreSQL cut-over (PACK-55, ADR-810)

> **Rehearsal only.** The owner approved the plan and ADR-810 on 2026-12-01. The production cut-over still cannot happen. The application still reads and
> writes SQLite directly outside the holidays module (ADR-809), and `DB_ENGINE=postgres` is refused at start-up until that changes.
> Everything below has been rehearsed on copies of synthetic data; the log is `docs/erp/dr/PG_REHEARSAL_LOG.md`.

## Tools

| Tool | What it does |
|---|---|
| `node scripts/pg_baseline.mjs [--check]` | The PostgreSQL schema from all migrations → `infra/postgres/baseline.sql` (regression stage `pg-baseline`). |
| `node scripts/pg_migrate_data.mjs --from <copy> --to <url> --schema <s> [--replace] [--schema-only\|--data-only]` | Copies a SQLite database into a schema. Creates the schema, copies the rows, sets the sequences, then verifies: row count and checksum for every table, and orphan rows for every foreign key. Exit 1 on any difference. |
| `node scripts/pg_rehearsal.mjs --source <sqlite> --to <url> --schema <s> [--rls] [--label …]` | The whole cut-over, timed, on copies. Appends a row to the rehearsal log. |
| `scripts/lib/pg_rls.mjs` | Row-level security policies by company. These are defence in depth and are not part of the baseline. |

## Prerequisites on the PostgreSQL server
1. PostgreSQL 15 or later. Rehearsed on 17.12.
2. Extensions `citext` and `pg_trgm`. They are contrib extensions, created in `public` by the schema script.
3. `max_locks_per_transaction` must be **1024 or more**. The schema is created in one transaction of about 5,000 statements, and the default of 64 fails with "out of shared memory". This was seen in the rehearsal and in CI's job.
4. Two roles:
   - the owner: runs the migrations and the copy;
   - the application login (for example `erp_app`): not the owner, so row-level security binds it.
5. A backup of the empty schema is not needed. The schema can be rebuilt from the baseline in about 22 s.

## The cut-over (in order)

| # | Step | Writes | Rehearsed time |
|---|---|---|---|
| 0 | **Migration freeze.** No new migration from here to the end. Run `scripts/pg_baseline.mjs --check`. | open | — |
| 1 | **Prepare.** `pg_migrate_data.mjs --schema-only` from the current database creates the empty schema. | open | 21.6–22.6 s (before the downtime) |
| 2 | **Stop writes.** Put the application in maintenance mode, then stop the job runner. | **stopped** | — |
| 3 | **Freeze.** Take a consistent copy (`VACUUM INTO`, what `pg_rehearsal.mjs` does) and record its SHA-256. Keep it: it is the rollback. | stopped | 1.9 s (26 MB), 2.8 s (494 MB) |
| 4 | **Copy and verify.** `pg_migrate_data.mjs --data-only`. Every table must show `match: true` and there must be 0 orphaned foreign keys; otherwise go to Rollback. | stopped | 8.8 s (26 MB), 53.9 s (494 MB) |
| 5 | **Smoke.** Re-verify the audit hash chain on PostgreSQL; read every company's data through the async layer; check the outbox. | stopped | 0.1 s |
| 6 | **Switch.** Set `DB_ENGINE=postgres` and `DATABASE_URL`, then start the application. Readiness check, then the release smoke (`scripts/remote_smoke.mjs`). | stopped | NOT EXECUTED (the application cannot run on PostgreSQL yet) |
| 7 | **Open writes.** Close the read-only verification window (see Rollback) and leave maintenance mode. | open | — |

**Downtime estimate (steps 2–6).**
- Measured, steps 3–5: **10.2–13.2 s** for 26 MB / 26,139 rows; **56.8–69.1 s** for 494 MB / 1,526,139 rows. Linux, 4 CPUs, local PostgreSQL 17 in Docker. Since D-922 the verification reads through a cursor, which bounds memory and costs a few seconds. See the log for every run.
- A straight line through the two runs gives about **8 s + 0.1 s per MB**. This is an extrapolation, not a measurement: about 9 minutes for 5 GB.
- Add the application restart and the release smoke. The DR drill measured readiness in about 1–2 minutes (`docs/erp/dr/DRILL_LOG.md`).
- Over a network to a managed server, the copy is slower than on a local socket. Rehearse there before committing to a window.

## Rollback
- **Before step 7 (writes still stopped):** stop the application, set `DB_ENGINE=sqlite` and start it on the original database file. It is unchanged: the rehearsal checks the frozen copy's SHA-256. Nothing is lost, because nothing was written on PostgreSQL.
- **After step 7 (writes made on PostgreSQL):**
  1. Stop writes again.
  2. Run `node scripts/pg_to_sqlite.mjs --from <url> --schema <s> --template <frozen copy> --out <new.sqlite>`. It must report every table `match: true`, `integrity_check` ok and 0 foreign-key violations.
  3. Start the application on the new file with `DB_ENGINE=sqlite`.

  Rehearsed with a holiday calendar written on PostgreSQL after the switch: 969/969 tables equal, the new rows present, and the audit chain verified by the SQLite verifier. It took 11.3 s (26 MB) and 44.7 s (494 MB). The external-content search index is rebuilt rather than copied, which is why it is 969 tables and not 970.
- **Backups once on PostgreSQL:** `node scripts/pg_backup.mjs --url … --schema … --out … --offsite … --drill`. It produces a `pg_dump` with a per-table manifest and an off-site copy encrypted with `BACKUP_KEY`, as for SQLite. The restore drill restores into a new database and compares every table.
  - Rehearsed on 494 MB / 1.53 M rows: dump 5.7 s (38 MB); restore and compare 45.6 s; 970/970 tables equal.
  - `pg_dump` must not be older than the server; pass the server's own tools when it is.
- Keep the frozen copy until the first PostgreSQL backup has been restored by the drill.

## Row-level security (defence in depth)
`scripts/lib/pg_rls.mjs` enables a `company_isolation` policy on every table with a `company_id` column (939 tables):
- A row is visible and writable when it belongs to the transaction's company (`SET LOCAL erp.company_id`), or when it belongs to no company (shared master data).
- Without the setting, a session sees no company rows (fail closed).
- The owner bypasses the policy, so migrations and the copy are unaffected.

Rehearsal result:
- As the owner, 632 rows of the E2E copy belong to a company other than the one asked for (the control).
- As `erp_app`, none are visible, in any of the 939 tables, for each of the 5 companies.
- An insert into another company is refused (`tests/db-async-pg-migration.test.js`).

Turning it on in production needs the application to `SET LOCAL erp.company_id` in every transaction. The async layer is the place for that; it is not done yet.

## What the rehearsal does not prove
- **The full regression on PostgreSQL: BLOCKED.** The application cannot run on PostgreSQL until every module is on the async layer. The inventory is 14,839 synchronous call sites and 1,256 SQLite-only SQL constructs (ADR-809, D-920).
- The timing of a managed or remote PostgreSQL server.
- A production-sized database: the largest rehearsal was 494 MB of synthetic data.
