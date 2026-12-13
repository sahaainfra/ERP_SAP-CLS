# P729–P730 Governed reports and the report builder

Two BI routes (part 27), one reviewed diff:
- **P729** `/bi/governed` (`GovernedReports` in `bi/Governed.jsx`, List report, no row in the tracked UI audit). Permission: any of `bill.client_bill.view`, `bill.sub_bill.view`, `qa.snag.view`, `bi.metric.certify` (`governedPagePermissions` of `shared/governedAccess.js`). Flag `ff.bi.pack62`. Role-aware menu.
- **P730** `/bi/builder` (`ReportBuilder` in `bi/Pages.jsx`, Form, Migrated). Permission `proj.project.view`. Flag `ff.bi.p2702`. Role-aware menu.

The brief for P729 says the registry declares no permission. It does declare one: the list above, which the menu and the direct link both check (finding 1).

The builder shares `bi/Pages.jsx` with the report catalogue (P728): the lifecycle filter, the result cards and their words. Those words moved to the catalogue for both routes (see P730 below). The pages reuse the parts of P716–P728:
- `useAct`, `FormErrors`, `check`, `summary` and `Scroll` of `bi/biParts.jsx`;
- the 44 px layout of `masters.css` (its last rule now also names `.bi-gov` and `.bi-rb`).

The baseline is `f19c7f76` (P726–P728). The implementation is the commit that adds this report. No server code changed.

## The fixture

All captures use `e2e/bg-fixture.js` (`bgWorld`). It is the world of P722–P725 (`e2e/bx-fixture.js`: one company, the p2701–p2708 flags, the G1/G2 gates, HWY with records, BLD with none) plus:
- the quality engineer, the accounts manager and the commercial manager;
- the PACK-62 flag and the flags of its three source registers (client billing, subcontract billing, snags);
- HWY: two client bills (October and November) and a cancelled one that the datasets leave out, one subcontract bill and two snags. BLD has none, which is no data, not zero;
- client billing certified: the project controls manager asked and the CFO approved. Subcontract billing and snags are not certified;
- this month's snapshot of client billing;
- the project manager's governed report "Billing by project", shared with the quantity surveyor, and the project director's builder report "Projects in setup".

| Route | Brief | Permission · flag | Roles checked | Outcome |
|---|---|---|---|---|
| `/bi/governed` | P729 | the four source/certify permissions · `ff.bi.pack62` | PM, QS, PCMGR, CFO, QCE, AUD, SE; X-CLI and SYSADM refused | Pass |
| `/bi/builder` | P730 | `proj.project.view` · `ff.bi.p2702` | PD, PM, DIR, PCMGR; CFO, AUD, SE, X-CLI and QS refused | Pass |

Acceptance roles (from the role templates and the governed service, not changed):
- **P729:**
  - **Report owners:** the project manager, director and project director save, share (with `ui.view.share`) and schedule reports on the datasets of their source permissions.
  - **Scoped consumers:** the quantity surveyor and accounts manager (billing), the quality engineer (snags), the site engineer (subcontract billing and snags) and the auditor. Each sees only the datasets of their own source permissions, and rows only in their project and site scope.
  - **Certifiers:** the project controls manager and the CFO (maker–checker).
  - **Refused:** the client and the administrator.
- **P730:** the project director, director, project manager and project controls manager build reports. The CFO, auditor, quantity surveyor, site engineer and client are refused from the link, and the route is not in their menu.
- **Menu:** see `menu` in `probe-<device>.json`. It matches the grants at baseline and after.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. The probe (`e2e/p729-probe.spec.js`) has 33 entries per size, before and after: 26 pages and 7 refusals. It scans the whole main region, so the shell's breadcrumb (Home) and Add to favourites are counted on both sides.

## Results (probe, baseline → result)

| Size | Controls under 44 px | axe violations | Sideways overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280×800 | 52 → 52 (all are the shell's Home and Add to favourites, two per page) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

| Probe entry | Baseline | Result |
|---|---|---|
| `governed-run-nomeasure` (Run with no measure) | Run disabled, nothing said | "Choose at least one measure." in a focused summary |
| `governed-asof-missing` (month 2020-01) | The server's message only | Said at the month field (no data, not zero) |
| `governed-save-empty` (Save with no name) | Browser bubble only | Summary and field message |
| `governed-cert-empty` (empty reason) | Browser bubble only | Summary and field message |
| `governed-schedule` | Nothing said | "Scheduled: … The first run is …" |
| `governed-deeplink` (`?report=<id>`, the link a delivery e-mails) | Ignored | Opens and runs the report |
| `builder-save-empty` | Browser bubble only | Summary and field message |
| `builder-duplicate` | *Something went wrong* | Said at the name, what was typed kept |
| `builder-share-noroles` | Browser bubble only | Summary and field message |
| `builder-export` | Nothing said on download | Says the projects, the filter, the columns and the format |
| Refusals (X-CLI, SYSADM; CFO, AUD, SE, X-CLI, QS) | 7 refused | 7 refused |

## Defects found at baseline and fixed

**P729, governed reports:**
- **Scope and units.** The page now says how many datasets the role may open and how many are certified. It also says that rows are limited to the project and site scope of each dataset's source permission, that amounts are in rupees and counts are numbers of records, and that months are in India time. Measures in rupees carry (₹) in the builder, the column headers and the phone card labels. A certifier who cannot read a dataset's rows is told so.
- **Run:**
  - The Run button was disabled without saying why. A run without a measure is now said in a summary that takes the focus.
  - Four group-by fields being the limit is said.
  - A month without a snapshot was a bare alert. It is now said at the month field, with a hint that an empty month means live data.
  - The run shows it is running.
- **Result:**
  - It said "1 rows". It now says its rows, the dataset version and whether it is live or as of a month (with when the snapshot was captured).
  - It adds up its measures in a total row.
  - It pages through the server's total, which it did not do before: only the first 50 rows were reachable.
  - On a phone it is a named scroll region that the keyboard can reach.
- **Save** was checked by the browser only. The name is now checked in a summary, the page shows that it is saving and says what it saved. A month result says that only a live run is saved.
- **Saved reports:**
  - A saved report now opens at its own address, `/bi/governed?report=<id>`. That is the link every scheduled delivery e-mails, and the page used to ignore it. Back returns to the list.
  - A report that is unknown or not shared is said as not available, not as an error.
  - A delete asks first, and then says what it did and that the report's schedules were paused.
- **Schedules:**
  - The role code was checked only by the browser's pattern bubble. It is now checked in a summary.
  - The role field is offered only to a role that may share.
  - A schedule now says what it scheduled and its first run.
  - Pause and resume say what they did, and a stale version (409) offers Reload.
  - Status codes (ACTIVE, PAUSED, QUEUED…) were shown raw. They are now words, and the next run is a column.
  - The Deliveries toggle says it is expanded, and the deliveries are headed by their report.
- **Certification:**
  - The reason relied on the browser's `required` and `minLength`. It is now checked as the server checks it, in a summary that takes the focus, with the value kept.
  - A reject without a comment was refused by the server only, and is now checked first.
  - The requester is told that another certifier decides.
  - A request decided elsewhere meanwhile (422) or a stale version (409) offers Reload.
  - Each form has its own errors, and a request or a decision says what was done.
- **Text.** The new words are in the catalogue in English and Hindi.

**P730, the report builder:**
- **Validation:**
  - The name and the role codes relied on the browser, and Preview and Save were disabled with no field chosen.
  - A name, at least one field and the role codes of a shared report are now checked in a summary that takes the focus and keeps what was typed. Role codes are uppercased.
- **A name already used (409)** showed *Something went wrong*. It is now said at the name, with what was typed kept.
- **A report changed elsewhere (409)** showed *Something went wrong*. It now offers **Reload the saved report**, which opens the saved version.
- **Delete** used the browser's `confirm` with an English literal. It now asks on the page and says what it did.
- **Preview:**
  - The preview says how many projects are in scope, its filter and when it was read.
  - A state with no project says which state and offers **Show all states**.
- **Export.** It said nothing on download and showed *Something went wrong* when refused. It now shows that it runs and says what it downloaded: the projects, the filter, the columns and the format.
- **Text:**
  - The notices ("Report saved.", "Report deleted.", "Shared report opened…"), the counts' titles, the empty-state messages and the "no permission" subject were English literals. They are now in the catalogue.
  - The lifecycle states, the column labels, the health words and the group names of the Project Status report were English literals shared with the report catalogue. They are now catalogue words for both routes; a label the server sends is kept where the catalogue has no word for its code. "Report saved." still begins the saved notice.
- **The open saved report** is marked in the list (`aria-current`).

**Access.** These changes add no role grants and no business rule. Every control follows a grant the server already checks: the role field of a schedule is shown only with `ui.view.share`, and the export only with `proj.project.export`. No server code changed.

## Findings for the module owner (not changed here)

1. **P729's permission is declared.** The brief says "none in registry", but the route declares `governedPagePermissions`: any of the three source permissions or `bi.metric.certify`. The menu and the link follow it. The auditor holds the bill permissions, so the auditor reads governed datasets. Whether audit should read them here is the owner's decision.
2. **The governed builder has no filters.** The server accepts `filters` and `sort`, but the page offers neither, so a report of one project or one status cannot be built. Adding them is a new capability with its own acceptance plan.
3. **A run with no group-by on an empty scope returns one row of zeros.** That is the server's `SUM`/`COUNT` of nothing, so no data reads as zero there. Telling the two apart needs the server to say it.
4. **The governed builder has no export,** and a schedule's channel and consent rules are the outbound gateway's. Nothing of either changed here.
5. **The shell's breadcrumb (Home, 17 px) and Add to favourites (28 px)** are under 44 px on every desktop page. They are the shell's.
6. **The builder's lifecycle and column labels still come from the server** for codes the catalogue has no word for. The server sends English only.

## Checks run

| Check | Result |
|---|---|
| `e2e/bi-p729.spec.js` (P729, P730) at desktop, tablet and phone | 6/6 pass |
| `e2e/bi-governed.spec.js`, `e2e/bi-reports.spec.js`, `e2e/bi-control-tower.spec.js`, `e2e/bi-execution.spec.js` (desktop, phone) | 8/8 pass |
| `e2e/bi-p726.spec.js` (the catalogue shares `Pages.jsx`) at three sizes | 9/9 pass |
| `e2e/p729-probe.spec.js` at three sizes (baseline and result) | 3/3 pass |
| `tests/bi-p729-scope.test.js` | Pass |
| Unit tests `bi-*`, `ui-v3*`, `i18n*`, `client-route-permissions` | 55/55 pass |
| `scripts/i18n_coverage.mjs --check` (Hindi 100%) | Pass |
| `scripts/i18n_hardcoded.mjs --check` | 785, no growth |
| `scripts/ui_v3_audit.mjs --check` | Up to date |
| `scripts/e2e_isolation_audit.mjs` | 465 specs, no writes into company 1 |
| ESLint (`src/client/modules/bi`, the new spec, fixture, probe and test) | Clean |
| `npm run build` | OK |

The unit test (`tests/bi-p729-scope.test.js`) checks:
- **Governed reports:**
  - each role's datasets: the quality engineer sees snags only, the CFO certifies, and the client and administrator are refused;
  - certification: a short reason is refused at `reason`, an uncertified dataset does not run, a second request is 409, the requester does not decide, a stale version is 409;
  - reconciliation and paging: a run equals the source bills of its scope (the cancelled bill left out, the project without bills absent), and pages of one row add up to the source;
  - a run without a measure is 400;
  - history: the snapshot equals the live figures, and a month without one is 404;
  - saved reports: a report needs a name; a shared report runs in the reader's scope and is not found by others; only the owner deletes;
  - schedules: the role code is checked, the report must be shared with the role first, a replayed idempotency key makes no second schedule, a stale version is 409, and a schedule is its owner's.
- **The builder:**
  - who opens it;
  - the preview's count and grouping add up to the projects in scope, and a state with none is empty;
  - no field is refused at `fields`;
  - the export holds the previewed projects;
  - saving: a duplicate name is 409, an empty name is 400, a shared report without roles is 400, a stale update or delete is 409, and only the owner changes a report.

The spec (`e2e/bi-p729.spec.js`) covers, at each size:
- **Valid submit:** a run (checked against the server's figures), a run by month with its total row, a run as of the captured month; a saved report; a schedule, paused; a certification requested; builder reports saved and shared, the export downloaded.
- **Untouched draft:** saves without a name and a request without a reason are said and nothing is created (counted on the server).
- **Negative validation:**
  - governed reports: a run with no measure, a month without a snapshot, a bad role code, a short reason (what was typed kept, the field marked), a reject with no comment;
  - the builder: no field, and a shared report with no roles.
- **Conflict and duplicate:** a request approved elsewhere while the CFO's form is open (Reload, then the dataset is certified); a builder name already used; a builder report changed elsewhere (Reload opens it as it is now).
- **Restricted role:** the quality engineer is told no dataset is certified yet; the requester is offered no decision and told why; the quantity surveyor opens the shared report from its address in their own scope, and an unknown report is said; the refused roles above are refused from the menu and the link.
- **List and Back:** a saved report opens at its address and Back returns to the list; deletes ask first.
- No page scrolls sideways; the main actions are 44 px.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots follow the CLS list report and form floorplan defaults.

## Next dependency

None blocks these routes. Findings 1–4 and 6 are for the BI owner; finding 5 is the shell's.
