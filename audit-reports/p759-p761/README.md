# P759–P761 The Pages a Link Opens Before Sign-in

Three pages, each drawn by `App.jsx` before any sign-in, in either mode. The link's token is the proof:
- **P759** `/accept-invite` (`AcceptInvitePage`, `src/client/modules/iam/pages/AcceptInvitePage.jsx`, part 02.03, W02 / M-IAM).
- **P760** `/offer-response` (`OfferResponsePage`, `src/client/modules/hr/OfferResponsePage.jsx`, part 07.02, W04 / M-HR).
- **P761** `/approve-link` (`ApproveLinkPage`, `src/client/modules/eng/ApproveLinkPage.jsx`, part 04.03, W02 / M-ENG).

`PROMPT-CONTRACT.md` and the execution guide are not in the repository (as the W04 report also notes). This round follows the P757–P758 report and the repository's Playwright patterns.

## What each page calls

Traced before any change. None of these requests changed, in where it is made, its body or its order.

| Page | Requests (public, no session) | States |
|---|---|---|
| Invitation | `GET /iam/invitations/:token`, `POST /iam/invitations/:token/accept` `{ password }` (`publicApi`) | checking, form, done (Onboarding or Active), refused (410: lapsed, replaced, used, taken back) |
| Offer | `GET /hr/offer-link/:token`, `POST …/respond` `{ action, comment }`, `PUT …/prejoining` | open, accepted (then the joining details), declined (the link is used up), lapsed, not valid (404) |
| Approval link | `GET /workflow/links/:t`, `POST …/decide`; above the document type's threshold (₹25,000 for the sample document) `POST …/confirm`, signed in | ready, done, gone (410: lapsed, used, replaced), sign in first (401 or `REAUTH_REQUIRED`), refused (403: made for another person, or no longer active) |

**Roles.**
- **Invitation:** the brief names ITADM, but ITADM does not hold `iam.user.manage`, so it cannot invite anyone. HRMGR and SYSADM do. The fixture's invitations are sent by HR (`hr-d`, `hr-m`) on the sign-in server. The page itself needs no permission.
- **Offer:** sent by the first HR manager after the second approved it. The candidate opens it with no account.
- **Approval link:** the maker (PD) raises a sample document, and the approver (PM) makes a link for their own task. The unrelated requester is another PD. Above the threshold, the approver decides, signed in as themselves. The maker and the unrelated requester hold the link but are refused.

**Flags.** `ff.eng.p0403` (approval links) is on in the test servers. When it is off, every token gets the same 410, which this page shows as "cannot be used".

## The fixture

`e2e/p759-fixture.js` makes all the data through the real API, so tokens, hashes and audit records are made the way production makes them. Each size gets its own users or company:
- **Invitations:** the sign-in server (AUTH_MODE=iam, port 3101). Desktop and tablet use company 1; the phone uses company 2.
- **Offers:** the development-header server (port 3100), a company per size made with `hrCompany()`. It has a headcount plan, an approved requisition, and candidates interviewed, selected, offered, approved and sent.
- **Approval links:** port 3100, a company per size made with `company()`.

Lapsed links are made by moving their end date in the run's throw-away database.

Simulated conditions:
- **lost connection:** the request aborted;
- **slow:** the request answered after 1.5–2.5 s;
- **signed out:** above the threshold, `confirm` answers 401, as it does in sign-in mode for a device with no session.

## Results (probe, baseline → result)

`e2e/p759-probe.spec.js` records 43 entries at each size (14 invitation, 12 offer, 17 approval link). Each opens a fresh browser.

| Size | Controls under 44 px | Entries where the focus fell to the page body after something happened | Distinct tab titles | axe | Sideways overflow | Console errors |
|---|---|---|---|---|---|---|
| Desktop 1280×800 | 14 → 0 | 32 → 0 | 3 → 11 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 6 → 0 | 32 → 0 | 3 → 11 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 6 → 0 | 32 → 0 | 3 → 11 | 0 → 0 | 0 → 0 | 0 → 0 |

- **The focus count leaves out page loads of a usable page.** Those are `fresh`, `refresh`, `link-big` and a lapsed offer. A page load starts at the top, as any page does.
- **The small controls at baseline:**
  - the approval link's **Open My Approvals** (122×18, five entries) and **Sign in** (42×18);
  - on desktop only, the joining details' **Remove**, **Add emergency contact**, **Add family member** and **Add nominee** (28 px high, two entries).

| Probe entry | Baseline | Result |
|---|---|---|
| `invite-unreachable` (the look-up aborted) | "This invitation link is not valid. Check that you copied the whole link …": a lost connection read as a bad link | "Could not reach the server, so the invitation could not be checked. The link may still be good …", focused, with **Try again**; tab "Could not reach the server - ERP" |
| `invite-empty` | The browser's bubble; nothing on the page | "New password is needed." on the page; the field is marked (`aria-invalid`, described by the hint and the message) and focused; nothing sent |
| `invite-mismatch` | The message, not tied to the field; the focus on the button | The message tied to the field, marked and focused |
| `invite-weak` (the server refuses a common password) | The focus lost | The password field marked and focused; "Please correct the highlighted fields" read out |
| `invite-busy` | The button disabled, so the focus was lost | **Saving...** (`aria-busy`); the focus kept; a second press sends nothing |
| `invite-offline`, `invite-done` | The focus lost | The message and the result focused; tab "Your password is set - ERP" |
| `invite-used`, `-expired`, `-bad`, `-back` | The refusal with no way onward; tab "Accept your invitation" | The refusal, focused; "If you have already chosen your password, sign in with it." and **Go to sign-in** (44 px); tab "Invitation link cannot be used - ERP" |
| `invite-missing` (no token) | A request to `/invitations/` | No request; "not valid" |
| `offer-*` (every state) | Tab "Your offer" (no " - ERP"); no `id="main"`; layout from inline styles | Tab "Your offer - ERP" (or the state's own); `main#main`; the layout in `styles.css` |
| `offer-unreachable` | "Cannot reach the server …" with nothing to press | "… The link may still be good …", focused, with **Try again**, which brings the offer back with its heading focused |
| `offer-missing` | "No such API route." (the server's raw text) | No request; "This offer link is not complete. Open it again from the message you were sent …" |
| `offer-busy` | Both buttons disabled; the focus lost; no label change | **Accepting…** (`aria-busy`), focused; neither button sends again |
| `offer-accept`, `-decline` | The focus lost | The answer focused (`You accepted this offer. Welcome.` / `You declined …`) |
| `offer-respond-offline` | The error at the top of the page, above the offer, with the focus lost | The error by the buttons, focused |
| `offer-fresh` (phone) | The note's label beside a small field; dates `2027-01-03` | The label above the field; dates `03-Jan-2027`; the breakup table has a caption for screen readers |
| `link-unreachable` | Shown as a used link ("Cannot reach the server …" with **Open My Approvals**) | Its own state: "… It may still be good …", **Try again** and **Open My Approvals**, focused; tab "Could not reach the server - ERP" |
| `link-missing` | "No such API route." | No request; "This link has expired, was already used, or is not valid." |
| `link-reject` | The reason field appears; **Reject now** grey until 5 characters; the focus lost | The focus moves to the reason field. A reason that is too short is named ("Give a reason of at least 5 characters."), marked and focused; nothing sent |
| `link-busy` | **Approve** disabled with its label unchanged; **Reject** still pressable | **Approving…** (`aria-busy`), focused; Reject ignored meanwhile |
| `link-approve`, `-reject-done`, `-big-approver` | The focus lost; tab "Approve - ERP" | The result focused; tab "Approved - ERP" / "Rejected - ERP" |
| `link-big-other`, `-big-maker` | "This link was made for another person.", the focus lost | The same text, focused; nothing decided |
| `link-big-signedout` | "Sign in to continue. Sign in, then open this link again." (the server's text and the page's repeated); **Sign in** 42×18 | "This amount needs you to be signed in as yourself. Sign in, then open this link again.", focused; **Sign in** 44 px, to `/approvals` as before |
| `link-used`, `-expired`, `-bad` | **Open My Approvals** 122×18 | 44 px, focused message; tab "Link cannot be used - ERP" |

## Defects found at baseline and fixed

- **A lost connection read as a bad link.** On the invitation page it said the link was not valid. On the approval link it was drawn as a used link. The person was told to ask for a new one when theirs was still good. Now a failure that says nothing about the link (no answer, 5xx, 429) has its own state on all three pages, with **Try again**. Only 400, 404 and 410 say the link cannot be used.
- **The server's raw "No such API route."** showed for a link without its token (offer, approval link). Such a link is no longer sent to the server, and the page says it is incomplete.
- **The focus was lost after every answer, on all three pages.** Working buttons were disabled, and results replaced the buttons. The working button now keeps the focus (`aria-disabled` + `aria-busy`, a second press ignored) and says what it is doing. Every result, refusal and error takes the focus.
- **Checks were left to the browser's bubbles** on the invitation form, and the rejection reason was a grey button with no reason given. Both are now checked when sent: the message is on the page, and the field is marked and focused.
- **No way onward from a link that cannot be used** (invitation). It now offers **Go to sign-in**, for a person whose password is already set.
- **An answer refused because the offer was answered or lapsed meanwhile** left the stale offer on screen. The offer is now read again, so the page shows what holds now, and the refusal is read out by the buttons.
- **44 px:** **Open My Approvals**, **Sign in**, and the joining-details buttons on the offer page. This is scoped CSS: the shared `PrejoiningForm` is unchanged.
- **The tab** names each state, on every page.
- **Hard-coded English:** the invitation's "not valid" text, the approval's "Approved. Thank you." / "Rejected …", the offer's "(grade …)" and "Your joining details were saved …". All are now in the catalogue, in English and Hindi.

## Invariants checked

- **Entry and proof:**
  - the three `App.jsx` entries are unchanged, and each page draws before any sign-in, in either mode (unit test);
  - the token's parameter is unchanged (`token`, `token`, `t`);
  - every request goes through the same client with the same body (unit test).
  - Above the threshold, a decision still needs the signed-in person the link was made for. The unrelated requester and the maker are refused, and nothing is decided (spec, checked through the API). A device with no session is asked to sign in.
- **IAM (P759):**
  - **Onboarding only:** a person with no approved role who sets a password signs in to the welcome card only (spec).
  - **Revocation:** an invitation that HR takes back, or one that has lapsed, cannot be used. The refusal names nothing of the account (spec).
  - The server's password policy is still the judge: a common password is refused there. The page only checks for an empty field, a too-short one, or the two typed differently.
  - The audit of the acceptance is unchanged.
- **HR (P760):**
  - **Duplicate answers:** two presses send one answer (spec). An answer after HR recorded one is refused, and the record stays ACCEPTED (spec, API).
  - **Lapsed:** no buttons.
  - **Declined:** the link is used up, as before.
  - The brief's attendance invariants (location, rosters, punches) do not apply to this page. `e2e/attendance.spec.js` and `e2e/labour.spec.js` were run and pass.
- **ENG (P761):**
  - **Used once:** the link is gone on refresh and on Back (spec).
  - **Duplicate retries:** two presses send one decision. After a lost connection, the retry decides once: one MANAGER approval on the instance (spec).
  - **Reject needs a reason:** the server's rule is unchanged, and the client's minimum of 5 characters is kept.
  - The decision moves the workflow as before: REJECTED, or on to FINANCE (spec, API).

## Findings for the module owners (not changed here)

1. **`e2e/engg.spec.js:62` fails on desktop on the baseline build as well.** It fails at the same line (`getByTestId('cmp-file-right')` not visible, line 149) with the baseline build (`03d06d72`) and the result build. It passes on the phone. This is the drawing comparison of the engineering register: for the engineering owner.
2. **The brief's acceptance role for P759 (ITADM) cannot invite.** ITADM holds `iam.user.view` and `iam.user.suspend`, not `iam.user.manage`. The probe and spec use HRMGR, which holds it. For the IAM owner, if ITADM is meant to invite.
3. **The joining details (`PrejoiningForm`) still use the browser's bubbles** for their required fields (`offer-details-empty`: the focus goes to Gender, and nothing is written on the page). Its "Provident fund applies" row also sets the label far from its box on desktop. The form is shared with HR's candidate page, so it is left for the HR owner.
4. **Declining an offer is one press and cannot be undone.** The link is used up: reopening it says "not valid any more". A confirmation step would change the approved operation order. If wanted, it is a new behaviour, for the HR owner with its own acceptance plan.
5. **The approval link shows the raised-by username (`ald-maker`) and the step code (`MANAGER`).** That is the data `GET /workflow/links/:t` returns. Display names would be a server change, for the ENG owner.
6. **Telugu.** The `iam` and `eng` areas have no Telugu files, and `hr`'s lacks the offer page. The new text is in English and Hindi, like its neighbours.
7. **`approveLink.thenOpenThisLink` is no longer used.** The sign-in request is now one sentence. The key is left for whoever owns the locale clean-up.
8. **The signed-out case above the threshold** is simulated on the development-header server (`confirm` answers 401). The sign-in server has no maker for the sample document. The server side of the case (`REAUTH_REQUIRED`, the refusal for another person, use once) is covered by `tests/workflow-inbox.test.js` T-03, which passes.

## Checks run

- `e2e/adm-p759.spec.js` (ctr config, both servers): **15/15**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **The invitation:**
    - checked fields (empty, too short, typed differently), with nothing sent;
    - a common password refused by the server;
    - the connection lost;
    - working (one request for two presses);
    - done (focused, tab);
    - refresh and Back show the used link;
    - **Go to sign-in**, then a sign-in that lands on the onboarding welcome only.
  - **The links that cannot be used:** lapsed, taken back by HR, not valid, without a token (no request); the server out of reach, then **Try again**.
  - **The offer:**
    - dates and 44 px;
    - working (one answer for presses on both buttons);
    - the answer focused, and the joining-details buttons 44 px;
    - refresh;
    - answered meanwhile by HR;
    - the connection lost, then a retry;
    - declined, then reopened;
    - lapsed;
    - out of reach, then **Try again**;
    - without a token.
  - **The approval link:**
    - Reject with a short reason, then a good one (REJECTED, checked through the API);
    - used once;
    - working (one decision);
    - a lost connection, then one decision (FINANCE);
    - lapsed;
    - out of reach, then **Try again**;
    - without a token.
  - **Above the threshold:** the unrelated requester and the maker refused (nothing decided); nobody signed in, asked to sign in (44 px, to `/approvals`); the approver decides, then the link is gone.
  - Each test checks for no sideways overflow and no console errors.
- `tests/links-p759-scope.test.js`: **pass**.
  - Every key the pages use exists in English and Hindi, with the same blanks.
  - The known wording is kept.
  - The same public requests are made from the same place, and the threshold rule is unchanged.
  - A refusal names nothing of an account.
  - A lost connection is not treated as a bad link, and no working button is disabled.
  - The invitation form is checked by the page.
  - The `App.jsx` entries are unchanged.
  - The new CSS is scoped to these pages and uses tokens only.
- **Existing specs** on the result build (local config, desktop and phone): `users` (the invitation flow), `inbox` (the approval link), `sod`, `documents`, `engg`, `attendance` and `labour`. Result: 49 passed, 4 skipped, 1 failed, which is finding 1 (the same at baseline).
- **Unit tests:**
  - access-client, authz-api, documents, eng-pack37, attendance-register, attendance;
  - workflow-inbox, recruitment, users-api, client-route-permissions;
  - shell, shell-api, shell-p757-scope, i18n-api, i18n-lint, i18n-words, design-literals, ui-v3;
  - the new scope test.

  **123/123.**
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - design literals: `{"colours":1,"lengths":532}`, unchanged (the new rules use tokens only; the offer page's inline style is gone);
  - `ui_v3_audit`: 756 pages;
  - isolation audit: 489 specs, 0 writes into company 1 (it now knows `offerCompany` and `linkCompany` of the new fixture);
  - route check (5 333 routes) and permission audit OK.
- ESLint clean (whole repository); `tsc` clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these pages, and no stored visual baseline covers them. The result screenshots (`result/`) follow the CLS report defaults. The baseline is in `baseline/`.

## Commits

- The baseline build is `03d06d72` (the branch after P757–P758).
- The implementation, spec, fixture, probe, unit test and baseline are commit `1bc5a1a1`.
- The result probe and this report are the commit after it.

## Next dependency

None blocks these pages. Finding 1 is for the ENG owner, findings 2 and 3–4 for the IAM and HR owners, and the visual approval is pending. Next: P762–P763 (`/verify`, `/verify/*`).
