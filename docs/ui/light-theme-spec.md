LOOK: light, calm, white surfaces on a very light grey page, one blue for action, soft pastel tints for icons and KPI tiles, thin borders instead of shadows, rounded corners, big touch targets. Nothing heavy: no photos, no gradients over 2 stops, no video, no animation longer than 200 ms.
COLOURS (light theme): page #F7F9FC; surface #FFFFFF; sunken #F1F4F8; hover #F3F7FE; selected and brand tint #EAF2FE; border #E6EBF2; text primary #1E293B; text secondary #475569; text muted #64748B; brand #2F6FD6 (hover #245CB8, pressed #1D4FA3); brand text on tint #1F5FC4; on-brand text #FFFFFF; header and sidebar #FFFFFF with dark text #1F3A5F; success fg #17663B on #EFF9F3; warning fg #8A4B00 on #FFF9EA; error fg #A3241B on #FEF2F2; info fg #1D5BA6 on #F1F6FE.
ICON TINTS (tile background / icon colour): blue #F1F6FE / #3B7BE0; green #EFF9F3 / #2E9E63; amber #FFF9EA / #B7830D; purple #F6F2FE / #8059D9; pink #FEF2F5 / #D9567D; teal #EEF9FC / #1C98B8.
CHARTS: #5B95E8, #F5C962, #5DC28C, #EF7F7A, #F0A04B, #4CB3CF, #9B7BE3, #B8C3D1, in this fixed order; light slots get direct labels or a table view, as the chart rules already say.
TYPE: IBM Plex Sans, IBM Plex Sans Devanagari, Noto Sans Telugu, as now. Page title 22/700 desktop, 20/700 phone; card title 16/600; body 14/400; small 12.5/400; KPI value 22/700; numbers tabular.
SHAPE: card radius 16; control radius 10; pill 999; border 1 px; elevation only on menus, sheets and dialogs.
SIZE: controls 44 px high (48 px for the main action on phone); table rows 48 px; icon 20 px in lists and nav, 24 px in the bottom nav; page padding 24 / 16 / 12 (desktop / tablet / phone).
BREAKPOINTS: phone below 600; tablet 600 to 1199; desktop 1200 and up; wide 1600 and up. No other widths.
BUTTONS: primary = brand fill, white text, one per area (the main action). Secondary = brand tint fill, brand text (Approve, View report). Tertiary = white with border. Danger = #FEF2F2 fill, error text. Link = brand text.
HEADER: white, 64 px desktop and tablet, 56 px phone, bottom border. Left: logo tile (brand tint, brand icon), app name. Right: search, messages, bell with red count badge, help, avatar circle (brand tint, initials) with name and role on desktop. No skyline drawing.
SIDEBAR: white, 248 px on desktop, right border. Same 17 groups and order as the server sends. Group icon grey #475569, label 14.5. Active item: tint pill #EAF2FE, text #1F5FC4, 3 px brand bar on the left. Tablet: 76 px icon rail, label in a tooltip, the group opens as a flyout. Phone: drawer from the menu button or More.
ASSISTANT: desktop 1440 and up, a 320 px right panel, closable, remembered per device; below 1440 and on tablet, a header button opens it as a 360 px slide-over; phone, a round brand button bottom-right above the bottom nav opens it as a bottom sheet at 78% height. Bot icon on brand tint; user bubbles brand tint with dark text; assistant bubbles white with border; suggestion chips; input with mic and send.
PHONE BOTTOM NAV: Home, My Work, Scan (raised round brand button in the centre), Messages, More. 76 px, white, top border. Active item brand colour with a tint pill. Count badges in red.
KPI TILE: icon tint background, white 36 px icon tile with the tint's icon colour, label 13.5/500, value 22/700, sub line 12.5 muted; trend up green, trend down red.
CARD: white, border, radius 16, padding 16 (phone 14); head row = icon, title 16/600, right-side action link.
TABLE: header row on #F7F9FC, 12.5/600 secondary text; rows 48 px, no zebra, hover #F3F7FE; status as pills; on phone each row becomes a card with labels (as today).
FORM: label above field, 14/600; field 44 px, radius 10; focus ring 2 px brand; error text under the field in error colour; on phone, the main actions sit in a sticky bottom bar.
EMPTY AND LOADING: empty state = tint icon circle, one line title, one line help, one action button. Loading = grey skeleton blocks shaped like the content, no spinner on full pages.
LOGIN: see section LOGIN below (written by prompt 05).
SETTINGS: see section SETTINGS below (written by prompt 06).
SORT AND FILTER: see section SORT AND FILTER below (written by prompt 08, used by every list and table).
SPEED: first page view under 2.5 s on a mid-range phone on 4G in the perf run; search waits 300 ms after typing stops; no layout jump when data arrives (skeletons hold the space); lists over 200 rows on one page are paged or windowed; animations 200 ms or less and off when the device asks for reduced motion.
TOKEN NAMES (write these CSS variables, never the raw numbers): space --erp-space-2 = 4, -3 = 8, -4 = 12, -5 = 16, -6 = 20, -7 = 24, -8 = 32, -9 = 40, -10 = 48; radius --erp-radius-2xl = 16 for cards and --erp-radius-control = 10 for controls (both added in prompt 02), --erp-radius-pill for chips and pills; motion --erp-motion-duration-fast (120 ms, hover and press), --erp-motion-duration-base (200 ms, menus and sheets), easing --erp-motion-easing-standard; icons --erp-icon-size-sm 16 (inside chips and buttons), --erp-icon-size-md 20 (lists, nav, cards), --erp-icon-size-lg 24 (bottom nav, quick actions, empty states), stroke --erp-icon-stroke 1.75 (Icon.jsx snaps any other size to 16, 20 or 24); shadow --erp-elevation-2 for menus and popovers, --erp-elevation-3 for sheets and dialogs, none on cards.
TEXT FIT (phone and tablet; boxes keep their size whatever the text):
- Set sizes. KPI tile min-height 112 desktop, 104 tablet, 96 phone; tiles in one row are always the same height (CSS grid, align-items: stretch). Quick-action tile on phone 88 x 88: 40 px icon box with a 24 icon, label 2 lines. Card head row 44 high. List card on phone: title 1 line, sub line 1 line, meta row (date, status, amount) 1 line. Chips 36 high. Buttons 44 high (48 for the main action on phone). Bottom-nav item 76 high with a 1-line label. Sidebar and drawer rows 40 high (48 on phone) with a 1-line label. Table cells 1 line, except a column marked as long text, which shows 2.
- Long text is clamped, never allowed to grow the box. 1 line with an ellipsis: list-card titles, chips, buttons, tabs, nav labels, table cells, breadcrumbs, page titles on phone. 2 lines: KPI labels, quick-action labels, card titles, notification text, page titles on desktop. 3 lines: descriptions inside cards. Use the classes .t-clamp-1, .t-clamp-2 and .t-clamp-3 (overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 1, 2 or 3; overflow-wrap: anywhere) and give every flex or grid child that holds text min-width: 0.
- The full text is always one step away. The shared Truncate component sets the full text as title (mouse hover) and aria-label; on touch, a tap on text that is really cut opens a small popover with the whole text, closed by a tap outside or Escape. Text that is not cut gets none of this.
- Never cut a value the person acts on (amounts, quantities, dates, document numbers). Those stay whole: first drop one type size, then, for money, use the short Indian format that kpi-format.js already has (₹ 2.43 Cr), with the exact amount in the tooltip and for screen readers, as KpiTile does today.
- Short labels: below 600 px use a short i18n form where one exists (key ending .short). Add .short keys in en, hi and te for bottom-nav labels, tabs and KPI labels longer than 18 characters in English.
- Icons sit in a fixed square box that never shrinks (flex: 0 0 auto), centred: 36 px box with a 20 icon in cards and KPI tiles, 40 px box with a 24 icon in phone quick actions, 32 px box with a 20 icon in list rows, plain 16 icon inside chips and buttons. One colour, from the icon registry.
- Numbers use tabular figures, are right-aligned in tables and never wrap.
- Test text (real labels from the repo): "Attendance and DPR headcount by contractor", "Generate Activities from Template", "Vendor Ledger & Payables Reports", the Hindi "ठेकेदारवार उपस्थिति और DPR श्रमिक संख्या", the longest Telugu label on the page, a 24-character document number, and the amount 12,34,56,789.00. At 360, 600, 820 and 1024 px wide every box keeps its size and nothing spills out.
CALM STYLE (a light touch of a quiet, simple style; use it only where it fits: home dashboards, Settings, Login, the assistant, cards, empty states and charts. Dense tables and data-entry forms keep their compact layout):
- More white space: 24 px between cards on desktop, 16 on phone; 16 to 20 px inside cards; one idea per card.
- Plain sentence-case headings and short labels; no ALL CAPS, no exclamation marks.
- One accent per card: the brand blue or one icon tint, never several bright colours in one box.
- Simple line icons only: stroke 1.75, one colour, in a soft tint circle or rounded square.
- Quiet charts: thin 1 px light horizontal grid lines only, no chart border or 3D, bar tops rounded 4 px, lines 2 px with a dot only on the last point, legend as small dots under the chart, exact values in the tooltip and the table view, at most 6 series.
- Hierarchy by colour, not weight: titles in text primary, body in text secondary, meta in text muted.
- Do not copy any other product's logo, colours, fonts, illustrations or wording.
POLISH (premium feel, all light; CSS only unless stated):
- Hover and press: background tint changes in 120 ms; buttons press to 98% scale; rows in tables never move on hover.
- Menus, popovers and sheets: fade plus 8 px slide in 200 ms; none when reduced motion is on.
- Focus: 2 px brand ring with 2 px offset on every control, for keyboard focus only (:focus-visible).
- Skeletons shaped like the content they replace; nothing jumps when data arrives.
- Long tables: sticky header row; wide tables on tablet keep the first column sticky.
- Toast after a save: bottom centre above the bottom nav on phone, bottom right on desktop, 4 seconds, with Undo only where the page already supports undo.
- Home greeting by time of day with today's date ("Good morning, <first name>"), from data the page already has.
- Desktop search box shows the command palette shortcut (Ctrl K) as a small hint.
- Every empty state offers one useful action; every icon-only button has a label.
- Dates through the existing date formatter; amounts right-aligned with tabular figures.
- Accessibility AA: text contrast 4.5:1, meaningful icons and borders 3:1.
ACCEPTANCE (every prompt checks these before it commits): no hex colours outside design-tokens.json; only the widths 600, 1200 and 1600; no sideways scroll at 360 px; no box in a row changes height between English, Hindi and Telugu; no text spills out of its box; touch targets at least 44 px; all checks and e2e specs pass; speed not worse than the baseline in NOTES-ui.md.

LOGIN
- At 1200 px and wider use a 45% brand-tint panel and a 55% page-colour area with a centred 420 px card. The panel has the logo tile, CLS Construction ERP at 28/700 in header ink, a muted line and three tinted icons for projects and sites, finance and billing, safety and HR.
- From 600 to 1199 px centre the logo and name above a 440 px card. Below 600 px use a short brand name and a borderless full-width form with 20 px gutters. Keep content scrollable on short screens.
- Use the theme surface, 1 px border, 16 px corners and 32 px padding (24 on tablet). Place the available languages in a segmented pill at top right. Use one 24/700 title and muted guidance. Use theme tokens in light, dark and high contrast.
- Place 14/600 labels above 48 px fields with 10 px corners and a 2 px brand focus ring. Show user and lock icons and a 44 px password visibility toggle. Place remember-device and recovery together, then the full-width 48 px primary action. Show the CAPTCHA question with its field.
- Focus the error alert above the form, with an alert icon and soft error colours. Associate inline errors with inputs. Use info colours for signed-out and informational notices.
- Centre and space the MFA code and 4–8 digit PIN. Use numeric keyboards for digits. Place available alternative methods in soft chips below the code and Back beside Verify. Number the three setup steps and frame the 200 px QR code. Show backup codes in two columns of sunken chips with tabular digits and a saved-codes confirmation.
- Use the same card for recovery, reset and mandatory changes. Show the existing minimum length below new passwords. Preserve each step’s actions, links, submission and autofill behaviour.

SETTINGS
- Use the standard phone header with Back, Settings, search and help. Highlight More in bottom navigation. Centre the content in a 720 px column on larger screens.
- Show initials on brand tint, name at 18/700, role and current project, then a divider and View my profile.
- Group 64 px rows in surface cards under small muted uppercase headings. Use 38 px tinted icon tiles, 15.5/600 labels and muted chevrons.
- Appearance includes language and start-page style pickers (sheet on phone, popover elsewhere), Light / Dark / High contrast, four text-size samples and Comfortable / Compact. Highlight selections with brand tint and border. Keep the existing preference save and conflict handling.
- On phone, tap the Text size heading or long-press a tile for a sheet with handle, device-only guidance, live preview, four 58 px radio rows and Done.
- This phone (This device on larger screens) includes notification status, toggle, test alert and applicable installation guidance, Auto / On / Off low data mode with slow-network guidance, and the start page picker.
- Account and security links to the existing eligible password, session, elevation and access review pages. End with a full-width soft red sign-out action.

## SORT AND FILTER
- Title row: list title 18/700 with the result count beside it in muted text ("Purchase orders 124"); the primary New button on the right.
- Toolbar (desktop and tablet), one row, 44 px controls: search box on the left (search icon, placeholder "Search purchase orders", clear x button, grows to fill), then buttons with icon and label: Sort, Filters (with a count badge when filters are on), Views, Columns, and a More menu for Export and Group by. On tablet, Columns and Views also move into More if the row is too narrow.
- Phone toolbar: search box full width; under it three equal 44 px buttons: Sort, Filters (count badge), Views; Export and Group by in the More menu in the page header. Columns is hidden on phone because rows show as cards.
- Sort: header click still sorts on desktop and tablet (keep aria-sort and nextSort), with a clear arrow icon (up, down, or a faint up-down on sortable columns that are not sorted). The Sort button opens a menu (desktop and tablet) or a bottom sheet (phone) listing every sortable column with two plain choices that fit its type: text A to Z / Z to A; date Oldest first / Newest first; number and money Low to high / High to low; status in its own order. The current choice has a tick. "Default order" sits at the top. The sorted column header text uses the brand colour.
- Quick filters: a chip row under the toolbar: status chips (from the status column, as today), Mine, and a Date chip that opens presets (Today, Yesterday, This week, This month, Last month, This financial year, Custom range with from and to fields). Chips are 36 px high with a 44 px touch area, soft grey when off and brand tint with a tick when on. On phone the row scrolls sideways and does not wrap.
- Filters panel: desktop and tablet a 380 px panel from the right; phone a bottom sheet at 90% height with a drag handle (the existing lr-sheet, same focus trap and Escape). Inside, one section per filterable column, the 6 most useful first and "Show all fields" for the rest. Each section uses a control that fits the type: text, a contains field; options and status, a checkbox list (with a small search box when there are more than 8 options); date, the presets plus from and to fields; number and money, min and max fields; yes/no, Any / Yes / No. "More conditions" opens the existing operator builder for the rare cases. A sticky footer holds "Clear all" and a primary "Apply". Panel changes apply together on Apply, so the server is asked once; quick chips apply at once.
- Active filters: a row of removable chips ("Status: Approved x", "Date: This month x", "Sorted: Date, newest first x") with "Clear all" at the end. These are the existing describeFilters words.
- Views: a menu with My views and Shared views, a tick on the current one, "Save current view" and "Manage views". Same save and share rules as today.
- Search: waits 300 ms after the person stops typing before asking the server; Enter searches at once; the old rows stay on screen while new ones load (placeholderData, as today) with a thin progress line at the top of the list, never a full-page spinner.
- No results: the shared EmptyState with "No results for these filters" and a "Clear filters" button.
- Everything works by keyboard: menus use arrow keys, Escape closes, focus returns to the button that opened it; screen readers hear the result count change.

### How to add sort and filter to a table

**Check the server route first.** Use local controls only when the browser has the complete dataset. If a request sends `page`, `pageSize`, `limit` or `offset`, check which collection is paged. Use only the endpoint's existing `sort` or `q` support for that collection. Keep unsupported controls off and record the table under **Tables that need server sort** in NOTES-ui.md. Sorting a single server page misrepresents the order of the whole list.

For a complete collection, import the default `PlainTable` from `platform/list/TableTools.jsx`. Keep rows and columns stable with `useMemo` when deriving them. Supply raw numbers, amounts and dates. Use `value: row => …` for nested fields, `order` and `labels` for status codes, and `sortable: false` or `filterable: false` where needed. Keep the existing cells, row keys and actions.

```jsx
const columns = useMemo(() => [
  { key: 'name', label: t('name') },
  { key: 'cost', label: t('cost'), type: 'money' },
  { key: 'paid', label: t('paid'), type: 'yes/no' },
], [t]);
return <PlainTable title={t('orders')} rows={orders} columns={columns}>
  {row => <tr key={row.id}>
    <td>{row.name}</td><td>{money(row.cost)}</td><td>{t(row.paid ? 'yes' : 'no')}</td>
  </tr>}
</PlainTable>;
```

For custom markup, pass `useTableControls(rows, columns)` to `TableTools` and `SortableTh` as `controls`. Put the table and its scroll container inside TableTools and render `controls.rows`. Local search waits 200 ms, or runs immediately on Enter. Up to 12 distinct statuses get quick chips. Above 300 source rows, show 100 matches at a time after sorting and filtering. Keep the existing phone card labels. Saved views, column settings and exports remain with the pages that support them.
