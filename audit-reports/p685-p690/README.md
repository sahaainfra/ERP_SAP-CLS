# P685–P690 Payroll set-up, payroll run and register

Six routes, one reviewed diff:
- **P685–P688** are the four pages of `SetupPages.jsx` (part 24.01, flag `ff.pay.p2401`): pay components and salary structures, pay assignments, statutory parameters, the payroll calendar.
- **P689–P690** are the run and the register of `RunPages.jsx` (part 24.02, flag `ff.pay.p2402`). The tax declarations page in the same file (a sibling route) did not change.

All six reuse:
- the finance form helpers from P638: `FormErrors`, `check`;
- the runner and the on-page question from P641 (`useGlRunner`, `AskPanel`);
- the shared page parts from P666 (`pageParts.jsx`): keyboard tabs, the decision panel with its error summary, a value kept in the address (`useKept`), the rows of a record, the missing-record state;
- the 44 px layout of `masters.css` (`fin-masters`), which gains the payroll card, row and step classes.

A new `payParts.jsx` holds what only the payroll pages share: the permissions of the signed-in person, a file made on the server (busy and failure said on the page), the missing-record guard and the folding of the server's nested field names onto the field that holds them.

The baseline is `594a7a6f`, main after the P683–P684 merge (PR #156). The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/pay-fixture.js` (`payWorld`), one company with the 2026-27 financial year and its payroll calendar:
- the company's pay components and a structure STAFF;
- **Ravi Kumar** (linked to the employee's own user) on ₹6 lakh and **Sita Devi** on ₹4.8 lakh, both from 1 April, approved by the HR manager and the CFO; **Arjun Rao**, who joined on 1 June and has no pay;
- the attendance of the month before last and of last month, locked; Sita has two days of loss of pay last month;
- the month before last's payroll sent, approved and locked; last month's computed and in draft;
- a proposal of professional tax for Telangana waiting for the CFO.

The users, employees and attendance are rows put in the database; the rest goes through the API. Both flags are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/payroll/components` | P685 | `pay.component.view` · `ff.pay.p2401` | Form | PAY, HRMGR, CFO, DIR, AUD; EMP and SE (denied) | Pass |
| `/payroll/assignments` | P686 | `pay.assignment.view` · `ff.pay.p2401` | Form | PAY, HRMGR, CFO, DIR, AUD; EMP and SE (denied) | Pass |
| `/payroll/statutory` | P687 | `pay.statutory.view` · `ff.pay.p2401` | Form | PAY, HRMGR, CFO, DIR, AUD; EMP and SE (denied) | Pass |
| `/payroll/calendar` | P688 | `pay.calendar.view` · `ff.pay.p2401` | Form | PAY, HRMGR, CFO, DIR, AUD; EMP and SE (denied) | Pass |
| `/payroll/runs` | P689 | `pay.run.view` · `ff.pay.p2402` | Form | PAY, HRMGR, CFO, DIR, AUD; EMP and SE (denied) | Pass |
| `/payroll/register` | P690 | `pay.run.view` · `ff.pay.p2402` | Form | PAY, HRMGR, CFO, DIR, AUD; EMP and SE (denied) | Pass |

The acceptance roles were the payroll officer and employee self-service:
- **PAY (payroll officer)** holds every route's grant and is the maker: components, structures, assignments, statutory proposals, the calendar and the run.
- **EMP (employee self-service)** holds none of the six grants (it has `pay.declaration.own` and the payslip of 24.05). It was checked as refused from the menu and the direct link on all six, with SE.
- **HRMGR, CFO and DIR** approve; **AUD** reads with salaries hidden (no `pay.salary.view`).

The brief's "Check menu and direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`): all six routes for PAY, HRMGR, CFO, DIR and AUD; none for EMP and SE.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the six routes they include a new component sent empty, the structures tab, a new assignment, an assignment, a record that does not exist, a statutory proposal and its record, a year that is not one, a run and the variance tab.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 69 → 0 (4)* | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 51 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 51 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

\* The counts are over every role and state the probe visits. The 4 left on desktop are the shell's breadcrumb (Home, Add to favourites), measured only where a record that does not exist replaces the page and the probe measures the main area. They are not part of these routes.

**Before the change**, every page's links in the header (to the sibling routes) and the Back links were 18 px tall, on every role's page.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- **New assignment or revision and Export were offered to HRMGR, CFO, DIR and AUD** (no `pay.assignment.create` / `.export`); the server refused. They are now offered only with the grant. Print follows `pay.assignment.print`, `pay.run.print`; the register's export follows `pay.run.export`.
- **Read-only roles** were shown disabled component buttons and no word on who changes things. Each page now says who configures, prepares or approves.

**Forms** (the Form floorplan). Before, every field passed `error={null}`, nothing was checked before sending, and the server's messages appeared as one red block of raw text ("Some fields are invalid… Too small: expected number to be >=1"). Now each form:
- checks what the server checks before sending (codes, names, amounts in rupees, a percentage and its base, the order, a date, a CTC above 0, a reason, a two-letter state, JSON values, the citation, a pay day of 1–28);
- shows a summary that takes the focus and links to each field, with the server's answers at their fields: `params.employer` at the values, `components.2.value` at that component's amount, the base codes, the effective date;
- keeps what was typed after a refusal, says it is working while it sends, and offers Cancel.

Server answers now said in place:
- a code that already exists (409);
- a component or a calendar period changed meanwhile (409, with Reload; the calendar reads the period again so the next try succeeds);
- an employee who already has an assignment in progress (409);
- a date before joining or not after the current assignment (also checked before sending, with the current assignment's date);
- a pay date before the period.

Other form changes:
- **Asked on the page instead of a browser pop-up:** the pay date (it was `prompt` with "YYYY-MM-DD"), the reason of a hold (it was `prompt`, and a short reason was dropped silently), deleting a draft assignment (it had no question at all).
- **Files:** a failed print or export is said on the page instead of `alert`.
- **Statutory proposals:** bad JSON was an `alert`; it is now at the field.

**State in the address.** The components tab, the assignment status, the statutory parameter, the calendar year, the run month, the register's run and tab are kept, so a reload or shared link keeps them. A value that is not good is said at its field and the last good one stays:
- **A year that is not one** (typing "20") **replaced the whole calendar page** with an error state at baseline; it is now said at the field and the periods stay.
- A future month on the run page is said at its field.

**Records that do not exist.** An assignment, a statutory row or a run that does not exist (404) said *No permission*. It now says *Not found* with the way back; the register offers to show the latest run.

**Tabs and steps.**
- The run list showed the four steps as a tab list whose tabs did nothing. They are now an ordered list with the first step current.
- The run's steps, the components/structures tabs, the status and parameter filters and the register's tabs are keyboard tabs (arrow keys, Home, End) that name their panel.
- The statutory filter now lists every parameter the server knows (BONUS, TDS_OLD, OT, MIN_WAGE were missing).

**The run.**
- Send waits while the run computes or while an employee blocks it.
- A locked run says that a correction is a supplementary run.
- A month with no calendar links to the calendar.
- A role that may not run payroll is told who does.

**The register.**
- A scope line names the run, month, employee count and status.
- Held salaries are said to be outside the net.
- A change beyond the threshold is named for a screen reader as well as shown in red.

**Text.** 63 set-up texts and 25 run texts were added to the English and Hindi catalogues; "New pay date (YYYY-MM-DD)" became "New pay date" (it is a date field now).

**Layout.**
- Every control on the six routes is a 44 px target.
- On a phone no form is pinned, and the run's action bar is unpinned so it does not sit over the keyboard and the bottom bar. On tablet and desktop the run's bar stays pinned.
- The cards and lines use classes instead of inline styles: `SetupPages.jsx` and `RunPages.jsx` lose their literal lengths.

No pay rule, formula, statutory computation, approval route, lock, posting or segregation-of-duties rule changed. No server code changed.

## Findings for the module owner (not changed here)

1. **Salary structures cannot be changed on the page.** The server versions a structure when it is saved with its `id`; the page only creates them. New capability.
2. **Component fields not offered:** status (inactive), the statutory code of a STATUTORY component, proration and the GL account code are taken by the server but not in the form. A new component with the method Statutory cannot be completed on the page.
3. **Drafts are not edited, withdrawn or cancelled on the page:** assignments (`PATCH`, `withdraw`, `cancel`), statutory rows (`PATCH`, `withdraw`, `cancel`, `DELETE`) and runs (`DELETE`, `withdraw`, `cancel`). Supplementary runs cannot be started from the page.
4. **The calendar's cut-offs** (attendance, inputs) are changed by the server but the page offers only the pay date.
5. **The server's calendar query** accepts any `fy` that begins with four digits (`/^\d{4}/`). The page sends only four digits.
6. **The formula test** runs on fixed sample values (BASIC ₹30,000). Whether the payroll officer should give the sample values is a question for the module owner.

## Checks run

| Check | Result |
|---|---|
| `e2e/pay-p685.spec.js`, desktop, tablet and phone | 18 pass, 0 fail |
| `e2e/p685-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `pay-p2401` and `pay-p2402` (desktop and phone) | 4 pass, 0 fail (`pay-p2402` now answers the hold's question on the page) |
| `pay-engine-branches`, `pay-golden-ap-ts`, `tst-catalogue`, `design-literals`, `architecture`, `ui-v3`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests | Pass |
| i18n coverage and hard-coded text ratchets; E2E isolation audit | Pass |
| `npm run build`, scoped ESLint | Pass |
| Full unit suite (`npm test`, 2,325 tests) | 2,307 pass, 17 skipped, 1 fail: `bill-p626` (P629) compares a vendor invoice's creation date, stamped in UTC by the server, with the date in India, so it fails between 18:30 and 24:00 UTC whatever the change. The bill module is not touched here. |

The spec covers, at each size:
- **Valid submit:**
  - a component saved;
  - a structure previewed;
  - an assignment previewed, saved, sent, then approved by the HR manager;
  - a statutory row saved and sent, and the fixture's PT approved by the CFO;
  - a pay date changed;
  - a salary held and released.
- **Untouched draft:** nothing typed in a component, a structure or an assignment; a draft's delete answered *Not now*.
- **Negative validation:**
  - a percentage without its base and with a later base;
  - a CTC of 0;
  - an amount that is not one;
  - an assignment before joining or not after the current one;
  - bad JSON and a missing citation;
  - a pay day of 31 and a pay date before the period;
  - a year that is not one and a future month;
  - a hold reason that is too short;
  - a return without a comment.
- **Conflict and duplicate:** an existing component code; a component and a calendar period changed meanwhile; a second assignment in progress.
- **Restricted roles:**
  - AUD offered no component, assignment, statutory or calendar change, with salaries, print and export hidden;
  - HRMGR and DIR offered no new assignment or run action;
  - the server refuses AUD's component, assignment, statutory row and pay date and DIR's hold (403);
  - EMP and SE refused all six routes from the menu and the direct link.

Not covered: limited connectivity. The pages use the shared query client, which these changes did not touch.

There is no new unit test: no server code changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js pay-p685 --trace off
P685_OUT=audit-reports/p685-p690/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p685-probe --trace off
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for these routes. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - The English and Hindi catalogues gain the `ps.*` and `pr.*`/`rg.*` texts above.
  - `masters.css` gains the payroll classes (`pay-*`).
  - `payParts.jsx` is new, for the payroll pages.
  - The E2E isolation audit counts `payWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
  - `pay-p2402.spec.js` answers the hold on the page.
- **Not changed:** the declarations page and the other payroll files; no new capability was added (see the findings).
- **Next dependency:** P691–P695 (wage run, wage register, contractor wages, statutory calendar, registers).
