# P741–P743 Bulk entry, migration cockpit and backup & DR

Three routes (parts 29.04–29.06), one reviewed diff:
- **P741** `/admin/bulk` (`BulkEntry` in `admin/BulkEntry.jsx`, Form). Permission `adm.bulk.use`. Flag `ff.admin.p2904`. Acceptance roles: the IT administrator (ITADM: publishes the template packs) and an independent maker-checker (HRMGR prepares a batch of designations; a second HR manager, the module approver, decides it; AUD sees every batch).
- **P742** `/admin/data-migration` (`MigrationCockpit` in `admin/Migration.jsx`, Overview). Permission `adm.migration.view`. Flag `ff.admin.p2905`. Acceptance roles: ITADM (plans the objects, asks for sign-off, plans the cut-over) and the independent checker of each object (its owner: HRMGR for designations, ACCMGR for the opening trial balance), with AUD read only.
- **P743** `/admin/backups` (`BackupDr` in `admin/Backups.jsx`, Form). Permission `adm.backup.view`. Flag `ff.admin.p2906`. Acceptance roles: ITADM (takes backups, runs tests, asks for a production restore) and the independent checker (a second ITADM, then DIR), with AUD read only.

The three pages use the shared `admin/adminParts.jsx` (from P737–P740). The 44 px layout of `masters.css` now also names `.adm-bk`, `.adm-mig` and `.adm-bkp`.

The baseline is `72e9dd88` (this branch after P737–P740, merged into main as `484d9dee` by PR #163). The implementation, spec, unit test and this report are commit `99bd3889`, on top of the merge (this SHA was added in the commit after it). No server code changed, and no role gains or loses access.

## The fixture

`e2e/ay-fixture.js` (`ayWorld`) builds one company per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Flags and gates:** `ff.admin.p2904`–`p2906`; the G1 and G2 gates. One user for each of 11 roles (SYSADM, ITADM, DIR, CFO, AUD, ACCMGR, HRMGR, FINEX, PM, SE and X-CLI), plus a second HRMGR and a second ITADM as the independent checkers.
- **Bulk entry:**
  - HRMGR's draft "Designations for the new region", with three rows: one correct, one with a bad code, one with a level out of range;
  - a second batch, "Designations of the depot", submitted and waiting for the second HR manager.
- **Migration:**
  - the designations object, planned by ITADM and owned by HRMGR, with two passed trial loads and a sign-off asked of the owner;
  - the opening trial balance, owned by ACCMGR, with one failed trial (the legacy codes are not mapped);
  - no cut-over.
- **Backup & DR:** one verified full backup, one restore test, and a production restore asked by ITADM and waiting for the second ITADM. Backups are installation-wide and only one production restore may be open across the platform, so the fixture closes an earlier run's open request first. The P743 test asks for its own restore again, because another size's world may have closed it.
- **Synthetic responses in the spec:**
  - **no data:** batches with status Imported; a kind of restore test with no test (a stubbed empty list);
  - **denied:** FINEX on bulk entry, SE on migration, PM and HRMGR on backups;
  - **limited connectivity:** an aborted row check, then **Check again** with the cell kept; an aborted monitor check, then dismissed and run;
  - **conflicting version or duplicate:** a save of a batch changed meanwhile (409), which offers **Reload**; a duplicate object code; a second production restore while one is open.

## Results (probe, baseline → result)

`e2e/p741-probe.spec.js` checked 55 role-and-route entries at each size. On both sides 46 open the page and 9 are refused, and each role's menu is the same (all 24 role-and-route menu signatures are identical).

| Size | Controls under 44 px | axe violations | Sideways overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280×800 | 26 → 4 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 24 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 24 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The 4 left on the desktop are the shell's breadcrumb Home link and "Add to favourites" button (outside these pages, the same at baseline).

The probe's sideways-overflow check did not catch one defect that the spec found at 768 px. Once the draft's rows were in error, the page was 135 px wider than the screen. The grid's visually hidden column labels and cell errors are absolutely positioned. The grid's scrolling frame was not their containing block, so they escaped its clipping. The frame is now `position: relative`.

| Probe entry | Baseline | Result |
|---|---|---|
| `bulk` (ITADM, HRMGR, SE, AUD, DIR, FINEX, X-CLI) | Cards with no scope; tabs without a panel | "n template pack(s) of this company · m you may import"; a tab set with a panel |
| `bulk-publish-empty` | Publish disabled until notes | Focused summary: "Say what changed in at least 5 characters." |
| pack download (spec) | Download without progress or outcome | "Saving…", then "Saved the … pack, version n, as a ZIP of Excel templates" (or `role=alert`) |
| `workspace-pick` / `workspace` / `workspace-save-empty` | Save disabled until a title | The column scope; on press, the title and "at least one row", linked to the title and the first cell |
| `workspace-draft` / `workspace-submit-empty` | Submit disabled; a check failure was silent | "Checking the rows…", then "3 rows · 2 with errors"; on submit, the reason and "2 row(s) still have errors", linked to the first bad cell; a lost check offers **Check again** |
| `batch-missing` | The template picker, as if no batch was asked | "That batch does not exist", with the way back to the batches |
| `batches` / `batches-all` / `batches-nodata` | No count; Cancel acted at once; a status with no batch was blank | "Showing n of N batch(es) · scope · status"; Cancel asks first (**Keep it** / **Cancel the batch**); "No batch is Imported" with **Show all batches** |
| `batches-approve` / `batches-return-empty` | Return and Reject disabled until a comment | The comment checked on press per batch; a 409 offers **Reload the batches** |
| `migration` (each role) | Tiles without definition or date | "Whole company · as of … (IST)"; each figure's definition; **Show the figures as a table** with the lanes; the owner's sign-offs first, and they open the first object |
| `migration-object` / `-signoff` / `-return-empty` | Return disabled; mapping and runs with no scope | The comment checked on press; "n load(s) of this object · m trial(s) passed"; the reconciliation table with a caption and ok/off said in words |
| `migration-run` / `-run-empty` | Run trial load disabled until a file | The extract (a header and one row), amounts in rupees and an as-of date not in the future, checked on press, with the extract kept |
| `migration-plan-empty` | Browser bubbles only | Code (format and already in the plan), name, sequence and owner |
| `migration-cutover-empty` | Browser bubbles only; Close acted at once | Name, freeze from, freeze to (after from) and rollback point; Close asks first, with the steps done |
| `migration-missing` | A generic error with a correlation ID | "There is no migration object NOPE-1" |
| `backups` (each role) | "A backup or DR check is failing" with no date or scope | "Whole installation · as of … · targets: RPO n min, RTO n min"; each job says it is running, then what it did or why it failed (**Dismiss**); viewers are told it is read only |
| `backups-list` / `-snapshots` / `tests` / `tests-drills` | Lists without a count; a filter with nothing was blank | "Showing n of N …"; "No … yet" with **Show all**; a test report says its outcome |
| `restores` / `-empty` / `-decide` / `-reject-empty` | Send and Reject disabled until filled | Backup, incident reference and what happened, checked on press; reject needs a comment; a 409 offers **Reload** |
| Refusals (P741: FINEX, X-CLI; P742: SE, PM, X-CLI; P743: HRMGR, PM, X-CLI; and the workspace for SE) | 9 refused | 9 refused, with `NoPermission` naming the page and the permission |

## Defects found at baseline and fixed

**P741 `/admin/bulk`**
- Save, Submit, Publish, Return and Reject were disabled until filled. Each form now has `noValidate` and a focused summary that links to the field or the first cell in error. What was typed is kept.
- The title and the reason were in separate forms, so a summary could not reach both. The workspace is now one form.
- A failed row check was swallowed. It now says "The rows could not be checked (no connection). What you typed is kept." and offers **Check again**. While it checks, it says "Checking the rows…".
- A batch changed elsewhere gave a generic error. A 409 now offers **Reload the batch**.
- A batch that does not exist silently showed the template picker. It is now said as missing.
- Cancel acted at once. It now asks first.
- The pack download had no progress or outcome.
- The tabs had no panel. The grid's Remove buttons and cells were 40 px; they are now 44 px.
- `NoPermission` was given a `message` prop it does not read. It now gets `what` and `permission`.
- The grid's hidden labels widened the page at 768 px (see above).

**P742 `/admin/data-migration`**
- The figures had no definition, scope or as-of time, and no exact values. Each figure now has its definition; the page has its scope and as-of time (IST); **Show the figures as a table** gives the exact values and the lanes, which add up to the objects. The owner's sign-offs come first, and they open the first such object.
- Run trial load, Return and the plan and cut-over forms were disabled or had browser bubbles only. Each is checked on press: the extract, amounts, as-of date, code (format and duplicate), name, sequence, owner, the freeze window and the rollback point.
- A missing object gave a generic error with a correlation ID. It now says "There is no migration object …".
- Closing the cut-over acted at once. It now asks first and says how many steps are done.
- The mapping workbook, template, run report and sign-off sheet had no outcome.
- The reconciliation said ok or off by colour only. It now says it in words, in a captioned table that scrolls in its frame.

**P743 `/admin/backups`**
- Backup now, Snapshot, Drill and Check now did not say they were running or what came back. A failure was silent. Each now has a busy label, then the result or why it failed, with **Dismiss**.
- The status had no as-of time or targets.
- **Restore request:** Send was disabled until filled. Backup, incident reference and what happened are checked on press. A second request while one is open is said, and the values are kept.
- **Decision:** Reject was disabled until a comment. The comment is checked on press, and a 409 offers **Reload**.
- **Lists:** no count, and a filter with nothing was blank. Each now has "Showing n of N", and an empty filter offers **Show all**.
- A test report had no outcome.
- Tabs had no panel, and `NoPermission` got the wrong prop.

## Invariants checked

- **Privileged approval of keys and configuration:** only ITADM (and SYSADM) publish a pack, take a backup, plan the migration or ask for a restore. A batch of approval-controlled data waits for the module approver, and the preparer may not decide it. An object waits for its owner's sign-off. A production restore waits for a second ITADM and then a director, and the maker may not approve their own.
- **Retry and de-duplication:** every write sends an idempotency key. A stale save is 409 and changes nothing. A second cut-over, a duplicate object code and a second open restore are refused. A lost row check or monitor check can be run again.
- **Staging restore drills:** a production restore needs a backup with a passed restore test in isolation (the unit test proves the server refuses one without). The drills and tests are listed with their measured RTO and RPO.
- **Scope-safe export:** the pack download and the reports go through the server routes the role may call; the auditor's "all batches" count equals the server's.
- **Progress and audit:** each job and download says it is running and then its outcome. The server's audit of each write is unchanged.
- **No sensitive data in logs:** a batch shows another user's sensitive cells masked, unchanged. The pages log nothing of the rows.

## Findings for the module owner (not changed here)

1. **One production restore across the installation, listed per company.** The server allows one open restore across the platform. The restore list shows only this company's requests. Another company's open request therefore refuses this company's request ("A production restore is already requested or approved") with no way to see whose it is.
2. **The backup status is installation-wide.** In the shared e2e database, another spec's state shows "A backup or DR check is failing" in every company. That is correct for an installation-wide status, but the page now says "Whole installation" so that it is not read as this company's.
3. **The test catalogue's requirement ratio is at its edge.** `tests/tst-catalogue.test.js` asks that more than 6 in 10 test names cite a requirement. Main stood at 0.6005. The new tests cite theirs (FR-01–FR-05, BR-01), giving 0.6008. The next untagged tests will turn it red.
4. **A Telugu key was already missing.** The `mig` namespace in `te` lacks `migration.glCodeAccountcode` (the mapping placeholder). It falls back to English.

## Checks run

- `e2e/adm-p741.spec.js` (ctr config): **9/9**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P741 (ITADM, HRMGR, the second HRMGR, AUD; FINEX refused):**
    - the pack scope, the publish check and a download's outcome;
    - an untouched save, said, with nothing made;
    - a submit without a reason while rows are in error;
    - a lost row check, then Check again with the cell kept;
    - a stale save, which keeps the title typed and reloads;
    - a missing batch;
    - a return without a comment, then with one;
    - a cancel asked first;
    - the Imported filter, with nothing in it;
    - the auditor's count, equal to the server's.
  - **P742 (ITADM, HRMGR, ACCMGR; SE refused):**
    - the as-of line;
    - the tiles and the table equal to the server, with the lanes adding up to the objects;
    - a duplicate code;
    - the cut-over checks: nothing given, then a freeze that ends before it starts; the cut-over planned, its close asked first and kept, then closed;
    - a missing object;
    - the owner's sign-off as the first figure, which opens the object;
    - a return without a comment, then a sign-off; the signed figure up by one;
    - a load's checks with the extract kept, and no run made.
  - **P743 (ITADM, the second ITADM, AUD; PM and HRMGR refused):**
    - the as-of line and the targets;
    - a lost monitor check, dismissed, then run;
    - a test report's outcome, and a kind with no test;
    - a reject without a comment, then with one;
    - an untouched request naming its three fields;
    - a valid request, then a duplicate refused with the values kept;
    - the auditor read only.
  - Each test also checks 44 px and no sideways overflow.
- `tests/admin-p741-scope.test.js`: **pass**. It checks the server the pages rest on:
  - **Access:** each route's roles are unchanged; only IT manages.
  - **Bulk:** an empty batch is 400 and makes nothing; rows in error cannot be submitted; a stale save is 409 and changes nothing; a short reason is refused; a submitted batch is locked; the preparer cannot decide; the checker returns it; Imported is an empty list; the auditor sees all.
  - **Migration:** a duplicate code is refused; a viewer cannot plan; the figures count the board; no cut-over is null, not zero; a freeze that ends before it starts is refused; a second cut-over is 409; a closed one cannot reopen.
  - **Backups:** the auditor cannot take a backup; a restore needs a passed test; a short reference is refused; a second open restore is 409; the maker cannot approve; the auditor cannot decide; the second ITADM rejects, and a new request is then allowed.
- **Existing specs** (local config, desktop and phone): admin-bulk, admin-migration, admin-migration-pack64 and admin-backups, **8/8**.
- **Unit tests:** ai-*, admin-*, ui-v3*, i18n*, client-route-permissions and tst-catalogue, **83/83**.
- **Ratchets:**
  - i18n coverage passes;
  - hard-coded text: 785, no growth;
  - `ui_v3_audit --check` is up to date;
  - isolation audit: 473 specs, 0 writes into company 1.
- ESLint clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS form and overview floorplan defaults.

## Next dependency

None blocks these routes. Findings 1–2 are for the platform (backup & DR) owner, finding 3 for the test-catalogue owner, and finding 4 for the Telugu translation.
