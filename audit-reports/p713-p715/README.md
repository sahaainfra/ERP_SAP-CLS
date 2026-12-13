# P713–P715 A closeout, the lessons learned and the benchmarks

Three routes of `close/Closure.jsx` (part 26.04, flag `ff.close.p2604`), one reviewed diff:
- **P713** `/close/closure` (`Closure`, Form, Migrated (partly), `cls.view`). Hidden from the menu, it opens from the closeouts list (its parent action) and from its direct link.
- **P714** `/close/lessons` (`Lessons`, Form, Migrated, `kb.lesson.view`). Role-aware menu.
- **P715** `/close/benchmarks` (`BenchmarkReport`, Report, Migrated, `kb.benchmark.view`). Role-aware menu.

The closeouts list (P712) and the financial links card (PACK-69) of the same file are not changed.

They reuse the parts of P685–P712:
- `FormErrors` and `check`;
- `ID`, `dateOk`, `istToday` and `summary`;
- `useAct`, `holds`, `len`, `moved` and `atField`;
- `useDraft` and `DraftBanner`;
- the 44 px layout of `masters.css`.

The baseline is `7d3b1df9` (P709–P712). The implementation is the commit that adds this report.

## The fixture

All captures use `e2e/cls-fixture.js` (`clsWorld`): one company with four projects, and the p2602–p2604 flags on.
- **Tower A** has:
  - start 2025-01-01, scheduled completion 2026-09-30;
  - an issued handover effective 2026-10-15 and its completed DLP period;
  - an approved, frozen P&L snapshot for 2026-10 (revenue Rs 1.2 crore, operating profit Rs 15 lakh);
  - a closeout draft, started through the API.
- **Pump house B:** a closeout in approval.
- **Annexe C and Depot D:** approved closeouts, with approved benchmarks:
  - margin 12.5 % and 8 %;
  - start to handover 540 and 610 days;
  - NCRs per 100 days 1.2 (C only).
- **Lessons:**
  - two published lessons of the project controls manager (Quality, tagged "waterproofing, podium"; Planning);
  - a draft and a rejected lesson of the project manager;
  - a lesson for Tower A, written and submitted by the project manager through the API.

| Route | Brief | Permission · flag | Floorplan (UI audit) | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/close/closure` | P713 | `cls.view` · `ff.close.p2604` | Form, Migrated (partly) | PM, COMMGR, PD, AUD, ACCMGR; X-CLI (denied) | Pass |
| `/close/lessons` | P714 | `kb.lesson.view` · `ff.close.p2604` | Form, Migrated | PM, PCMGR, AUD, CFO; X-CLI, SYSADM (denied) | Pass |
| `/close/benchmarks` | P715 | `kb.benchmark.view` · `ff.close.p2604` | Report, Migrated | PM, PD, AUD; SE, X-CLI, SYSADM (denied) | Pass |

Acceptance roles:
- **The owner:** the project manager. It holds every `cls.*` grant, `kb.lesson.create`, `kb.benchmark.view` and `fin.pl_snapshot.view`.
- **The scoped readers:**
  - the auditor reads all three, and may neither manage a closeout nor write a lesson;
  - the accounts manager reads closeouts only;
  - the site engineer writes lessons but holds no `kb.benchmark.view`.
- **Menu:** `/close/closure` is in no menu, and its header leads back to the closeouts. Lessons and benchmarks are in the menu of the roles that hold their grant, and not of the others (`menu` in `probe-<device>.json`).

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. The probe has 34 entries per size.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 67 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The small controls at baseline were 28 px high:
- the checklist's Record, Done and Cancel buttons;
- the lessons' "Submit for review".

| Outcome per size (desktop, tablet and phone alike) | Before | After |
|---|---|---|
| An invalid or refused submit shown as *Something went wrong* | 3 | 0 |
| An invalid final account dropped with nothing said | 2 | 0 |
| An invalid lesson with nothing said on the page (browser bubble only) | 1 | 0 |
| A page that never drew (no closeout chosen) | 1 | 0 |
| A closeout that does not exist shown as an error with *Try again* | 1 | 0 |

## Defects found at baseline and fixed

**P713, a closeout:**
- **No closeout chosen** drew nothing the shell or the tests could identify. **One that does not exist** showed an error card with *Try again*. Both now say so, with the way back to the closeouts. The header always leads back too.
- **State.** The page now says what the state means:
  - a draft is being completed;
  - in approval: project director, then CFO, then director, and nothing can change;
  - approved: the day it closed;
  - rejected: correct and request again.

  A manager is told when the closeout is locked, and a reader is told who records and who requests. While the checklist is open, the request is replaced by the list of what stops it. The request shows that it runs, and says it was sent or what refused it.
- **Checklist items.**
  - One shared form state served every item; it now opens its own form under the table, named after the item (`aria-expanded`, `aria-controls`).
  - **Done** with no evidence showed *Something went wrong*. The page now asks for the file or a note of at least 5 characters, at the note.
  - **Not applicable** is offered only for an item that is not mandatory, with the reason asked for.
  - **Reopen** is offered for an item that is not open.
  - The evidence is uploaded once, also for a retry after Reload.
  - A success names the item and its new state, and the table says how many items are met and how many mandatory ones are open.
- **The final account was silently dropped.** The page sent the amount only when a signed copy was attached, so an amount and day with no copy, or an invalid amount, saved nothing and said nothing. The page now checks before sending, in a summary that takes the focus and at each field:
  - the amount in rupees (up to two decimals);
  - the day it was agreed (not after today; the date field is limited the same way);
  - the signed copy (required unless one is already on file);
  - the summary (up to 4,000 characters).

  The save carries the version opened, so a change by someone else is refused (409) with **Reload**. After Reload the same signed copy is not uploaded a second time (the server refuses a duplicate). The recorded amount and day are shown; the snapshot field says when none can be linked; a success is said.
- **Benchmarks** are proposed one at a time, with the progress shown, a success named and a refusal in a summary. A metric already proposed is no longer offered.
- **Units and tiles.** The tiles say where revenue and margin come from (the linked snapshot) and the margin in rupees. The checklist is a named region the keyboard can scroll.

**P714, the lessons:**
- **Write a lesson** was offered to the auditor, who holds no `kb.lesson.create` (the server refused). It is now offered only with the grant; readers are told who writes lessons.
- **The form:**
  - Empty, it showed a browser bubble. Short text showed *Something went wrong*. It now checks what the server checks (title 5 to 200, what happened and the recommendation 10 to 4,000, tags up to 200) in a summary that takes the focus and at each field, and keeps what was typed.
  - It is kept as a server draft (`close.new_lesson`, reopened from My Drafts with `?new=1`). A draft is not saved while the form is untouched.
  - A success names the new lesson and says it is a draft to submit.
  - **Cancel** closes the form.
- **Submit for review** is offered only to the author of a draft or rejected lesson. It shows that it runs and names the lesson submitted; a lesson in review says so.
- **Filters and scope.** The search, category and "mine only" are in the address. The page says how many lessons it shows and which, and that only published lessons and the reader's own are listed. An empty result is told apart from no lessons and offers **Clear filters**.
- **The review's link.** `?id=` was ignored. It now marks its lesson (`aria-current`), or says why it is not in the list (see finding 1).

**P715, the benchmarks:**
- **Scope and date.** The page now says how many metrics and closed projects it shows, company-wide, the latest approval day, and that only approved benchmarks are shown.
- **The metric filter.** `?metricCode=` was ignored. It is now a filter in the address, sent to the server.
- **Values and totals.** Each metric opens the projects behind it (project, value and unit, day approved), so the count, lowest, median and highest can be checked against them. The table has a total row: the metrics shown and the distinct closed projects.
- **Units.** The metric options name their units. An empty result is told apart from no benchmarks.

**Access.** These changes add no role grants and no business rule:
- **Write a lesson** now follows `kb.lesson.create`, and **Submit** follows the server's author rule.
- Every other control already followed the server's `can.*`.

Nothing else changed: no server code, no workflow, the other closeout pages.

## Findings for the module owner (not changed here)

1. **Reviewers cannot see submitted lessons.** The list shows published lessons and the reader's own. The project controls manager, who reviews lessons, is not shown a submitted lesson in the list. The workflow task's link (`/close/lessons?id=`) therefore lands on "not in your list"; the review itself happens in the approval inbox. A reviewer's view (or `GET /lessons/:id` for the workflow's participants) is the owner's to decide.
2. **No project on a lesson.** The server takes `projectId`, and the closeout's "at least one lesson for the project" check counts lessons by project. The page offers no project field, so a lesson written here never meets that check. Adding the field changes what the check counts, so it is left to the owner.
3. **The benchmarks have no export** and are company-wide (approved closeouts only, up to 2,000 rows). The page says so. A scoped or exported benchmark report would be a new capability.
4. **Checklist items have no version.** `recordItem` takes no `rowVersion`, so two people recording the same item both succeed. The final account (`PATCH /closures/:id`) does take it, and the page sends it.
5. **Project-scoped grants and the development identity.** As in P709–P712, project scope was checked on the service (`tests/close-p713-scope.test.js`).

## Checks run

| Check | Result |
|---|---|
| `e2e/close-p713.spec.js` (new), desktop, tablet and phone | 9 pass, 0 fail |
| `e2e/p713-probe.spec.js` before and after, desktop, tablet and phone | Pass (tables above) |
| `tests/close-p713-scope.test.js` (new) | Pass |
| `e2e/close-commissioning.spec.js`, `close-p701`, `close-p705`, `close-p709` (desktop, tablet, phone) | Pass (with `close-p713`: 45 pass, 0 fail) |
| `close-*` (including `close-finlinks-pack69` and `close-p2601-commissioning`), `portal-*`, `i18n-*`, `tst-catalogue`, `ui-v3` unit tests | 45 pass, 0 fail |
| i18n coverage (Hindi equal to English, 35,081) and hard-coded text (785, no growth) ratchets | Pass |
| E2E isolation audit | 0 writes into company 1 (`clsWorld` counted as a world with its own company) |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Up to date: Form (partly), Form, Report, as the briefs give them |
| `npm run build`, scoped ESLint | Pass |

The unit test checks:
- **Benchmarks:**
  - each metric's count, lowest, highest and median (10.25 for 12.5 and 8) are those of the values under it;
  - another company's benchmark and an unapproved one are not shown;
  - the metric filter narrows the list without changing a figure;
  - the site engineer is refused.
- **Lessons:**
  - the project manager lists the published lessons and their own;
  - the project controls manager is not listed the project manager's submitted lesson (finding 1);
  - the auditor cannot write one;
  - only the author submits.
- **Checklist items:**
  - done with a note under 5 characters is refused;
  - a mandatory item cannot be set aside;
  - the auditor records nothing.

The spec covers, at each size:
- **Valid submit:**
  - an item done with a note and one with a file;
  - the archive item set aside with its reason;
  - the final account with its signed copy and the snapshot (margin 12.5 %);
  - a lesson written;
  - the project manager's draft lesson submitted.
- **Untouched draft:** opening the lesson form and moving through it saves no draft. A typed title is kept as a server draft, offered back after a reload, and removed once the lesson is saved.
- **Negative validation:**
  - a done item with no evidence;
  - an item set aside with no reason;
  - an amount of 12.345 and a day in 2999, then no signed copy (what was typed kept);
  - an empty lesson, then a short one.
- **Conflict:** the commercial manager changes the closeout while the project manager edits it. The save is refused with Reload, which shows the other change, and the save then succeeds.
- **Restricted role:**
  - the project manager on a closeout in approval is told it is locked;
  - the auditor is offered no record, final account or lesson form, and the server refuses both (403);
  - the client and the administrator are refused the closeout, lessons and benchmarks from the menu and the link;
  - the site engineer is refused the benchmarks.
- **Report:**
  - the benchmarks' rows, units, counts, medians, values per project and total are compared with the server's own answer;
  - the metric filter is in the address and Back restores all metrics;
  - the auditor opens a metric from the link.
- No page scrolls sideways.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots follow the CLS form and report floorplan defaults.

## Next dependency

None blocks these routes. Findings 1 and 2 (the reviewer's view of submitted lessons, the lesson's project) are for the knowledge-base owner.
