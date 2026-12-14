# P767 The Partner Portal's Alias, `/portal/`

`/portal/` is the second address of the partner portal (`Portal`, `src/client/modules/portal/Portal.jsx`, W12 / M-PORTAL). `main.jsx` draws the portal for it instead of the application, exactly as for `/portal` (P766), before any sign-in to the application:
- the partner signs in with a portal account reference, a password and an authenticator code;
- the session's token lives in the page only, never in the browser's storage;
- an invitation arrives as `#invite=<token>` and is taken off the address bar at once.

`PROMPT-CONTRACT.md` and the execution guide are not in the repository. This round follows the P764–P766 report and the repository's Playwright patterns.

## What the alias calls

The alias makes the portal's own requests. They are absolute paths, so the trailing slash changes none of them:
- `POST /api/v1/portal/session`, `GET /portal/profile`, `DELETE /portal/session`;
- `POST /portal/invitation` and `/portal/activation`;
- `GET /portal/messages`, `POST /portal/messages/:id/read`;
- `GET /portal/documents`, `…/ticket` and `…/content` (the scoped download, with a one-time ticket);
- `POST /portal/profile/requests` (with `Idempotency-Key`).

Around it:
- The server answers any address that is not under `/api/` or `/health/` with `index.html` (`app.js:190`). Assets are absolute (`/assets/…`).
- The service worker and `public/boot-guard.js` do not look at the address.
- Invitation links are written as `/portal#invite=…` (`Admin.jsx:55`).
- No page of the application lives under `/portal/`. The portal's internal admin pages are `/admin/portal-*`.

## Roles, flags and data

- **Partner member:** holds a portal account. The fixture's procurement manager (`PROCMGR`, `portal.account.invite`) invites a contact of Ambuja Traders, and the account is set up through the API.
- **Portal administrator (`SYSADM`):** lists and revokes accounts and sends notices at `/admin/portal-users`. That is an application page, checked separately (spec FR-04).
- **Flags:** `ff.portal.p2501` and `ff.portal.p2502`, with the HR gates G1 and G2 PASSED.
- **Data:** synthetic, from `e2e/p764-fixture.js` (`vendorCompany`, `portalOn`, `invite`, `activate`, `notice`, `revoke`, `endSessions`, `lapseInvitation`), with one company per size on the development-header server (port 3100).
- **Production sign-in mode:** the addresses next to the alias are also opened on the sign-in server (port 3101).

## Results (probe, baseline → result)

`e2e/p767-probe.spec.js` covers, per size:
- **23 entries at the alias:**
  - 11 before signing in: fresh, `/portal` for comparison, a query, an unknown hash, empty, unreachable, register, and the invitation (fresh, done, expired, reloaded);
  - 12 signed in: home, refresh, inbox, an empty inbox, empty documents, a change request, a section offline, the session ended, revoked, sign-out, Back, and a return with Back after leaving.
- **8 addresses next to it:** `/portal/documents`, `/messages`, `/profile/requests`, `/invitation`, `/portal//`, `/portal/index.html`, `/PORTAL/`, and `/portal/documents#invite=…`.
- **3 of those on the sign-in server.**

| Size | Alias entries that behave as `/portal` | Nearby addresses opening the portal at `/portal/` | Nearby addresses storing the development identity | Nearby addresses asking for the application's session and menu | Sign-in server: staff sign-in shown | axe | Sideways overflow | Console errors |
|---|---|---|---|---|---|---|---|---|
| Desktop 1280×800 | 23/23 → 23/23 | 0/8 → 7/8 | 8 → 1 | 8 → 1 | 2/3 → 0/3 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 23/23 → 23/23 | 0/8 → 7/8 | 8 → 1 | 8 → 1 | 2/3 → 0/3 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 23/23 → 23/23 | 0/8 → 7/8 | 8 → 1 | 8 → 1 | 2/3 → 0/3 | 0 → 0 | 0 → 0 | 0 → 0 |

How the columns are counted:
- **Alias entries:** the portal is drawn, or the entry leaves the site on purpose. `s-back` goes Back past the first page to `about:blank`, because the portal adds no history entries.
- **The remaining nearby address** is `/PORTAL/`. Addresses are case-sensitive and it is not under `/portal/`, so it stays the application's (finding 3).
- **The only control under 44 px at the alias** is the "Large text" checkbox, inside a 44 px label row (P766 finding 5). The other small controls listed in the JSON belong to the application's Home that `/PORTAL/` opens.

| Probe entry | Baseline | Result |
|---|---|---|
| `a-fresh`, `a-plain`, `a-query`, `a-hash` | The sign-in card; tab "Sign in - Partner portal"; the address kept as opened; nothing stored | Unchanged |
| `a-empty`, `a-unreachable`, `a-register` | P766's checks by field, "Could not reach the portal …", the registration | Unchanged |
| `a-invite`, `a-invite-done`, `a-invite-expired` | At `/portal/` with the token gone from the address; activation; the expired invitation's recovery | Unchanged |
| `a-invite-reload` | The token already left the address, so a reload shows the sign-in card | Unchanged (finding 2) |
| `s-home` … `s-request`, `s-section-offline` | Signed in at `/portal/`: tabs per section, focus on the heading, the empty states ("No messages or requests yet", "No documents have been shared …"), the receipt | Unchanged |
| `s-session-ended`, `s-revoked`, `s-signout` | Back to the sign-in card at `/portal/` with the reason; nothing of the session shown | Unchanged |
| `s-refresh`, `s-return` | The sign-in card at `/portal/`: the session lived in the page only | Unchanged |
| `s-back` | Back leaves the portal (`about:blank`); the portal's sections add no history entries | Unchanged (finding 1) |
| `n-documents`, `n-messages`, `n-requests`, `n-invitation`, `n-double`, `n-index` | **The application's Home**, as the development identity it then stores (`erp.dev.identity`), with its session, menu and dashboards requested | The portal's sign-in at `/portal/` (address replaced, no new history entry), with "The address you opened is not a page of the portal. Sign in to continue."; nothing stored, nothing of the application requested |
| `n-invite-deep` | The application's Home; **the invitation lost** | The invitation card at `/portal/`, the token off the address bar, no note |
| `n-upper` (`/PORTAL/`) | The application's Home | Unchanged (finding 3) |
| `m-alias` (sign-in server) | The portal's sign-in | Unchanged |
| `m-documents`, `m-double` (sign-in server) | **The application's staff sign-in** ("Username, email or mobile"), the wrong door for a partner | The portal's sign-in at `/portal/`, with the note |

## The defect found at baseline and fixed

**An address under `/portal/` other than the alias itself fell through to the internal application.** `main.jsx` drew the portal only for exactly `/portal` and `/portal/`. Everything else went to `App`, which sent it to `/home`:
- on the development-header server, the application's Home under the default development identity, which it then kept in the browser;
- in production, the staff sign-in, inviting a partner to type portal credentials into the wrong form;
- an invitation in the hash of such an address was lost.

No page of the application lives under `/portal/` (unit test), so taking those addresses costs the application nothing. `main.jsx` now:
- opens the portal for any address matching `^/portal(/|$)`;
- replaces the address with `/portal/` (`replaceState`, so Back is unchanged), keeping the invitation from the hash;
- passes `strayed` to the portal.

The sign-in card then says, as a status, "The address you opened is not a page of the portal. Sign in to continue." This is in English, Hindi and Telugu (`labels.js`), styled by `.portal-note` (tokens only). It goes once the person signs in or chooses to register. `/portal` and `/portal/` themselves open exactly as before.

## Invariants checked

- **Entry, proof and alias:**
  - `/portal` and `/portal/` keep their address, query and behaviour (spec FR-01, unit test);
  - the invitation token leaves the address bar at the alias and under any `/portal/…` address (spec FR-02);
  - the session token is never stored in the browser (`localStorage` and `sessionStorage` empty, spec);
  - a refresh, or a return with Back after leaving, asks to sign in again and shows nothing of the session (spec).
- **Invitation and revocation:** an invitation set up at the alias; an expired one with **Back to sign in**; an ended and a revoked session each returning to the alias's sign-in card (specs FR-02 and FR-04).
- **Partner boundaries and scoped downloads:**
  - the portal's requests are unchanged, so these stay server rules, covered by `tests/portal-p2501` to `p2504` and `portal-pack61` (passing);
  - no document is shared in this fixture: the Documents section's empty state is checked at the alias;
  - a non-API address shaped like a download (`/portal/documents/1/content`) now opens the sign-in card, not the application (spec FR-03).
- **Idempotent submissions and safe errors:** the change request keeps one `Idempotency-Key` per distinct request (P766 spec, unchanged and passing). Errors at the alias are the portal's own (unreachable, expired invitation, session ended).
- **No accidental access:** the nearby addresses no longer reach the application, its development identity or its session (spec FR-03, both servers). The internal admin page `/admin/portal-users` remains the application's, lists the accounts for `SYSADM`, and draws no portal (spec FR-04). No role, permission or server route changed.

## Findings for the module owners (not changed here)

1. **Back leaves the portal.** Its sections (Inbox, Documents, …) are page state, not addresses, so Back from a section leaves the portal and, with it, the session. Giving sections their own addresses (`/portal/#inbox` or `/portal/inbox`) would be a new capability. It needs its own acceptance plan: return-to-target after sign-in, and what a section address shows before sign-in. For the PORTAL owner.
2. **Reloading an invitation loses it.** The token leaves the address bar at once (P766, kept), so a reload before **Set up account** shows the plain sign-in card. Keeping the token for the tab (for example in `sessionStorage`) would change how the proof is held, so it is for the PORTAL and security owners.
3. **`/PORTAL/` and other letter cases** still reach the application's Home, since addresses are case-sensitive. Folding case would widen the entry beyond `/portal/`, so it was left.
4. **Development identity.** On the development-header server the application gives any visitor a default identity. That is how the dev server works, not a production exposure. Production showed the staff sign-in instead (now the portal's).
5. **P766 findings still open:** the workspaces' own session handling, English-only server sentences, the vendor registration's browser bubbles, the 13 px portal checkboxes, and the failing `portal-login` snapshot.

## Checks run

- **`e2e/adm-p767.spec.js`** (ctr config, `--workers=1`): **12/12** at desktop 1280×800, tablet 768×1024 and phone 360×740. It has four tests:
  - **FR-01, the alias:**
    - fresh, with 44 px controls and no overflow;
    - a query kept;
    - signed in: the focus, the titles, Inbox, the empty Documents;
    - nothing stored;
    - refresh;
    - leave and return with Back;
    - none of the application's requests;
  - **FR-02, invitations:**
    - at the alias, through activation;
    - under `/portal/documents#invite=`;
    - an expired one, with **Back to sign in**;
  - **FR-03, nearby addresses:**
    - seven addresses on both servers each land at `/portal/` with the note;
    - nothing stored and none of the application's requests;
    - the note goes after sign-in and sign-out;
    - the note in Hindi;
  - **FR-04, at the alias:**
    - an ended and a revoked session;
    - `/admin/portal-users` for `SYSADM`.
- **The probe:** `e2e/p767-probe.spec.js`, baseline and result at three sizes, plus the sign-in-server entries (`probe-<size>-signin.json`). Screenshots are in `baseline/` and `result/`; tokens and account references are masked in the JSON.
- **Unit tests:** 136, all passing, in 29 files:
  - `tests/portal-p767-scope.test.js`, 4 tests: the entry line by line; the decision for `/portal`, `/portal/`, the nearby addresses, invitations and the addresses it must not take (`/portal-users`, `/admin/portal-users`, `/PORTAL/` …); no application page under `/portal/`; the note in three languages;
  - `vendor-p764-scope` (updated to pin the new entry line);
  - `portal-p2501` to `p2504`, `portal-pack61`, the `proc-*` and `docflow-p16607` files;
  - `i18n-*`, `design-*`, `ui-v3`, `client-route-permissions`, `w06-cls-checks`;
  - `links-p759-scope`, `verify-p762-scope`.
- **Existing browser specs:**
  - `e2e/portal-p2501.spec.js` (local config, desktop and phone) fails only at `toHaveScreenshot('portal-login.png')`, with 548 and 558 pixels different, the same as before P766 (font rendering in this container). With `--ignore-snapshots` it passes 2/2.
  - `e2e/adm-p764.spec.js` FR-05 and FR-06 (the portal at `/portal`) pass 6/6.
- **Ratchets:**
  - hard-coded text: 785, unchanged;
  - design literals: 1 colour and 525 lengths, unchanged;
  - `ui_v3_audit`: 756 pages;
  - route check: 5,333 routes OK;
  - permission audit OK, with the existing checker warning;
  - isolation audit: 495 specs, 471 making their own company, 0 writes into company 1.
- **Static checks:** ESLint clean (whole repository); `tsc` clean; build OK.

## Visual score

Pending approval. No approved page-and-device pair is recorded for `/portal/`, and the only stored portal snapshot (`portal-login`, at `/portal`) already differs in this container for font rendering. The alias draws the same screens as `/portal`. The only new element is the note on the sign-in card for a nearby address (`result/*-n-*.png`).

## Commits

- The baseline build is `59405346` (the branch after P764–P766).
- Commit `229a462c` holds the entry change, the note, the spec, the probe, the scope test and the baseline.
- The commit after it holds the result probe and this report.

## Next dependency

Nothing blocks the alias. Findings 1 and 2 (section addresses with return-to-target, and keeping an invitation across a reload) need a decision and an acceptance plan from the PORTAL owner. The visual approval is pending.
