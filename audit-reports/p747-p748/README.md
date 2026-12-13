# P747–P748 Integration matrix and reconciliation health

Two routes (parts 30.01–30.02, W14 / M-TST), one reviewed diff:
- **P747** `/admin/integration-matrix` (`IntegrationMatrix` in `tst/IntegrationMatrix.jsx`, Report). Permission `tst.integration.view`. Flag `ff.qa.p3001`. Acceptance roles: the release reviewer (ITADM: runs the checks and the latency probe, exports) and the UAT participant (AUD: reads and exports, may not run).
- **P748** `/admin/reconciliation-health` (`ReconHealth` in `tst/ReconHealth.jsx`, Overview). Permission `tst.recon.view`. Flag `ff.qa.p3002`. Acceptance roles: the CFO (runs the reconciliation, sees amounts) and the UAT participant (AUD: reads, exports and sees amounts, may not run); IT reads with amounts masked.

The shared parts of the go-live consoles (`tst/common.jsx`) change once for all of them, in a backward-compatible way:
- `PillTabs` takes an optional `prefix`. With it, each tab names its panel, only the chosen tab is in the tab order, and the arrow, Home and End keys move between tabs. Without it, siblings are unchanged.
- `SearchField` is new: a search form that says a search under 2 characters instead of ignoring it, with **Clear the search**.
- The pager's "Page n of m" is a status.

The 44 px layout is in `ui-v3.css` under `.tst-cls`, which only these two pages carry for now.

The baseline is `11689a42` (this branch after P744–P746). The implementation, spec, unit test and this report are commit `COMMIT_SHA`; that SHA was filled in by the commit after it. No server code changed, and no role gains or loses access.

## The fixture

`e2e/ba-fixture.js` (`baWorld`) builds two companies per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Main company:**
  - `ff.qa.p3001` and `p3002`, and one user for each of SYSADM, ITADM, SUPADM, AUD, DIR, CFO, HRMGR, PM, SE and X-CLI;
  - every business thread built end to end (`tests/tst-fixtures.js`). All threads pass. The receivable the fixture never posts is a Critical sub-ledger difference, and the payroll check fails;
  - IT has run one integration check (green) and one latency probe; the CFO has run one reconciliation.
- **Empty company:** the same flags and users; no business record, no check, no reconciliation.
- **Synthetic responses in the spec:**
  - **no data:** the empty company, where every thread has no data and no reconciliation has run;
  - **empty results:** the status Fail on the matrix; a search with no match on the results;
  - **denied:** CFO on the matrix; HRMGR on reconciliation;
  - **limited connectivity:** a check or reconciliation whose start is lost (the network drops);
  - **conflict:** a check already running (409);
  - **missing:** `?run=` naming a run that does not exist.

## Results (probe, baseline → result)

`e2e/p747-probe.spec.js` checked 40 role-and-route entries at each size. Each role's menu is the same at baseline and after. The same 11 entries are refused at both:
- the matrix: SUPADM, CFO, HRMGR, PM, SE and X-CLI;
- reconciliation: SUPADM, HRMGR, PM, SE and X-CLI.

The only states that changed are the two missing-run entries: a generic error before, a "does not exist" page after.

| Size | Controls under 44 px (all entries) | axe violations | Sideways overflow | Console errors | "Something went wrong" |
|---|---|---|---|---|---|
| Desktop 1280×800 | 381 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Tablet 768×1024 | 181 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Phone 360×740 | 164 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |

At baseline the small controls were:
- the chart's **View as table**, **CSV** and **PNG** (24–28 px);
- the threads' **Show n hand-offs** (28 px);
- the check cards' **Open the owner's page** and **View all** (15–17 px);
- the pending list's links, and the record links in the exceptions table (18–20 px).

| Probe entry | Baseline | Result |
|---|---|---|
| `matrix` (ITADM, SYSADM, AUD, DIR) | The run and its time; no scope or counts | "This company · as of … (IST) · 15 business threads, n event deliveries between modules, m event types". The tabs control a panel and move by keyboard. |
| `thread-open` | Hand-off toggles 28 px | 44 px |
| `edges` / `edges-fail` / `edges-search` | No count or filter summary; the export's scope was not said | "n event delivery(ies) · Fail · "…"", with **Clear the parameters**. The page says the export holds the status and module filters, but not the search. |
| `edges-search-short` (spec) | A one-letter search was silently ignored on Enter | "Type at least 2 characters to search." under the field (`aria-invalid`); nothing changes |
| run and probe (spec) | A failure gave a generic error; a finished check was not said | "Checking every thread and delivery (ITR-…)…", then "Check ITR-… finished: Green." A start lost to the network says so. A check already running (409) is said. A failed check says why and offers **Run the check again**. |
| export (spec) | No progress or outcome | "Saving the file…", then "Saved the matrix (the latest run) as CSV.", or why it failed |
| `run-missing` / `recon-run-missing` | "Something went wrong · That run does not exist" with a correlation ID | "That run does not exist", with **Show the latest run** |
| `empty` (ITADM, AUD on the empty company) | "Red" with 0 / 15, nothing else | Also: "No business record in this company yet: every thread has no data, so nothing is proven yet. This is not a broken hand-off." |
| `recon` (CFO, AUD, DIR, ITADM, SYSADM) | Run and time only. Critical and Checks failing had no definition. A trace with no data showed "— %". Cards' links were 15–17 px. | "This company · figures as of … · the run finished … (IST)". Each figure has its definition; no trace reads "No trace" (not a percentage). **Show the checks as a table** gives each check's compared and failed counts and difference, with the total of failed results and the critical count. The links are 44 px. |
| `recon-check` / `recon-pass` / `recon-none` | No count or filter summary; the export's scope was not said | "n result(s) · check · status · "…"", with **Clear the parameters**. The page says the export holds every result of the run, passing ones included. |
| `recon-masked` (ITADM) | Amounts hidden (kept) | Kept; the checks' table shows "Hidden" too |
| `recon-empty` (CFO, AUD on the empty company) | Both told "Run it now", even the auditor, who cannot | The CFO is offered **Run**. The auditor is told that the CFO or IT runs it, and that nothing has been compared yet: no data, not zero differences. |

## Defects found at baseline and fixed

**P747 `/admin/integration-matrix`**
- A link to a run that does not exist gave "Something went wrong" with a correlation ID. It is now said as missing, with the way to the latest run.
- A check or probe that could not start gave a generic error. A check already running was not told apart, and a finished check was not said. Each state is now said; a failure says why and offers to run again.
- The export had no progress or outcome. It now says it is saving, then what it saved and its scope.
- The matrix had no count or filter summary. It now has one, with **Clear the parameters**.
- A search under 2 characters was silently ignored, and the search only went on Enter. It is now a search form with a button; a short search is said under the field.
- The scope and as-of line said no counts.
- A company with no business record showed only "Red". It now says that this is no data.
- Tabs had no panel and no keyboard movement.
- 44 px: the chart's buttons and the hand-off toggles.

**P748 `/admin/reconciliation-health`**
- The same missing-run, run-state, export, filter-summary and search defects as P747, fixed the same way.
- Critical and Checks failing had no definition. A trace with no data read "— %".
- There was no exact-value view of the checks. **Show the checks as a table** adds one, and its failed total equals the run's failing results (spec and unit test).
- An auditor with no reconciliation yet was told to "Run it now", which they cannot do.
- 44 px: the chart's buttons, the cards' links, the pending list's links and the record links.

## Invariants checked

- **Exact commit and environment provenance:**
  - each run says its number, time, requester and as-of date;
  - each export names its run and filters;
  - each figure on the page equals the server's (spec and unit test).
- **Skipped gates reconciled:** the matrix lists Not exercised and Pending edges by status. The checks' table shows Skipped and Error checks with their status in words.
- **No accidental role or business change:**
  - each route's roles are unchanged (unit test and probe);
  - only holders of the run key see **Run**;
  - amounts stay masked without `tst.recon.amounts`;
  - the exports' data contract is unchanged; the page only says what the file holds.
- **Progress and recovery:** runs, probes and exports say they are working, then their outcome. A lost start can be pressed again.

## Findings for the module owner (not changed here)

1. **The exports do not match what the page lists.**
   - The integration export ignores the search: the server parses `q` but does not filter by it.
   - The reconciliation export with no status holds every result of the run, passing ones included, while the page lists only the failing results.
   - The pages now say both. Whether the files should follow the page is for the go-live testing owner.
2. **SUPADM's go-live keys are not applied.** The templates list `tst.integration.view`, `tst.recon.view` and `tst.page_audit.view` for SUPADM (`ADDED_30`), but the server refuses SUPADM with 403 on both routes, and the shell hides them. This is unchanged here; it is for the IAM owner.
3. **The Critical drill lists every failing result.** Critical counts critical differences, but its drill (`?status=FAIL`) lists all failing results, critical first. The server has no severity filter.
4. **`e2e/tst-golive.spec.js` was already red.** It pinned 3 consumers of `bill.sub.approved`, while the server lists 4 (`bud.sub_bill` subscribes too). The spec now compares with the server's matrix for that event.

## Checks run

- `e2e/adm-p747.spec.js` (ctr config): **6/6**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P747 (ITADM, AUD; CFO refused):**
    - the scope line and the tiles equal to the server;
    - the tabs' panel and arrow keys;
    - the matrix count; a one-letter search said, with nothing changed; a search equal to the server's count;
    - Fail with nothing, then Clear;
    - the CSV export's outcome, with its rows equal to the server's edges;
    - a check whose start is lost; a check run to its end; a check already running (409);
    - a missing run, then back; the probes equal to the server;
    - the auditor without Run;
    - the empty company said as no data.
  - **P748 (CFO, ITADM, AUD; HRMGR refused):**
    - the as-of line; the tiles and their definitions equal to the server;
    - the checks' table, whose failed total equals the failing results;
    - the Critical drill; a check's View all;
    - a one-letter search; a search with nothing, then Clear;
    - the CSV export's outcome, with its rows equal to every result of the run;
    - a run whose start is lost; a run to its end; a missing run;
    - IT's amounts hidden;
    - no reconciliation yet, for the CFO (Run) and the auditor (no data, not zero).
  - Each test also checks 44 px, no sideways overflow and no console errors.
- `tests/tst-p747-scope.test.js`: **pass**.
  - Access is unchanged, and the auditor may not run either job.
  - No reconciliation is null, not zero, and there is nothing to export.
  - A missing run is 404; a second run while one is queued is 409.
  - The matrix export's rows equal the edges, and the search is not applied.
  - The checks' failed results add up to the failing results; the reconciliation export holds every result.
  - Amounts are masked without the key.
- **Existing specs** (local config, desktop and phone): `tst-golive` **2/2**. The pinned labels and test ids (Run ITR-, the tab names, `im-*`, `rh-*`) are kept. Sibling specs that share `tst/common.jsx` are in the section below.
- **Unit tests:** tst-*, golive, integrations, ui-v3*, i18n* and client-route-permissions, **80/80**.
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - `ui_v3_audit --check` is up to date;
  - isolation audit: 477 specs, 0 writes into company 1;
  - route check and flag check OK.
- ESLint clean; `tsc` clean; build OK.

## Sibling specs

`tst/common.jsx` (PillTabs, ParamPanel, the new SearchField and Pager) is shared with the other go-live testing pages. Their specs were run on the result build (local config, desktop and phone):

- `tst-qa`, `tst-device-matrix`, `integrations` and `tst-a11y-sweep`: **12 passed, 2 skipped** (28.8 min).
  - The 2 skipped are the sweep's desktop half: the sweep runs once per width, from the phone project, by design.
  - The 360 px sweep of every page (axe, overflow, touch targets) stays green with the new `.tst-cls` rules.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS report and overview floorplan defaults. The baseline is in `baseline/`.

## Next dependency

None blocks these routes. Findings 1 and 3 are for the go-live testing owner, finding 2 for the IAM owner. Next in the queue: P749 `/admin/page-audit` and P750 `/admin/test-coverage`, which reuse the shared parts above.
