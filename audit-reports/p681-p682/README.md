# P681–P682 Inter-company reconciliation and consolidated statements

Two routes, one reviewed diff. Both are in `InterCompanyPages.jsx` (part 23.15, flag `ff.fin.p2315`). The file's other pages, the inter-company transactions (P680) and the JV partner statement, did not change.

Both reuse:
- the finance form and question helpers from P638 and P641: `keepInAddress`, `AskPanel`, `DownloadButton`, `DownloadError`, `useDownload`, `useGlRunner`;
- the shared page parts from P666 (`pageParts.jsx`): keyboard tabs, the month and date checks, a value kept in the address (`useKept`), the grant check;
- the 44 px layout of `masters.css` (`fin-masters`), with classes already there. No CSS was added.

The baseline is `d0f63e03`, main after the P676–P680 merge (PR #154). The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/icr-fixture.js` (`icrWorld`). It holds a group of two companies, each with the 2026-27 financial year:
- **The parent (Tower A's books):** ₹1 crore of capital in April; last month ₹50 lakh billed and ₹20 lakh of cost on Tower A.
- **The subsidiary:** its own accounts manager and a cost centre. The parent's CFO keeps it as a 100 % subsidiary.
- **Three charges of the parent to it, dated today:**
  - ₹1,25,000, posted (approved by a second accounts manager and accepted by the subsidiary);
  - ₹80,000, waiting for the subsidiary;
  - ₹45,000, a draft.
- **A one-sided line:** ₹10,000 on the parent's inter-company receivable today, against the bank, from no transaction.

So last month's consolidation matches and can be finalised; this month's has the waiting charge and the one-sided line, so it cannot. Everything the people do goes through the API as the people who may do it. The journals, the users and the cost centre are rows put in the database. The flag is on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/ic-reconciliation` | P681 | `fin.transaction.view` · `ff.fin.p2315` | Form | ACCMGR, CFO, DIR, AUD, subsidiary ACCMGR, FINEX and SE (denied) | Pass |
| `/finance/consolidation` | P682 | `fin.consolidation.view` · `ff.fin.p2315` | Form | CFO, ACCMGR, DIR, AUD, FINEX and SE (denied) | Pass |

The acceptance roles were CFO, ACCMGR and an authorised finance maker:
- **ACCMGR is the finance maker here.** It runs the consolidation (`fin.consolidation.run`) but may not finalise it.
- **CFO** runs and finalises.
- **FINEX** (the finance executive) holds neither the inter-company nor the consolidation grant, so it was checked as refused, from the menu and from the direct link.
- **DIR and AUD** read and export, nothing more; **SE** holds none of the grants.

The brief's "Check menu and direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`): both entries for ACCMGR, CFO, DIR and AUD; neither for FINEX and SE, whose direct links say No permission.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the two routes they include:
- the reconciliation as the subsidiary;
- the profit and loss and eliminations tabs;
- this month (not finalisable);
- a month outside the years.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 22 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 22 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 22 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

**Before the change**, these controls were under 44 px, at every size:
- the header links (18 px);
- the one-sided line's journal link (20 px);
- the waiting transaction's link (40 px).

The probe's record of each role, route and size is in `result/probe-<device>.json`.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- **Actions offered without their grant**, which the server then refused:
  - Save the run, to the director and the auditor (no `fin.consolidation.run`);
  - Finalise, to the accounts manager, the director and the auditor (no `fin.consolidation.finalise`).
- **Links to pages a role cannot open:**
  - the consolidation's link to the reconciliation (needs `fin.transaction.view`);
  - a one-sided line's journal (needs `fin.journal.view`, see the findings).
- The reconciliation now links to the consolidated statements for who may read them.

**Finalising asked on the page.** Finalise acted at once. It now opens the on-page panel from P641:
- its heading takes the focus, and the question says the run is worked out again and supersedes an earlier final run of the same month and period;
- the server's answer is said in the panel: "cannot be finalised: unmatched inter-company balances …" (422) when the month still has unmatched balances, and "Only a draft run is finalised." (409) when the run was finalised elsewhere meanwhile. After a refusal the runs list is read again, so the row shows its real state;
- Cancel gives the focus back to Finalise.

Save the run says it is working, and a run the server refuses is said on the page. In a month outside the years Save the run is not offered.

**Forms** (the Form floorplan).
- **As of (reconciliation):** a calendar date up to today; a later day is said at its field, what was typed stays, and the last good day's figures stay shown. The field says the balances run to the end of that day.
- **Month (consolidation):** a month that has started; a later month is said at its field and Save the run waits for a good month. The field says the statements end with that month.
- **Period:** says how far back the figures go (the month, the quarter, from April, or the financial year).
- **Units:** the reconciliation says what Ours and Theirs mean and why a matched pair adds up to nil (the counterpart's side is shown with its own sign).

**State in the address.**
- **Reconciliation:** the day.
- **Consolidation:** the month, the period and the statement tab. Before, none was kept and a reload went back to last month's balance sheet.
- Defaults are left out of the address, and every value survives a reload. Both pages keep their figures while the next ones load.
- A month of no financial year (422) says so ("No financial year of the parent covers …"), instead of the generic error with Try again.

**The statements.**
- The balance sheet, profit and loss and eliminations are keyboard tabs (arrow keys) with their panel, instead of a row of buttons.
- A figure below nil is red and bold, and named in words for a screen reader.
- A scope line says the dates and the companies with their holdings, announced as the figures change.

**Export.** It used `alert()` on failure. It now says it is preparing the file, shows a failure on the page, and names the file with the period (`consolidated-<month>-<period>.csv`, as the server does). The data, the scope and the audit of the export are unchanged.

**Layout.**
- Every control on the two routes is a 44 px target.
- On a phone the run and export bar is not pinned, so it does not sit over the fields above the keyboard.
- The cards and lines use the classes of `masters.css` instead of inline pixel styles. `InterCompanyPages.jsx` goes from 7 literal lengths to 3 (the three are in the unchanged JV partner statement).

No reconciliation rule, elimination, consolidation figure, finalisation rule, posting or segregation-of-duties rule changed. No server code changed.

## Findings for the module owner (not changed here)

1. **Role-scoped journal links.** Every default role with `fin.transaction.view` also holds `fin.journal.view`. The gating of the one-sided line's journal link is in place but cannot be seen with the default roles.
2. **A second draft run of the same month.** Save the run always makes a new draft (`CON/<month>/<period>/n`), even when an identical draft is waiting. The request is idempotent only per click. Whether to refuse or replace an identical draft is a new rule for a separate acceptance plan.
3. **No investment account is seeded.** The consolidation sets the parent's investment against the subsidiary's share capital, but the standard chart has no investment-in-subsidiary account, so the fixture's eliminations are the inter-company balances and charges only.
4. **Runs are not opened on the page.** The server returns one run with its stored statements (`GET /consolidations/:id`), but the page lists runs without opening them. A run view is a new capability with its own acceptance plan.

## Checks run

| Check | Result |
|---|---|
| `e2e/icr-p681.spec.js`, desktop, tablet and phone | 6 pass, 0 fail |
| `e2e/p681-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `ic-p2315` spec (desktop and phone, as it is written) | 2 pass, 0 fail |
| `ic-p2315`, `design-literals`, `architecture`, `ui-v3`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests; i18n coverage check | Pass |
| Full unit suite (`tests/*.test.js`) | 2,325 tests: 2,307 pass, 17 skipped, 1 fail. The failure is the test catalogue's scanner test (`tests/tst-catalogue.test.js`), which was already red on main and on #153 and #154 (unit shard 3); it is fixed with P683–P684 (see that report) |
| `npm run build`, scoped ESLint | Pass |
| `npm run erp:regression -- --skip-e2e --skip unit-api,coverage-gate` | All 25 stages pass |

The spec covers, at each size:
- **Valid submit:** a draft run saved by the accounts manager; last month's run finalised by the CFO.
- **Untouched draft:** the default month, period and tab are not written to the address; a run left as a draft stays a draft.
- **Negative validation:** a later day, a later month, a month outside the years.
- **Conflict and duplicate:** finalising a run that was finalised elsewhere (409), and the earlier final run superseded.
- **Refused business rule:** finalising this month's run (422 in the panel).
- **Restricted roles:** DIR and AUD offered neither Run nor Finalise, and the server refuses DIR's run (403); FINEX refused from the menu and the direct link.

Not covered: limited connectivity. The pages use the shared query client, which these changes did not touch. `ic-p2315` is written for desktop and phone; run at the tablet size its fixed company code collides with the desktop run's, which is outside this change.

There is no new unit test: no server code changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js icr-p681 --trace off
P681_OUT=audit-reports/p681-p682/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p681-probe --trace off
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for either route. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - The English and Hindi catalogues gain the `iy.*` texts of the area `ic`.
  - The E2E isolation audit counts `icrWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
- **Not changed:** no new capability was added (see the findings).
- **Next dependency:** P683 onward.
