# P145 GST Rates

The registered route is `/admin/master-data/common/gst-rates`, permission `mdm.record.view`, flag `ff.mdm.p0602`. The floorplan is Report. The source is `CommonMasterPage.jsx` (shared). A rate is changed by a proposal from a date (`mdm.tax.edit`): an accounts manager proposes it, and another accounts manager and then the CFO approve it. The master is dated, so **As of** applies.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p145-before-1280.png) | [After](p145-after-1280.png) |
| Tablet 768 × 1024 | [Before](p145-before-768.png) | [After](p145-after-768.png) |
| Phone 360 × 740 | [Before](p145-before-360.png) | [After](p145-after-360.png) |

The baseline is the page as it was before P144 (`e907b4bf`), captured as ACCMGR. Baseline findings:

- the Open buttons were 28 px and the import link 15 px;
- Export CSV was silently capped at 200 rows;
- filters were kept in memory, with no deep link;
- a refresh error replaced the register;
- retiring a row used the browser prompt.

P144 (#92) fixed those for every route. The after captures are from `e2e/common-master-pages.spec.js`.

## Hooks and services traced

- **`GET /mdm/common`:** the catalogue of the masters.
- **`GET /mdm/common/:m`** (`parseCommonList`):
  - parameters: `q`, `asOf`, `status` (current, all or pending), the master's filter key, `limit` up to 200 and `offset`;
  - returns `{rows, total, asOf, canEdit, approval, dated}`.
- **`GET /mdm/common/:m/:id`:** a row with its history and change requests.
- **Changes:**
  - `POST /mdm/common/:m` and `PUT /mdm/common/:m/:id` (proposal or direct, keyed);
  - `POST .../retire`.
- **Approval** of statutory proposals goes through the workflow inbox.

## Shared changes (`CommonMasterPage.jsx`, one reviewed diff for the 13 routes)

This builds on the P144 rework of the same page (merged in #92).

- **Second-register deep links:** the second register on a page (Districts, Exchange rates) now keeps its own filter, page and open row in the address. Its keys carry the master's code, for example `districts.filter=MH` or `exchange-rates.row=12`. The first register's keys are unchanged.
- **Choosing from a list:** a filter on a reference field (state of a district, currency of a rate) is chosen from a list of the master's rows. It used to be typed as a code.
- **Filter summary:** the totals list now has a **Filters** entry (search, the filter's label and value, the status shown), or "None".
- **"In force on":** shown only when the register shows rows in force, not for "Waiting for approval" or "All, with ended and replaced".
- **Failed read:** a read that fails after a filter change no longer empties the register. The last rows stay, with "Could not refresh for these filters; the rows below were fetched at … IST, before the change" and **Try again**. TanStack drops placeholder data on error, so P144 kept rows only when the same query was refetched.
- **Small fixes:**
  - the pager is left-aligned (the global `.pager span { flex: 1 }` spread it);
  - the export button says "Export 1 row" in the singular.
- **Unchanged:** rows, labels, effective dates, row identity (key and history), the approval route and the export's columns.

## Acceptance checks (`e2e/common-master-pages.spec.js`, "P145")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Desktop/tablet/phone, all rates | ACCMGR `p145-acc` | on | Rows equal the total; in-force date shown; Filters "None"; the CSV has total + 1 lines; no overflow, 44 px targets, zero axe issues | Pass |
| Negative validation | ACCMGR | on | Past date and short justification → summary focused; the cess value is kept | Pass |
| Proposal from IST + 5 days | ACCMGR | on | "Sent for approval"; the Waiting filter (`status=pending`) shows 1 row with no in-force date | Pass |
| Approval | ACCMGR `p145-acc2`, then CFO `p145-cfo` | on | Approved through the workflow inbox | Pass |
| Date boundary | ACCMGR | on | `asOf` = day before → GST28 cess 0% from 01-Jul-2017; `asOf` = the change day → cess 1% from that date | Pass |
| Menu entry and direct link | ACCMGR | on | Menu link present | Pass |

`e2e/common-masters.spec.js` and `e2e/common-masters-screenshots.spec.js` (every register page on a computer and a phone) pass.

## For the module owner

- **Server export:** the CSV is built on the page from pages of 200 rows. A server CSV per master would save the round trips for large masters.
- **EMP cannot open common masters:** the role has no `mdm.record.view`, although the source comment says everyone reads them. Role access was not changed.
