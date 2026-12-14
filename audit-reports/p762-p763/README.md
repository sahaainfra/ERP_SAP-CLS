# P762–P763 The Public Verification Page

One component, two addresses. `App.jsx` draws it before any sign-in, in either mode:
- **P762** `/verify`: a code typed by hand.
- **P763** `/verify/<code>`: the address the document's QR code carries.

Both are `VerifyPage` (`src/client/modules/eng/VerifyPage.jsx`, part 04.12, W02 / M-ENG). The code is the proof: nobody signs in, and no session header is sent.

`PROMPT-CONTRACT.md` and the execution guide are not in the repository. This round follows the P759–P761 report and the repository's Playwright patterns.

## What the page calls

| Request (public, no session: `plain()` in `src/client/platform/signatures/api.js`) | Answers |
|---|---|
| `GET /api/v1/verify/:code` | 200 with `status`: VALID, SUPERSEDED, CANCELLED, INVALID (the stored file no longer matches its record) or UNKNOWN. Also `found`, `message`, and the fields the company made public (type, number, version, issuer, issued on, signers). 404 when the code's company keeps `ff.eng.p0412` off. |
| `POST /api/v1/verify/:code/file` (the PDF as the body) | 200 with `file.match`, `file.message`, `file.fingerprint`; the file is not stored |

Neither the server nor the API client changed.

## Roles, flag and data

- **Maker:** the procurement manager (`PROCMGR`) generates the purchase order.
- **Approver:** the project manager (`PM`) signs it (`APPROVAL`).
- **Unrelated requester:** whoever holds the paper. They open the page with no account and no headers. The spec checks that no request carries `x-erp-*`, `authorization` or a cookie.
- **Flag:** `ff.eng.p0412` (signatures and the public check) is on in the test server. The "switched off" case signs a document first, then turns the flag off for that company.

## The fixture

`e2e/p762-fixture.js` works through the real API on the development-header server (port 3100), with a company per size made with `company()`:
- `document()`: the system administrator approves the record, the maker generates the order, and the approver signs it (or leaves it unsigned).
- `supersede()`: generates version 2 with a reason.
- `cancel()`: the approver cancels the document.
- `content()`: the issued PDF, as the holder of the paper has it.
- `switchOff()`: a company-level flag row.
- `tamper()`: changes the stored file's hash in the run's throw-away database. This is the only case made in the database directly.

Simulated conditions:
- **lost connection:** the request aborted;
- **slow:** the answer delayed 1.5–2.5 s;
- **server down:** a 503 from the route;
- **a refusal:** a 400 with a reference.

## Results (probe, baseline → result)

`e2e/p762-probe.spec.js` covers 25 entries per size: 9 typed (P762), 12 by address (P763) and 4 comparing a file.

| Size | Controls under 44 px | Outcome focused after an action (8 entries) | Focus on the body after an action | Distinct tab titles | Raw "Failed to fetch" | axe | Sideways overflow | Console errors |
|---|---|---|---|---|---|---|---|---|
| Desktop 1280×800 | 0 → 0 | 0 → 8 | 4 → 1 | 1 → 8 | 3 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 0 → 0 | 0 → 8 | 4 → 1 | 1 → 8 | 3 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 0 → 0 | 0 → 8 | 4 → 1 | 1 → 8 | 3 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

How the columns are counted:
- **Outcome focused:** `verify-typed`, `-unknown`, `-busy`, `-unreachable`, `-server-error`, `file-match`, `-mismatch` and `-offline`. At baseline, the focus stayed on the code box or fell to the page body.
- **Focus on the body:** the remaining entry is `file-busy`, taken while the comparison is still running. `setInputFiles` does not focus the file box.
- **Not counted:** pages opened from a QR code keep the focus at the start of the page on purpose. Nothing was done there yet.

| Probe entry | Baseline | Result |
|---|---|---|
| `verify-fresh` | **Check** greyed out (`disabled`) until something is typed | **Check** always pressable; tab "Verify a document - ERP" as before |
| `verify-empty` | Enter does nothing, and nothing is said | "Type the code printed under the QR code, or scan the QR code." The box is marked (`aria-invalid`, described by the message) and focused. Tab "Check the code - …". Nothing sent |
| `verify-short`, `code-malformed` | The message, not tied to the box; tab unchanged | The same words (kept), tied to the box, in the error colour; tab "Check the code - …"; nothing sent |
| `verify-typed` | VALID, but the address stays `/verify` and the focus stays in the box | VALID, the result's heading focused; the address becomes `/verify/<CODE>` (no new history entry); tab "Genuine and current - Verify a document - ERP" |
| `verify-typed-refresh` | The result gone: an empty form | The same result, from the address |
| `verify-busy` | **Check** disabled while working | **Checking…** (`aria-busy`); the focus kept; a second press sends nothing (spec) |
| `verify-unreachable`, `code-unreachable` | "Failed to fetch" (the browser's words) | "The check could not be made: the connection or the server is not answering. Nothing about the document is known yet." It is focused (after an action), with **Try again** (44 px); tab "Could not check - …" |
| `verify-server-error` (503) | "The service is unavailable. (reference …)" with nothing to press | Handled as above. 429 and 5xx mean the check was not made, not that the code is bad |
| `code-flag-off` | An error, "No document of this system carries this code. (reference …)", drawn differently from a code nobody issued | Drawn exactly like a code nobody issued: **Not found** with the server's sentence, so the page does not tell the two apart |
| `code-valid`, `-lowercase`, `-unsigned`, `-superseded`, `-cancelled`, `-tampered`, `-unknown` | Correct statuses; the tab always "Verify a document - ERP" | The same statuses; the tab names each one; a small-letter address is rewritten in capitals; the signer table's phone captions come from the catalogue |
| `file-match`, `file-mismatch` | The answer in plain text; the focus lost; a mismatch looked like a match | The answer in a green or red box, focused (`role="status"`) |
| `file-offline` | "Failed to fetch"; the focus lost | "The file could not be compared … Your file was not stored.", focused, with **Try again**, which sends the same file again |

**Probe note.** After the baseline, the probe's `check` helper was changed to wait for an answer on the page before going on. `networkidle` returns at once when the page is already idle. This matters only for `verify-typed-refresh`. At baseline that entry could not keep its result in any case: `verify-typed` shows the address still at `/verify` after the answer. No other entry changes. The `verify-busy` snapshot is taken as the slow answer arrives, so the working state is checked in the spec instead.

## Defects found at baseline and fixed

- **The browser's "Failed to fetch"** was the whole message when the connection or the server failed, for the code and for the file. It is now the page's own words, with **Try again**. A 5xx or 429 also counts as "could not check". Only an answer from the server says anything about the code.
- **A typed code's result could not be refreshed or shared.** The address stayed `/verify`. It now becomes `/verify/<CODE>` through `history.replaceState`, so Back still leaves the page as before.
- **The file was compared with whatever was in the code box.** If someone edited the box after a check, the file went to `/verify/<the new text>/file`. It is now compared with the code the result on screen belongs to (spec).
- **A switched-off company's code looked different from an unknown code** (an error with a reference, instead of **Not found**). The server sends the same sentence for both, so they now look the same.
- **An empty code was answered by a greyed-out button**, with no words and the focus lost. **Check** now stays pressable: an empty code is answered on the page and the box is focused. While working, it keeps the focus (`aria-disabled` + `aria-busy`), and a second press is ignored.
- **The focus was never moved.** The result, the refusal, "could not check" and the file's answer each take it after an action.
- **The tab** was the same in every state. It now names the status or the problem.
- **Hard-coded English** in the page:
  - the five status labels;
  - the code-shape message;
  - " (reference …)";
  - the signer table's phone captions (`data-label`).

  All are now in the catalogue, in English and Hindi.
- **`.error` has no style rule** anywhere in the application, so wrong-code messages and a file mismatch were plain body text. The page now scopes its own (see finding 2).

## Invariants checked

- **Entry and proof:**
  - `App.jsx` still sends `/verify` and every `/verify/*` address to this page, before any session (unit test);
  - the two requests, their paths and their lack of session headers are unchanged (unit test, and the spec checks each request's headers);
  - a code still has to match `^[A-Z0-9]{8,24}$` after it is trimmed and capitalised, and a code of the wrong shape is never sent (spec).
- **Versioned document access:**
  - an earlier version reads **Superseded**;
  - a cancelled one reads **Cancelled**;
  - a changed file reads **Do not rely on this**;
  - only the fields the company made public are shown (the supplier's name never appears: spec).
- **Duplicate retries:** two presses send one check (spec). **Try again** repeats the same check, or the same file, once.
- **Maker and approver:** the order is generated by the maker and signed by the approver through the real API. An unsigned order says "Nobody has signed this document yet."
- **Not applicable to this page:** the module's draft / submit / return / resubmit / approve, delegation, escalation and Excel import / export. The page only reads. `tests/documents.test.js` and `tests/eng-pack37.test.js` were run and pass, as do `e2e/documents.spec.js` and `e2e/engg.spec.js`.

## Findings for the module owners (not changed here)

1. **The server's sentences are English only.** These are `message` for each status and the file comparison's sentence ("The file is NOT the document that was issued …"). A Hindi reader gets a Hindi label beside an English sentence. Translating them needs either message codes in the API or text from the catalogue on the server. For the ENG owner.
2. **`.error` has no rule in `styles.css`.** Other pages use it too, for example `ReasonCodesPage` and `WorkflowInstancePage`, and their messages render as plain text. This page now styles its own, scoped. A shared rule (or moving those pages to `.field-error` or `fb-banner-error`) is for the design-system owner.
3. **The signer is shown by the name the server returns.** In the fixture that is the development username (`e2e-pm`). With the sign-in server it is the person's name. No change is needed unless the ENG owner wants display names checked.
4. **The file box's own "Choose File" text** is the browser's, in the browser's language. That is normal for `input type=file`, and it is labelled "Your file (PDF)".
5. **Telugu.** The `eng` area has no Telugu file. The new text is in English and Hindi, like its neighbours.
6. **The isolation audit** did not know `verifyCompany`, so it counted the new spec and probe as "only read company 1". It now does: 467 specs make their own company (was 465), and 9 only read company 1 (was 11).

## Checks run

- **`e2e/adm-p762.spec.js`** (ctr config): **12/12** at desktop 1280×800, tablet 768×1024 and phone 360×740. It has four tests:
  - **typed by hand:**
    - empty and too short, marked and focused, with nothing sent;
    - small letters capitalised;
    - slow: one request for two presses, **Checking…**, the focus kept;
    - the result focused, the address and the tab;
    - refresh;
    - unknown;
  - **could not check:**
    - aborted, then 503: **Try again**;
    - back: the result focused;
    - a 400 refusal in the server's words with its reference;
  - **the QR address:**
    - current, small letters, unsigned, superseded, cancelled, changed, unknown and switched off, each with its tab;
    - the wrong shape: nothing sent;
    - the focus left alone on arrival;
    - Back;
  - **the file:**
    - the same file, focused, even after editing the code box;
    - changed;
    - the connection lost, then **Try again**.
- **The probe:** `e2e/p762-probe.spec.js`, baseline and result at three sizes; screenshots in `baseline/` and `result/`.
- **Unit tests:** 80, all passing, in 16 files:
  - `tests/verify-p762-scope.test.js`, 4 tests: keys in English and Hindi, the unchanged requests and entry, the reachability rule and `aria-busy`, the scoped CSS;
  - `links-p759-scope`;
  - `documents`, `eng-pack37`;
  - `signatures`, `signatures-scope`, `templates`, `w06-cls-checks`;
  - `i18n-words`, `i18n-lint`, `i18n-api`;
  - `design-literals`, `design-tokens`, `design-token-usage`;
  - `ui-v3`, `client-route-permissions`.
- **Existing browser specs** (local config, desktop and phone): `signatures`, `documents`, `engg`. 19 passed, 1 skipped.
  - `engg.spec.js:62`, which failed on desktop in the P759 round (finding 1 there), passed this time.
- **Ratchets:**
  - hard-coded text: 785, unchanged;
  - design literals: `{"colours":1,"lengths":532}`, unchanged (the new rules use tokens; the 1 px border is the allowed hairline);
  - `ui_v3_audit`: 756 pages;
  - route check: 5 333 routes OK;
  - permission audit OK, with the existing warning that the baseline awaits a checker;
  - isolation audit: 491 specs, 0 writes into company 1.
- **Static checks:** ESLint clean (whole repository); `tsc` clean; build OK.

## Visual score

Pending approval. No approved page-and-device pair is recorded for this page, and no stored visual baseline covers it. The result screenshots are in `result/`; the baseline is in `baseline/`.

## Commits

- The baseline build is `66bd0589` (the branch after P759–P761).
- Commit `49521eff` holds the implementation, spec, fixture, probe, unit test and baseline.
- The commit after it holds the result probe, the probe's answer wait, the isolation-audit name and this report.

## Next dependency

Nothing blocks this page. Finding 1 (translated server sentences) is for the ENG owner, finding 2 (a shared `.error` rule) for the design-system owner, and the visual approval is pending.
