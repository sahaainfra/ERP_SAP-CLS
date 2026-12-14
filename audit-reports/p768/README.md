# P768 Portal and Vendor-Link Follow-ups

This round closes the open items from the P764–P767 reports that did not need an owner's decision. It covers:
- the partner portal (`/portal` and its alias `/portal/`: `Portal`, its Supplier, Subcontractor and Client workspaces, and `VendorRegistration`, W12 / M-PORTAL);
- the vendor links (`/vendor-quote`, `/vendor-po`, W07 / M-PROC).

The proof each page uses does not change:
- **Portal:** a password plus an authenticator code, with the session's token held in the page only.
- **Invitation:** `#invite=<token>`, taken off the address bar at once.
- **Vendor links:** the token in the link.

`PROMPT-CONTRACT.md` and the execution guide are not in the repository. This round follows the P764–P767 reports and the repository's Playwright patterns.

## What was decided, and why

**Done here:**

1. **A workspace whose session ends returns to signing in.** P766 finding.
   - Before: the RFQ, order, subcontractor and client workspaces showed the server's bare "Sign in to the portal." inside a workspace that was still drawn, with the session's controls still there.
   - Now: they hand a 401 to the portal, which forgets the session, shows the sign-in card with "Your session has ended. Sign in again to continue." and focuses its heading, as the rest of the portal already did.
   - Any other failure that could not reach the server is said in the portal's words (`failure.js`, shared).
2. **Each section has an address.** P767 finding 1.
   - Sections are `/portal#messages`, `/portal#documents` and so on; Home has no hash. Back and Forward move between sections, with each section's title and focus on the heading.
   - A section named in the address before signing in (after a refresh, or a bookmark) opens once signed in, if the account has that section (return to target). Otherwise Home opens.
   - The hash is read only as letters and dashes. While signed out, Back and Forward show nothing of a session. Signing out, or a session ending, drops the section from the address.
   - The session still lives in the page only, so a refresh still asks to sign in.
3. **An invitation page opened again says what to do.** P767 finding 2.
   - The token is **not** kept. Keeping it was the security decision P767 left to the owners.
   - `main.jsx` records `{ portalInvitation: true }` in the page's own history entry when it takes the token off the address bar. A reload then shows the sign-in card with "This page was opened again, so your invitation is no longer on it. To set up your account, open the link in your invitation message again."
   - The flag is cleared once the invitation is used, or left from its expired card.
4. **Vendor registration is checked on the page.** P766 finding.
   - Before: the form used the browser's bubbles (`required`, `minLength`).
   - Now:
     - it checks the server's own limits (`service.js` `vendorFields`) on the page;
     - each problem is shown by its field, with `aria-invalid` and `aria-describedby`, and the first is focused;
     - a server answer about a field (from its `details`) is shown by that field;
     - the receipt form has its own check;
     - the button says it is busy and a second press is ignored;
     - a request that could not be made, or was refused for too many attempts, is said in the portal's words.
   - One idempotency key per distinct registration, as before.
5. **Too many attempts (429) is said as such.** P764–P766 finding.
   - Before: the portal and the vendor links told a 429 apart from an answer, but called it a lost connection.
   - Now they say "Too many attempts came from your connection…": on the portal's sign-in and in its workspaces; on the vendor links when opening, sending, asking, acknowledging, dispatching and saving a step.
   - The quotation link and the order link title the page "Too many attempts - ERP", and **Try again** recovers.
   - A lost connection is still said as one.

All new text is in English, Hindi and Telugu on the portal, and in English and Hindi on the vendor links (their areas have no Telugu file).

**Not done here, on purpose:**

- **The portal's checkboxes (13 px).** The only stored portal snapshot (`e2e/portal-p2501.spec.js-snapshots`) was committed by a person, and CI runs on `ubuntu-latest`. Making the checkboxes bigger changes that approved image. Regenerating it here would record this container's font rendering, which already differs by 548/558 pixels. This needs a visual approval, then a snapshot made where CI runs.
- **The server's English sentences** (field messages, "Vendor registration is unavailable." and so on). They are shown as the server sends them. Translating server answers is the platform's i18n decision.
- **Rate-limit policy** (how many attempts, per what). Unchanged. Only how a 429 is said changed.
- **The workspaces' own quotation forms** still use the browser's checks (`w-rfq-open`: two forms without `noValidate`). They have their own field rules; a page-check rewrite there is a separate round for the SUPPLIER owner.
- **`SupplierUpload`** keeps its own failure messages. It is not changed.
- **Visual approval** is not mine to give.

## Roles, flags and data

- **Partner member:** holds a portal account. The fixture's procurement manager (`PROCMGR`) invites a contact of Ambuja Traders, and the account is set up through the API.
- **Vendor-link holder:** has no account. The token in an RFQ or purchase-order link issued by the fixture.
- **Vendor applicant:** registers without an account.
- **Flags:** `ff.portal.p2501` and `ff.portal.p2502`, with the HR gates G1 and G2 PASSED, as P764–P767.
- **Data:** synthetic, from `e2e/p764-fixture.js`, with one company per size on the development-header server (port 3100). A 429 and a lost connection are simulated in the browser (`page.route`), so no rate limit on the shared server is spent.

## Results (probe, baseline → result)

`e2e/p768-probe.spec.js` covers 23 entries per size:
- **Workspaces (4):** an RFQ opened; the session ended in the RFQ list; ended before orders open; a request that cannot be made.
- **Back and return to target (7):** Back once and twice, Forward, `/portal#messages` and `/portal#nowhere` before signing in, Back after signing out, a refresh in a section.
- **Invitation (2):** one reload, two reloads.
- **Registration (5):** empty, a bad email, an empty receipt, offline, an unknown company.
- **429 (5):** the portal's sign-in; the quotation link opening and sending; the order link opening and acknowledging.

The baseline was taken on the P767 build (`f166adb4`), the result on this round's build. All three sizes give the same result for every entry.

| Measure (per size) | Desktop 1280×800 | Tablet 768×1024 | Phone 360×740 |
|---|---|---|---|
| Workspace entries where an ended session returns to the sign-in card, reason said, heading focused | 0/2 → 2/2 | 0/2 → 2/2 | 0/2 → 2/2 |
| Workspace failure said in the portal's words | 0/1 → 1/1 | 0/1 → 1/1 | 0/1 → 1/1 |
| Back or Forward that leaves the portal (`about:blank`) or loses the sections | 4/4 → 0/4 | 4/4 → 0/4 | 4/4 → 0/4 |
| A section named before signing in, opened once signed in | 0/1 → 1/1 | 0/1 → 1/1 | 0/1 → 1/1 |
| Invitation reloads that say what to do | 0/2 → 2/2 | 0/2 → 2/2 | 0/2 → 2/2 |
| Registration forms using the browser's checks | 2 → 0 | 2 → 0 | 2 → 0 |
| Browser bubbles pending on an empty registration | 7 → 0 | 7 → 0 | 7 → 0 |
| 429 said as a lost connection | 5/5 → 0/5 | 5/5 → 0/5 | 5/5 → 0/5 |
| axe violations, sideways overflow, console errors | 0, 0, 0 → 0, 0, 0 | 0, 0, 0 → 0, 0, 0 | 0, 0, 0 → 0, 0, 0 |

| Probe entry | Baseline | Result |
|---|---|---|
| `w-rfq-open` | The RFQ and its quotation form | Unchanged; the address is `/portal#rfqs` (the quotation forms still use the browser's checks: see "Not done here") |
| `w-rfq-ended`, `w-orders-ended` | "Sign in to the portal. · Reference …" inside the workspace, which stays drawn with the session's controls | The sign-in card, "Your session has ended. Sign in again to continue.", heading focused, address `/portal` |
| `w-rfq-offline` | "Cannot reach the server. …" (the API client's words) | "Could not reach the portal. Check your connection and try again." |
| `b-back-section`, `b-back-twice` | `about:blank`: the portal and its session left | Inbox, then Home: the tab's title and the focused heading follow |
| `b-forward` | A fresh sign-in card | Documents |
| `b-target` (`/portal#messages`) | Home, the hash left in the address | Inbox |
| `b-target-unknown` (`/portal#nowhere`) | Home, the hash left in the address | Home, address `/portal` |
| `b-signout-back` | `about:blank` | The sign-in card; nothing of the session |
| `b-refresh-section` | The sign-in card at `/portal` | The sign-in card at `/portal#messages`: Inbox opens once signed in (spec FR-02) |
| `i-reload`, `i-reload-signin` | The plain sign-in card | The sign-in card with "This page was opened again, so your invitation is no longer on it. …"; the token is in neither the address, the history entry nor storage |
| `r-empty` | 7 bubbles, the browser's first | Six fields marked (`aria-invalid`, `aria-describedby`), each with its message; the company code focused |
| `r-email` | A browser bubble | The email field marked and focused with its message |
| `r-status-empty` | A browser bubble | The receipt field marked and focused with its message |
| `r-offline` | "Cannot reach the server. …" | "Could not reach the portal. …", focused |
| `r-unknown-company` | "Vendor registration is unavailable." | Unchanged (the server's answer), now focused |
| `t-signin-429` | "Could not reach the portal. …" | "Too many attempts came from your connection. Wait a minute, then try again." |
| `t-quote-429`, `t-order-429` | "Could not reach the server, so the request/order could not be opened …", tab "Could not reach the server - ERP" | "Too many attempts came from your connection, so this was not done. Nothing is lost: wait a minute, then try again.", tab "Too many attempts - ERP", **Try again** |
| `t-quote-submit-429`, `t-ack-429` | "Could not reach the server, so nothing was sent. …" | The too-many-attempts sentence; the entries are kept |

**Notes on the measures:**
- **`r-email`'s one browser bubble in the result** is the browser's own validity flag on the `type="email"` field. The type is kept for the phone keyboard. The form is `noValidate`, so no bubble is shown, and the page's own message is.
- **The only control under 44 px** at every size, before and after, is the portal's **Large text** checkbox (see "Not done here").
- **The probe's `settle` step and sign-in helper changed after the baseline.**
  - `settle` now pauses 400 ms before waiting for network idle. The page has already reached network idle, so the wait answered at once, and the first result run reloaded before a section had opened.
  - The sign-in helper now waits for **Sign out** instead of the Home card, because signing in can now open the section the address names.
  - Neither change alters a baseline state.

## Invariants checked

- **Proof and session.** The portal still signs in with a password and an authenticator code, and the session's token lives in React state only: nothing in `localStorage` or `sessionStorage` (FR-02, FR-03, the probe's `stored`).
  - A refresh or a return from another page still asks to sign in. Only the section's name is kept in the address.
- **The invitation token** still leaves the address bar at once. The page's history entry holds `{ portalInvitation: true }`, never the token (FR-03 reads `history.state`).
- **Entry and alias.** `/portal` and `/portal/` keep their address, and the addresses under `/portal/` still open the portal with P767's note. P767's spec passes with the section hashes.
- **Partner boundaries.** A section in the address opens only if this account's profile has it. Otherwise Home opens.
  - While signed out, Back and Forward show nothing of a session.
  - The workspaces' own requests and their scoping are not changed.
- **Idempotency.** One key per distinct registration, and one per quotation or ASN, as before (`vendor-p764-scope`, `portal-p768-scope`).
- **Safe errors.** The server's answers are shown as they are, with their reference. Only a request that could not be made, or a 429, gets the page's own words.

## Findings for the module owners (not changed here)

1. **The workspaces' quotation forms** (`SupplierWorkspace`) still use the browser's checks (two forms in `w-rfq-open`). They have per-line rules, so moving them to page checks is a round of its own. For the SUPPLIER owner.
2. **Back while a section is loading** is taken as a second press and ignored, like any press while the portal is busy. The address can then be one step ahead of the page until the next press. Rare (the sections load in well under a second here), and left so the one-request-at-a-time rule stays simple.
3. **The server's English sentences** on the portal and the vendor links, the 13 px portal checkboxes, and the `portal-login` snapshot are still open, as P766 and P767 reported. The checkbox change needs a visual approval and a snapshot made where CI runs.
4. **Rate limits** stay as they are (vendor links 10–30 per minute per address; portal sign-in as configured). With this round they are at least said as such.

## Checks run

- **`e2e/adm-p768.spec.js`** (ctr config, `--workers=1`): **15/15** at desktop 1280×800, tablet 768×1024 and phone 360×740. It has five tests:
  - **FR-01, workspaces:**
    - an RFQ that cannot be reached, then refused for too many attempts, said in the portal's words;
    - the session ended in the RFQ list, and before orders opened: the sign-in card, the reason, the heading focused, address `/portal`.
  - **FR-02, sections:**
    - the address per section; Back, Back, Forward, with the titles and focus;
    - a section pressed again adds no address;
    - nothing stored;
    - a refresh, then signing in returns to Inbox;
    - sign-out and Back;
    - `#nowhere`;
    - `/portal/#documents` at the alias;
    - 44 px buttons, no overflow.
  - **FR-03, invitation:**
    - a reload, and a second one, says what to do, with no token in the address, history or storage;
    - the notice in Hindi;
    - the link opened again;
    - an expired invitation's **Back to sign in**, and an activated one: a reload is then a plain sign-in.
  - **FR-04, registration:**
    - empty, a bad email, an empty receipt;
    - a 429 with two presses sends one request, the button busy;
    - offline;
    - the server's answer focused;
    - a server field answer shown by the field;
    - 44 px, no overflow;
    - a message in Telugu.
  - **FR-05, 429:**
    - the portal's sign-in;
    - the quotation link opening (title, **Try again** recovering) and sending (entries kept);
    - the order link opening and acknowledging;
    - a lost connection still said as one.
- **Updated specs, still passing:**
  - `e2e/adm-p767.spec.js` **12/12**. FR-01 now expects `#documents` after Documents, and its sign-in helper waits for **Sign out**.
  - `e2e/adm-p764.spec.js` **18/18**.
- **`e2e/portal-p2501.spec.js`** (local config, desktop and phone, `PW_EXE` set):
  - passes 2/2 with `--ignore-snapshots`;
  - with snapshots it fails only at `portal-login.png`, by 548 and 558 pixels, the same as before P766 (font rendering in this container).
- **The probe:** baseline and result at three sizes. Screenshots are in `baseline/` and `result/`. Tokens and account references are masked in the JSON, request paths included.
- **Unit tests:** 151, all passing, in 31 files:
  - the new `tests/portal-p768-scope.test.js`, 7 tests:
    - `failure.js`'s rules;
    - the workspaces' 401 hand-over;
    - the section addresses, and their limits;
    - the invitation flag without the token;
    - the registration checks and idempotency key;
    - the vendor links' 429 keys in English and Hindi;
    - every new portal label in Hindi and Telugu;
  - updated: `vendor-p764-scope` (the portal's rule now lives in `failure.js`; the entry line; `sessionEnded`) and `portal-p767-scope` (the entry line, the new prop);
  - `portal-p2501` to `p2504`, `portal-pack61`, the `proc-*` files, `docflow-p16607`, `i18n-*`, `design-*`, `ui-v3`, `client-route-permissions`, `w06-cls-checks`, `w06b-plan-checks`, `links-p759-scope`, `verify-p762-scope`.
- **Ratchets:**
  - hard-coded text: 785, unchanged;
  - design literals: 1 colour and 525 lengths, unchanged;
  - `ui_v3_audit`: 756 pages;
  - route check: 5,333 routes OK;
  - permission audit OK, with the existing checker warning;
  - isolation audit: 497 specs, 473 making their own company, 0 writes into company 1.
- **Static checks:** ESLint clean (whole repository); `tsc` clean; build OK.

## Visual score

Pending approval. No approved page-and-device pair is recorded for these screens. The new visible elements are:
- the invitation notice (`result/*-i-reload*.png`);
- the registration form's field messages (`result/*-r-*.png`);
- the too-many-attempts states (`result/*-t-*.png`).

They reuse the portal's and the vendor pages' existing note, alert and error styles. No new CSS was added.

## Commits

- The baseline build is `f166adb4` (the branch after P767).
- Commit `9738b69e` holds the implementation, the spec, the probe, the scope test, the updated P764/P767 tests and the baseline.
- The commit after it holds the result probe and this report.

## Next dependency

Nothing blocks these pages. Still open, needing owners rather than code:
- the visual approval, which also unblocks the portal checkbox change and a `portal-login` snapshot made where CI runs (PORTAL owner, design);
- translating the server's sentences (platform i18n);
- the rate-limit policy (security);
- the workspace quotation forms' page checks (SUPPLIER owner).
