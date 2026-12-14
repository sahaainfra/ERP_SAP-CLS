# P764–P766 The Pages a Vendor or Partner Opens From Outside

Three routes, all drawn before any sign-in to the application:
- **P764** `/vendor-quote?token=…`: `VendorQuotePage` (`src/client/modules/proc/VendorQuotePage.jsx`, W07 / M-PROC). The vendor's own link to an issued RFQ. The link is the proof.
- **P765** `/vendor-po?token=…`: `VendorPoPage` (`src/client/modules/proc/VendorPoPage.jsx`, W07 / M-PROC). The vendor's own link to an approved purchase order, with its milestones. The link is the proof.
- **P766** `/portal`: `Portal` (`src/client/modules/portal/Portal.jsx`, W12 / M-PORTAL), started by `main.jsx:61`. The partner signs in with a password and an authenticator code. The session lives only in the page.

`App.jsx:301–302` sends the two vendor addresses to their pages. `main.jsx` takes `#invite=<token>` off the address bar (`replaceState`) before the portal draws. None of this changed.

## What the pages call

| Page | Request | Notes |
|---|---|---|
| Quotation | `GET /api/v1/proc/vendor-quote/:token` | 410 for an expired, used or closed link; 404 for an unknown one. Rate-limited to 30 a minute per address (`vq-look`) |
| | `POST …/:token/submit` | 10 a minute (`vq-submit`); the link stops working once used |
| | `POST …/:token/decline`, `POST …/:token/clarify` | |
| Order | `GET /api/v1/proc/vendor-po/:token` | 410 for an expired link or an order no longer APPROVED or CLOSED. 30 a minute (`vp-look`) |
| | `POST …/:token/acknowledge`, `POST …/:token/dispatch` | A dispatch is refused for a CLOSED order |
| | `GET …/:token/milestones`, `POST …/:token/milestones/:id` | Only with an approved expediting plan (`ff.proc.p1507`) |
| Portal | `POST /api/v1/portal/session`, `GET /portal/profile`, `DELETE /portal/session` | Bearer token held in React state only |
| | `POST /portal/invitation`, `POST /portal/activation` | The invitation token, then password, code and terms version |
| | `GET /portal/messages`, `POST /portal/messages/:id/read`, `GET /portal/documents`, `GET …/ticket`, `GET …/content` | Scoped downloads: a one-time ticket in `X-Portal-Download` |
| | `POST /portal/profile/requests` | `Idempotency-Key`: one key per distinct request, kept for a retry |

Neither the server nor the API clients (`proc/api.js`, `platform/api/client.js`) changed. The request bodies are the same as before (unit test).

## Roles, flags and data

- **Buyer (`PROCIC`):** makes and issues the RFQ and the order, and resends the order link.
- **Procurement manager (`PROCMGR`):** approves, and invites the portal user (`portal.account.invite`).
- **Other approvers:** `PM`, `COMMGR` and `PD` approve wherever the workflow asks them.
- **Vendor:** holds the link and has no role.
- **Partner member:** holds a portal account (password plus authenticator).
- **Portal administrator (`SYSADM`):** lists accounts, revokes them and sends notices (`/admin/portal-users`).
- **Flags:** `ff.proc.p1503` (quotation link), `ff.proc.p1505` (order link), `ff.proc.p1507` (milestones), `ff.portal.p2501`, `ff.portal.p2502`. The portal also needs the HR gates G1 and G2 PASSED for the company.

`e2e/p764-fixture.js` works through the real API on the development-header server (port 3100), with one company per size made with `company()`. `vendorCompany()` makes:
- a project with a site;
- cement (bag) and steel (kg);
- three vendors (Ambuja Traders, Birla Dealers, Core Suppliers) with GSTINs and contacts;
- an approved requisition;
- the people above.

The other helpers:
- `rfq()`: makes and issues an RFQ and returns each vendor's link.
- `order()`: makes a direct order, submits it and has every approver decide until it is APPROVED, then resends it for the link. With `plan` it also adds an expediting plan.
- `invite()` and `activate()`: invite a new contact and set up the account through the API. The activation uses the step before the current one, so a later sign-in can use the current step.

Only what the API cannot do is set in the run's throw-away database:
- the master data (as `e2e/w06-pages-seed.js` does);
- the portal's flags and gates (as `e2e/portal-p2501.spec.js` does);
- an expired link, a closed or cancelled order, an ended session, an expired invitation.

Simulated conditions:
- **lost connection:** the request aborted;
- **slow:** the answer delayed 1.5–2.5 s.

## Results (probe, baseline → result)

`e2e/p764-probe.spec.js` covers 72 entries per size: 22 for the quotation, 22 for the order, 28 for the portal (12 before sign-in, 16 signed in).

| Size | Page | Focus somewhere after the step | Distinct tab titles | Raw browser or wrong message | Browser bubbles | Controls under 44 px | axe | Sideways overflow | Console errors |
|---|---|---|---|---|---|---|---|---|---|
| Desktop 1280×800 | Quotation | 4 → 11 | 1 → 5 | 4 → 0 | 0 → 0 | 13 → 13 (one checkbox) | 0 → 0 | 0 → 0 | 0 → 0 |
| | Order | 2 → 10 | 1 → 19 | 5 → 0 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| | Portal | 6 → 24 | 2 → 10 | 0 → 0 | 10 → 1 | 29 → 29 (checkboxes) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | Quotation | 4 → 11 | 1 → 5 | 4 → 0 | 0 → 0 | 13 → 13 | 0 → 0 | 0 → 0 | 0 → 0 |
| | Order | 2 → 10 | 1 → 19 | 5 → 0 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| | Portal | 6 → 24 | 2 → 10 | 0 → 0 | 10 → 1 | 29 → 29 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | Quotation | 4 → 11 | 1 → 5 | 4 → 0 | 0 → 0 | 13 → 13 | 0 → 0 | 0 → 0 | 0 → 0 |
| | Order | 2 → 10 | 1 → 19 | 5 → 0 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| | Portal | 6 → 24 | 2 → 10 | 0 → 0 | 10 → 1 | 29 → 29 | 0 → 0 | 0 → 0 | 0 → 0 |

How the columns are counted:
- **Focus somewhere:** the active element is not the page body after the entry's step. Entries that only open a page leave the focus at the start on purpose, so the quotation's 11 and the order's 10 are the entries with an action. In the portal, every screen change moves the focus to its heading.
- **Distinct tab titles:** the order's title carries its number, so 19 distinct titles cover 4 kinds: the order, "Link cannot be used", "Could not reach the server" and the default while loading.
- **Raw or wrong message:**
  - the browser's "Failed to fetch";
  - "Sign in first: no user identity was supplied.", which a link without its token got, because the request went to a signed-in route.
- **Browser bubbles:** fields with a native validation message.
  - The order's 1 is the over-quantity entry: the quantity box keeps its `max`, but the form is `noValidate` and the page's own message is shown.
  - The portal's 1 is `pt-register`: `VendorRegistration`, not changed in this round (finding 4).
- **Controls under 44 px:** only checkboxes, each inside a label row of at least 44 px that takes the click:
  - the quotation's "My rates include GST": 13 → 20 px;
  - the portal's "Large text" and terms boxes: not changed (finding 5).

### The quotation (P764)

| Probe entry | Baseline | Result |
|---|---|---|
| `q-fresh`, `q-refresh` | Tab "Send your quotation" in every state | "Send your quotation - ERP"; inputs 44 px, buttons 48 px; GST checkbox 20 px in a 44 px row |
| `q-missing` | "Sign in first: no user identity was supplied." (the empty token went to a signed-in route) | "This link is not complete. Open it again from the message the buyer sent you, or copy the whole link." Nothing is sent |
| `q-bad`, `-expired`, `-closed`, `-used` | The server's sentence alone | The same sentence, plus "If you still want to quote, ask the buyer who sent you this request for a new link."; tab "Link cannot be used - ERP" |
| `q-unreachable` | "Failed to fetch" | "Could not reach the server, so the request could not be opened. The link may still be good …" with **Try again**; tab "Could not reach the server - ERP" |
| `q-submit-empty` | The server's "Some fields are invalid … Quote at least one line" | "Give a rate for at least one line." under the first rate, which is marked and focused. Nothing is sent |
| `q-submit-invalid` | "The validity ends before the quotation date" / "Correct the highlighted fields", not tied to a field | "The quotation must be valid until today or later." under the date, which is focused. Nothing is sent |
| `q-submit-busy` | **Send** disabled; the focus lost | **Sending…** (`aria-busy`), the focus kept; a second press sends nothing (spec) |
| `q-submit-done`, `q-partial` | The thanks, the focus lost | The "Thank you" heading focused; tab "Quotation sent - ERP"; the reference and version |
| `q-submit-offline` | "Failed to fetch" | "Could not reach the server, so nothing was sent. Your entries are kept …", focused; entries kept |
| `q-decline`, `q-decline-cancel` | `window.prompt` | Asked on the page: a reason box (focused), **Send my answer** or **Keep the quotation open** (which returns the focus to **I will not quote**). Tab "Answer sent - ERP" |
| `q-ask-short` | Nothing happened, and nothing was said | "Write a question of at least 5 characters.", tied to the question box and focused |
| `q-ask`, `q-ask-offline` | The receipt, the focus left on the button; "Failed to fetch" | The receipt focused; "Could not reach the server, so the question was not sent …" by the box |
| `q-clarified`, `q-revising`, `q-back` | Answers shown; "You have quoted before" shown | Unchanged |

### The order (P765)

| Probe entry | Baseline | Result |
|---|---|---|
| `p-fresh`, `p-refresh` | Tab "Your purchase order" | "PO/000001 - Your purchase order - ERP"; the lines table has column and row headers and a caption |
| `p-missing` | "Sign in first: no user identity was supplied." | "This link is not complete …". Nothing is sent |
| `p-bad`, `-expired`, `-cancelled` | The server's sentence | The same, plus "If you still need the order, ask the buyer who sent it for a new link."; tab "Link cannot be used - ERP" |
| `p-closed` | The order with no word that it is closed | "This order is closed: nothing more is to be sent against it."; no dispatch form |
| `p-unreachable` | "Failed to fetch" | "Could not reach the server, so the order could not be opened …" with **Try again** |
| `p-ack-busy`, `p-ack` | **Acknowledge** disabled; the answer not focused | **Sending…** (`aria-busy`), one request for two presses (spec); the answer focused |
| `p-ack-offline`, `p-dispatch-offline` | "Failed to fetch" | "Could not reach the server, so nothing was sent. Your entries are kept …", focused; quantities kept |
| `p-dispatch-empty` | **Send** greyed out with no word | "Enter the quantity sent for at least one line." under line 1's quantity, which is focused |
| `p-dispatch-over` | The server's "Correct the highlighted fields More than the balance of line 1 (100) is on the way" | "At most 100 bag is left to send." under the line, focused. Nothing is sent |
| `p-dispatch-partial` | The receipt, not focused | The receipt and ASN number, focused |
| `p-milestone-save`, `-offline` | "Thank you. The buyer is told." / "Failed to fetch", the focus left on **Save** | The answer focused; **Saving…** while working; "Could not reach the server, so the step was not saved …". Each step's inputs are labelled with the step's name |

### The portal (P766)

| Probe entry | Baseline | Result |
|---|---|---|
| `pt-fresh` | Tab "Construction ERP" | "Sign in - Partner portal". The login looks the same (the stored snapshot's difference is unchanged at 548 px) |
| `pt-empty` | Three browser bubbles | "Enter your portal account reference.", "Enter your password." and "Enter the 6-digit code from your authenticator app." by their fields; the first is focused. Nothing is sent |
| `pt-bad` | The server's sentence, not focused | The same, focused (`portal-error`) |
| `pt-unreachable` | The client's "Cannot reach the server …" | "Could not reach the portal. Check your connection and try again.", focused |
| `pt-busy` | **Sign in** disabled (`disabled`) | **Signing in…** (`aria-busy`), the focus kept; one request for two presses (spec) |
| `inv-prepared` | The focus lost | The new password box focused |
| `inv-weak`, `inv-expired`, `inv-bad` | The server's sentence, not focused; **Set up account** still offered after 401 | Focused; after a 401, "Ask the person who invited you to send a new invitation." and **Back to sign in** |
| `inv-done` | The receipt, not focused | The receipt focused; the account reference filled in |
| `in-home` … `in-orders` | Tab "Construction ERP"; the focus left on the section button | "<Section> - <company> - Partner portal"; the heading focused when signing in; after **Mark read** the message's heading |
| `in-profile-empty` | Browser bubbles | "Write a subject of at least 3 characters.", "Describe the change in at least 5 characters." |
| `in-session-ended`, `in-revoked` | "Sign in to the portal." in red, with the signed-in screen still drawn and **Sign out** the only way on | The sign-in card, "Your session has ended. Sign in again to continue.", the heading focused; what the session showed is forgotten |
| `in-refresh` | Back to signing in (the session lives in the page) | Unchanged, by design |

**Probe notes.**
- After the baseline, the probe's `press` helper takes the first match. At baseline `p-milestone-save` and `p-milestone-offline` failed on a strict-mode locator, because the plan has several steps. The order part of the baseline was captured again (old build) with the fix, at all three sizes.
- The two decline entries answer the browser's prompt at baseline and the page's own step after the change. The same reason is sent either way.

## Defects found at baseline and fixed

- **"Failed to fetch"** was the whole message on both vendor pages when the connection or the server failed:
  - while opening;
  - while sending a quotation or a question;
  - while acknowledging, dispatching or saving a step.

  These are now the page's own words, with **Try again** where the page could not open. A 429 or 5xx counts as "could not reach". A 400, 404 or 410 says the link cannot be used.
- **A link without its token** was sent to a signed-in route and answered "Sign in first: no user identity was supplied.". It is now never sent.
- **`!info.status === 'APPROVED'`** in `VendorPoPage` was always false, so a dispatch error could only appear in one of its two places. There is now one answer, after the lines. A CLOSED order now says so.
- **Grey buttons with no words:**
  - **Send the dispatch details** while no quantity was entered;
  - the vendor pages' buttons while working;
  - the portal's **Sign in**.

  Each now stays pressable. The page says what is missing and focuses it; while working, the button keeps the focus (`aria-disabled` + `aria-busy`) and a second press is ignored.
- **Silent no-ops:** a question under 5 characters did nothing.
- **`window.prompt`** for declining could not be styled, read aloud in context, or translated.
- **Browser bubbles** in the portal, in the browser's language, are replaced by messages in the portal's chosen language (English, Hindi or Telugu).
- **A session the server no longer knows** (ended, or the account revoked) left the signed-in screen drawn, with "Sign in to the portal." in red. It now forgets the session and what it showed, and returns to the sign-in card with the reason.
- **An expired invitation** kept offering **Set up account**, which could only fail again.
- **The focus was never moved** after an answer, on any of the three pages. **The tab** never named the state.
- **Hard-coded English** in the vendor pages:
  - the line field labels ("Quantity you offer", "Rate per {uom} (₹)", …);
  - ", by {date}";
  - the prompt text;
  - the line labels of the dispatch.

  All are now in the catalogue: 55 keys each in English and Hindi. The portal's 14 new labels are in Hindi and Telugu.
- **Inline styles** in both vendor pages (pixel widths and grid columns) are replaced by scoped classes (`.vendor-page`, `.vendor-grid` and so on) that use the tokens. Design-literal lengths went from 532 to 525.

## Invariants checked

- **Entry and proof:**
  - the same addresses lead to the same pages, before any session (unit test);
  - the token is read from `?token=` as before;
  - the portal keeps `#invite=` handling and strips the token from the address bar (spec);
  - the request bodies are unchanged (unit test, and the spec reads the sent bodies).
- **RFQ comparison:** a quotation sent through the link appears in the buyer's RFQ with `enteredVia: PORTAL` and version 1. The vendor reads "Quoted" with the link used (spec).
- **Partial quantities:** 450 of 600 bags at ₹380 reaches the buyer as a landed total of ₹171,000 (spec). A part dispatch of 30 of 100 bags is sent as `{ poLineId, qty: 30 }`. More than is left is stopped on the page with the server's rule (at most the balance).
- **Duplicate response and retry:**
  - two presses send one quotation, acknowledgement or sign-in (spec);
  - a used quotation link answers "already sent" (spec; also `e2e/proc-rfq.spec.js`);
  - a change request lost on the way is sent again with the same `Idempotency-Key` (spec reads both headers) and recorded once.
- **Approved supplier access:** only a vendor issued the RFQ holds a link. Expired, closed and unknown links are refused with what to do. The portal's partner boundaries and scoped downloads are server rules, unchanged and covered by `tests/portal-p2501` to `p2504` and `portal-pack61`.
- **Committed value, PO lifecycle, receipt and invoice trace:**
  - the order is approved through the workflow by every approver before its link exists;
  - a cancelled order's link is refused;
  - a closed order is still readable but takes no dispatch;
  - the dispatch's ASN appears on the buyer's order (spec).

  Receipts and invoices are not drawn on these pages; `tests/proc-po.test.js` and `docflow-p16607` cover them and pass.
- **Invitation and revocation:** the invitation is set up on the page (password, code, terms). A revoked account's next request returns to signing in (spec, and `e2e/portal-p2501.spec.js`). The internal admin page `/admin/portal-users` still lists the accounts for `SYSADM` (spec). The internal admin routes are not changed in this round.
- **Safe errors:** server sentences are shown as sent, with the server's correlation reference in the portal. A failure that never reached the server says so, with no reference to a server answer that does not exist.

## Findings for the module owners (not changed here)

1. **The server's sentences are English only.** Examples: "This link has expired …" and "Check the account, password and authenticator code.". A Hindi or Telugu reader gets their own labels beside English sentences. For the PROC and PORTAL owners.
2. **The portal's workspaces** (`SupplierWorkspace`, `SubcontractorWorkspace`, `ClientWorkspace`) still handle a 401 and a lost connection on their own. Their requests do not go through `Portal`'s `run`, so a session that ends while a workspace is open shows the workspace's own error, not the sign-in card. For the PORTAL owner.
3. **Rate limits on the vendor links** are per address: 30 look-ups a minute, 10 quotations a minute. Behind a shared office gateway, several vendors could meet them. A 429 is now shown as "could not reach … try again", which is honest but does not say to wait. For the PROC owner.
4. **`VendorRegistration`** (the portal's **Register as a vendor**) still uses the browser's `required` bubbles: 7 at every size. It was out of this round's scope.
5. **The portal's checkboxes** ("Large text", the terms) are drawn at the browser's 13 px inside 44 px label rows. Making them larger changes the stored `portal-login` snapshot, which already fails for font rendering (finding 6). They are left for the visual approval.
6. **`e2e/portal-p2501.spec.js` fails at `toHaveScreenshot('portal-login.png')`** on desktop and phone. It failed at baseline too, before any change: 548 and 558 pixels differ, all in text anti-aliasing, a font-rendering difference in this container. With `--ignore-snapshots` the whole spec passes, including its updated end-of-session step.
7. **Telugu** exists only for the portal's labels. The `proc` area has English and Hindi, so the vendor pages' new keys are in those two.
8. **The order's lines table** on a phone stacks each line as a card (the existing `data-table` behaviour). It fits with no sideways scroll; a denser layout is a design decision.

## Checks run

- **`e2e/adm-p764.spec.js`** (ctr config, `--workers=1`): **18/18** at desktop 1280×800, tablet 768×1024 and phone 360×740. It has six tests:
  - **FR-01, quotation:**
    - no rate and a past validity, each marked and focused, with nothing sent;
    - a part quantity, slow: one request for two presses, **Sending…**, the focus kept;
    - the thanks focused, and the tab;
    - the buyer's RFQ shows the quotation and the landed total;
    - reloading shows the used link;
  - **FR-02, quotation recovery:**
    - missing token (nothing sent), wrong token, expired link;
    - unreachable, then **Try again**;
    - a lost send with the entries kept;
    - a short question, then a sent one;
    - declining on the page: keep, then send;
  - **FR-03, order:**
    - acknowledge, slow: one request;
    - an empty and an over-quantity dispatch, each focused;
    - a lost dispatch with the quantity kept, then sent with its ASN on the buyer's order;
    - a step saved, and one not saved;
  - **FR-04, order recovery:** missing token, wrong token, expired, cancelled; unreachable then **Try again** onto a closed order;
  - **FR-05, portal sign-in:**
    - empty fields, a wrong password, unreachable;
    - slow: one request;
    - the heading and titles;
    - **Mark read**'s focus;
    - a change request lost, then sent with the same key;
    - the session ended;
  - **FR-06, invitation:**
    - the token off the address bar;
    - empty fields, then activation;
    - sign in, then revoked;
    - an expired invitation and **Back to sign in**;
    - `/admin/portal-users` lists both accounts.
- **The probe:** `e2e/p764-probe.spec.js`, baseline and result at three sizes. JSON and screenshots are in `baseline/` and `result/`, with link tokens masked.
- **Unit tests:** 132, all passing, in 28 files:
  - `tests/vendor-p764-scope.test.js`, 6 tests: keys in English and Hindi with matching blanks, the unchanged addresses and request bodies, the token never sent empty, the reachability rule and `aria-busy`, the portal's entry and idempotency key, the Hindi and Telugu portal labels, and the scoped CSS;
  - `docflow-p16607`;
  - `proc-ana`, `proc-po`, `proc-rfq`, `proc-cs`, `proc-mrp`, `proc-rc`, `proc-requests`, `proc-rti`, `proc-vnd`, `proc-xpd`;
  - `portal-p2501` to `p2504`, `portal-pack61`;
  - `i18n-words`, `i18n-lint`, `i18n-api`;
  - `design-literals`, `design-tokens`, `design-token-usage`;
  - `ui-v3`, `client-route-permissions`, `w06-cls-checks`;
  - `links-p759-scope`, `verify-p762-scope`.
- **Existing browser specs** (local config, desktop and phone): `proc-rfq`, `proc-po`, `docflow-p16607`, `proc-ana`, `portal-p2501`. 12 passed and 2 failed: `portal-p2501`'s screenshot, the same failure as at baseline (finding 6). With `--ignore-snapshots`, `portal-p2501` passes 2/2.
- **Ratchets:**
  - hard-coded text: 785, unchanged;
  - design literals: 1 colour and 525 lengths (was 532), 0 files worse;
  - `ui_v3_audit`: 756 pages;
  - route check: 5,333 routes OK;
  - permission audit OK, with the existing warning that the baseline awaits a checker;
  - isolation audit: 493 specs, 469 making their own company (it now knows `vendorCompany`), 0 writes into company 1.
- **Static checks:** ESLint clean (whole repository); `tsc` clean; build OK.

## Visual score

Pending approval. No approved page-and-device pair is recorded for these pages. The only stored visual baseline is `portal-p2501`'s `portal-login`, `supplier-rfq` and `supplier-order`, and its login comparison already fails in this container for font rendering (finding 6). The result screenshots are in `result/`; the baseline is in `baseline/`.

## Commits

- The baseline build is `b999b411` (the branch after P762–P763).
- Commit `9af4a496` holds the implementation, spec, fixture, probe, unit test, the `portal-p2501` session-end step, the isolation-audit name and the baseline.
- The commit after it holds the result probe and this report.

## Next dependency

Nothing blocks these pages:
- findings 1 and 3 are for the PROC and PORTAL owners;
- finding 2 (the workspaces' own session handling) is the next portal round;
- findings 5 and 6 wait on the visual approval and a snapshot refresh in the approved rendering environment.
