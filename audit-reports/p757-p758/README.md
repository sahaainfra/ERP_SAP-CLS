# P757–P758 The Shell's Entry and the Sign-in Gate

Two parts of the same entry point:
- **P757** `/` (`Shell` in `src/client/App.jsx`, part 03.05, W03 / M-UI). Acceptance roles:
  - authorized staff (PM);
  - a field user (SE), who lands on the field home.
- **P758** `/` (`LoginPage` in `src/client/modules/iam/pages/LoginPage.jsx`, part 02.01, W02 / M-IAM). Acceptance role: the IT administrator (ITADM), a privileged role that must set up its second step.

The round ran on the sign-in server (AUTH_MODE=iam, port 3101, `scripts/e2e_iam_server.mjs`), with a fresh database for each run.

No server code, route, permission, flag or role changed. Each request the P758 brief names is still made from the same place, with the same body:
- `/auth/mfa/enrol/begin`
- `/auth/captcha`
- `/auth/login`
- `/auth/mfa/verify`
- `/auth/mfa/send`

The changes are in five places:
- the two pages;
- the sign-in strings (`iam/strings.js`, English and Hindi);
- the shell's strings (English, Hindi and Telugu);
- `platform/api/auth.js`, which now records why a session ended;
- `styles.css`, with rules scoped to `.login-page` and `.shell-recover`.

The static `<title>` of `index.html` changed from "Feature Flags - ERP" to "Construction ERP".

The baseline build is `3a4e8a70`. None of the files this round touches changed between it and `e4bdb9a1`, the main branch after P756, so it is the same entry point. The implementation, probe, spec, unit test and baseline are commit `e99dd37c`. The result probe and this report are the commit after it.

## The fixture

`scripts/e2e_iam_server.mjs` adds accounts for each size: desktop and tablet in company 1, the phone in company 2.
- **For the probe**, `entry-<name>-<size>-<d|m>`:
  - staff (PM), field (SE), new (no role), off (disabled);
  - revoke, mid, exp and down (PM), whose roles, status or session change during the probe;
  - it (ITADM), deep (SE).
- **For the spec**, the same kinds of account under `gate-…`, so the two can run together.

Simulated conditions in the probe and the spec:
- **refused:** a wrong password, a disabled account (one answer for both);
- **lost connection:** the sign-in request aborted;
- **slow:** the sign-in answered after 1.5 s;
- **expired:** the session ended on the server while a page is open. The spec revokes the session's rows, as an administrator's forced sign-out does; the probe answers 401 to every call, the refresh included.
- **unreachable:** `/core/session` answers 503. The service worker is blocked for this one person: its kept copy would otherwise answer for the server.
- **roles taken away:** between two visits;
- **disabled during a session:** then a reload;
- **Back after signing out.**

## Results (probe, baseline → result)

`e2e/p757-probe.spec.js` recorded 20 entries at each size. It records the sign-in screen and the recovery screen, and also the first signed-in page (Home, Field Home, Welcome, My Sessions), which belongs to other parts.

| Size | Small controls on the sign-in and recovery screens | Entries with the focus lost | Sign-in screens with a wrong tab title | axe | Sideways overflow | Console errors |
|---|---|---|---|---|---|---|
| Desktop 1280×800 | 45 → 0 | 12 → 2 | 13 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 45 → 0 | 12 → 2 | 13 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 45 → 0 | 12 → 2 | 13 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

- **The 2 entries without focus** are the two reloads of a signed-in page (`staff-refresh`, and `revoked` after its roles were taken away). A reload starts at the top of the page, as any page load does. The focus moves only when the person arrives from the sign-in screen.
- **The small controls at baseline:**
  - **English** and **हिन्दी** (20 px high);
  - **Forgot password?** (20 px);
  - the **Remember this device** row (20 px).

  At baseline they were small on every sign-in screen. The links **Use a backup code**, **Sign in with password instead** and **Send a code to my phone** share the same rule.
- **The signed-in pages' own controls are unchanged, entry by entry.** Home's widget **Refresh** and **Open** buttons, its calendar's **Previous/Next month**, the breadcrumb's **Home** and **Add to favourites** are left for those pages' rounds.

| Probe entry | Baseline | Result |
|---|---|---|
| `fresh` | Tab "Feature Flags - ERP" | Tab "Sign in - ERP"; the page in `lang="en"` |
| `empty` (Sign in with nothing typed) | The browser's bubble; nothing on the page; no message to read out | "Username, email or mobile is needed." on the page, the field marked (`aria-invalid`, described by the message) and focused; nothing sent |
| `wrong`, `disabled` | "Sign-in failed. Check your details …"; the focus lost to the page's body | The same message for both (a disabled account is not named); the message takes the focus |
| `offline` | "Cannot reach the server. Check your connection and try again."; the focus lost | The same message, focused |
| `busy` | **Sign in** disabled, its label unchanged; the focus lost | **Signing in…** (`aria-busy`), the focus kept on it; a second press sends nothing |
| `forgot` | Tab "Feature Flags - ERP" | "Reset password - ERP" |
| `it` (ITADM) | The authenticator set-up; tab "Feature Flags - ERP" | "Set up your authenticator - ERP"; an empty code says "Code is needed." (spec) |
| `staff`, `field`, `new`, `deeplink`, `it-done` | The page drawn, the focus left on the body | The focus on the page's heading once it is drawn |
| `deeplink` (`/account/sessions?tab=devices`) | Kept through the sign-in | Kept, the filter included (unchanged) |
| `expired` | "You were signed out. Sign in again."; tab "My Sessions - Account - ERP", naming a page the person no longer sees | "You were signed out. Sign in again to go back to the page you were on."; tab "Sign in - ERP". Signing in returns to the page (spec). |
| `back` (signed out, then Back) | "You were signed out. Sign in again.", as if the server had ended it; tab "My Sessions & Devices …" | "You signed out."; tab "Sign in - ERP". Back shows the sign-in again, nothing of the page. |
| `unreachable` | The old top bar (ERP, Theme, the name, Sign out) above a level-2 "Could not reach the server" with the server's raw "The service is unavailable."; no focus; tab "Feature Flags - ERP" | One screen: "Could not reach the server" as the page's heading, focused. Then "The server did not answer, so no page can open. Try again in a moment. If it keeps failing, tell IT.", the correlation ID, **Try again** (says "Trying again…" while it works) and **Sign out**. Tab "Could not reach the server - ERP". When the device is offline it says so instead. |
| `hindi` | Tab "Feature Flags - ERP"; the page left in `lang="en"` | "साइन इन करें - ERP"; `lang="hi"`. The way back is always **English**, in its own words. |
| `revoked` (roles taken away, then a reload) | `/welcome`, nothing of `/site/dprs` | The same (unchanged) |
| `disabled-mid` (disabled, then a reload) | The sign-in screen | The same (unchanged) |

## Defects found at baseline and fixed

- **The tab named the wrong page.** Every sign-in screen said "Feature Flags - ERP", the static title of `index.html`. After an ended session it named the page the person could no longer see. Each step now names itself, and the recovery screen names itself.
- **Nothing to read when nothing was typed.** The browser's bubble was the only answer: it is not on the page and not read out. The form is now checked when sent, and the message, the mark and the focus go to the field.
- **The focus was lost after every answer.** After a refusal, a lost connection or a slow sign-in, and on the page signed in to, the focus fell back to the page's body.
  - A refusal now takes the focus.
  - The working button keeps it, by not being disabled; a second press is ignored instead.
  - The page signed in to gives it to its heading once it is drawn, and again if the page draws the heading anew (for up to 10 s, unless the person has moved).
- **The working button did not say it was working.** It was disabled with "Sign in" on it. It now says **Signing in…** (**Please wait…** on the other steps).
- **The person's own sign-out read as a forced one.** Both said "You were signed out. Sign in again." The person's own act now says "You signed out." A session the server ended (or that ran out) says the page comes back after signing in, which it does: the address is kept.
- **The unreachable state was the old layout.**
  - It drew the old top bar with a theme menu, had a level-2 heading and no focus, and showed the server's raw message.
  - It is now one task: a focused heading, plain text (or "This device is offline …"), the correlation ID, **Try again** that says it is trying, and **Sign out**.
  - Nothing of the person's pages is drawn. In development mode the identity bar stays, since a wrong identity is a common cause.
- **The Hindi screen was marked as English.** The page kept `lang="en"`, so a screen reader read the Hindi as English. It now sets the page's language while it is shown, and puts the previous one back after.
  - Doing so made the shared text follow Hindi, and the **English** button turned into "अंग्रेज़ी" (found by the spec on the tablet). Each language is now offered in its own words, with its own `lang`.
- **44 px:** the language choices, the text links (Forgot password, a backup code, the password instead, a code to the phone) and the remember row.

## Invariants checked

- **Entry and redirect:**
  - `/` lands on Home for staff, the field home for a field role (flag `ff.ui.p0306`), and Welcome for a person still being onboarded;
  - old addresses go to their new pages (`useLegacyRedirect`);
  - all three are unchanged (unit test, spec, probe).
- **Deep links and filters:** an address with its filter is kept through the sign-in and a refresh. A session that ended returns to its page after signing in again (spec).
- **Signed-in entry and auth mode:**
  - the development mode still goes straight to the shell, with its identity bar;
  - the sign-in mode shows only the sign-in screen until there is a session;
  - a refresh resumes the session;
  - `sod` and `a11y` (development mode), `pwa`, `account-sessions`, `p039` and `p040` (sign-in mode) pass.
- **Data isolation:**
  - signing out leaves nothing of the page: Back shows the sign-in screen, no menu and none of the page's text (spec);
  - the cache is still emptied before a new session is announced;
  - roles taken away leave only the welcome page (spec, probe);
  - the company switcher is unchanged.
- **IAM (P758):**
  - one answer for every refusal: a disabled account and a wrong password read the same (spec). The client's own checks only say a field is empty, too short, or not a 4–8 digit PIN;
  - the privileged role still must set up its second step, and its backup codes are shown once;
  - a session the server ended is still refused at once;
  - nothing about lock-out, the question after repeated failures, session expiry or the audit of sign-ins changed.

## Findings for the module owners (not changed here)

1. **Two existing sign-in-mode tests fail at baseline as well.** The same 4 failures occur with the baseline build and the result build, in the same order and with the same messages, for `e2e/signin.spec.js` and `e2e/account-security.spec.js` (local config, desktop and phone):
   - `account-security.spec.js:79` "password validation, interrupted submission and single retry": `password-notice` stays empty after the held request is released.
   - `signin.spec.js:178` "Authentication Policy and Login History": `user-itadm-…` does not read "Enrolled".
   - `signin.spec.js:49` on the phone: "Too many attempts from this address". The server's per-address limit is reached by the specs before it.

   These are for the IAM owner. They have nothing to do with the screens changed here.
2. **The sign-in screen has no Telugu.** `STRINGS` holds English and Hindi only, as part 02.01 specified (field users sign in here). Telugu would be a new capability, so it is left for the IAM owner. The shell's new text has all three languages.
3. **`login.english` in the iam locale files is no longer used.** The language choices are written in their own words now. The key is left in place for whoever owns the locale clean-up.
4. **The signed-in pages' own small controls.** Home's widget **Refresh** (38×28) and **Open** (51×24), its calendar's **Previous/Next month**, the breadcrumb's **Home** (35×17) and **Add to favourites** (149×28) are part of those pages and the shared page header. They are counted in the probe but are not part of this round.
5. **The stored visual baselines of `/`.** The sign-in screen and the recovery screen look different (44 px links, the recovery card), so their images need the reviewed update: `npm run test:visual:update` with `VISUAL_ROUTES_FILE` naming them. That update belongs to the visual approval this report leaves pending.

## Checks run

- `e2e/adm-p757.spec.js` (ctr config, sign-in server): **12/12**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **The IT administrator (P758):**
    - the tab and the language; the focus in the first field; 44 px targets;
    - nothing typed, then no password: named, marked, focused, and nothing sent;
    - a wrong password and a disabled account, one answer, focused;
    - a lost connection; **Signing in…**, kept focused, and one request for two presses;
    - the authenticator set-up (its tab, an empty code checked), the backup codes, then the page's heading focused.
  - **Hindi:** the page, the tab and `lang` in Hindi; an empty field said in Hindi; **English** in its own words; English again.
  - **Staff and a field user (P757):**
    - a deep link with its filter kept through the sign-in and a refresh; the heading focused;
    - a second page, then "You signed out."; Back shows the sign-in screen and nothing of the page;
    - a field user lands on `/field`, its heading focused.
  - **Recovery:**
    - a session ended on the server: the notice and tab, then back to the page after signing in;
    - the server unreachable: the screen, its focused heading and tab, no menu, 44 px **Try again** and **Sign out**, then **Try again** back to the page;
    - roles taken away: only Welcome, no DPR in the menu.
  - Each part checks for no sideways overflow and no console errors.
- `tests/shell-p757-scope.test.js`: **pass**.
  - English and Hindi have the same keys and blanks; the shell's new text exists in three languages.
  - "You were signed out. Sign in again …" keeps the first words a forced sign-out is known by.
  - The client's checks name no refusal reason; the languages are written in their own words.
  - A session the server ended and the person's own sign-out are told apart.
  - The landing rule and the legacy redirect are unchanged; the recovery screen draws no page.
  - Each request of the brief is still made; every form is checked by the page and every field can be marked; no "Feature Flags" title.
- **Existing specs** on the result build (local config, desktop and phone): `sod`, `a11y`, `pwa`, `account-sessions`, `p039-elevation-iam` and `p040-approvals-iam` pass. For `signin` and `account-security`, see finding 1: the same 13 pass and the same 4 fail at baseline and after.
- **Unit tests:** client-route-permissions, device-api, access-client, authz-api, shell, shell-api, device, i18n*, design-literals, ui-v3*, tst-p756 and the new scope test, **79/79**.
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - design literals: `{"files":43,"colours":1,"lengths":532}`, unchanged (the new rules use tokens only);
  - `ui_v3_audit`: 756 pages;
  - isolation audit: 487 specs, 0 writes into company 1;
  - route check (5 333 routes), flag check (281 flags) and permission audit OK.
- ESLint clean (whole repository); `tsc` clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these screens. The result screenshots (`result/`) follow the CLS report defaults. The baseline is in `baseline/`.

## Next dependency

None blocks these screens. Finding 1 is for the IAM owner, finding 5 for the visual approval. Next: whatever briefs follow P758.
