# P726–P728 The report archive, the metric catalogue and the report catalogue

Three BI routes (part 27), one reviewed diff:
- **P726** `/bi/morning-reports` (`ReportArchive`, Report, Migrated, `bi.morning_report.view`, flag `ff.bi.p2705`). Role-aware menu.
- **P727** `/bi/metrics` (`MetricCatalogue`, Form, Migrated, `bi.metric.catalogue.view`, flag `ff.bi.p2703`). Role-aware menu.
- **P728** `/bi/reports` (`ReportCatalogue`, Form, Migrated, no permission in the registry, flag `ff.bi.p2701`). Role-aware menu.

P726 is the archive tab of `bi/MorningReport.jsx` (changed for P725 in the commit before this one); P727 is `bi/Metrics.jsx`; P728 is `ReportCatalogue` in `bi/Pages.jsx`, whose lifecycle filter and result cards the report builder shares (not changed). They reuse the parts of P716–P725:
- `useAct`, `FormErrors`, `check` and `summary` of `bi/biParts.jsx`;
- the 44 px layout of `masters.css` (its last rule now also names `.bi-mt` and `.bi-rc`).

The baseline is `760393e4` (P722–P725). The implementation is the commit that adds this report.

## The fixture

All captures use `e2e/bm-fixture.js` (`bmWorld`), which is the world of P722–P725 (`e2e/bx-fixture.js`: one company, the p2701–p2708 flags, HWY with records, BLD with none) and:
- the IT administrator and the planner;
- the site progress flag, so the catalogue lists the site's own report;
- an approved progress period of HWY with SPI 0.8750 and CPI 0.9500. BLD has none, which is no data, not zero;
- the monthly capture of the metrics, run by the IT administrator (2 projects, complete);
- the director's morning reports of five days (yesterday back to five days before today) and the project manager's of yesterday.

| Route | Brief | Permission · flag | Floorplan (UI audit) | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/bi/morning-reports` | P726 | `bi.morning_report.view` · `ff.bi.p2705` | Report, Migrated | DIR, PM, CFO, PD, PROCMGR; AUD, X-CLI, SYSADM (denied) | Pass |
| `/bi/metrics` | P727 | `bi.metric.catalogue.view` · `ff.bi.p2703` | Form, Migrated | PD, PCMGR, CFO, ITADM, SYSADM, DIR, PM, PLAN; AUD, X-CLI, SE (denied) | Pass |
| `/bi/reports` | P728 | none (the server's `self`) · `ff.bi.p2701` | Form, Migrated | PD, PM, DIR, CFO, AUD, SE, X-CLI, SYSADM (all hold it) | Pass |

Acceptance roles (from `src/server/platform/authz/templates.js` and `route-policy.js`, not changed):
- **P726:**
  - **Report owner and consumer:** each recipient (the director, CFO, project director, project manager, procurement and commercial managers) reads only their own reports. The server filters by recipient; the page never asks for another's.
  - **Denied:** the auditor, the client and the administrator. They are refused from the link, and the route is not in their menu.
- **P727:**
  - **Owners:** the project controls manager and the CFO certify (maker–checker: one requests, the other decides); the IT and system administrators run the monthly capture.
  - **Scoped readers:** the project director, director, project manager, planner and the other managers read the catalogue and the project metrics their module grants allow.
  - **Denied:** the auditor, the client and the site engineer.
- **P728:**
  - The registry declares no permission. `GET /bi/reports` is `self` behind the flag and the G1/G2 gates, and it lists each report only if the role holds that report's own permission and flag.
  - So every role opens the catalogue, each with its own list: the client sees none and is told so, the administrator one. That access was verified, not changed (finding 1).
- **Menu:** see `menu` in `probe-<device>.json`. It matches the grants at baseline and after.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. The probe (`e2e/p726-probe.spec.js`) has 41 entries per size: 35 pages and 6 refusals, before and after. For P727 and P728 it scans the whole main region, so the shell's breadcrumb (Home) and Add to favourites, shared by every page and not changed here, are counted on both sides.

## Results (probe, baseline → result)

| Size | Controls under 44 px | axe violations | Sideways overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280×800 | 153 → 50 (all 50 are the shell's Home and Add to favourites, two per main-region page) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 103 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 103 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

| Probe entry | Baseline | Result |
|---|---|---|
| `archive-bad-date` (`from=2026-02-30`) | *Something went wrong* | Said at the From field, with Clear dates |
| `metrics-certify-empty` (empty reason sent) | Nothing said (browser bubble only) | Summary takes the focus; field marked |
| `reports-export` (CSV downloaded) | Nothing said | Says the projects, filter and format |
| `metrics-capture` (ITADM) | Queued said | Queued said, with a link to the jobs |
| `metrics-domain-export` | No export (metric uncertified) | Same (finding 3) |
| Refusals (AUD, X-CLI, SYSADM, SE) | 6 refused | 6 refused |

## Defects found at baseline and fixed

**P726, the report archive** (the archive tab already had its scope line, its backwards-range check and Clear dates from P725):
- **A date that is not on the calendar** in the address (`from=2026-02-30`) showed *Something went wrong*. It is now checked before asking and said at its field, with **Clear dates**; a date the server refuses is said the same way.
- **Totals.** The table now has a total row: the number of reports (on this page of how many) and the sum of their exceptions.
- **Date context.** The scope line says report dates are in India time and both dates of a range are included (the server's `>=` and `<=`; the spec and unit test check a one-day and a three-day range).

**P727, the metric catalogue:**
- **Scope.** The page now says whose projects it counts and when the count was taken, that counts are numbers of projects, amounts in rupees and times in India time. A role that does not see the count is told so.
- **No data is not zero.** A project metric with no source value said "Unavailable" in English only; a project without an approved source showed only an empty card. Both now say no data, not zero, and a missing value is a dash.
- **Certification:**
  - The reason relied on the browser's `required` and `minLength` (bubbles only). It is now checked as the server checks it (5 to 500 characters) in a summary that takes the focus, at the field, and keeps what was typed.
  - A request already waiting (409) showed *Something went wrong*. It is said in the summary with **Reload**, the reason kept.
  - Reject and return were disabled until the comment had 5 characters. They now say why in a summary. A stale decision (409) offers **Reload**.
  - A request or a decision now says what was done; the requester is told another certifier decides. One error box was shared by the request and the decision; each form has its own.
- **Capture and exports** show that they run (Queuing…, Exporting…), say what was queued or downloaded (the month count and format), and say what refused them, in place of *Something went wrong*.
- **Text.** The freshness and quality labels, "project(s)", "Source revision", "Revision" and the decision buttons were English-only literals. They are in the catalogue (English and Hindi).
- **44 px.** The lineage summaries (20 px), the source and job links (18 px) are 44 px.

**P728, the report catalogue:**
- **Scope.** The page now says how many reports the role may open, and the Project Status report the projects in scope, its filter and when it was read.
- **Search.** A search says how many of the reports match it. One that finds nothing says so and offers **Clear search**. A role with no report is told so (it showed "No reports found", as if it had searched).
- **Filter.** A lifecycle state with no project says which state, and offers **Show all states**.
- **Export.** It said nothing when the file was downloaded (only a queued export was said) and showed *Something went wrong* when refused. It now shows that it runs and says what it downloaded: the projects, the filter and the format.
- **A company without the catalogue** (flag or gates off: the server's 404) showed *Something went wrong*. It now says the catalogue is not available.
- **44 px.** The module report links (18 px) and the pager are 44 px.

**Access.** These changes add no role grants and no business rule. Every control follows the server's `can*` or the grant it already checks. No server code changed.

## Findings for the module owner (not changed here)

1. **The report catalogue has no permission in the registry.** It is the server's `self` route behind the flag and gates, so every role opens it, each with the reports its own grants allow (the client none). This looks intended; if the route should be limited, that is a registry decision.
2. **The archive has no export.** Each report exports from its own page (PDF, XLSX, CSV); the archive lists them. An export of the list would be a new capability.
3. **The project-count export needs a certified metric and the list-exports flag** (`ff.ui.p0303`). A reader of an uncertified metric is offered no export and is not told why. Saying why would need the server's reason.
4. **The domain metrics have no address state.** The chosen metric and project are not in the URL, so a link cannot open a metric of a project. Adding them is the owner's decision (it changes the route parameters).
5. **The shell's breadcrumb (Home, 17 px) and Add to favourites (28 px)** are under 44 px on every page. They are the shell's, not these routes'.
6. **Lifecycle labels of the filter** ("Setup", "Execution" and so on) and the result cards' labels are English literals shared with the report builder. Moving them to the catalogue is a change to both routes.

## Checks run

| Check | Result |
|---|---|
| `e2e/bi-p726.spec.js` (P726, P727, P728) at desktop, tablet and phone | 9/9 pass |
| `e2e/bi-reports.spec.js`, `e2e/bi-morning-report.spec.js` (desktop, phone) | 4/4 pass |
| `e2e/bi-control-tower.spec.js`, `e2e/bi-execution.spec.js` (desktop, phone) | 4/4 pass |
| `e2e/p726-probe.spec.js` at desktop, tablet and phone (result) | 3/3 pass |
| `tests/bi-p726-scope.test.js` | Pass |
| Unit tests `bi-*`, `ui-v3*`, `i18n*`, `client-route-permissions` | 54/54 pass |
| `scripts/i18n_coverage.mjs --check` (Hindi 100% of the new keys; Telugu for every `mr` key) | Pass |
| `scripts/i18n_hardcoded.mjs --check` | 785, no growth |
| `scripts/ui_v3_audit` | Up to date |
| `scripts/e2e_isolation_audit.mjs` | 463 specs, no writes into company 1 |
| ESLint (`src/client/modules/bi`, new spec, fixture, probe and test) | Clean |
| `npm run build` | OK |

The unit test (`tests/bi-p726-scope.test.js`) checks:
- **The archive:** the director sees their five reports, newest first, not the project manager's; the sum of the rows' exceptions is the reports' own; a one-day range holds that day; a three-day range holds both ends; an empty range is empty; the project manager sees one and the CFO none; a day not on the calendar is refused at `from`; the auditor, the client and the administrator are refused.
- **The metric catalogue:** the count is the projects in scope; a capture holds the count; a reader does not capture; a short reason is refused at `reason`; nothing is requested until the form is sent; a second request is 409; the requester does not decide; a stale version is 409; another certifier approves; the SPI of HWY is 0.875 and BLD has none; the auditor, the client and the site engineer are refused.
- **The report catalogue:** it lists the Project Status report and the site's report; the report counts the projects, a state filter counts that state's, a state with none is empty; the export holds the same number of rows; the client is offered only what it may open; without the flag the catalogue is not found.

The spec (`e2e/bi-p726.spec.js`) covers, at each size:
- **Valid submit:** a certification requested and approved by another certifier (project count and SPI); the capture queued; the project-count history, the Project Status export.
- **Untouched draft:** an empty and a short reason are said and nothing is requested (counted on the server).
- **Negative validation:** an empty and a 2-character reason (what was typed kept, the field marked); a return with no comment; a date not on the calendar and a backwards range in the archive.
- **Conflict and duplicate:** the CFO requests the SPI certification while the project controls manager's form is open: refused with Reload, the reason kept; after Reload it waits.
- **Restricted role:** the requester is offered no decision and told who decides; the client and others see the catalogue their grants allow, or are told they have none; the denied roles above are refused from the menu and the link.
- **Report:** the archive's rows, total row and scope against the server; one-day and three-day ranges; another person's report absent; a row opens its report with the same exceptions; the catalogue's counts, search and filter against the server.
- No page scrolls sideways; the main actions are 44 px.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots follow the CLS report and form floorplan defaults.

## Next dependency

None blocks these routes. Findings 2–4 and 6 are for the BI owner; finding 5 is the shell's.
