# P701–P704 Portal invitation, commissioning register, commissioning system and test packs

Four routes, one reviewed diff:
- **P701** is the invitation form of `portal/Admin.jsx` (`InvitePage`, part 25.01, flag `ff.portal.p2501`, permission `portal.account.invite`).
- **P702–P704** are three pages of `close/Commissioning.jsx` (part 26.01, flag `ff.close.p2601`, permission `tnc.view`):
  - the commissioning register (`Commissioning`);
  - a commissioning system (`CommissioningSystem`, hidden from the menu, opened from the register);
  - the test pack report (`TestPacks`).

All four reuse the parts of P685–P700:
- the finance form helpers (`FormErrors`, `check`) and the runner (`useGlRunner`);
- the shared page parts (`ID`, `dateOk`, `istToday`, `summary`);
- the server draft contract (`useDraft`, `DraftBanner`, `registerFormPage`), already used by the snag walk and the sample requests;
- the 44 px layout of `masters.css` (`fin-masters`). It gains one rule: the commissioning tables keep their 44 px links on the line of the row (`close-tnc`).

The baseline is `3f8c977e` (P696–P700 on this branch). The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/tnc-fixture.js` (`tncWorld`). It is one company with two projects:
- **Tower A** (project A, with a site) and **Pump house B** (project B).
- **Systems**, made through the API by the QA/QC engineer:
  - **FW-01** Fire water (A): tag FWP-01 with sheets of classes A, B and C. Its class A sheet is passed, so mechanical completion is ready.
  - **HV-01** Chilled water (A): tag AHU-01 with a failed class A sheet (with its note) and an open class B sheet. An open class A snag is linked as its punch. Its test packs are a hydrotest passed on 30 November 2026, a loop check failed on 1 December 2026 and a function test not yet tested.
  - **PS-01** Pump set (B): an insulation test passed on 1 December 2026. It belongs to the other project, so a report scoped to A must not show it.
- **A second open snag** of project A, not linked: the punch the system page can link.
- **A site engineer scoped to project B** through `iam_assignments` (`SCOPED`).
- **The portal**, switched on (gates G1 and G2 passed): a supplier with two contacts, Meena Rao (no account) and Kiran Shah (already invited, so a second invitation is a duplicate), and the client's representative as a stakeholder of project A.

The users, projects, snags, assignment and portal prerequisites are rows put in the database. The systems, tags, sheets, packs, punches and the first invitation go through the API.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/admin/portal-invite` | P701 | `portal.account.invite` · `ff.portal.p2501` | Form | PROCMGR, COMMGR, PM; SYSADM, X-SUP, QCE (denied) | Pass |
| `/close/commissioning` | P702 | `tnc.view` · `ff.close.p2601` | Form | QCE, QCMGR, PM, AUD, CM; X-CLI, SYSADM, SCOPED* (denied) | Pass |
| `/close/commissioning/system` | P703 | `tnc.view` · `ff.close.p2601` | Form | QCE, PM, AUD; X-CLI, SCOPED* (denied) | Pass |
| `/close/test-packs` | P704 | `tnc.view` · `ff.close.p2601` | Report | QCE, QCMGR, PM, AUD, CM; X-CLI, SYSADM, SCOPED* (denied) | Pass |

\* The browser's development identity carries no user id, so a grant held through a project assignment does not reach it: the shell refuses the project-scoped engineer. Project scope is checked instead on the service the pages read (`tests/close-p704-scope.test.js`, below).

The acceptance roles:
- **P701: the partner member and the portal administrator.** Neither holds `portal.account.invite`. The permission is held by **PROCMGR**, **COMMGR** and **PM**, which were used for the valid paths.
  - **SYSADM (portal administrator)** views, manages and exports the accounts. It was refused the form from the menu and the direct link, and the server refuses its invitation (403).
  - **X-SUP (partner member)** was refused the same way.
- **P702–P704: the project handover owner and the client-side reader.**
  - **PM (handover owner)** reads the register, the systems and the report, and signs certificates. It records no checks or tests.
  - **The client-side reader:** no client role holds `tnc.view` (X-CLI was refused from the menu, the direct link and the API). The auditor (AUD) was used as the reader that holds the grant. See finding 2.
  - **QCE / QCMGR** make systems, tags, packs and punches, record sheets and packs, and request certificates.

The brief's "check the menu and the direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`). The register and the report are in the menu of the roles that hold `tnc.view`. The system page is in no menu; it opens from the register (its parent action) and from its direct link, and its **Commissioning register** action leads back with the system's project.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the four routes they include:
- the invitation sent empty, a duplicate, the stakeholder form and a valid invitation;
- the register for one project, its new-system form open, sent invalid and sent with a code already used;
- a system's failed sheet without a note, a pack recorded without its witness and date, a system ready for MC, no system chosen and a system that does not exist;
- the report for one project, an empty result, a single day, and a range that ends before it starts. The last two were added after the baseline, so the result has 44 probe entries per size and the baseline 42.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 57 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 28 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 28 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The counts are over every role and state the probe visits. At baseline the small controls were the system links of the register (18 px high) and the Pass and Fail buttons of sheets and packs (28 px high).

## Defects found at baseline and fixed

**P701, the invitation form:**
- **No error summary and no field errors.** Native `required` stopped an empty form with a browser bubble only, and a server refusal was a single line above the form. Now the ids and the role are checked as the server checks them, the problems are said in a summary that takes the focus, with links to the fields, and at each field.
- **The server's refusals at the right place.** "No active partner contact or project stakeholder matches" is said at the contact (or stakeholder) id. "Already has a current account or invitation" is said in the summary with the way to the portal users list. What was typed is kept after both.
- **The role list after a change of record type.** The role reset to the first option on every change. It now keeps a role the record type allows.
- **No draft.** The form is kept as a server draft once typed in (`portal.invitation`, the ids and the role, never the link) and offered back with Resume. An untouched form saves nothing, and the draft is removed once the invitation is made.
- **The result.** The link is shown once, with the account number, **Open the account** (the portal users list opened on it) and **Invite another**.
- **Layout.** The header was outside any section and the controls were below 44 px. The page is a section with its heading, hints under the fields, and 44 px targets.

**P702, the commissioning register:**
- **New system offered to every reader.** The auditor, the project manager and the construction manager were offered it; the server refused them. It now follows `tnc.manage`, and it says whether it is open (`aria-expanded`, `aria-controls`).
- **The new-system form** had native `required` only and showed any refusal as an error card with *Try again*. It now checks the project, the code (up to 40 letters, digits and `. _ / -`) and the name (3 to 200) in a summary and at the fields. A code the project already has (409) is said at the code. What was typed is kept, it has a Cancel, and it is kept as a server draft (`close.new_system`; My Drafts opens it with `?new=1`).
- **Scope.** The register now says how many systems it shows and for which project, or across how many projects. A project with no system offers the way back to all projects. The test packs tile opens the report for the same project.

**P703, the commissioning system:**
- **A failed sheet needs a note** of at least 5 characters (server rule). Nothing said so: the server's 400 came back as an error card. The rule is now stated above the table, checked before sending, and said at that row's note and in the summary. A server message on `note` is moved to the row it belongs to.
- **One witness and one date for every pack.** Typing a witness on one pack filled it on every pack's row. Each pack now keeps its own witness and date.
- **Pack recording** had no checks. The witness (2 to 120) and the test date (a date, not after today; the date field stops at today) are checked, said at that row's fields and in the summary. The server's own refusal of a future date (422) is kept as the backstop. A cancelled pack offers no recording.
- **The tag, pack and punch forms** have a summary and field errors. A tag number already used (409) and a snag already linked (409) are said at their field. A success is said (`role=status`).
- **The certificate request**'s refusal (not ready, or already in progress) is said in a summary rather than an error card.
- **A system that does not exist** (or that belongs to a project the reader cannot see) showed *Something went wrong* with *Try again*. It now says the system does not exist, with the way back to the register. With no system chosen, the page offers the same way back.
- **Read-only roles** are told that the QA/QC team records the checks and tests.

**P704, the test pack report:**
- **No scope, filters or totals.** The page was one table of every pack the reader can see. It now has:
  - **filters in the address** (Back and a shared link give the same report): project and result asked of the server, the test and the test dates applied to its answer;
  - **its scope and date context:** the projects, result, test and dates, and "Counts as of <today> (IST); test dates are inclusive";
  - **totals that add up to the rows** (packs shown, passed, failed, planned and, when any, cancelled), with units, and the same figures read out once in a `role=status` line;
  - **a date range that cannot be read, or ends before it starts,** said at the filter (`role=alert`) and not applied;
  - **an empty result** said apart from "no packs yet", with **Clear filters**;
  - **each system code** opens its system; **Commissioning register** opens the register for the same project.

**Access.** These changes add no role grants and no business rule. The new-system action now follows a grant the role already has (`tnc.manage`); every other control already followed one (`can.manage`, `can.record`, `can.request` from the server).

Nothing else changed:
- no invitation, commissioning, readiness, certificate, punch or scope rule;
- no server code;
- the Certificates page (`/close/certificates`), which shares the file, is unchanged.

## Findings for the module owner (not changed here)

1. **The invitation is made from typed ids.** The inviting roles (PROCMGR, COMMGR, PM) have no read of a partner's contacts or of the project stakeholders that the form could offer as a choice. The hints say where the ids come from. A picker needs an options endpoint for `portal.account.invite`.
2. **No client role reads commissioning.** The brief names a client-side reader, but X-CLI holds no `tnc.view` and there is no portal view of commissioning. The grant, or a portal page, is the owner's to decide.
3. **The report's dates and test filter are applied on the page.** The server's list takes only project and result, and stops at the latest 500 packs. Above 500 the totals cover the latest 500 only, and the page says so. A date range and a test type on the server, and totals from the server, would remove that limit.
4. **No export or print** of the test pack report exists. None was added: an export needs its scope and audit on the server.
5. **Recording a pack** takes the witness and the date only. The server also accepts the witness party, a note and an evidence file.
6. **Project-scoped grants and the development identity.** The browser's development identity has no user id, so a role held through a project assignment cannot be exercised in the browser tests. Project scope was checked on the service instead.

## Checks run

| Check | Result |
|---|---|
| `e2e/close-p701.spec.js`, desktop, tablet and phone | 12 pass, 0 fail |
| `e2e/p701-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| `tests/close-p704-scope.test.js` (new): a reader scoped to project B | Pass: only B's packs and systems, a filter on A gives nothing, A's system is not found (404), the project filter offers B only |
| Existing `close-commissioning` (desktop, tablet, phone) | 9 pass, 0 fail |
| Existing `pay-p696` (desktop, tablet, phone) | 15 pass, 0 fail |
| Existing `portal-p2501` | Fails on its portal login screenshot (548 and 558 pixels, 1 %), as on the unchanged code in P696–P700: not from this change. It has no tablet snapshot. The run's tablet snapshots were not kept. |
| `close-*`, `portal-*`, `tst-catalogue`, `design-literals`, `architecture`, `ui-v3`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests | 57 pass, 0 fail |
| i18n coverage (Hindi equal to English) and hard-coded text (785, no growth) ratchets | Pass |
| E2E isolation audit | 0 writes into company 1 (`tncWorld` counted as a world with its own company) |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Regenerated: *Test Packs* now draws a KpiRow. The four floorplans stay as the briefs give them (Form, Form, Form, Report). |
| `npm run build`, scoped ESLint | Pass |

The spec covers, at each size:
- **Valid submit:** an invitation made (with its link, account and way to it); a system made, opening on its page; a sheet failed with its note; a pack passed with its witness and date.
- **Untouched draft:** an invitation form focused but not typed in saves no draft. A typed one is saved, offered back after a reload and restored by Resume, and removed once the invitation is made. A new system's draft is removed once the system is made.
- **Negative validation:** an empty invitation; a system code with a space and a one-letter name; a failure without its note; a pack without a witness or a date; a date range that ends before it starts.
- **Conflict and duplicate:** a contact already invited (409); a contact that does not match the partner (404); a system code the project already has (409); a test date after today refused by the server (422).
- **Restricted roles:**
  - The auditor is offered no new system and no recording, and is told who records; the server refuses its system and its sheet record (403).
  - SYSADM and X-SUP are refused the invitation from the menu and the direct link, and the server refuses SYSADM (403).
  - X-CLI and SYSADM are refused the register and the report, and X-CLI the system page, from the menu and the direct link; the server refuses X-CLI the packs (403).
- **Report:** totals equal to the rows; project A without PS-01; one day inclusive (2 packs on 1 December, 1 up to 30 November); an empty result with Clear filters; a system code opening its system.
- **Address and keyboard:** the project filter is kept in the address and Back restores the register; the summaries take the focus and their links move to the field.

Not covered: limited connectivity. The pages use the shared query client, which these changes did not touch.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js close-p701 --trace off
P701_OUT=audit-reports/p701-p704/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p701-probe --trace off
node --test tests/close-p704-scope.test.js
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for these routes. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - The English and Hindi `portal` and `close` catalogues gain the texts above.
  - `masters.css` gains the `close-tnc` table rule.
  - The portal and close modules register their two form pages for My Drafts.
  - The E2E isolation audit counts `tncWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
- **Not changed:** the server, the Certificates page and the other portal and closeout pages. No new capability was added (see the findings).
- **Next dependency:** P705 onwards. The findings above (an invitation picker, a client view of commissioning, server-side report filters and an export) wait on the module owners.
