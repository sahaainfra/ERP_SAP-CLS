# PostgreSQL cut-over rehearsal log (PACK-55)

One row per run of `scripts/pg_rehearsal.mjs`; the full report of the latest is `reports/pg-rehearsal.json`. Runbook: `docs/erp/runbooks/postgres-cutover.md`.

| Date (UTC) | Host | Code | PostgreSQL | Source | DB MB | Rows | Tables matched | FK orphans | Prepare (before) | Freeze | Migrate | Smoke | Downtime | RLS | Way back after writes | Result |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-01 11:26 | linux x64, 4 CPUs, Node v24.22.3 | 38893e5a | 17.12 | copy of the E2E database (synthetic) | 26.4 | 26,139 | 970/970 | 0 | 22.6 s | 1.9 s | 8.8 s | 0.1 s | **10.7 s** | no leak | not run (tool not built yet) | PASS |
| 2026-12-01 11:27 | linux x64, 4 CPUs, Node v24.22.3 | 38893e5a | 17.12 | E2E copy + 1,000,000 audit rows + 500,000 outbox events (synthetic) | 493.6 | 15,26,139 | 970/970 | 0 | 21.6 s | 2.8 s | 53.9 s | 0.1 s | **56.8 s** | no leak | not run (tool not built yet) | PASS |
| 2026-12-01 12:05 | linux x64, 4 CPUs, Node v24.22.3 | 1ed3d5d3 | 17.12 | copy of the E2E database (synthetic) | 26.4 | 26,139 | 970/970 | 0 | 26.0 s | 1.3 s | 8.8 s | 0.1 s | **10.2 s** | no leak | ok, 11.3 s | PASS |
| 2026-12-01 12:06 | linux x64, 4 CPUs, Node v24.22.3 | 1ed3d5d3 | 17.12 | E2E copy + 1,000,000 audit rows + 500,000 outbox events (synthetic) | 493.6 | 15,26,139 | 970/970 | 0 | 26.6 s | 4.0 s | 64.9 s | 0.1 s | **69.1 s** | no leak | ok, 44.7 s | PASS |
