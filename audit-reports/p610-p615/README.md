# P610–P615 · Price variation, escalations, liquidated damages and the measurement book

**Module and wave:** W10 / M-CTR (P610–P612) and M-BILL (P613–P615).

**Acceptance roles:**

- P610: QS (`ctr.pvc.edit`).
- P611 and P612: COMMGR. The escalation is approved by QS, a second COMMGR and PD.
- P613: SE records and QS checks. PM certifies, which is the approver for both client and subcontract measurement.
- P614 and P615: QS and PM.
- Denied and read-only behaviour: QCE (no access) and PM (view only) on every route. COMMGR is also refused Record Measurement.

**Data:** synthetic, from `e2e/ctr-fixture.js`. Everything except the projects, the BOQ and the location was made through the API by the people allowed to make it.

- `ctrPvcWorld` builds on the P594 world:
  - Contract k1 runs 100 days late, with LD of 0.05% a day capped at 10%, and the PVC clause.
  - Two months of a material index, each with its notifying document.
  - A PVC formula (k = 40%).
  - One escalation approved by QS → COMMGR → PD, and one left as a draft.
- `mbWorld`:
  - A frozen contract BOQ of two items and a location.
  - One entry measured, sent, checked by the QS (22.5 cum) and certified by the PM.
  - One entry left as a draft.

**Sizes:** desktop 1280×800, tablet 768×1024 and phone 360×740, in the role shell.

**Visual approval pending.** No approved page-and-device pair was recorded for these routes. The results follow the repository's form and list report defaults. `baseline/` holds each route before the change and `result/` holds it after.

| Route | Brief | Permission · flag | Floorplan | Outcome | Result |
|---|---|---|---|---|---|
| `/ctr/pvc` | P610 | `ctr.pvc.view` · `ff.ctr.p2107` | Form | The formula and index forms show only with `ctr.pvc.edit`; PM reads the formulas and indices without them. On Save, an empty or wrong formula gives a summary, a message on each field and focus on the first field, and keeps the values. Coefficients over 100% are named on the coefficient. An index without its notifying document is refused on that field. The index filter is kept in the address through reload. Remove names its component and cannot remove the last one. | Pass |
| `/ctr/escalations` | P611 | `ctr.escalation.view` · `ff.ctr.p2107` | List report | New only with `ctr.escalation.create`; `?new=1` without it shows no permission. The computation form gives a summary, field messages (including exclusion rows) and focus, keeps the values, and has a named Remove per exclusion. The record has one Print, in its bar: the second print button that alerted on failure is gone, and a failed download is said in the page. The CSV keeps the search on every size. Back from a record keeps the search. | Pass |
| `/ctr/ld-exposure` | P612 | `ctr.ld.view` · `ff.ctr.p2107` | Form | The project comes from the address, which is the link the LD alert sends (`?projectId=`), and survives reload. A project with no LD contract says so and offers All projects. Download CSV keeps the project, and the server CSV filters by it. The deduction form shows only with `ctr.ld.record` and gives a summary, field messages and focus. A refusal ("assess first") keeps the values. Assess and the forecast date name their contract. | Pass |
| `/bill/mb-record` | P613 | `bill.mb_entry.create` · `ff.bill.p2201` | Form | Save is enabled. An incomplete measurement gives a summary, a message on each field (project, item, description, each dimension the formula needs) and focus on the first. Choosing a project keeps what was typed and clears only the project's item, location and links. The server still works out the quantity, and the drawing reference reaches the entry. COMMGR is refused. | Pass |
| `/bill/mb-entries` | P614 | `bill.mb_entry.view` · `ff.bill.p2201` | List report | New only with `bill.mb_entry.create` (hidden for PM). Export only with `bill.mb_entry.export` (hidden for SE). The export is the list as shown, kept within the export and view grants; the search exports 1 row. The Export menu is reachable on a phone. List state is in the address, so Back keeps the search. On the record, withdraw and cancel ask for the reason in the page; "Not now" returns the focus. The QS check measurement is validated field by field. | Pass |
| `/bill/mb-abstract` | P615 | `bill.mb_entry.view` · `ff.bill.p2201` | Form | PM and other view-only roles now read the abstract; before, they got "needs `bill.mb_entry.create`". The project and bill period are kept in the address through reload. Print shows only with `bill.mb_entry.print`, and a failed download is said in the page. The table is a labelled region with a caption, and the over-BOQ mark has a name. | Pass |

Every route also passes `e2e/ctr-route-access.spec.js` at three sizes. That covers:

- QCE refused by direct link and by the menu
- the acceptance role reaching the route from the menu and by address
- recovery with Retry after an aborted read
- no sideways scroll
- 44 px targets
- axe (WCAG 2.1 AA)
- the flag turned off hides both the page and its menu entry

## Defects fixed

1. **MB Abstract refused to view-only roles (P615).** The page loaded its projects from the record form's options, which need `bill.mb_entry.create`. PM, PD, COMMGR, AUD, DIR and ACCMGR hold `bill.mb_entry.view` and `print` but saw no-permission. A new `GET /bill/mb-abstract/projects` needs only the view grant. It is declared in the route policy and behind the flag.
2. **Measurement Book export (P614):**
   - It showed to people without `bill.mb_entry.export` and failed with 403.
   - Every format returned the same CSV of the first 100 rows, ignoring the search and filters.
   - It now uses the list export: the filtered rows, within both the view and export grants, behind the flag.
3. **Server field errors never shown on the fields.** The measurement, check measurement and escalation forms passed `error.fields.x` (a string) where `Field` expects the error object.
4. **Silent disabled buttons.** The PVC formula and index forms, escalation, LD deduction, measurement and check measurement forms stayed disabled without saying why. They now check on submit, with a summary, field messages, focus and kept values.
5. **Forms and actions shown without the grant.**
   - The PVC formula and index forms were shown to every viewer.
   - The LD deduction form was shown to every viewer.
   - Escalation New and Record Measurement New were shown to every viewer.
6. **Typed values lost.** Choosing a project on Record Measurement cleared the drawing reference, description and dimensions already typed.
7. **LD alert link ignored.** The page ignored the `?projectId=` that the LD alert links to, had no project choice, and had no CSV on the page. The server CSV ignored the project.
8. **Browser dialogs.**
   - The escalation record had a second Print that used `alert()` on failure.
   - The billing record bar (`BillParts` DocBar, used by the measurement book and the other bill documents) used `prompt()` for withdraw and cancel and `alert()` for a failed print.
   - Both now use the in-page question and page error line, as the CTR DocBar does.
9. **Phone export menu unreachable.** On the escalation and measurement-book lists, the Export menu opened under the bottom bar. The menu now opens in the page flow, as on the other CTR registers. The PVC, LD and measurement pages get the 44 px target rules.

## Checks

| Check | Result |
|---|---|
| API · `tests/ctr-p610.test.js` (new) | 2 of 2 pass. LD CSV by project: same row for its project, header only for another, 400 for a bad id, 403 without view. MB list export: search kept (1 row), SE 403, PM 200, flag off 404. Abstract projects for PM and QS; the record options stay 403 for PM. |
| API · `tests/ctr-*.test.js`, `bill-mb`, `bill-cert`, i18n and token suites | 63 of 63 pass |
| Browser · `e2e/ctr-pvc-p610.spec.js` and `e2e/bill-mb-p613.spec.js` (new) | 18 of 18 pass: the outcomes in the table, at three sizes, with no browser dialog allowed |
| Browser · `e2e/ctr-route-access.spec.js` (P610–P615 added) | 18 of 18 pass for the new routes |
| Browser · full `playwright.ctr.config.js` (now with `ctr-pvc`, `bill-mb` and the new specs) | 138 of 138 pass. First run: 134. Three P614 failures were a fault in the test's own export check, fixed. One P600 tablet route check timed out waiting for the network to settle; it passed on rerun and in the previous full run. |
| Browser · `e2e/bill-cert.spec.js` | 3 of 3 pass |
| Build, typecheck, scoped ESLint, route declaration (5,331 routes) | Pass |
| `tests/design-literals.test.js` | Fails only on files already failing on main (`hse/*.css`, `rmc/registers.css`, `styles.css`). The new `bill/mb.css` adds no literal. |

To repeat, run `npm run build` and then `npx playwright test -c playwright.ctr.config.js`. Set `PW_EXE` to use an installed Chromium; Node 24 is required. `e2e/ctr-baseline-p610.spec.js` recaptures the baseline. It is in no config's `testMatch`, so run it with a one-off config against the earlier commit.

## Notes for the module owner

- **Invariants unchanged.**
  - No rate, formula version, index history, approval chain or certified quantity changed.
  - The PVC formula still saves as a new version: v1 becomes v2 in the test.
  - An approved escalation stays locked.
  - The MB quantity is still worked out by the server against the approved BOQ and drawing reference, with the cumulative check.
  - Certification, the book page and the lock are untouched.
  - The forms send the same bodies, trimmed.
- **Server additions.**
  - `GET /bill/mb-abstract/projects` (view grant).
  - The LD CSV accepts the page's `projectId` and `asOf`.
  - The MB list export source ANDs the export grant's scope.
  - No role or permission changed.
- **Shared change.** Every bill document's DocBar now asks in the page. No bill spec relied on the browser dialog. The `bill-cert` flow passes.
- **Not built.** The escalation list has no project chip beyond the list filters. The MB entries export has no per-project grant test, because the fixtures grant export company-wide.
- **Remaining `prompt()` and `alert()` uses in CTR, outside DocBar:**
  - obligation done (`OtherPages.jsx`)
  - amendment value (`OtherPages.jsx`)
  - BG refuse, insurance claim and renew (`SecurityPages.jsx`)
  - alerts in `ClaimPages` and `VariationPages`
- **Test catalogue.** The new tests carry brief ids (P612–P615), not FR or AC refs. The catalogue's requirement-ref ratio was already below its 60% bar on main.
