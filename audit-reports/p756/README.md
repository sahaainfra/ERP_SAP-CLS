# P756 Go-Live Readiness

One route (part 30.10, W14 / M-TST):
- **P756** `/admin/go-live` (`GoLive` in `tst/GoLive.jsx`, Report). Permission `golive.view`. Flag `ff.qa.p3010`. Acceptance roles:
  - the release reviewer (ITADM: evaluates, exports, triages defects, runs scripts, completes its cut-over steps);
  - the UAT participant (AUD: runs scripts and raises defects, exports; no triage, no move of a criterion);
  - the programme manager (PCMGR: moves the manual criteria, generates the scripts, plans and runs the cut-over, records the go/no-go meeting);
  - the CFO, whose approval the decision waits for.

The page uses the shared parts of the earlier rounds:
- `useExport`, `ExportOutcome`, `FormErrors` and `check` from `ai/aiParts.jsx`;
- `PillTabs` (with `prefix`, so a tab names the panel it controls) and `ParamPanel` from `tst/common.jsx`;
- the `.tst-cls` 44 px layout in `ui-v3.css`, unchanged.

No server code, shared code, CSS, route, permission, field or file column changed in this round, and no role gains or loses access.

The baseline is `3a4e8a70`, the same as P753–P755: `GoLive.jsx` did not change in that round. The implementation, fixture, probe, spec, unit test and baseline are commit `63bf4d97`. The commit after it carries the running run's window (below), the result probe and this report.

## The fixture

`e2e/be-fixture.js` (`beWorld`) builds two companies per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Main company:** `ff.qa.p3010` and `ff.admin.p2906` (the backups the cut-over's rollback point uses). One user for each of PCMGR, ITADM, AUD, CFO, DIR, PM, SE and X-CLI, and a second programme manager.
  - **The board:** evaluated from the records. The programme manager confirmed the support model with its evidence. The communication plan (optional, the programme manager's) is still open.
  - **UAT:** the programme manager generated the scripts from the build (392 scripts in 31 modules). The auditor failed one with an S2 defect; IT passed another.
  - **The cut-over:** the programme manager planned and started a dry run (its automatic steps ran, among them the verified backup). IT froze the legacy system. The business check, the programme manager's step, is running.
  - **The decision:** the programme manager recorded a NO-GO meeting. The second programme manager approved the first step. It waits for the CFO.
- **Empty company:** the same flags and users; nothing generated, run or decided.
- **Synthetic responses in the spec:**
  - **no data:** the empty company;
  - **empty results:** a script filter with no match;
  - **denied:** SE and X-CLI (the route), and the auditor, IT and the CFO for the programme manager's criteria and step (the server answers 403);
  - **limited connectivity:** a meeting and a failed script whose answers are lost after the server saved them;
  - **conflict:** a decision already waiting (409); a step no longer waiting (409).

## Results (probe, baseline → result)

`e2e/p756-probe.spec.js` checked 30 role-and-route entries at each size. Each role's menu is the same at baseline and after. The same 2 entries are refused at both: SE and X-CLI.

| Size | Controls under 44 px (all entries) | axe violations | Sideways overflow | Console errors | "Something went wrong" |
|---|---|---|---|---|---|
| Desktop 1280×800 | 388 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Tablet 768×1024 | 91 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |
| Phone 360×740 | 86 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 |

The small controls at baseline were:
- each script's **Steps** toggle (17 px high), and its **Passed**, **Failed** and **Blocked** (28 px), 25 scripts to a page;
- the board's **Move…** (28 px) and its **To …** buttons;
- the chart's **View as table**, **CSV** and **PNG** (24–28 px);
- **Take into triage** (28 px).

| Probe entry | Baseline | Result |
|---|---|---|
| `golive` (PCMGR, ITADM, AUD, CFO, DIR, PM) | The badge and the tiles; no scope or date context | "This company · 2 of 21 criteria met · 18 mandatory not met · evaluated from the records at …". The export says what it holds: "the readiness checklist (21 criteria)". |
| `golive` (AUD, ITADM, CFO …) on the board | **Move…** on the programme manager's criteria, for every viewer; the server refuses them (403) | No move for a role that is not the owner: "PCMGR or the programme manager confirms this criterion" |
| `golive-met` (PCMGR) | **To Met** without evidence: "Something went wrong. Give the evidence …" at the top of the page | Checked on press and said on the field: "Give the evidence: a link to the record or document". What was typed is kept. |
| `golive-waive` (PCMGR) | **To Waived** without a reason: "Something went wrong. Say why the criterion is waived …" | Said on the Note field: "Say why it is waived, at least 10 characters". A mandatory criterion says it cannot be waived. |
| evaluate (spec) | No outcome | "Evaluated from the records: n of 21 criteria met; m mandatory not met." |
| `golive-uat` (ITADM, AUD, PM) | "Page 1 of 16"; no count or filter summary; **Passed**, **Failed** and **Blocked** without the script's name | "392 script(s)", the filters and **Clear**. Each button is named with its script ("Failed: …"). Who ran a script, and when. |
| `golive-uat-filter` | "No script matches" with no count or way back | "0 script(s) · Site execution · Blocked", with **Clear** |
| `golive-defect` (AUD) | Native bubbles on the defect form | "Say what went wrong, at least 5 characters", in a linked summary. Raised once although the answer was lost (spec). Then "Script … recorded as Failed; defect UAT-… raised." |
| triage (spec, ITADM) | No outcome | "Defect UAT-… taken into triage." |
| `golive-cutover` (ITADM, AUD) | **Done** and **Failed** on the programme manager's step, for every viewer; the server refuses them (403) | "Waiting for PCMGR or the programme manager." The run says who started it and when. |
| every entry with the dry run running (tile and run card) | "Window 720 min · elapsed — min" | "Window 720 min"; the elapsed time once the run has finished |
| `golive-step` (PCMGR) | **Failed** disabled until a note was typed, without saying why | Enabled, and checked on press: "Say what was done, at least 5 characters". |
| production (spec, PCMGR) | **Plan the production cut-over** offered without an approved GO; the server refuses it (422) | "The production cut-over needs a GO decision approved by the director." |
| `golive-decision` (CFO, PCMGR, AUD) | The meeting's time and the attendees; no one who recorded it | "Meeting …, recorded by …"; the criteria kept with the decision. The programme manager is told that a decision is waiting. |
| `golive-return` (CFO) | **Return** sent a fixed comment ("Returned for another look at the criteria.") at once | **Return** opens "Why is the decision returned?", checked on Send. Then "Decision GLD-… returned to the programme manager." |
| meeting (spec, empty company) | Native bubbles; one attendee was sent and refused (400); **Go** disabled without saying why | Checked on Send: at least two attendees, minutes of 20 characters. "Go needs every mandatory criterion met; 18 are not." Sent once although its answer was lost. |
| `golive-empty` (PCMGR, AUD, empty company) | "Modules signed 0 / 0"; cut-over "—"; hypercare "—" | "No scripts", "No run", "Not started" |
| `golive-empty-uat` (AUD, empty company) | "Generate the scripts from the workflows and pages of the build", to someone who cannot | "The programme manager generates the scripts … Nothing has been tested yet." |
| `golive-empty-cutover` (AUD, empty company) | "Plan a dry run of the cut-over runbook first." | "The programme manager plans a dry run first. No run has been made yet." |

## Defects found at baseline and fixed

- **Actions offered to roles the server refuses.**
  - Every viewer was offered **Move…** on the manual criteria; only the owner role or the programme manager may move one (403).
  - Every viewer was offered **Done** and **Failed** on a running cut-over step; only its owner role or the programme manager may complete it (403).
  - **Plan the production cut-over** was offered without an approved GO (422).
- **A refusal sent a fixed reason.** The decision's **Return** sent "Returned for another look at the criteria." for every approver. It now asks for the reason.
- **Missing evidence or reason gave "Something went wrong".** Met without evidence and a waiver without its reason are now checked on press and said on the field.
- **Disabled without saying why.** A step's **Failed** was disabled until a note was typed, and **Go** was disabled with no reason. **Failed** is now checked on press; **Go** says how many mandatory criteria are not met.
- **No data read as zero.** "0 / 0" modules signed, "—" for the cut-over and hypercare, and "elapsed — min" for a run still running. They now read "No scripts", "No run", "Not started" and "Window 720 min".
- **A retried send could be refused or duplicated.**
  - The meeting form took a new time at each send, so a retry with its draft key was refused as a different request.
  - The defect had no draft key.

  Both now resend the same body with the same key, and the server answers them once.
- The page had no scope or date context, and the exports had no scope, progress or outcome.
- The scripts had no count, filter summary or **Clear**. Their buttons did not name the script, and a signed module's scripts showed run buttons the server refuses (409).
- The forms used native bubbles; failures gave a generic error at the top of the tab.
- Who ran a script, who signed a module, who recorded a meeting, who started a run and who published a day were not shown.
- The chart's red bar was named "Failed" but counted failed and blocked scripts. It is now "Failed or blocked".
- The tabs named no panel; the scroll tables could not be reached by keyboard.
- 44 px: the script controls, the board's controls, the chart's buttons and the triage button.

## Invariants checked

- **Exact commit and environment provenance:**
  - a fixed defect names its commit (unchanged; the server checks it);
  - the cut-over run names who started it, when it finished, and whether it was inside its window;
  - the scope line says when the criteria were evaluated, and from what;
  - each export says what it holds, and its rows equal the page (spec and unit test).
- **Reviewer evidence for each gate:**
  - a manual criterion is met only with its evidence; an optional one is waived only with its reason; a mandatory one is never waived;
  - a step is completed only by its owner role or the programme manager, with what was done;
  - the decision is returned only with a reason, and only by the approver it waits for;
  - a module is signed only by its owner, after every script passed and no S1 or S2 is open.
- **Staged go/no-go:**
  - the readiness badge, the mandatory count and BR-01 are unchanged;
  - Go is offered only when every mandatory criterion is met; production only after an approved GO;
  - nothing generated, run or started is said as such, never as 0 / 0.
- **No accidental role or business change:**
  - the route's roles are unchanged (unit test and probe);
  - each action is offered only to the roles the server lets do it;
  - the exports' columns are unchanged.
- **Progress and recovery:**
  - evaluations, saves, runs and exports say they are working, then their outcome;
  - a send retried after a lost answer goes once;
  - a conflict (409) is said.

## Findings for the module owner (not changed here)

1. **The stored visual baselines of this route predate the CLS rounds.** `e2e/a0-visual.spec.js` keeps images of this route. The scope line, the export scope and the 44 px targets change the first screen, so the images need the reviewed update: `npm run test:visual:update` with `VISUAL_ROUTES_FILE` naming the route. That update is for the visual approval that this report leaves pending.
2. **`POST /tst/golive/evaluate` has no permission check of its own.** The service evaluates for any signed-in user of the company, flag or not. It only rewrites the automatic criteria from the records, and the page offers it to viewers of the route only. A guard on `golive.view` is for the module owner.
3. **The chart's "Failed or blocked" bar drills to Failed only.** The script filter takes one status, so the blocked scripts are not in the drill. Kept; a filter of both is for the module owner.
4. **The board on a phone opens on "Not met".** The manual criteria still open are in "Open", one pill away. Kept as the established behavior.

## Checks run

- `e2e/adm-p756.spec.js` (ctr config): **9/9**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **The release reviewer (ITADM):**
    - the scope line equal to the server; the evaluation's outcome;
    - the checklist's and the modules' CSV exports: outcome, and rows equal to the page;
    - the programme manager's criterion: no move, and the owner named;
    - a filter with no script, then Clear; a defect taken into triage;
    - the business check waits for the programme manager; no planning;
    - the running dry run's tile gives its window, with no dash.
  - **The programme manager (PCMGR):**
    - Met without evidence and a waiver without its reason, said on their fields; then waived;
    - a step's Failed checked, then Done; then production needs an approved GO;
    - the decision waiting: no new meeting;
    - the empty company: the meeting checked (attendees, minutes, Go's reason), then sent once although its answer was lost; "No scripts" and "No run".
  - **The UAT participant (AUD) and the CFO:**
    - a failure without what went wrong, said; then raised once although the answer was lost; no triage; no move;
    - the CFO's return, its reason checked, then returned;
    - SE and X-CLI refused, with no menu entry;
    - the empty company: "Nothing has been tested yet", no Generate; "No run has been made yet".
  - Each part also checks 44 px, no sideways overflow and no console errors.
- `tests/tst-p756-scope.test.js`: **pass**.
  - Access to the route and each role's actions (`can`) are unchanged.
  - Nothing generated: no module, run, decision or hypercare; the UAT export is empty.
  - A move by a role that is not the owner is 403; Met without evidence and a short waiver are 400; a mandatory waiver is 422; a stale version is 409.
  - A failure without its defect, or with a short title, is 400. One draft key raises one defect. The auditor may not triage (403).
  - The exports hold the page's rows.
  - Production without an approved GO is 422. A step completed by another role is 403, without what was done 400, and no longer waiting 409.
  - A meeting with one attendee or short minutes is 400. GO when not ready is 422. One draft key records one decision; a second waiting is 409.
  - Only the approver the decision waits for sees it. A return without a reason is refused; with one, the decision is returned.
- **Existing specs** on the result build (local config, desktop and phone): `tst-golive-readiness` (the board, UAT, the dry run and the decision), **2/2**.
  - `tst-a11y-sweep` was not run in this round. The probe checks the page with axe at three sizes (0 violations).
- **Unit tests:** tst-*, golive, integrations, man-manuals, ui-v3*, i18n*, client-route-permissions and design-literals, **95/95**.
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - design literals: no growth (no CSS changed);
  - `ui_v3_audit`: 756 pages;
  - isolation audit: 485 specs, 0 writes into company 1;
  - route check (5 333 routes), flag check (281 flags) and permission audit OK.
- ESLint clean; `tsc` clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for this route. The result screenshots (`result/`) follow the CLS report defaults. The baseline is in `baseline/`.

## Next dependency

None blocks this route. Finding 1 is for the visual approval; findings 2 and 3 are for the module owner. This closes the go-live consoles of W14 (P747–P756). Next: P757–P758, the shell's entry and the sign-in gate.
