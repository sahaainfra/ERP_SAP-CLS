# P705–P708 Commissioning certificates, handovers, a handover and the client asset register

Four routes, one reviewed diff:
- **P705** is the certificates page of `close/Commissioning.jsx` (`Certificates`, part 26.01, flag `ff.close.p2601`, permission `tnc.view`).
- **P706–P708** are the three pages of `close/Handover.jsx` (part 26.02, flag `ff.close.p2602`, permission `ho.view`):
  - the handovers (`Handovers`, with the new handover form);
  - a handover (`Handover`, hidden from the menu, opened from the handovers);
  - the client asset register (`ClientAssets`).

All four reuse the parts of P685–P704:
- the finance form helpers (`FormErrors`, `check`) and the runner (`useGlRunner`);
- the shared page parts (`ID`, `dateOk`, `istToday`, `summary`);
- the server draft contract (`useDraft`, `DraftBanner`, `registerFormPage`);
- the shared `Pager` of `core/pages/ui.jsx`;
- the 44 px layout of `masters.css` (`fin-masters`, `close-tnc`).

What the closeout pages share now sits in a new `close/parts.jsx`:
- the grant check, the length check and the moving of a server message to its field (taken out of `Commissioning.jsx`);
- `useAct`: one action that refreshes the closeout queries after it worked;
- `useSign` and `SignFields`: the client's signature (who signed, the day and the signed copy), used by both the certificate and the handover. The copy is uploaded once and its id kept, so a refused signature does not upload it again.

`masters.css` gains the phone filter sheet of the client asset register (`close-ca`).

The baseline is `f689c00f` (P701–P704 on this branch). The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/ho-fixture.js` (`hoWorld`). It is one company with two projects:
- **Tower A** (project A, with a site) and **Pump house B** (project B).
- **Systems of Tower A**, made through the API by the QA/QC engineer. Each has a tag with a passed class A sheet and a requested MC certificate:
  - **FW-01** Fire water: its certificate approved, waiting for the client's signature;
  - **HV-01** Chilled water: its certificate issued, signed by the client on 20 November 2026;
  - **PS-01** Pump set: its certificate in approval.
- **Handovers**, made through the API by the project manager:
  - **Tower A** (whole project): a draft, its as-built item done with a file, the rest open (not ready); assets DG-01 and AHU-01;
  - **Podium** (an area of Tower A): issued on 20 November 2026;
  - **Pump house B** (whole project): every mandatory item done, then approved, so the client's signature is next; asset PMP-01.

The users, projects, files and status moves (the approvals the workflow would make) are rows put in the database. The systems, sheets, certificate requests, handovers, item records and assets go through the API.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/close/certificates` | P705 | `tnc.view` · `ff.close.p2601` | Form | PM, AUD, QCE, QCMGR, PD; DOC, X-CLI, SYSADM (denied) | Pass |
| `/close/handovers` | P706 | `ho.view` · `ff.close.p2602` | Form | PM, PD, DOC, AUD, QCE; X-CLI, SYSADM (denied) | Pass |
| `/close/handover` | P707 | `ho.view` · `ff.close.p2602` | Form (Migrated, partly) | PM, AUD, DOC, QCE; X-CLI (denied) | Pass |
| `/close/client-assets` | P708 | `ho.view` · `ff.close.p2602` | List report (Exception) | PM, PD, DOC, AUD, QCE; X-CLI, SYSADM (denied) | Pass |

The acceptance roles are the project handover owner and the client-side reader:
- **PM (handover owner)** holds every `ho.*` grant and is the only role that signs certificates (`tnc.certificate.sign`). It was used for the valid paths.
- **The client-side reader:** no client role holds `tnc.view` or `ho.view`. X-CLI was refused all four routes from the menu, the direct link and the API. The auditor (AUD, `ho.view` and `ho.export`, `tnc.view`) was used as the reader that holds the grant; QCE was used as a reader without the export. See finding 1.
- **DOC** (document controller) records handover items and assets but holds no `tnc.view`, so it is refused the certificates.

The brief's "check the menu and the direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`):
- The certificates, handovers and asset register are in the menu of the roles that hold their grant.
- The handover page is in no menu. It opens from the handovers (its parent action), from the asset register's handover links and from its direct link. Its **Handovers** action leads back with the handover's project.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the four routes they include:
- a certificate signature opened, sent empty and sent with a day after today;
- the new handover form opened, sent empty, sent as an area without its name and with 200 months, and sent as a second whole-project handover;
- a checklist item opened, done without its evidence and set aside without a reason; an asset tag already listed;
- the approved handover, its signature sent empty, the issued area handover, no handover chosen and a handover that does not exist;
- the register filtered to project B.

The baseline and the result both have 46 probe entries per size.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 99 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 30 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 30 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The counts are over every role and state the probe visits. At baseline the small controls were:
- the handover links of the list (18 px high, at every size);
- on desktop, the handover's Record, Done and Not applicable buttons (28 px) and a certificate's sign button.

| Outcome per size (desktop, tablet and phone alike) | Before | After |
|---|---|---|
| An invalid or refused submit shown as *Something went wrong* | 5 | 0 |
| An invalid submit with nothing said on the page (browser bubble only) | 5 | 0 |
| A page that never drew (no handover chosen) | 1 | 0 |

## Defects found at baseline and fixed

**P705, the certificates:**
- **The signature offered to every reader.** The auditor, the QA/QC team and the project director were offered **Record client signature**, and the server refused them (only the project manager holds `tnc.certificate.sign`). The action and its column now follow that grant, and readers are told who signs.
- **The signature form** had native `required` only and showed any refusal as an error card. It now uses the shared signature form:
  - the signatory (2 to 120 characters), the day (a date, not after today; the date field stops at today) and the signed copy (a PDF or an image) are checked;
  - the problems are said in a summary that takes the focus, with links to the fields, and at each field;
  - the upload and the signing are shown as they run, and a 409 (no longer approved) offers to reload;
  - a success is said, naming the certificate and its system.
- **No filters or scope.** Status and certificate filters are now in the address. The page says how many certificates it shows and how many wait for the client. An empty result is told apart from "no certificates yet" and offers **Clear filters**. Each system code opens its system.

**P706, the handovers:**
- **New handover offered to every reader.** The auditor, the QA/QC engineer and the project director were offered it, and the server refused them. It now follows `ho.manage` and says whether it is open (`aria-expanded`).
- **The new handover form** had native `required` only:
  - empty, an area with no name, and 200 months stopped with a browser bubble;
  - a second whole-project handover showed *Something went wrong*.

  The form now checks the project, the title (3 to 200), the area's name and the months (a whole number from 0 to 120) in a summary and at the fields. A second whole-project handover (409) is said at the scope. What was typed is kept. The form has a Cancel and is kept as a server draft (`close.new_handover`; My Drafts opens it with `?new=1`).
- **No filters or scope.** Project and status filters are now in the address. The page says how many handovers it shows, for which project and status, and the tiles count the handovers shown. An empty result offers **Clear filters**. A link opens the client asset register for the same project.

**P707, a handover:**
- **One form state for every checklist item.** A note or file typed for one item stayed when another was opened. Each item now opens its own form under the table (`aria-expanded`, `aria-controls`), started from that item.
- **No checks.** Done without evidence and Not applicable without a reason showed *Something went wrong*. The page now asks for what the server asks:
  - a file, except for the snag list;
  - an issued commissioning certificate for the commissioning item;
  - a reason of at least 5 characters for an item that does not apply.

  Each is said at the field and in the summary. The file is uploaded once for a retry.
- **A change by someone else was overwritten.** The page sent no version. It now sends the version it opened (`rowVersion`); the server's 409 is said with **Reload the checklist**.
- **Assets.** An empty asset and a tag already on the handover showed *Something went wrong*. The tag (1 to 60), the description (3 to 300), the other lengths and the warranty date are now checked. A tag already listed (409) is said at the tag, and what was typed is kept. A success is said. A link opens the register filtered to this handover.
- **The certificate and the signature:**
  - The request's refusal is said in a summary, and a success is said.
  - When the handover is not ready, the page says the request waits for the blockers listed above.
  - In approval, it says who approves.
  - Awaiting the client, readers are told who signs, and the project manager gets the shared signature form (as in P705).
- **The dossier index export** gave no sign of running and no error. It now:
  - states its scope (the handover's checklist items);
  - shows that it is running;
  - says when it is done;
  - puts a failure in a summary with its correlation id.
- **Read-only and locked states.** A reader is told who records what. A manager is told that the checklist and assets are fixed while the handover is in approval, awaiting the client or issued.
- **No handover chosen** drew a page the shell could not identify. **One that does not exist** (or is outside the reader's projects) showed *Something went wrong* with *Try again*. Both now say so, with the way back to the handovers.

**P708, the client asset register:**
- **The address was ignored.** `?projectId=` showed every asset. The register now asks the server for the project and the handover in the address. Changing the project drops a handover of another project.
- **No count, scope or pages.** The page now says:
  - how many assets match, for which project and handover;
  - which rows are shown.

  It pages 25 rows at a time with the shared pager, and the page is kept in the address (a page past the end shows the last). The server's 2,000-row limit is said when reached.
- **The export.** It was offered to every reader with no filters, and gave no sign of running. It is now offered only with `ho.export`, sends the same filters, and states its scope ("the N assets of these filters, every page"). It shows that it is running, says how many assets it exported, and puts a failure in a summary.
- **Records and Back.** Each handover number opens the handover. Back returns to the same filters and page. A filter change keeps the rows on screen until the server answers. This keeps an open filter sheet open; the same applies on the handovers and certificates pages, where it keeps a form being typed.
- **Phone.** The filters open in a sheet from the bottom ("Filters (on)" when any is set; "Show N assets" closes it). The table is a named region that the keyboard can scroll, and it keeps the shared table style's phone cards. An empty result offers **Clear filters**.

**Access.** These changes add no role grants and no business rule:
- The certificate signature now follows `tnc.certificate.sign`, the new handover `ho.manage` and the register export `ho.export`. All three are grants the roles already have.
- Every other control already followed the server's `can.*`.
- The rule that a page sends the version it opened is the server's own (`rowVersion`), now used.

Nothing else changed:
- no certificate, readiness, handover, checklist, asset, export or audit rule;
- no server code;
- the other closeout pages.

## Findings for the module owner (not changed here)

1. **No client role reads certificates or handovers.** The brief names a client-side reader, but X-CLI holds neither `tnc.view` nor `ho.view`, and there is no portal view of a handover or the register. The grant, or a portal page, is the owner's to decide. The auditor was used as the reader.
2. **Server actions with no page.**
   - Cancel a handover (`POST /handovers/:id/cancel`).
   - Add a checklist item (`POST /handovers/:id/items`).
   - The dossier view (`GET /handovers/:id/dossier`).
   - Remove a client asset (`DELETE /client-assets/:id`).
   - The asset's category, system, capacity and maintenance fields.

   None was added.
3. **Evidence by document revision.** The server accepts an issued document revision as an item's evidence (`docRevisionId`); the page offers a file (and a certificate for commissioning) only.
4. **The handover signature's effective day.** The server accepts an `effectiveOn` separate from the signing day; the page sends the signing day only.
5. **The register is not on ListReport.** The server returns up to 2,000 rows with no paging contract, sort or count. The page pages and counts that answer and says when the limit is reached. A list endpoint with the paging contract would let it move to ListReport. The UI audit keeps it as an Exception.
6. **Project-scoped grants and the development identity.** The browser's development identity has no user id, so a role held through a project assignment cannot be exercised in the browser tests. Project scope was checked on the service instead (`tests/close-p708-scope.test.js`).

## Checks run

| Check | Result |
|---|---|
| `e2e/close-p705.spec.js` (new), desktop, tablet and phone | 12 pass, 0 fail |
| `e2e/p705-probe.spec.js` before and after, desktop, tablet and phone | Pass (tables above) |
| `tests/close-p708-scope.test.js` (new) | Pass. A document controller scoped to project B sees B's handovers and assets only, in the register and in its export; a filter on A gives nothing, and A's handover is not found (404). The register's filters are the export's. A reader without `ho.export` is refused the export (403). A checklist item sent with the version opened before someone else recorded it is refused (409) and left unchanged. |
| Existing `close-commissioning` and `close-p701` (desktop, tablet, phone) | 21 pass, 0 fail |
| `close-*`, `portal-*` unit tests | 20 pass, 0 fail |
| `i18n-api`, `i18n-lint`, `i18n-words`, `tst-catalogue`, `ui-v3` unit tests | 23 pass, 0 fail |
| i18n coverage (Hindi equal to English, 34,911) and hard-coded text (785, no growth) ratchets | Pass |
| E2E isolation audit | 0 writes into company 1 (`hoWorld` counted as a world with its own company) |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Up to date: Form, Form, Form (Migrated, partly), List report (Exception), as the briefs give them |
| `npm run build`, scoped ESLint | Pass |

The spec covers, at each size:
- **Valid submit:**
  - a certificate signed and issued;
  - a new area handover made, opening as a draft;
  - checklist items done with a file and with the issued certificate, and set aside with a reason;
  - an asset added;
  - the approved handover signed and issued;
  - the dossier index and the register exported.
- **Untouched draft:** a new handover form focused but not typed in saves no draft. A typed one is saved, offered back after a reload, restored by Resume and removed once the handover is made.
- **Negative validation:**
  - an empty signature, and a day after today;
  - an empty handover, an area without its name, 200 months;
  - an item done without its evidence or certificate, and one set aside without a reason;
  - an empty asset.
- **Conflict and duplicate:**
  - a second whole-project handover (409, at the scope);
  - an asset tag already listed (409, at the tag);
  - a checklist item recorded by someone else while open (409, with Reload).
- **Restricted roles:**
  - The auditor is offered no signature, no new handover, no recording and no asset form, and is told who signs and who records. The server refuses its signature, handover and item record (403).
  - QCE gets neither the dossier nor the register export, and the server refuses it the export (403).
  - DOC and X-CLI are refused the certificates, and X-CLI the other three routes, from the menu and the direct link.
- **List:**
  - the project filter (on a phone from the sheet) reaches the server, the count and the export (the CSV holds PMP-01 and not DG-01);
  - opening a record and pressing Back keeps the filter;
  - 27 assets page as 25 + 2, with the page in the address and Back to page 1;
  - a page past the end shows the last;
  - an empty result offers Clear filters.
- **Address and keyboard:** the certificate and handover filters are kept in the address, and Back restores them. The summaries take the focus and their links move to the field.

Not covered: limited connectivity. The pages use the shared query client; the shared signature form shows its upload and signing steps and keeps what was typed after a failure.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js close-p705 --trace off
P705_OUT=audit-reports/p705-p708/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p705-probe --trace off
node --test tests/close-p708-scope.test.js
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for these routes. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - `close/parts.jsx` is new and is used by `Commissioning.jsx` and `Handover.jsx`.
  - The English and Hindi `close` catalogues gain the texts above (`ce.*`, `sign.*`, `ho.*`, `ca.*`).
  - `masters.css` gains the asset register's filter sheet (`close-ca`).
  - The close module registers `close.new_handover` for My Drafts.
  - The E2E isolation audit counts `hoWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
- **Not changed:** the server and the other closeout pages. No new capability was added (see the findings).
- **Next dependency:** P709 onwards. The findings above wait on the module owner:
  - a client view of handovers and certificates;
  - the server actions with no page;
  - a paged list endpoint for the register.
