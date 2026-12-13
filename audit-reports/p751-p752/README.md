# P751–P752 Security findings and performance test results

Two routes (parts 30.05–30.06, W14 / M-TST), one reviewed diff:
- **P751** `/admin/security-findings` (`SecurityFindings` in `tst/SecurityFindings.jsx`, Report). Permission `sct.finding.view`. Flag `ff.qa.p3005`. Acceptance roles:
  - the release reviewer (ITADM: runs the scans, reviews the controls, marks a finding fixed, asks the director about a risk, exports);
  - the UAT participant (AUD, the independent tester: records findings, re-tests a fix, exports; may not scan, fix or review);
  - the director (DIR), who decides an accepted risk or a false positive.
- **P752** `/admin/performance-tests` (`PerfResults` in `tst/PerfResults.jsx`, Form floorplan). Permission `tst.perf.view`. Flag `ff.qa.p3006`. Acceptance roles:
  - the release reviewer (ITADM: records the runs, exports a run);
  - the UAT participant (AUD: reads the runs; no export).

Both pages use the shared parts of the earlier rounds:
- `Missing`, `useExport`, `ExportOutcome`, `FormErrors` and `check` from `ai/aiParts.jsx`;
- `SearchField` and `ParamPanel` from `tst/common.jsx`;
- the `.tst-cls` 44 px layout in `ui-v3.css`.

No shared code, CSS, server code, route, permission, field or file column changed in this round, and no role gains or loses access.

The baseline is `bde2e8d9`: main after P749–P750 (PR #165). The implementation, fixture, probe, spec, unit test and baseline are commit `e613f9ad`. The result probe and this report are the commit after it.

## The fixture

`e2e/bc-fixture.js` (`bcWorld`) builds two companies per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Main company:**
  - `ff.qa.p3005` and `p3006`, and one user for each of SYSADM, ITADM, AUD, DIR, CFO, HRMGR, PM, SE and X-CLI;
  - the auditor has recorded four findings:
    - a critical (SQL injection in a report filter, CWE-89) and a high (another employee's record by its id, CWE-639) from the penetration test;
    - a medium from the mobile review (the offline cache survives sign-out);
    - a low from a review;
  - IT has marked the high fixed in commit `abcdef1`. It waits for the auditor's re-test.
  - IT has asked the director to accept the medium's risk until 2027-03-31. It waits for the director.
  - IT has reviewed two controls: DPDP-01 passes; PATH-EXPORT has a gap, which raises a review finding.
  - IT has posted a DAST scan: 412 checks and one low finding.
  - IT has recorded three performance runs on staging (`NODE`, "4 vCPU · 8 GB · Node 24"):
    - a load run that passes (commit `abcdef1`);
    - a load run whose list journey misses its SLO, with p95 640 ms against 500 ms (commit `abc1234`);
    - a soak run with 24 memory samples, flat.
- **Empty company:** the same flags and users; no finding, scan, review or performance run.
- **Synthetic responses in the spec:**
  - **no data:** the empty company, where nothing has been scanned, reviewed or recorded;
  - **empty results:** a search with no match; Soak with Fail on the performance runs;
  - **denied:**
    - security: CFO, HRMGR, PM, SE and X-CLI;
    - performance: DIR, CFO, HRMGR, PM, SE and X-CLI;
  - **limited connectivity:** a finding whose answer is lost after the server saved it;
  - **conflict:** a scan already running (409); a finding already recorded (409);
  - **missing:** `?finding=` naming a finding that does not exist; `?run=` naming a run that does not exist.

## Results (probe, baseline → result)

`e2e/p751-probe.spec.js` checked 35 role-and-route entries at each size. Each role's menu is the same at baseline and after. The same 11 entries are refused at both:
- security: CFO, HRMGR, PM, SE and X-CLI;
- performance: DIR, CFO, HRMGR, PM, SE and X-CLI.

Two states changed, both for a missing record:
- the missing finding: a generic error inside the page before, a "That finding does not exist" panel after;
- the missing run: a whole-page error before, a "That run does not exist" panel after.

| Size | Controls under 44 px (all entries) | axe violations | Sideways overflow | Console errors | "Something went wrong" |
|---|---|---|---|---|---|
| Desktop 1280×800 | 279 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Tablet 768×1024 | 124 → 0 | 5 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Phone 360×740 | 105 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |

The small controls at baseline were:
- the finding links of the list ("SEC-00001", 18 px high);
- the 16 **Review** buttons of the controls (28 px);
- the chart's **View as table**, **CSV** and **PNG** (24–28 px);
- the panel's buttons;
- the performance page's run links.

The 5 tablet axe violations at baseline were all `scrollable-region-focusable`: the journeys table at 768 px scrolls sideways and could not be reached by keyboard. The four tables of the two pages are now named, focusable regions.

| Probe entry | Baseline | Result |
|---|---|---|
| `findings` (ITADM, SYSADM, AUD, DIR) | The verdict and the tiles; no scope line, count or filter summary | "This company · n finding(s) recorded · latest scan: DAST SCN-…, date", and "n finding(s)" over the list |
| `findings` (empty company) | "Go-live clear" with nothing tested; Critical 0 and High 0; authorisation "—%" | The badge reads "Not tested yet". "Nothing has been scanned, reviewed or reported in this company yet … this is not a clean result". The tiles read "Not tested" and "No scan". For IT, the scope line says no scan has run yet. |
| `search` / search (spec) | The search went only on Enter, and a search under 2 characters was silently dropped | A search form with a button, for the title, endpoint or finding number. "Type at least 2 characters to search." under the field, with nothing changed. "n finding(s) · "cache"", with **Clear**. |
| export (spec) | No progress or outcome, and the file ignored the search | The page says what an export holds. Then "Saving the file…" and "Saved n finding(s) · "cache" as CSV.". Its rows equal the list, with the search. |
| scan (spec) | A scan that failed or was already running gave a generic error | "Running the … scan…", then the result. A failure says why and that nothing changed. |
| `record-open` / record (spec, AUD) | Native bubbles one at a time; a finding already recorded and a failed save gave a generic error | Checked on Save, with a summary linked to each field: a title of at least 5 characters, a weakness like CWE-639. "The same finding is already recorded", said on the title. What was typed is kept. One draft key: a save retried after a lost answer records one finding. Then "Finding SEC-… recorded." |
| `panel-fix` (ITADM, the critical) | The risk form sent a hidden "accept" (422 for a critical); "accept" had no review date (400) | A critical offers only a false positive, and says why. An accepted risk asks for its review date (from today). Mark fixed checks the commit (7–40 hex characters) and the reason before sending. |
| `panel-retest` (AUD, the high) | **Pass** and **Fail** were disabled until a note was typed, without saying why | The buttons are enabled, and the note is checked on press: "Say what the re-test did". Then "Finding SEC-… re-tested and closed." |
| `panel-decide` (DIR, the medium) | **Reject** sent a fixed comment, "Refused: fix the finding" | **Reject** opens "Why is the decision refused?", checked on Send. Then "The decision on finding SEC-… is refused; it is open again." |
| `panel-missing` | "Something went wrong" inside the page | "That finding does not exist", with **Back to every finding** |
| `review-open` (ITADM) | Native bubbles | Evidence of at least 10 characters, checked on Save. Then "Control … reviewed: …". |
| `perf` (ITADM, SYSADM, AUD) | Run, environment and tool only; no commit, and no one who recorded it | "This company · n run(s) recorded · each journey judged against the SLOs in force when it was recorded". Also "RUN-… · environment staging · NODE · commit abc1234 · recorded by …, date" and the machine. The run list shows each run's commit and marks the selected one (`aria-current`). |
| `perf-fail` / export (spec) | No progress or outcome | The page says what an export holds. Then "Saved the 4 journey(s) of run … as CSV.". Its rows equal the run's journeys. |
| `perf-soak` | The trend drew a kind the run did not measure as 0 ms | A gap in its line. A run with no memory figures reads "No samples", not "— MB". |
| `perf-filter` | "No performance run recorded" for a filter with no match | "0 run(s) · Soak · Fail", with **Clear** |
| `perf-missing` | The whole page was an error | "That run does not exist", with **Show the latest run** |
| `empty` (perf, ITADM and AUD on the empty company) | "No performance run recorded", the same for both | IT is told to record a run. The auditor is told that no SLO has been measured, "this is not a pass", and that IT records the runs. |

## Defects found at baseline and fixed

**P751 `/admin/security-findings`**
- **Nothing tested read as a clear go-live.** A company with no finding, no scan and no reviewed control showed "Go-live clear", with Critical 0 and High 0. It now reads "Not tested yet", and the tiles read "Not tested" and "No scan".
- **The risk form sent a hidden "accept" for a critical**, which the server refuses (422). It now offers only a false positive, and says why.
- **An accepted risk was sent without its review date**, which the server refuses (400). The date is now asked for and checked.
- **The director's refusal sent a fixed comment.** It now needs a written reason.
- The export ignored the search, and had no progress or outcome.
- A finding already recorded (409) and a failed save gave a generic error. A save retried after a lost answer could record the finding twice.
- The re-test buttons were disabled without saying why.
- A finding that does not exist gave "Something went wrong".
- A scan that failed gave a generic error.
- The list had no count or filter summary, and no **Clear**. The search went only on Enter, and a short search was silently dropped.
- The forms used native bubbles, one at a time. They are now checked on Save, with a linked summary, and the values are kept.
- 44 px: the finding links, the Review buttons, the chart's buttons and the panel's buttons.

**P752 `/admin/performance-tests`**
- **A run that does not exist broke the whole page.** It is now said as missing, with the way to the latest run.
- **A filter with no match said "No performance run recorded".** The no-data state is now shown only when nothing is filtered. A filter says "0 run(s) · …" and offers **Clear**.
- **The trend drew a kind a run did not measure as 0 ms.** It is now a gap.
- The run's commit and who recorded it were not shown.
- The memory tile read "— MB" for a run with no samples. It now reads "No samples".
- The export had no progress, scope or outcome.
- The tables scrolled sideways at 768 px and could not be reached by keyboard.
- 44 px: the run links and the chart's buttons.

## Invariants checked

- **Exact commit and environment provenance:**
  - each performance run names its environment, tool, machine, commit, who recorded it and when;
  - the security page names its latest scan;
  - each export says its scope and filters, and its rows equal the list or the run (spec and unit test).
- **Reviewer evidence for each gate:**
  - a finding is marked fixed only with a commit (checked before sending, as on the server);
  - someone other than the person who fixed it re-tests, with a note (the server refuses the fixer, 403);
  - a critical is never accepted;
  - an accepted risk has its review date and a reason;
  - the director refuses only with a written reason, and the finding is open again;
  - a control is reviewed only with written evidence.
- **Staged go/no-go:**
  - the go-live gate (blocked by an open critical or high) and the performance verdict are unchanged;
  - nothing tested is said as no data, never as clear, zero or a pass.
- **No accidental role or business change:**
  - each route's roles are unchanged (unit test and probe);
  - only holders of the record, manage, retest, scan, review and export keys see those actions;
  - only the director the request waits for sees Approve and Reject;
  - the exports' columns are unchanged.
- **Progress and recovery:**
  - scans, saves and exports say they are working, then their outcome;
  - a lost answer can be pressed again without recording the finding twice.

## Findings for the module owner (not changed here)

1. **The stored visual baselines of these routes predate the CLS rounds.** `e2e/a0-visual.spec.js` keeps images of these routes. The new scope lines, filter summaries and 44 px targets change the first screen, so the images need the reviewed update: `npm run test:visual:update` with `VISUAL_ROUTES_FILE` naming the routes. That update is for the visual approval that this report leaves pending.
2. **The server reports "go-live not blocked" for a company where nothing is tested.** The page now reads that case as "not tested" itself: no finding, no scan, and every control unreviewed. Whether the go-live gate should also need a scan and the reviewed controls before it reads clear is for the go-live testing owner.
3. **The auditor can read the performance runs but not export one** (no `tst.perf.export`). This is kept as the grants are. The page says nothing about an export to the auditor.
4. **The trend of p95 by kind shows every run, whatever the filter.** The filter narrows the run list only. This is kept as the server returns it; whether the trend should follow the filter is for the module owner.

## Checks run

- `e2e/adm-p751.spec.js` (ctr config): **6/6**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P751 (ITADM, AUD, DIR; CFO refused):**
    - the scope line and the list's count, equal to the server; the go-live gate blocked;
    - a one-letter search said; a search, its count and its CSV export (outcome, and rows equal to the list); Clear;
    - a scan already running (409), said;
    - the critical's risk form: false positive only, no review date; a commit that is not one, said and kept; the reason checked;
    - a finding that does not exist, then back;
    - the auditor's finding checked (title and weakness), one already recorded (409, said on the title), and one whose answer is lost after the server saved it, saved again as one finding;
    - the auditor's re-test, its note checked on press, then closed;
    - the director's refusal, its reason checked, and the finding open again;
    - the empty company: "not tested", never clear.
  - **P752 (ITADM, AUD; DIR refused):**
    - the scope line; the provenance of a run (environment, tool, commit, who) and its machine; the selected run marked;
    - its CSV export's outcome, and rows equal to its journeys;
    - a run that does not exist, then the latest;
    - Soak with Fail: not "no run recorded"; Clear; Fail alone;
    - the auditor reads, with no export;
    - the empty company: "not a pass".
  - Each test also checks 44 px, no sideways overflow and no console errors.
- `tests/tst-p751-scope.test.js`: **pass**.
  - Access to both routes, and each role's actions, are unchanged.
  - Nothing tested: no finding, scan or reviewed control, and the server's "not blocked". No performance run: "not tested".
  - A finding sent twice with one draft key is one finding. The same finding again is 409, and a short title is 400. A finding or a run that does not exist is 404.
  - A critical is never accepted (422). An accepted risk without its date is 400. The fixer may not re-test (403). A refused decision opens the finding again.
  - The export holds the list, for each filter and the search.
  - A kind a run did not measure is null in the trend. A filter with nothing has no runs. The run export holds the run's journeys; the auditor may not export it.
- **Existing specs** on the result build (local config, desktop and phone): `tst-qa` (the test programme, security findings and performance consoles) and `tst-golive`, **4/4**.
  - No shared code or CSS changed, so the earlier rounds' specs were not run again.
  - `tst-a11y-sweep` was not run in this round. The only change it would see is the four tables becoming named, focusable regions, and the probe checks those pages with axe at three sizes (0 violations).
- **Unit tests:** tst-*, golive, integrations, ui-v3*, i18n*, client-route-permissions, design-literals, sct-* and security-api, **112/112**.
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - design literals: no growth (no CSS changed);
  - `ui_v3_audit`: 756 pages;
  - isolation audit: 481 specs, 0 writes into company 1;
  - route check (5 333 routes), flag check (281 flags) and permission audit OK.
- ESLint clean; `tsc` clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS report and form floorplan defaults. The baseline is in `baseline/`.

## Next dependency

None blocks these routes. Finding 1 is for the visual approval; findings 2 and 4 are for the go-live testing owner. This closes the go-live testing consoles of W14 (P747–P752).
