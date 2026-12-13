# P696–P700 Payroll posting and payment, full and final, my payslips, tax declarations and portal users

Five routes, one reviewed diff:
- **P696–P698** are the three pages of `SettlePages.jsx` (part 24.05, flag `ff.pay.p2405`):
  - posting the payroll and paying it;
  - the full-and-final settlement;
  - the employee's own payslips.
- **P699** is the tax declarations page of `RunPages.jsx` (part 24.02, flag `ff.pay.p2402`).
- **P700** is the portal users list of `portal/Admin.jsx` (part 25.01, flag `ff.portal.p2501`).

All five reuse the parts of P685–P695:
- the finance form helpers (`FormErrors`, `check`), the runner and the on-page question (`useGlRunner`, `AskPanel`);
- the shared page parts: keyboard tabs, the decision panel with its summary, a value kept in the address (`useKept`), the rows of a record;
- `payParts.jsx` (the role's grants, a file made on the server, the missing-record guard, the folding of nested server field names). It gains `unavailableOf`, which shows a 422 answer as a state, not as a fault to retry;
- the 44 px layout of `masters.css` (`fin-masters`), which gains a divided row (`pay-divided`) and a 44 px width for a `summary` button.

The baseline is `1ca29f31`, the merge of P691–P695 on this branch. The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/settle-fixture.js` (`settleWorld`). It is one company with the 2026-27 year, its chart of accounts and an HDFC current account:
- **Employees.** Three employees, each with a verified bank account:
  - Ravi Kumar, linked to the employee's own user (EMP);
  - Sita Devi;
  - Arjun Rao, linked to the site engineer's user (SE).
- **Approved, locked runs:**
  - March 2026 (Ravi): last year's payslip;
  - September 2026: posted, its transfer prepared by payroll and released by the accounts manager, waiting for the bank's answer, its payslips generated;
  - October 2026: approved, not yet posted (the page's next step).
  - The approval events were published before the posting engine took them, so each run is posted from the page.
- **Leavers.** Sita and Arjun resigned and were cleared, and HR released their inputs. Sita's settlement is drafted by payroll; Arjun's has not been prepared.
- **Tax declarations.** Sita's 2026-27 declaration is sent for verification and Ravi's 2025-26 declaration is verified. Ravi has none for 2026-27, which is the untouched draft.
- **The portal** is switched on (gates G1 and G2 passed). It has a supplier with two contacts invited by the buyer: one account still invited, one active.

The users, employees, runs, separations, declarations and portal prerequisites are rows put in the database. Posting, the transfer, the payslips, the settlement and the invitations go through the API.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/payroll/posting` | P696 | `pay.posting.view` · `ff.pay.p2405` | Form | PAY, ACCMGR, HRMGR, CFO, DIR, AUD; EMP, SE, SYSADM, PROCMGR, X-SUP (denied) | Pass |
| `/payroll/fnf` | P697 | `pay.fnf.view` · `ff.pay.p2405` | Form | PAY, HRMGR, CFO, DIR, AUD; ACCMGR, EMP, SE, SYSADM, PROCMGR, X-SUP (denied) | Pass |
| `/payroll/my-payslips` | P698 | `pay.payslip.own` · `ff.pay.p2405` | Report | EMP, SE, PAY, HRMGR, CFO, ACCMGR, DIR, AUD, SYSADM, PROCMGR; X-SUP (denied) | Pass |
| `/payroll/declarations` | P699 | `pay.declaration.own` · `ff.pay.p2402` | Form | EMP, PAY, HRMGR, CFO; ACCMGR, DIR, AUD, SE, SYSADM, PROCMGR, X-SUP (denied) | Pass |
| `/admin/portal-users` | P700 | `portal.account.view` · `ff.portal.p2501` | List report | SYSADM; PROCMGR, X-SUP and the nine other roles (denied) | Pass |

The acceptance roles:
- **P696–P699: the payroll officer and employee self-service.**
  - **PAY (payroll officer)** holds the four payroll routes. It posts, prepares transfers, holds salaries, generates and sends payslips, prepares and computes settlements, and verifies declarations.
  - **EMP (employee self-service)** holds only *My Payslips* and *Tax Declarations*. Posting and full and final were checked as refused from the menu and the direct link.
- **P700: the partner member and the portal administrator.**
  - **SYSADM (portal administrator)** views and manages the accounts.
  - **X-SUP (the supplier's member)** holds none of the five routes and was refused from the menu and the direct link.
  - **PROCMGR** may invite partner contacts but not see the accounts, and was refused too.

The other roles were checked as well:
- **releasing and recording the bank's answer:** the accounts manager and the CFO;
- **approvers:** the HR manager holds salaries and approves settlements; the CFO approves settlements;
- **readers:** the director and the auditor read;
- **not linked to an employee:** an internal user whose account is not an employee (for example the buyer).

The brief's "Check menu and direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`).

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include:
- the labour wage runs tab;
- a run to post, the payment step, the bank's answer of a released transfer, a transfer to prepare, the payslips step;
- a transfer opened from its link, a run and a transfer that do not exist;
- a settlement, its adjustments with a new row, its payment and related tabs, a settlement that does not exist;
- the old regime, a year that is not one, the verified year;
- an account opened from the list.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 66 → 0 (6)* | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 52 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 34 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

\* The counts are over every role and state the probe visits. The 6 left on desktop are the shell's breadcrumb (Home, Add to favourites). They are measured only where a run, a transfer or a settlement that does not exist replaces the page, so the probe measures the main area; they are not part of these routes. Before the change, those three screens said *No permission* instead. The portal list accounts for 27 of the 66 before: quick filter chips 32 px, column sort buttons 18 px, *More filters* 28 px, row actions 38 × 28 px.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has:
- **Hidden where the role has no grant** (the server refused them before):
  - Posting a labour wage run: offered to every reader. It needs `pay.posting.post`.
  - Preparing a settlement: offered to the director and the auditor. It needs `pay.fnf.create`.
  - The settlements' export: offered to the director and the auditor. It needs `pay.fnf.export`.
  - Verifying and returning a declaration: offered to the HR manager, who may read declarations but not verify them (`pay.declaration.verify`, payroll's).
  - The portal accounts' export: the list offered it to everyone who may see the list. It now follows `portal.account.export`, as the server does. Today only the system administrator sees the list and holds both grants, so no one loses it.
- **Read-only roles told who acts.**
  - A run says it is read-only and names who posts, prepares and releases.
  - A settlement does the same: who prepares it, and that it is waiting for its approvers.
  - The adjustments are a list, not disabled inputs.
  - The declarations list names who verifies.
- **A release by its own preparer** is no longer offered. The card says another person releases it, as the server's segregation of duties requires.
- **Amounts hidden from a role without the salary right** are now explained. The journal of a run and the components of a settlement say why they are hidden instead of showing empty panels.

**Forms** (the Form floorplan). Before, every field passed `error={null}`, nothing was checked before sending, and the server's refusals appeared as one red block. Now every form checks what the server checks before sending, shows a summary that takes the focus and links to each field, and puts the server's answers at their fields. The forms are:
- the new transfer of a run, the payment of a settlement;
- the bank's answer of a transfer, line by line;
- the adjustments of a settlement;
- the tax declaration;
- the portal account's notice, document share and the closing of a profile request.

What each form now checks:
- **The new transfer:** a bank account and a value date of today or later. RTGS below ₹2 lakh a salary is refused by the server at the *Mode* field.
- **The bank's answer:** at least one line answered. For each line:
  - a UTR of 12 to 22 letters and digits, or a return reason;
  - a date not before the transfer's value date.
  - Before, a line with a short UTR was dropped from the confirmation silently.
- **An adjustment:** a description of 2 to 80 characters, an amount above 0 with at most 2 decimals, a reason of at least 5 characters.
- **A declaration:** each amount in rupees with at most 2 decimals.
- **A notice:** a subject of 3 to 120 characters and a body of 5 to 1,500 characters.
- **A share:** a revision id that is a whole number.
- **Closing a request:** a response of 5 to 1,500 characters.

The server's answers are now at their fields or in the summary:
- a transfer refused (value date, mode, bank);
- the bank's answer of a line refused (a line already answered, a date before the value date). The refused lines stay typed and the others are recorded;
- a settlement changed by someone else (409, with Reload; the typed adjustments are kept and the next save goes through);
- the nested field names `rows.N.utr` and `adjustments.N.amount`, now shown at that line's field;
- a declaration verified meanwhile (409, what was typed kept);
- a document revision that does not exist;
- an account revoked or changed meanwhile (409, with Reload).

Every form keeps what was typed after a refusal and says it is working.

**Questions on the page instead of browser pop-ups.** These were `prompt`:
- holding or releasing a salary;
- cancelling a transfer;
- amending a settlement;
- returning a declaration.

The new questions ask for a reason of at least 5 characters (the server's rule for holds and cancels). **Revoking a portal account** was immediate; it now asks first. Releasing a transfer keeps the PACK-11 typed confirmation.

A file that fails is said on the page instead of `alert`: the bank file, the settlement statement, the settlements' export and a payslip download.

**Outcomes said.**
- **Preparing a transfer** lists the employees left out and why.
- **Generating payslips** says how many were made, or that a large run is made in the background, and lists those that failed.
- **E-mailing payslips** says how many were sent, how many had no address, and how many were blocked.

**State in the address.**
- **Kept in the address**, so a reload or a shared link keeps them:
  - the posting tab (staff or labour);
  - a run's step;
  - a settlement's tab;
  - the year of My Payslips;
  - the year of the declarations;
  - the portal list's search, filters, sort and page;
  - the account opened (`?account=`).
- **A year that is not one.** Typing "20" on the declarations was sent to the server, and **the page became *Some fields are invalid***. It is now said at the field and the last good year stays in use.
- **Back on the portal list.** Opening an account now adds `?account=` to the address, so Back closes it and the list keeps its search, page and sort.
- **A transfer of a settlement opened from its link** redirected during render. It now opens the settlement's payment tab once the transfer is read.

**States that are not faults.**
- **Records that do not exist.** A run, a transfer or a settlement that does not exist (404) said *No permission*. It now says *Not found* with the way back. An account that is not in the list says so too.
- **An account not linked to an employee.** On *My Payslips* it showed *Something went wrong … Try again*. On the declarations its message was a muted line. Both now say plainly that the account is not linked and that HR links it.
- **A run not yet approved** (422) is said as such.

**Reports.** *My Payslips* now names its scope (how many payslips, from which month to which) and its totals (count, net pay of the payslips shown). It is filtered by financial year (April to March).

**Tabs and steps.**
- These are now keyboard tabs (arrow keys, Home, End) that name their panel: the posting tabs, a run's steps, a settlement's tabs and the tax regime. Before, they used the old tab buttons without keyboard support.
- The texts a page's forms need are loaded with the page. Without that, the first change of step or tab suspended the page and the keyboard focus was lost (seen on the phone on a first visit).

**Readability.**
- Declarations are listed as `80C ₹1,50,000 · 80D ₹25,000`, not as raw keys (`sec80C`).
- A verified declaration is shown with its amounts and the way to change it, instead of greyed buttons. The new regime says why it takes no investments.
- A portal account shows its role (Supplier …) and status in words.
- A settlement says when it has not been computed and why sending waits (its blockers).

**Text.**
- The portal page had English written into the code. That text is now in the catalogue: the invite and manage actions, the bulk revoke and its question, the empty list, and the outcomes of a share, a notice and a closed request.
- 72 settlement texts, 16 declaration texts and 31 portal texts were added to the English and Hindi catalogues.

**Layout.**
- Every control on the five routes is a 44 px target: the header and back links, the portal list's chips, sort buttons, filter and row actions.
- No form is pinned to the bottom of a phone, where it would sit over the keyboard and the bottom bar. The action bars of a run, a settlement and the declaration are unpinned.
- The cards and lines use classes instead of inline styles: `SettlePages.jsx` and the declarations lose all their literal lengths.

Nothing else changed:
- no posting, payment, segregation-of-duties, hold, settlement computation, approval route, tax, declaration or portal rule;
- no server code.

## Findings for the module owner (not changed here)

1. **Settlements:** delete, cancel, the comparison with the amended one (`/fnf/:id/compare`) and editing the bonus rate and remarks are on the server but not on the page.
2. **Declarations:** proofs (`proofs`), HRA rent and other deductions (`hraRent`, `other`) are taken by the server but not by the page.
3. **My Payslips** for an internal user not linked to an employee is a 422 from the server. Every internal role holds `pay.payslip.own`, so the menu offers the page to people who can have no payslip. The grant or the menu is the owner's to decide.
4. **The portal account** is found again by searching its reference in the list (`q=`), because the server has no read of one account.

## Checks run

| Check | Result |
|---|---|
| `e2e/pay-p696.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p696-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `pay-p2405` (desktop and phone) | 4 pass, 0 fail. On tablet it could not create its company: its company codes are fixed, so a second run on the same E2E database refuses them (409). This is not related to the change. |
| Existing `portal-p2501` (desktop and phone) | Fails on its portal login screenshot (548 and 558 pixels, 1 %) on the unchanged code too, so not from this change. It has no tablet snapshot. The run's tablet snapshots were not kept. |
| `pay-*`, `portal-*`, `tst-catalogue`, `design-literals`, `architecture`, `ui-v3`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests | 73 pass, 0 fail |
| i18n coverage (Hindi 100 %) and hard-coded text (785, no growth) ratchets; E2E isolation audit (0 writes into company 1) | Pass |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Regenerated: *My Payslips* now draws a KpiRow. The five floorplans stay as the briefs give them. |
| `npm run build`, scoped ESLint | Pass |

The spec covers, at each size:
- **Valid submit:**
  - a run posted;
  - a transfer prepared;
  - the bank's answer of a line recorded;
  - payslips generated;
  - an adjustment saved;
  - a payslip downloaded;
  - a declaration sent;
  - a declaration returned;
  - a notice sent;
  - an account revoked.
- **Untouched draft:**
  - a year without a declaration;
  - a hold, a cancel and a revoke answered *Not now*;
  - a confirmation, an adjustment and a notice sent empty.
- **Negative validation:**
  - a hold without its reason;
  - a value date before today;
  - a UTR too short and a date before the value date;
  - an adjustment without a description, with a negative amount and without its reason;
  - a year that is not one;
  - amounts that are not rupees;
  - a return without its note;
  - a subject too short;
  - a revision id that is not a number.
- **Conflict and duplicate:**
  - RTGS below its floor;
  - a settlement changed meanwhile (Reload, then saved);
  - a declaration verified meanwhile;
  - a document revision that does not exist;
  - an account revoked meanwhile (Reload).
- **Restricted roles:**
  - The auditor is offered no posting, no prepare, no export and no change to the adjustments, and is told who acts.
  - The HR manager is offered no verify and is told who verifies.
  - The server refuses each of those (403), the HR manager's release of a transfer, and the supplier's own payslips.
  - Roles without the grant are refused from the menu and the direct link: EMP and X-SUP on posting, EMP and ACCMGR on full and final, X-SUP on My Payslips, SE and X-SUP on declarations, PROCMGR and X-SUP on portal users.
- **Address and keyboard:**
  - the tab, the step, the year and the list's search are kept after a reload;
  - Back from an account returns to the list as it was;
  - the tabs, steps and regime move with the arrow keys and keep the focus.

Not covered: limited connectivity. The pages use the shared query client, which these changes did not touch.

There is no new unit test: no server code changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js pay-p696 --trace off
P696_OUT=audit-reports/p696-p700/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p696-probe --trace off
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for these routes. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - The English and Hindi `pp`, `pr` and `portal` catalogues gain the texts above.
  - `masters.css` gains `pay-divided` and a 44 px `summary` button in `fin-masters`.
  - `payParts.jsx` gains `unavailableOf`.
  - The E2E isolation audit counts `settleWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
- **Not changed:** the server and the other payroll and portal files. No new capability was added (see the findings).
- **Next dependency:** P701 onwards.
