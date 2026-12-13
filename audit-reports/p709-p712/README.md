# P709–P712 Defects liability overview, a period, the complaints and the closeouts

Four routes, one reviewed diff:
- **P709–P711** are the three pages of `close/Dlp.jsx` (part 26.03, flag `ff.close.p2603`, permission `dlp.view`):
  - the overview (`DlpOverview`, Report);
  - a period (`DlpPeriod`, Form, hidden from the menu, opened from the overview);
  - the complaints (`DlpComplaints`, Form).
- **P712** is the closeouts page of `close/Closure.jsx` (`Closures`, part 26.04, flag `ff.close.p2604`, permission `cls.view`). The closeout record, lessons and benchmarks of the same file are not changed.

All four reuse the parts of P685–P708:
- the finance form helpers (`FormErrors`, `check`) and the shared page parts (`ID`, `dateOk`, `istToday`, `summary`);
- the closeout parts of `close/parts.jsx` (`useAct`, `holds`, `len`, `moved`, `atField`);
- the 44 px layout of `masters.css` (`fin-masters`, `close-tnc`).

New: `close/dlpTotals.js`, the overview's totals for the rows it shows. It follows the server's dashboard rule and has no imports, so the unit test compares the two.

The baseline is `86e862f4` (main after P705–P708 and P698). The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/dlp-fixture.js` (`dlpWorld`). It is one company with two projects:
- **Tower A** (project A, with a site), with two issued handovers:
  - **Podium** (an area): effective 2026-06-01 for 24 months, so its period runs to 2028-06-01. Client assets FCU-01 (warranty to 2027-12-31) and LIFT-01 (warranty ended 2026-08-31).
  - **Tower A** (whole project): effective 12 months before the day 7 days ahead, so its period ends in 7 days (within 30).
- **Pump house B** (project B): its handover issued 2025-11-01 for 12 months. The period ended on 2026-11-01 with no complaint, so its completion can be requested.
- **Periods**, opened through the API by the project manager (as the handover-issued event would).
- **Complaints of the Podium period**, raised and moved through the API:
  - DLC-1 Water seepage (major, open);
  - DLC-2 Cracked lobby tile (minor, assigned to the subcontractor Waterproofing Co);
  - DLC-3 Door closer broken (own crew, rectified by the site engineer);
  - DLC-4 Fire alarm panel fault (critical, open; its due time put 2 days back in the database, so overdue);
  - DLC-5 Paint touch-up (closed).

  The Tower A period has DLC-6 Loose handrail (open).
- **A warranty claim** on FCU-01 (open).
- **Closeouts:** a draft for Tower A, started through the API. Pump house B has none.

The users, projects, handovers, assets, the partner and files are rows put in the database. The periods, complaints, their moves, the claim and the closeout go through the API.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/close/dlp` | P709 | `dlp.view` · `ff.close.p2603` | Report | PM, QCE, SE, AUD, COMMGR; X-CLI, SYSADM (denied) | Pass |
| `/close/dlp/period` | P710 | `dlp.view` · `ff.close.p2603` | Form (Migrated, partly) | PM, QCE, SE, AUD; X-CLI (denied) | Pass |
| `/close/dlp/complaints` | P711 | `dlp.view` · `ff.close.p2603` | Form | PM, QCE, AUD; X-CLI, SYSADM (denied) | Pass |
| `/close/closures` | P712 | `cls.view` · `ff.close.p2604` | Form | PM, COMMGR, PD, AUD, ACCMGR; X-CLI, SYSADM (denied) | Pass |

The acceptance roles are the project handover owner and the client-side reader:
- **PM (handover owner)** holds `dlp.view`, `dlp.complaint.create`, `dlp.manage`, `dlp.complete.request` and `dlp.export`, and every `cls.*` grant. It was used for the valid paths. The QA/QC engineer (assign, rectify, verify) and the site engineer (log, rectify) were used for the steps they own.
- **The client-side reader:** no client role holds `dlp.view` or `cls.view`. X-CLI was refused all four routes from the menu, the direct link and the API. The auditor (AUD: `dlp.view` and `dlp.export`, `cls.view` and `cls.export`) was used as the reader that holds the grant. The accounts manager (ACCMGR: `cls.view` only) was used as a reader without the export. See finding 1.

The brief's "check the menu and the direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`):
- the overview, the complaints and the closeouts are in the menu of the roles that hold their grant;
- the period page is in no menu. It opens from the overview (its parent action), from the complaints' links and from its direct link. Its **Defects liability** action leads back.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the four routes they include:
- the overview filtered to project B and to completed periods;
- on the period:
  - a complaint sent empty, and with a day after today;
  - an assignment to a subcontractor with none named;
  - a rectification sent empty;
  - a send-back with no note;
  - a claim sent empty, and on an asset whose warranty ended;
  - the ready period of Pump house B, no period chosen and one that does not exist;
- the complaints overdue only and of project B;
- a closeout started with no project and for a project that has one.

The baseline and the result both have 40 probe entries per size.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 80 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 28 → 0 | 6 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 28 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The counts are over every role and state the probe visits. At baseline:
- the small controls were the period and closeout links of the lists (18 px high, at every size) and, on desktop, the complaint and claim buttons (28 px);
- the tablet's axe violations were the complaint tables: scrolling regions the keyboard could not reach (`scrollable-region-focusable`).

| Outcome per size (desktop, tablet and phone alike) | Before | After |
|---|---|---|
| An invalid or refused submit shown as *Something went wrong* (one of them a script error) | 7 | 0 |
| An invalid submit with nothing said on the page (browser bubble only) | 3 | 0 |
| A page that never drew (no period chosen) | 1 | 0 |

## Defects found at baseline and fixed

**P709, the overview:**
- **No filters, scope or date context.** `?projectId=` and `?status=` were ignored. Project and status filters are now in the address. The page says how many periods it shows, for which project and status, and the day its "days left" are counted to (India time).
- **Totals.** The tiles now count the periods shown: the server's totals when nothing is filtered, and the same rule (`dlpTotals.js`) over the filtered rows. The table has a total row of open and overdue complaints, and a note says what the tiles count.
- **Links.** The open and overdue tiles keep the project when they open the complaints. Each handover number opens its handover for readers who hold `ho.view`. An ended period says how long ago it ended ("ended 42 days ago", not "ended").
- **Empty result.** "No periods match" is told apart from "no periods yet" and offers **Clear filters**.

**P710, a period:**
- **The complaint form** had native `required` only (a browser bubble). A day after today or outside the period showed *Something went wrong*. The form now checks, in a summary that takes the focus and at each field:
  - the day (within the period and not after today; the date field is limited to the same days);
  - who reported it (2 to 120 characters);
  - the description (5 to 1,000);
  - the location (up to 200).

  What was typed is kept. A success names the complaint and its due time, and the severity's response time is said at the field.
- **One form state for every complaint.** A note or file typed for one complaint stayed when another was opened. Each action now opens its own form under the table (`aria-expanded`, `aria-controls`, named after the complaint), started from that complaint:
  - **Assign:** a subcontractor or supplier with no party named showed *Something went wrong*. The party is now asked for at the field.
  - **Rectify:** sent empty, the page failed with a script error (*Cannot read properties of null*). The page now asks for the note (5 to 1,000), which the server requires and the page treated as optional, and for the evidence (a photo or PDF). The evidence is uploaded once for a retry, and the upload and the save are shown as they run.
  - **Verify:**
    - a send-back with no note showed *Something went wrong*; the note is now asked for at the field;
    - the recovery is checked (rupees, at most two decimals) and offered only for a subcontractor or supplier, as the server allows; the own crew is told there is no recovery;
    - the rectifier's note is shown;
    - who rectified a complaint is not offered **Verify**: the server refuses it (403), and the page says someone else verifies.
  - A complaint changed by someone else (409) offers **Reload the period**.
- **Warranty claims:**
  - Sent empty, the form showed a browser bubble. A claim after the asset's warranty showed *Something went wrong*. The asset, the day (not after today, nor after the warranty) and the description are now checked at their fields, and the asset list shows each warranty's end.
  - The status buttons read as states ("Accepted", "Rejected"). They are now verbs (**Accept**, **Reject**, **Resolve**) named after the claim, and a success is said.
  - A claim moved by someone else (409) offers **Reload the period**.
- **Completion:**
  - the request shows that it runs and says it was sent;
  - a refusal is put in a summary;
  - a manager is told the request waits for the blockers listed;
  - in approval, the page says who approves, and the completed state says when;
  - who may not request is told who does.
- **Read-only and scope.** The page says how many days the period has left (or since it ended) and its complaints' counts. A reader with no action is told who acts. A manager is told that complaints are logged only while the period is active.
- **Due times** were shown in UTC with no zone ("2026-12-11 05:40"). They are now in India time, and the heading says so.
- **No period chosen** drew a page the shell and the tests could not identify. **One that does not exist** (or is outside the reader's projects) showed *Something went wrong* with *Try again*. Both now say so, with the way back to the overview.

**P711, the complaints:**
- **The address was partly ignored.** `?projectId=` showed every project. The project is now a filter sent to the server, with status and overdue. Every filter is kept in the address, and the overdue box is a 44 px target labelled "Overdue only".
- **No scope or count.** The page now says how many complaints match, for which project and status, and that due times are in India time. The server's 1,000-row limit is said when reached.
- **The export** was offered to every reader (QCE and SE were refused by the server) and gave no sign of running. It is now:
  - offered only with `dlp.export`;
  - sent with the same filters;
  - stated with its scope ("the N complaint(s) of these filters").

  It shows that it is running, says how many it exported, and puts a failure in a summary.
- **Records.** Each complaint number opens its period, and the period is a column. Back returns to the same filters. The overdue notifications link to `/close/dlp/complaints?id=…`; that complaint is now marked (`aria-current`).
- **Empty result.** "No complaints match" offers **Clear filters**.

**P712, the closeouts:**
- **Start a closeout:**
  - Sent with no project, the form showed a browser bubble. A project that already has a closeout showed *Something went wrong*.
  - The form now checks the project in a summary and at the field. It says at the project that a closeout exists, naming it, both from the list before sending and from the server's 409. The project list marks the projects that have one.
  - The start shows that it runs, then opens the new closeout.
  - Readers without `cls.manage` are told who starts a closeout.
- **The export** was offered to every reader (ACCMGR was refused by the server). It is now offered only with `cls.export` and states its scope: every closeout the reader can see, which is what the server exports. It shows that it is running, says how many it exported, and puts a failure in a summary.
- **Scope and units.** The page says how many closeouts it shows and that amounts are in rupees. The margin heading carries its unit (%). The tiles include rejected closeouts. The table is a named region the keyboard can scroll.

**Access.** These changes add no role grants and no business rule:
- The complaint export now follows `dlp.export` and the closeout export `cls.export`. Both are grants the roles already have.
- Every other control already followed the server's `can.*`.
- Hiding **Verify** from the rectifier follows the server's own rule (FR-04).

Nothing else changed:
- no period, complaint, claim, completion, closeout, export or audit rule;
- no server code;
- the other closeout pages.

## Findings for the module owner (not changed here)

1. **No client role reads defects liability or closeouts.** The brief names a client-side reader, but X-CLI holds neither `dlp.view` nor `cls.view`, and there is no portal page where the client logs or follows a complaint. The grant, or a portal page, is the owner's to decide. The auditor was used as the reader.
2. **Server actions with no page.** None was added:
   - reject a complaint (`POST /dlp/complaints/:id/reject`);
   - open a period by hand (`POST /dlp/periods`) for a handover whose period was never opened, which the closeout's DLP check says the project manager does by hand;
   - a complaint's source (client or internal) and its client asset (`source`, `assetId`);
   - a warranty claim's complaint, supplier and resolution note (`complaintId`, `partnerId`, `note`).
3. **No version on complaints and claims.** Their actions take no `rowVersion`, so a change made by someone else is caught only when it changes the status (409). Two assignments of the same open complaint both succeed.
4. **The closeout export ignores filters.** `GET /closures/export` takes none, so the closeouts page offers no filters and states that the export holds every closeout the reader can see.
5. **No paged list endpoint.** The complaints list returns up to 1,000 rows with no paging contract, and the page shows them as one table. A list endpoint with the paging contract would let it page on the server.
6. **Project-scoped grants and the development identity.** The browser's development identity has no user id, so a role held through a project assignment cannot be exercised in the browser tests. Project scope was checked on the service instead (`tests/close-p709-scope.test.js`).

## Checks run

| Check | Result |
|---|---|
| `e2e/close-p709.spec.js` (new), desktop, tablet and phone | 12 pass, 0 fail |
| `e2e/p709-probe.spec.js` before and after, desktop, tablet and phone | Pass (tables above) |
| `tests/close-p709-scope.test.js` (new) | Pass. Details below. |
| `e2e/close-commissioning.spec.js` (desktop, tablet, phone) | 9 pass, 0 fail, after two locator updates for the new structure (below) |
| Existing `close-p701` and `close-p705` (desktop, tablet, phone) | 24 pass, 0 fail |
| `close-*`, `portal-*`, `i18n-api`, `i18n-lint`, `i18n-words`, `tst-catalogue`, `ui-v3` unit tests | 44 pass, 0 fail |
| i18n coverage (Hindi equal to English, 35,012) and hard-coded text (785, no growth) ratchets | Pass |
| E2E isolation audit | 0 writes into company 1 (`dlpWorld` counted as a world with its own company) |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Up to date: Report; Form (Migrated, partly); Form; Form, as the briefs give them |
| `npm run build`, scoped ESLint | Pass |

The unit test checks:
- The page's rule over every period gives the server's dashboard totals. Over project A it gives that project's sums, and the same as the server's own project filter.
- The complaints' project and status filters are the export's.
- A QA/QC engineer scoped to project B sees B's periods, complaints and totals only. A filter on A gives nothing, A's period is not found (404), and it is refused the export (403).
- The accounts manager is refused the closeout export and is offered no project to start one.

`close-commissioning.spec.js` needed two locator updates:
- a period row now links its handover too, so the test opens the first link (the period);
- a complaint's assignment opens under the table, so the test saves in that form.

The spec covers, at each size:
- **Report (P709):**
  - the server's totals with no filter (3 active, 1 ending within 30 days, 1 ended, 5 open, 1 overdue), equal to the table's total;
  - with project B, the tiles count its one period;
  - the overdue tile keeps the project;
  - an empty status filter, Back and Clear filters.
- **Valid submit:**
  - a complaint logged;
  - assigned to a subcontractor, rectified with a file, closed with a recovery of 2,500.50 (read back from the API);
  - a claim made;
  - the completion of the ended period requested (now in approval);
  - a closeout started for project B, opening the closeout;
  - both exports downloaded.
- **Negative validation:**
  - an empty complaint, and one outside the period;
  - an assignment with no party;
  - an empty rectification;
  - a send-back with no note, and a recovery with three decimals;
  - an empty claim, and one after the warranty;
  - a closeout with no project.
- **Conflict and duplicate:**
  - a claim rejected by someone else while the page was open (409, with Reload);
  - a project that already has a closeout (said at the project, and the server's 409).
- **Restricted roles:**
  - The rectifier is not offered Verify and is told why.
  - The auditor reads the period with no actions, is told who acts and who requests completion, and the server refuses its complaint (403).
  - QCE gets no complaint export, and the server refuses it (403).
  - The accounts manager gets no closeout export or start form, and the server refuses it (403). The auditor gets no start form, and the server refuses its start (403).
  - X-CLI and SYSADM are refused the routes from the menu and the direct link.
- **List and address:**
  - the complaint filters (overdue, status, project) in the address and the export, whose CSV holds the open complaints of project A and not the others;
  - a complaint opens its period, and Back keeps the filters;
  - an empty result offers Clear filters;
  - a notification's complaint is marked.
- **States:** no period chosen and one that does not exist, each with the way back.
- **Keyboard:** the summaries take the focus and their links move to the field.

Not covered:
- **Limited connectivity.** The pages use the shared query client. The rectification form shows its upload and save steps and keeps what was typed after a failure.
- **Untouched draft.** No server draft was added. The forms are short record actions inside a page, as on the P707 handover, and they keep what was typed after a refusal.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js close-p709 --trace off
P709_OUT=audit-reports/p709-p712/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p709-probe --trace off
node --test tests/close-p709-scope.test.js
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for these routes. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - `close/dlpTotals.js` is new (the overview's totals rule).
  - The English and Hindi `close` catalogues gain the texts above (`dl.*`, `dc.*`, `cl.*`).
  - `masters.css` gains the marked complaint row and the overview's total row (`close-dl`).
  - `e2e/close-commissioning.spec.js` follows the new row links and action form.
  - The E2E isolation audit counts `dlpWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
- **Not changed:** the server, the closeout record (`/close/closure`), lessons and benchmarks. No new capability was added (see the findings).
- **Next dependency:** the next route of W09, the closeout record (`/close/closure`). The findings above wait on the module owner:
  - a client view of defects liability;
  - the server actions with no page;
  - versions on complaints and claims;
  - an export that takes the closeouts' filters.
