# P731–P733 Report subscriptions, report usage and AI features

Three routes (parts 27 and 28), one reviewed diff:
- **P731** `/bi/subscriptions` (`ReportSubscriptions` in `bi/Subscriptions.jsx`, Form). Permission `proj.project.export`. Flag `ff.bi.p2701`. Acceptance roles:
  - the report owner, the project director (PD);
  - the scoped consumer, the project controls manager (PCMGR).
- **P732** `/bi/usage` (`ReportUsage` in `bi/Subscriptions.jsx`, Form). Permission `core.audit.view`. Flag `ff.bi.p2701`. Acceptance role: the auditor (AUD), the only role that holds the permission.
- **P733** `/ai/features` (`AiFeatures` in `ai/AiFeatures.jsx`, Report, migrated in part). Permission `ai.feature.view`. Flag `ff.ai.p2801`. Acceptance roles:
  - the permitted user, the system administrator (SYSADM);
  - the governance reviewers, the auditor (AUD: usage, log and export) and the director (DIR: usage, approval and the kill switch).

The pages reuse the parts of P716–P730:
- `useAct`, `FormErrors`, `check`, `summary` and `Scroll` of `bi/biParts.jsx`;
- the AI page has its own `useAiAct`: the same runner, with the `['ai']` queries refreshed;
- the 44 px layout of `masters.css` (its last rule now also names `.bi-sub` and `.ai-feat`).

The baseline is `af21520f` (main after P729–P730). The implementation is the commit that adds this report. No server code changed, and no role gains or loses access.

## The fixture

`e2e/bs-fixture.js` (`bsWorld`) builds one company per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Flags and gates:** `ff.bi.p2701`–`p2703`, `ff.bi.p2708` and `ff.ai.p2801`; the G1 and G2 gates.
- **Projects:** HWY (Highway package 7) in Setup and BLD (Depot building) in Execution, with HWY's material cost facts.
- **The report owner (PD):**
  - the saved builder report "Projects in setup" (code, project, lifecycle; state Setup);
  - the subscription "Weekly setup report" on that report (weekly, CSV, in-app).
- **The scoped consumer (PCMGR):** the subscription "Daily status" on Project Status (daily, XLSX, e-mail).
- **Scheduled runs of the owner's subscription:** today Ready, Failed and Skipped; 40 days ago Ready (outside 30 days, inside 90).
- **Four finished exports by the PD:** Project Status CSV ×2 and XLSX ×1, and the builder CSV ×1. These are the audit trail the usage page counts.
- **AI:**
  - a sandbox provider;
  - the variance narrative, prepared, evaluated and sent by the administrator, then approved by the director (live for PM and DIR); its evaluation adds three sandbox calls;
  - log rows with fixed costs:
    - today, an answered call (₹12.50) and a blocked one;
    - yesterday, an error;
    - 40 days ago, an answered call (₹8.00).
- **Synthetic responses in the spec:**
  - no data: an empty usage answer;
  - limited connectivity: an aborted request, then a retry.

The data is deterministic. The 30- and 90-day totals differ by exactly the 40-day-old call: 1 call and ₹8.00.

## Results (probe, baseline → result)

`e2e/p731-probe.spec.js` checked 34 role-and-route entries at each size. On both sides 22 open the page and 12 are refused, and the menus are the same.

| Size | Controls under 44 px | axe violations | Sideways overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280×800 | 92 → 44 (all 44 are the shell's Home and Add to favourites, two per page) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 36 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 30 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

| Probe entry | Baseline | Result |
|---|---|---|
| `subscriptions-empty` (Create with no name) | Browser bubble only | Focused summary, field message, nothing created |
| `subscriptions-duplicate` | *Something went wrong* and a correlation ID | Said at the name; what was typed is kept |
| `subscriptions-remove` | A browser `confirm()` (dismissed in the probe: nothing said) | Asks on the card: "Remove …? Future runs stop." |
| `usage` / `usage-90` | Lists only: no scope, no period dates, no totals | Scope and since-date line, total of exports and of runs; the period is kept in the address |
| `features-kill-empty` (Stop all AI, no reason) | Button disabled, nothing said | Focused summary: "Give a reason of at least 5 characters." |
| `features-usage` | Tiles; their links opened the log of every date | Scope line, a by-feature table with a total row equal to the tiles, links to the log of the same days |
| `features-log` | 50 rows, no count, no dates, export with no note | Shows "n of N calls", the dates, From/To filters, and a note on what the export holds |
| `features-provider-empty` | Browser bubble only | Summary of the 5 fields |
| Refusals (P731: PM, AUD, SE, X-CLI, SYSADM; P732: DIR, PD, SYSADM, PM; P733: PM, CFO, X-CLI) | 12 refused | 12 refused |

## Defects found at baseline and fixed

**P731 `/bi/subscriptions`**
- Words written in the code in English:
  - frequencies, channels, run and delivery statuses;
  - the two field hints;
  - "Next run …" and "Remove …?".
  
  They are now in the `bi` catalogue (en, hi).
- Validation was the browser's bubble only. There was no summary, and a duplicate name showed *Something went wrong*. Now:
  - the form has `noValidate`;
  - a summary takes the focus and links to each field;
  - the field is marked `aria-invalid`;
  - a 409 duplicate is said at the name, and a 404 (unavailable saved report) at the report.
- A stale edit (changed elsewhere) showed a generic error. It now offers **Reload subscriptions**.
- Removal used `window.confirm`. It now asks on the card, with Keep it and Yes, remove.
- Nothing said what was saved, paused or resumed. Each action now has a notice (`role=status`). The form shows what will be sent before it is saved (report, state, frequency, file, channel, 08:00 IST).
- There was no scope. The page now says a run exports with the subscriber's access at run time (only the projects they may see) into My Exports.
- Runs showed a raw status word. They now show a badge, and the 30-day line has a total.
- Controls were under 44 px: the Open My Exports link at every size.

**P732 `/bi/usage`**
- No scope or period dates. It now says "Whole company · the last N days, since …" and what it counts (finished exports from the audit trail; scheduled runs).
- There were no totals. It now shows total exports and total runs.
- Run statuses were English literals. They now come from the catalogue.
- "No data" read like any empty list. It now says it is no data, not a count of zero.
- The period was lost on reload. It is now kept in the address (`?days=90`).
- While a new period loads, an "Updating…" status is shown.

**P733 `/ai/features`**
- **Kill switch:** the reason was checked only by a disabled button. It now gets a summary and a field message, and a notice says what stopping or resuming does.
- **A version's form (roles, quota):**
  - it had only browser checks;
  - a server 400 or a stale 409 showed a generic error.
  
  Now there are field checks (roles are codes, whole numbers, a percentage from 1 to 100) and the server's field messages are mapped to the fields. A stale save offers **Reload the latest version** and keeps what was typed. The note under Send for approval says why it is disabled.
- **Reasons for switch off, amend and withdraw:** these also had disabled buttons only. They now get a summary and a field message.
- **Provider form:** browser checks only; a code already in use (409) or a connector mismatch was generic. Each is now said at its field. Provider and connector statuses are in words.
- **Usage:**
  - no scope or period dates;
  - the tiles linked to the log of every date;
  - no table to reconcile against.
  
  It now has a scope line (company, days, since). The by-feature table has a total row equal to the tiles. The tiles and features open the log from the first date of the period. A no-calls period is said as no data.
- **Log:**
  - no count;
  - no date filter, though the server takes one;
  - the export had no note on what it holds;
  - an export failure showed nothing.
  
  It now has "Showing n of N calls · whole company · dates (IST)" and From/To dates, with an end before the start said and nothing listed. The export notes its N calls without prompts or answers, and reports success or failure on the page. A missing log entry or version is now said instead of shown as an error.
- **Provenance:** the version shows how answers are handled. They are labelled AI-generated and logged; a person acts; AI never approves, posts, pays or deletes.
- **Controls under 44 px:**
  - chart summaries and buttons;
  - the log's date links;
  - the version links;
  - the connector link.

## Findings for the module owner (not changed here)

1. **Report usage counts only two reports.** `/bi/usage` counts exports of `bi.project_status` and `bi.project_status_builder` (the SQL names both). Governed-report exports and other BI exports are not counted, though the page is called "Report Usage". The page now says what it counts.
2. **Report usage has no project dimension.** The brief asks to reconcile by project, but the usage figures are company-wide audit counts. The server returns no project, so the page states the whole-company scope.
3. **AI usage and the log use different period starts.** AI usage takes a rolling period (now − N days), but the log filters by IST dates. The figure → log link starts at the first IST date of the period, so a call on that first day, before the exact hour, is in the log and not in the tile. The server could take an instant `from`.
4. **Run history is ordered by when a run was recorded** (row id), not by its scheduled time. The page now says so.
5. **Tabs without panels.** The AI page's tabs are `role=tab` buttons without `aria-controls` or tab panels. axe does not flag this, but a screen reader does not hear them as a tab set.
6. **Shell controls under 44 px.** On desktop, the shell's Home link and Add to favourites button are under 44 px (as in P729–P730).

## Checks run

- `e2e/bi-p731.spec.js` (ctr config): **9/9**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P731 (PD, PCMGR; PM and AUD refused):**
    - an untouched draft (focus, link, nothing created);
    - a duplicate name (values kept);
    - a valid submit (summary text, notice, card);
    - a stale edit (Reload);
    - resume (notice, accessible name and description);
    - inline removal (Keep it, Yes);
    - the history total;
    - the consumer sees only their own (no saved report offered, no runs);
    - 44 px and no overflow.
  - **P732 (AUD; DIR and PD refused):**
    - totals 4 and 3;
    - 90 days equal to the server (Ready 2, total 4);
    - the period survives a reload;
    - no data said as no data;
    - an aborted request, then a retry;
    - 44 px and no overflow.
  - **P733 (SYSADM, AUD, DIR; PM and CFO refused):**
    - the kill switch reason;
    - a version's field checks, a valid save, and a stale save with Reload;
    - the provider's 5 checks, and a duplicate code at the code field;
    - AUD's usage total row equal to `/ai/usage` for 30 and 90 days (the difference is 1 call and ₹8.00);
    - the Calls tile opens the log of the same days with the same count;
    - the CSV export holds as many calls as the list counts;
    - an end date before the start; a future range gives an empty list; Blocked only;
    - DIR has usage and the kill switch but no log; DIR stops AI (notice);
    - 44 px and no overflow.
- `tests/bi-p731-scope.test.js`: **pass**. It checks the server the pages rest on:
  - **Access:** each route's roles are unchanged.
  - **Subscriptions:**
    - the idempotent create gives one subscription;
    - a blank name is 400; a duplicate in any case is 409; a stale version is 409; a paused subscription has no next run;
    - the consumer sees no other person's subscription or saved report (404).
  - **Report usage:** only 7/30/90 days; nothing recorded means no rows; the 30- and 90-day counts.
  - **AI:**
    - the totals equal the sum of the features (calls, cost, tokens); the 40-day-old call counts in 90 days only;
    - the log's `from` and `to` bound it, and a bad date is 400;
    - the CSV export has the list's calls;
    - DIR cannot export the log.
- **Existing specs** (local config, desktop and phone): bi-reports, ai-features, ai-policy, ai-assistant, bi-control-tower and bi-execution, **12/12**.
- **Unit tests:** bi-*, ai-assistant, ai-docintel, ai-gateway, ai-pack63, ui-v3*, i18n* and client-route-permissions, **71/71**.
- **Ratchets:**
  - i18n coverage passes (Hindi 100 %; `ai` has its Telugu keys too);
  - hard-coded text: 785, no growth;
  - `ui_v3_audit --check` is up to date;
  - isolation audit: 467 specs, 0 writes into company 1.
- ESLint clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS form and report floorplan defaults.

## Next dependency

None blocks these routes. Findings 1–3 are for the BI and AI owners, findings 4–5 for the module owners, and finding 6 is the shell's.
