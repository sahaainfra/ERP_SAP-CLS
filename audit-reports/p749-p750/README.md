# P749–P750 Page completion audit and test coverage

Two routes (parts 30.03–30.04, W14 / M-TST), one reviewed diff:
- **P749** `/admin/page-audit` (`PageAudit` in `tst/PageAudit.jsx`, Report). Permission `tst.page_audit.view`. Flag `ff.qa.p3003`. Acceptance roles:
  - the release reviewer (ITADM: runs the static scan, records manual audits, marks defects fixed, exports);
  - the UAT participant (AUD: reads and exports, may not scan or record);
  - the page's owner (HRMGR for an HR page), who decides a reschedule.
- **P750** `/admin/test-coverage` (`TestCoverage` in `tst/TestCoverage.jsx`, Report, with the sandbox tab). Permission `tst.catalogue.view`. Flag `ff.qa.p3004`. Acceptance roles:
  - the release reviewer (ITADM: syncs the catalogue, exports);
  - the UAT participant (AUD: reads and exports, may not sync);
  - the trainer (HRMGR), who also has the sandbox tab.

Both pages use the shared parts from P747–P748 (`SearchField`, `PillTabs` with a `prefix`, the `.tst-cls` 44 px layout in `ui-v3.css`). Two small changes to shared code:
- `post` in `tst/common.jsx` takes an optional idempotency key. Without one it makes a fresh key as before, so nothing else changes.
- The `.tst-cls` link rule adds `min-width: 44px`, for short link texts such as a part number ("01.06") or a page named "Clients". This also applies to the P747–P748 pages; their spec was run again (below).

The baseline is `a20dd3b4` (this branch after P747–P748). The implementation, spec, unit test and this report are commit `64c91b32`. The commit after it fills in that SHA and replaces the literal lengths the new CSS had brought (`44px`, `14rem`, `0.875rem` and a `599px` breakpoint) with tokens (`--erp-target-min`, `--erp-font-size-body`) or rem. The design-literal ratchet in CI had refused them.

**One server change:** the page audit's export was cut at 200 rows (`pages()` capped every page size at 200, and the export asked it for 100 000). The export now holds every page the list holds. No route, permission, field or file column changed, and no role gains or loses access.

## The fixture

`e2e/bb-fixture.js` (`bbWorld`) builds two companies per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Main company:**
  - `ff.qa.p3003` and `p3004`, and one user for each of SYSADM, ITADM, AUD, DIR, CFO, HRMGR, ACCMGR, PM, FINEX, SE and X-CLI;
  - IT has run the static scan of every page (756 pages in the inventory);
  - IT has recorded a manual audit, as the PM, of an HR page owned by HRMGR. Its first checklist point failed, with a note, and it has two open defects;
  - IT has asked to move the first defect to part 31.01, which waits for the page's owner;
  - IT has synchronised the test catalogue and recorded a CI run (`UNIT_API`, commit `abcdef1`) of two of its tests: one passed, one failed.
- **Empty company:** the same flags and users; no scan, no audit, no catalogue.
- **Synthetic responses in the spec:**
  - **no data:** the empty company, where nothing has been crawled or scanned and no test is catalogued;
  - **empty results:** the status Pass on the audit (no page passes before a crawl);
  - **denied:** FINEX on the audit; the director on coverage;
  - **limited connectivity:** a scan or a sync whose start is lost (the network drops), and a manual audit whose answer is lost after the server saved it;
  - **conflict:** a scan or a sync already running (409);
  - **missing:** `?code=` naming a page that is not in the inventory.

## Results (probe, baseline → result)

`e2e/p749-probe.spec.js` checked 42 role-and-route entries at each size. Each role's menu is the same at baseline and after. The same 10 entries are refused at both:
- the audit: FINEX, SE and X-CLI;
- coverage: DIR, CFO, ACCMGR, PM, FINEX, SE and X-CLI.

The only state that changed is the missing page: a generic error inside the page before, a "not in the inventory" panel after.

| Size | Controls under 44 px (all entries) | axe violations | Sideways overflow | Console errors | "Something went wrong" |
|---|---|---|---|---|---|
| Desktop 1280×800 | 847 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| Tablet 768×1024 | 765 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| Phone 360×740 | 737 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |

At baseline the small controls were:
- the part links of the coverage table, such as "01.06" (281 a size, about 18 px);
- the page links of the audit list (about 18 px);
- the chart's **View as table**, **CSV** and **PNG** (24–28 px);
- the gaps toggle and the panel's small buttons.

| Probe entry | Baseline | Result |
|---|---|---|
| `audit` (all roles that hold it) | The subtitle's page count only; no run named | "756 pages in the inventory, n business pages in the navigation · latest run PGA-… (Static scan)", and a count of what the list shows |
| `audit-fail` / `audit-nav` / `audit-none` | No count or filter summary | "n page(s) · Fail · Only pages of the navigation · "…"", with **Clear the parameters** |
| search (spec) | A search under 2 characters was silently ignored, and the search went only on Enter | A search form with a button; "Type at least 2 characters to search." under the field (`aria-invalid`); nothing changes |
| export (spec) | No progress or outcome. The file ignored the search, and stopped at 200 pages. | "Saving the file…", then "Saved n page(s) · "…" as CSV.". The rows equal the list, with the search, and the whole list (756 pages) |
| `audit-scan` / scan (spec) | A failure gave a generic error; a scan already running was not told apart | "Scanning the source of every page…", then the result. A lost start says why and that nothing changed. A scan already running (409) is said. |
| `panel-missing` | "Something went wrong" inside the page | "That page is not in the inventory", with **Back to every page** |
| `fix-open` / fix (spec) | A native "Please fill in this field" bubble | Checked on Save: a summary linked to the field ("Name the commit and the test that fixed it"). Then "Defect "…" is marked fixed." |
| `record-open` / record (spec) | Native bubbles one at a time. A failed save gave a generic error. If the screenshot failed, saving again recorded a second audit. | Checked on Save, with every message in a summary linked to its field: a failed point's note, a defect's title, a file that is not an image or is over 10 MB. What was typed is kept. One draft key means a save retried after a lost answer records one audit. If the photo fails, the form says the audit is saved and attaches only the photo again. |
| reschedule (spec, HRMGR) | Reject opened a browser `prompt()` | An inline form, "Why is the reschedule refused?", checked on Send. Then "The reschedule of defect 1 is refused; the defect stays open." |
| `empty` (ITADM, AUD on the empty company) | 756 "Not tested", nothing else | Also: "no crawl or scan has run yet, so no page is counted as passing" |
| `coverage` (ITADM, SYSADM, AUD, HRMGR) | No run, date or commit; the Fail tile read 0 with no run | "Results from run TRN-… (CI · UNIT_API), date, commit abcdef1". With no run, the Fail tile reads "No run" ("Nothing has run yet, so nothing has failed or passed"). The tabs control a panel and move by keyboard. |
| `coverage-part` / part (spec) | The part field accepted only a complete valid part: typing "3" was thrown away, so a part could not be typed | Typed freely and checked on **Show the part**: "Type the part like 30.04." under the field; **Every part** clears it |
| `coverage-fail` / export (spec) | No count, no outcome | "n test(s) · part 30.03 · Fail · "…"", with **Clear the parameters**. The page says what an export holds, then "Saved n test(s) · Fail as CSV." Its rows equal the list. |
| `coverage-gaps` | The toggle did not say whether it was on | `aria-pressed` |
| sync (spec) | A failure gave a generic error | "Reading every test of the repository…". A lost start says why and that nothing changed; a sync already running (409) is said. |
| `coverage-none` (AUD, ITADM on the empty company) | Both told to "Sync the catalogue", even the auditor, who cannot | IT is offered **Sync**. The auditor is told that no test is catalogued yet, "this is not zero coverage", and who syncs it. |
| `sandbox` (ITADM, HRMGR) | A failed reset, pack or generate gave a generic error | Said in words; a run already going (409) is told apart. The tab names its panel. |

## Defects found at baseline and fixed

**P749 `/admin/page-audit`**
- **The export stopped at 200 pages** (server), and the page did not pass the search to it. It now holds every page the list holds, with the same module, status, navigation and search (spec and unit test).
- A page code that is not in the inventory gave "Something went wrong". It is now said as missing, with the way back.
- A scan that could not start gave a generic error. A scan already running was not told apart.
- The export had no progress or outcome.
- The list had no count or filter summary, and a short search was silently ignored.
- The manual audit, mark fixed and reschedule forms used native bubbles, one at a time. They are now checked on Save, with a linked summary, and the values are kept.
- A save retried after a lost answer could record the audit twice. A failed screenshot made the next save record a second audit. One draft key now gives one audit, and only the photo is attached again.
- Rejecting a reschedule used a browser `prompt()`. It is now an inline form with a required reason.
- A company where nothing was crawled said only "Not tested". It now says that no run has counted any page as passing.
- 44 px: the list's page links, the chart's buttons, the panel's buttons.

**P750 `/admin/test-coverage`**
- The part field could not be typed into: each keystroke that was not yet a valid part was thrown away. It is now typed freely and checked when applied.
- The results had no provenance. The page now names the run, its source and suite, its date and its commit.
- With no run recorded, the Fail tile read 0. It now reads "No run".
- The export had no progress or outcome, and its scope was not said.
- A sync that failed, and a sync already running, gave a generic error. So did a sandbox run that failed.
- A short search was silently ignored. The list had no count or filter summary.
- An auditor with no catalogue was told to sync, which they cannot do.
- The gaps toggle did not say whether it was on. The tabs had no panel and no keyboard movement.
- 44 px: the part links (281 a size), the chart's buttons, the gaps toggle.

## Invariants checked

- **Exact commit and environment provenance:**
  - the coverage page names the run, source, suite, date and commit its results come from;
  - the audit names its latest crawl or scan;
  - each export says its scope and filters, and its rows equal the list (spec and unit test).
- **Reviewer evidence for each gate:**
  - a defect is marked fixed only with a commit and test named (checked before sending, as on the server);
  - a reschedule is refused only with a written reason;
  - a manual audit's failed point needs its note, and each defect a title;
  - the screenshot is an image of at most 10 MB.
- **Staged go/no-go:** the go-live verdict (blocked or clear) and the suite verdict (green or not) are unchanged. "No run" and "no catalogue" are said as no data, never as a pass or as zero.
- **No accidental role or business change:**
  - each route's roles are unchanged (unit test and probe);
  - only holders of the run, record and sync keys see Scan, Record, Mark fixed, Reschedule and Sync;
  - only the page's owner sees Approve and Reject;
  - the exports' columns are unchanged.
- **Progress and recovery:** scans, syncs, saves and exports say they are working, then their outcome. A lost start or a lost answer can be pressed again without doing the work twice.

## Findings for the module owner (not changed here)

1. **The stored visual baselines of these routes predate the CLS rounds.** `e2e/a0-visual.spec.js` keeps images of `/admin/page-audit`, `/admin/test-coverage` and the earlier rounds' routes. `/admin/page-audit` is compared by its frame only. The new scope lines, filter summaries and 44 px targets change the first screen, so the images need the reviewed update: `npm run test:visual:update` with `VISUAL_ROUTES_FILE` naming the routes. That update is for the visual approval that this report leaves pending.
2. **The panel lists static-scan audits next to manual ones.** After two scans, a page's panel shows two Static scan rows before the manual audits. The server keeps every scan; a "latest of each kind" view is for the go-live testing owner.
3. **Evidence is checked as an image only on the client.** The server accepts any file linked to the audit. The page now refuses a file that is not an image, or is over 10 MB, before uploading it.
4. **The sandbox reset still uses a two-step confirm in place** (kept). It already said what it does; it is not a pop-up.

## Checks run

- `e2e/adm-p749.spec.js` (ctr config): **6/6**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P749 (ITADM, HRMGR, AUD; FINEX refused):**
    - the scope line with the latest run, and the list's count, equal to the server;
    - a one-letter search said, with nothing changed; a search, its count and its CSV export (outcome, and rows equal to the list);
    - Pass with nothing, then Clear; the export of every page (more than 200 rows);
    - a scan whose start is lost; a scan already running (409); a scan to its end;
    - a page that is not in the inventory, then back;
    - Mark fixed checked, the summary's link moving to the field, then fixed;
    - a manual audit checked (3 fields), its answer lost after the server saved it, saved again as one audit;
    - the owner's refusal with its reason, and the defect open again;
    - the auditor without Scan or Record, with the export;
    - the empty company said as no run.
  - **P750 (ITADM, AUD, HRMGR; DIR refused):**
    - the provenance line (run, source, suite, commit) and the Fail tile equal to the server;
    - the tabs' panel and arrow keys;
    - a part that does not look like 30.04 said, with what was typed kept; a part applied and its count;
    - a one-letter search said;
    - Fail, its CSV export's outcome and rows; Clear;
    - the gaps toggle's pressed state;
    - a sync whose start is lost; a sync already running (409); a sync to its end;
    - the auditor without Sync, with the export;
    - no catalogue, for the auditor (not zero coverage) and for IT (Sync);
    - HRMGR's sandbox tab.
  - Each test also checks 44 px, no sideways overflow and no console errors.
- `tests/tst-p749-scope.test.js`: **pass**.
  - Access to both routes is unchanged; the auditor and the director may not scan, record or sync.
  - A page code that is not in the inventory is 404.
  - Nothing checked is "not tested" with no run, and go-live is blocked.
  - A manual audit sent twice with one draft key is one audit. A refused save is not kept, so the corrected draft saves with the same key. Evidence that is not a file of the audit is refused, and the audit stays.
  - The export holds every page of the list: unfiltered (more than 200) and with module, status, navigation and search.
  - No catalogue is no tests and no run. A malformed part is 400.
  - The latest run carries its source, suite and commit. The catalogue export's rows equal the list's for part, result, type and search.
  - Without the server change, the test fails on the 200-row export.
- **Existing and sibling specs**, on the build with the tokens:
  - ctr config: `adm-p744`, `adm-p747` and `adm-p749`, **21/21** at three sizes. The shared CSS touches all three rounds.
  - local config: `tst-golive`, `tst-qa` and `tst-device-matrix`, **5 passed, 1 skipped**. The device matrix runs once, by design.
  - `tst-a11y-sweep` (every page at 360 px) passed on the build before the tokens. The tokens keep the same sizes.
- **Unit tests:** tst-*, golive, integrations, ui-v3*, i18n* and client-route-permissions, **81/81**.
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - design literals (`tests/design-literals.test.js`): no growth, after the fix above;
  - `ui_v3_audit --check` is up to date;
  - isolation audit: 479 specs, 0 writes into company 1;
  - route check (5 333 routes) and flag check (281 flags) OK.
- ESLint clean; `tsc` clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS report floorplan defaults. The baseline is in `baseline/`.

## Next dependency

None blocks these routes. Finding 1 is for the visual approval; findings 2 and 3 are for the go-live testing owner. This closes the go-live testing consoles of the queue (P747–P750).
