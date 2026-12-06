# UI v3 design and mobile-first standard

This is the standard that `UI_V3_PAGE_AUDIT.md` calls "standard §3": the page patterns, the phone and desktop rules, and the evidence a page needs. It applies to every page built or changed from part 166.2 onward. A page is not complete until it meets this standard on a 360 px phone **and** a 1280 px desktop.

It is ported from the first UI v3 layer (closed PR #8) and rewritten for the layer on `main` (part 166.2). #8's own look is left out, because main has its own: the navy band behind the title, the amber main action, and the light menu with a blue pill. #8's reference images (`reference/`, `ui-references/`) are not in the repository either, so D-664 stays open for them.

Most of the ERP is used **on phones by site teams**: site engineers, supervisors, storekeepers, HSE officers, QC engineers and foremen. That is why it is mobile-first.

---

## 1. The design layer (reuse it, never fork it)

| File | What it does |
| --- | --- |
| `src/shared/design/design-tokens.json` → `src/client/design-tokens.css` | Colour, type, spacing, radius, elevation and motion tokens, in light, dark and high-contrast themes and comfortable or compact density. The CSS is generated: edit the JSON, then run `npm run erp:tokens`. |
| `src/client/styles.css` | Base styles. Below 640 px every table reads as cards: each cell shows its `data-label` above the value. |
| `src/client/ui-v3.css` | The UI v3 page patterns. Structure applies always; the look applies under `:root[data-ui-v3]`, which the shell sets while `ff.ui.p16602` is on. |
| `src/client/text-size.css` + `platform/design/appearance.js` | The text size of this device (S, M, L or XL, set in the account menu). It scales the type tokens; M leaves them exactly as generated. |
| `src/client/platform/design/tableLabels.js` | Gives a table cell that has no `data-label` its column's header, so every value on a phone card is named. A label the page wrote is kept. |
| `platform/design/PageHeader.jsx` | The page's only `<h1>`, with subtitle, status, key facts and actions (lint rule `erp/page-header-required`). |
| `platform/design/Kpi.jsx` (`KpiRow`, `KpiTile`) | Key figures. Never put them in a form grid (lint rule `erp/kpi-in-form-grid`). |
| `platform/design/Card.jsx` (`Card`, `CardGrid`, `Section`) and `StatusBadge.jsx` | Cards, card grids, page sections, and status with a text label. |
| `platform/list/ListReport.jsx` | The list report: every list with a server list definition. |
| `platform/object/ObjectPage.jsx` | The object page: one record. |
| `platform/dashboard/*` | Overview pages built from widgets. |

**Rules**

1. Do not write page-level CSS for what the layer already styles. A new page-level class needs a reason, and its lengths and colours come from tokens: the design-literal ratchet (`tests/design-literals.test.js`) only lets their count go down.
2. Write no hard-coded colours (`erp/no-hardcoded-color`), no hard-coded text (`erp/no-hardcoded-text`) and no local date formats (`erp/no-local-date-format`).
3. Key figures go in `KpiRow` / `KpiTile`, never inside a form grid.
4. A table that must stay a table on a phone (a matrix, register, spreadsheet or Gantt) sets `data-no-cards`, so it scrolls in its own box.
5. Name the cells of a table with `data-label` where the header is long or needs translating. Otherwise `tableLabels.js` uses the header.

---

## 2. Page patterns (one per page; the brief names it)

### 2.1 List report (List, Worklist)

- A filter bar with search, filters and chips, plus **Clear filters**.
- The filters, sort and page are in the address, so a reload, a link or Back keeps them.
- Totals and a summary of the filters; export of what matches.
- The first column links to the record; status shows as a `StatusBadge`; numbers are right-aligned with Indian grouping.
- **Phone:** rows read as cards, the record as their title; the main action is reachable without scrolling.

### 2.2 Object page (Object)

- `PageHeader` with the record as title, a subtitle (type · project · party), key facts, status in colour with text, and the main actions.
- Tabs or sections: details, lines, attachments, approvals, history. The open tab is in the address.
- **Phone:** facts two per row; tabs scroll sideways with the active one in view.

### 2.3 Form or wizard (Form)

- Sections with short headings: two columns from 900 px, one on a phone. Required fields are marked.
- An error summary that links to each field, with errors also shown at the field.
- Entries are kept on any error. A draft is offered rather than used silently.
- One idempotency key per body, so sending again after a lost answer acts once.
- **Phone:** one field per row, 16 px inputs, `inputmode` for numbers, native date pickers; steps are numbered.

### 2.4 Overview page (Dashboard)

- A filter bar (project, period, company), then a card grid.
- Each card has a title, a subtitle (unit and period), one key figure with its trend, then a chart or short list, and **View all** to the list with the same filters.
- **Phone:** one column, key figures first, legends below charts.

### 2.5 Report (Report)

- Scope, dates, units and status said above the figures; filters with a summary.
- Totals that a screen reader can read; export; stale data said, with Try again.
- Date boundaries in India time; an empty result said.
- **Phone:** totals first, then rows as cards.

### 2.6 Board, configuration, portal

- **Board:** columns of cards; on a phone, a Move menu instead of dragging.
- **Configuration:** settings grouped in sections, each with a description. Changes go through the approval workflow where the part requires it.
- **Portal:** the same patterns with a simpler menu.

---

## 3. Phone rules (up to 767 px): acceptance checklist

| # | Rule | Checked by |
| --- | --- | --- |
| M-01 | Nothing scrolls the page sideways at 360 px. | `noOverflow` / `everySize` in each spec; `e2e/ui-v3.spec.js` T-03 |
| M-02 | Touch targets are at least 44 × 44 px. | `bigEnough` in `e2e/cls-page-helpers.js` |
| M-03 | Inputs are 16 px or larger, so phones do not zoom on focus (kept even at text size S); numeric fields use `inputmode`. | `text-size.css`; page review |
| M-04 | Tables read as cards with every value named, or are opted out with `data-no-cards` in a box that scrolls. | `e2e/ui-v3.spec.js` T-03; `e2e/text-size.spec.js` |
| M-05 | Key figures sit in a `KpiRow`, never in a form grid. | `erp/kpi-in-form-grid`; `e2e/ui-v3.spec.js` T-02 |
| M-06 | Tabs scroll sideways with the active one in view. | page review |
| M-07 | With larger text (125 % in the browser, or XL), no header, tile or button cuts its words off. | `e2e/ui-v3.spec.js` T-04; `e2e/text-size.spec.js` |
| M-08 | On a slow connection, skeletons show and the layout does not jump; field parts queue offline work. | page review; the offline specs of 166.3 |
| M-09 | Field roles reach their daily task in two taps or fewer from Home. | the field home (166.3) |
| M-10 | Dark and high-contrast themes keep the same structure. | `tests/design-tokens.test.js` (contrast); page review |

## 4. Desktop rules (1024 px and wider)

| # | Rule |
| --- | --- |
| D-01 | `PageHeader` on every page, and only one `<h1>`. |
| D-02 | Cards come from `Card` / `CardGrid`, with token radius, elevation and spacing. |
| D-03 | Key figures sit in a row of tiles, and a value never breaks inside a number. |
| D-04 | Tables have a header row, right-aligned numbers, and a sticky header on long lists. |
| D-05 | Numbers use Indian grouping (₹ 12,34,567.00), with lakh or crore in key-figure tiles. |
| D-06 | Status always shows a text label, never colour alone. |

## 5. Evidence in every completion report

1. Screenshots before and after, at 1280 × 800, 768 × 1024 and 360 × 740, for every page of the part (`audit-reports/<part>/`).
2. The phone checklist M-01…M-10 per page, with the spec line that proves each rule.
3. `npm run lint`, `npm run typecheck`, `npm test`, the part's e2e on both projects, and `e2e/ui-v3.spec.js` when the layer or the shell changes.
4. Visual approval recorded as pending until the owner gives it.
