# Disaster-recovery drill log (29.06, PACK-49)

One row per drill of `scripts/dr_clean_restore.mjs`; the full report of the latest is `reports/dr-drill.json`.

| Date (UTC) | Host | Code | DB MB | Snapshot every | Restored from | RTO | RPO | Marks lost | Checks | Install |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-01 05:50 | linux x64, Node v24.22.3 | f9672a50 | 27 | 60 s | SNAPSHOT snapshot-20261201054922764 | 56 s | 55.5 s | 277 of 1207 | 3/3 | npm ci (from the npm cache where present) |
| 2026-12-01 05:58 | linux x64, Node v24.22.3 | f9672a50 | 528.9 | 120 s | SNAPSHOT snapshot-20261201055726295 | 101.2 s | 64.1 s | 320 of 2077 | 3/3 | npm ci (from the npm cache where present) |
