# P753–P755 Accessibility validation, operations runbooks and the documentation library

Three routes (parts 30.07–30.09, W14 / M-TST), one reviewed diff:
- **P753** `/admin/accessibility-validation` (`A11yValidation` in `tst/A11yValidation.jsx`, Report). Permission `tst.a11y.view`. Flag `ff.qa.p3007`. Acceptance roles:
  - the release reviewer (ITADM: records sweeps and sessions by hand, marks an issue fixed, exports);
  - the UAT participant (AUD: reads and exports; no record or fix);
  - the system administrator (SYSADM), who signs the validation off.
- **P754** `/admin/operations-runbooks` (`Operations` in `tst/Operations.jsx`, Report). Permission `ops.runbook.view`. Flag `ff.qa.p3008`. Acceptance roles:
  - the release reviewer (ITADM: syncs and submits the runbooks, keeps the rota, exports);
  - the UAT participant (AUD: reads; no sync, shift or cancel);
  - the system administrator (SYSADM), who approves a runbook and acknowledges a page.
- **P755** `/help/documentation` (`DocumentationLibrary` in `tst/DocumentationLibrary.jsx`, List report). Permission `hd.ticket.raise`. Flag `ff.qa.p3009`. Acceptance roles:
  - the release reviewer (ITADM: generates the package, reads every manual, exports);
  - the UAT participant (AUD: reads every manual);
  - a manual's owner (HRMGR in the fixture), who approves or rejects the manuals waiting for them;
  - a field user (SE), who reads the manuals of their own role and the exercises.

The three pages use the shared parts of the earlier rounds:
- `Missing`, `useExport`, `ExportOutcome`, `FormErrors` and `check` from `ai/aiParts.jsx`;
- `SearchField`, `PillTabs` (with `prefix`, so a tab names the panel it controls) and `ParamPanel` from `tst/common.jsx`;
- the `.tst-cls` 44 px layout in `ui-v3.css`. One rule is added to it: a row's selection box is a 44 px target (`.tst-pick`, its label is the hit area).

No server code, route, permission, field or file column changed in this round, and no role gains or loses access.

The baseline is `3a4e8a70`: main after P751–P752 (PR #166). The implementation, fixture, probe, spec, unit test and baseline are commit `9e41aa06`. The result probe and this report are the commit after it.

## The fixture

`e2e/bd-fixture.js` (`bdWorld`) builds two companies per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Main company:** `ff.qa.p3007`, `p3008` and `p3009`, and one user for each of SYSADM, ITADM, AUD, PD, DIR, CFO, HRMGR, PM, SE and X-CLI.
  - **Accessibility:** IT has posted:
    - an axe sweep at 1280 px: a business page with a serious contrast finding (`/site/dprs`), a console page with a critical finding that IT marked fixed in commit `abcdef1`, a page with a moderate finding only, a clean page;
    - an axe sweep at 360 px, all clean;
    - a responsive sweep at 360 px: one page scrolls sideways by 24 px;
    - two device journeys by hand (the real Android passes, the real iPhone fails) and two screen-reader sessions (NVDA passes, TalkBack fails).

    The verdict is blocked by the one business page.
  - **Operations:**
    - the pipeline has deployed staging (one success, one failure) and production;
    - IT has rolled back test and posted a zero-downtime rehearsal of staging;
    - the runbooks are synced; IT submitted "deploy" and "rollback", and the system administrator approved "rollback";
    - IT is on call at L2 and the site engineer at L1;
    - one page waits for IT's acknowledgement, and one found nobody on call (L3).
  - **Documentation:**
    - IT generated a package of five manuals: the site engineer's and the project manager's role manuals, the site engineer's quick reference card, the security guide and the sandbox exercises;
    - IT sent them to their owners; the HR manager, who owns two, approved one and rejected another with a reason.
- **Empty company:** the same flags and users; no sweep, deployment, synced runbook, shift or package.
- **Synthetic responses in the spec:**
  - **no data:** the empty company;
  - **empty results:** a search or a filter with no match;
  - **denied:**
    - accessibility and operations: PD, DIR, CFO, HRMGR, PM, SE and X-CLI;
    - documentation: X-CLI;
  - **missing:** `?result=` naming a result that does not exist; `?runbook=` naming a runbook that does not exist;
  - **conflict:** an issue already marked fixed (409).

## Results (probe, baseline → result)

`e2e/p753-probe.spec.js` checked 54 role-and-route entries at each size. Each role's menu is the same at baseline and after. The same 15 entries are refused at both:
- accessibility and operations: PD, DIR, CFO, HRMGR, PM, SE and X-CLI;
- documentation: X-CLI.

Two states changed:
- the missing result: a generic error inside the page before, a "That result does not exist" panel after;
- a one-character search of the documentation library: the whole page was "Something went wrong" before; after, it is said under the field and the page stays.

| Size | Controls under 44 px (all entries) | axe violations | Sideways overflow | Console errors | "Something went wrong" |
|---|---|---|---|---|---|
| Desktop 1280×800 | 241 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Tablet 768×1024 | 60 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Phone 360×740 | 41 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |

The small controls at baseline were:
- the result links and the row links of the three lists (18–24 px high);
- the chart's **View as table**, **CSV** and **PNG** (24–28 px);
- the panel's and the rota's buttons, and the deployments' **Cancel** (28 px);
- the documentation library's selection boxes (16 px).

On the phone at baseline, the accessibility page's search sat inside the parameter sheet, so the probe's one-letter search could not reach it. It is now a search form on the page.

| Probe entry | Baseline | Result |
|---|---|---|
| `a11y` (ITADM, SYSADM, AUD) | The verdict and the tiles; no scope line, count or filter summary | "This company · 4 page(s) swept at 2 width(s) · latest run A11Y-… (Screen reader) by …, date", and "5 result(s) · Open or fixed" over the list |
| `a11y-empty` (ITADM and AUD, empty company) | Tiles at "0" in green (business pages with serious findings 0), as if swept and clean | "This company · nothing swept or recorded yet"; "Until then nothing is known: this is not a pass". The tiles read "Not tested". The auditor is told that IT runs the sweep. |
| `a11y-short` / search (spec) | The search went only on Enter, and a one-letter search was silently dropped | A search form with a button. "Type at least 2 characters to search." under the field, with nothing changed. "n result(s) · "dprs"", with **Clear**. |
| export (spec) | No progress or outcome, and the file ignored the search | The page says what an export holds; then "Saving the file…" and "Saved n result(s) … as CSV". Its rows equal the list, with the search. |
| `a11y-missing` | "Something went wrong" inside the page | "That result does not exist", with **Back to every issue** |
| `a11y-panel` (ITADM, the blocker) | Mark fixed sent whatever was typed | The commit (7–40 hex characters) is checked before sending, said on the field and kept. An issue already fixed (409) says so, with **Reload**. |
| `a11y-record` (ITADM) | Native bubbles; a failed journey without notes gave a generic error | Checked on Save, with a linked summary: a journey of at least 3 characters, a device, and what failed (10 characters) for a failure. One draft key per session. |
| sign-off (spec) | **Refuse** sent no comment, which the approval engine refuses (400) | **Refuse** opens "Why is the sign-off refused?", checked on Send. |
| `ops` (ITADM, SYSADM, AUD) | No scope or date context. Deployments without their date or who ran them. | "This company · latest deployment DEP-… on Staging, date · parity read from infra/environments (16 settings each) on this load". Each deployment has who and when, its pipeline run, its commit and its reason. |
| `ops-filter` | "No deployments" for a filter with no match | "0 deployment(s) · Production · Failed", with **Clear**, and "No deployment matches" |
| `ops-empty` (ITADM and AUD, empty company) | "No data for Deployments by environment. Change the filters." | "This company · no deployment recorded yet" |
| `ops-runbook-open` (AUD) / missing runbook (spec) | A runbook opened in page state only. No deep link. | `?runbook=` opens it, and a refresh keeps it. A runbook that does not exist (or a malformed name) says so, with the way back. Its state line names the approved version, who approved it and when. |
| `ops-oncall` (ITADM, AUD) / shift (spec) | Native bubbles; unnamed **Cancel** and **Acknowledge** buttons; a cancel went at once | The shift is checked on Add: a person, a start, and an end after the start. **Cancel** names the shift and asks first. **Acknowledge** names the page. The auditor has no cancel or add. |
| `docs` (SE) | "5 manuals · 1 approved" for the whole package while the site engineer reads 3 | "The manuals of your roles and modules, the guides you may read", and "3 manual(s)" |
| `docs-short` (ITADM) | The whole page: "Something went wrong" (a one-character search is 400) | "Type at least 2 characters to search." under the field; the page stays |
| `docs-filter` | A filter with no match read like an empty library | "0 manual(s) · Guide · Approved", with **Clear** |
| `docs-reject` (HRMGR) | **Reject** was disabled until a comment was typed, without saying why | Pressed, it is checked: a selection, and a reason of at least 5 characters, in a linked summary. Then "n approved / rejected", and the manuals not decided, each with why. |
| `docs-drift` (AUD) | Unchanged | Unchanged (screen changes since the package) |

## Defects found at baseline and fixed

**P753 `/admin/accessibility-validation`**
- **Nothing swept read as clean.** A company with no sweep showed "Business pages with serious findings 0" in green. It now reads "Not tested", and says that nothing is known yet.
- **The sign-off refusal could never be sent.** It sent no comment, which the approval engine refuses (400). It now asks for the reason.
- **A result that does not exist** gave "Something went wrong". It is now said, with the way back.
- **The export ignored the search**, and had no progress or outcome.
- The search went only on Enter, and a short search was silently dropped.
- The list had no count, filter summary or **Clear**.
- The session form used native bubbles, and a failed journey without what failed gave a generic error. It is now checked on Save; a session retried after a lost answer records one session.
- The fix form sent any text as a commit.
- The scroll tables could not be reached by keyboard.
- 44 px: the result links, the chart's buttons and the panel's buttons.

**P754 `/admin/operations-runbooks`**
- **No scope or date context.** The deployments had no date, no one who ran them, and no pipeline run. The page now says its scope and its latest deployment.
- **A filter with no match said "No deployments".** The no-data state is now shown only when nothing is filtered.
- A runbook had no deep link, and one that does not exist could not be said.
- The shift form used native bubbles. An end before the start gave a generic error.
- **Cancel** and **Acknowledge** did not name their shift or page, and a cancel went without asking.
- The export had no progress, scope or outcome.
- The tabs named no panel.
- 44 px: the chart's buttons and the rota's buttons.

**P755 `/help/documentation`**
- **A one-character search broke the whole page.** The server refuses it (400), and the page replaced itself with "Something went wrong". It is now said under the field, and never sent.
- **Cross-scope figures.** A reader of their own manuals saw the package-wide counts ("5 manuals · 1 approved") of manuals they cannot read. Those counts are now shown only to those who read every manual.
- **The owner's Reject was disabled without saying why.** The decision is now checked on press: a selection, and a reason for a rejection. The outcome says what was decided and what was not.
- The exports, the files and the ZIP had no progress or outcome.
- A package being generated said nothing while it was queued.
- The list had no filter summary or **Clear**.
- 44 px: the selection boxes, the row links and the buttons.

## Invariants checked

- **Exact commit and environment provenance:**
  - each accessibility run names its kind, width, who ran it and when;
  - a fixed issue names its commit, checked as one before it is sent;
  - each deployment names its environment, build, pipeline run, commit, who and when, and the parity line names its source;
  - the documentation package names its build, who generated it and when;
  - each export says its scope and filters, and its rows equal the list (spec and unit test).
- **Reviewer evidence for each gate:**
  - the accessibility sign-off is asked only when swept and not blocked, and refused only with a reason;
  - a runbook is approved by the system administrator, not by IT who submitted it;
  - a manual is decided only by its owner, and rejected only with a reason.
- **Staged go/no-go:**
  - the accessibility verdict and its blocker count are unchanged;
  - nothing swept is said as no data, never as zero findings or a pass;
  - no deployment, no synced runbook and no package are said as such.
- **No accidental role or business change:**
  - each route's roles are unchanged (unit test and probe);
  - only holders of the record, sign-off, manage, deploy, on-call and generate keys see those actions;
  - the exports' columns are unchanged;
  - the field user reads exactly the manuals the server gives them.
- **Progress and recovery:**
  - saves, exports, files and the package say they are working, then their outcome;
  - a session retried after a lost answer is recorded once (one draft key);
  - a conflict (409) is said, with **Reload**.

## Findings for the module owner (not changed here)

1. **The stored visual baselines of these routes predate the CLS rounds.** `e2e/a0-visual.spec.js` keeps images of these routes. The new scope lines, filter summaries and 44 px targets change the first screen, so the images need the reviewed update: `npm run test:visual:update` with `VISUAL_ROUTES_FILE` naming the routes. That update is for the visual approval that this report leaves pending.
2. **A runbook cannot be rejected from the page.** The approval engine supports a rejection, but the page offers only approval. A rejection is a new capability, which this round does not add; it needs its own acceptance plan.
3. **The manuals' API is self-service.** The library's read is guarded only as "signed in", so X-CLI, refused by the page's permission, can still read the exercises through the API. Whether the API should require `hd.ticket.raise` is for the module owner.
4. **A decision without its comment answers 200.** `POST /tst/manuals/decisions` with `reject` and no comment decides nothing and lists why for each manual, but answers 200. The page now checks the reason before sending. A 400 would be clearer for other clients.

## Checks run

- `e2e/adm-p753.spec.js` (ctr config): **9/9**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P753 (ITADM, AUD; PD refused):**
    - the scope line (who ran the latest run), and the list's count, equal to the server;
    - a one-letter search said; a search, its count and its CSV export (outcome, rows equal to the list with the search); Clear;
    - a result that does not exist, then back;
    - a commit that is not one, said and kept; then the issue fixed;
    - a failed session without what failed, said; then recorded;
    - the auditor reads and exports, with no record or fix;
    - the empty company: "not tested", never zero findings.
  - **P754 (ITADM, SYSADM, AUD; SE refused):**
    - the scope line; a filter with nothing (Clear); the CSV export's rows;
    - a runbook that does not exist; the system administrator approves a runbook;
    - a shift that ends before it starts, said, then added; a shift cancelled after asking; a page acknowledged;
    - the auditor reads with no sync; the empty company says that nothing is recorded.
  - **P755 (ITADM, HRMGR, SE; X-CLI refused):**
    - a one-letter search said, and the page stays; a filter with nothing (Clear); the CSV export's rows;
    - the field user sees the manuals of their role, with no package-wide figures;
    - the owner's reject checked (a selection, a reason), and the outcome said.
  - Each test also checks 44 px, no sideways overflow and no console errors.
- `tests/tst-p753-scope.test.js`: **pass**.
  - Access to the three routes, and each role's actions, are unchanged.
  - Nothing swept is "blocked" on the server with no sweep.
  - Each export holds its list, for each filter and the search.
  - A one-character search is 400, on accessibility and on the manuals.
  - A result or a runbook that does not exist is 404; a malformed runbook name is 400.
  - A commit that is not one is 400; an issue already fixed is 409.
  - A session sent twice with one draft key is one run. A failed journey without notes, or a device journey without its device, is 400.
  - The sign-off of a blocked validation is 422; a refusal without its reason is 400.
  - A shift that ends before it starts, or for someone with no account, is 400. The auditor may not cancel a shift (403).
  - The package-wide counts include manuals the field user does not read. A rejection without a comment decides nothing and says why.
- **Existing specs** on the result build (local config, desktop and phone): `tst-golive-docs` (the three consoles) and `guides-pack51` (the help link to the library), **4/4**.
  - `tst-a11y-sweep` was not run in this round. The probe checks the three pages with axe at three sizes (0 violations).
- **Unit tests:** tst-*, golive, integrations, man-manuals, ui-v3*, i18n*, client-route-permissions and design-literals, **93/93**.
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - design literals: no growth (`ui-v3.css` 1 / 136, unchanged);
  - `ui_v3_audit`: 756 pages;
  - isolation audit: 482 specs, 0 writes into company 1;
  - route check (5 333 routes), flag check (281 flags) and permission audit OK.
- ESLint clean; `tsc` clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS report and list report defaults. The baseline is in `baseline/`.

## Next dependency

None blocks these routes. Finding 1 is for the visual approval; findings 2 to 4 are for the module owner. Next in W14: P756, Go-Live Readiness (`/admin/go-live`), which reads the accessibility sign-off, the runbooks and the documentation package as its criteria.
