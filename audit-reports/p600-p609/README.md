# P600–P609 · Work orders, subcontractors, variations, claims and disputes

**Module and wave:** W10 / M-CTR.

**Acceptance role:** COMMGR, with the authorised approver where the route needs one (c2 COMMGR, PD, DIR). Each route was checked with the role that holds its view permission. Denied and read-only behaviour was checked with QCE (no access) and PM (view only).

**Data:** synthetic, from `ctrSubWorld` in `e2e/ctr-fixture.js`. The P594 world was extended with:

- a subcontractor and the client BOQ
- two issued work orders, one at ₹800 and one at ₹1,200 against a client rate of ₹1,000 (a positive and a negative margin)
- last month's compliance record and a committed manpower line
- a client change request
- a claim whose event was 20 days ago
- a site event
- a dispute referral

Everything except the subcontractor and the BOQ was made through the API by the people allowed to make it.

**Sizes:** desktop 1280×800, tablet 768×1024 and phone 360×740, in the role shell.

**Visual approval pending.** No approved page-and-device pair was recorded for these routes. The results follow the repository's list report, report, overview and form defaults. The `baseline/` folder holds each route before the change, and `result/` holds it after.

| Route | Brief | Permission · flag | Floorplan | Outcome | Result |
|---|---|---|---|---|---|
| `/ctr/work-orders` | P600 | `ctr.work_order.view` · `ff.ctr.p2103` | List report | Register, search in the address, CSV of the filtered rows, Back keeps the search. New only with `ctr.work_order.create`. Acceptance and closure are asked in the page (labelled field, focus, Not now) instead of the browser prompt. | Pass |
| `/ctr/wo-margin` | P601 | `ctr.work_order.view` · `ff.ctr.p2103` | Report | Totals and lines match the two work orders (net margin 0, one negative item). "Only negative margins" is kept in the address through reload and Back. A count of the lines shown is announced. | Pass |
| `/ctr/subcontractors` | P602 | `ctr.sub_workspace.view` · `ff.ctr.p2104` | Report | "Only those on hold" is kept in the address. A count of the subcontractors shown is announced, and the table has a caption. | Pass |
| `/ctr/sub-compliance` | P603 | `ctr.sub_compliance.view` · `ff.ctr.p2104` | List report | Register, CSV and Back. "Open the month" only with `ctr.sub_compliance.compile`. "Return" asks for the reason in the page. | Pass |
| `/ctr/sub-strength` | P604 | `ctr.sub_workspace.view` · `ff.ctr.p2104` | Form | The project is kept in the address. Daily strength is a labelled scroll region on a phone, so the commitment form stays within reach. The form gives an error summary plus field messages, focuses the first field to fix and keeps what was typed. Form and Remove only with `ctr.sub_manpower.manage`. Remove names its trade and subcontractor. Failed reads show Retry. | Pass |
| `/ctr/variations` | P605 | `ctr.change.view` · `ff.ctr.p2105` | List report | Register, CSV, empty search state and Back. New only with `ctr.change.create`, which PM holds. | Pass |
| `/ctr/variation-summary` | P606 | `ctr.change.view` · `ff.ctr.p2105` | Overview | The kind filter is kept in the address. No data shows "Nothing to show" with zeroed totals and no rows. The empty state links to New only for people who may create; others go to the register. | Pass |
| `/ctr/claims` | P607 | `ctr.claim.view` · `ff.ctr.p2106` | List report | Register, Time-bar column, CSV and Back. New only with `ctr.claim.create`. | Pass |
| `/ctr/claim-watchlist` | P608 | `ctr.claim.view` · `ff.ctr.p2106` | List report (exception) | Both deadlines listed and counted. "Record an event" only with `ctr.claim.create`, with an error summary, focus and kept values. The description label reads "What happened" (it reused the amendment label "What changes and why"). | Pass |
| `/ctr/disputes` | P609 | `ctr.dispute.view` · `ff.ctr.p2106` | List report | Export now works for the roles that hold `ctr.dispute.export` (DIR, CFO, COMMGR, PD, AUD). List state is kept in the address, so Back keeps the search. New only with `ctr.dispute.create`. The new-dispute form shows no-permission and Retry states. | Pass |

Every route also passes `e2e/ctr-route-access.spec.js` at three sizes. That covers:

- QCE refused by direct link and by the menu
- COMMGR reaching the route from the menu and by address
- recovery with Retry after an aborted read
- no sideways scroll
- 44 px targets
- axe (WCAG 2.1 AA) on the route
- the flag turned off hides both the page and its menu entry

## Defects fixed

1. **Create actions shown without the grant.** Work orders, variations, claims and disputes showed New to every viewer, and compliance showed "Open the month". The server refused these with 403. They now show only to people with the create grant.
2. **Server field errors not shown on the fields.** The work order, change request, claim and dispute forms passed a plain string where `Field` expects the error object, so server field errors never appeared on the fields.
3. **Browser `prompt()` for three record actions.** Work order acceptance and closure, and the compliance return, used `prompt()`. It is not labelled in the page and is awkward on a phone. They now use an in-page question.
4. **Disputes export hidden.** It was hidden for everyone because its list route had no export source, although the export permission is declared and held by five roles. A source now returns every filtered row within the view and export grants, and checks the flag.
5. **Filters lost on reload and Back.** The margin, workspace, summary and strength filters lived only in component state, so a reload or Back lost them. They are now kept in the address.
6. **Labour strength defects:**
   - A failed subcontractor or manpower read left a blank page.
   - The form and Remove showed to people who cannot manage manpower.
   - Remove had no distinct name.
   - The form stayed silently disabled instead of saying what to fix.
7. **Watchlist event form:**
   - It was shown to view-only roles.
   - It loaded the options for them.
   - It had the wrong label.
   - It had no error summary.
8. **Duplicate test ID.** The margin report used `ctr-wm-negative` for both a KPI tile and the filter checkbox. The checkbox is now `ctr-wm-negative-only`.

## Checks

| Check | Result |
|---|---|
| API · `tests/ctr-registers.test.js` (new P609 test) | 5 of 5 pass. 102 disputes export 102 rows. The search exports 1. PM gets 403. Flag off gives 404. Every list column has a key. |
| API · all `tests/ctr-*.test.js` and i18n suites | 48 of 48 pass |
| Browser · `e2e/ctr-registers-p600.spec.js` (new) | 12 of 12 pass: the outcomes in the table, at three sizes |
| Browser · `e2e/ctr-route-access.spec.js` (P600–P609 added) | 30 of 30 pass for the new routes, 18 of 18 for P594–P599 |
| Browser · full `playwright.ctr.config.js` | 93 of 93 pass. Includes the existing work order, subcontractor, variation, claims, contract and securities flows, now driving the in-page questions. |
| Build, typecheck, scoped ESLint, route declaration (5,330 routes) | Pass |

To repeat, run `npm run build` and then `npx playwright test -c playwright.ctr.config.js`. Set `PW_EXE` to use an installed Chromium. The server suites run with `node --test tests/ctr-*.test.js`. Node 24 is required. `e2e/ctr-baseline-p600.spec.js` recaptures the baseline; run it on its own against the earlier commit.

## Notes for the module owner

- **Pending item.** The standalone prompt contract, M-CTR module contract, execution guide and an approved CLS visual reference were not in the checkout or attachments. Scope follows the ten route briefs and the floorplans in the repository.
- **Capability not built: project filters.** `/wo-margin` and `/variation-summary` already accept `projectId`, and `/sub-strength` accepts `from` and `to`. The pages do not offer them. They should follow the same acceptance plan as the P599 project filter (see `audit-reports/p594-p599/README.md`):
  - choices limited to the person's scope
  - the choice kept in the address
  - an out-of-scope project refused
  - totals reconciled per project
  - the filter in the phone sheet
- **Capability not built: margin and summary exports.** The margin report and variation summary have no export today. One would need its own export permission decision.
- **Workflow and billing unchanged.**
  - No approval chain, rate, schedule version, notice or evidence history, or change-to-BOQ link changed.
  - The in-page questions send exactly the bodies the prompts sent.
  - PM keeps `ctr.change.create`, so PM still sees New on the variation register.
- **Next dependency.** The record views reached from these routes (work order, change request, claim and dispute objects) still use `prompt()` inside the shared `DocBar` for withdraw, cancel and amend reasons. Replacing it with `Ask` is one shared change across every CTR document, and every other CTR register depends on it.
