# P744–P746 Retention & archival, help & support and the support desk

Three routes (parts 29.07–29.08), one reviewed diff:
- **P744** `/admin/archive` (`RetentionArchive` in `admin/Archive.jsx`, Form). Permission `adm.archive.view`. Flag `ff.admin.p2907`. Acceptance roles: the IT administrator (ITADM: reads the archive) and the independent maker-checker of each step. SYSADM sets the policies and makes the jobs, which the auditor (AUD) approves. AUD places the holds and proposes the disposals and erasures, which a director (DIR) decides.
- **P745** `/help` (`HelpCenter` in `admin/HelpCenter.jsx`, Form). Permission `hd.ticket.raise`. Flag `ff.admin.p2908`. Acceptance roles: the person who raises a ticket (SE) and the support team that works it (ITADM). Only the raiser may rate a ticket.
- **P746** `/admin/support` (`SupportDesk` in `admin/SupportDesk.jsx`, Overview). Permission `hd.ticket.work`. Flag `ff.admin.p2908`. Acceptance roles: ITADM and a second ITADM, as two agents on one ticket. A data correction is approved by the data's owner, and for financial modules then by the auditor; the agent may not implement it.

The three pages use the shared `admin/adminParts.jsx` (from P737–P740). The support desk reuses the help page's ticket view (`TicketView`), so the two pages show a ticket the same way. The 44 px layout of `masters.css` now also covers `.adm-arc`, `.adm-hd` and `.adm-sd`.

The baseline is `5598ad06` (main after P741–P743, PR #164). The implementation, spec, unit test and this report are commit `COMMIT_SHA`; that SHA was filled in by the commit after it. No server code changed, and no role gains or loses access.

## The fixture

`e2e/az-fixture.js` (`azWorld`) builds one company per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Flags and gates:** `ff.admin.p2907` and `p2908`; the G1 and G2 gates. One user for each of 11 roles (SYSADM, ITADM, DIR, CFO, AUD, ACCMGR, HRMGR, FINEX, PM, SE and X-CLI), plus a second ITADM as the other agent.
- **Archival:**
  - a project with four approved daily progress reports: three of January 2015 and one of March 2016;
  - SYSADM's policy for these reports: archived 12 months after their date, kept 8 years, then disposed;
  - an auditor's legal hold on the second report;
  - a first job (before 2015-12-31), approved by the auditor: 2 archived, 1 skipped on hold;
  - a second job, waiting for the auditor;
  - a disposal of the two archived reports, proposed by the auditor and waiting for the director;
  - a former employee (left in 2012) and an active one, for the erasure checks;
  - no policy for journals.
- **Help:**
  - a published article on `/help` and a draft article;
  - ticket t1: SE, a bug, High priority, raised from `/home`;
  - ticket t2: PM, a data correction, assigned by ITADM, with a correction of an employee's record waiting for its owner (HRMGR);
  - ticket t3: SE, a how-to, resolved by ITADM and ready to rate;
  - ticket t4: FINEX, Urgent, with its SLA due an hour ago (past SLA).
- **Synthetic responses in the spec:**
  - **no data:** a search of the archive with no match; a knowledge-base search with no match; a queue team with no ticket; an agent with nothing assigned; satisfaction with no rating in 30 days;
  - **denied:** HRMGR on the archive, X-CLI on help, AUD on the support desk (each with no menu entry);
  - **limited connectivity:** a hold and a ticket whose first answer is lost (the request reaches the server, then the network drops). Sent again, the same draft key gives **one** hold and **one** ticket;
  - **conflicting version or duplicate:**
    - a job approved meanwhile (409, **Reload**);
    - a ticket resolved meanwhile by the other agent (409, the text kept, **Reload**);
    - a record that does not exist, said on its field;
    - an erasure refused by its checks.

## Results (probe, baseline → result)

`e2e/p744-probe.spec.js` checked 67 role-and-route entries at each size. On both sides 58 open the page and 9 are refused. Every role's menu is the same at baseline and after (no menu or state differs).

| Size | Controls under 44 px | axe violations | Sideways overflow | Console errors | "Something went wrong" |
|---|---|---|---|---|---|
| Desktop 1280×800 | 8 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 5 → 0 |
| Tablet 768×1024 | 8 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 4 → 0 |
| Phone 360×740 | 8 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 4 → 0 |

The 8 at baseline are the guide's task links, which were 18 px tall. The generic errors at baseline are explained in the table below.

| Probe entry | Baseline | Result |
|---|---|---|
| `archive` (SYSADM, ITADM, AUD, DIR, CFO) | Four tiles with no definition, scope or date; tabs without a panel | "This company · as of … (IST)", with the figures as a decision order (holds, policies, archived, disposed) and each one's definition. **Show the figures as a table** gives the exact values per class and the project holds, with the totals. |
| `policy-empty` | Desktop: "Something went wrong · Some fields are invalid" with a correlation ID | A focused summary linked to months, years and legal basis; nothing saved. "Archived after its retention ends" is said before sending. |
| `jobs` / `-preview` / `-send-empty` | The preview count only; Create disabled until a reason | "n record(s) are due; m on legal hold will be skipped. Cut-off: …"; "Counting…" while it counts, and a failed preview is said. The reason is checked on press. |
| `jobs-approve` / `-reject-empty` | Reject disabled until a comment | The comment is checked on press. A job decided meanwhile is 409 and offers **Reload**. |
| `holds` / `-empty` / `-release-empty` | Place and Release disabled; a missing record gave a generic error | Record id and reason are checked on press. A record that does not exist, or one already on hold, is said on the record-id field, with the values kept. The release reason is checked per hold. "n active legal hold(s) of this company." |
| `records` / `-none` / `record` / `record-missing` | A blank list for no match; a missing record gave "Something went wrong" | "Showing n of N archived record(s) of this company, newest first"; "Nothing archived matches …" with **Show all archived records**; "That archived record does not exist" with the way back. The snapshot table has a caption and scrolls in its frame. |
| `disposal` / `-propose-empty` / `-erase-empty` / `-decide` / `-reject-empty` | Disabled buttons; the checks said by colour; the certificate had no outcome | The reason, employee id, how the request was received and the reason are checked on press. The checks are said in words, and an erasure refused by them says why. The certificate says "Saving…", then that it was saved as a PDF (or why not). The reject comment is checked on press. |
| `help` (SE, HRMGR, ITADM, PM, FINEX, AUD) | Tabs without a panel | A tab set with a panel |
| `raise-next-empty` / `-step2-empty` / `-from-page` | Next disabled until filled; on the phone the wizard's footer slid under the bottom dock | Each step is checked on Next, with a focused summary linked to the field and the values kept on Back. Send checks again. A draft key makes a send retried after a lost answer one ticket. A failed screenshot upload is said on the raised card. The footer is no longer pinned on the phone. |
| `mine` / `-ticket` / `-reply-empty` / `-rate` / `-rate-empty` / `ticket-missing` | Reply and Send rating disabled; Cancel acted at once; a missing ticket gave "Something went wrong" | "Showing n of N ticket(s) you raised · m open"; the reply and the stars are checked on press; Cancel asks first (**Keep it** / **Cancel the ticket**); "That ticket does not exist" with the way back. |
| `kb` / `-none` / `article` / `article-missing` | A one-letter search was sent; no match was blank; a missing article gave "Something went wrong" | The search is in the address and needs 2 characters; "No article matches …" with **Show all articles**; "That article does not exist". |
| `guide` / `releases` | Task links 18 px | 44 px |
| `support` (ITADM, SYSADM) and `queue-*` | No scope; a filter with nothing was blank; a missing ticket gave "Something went wrong" | "Showing n of N ticket(s) · scope · filters"; "No ticket matches these filters" with **Show all**; "Nothing is assigned to you"; "That ticket does not exist". |
| `queue-resolve-empty` | Resolve disabled until a note | Checked on press (resolution of at least 5 characters). A ticket resolved meanwhile is 409, keeps the text and offers **Reload**. |
| `queue-correction-empty` | Browser bubbles only | Table (lower case), record id, reference, field, value (different from the current one) and reason are checked on press. Who approves it is said before sending (the owner, then the auditor for financial modules). |
| `corrections` / `articles` / `articles-save-empty` | No scope; an article's routes, roles and dates were not checked | "n correction(s) you may see"; title, text, routes, roles, tour steps and announcement dates are checked on press, with the summary linked to each. |
| `dashboard` (ITADM, SYSADM) | Tiles with no definition or date; groups as lists with no total | "This company · as of … (IST)", with past SLA first and each figure's definition. With no rating, satisfaction says "no rating in 30 days" (not 0). Each group links its status and team to the queue and shows its total. **Show the figures as a table** gives each group with its subtotal, which equals the open tickets. |
| Refusals (P744: HRMGR, SE, X-CLI; P745: X-CLI; P746: AUD, DIR, SE, HRMGR, X-CLI) | 9 refused | 9 refused, with `NoPermission` naming the page and the permission |

## Defects found at baseline and fixed

**P744 `/admin/archive`**
- An untouched policy save gave "Something went wrong · Some fields are invalid" with a correlation ID. The policy is now checked on press (months 0–600, years 1–100, basis ≥ 5, not archived after its retention ends). The summary links to each field and the values are kept.
- Create job, Place hold, Release, Propose, Request erasure and Reject were disabled until filled. Each form now has `noValidate` and a focused summary.
- A missing or already-held record gave a generic error. It is now said on the record-id field.
- A job or disposal decided meanwhile gave a generic error. A 409 now offers **Reload**.
- A missing archived record gave "Something went wrong". It is now said as missing.
- The figures had no definition, scope or date, and no exact values (see the table above).
- The disposal and erasure checks were said by colour only. They are now said in words.
- The certificate download had no progress or outcome.
- Tabs had no panel. `NoPermission` now gets `what` and `permission`.

**P745 `/help`**
- Next and Send were disabled until filled. Each step is checked on press. What was typed is kept when going back.
- A send whose answer was lost could raise the ticket twice. Each draft now sends one idempotency key, so a retried send is one ticket.
- On the phone, the wizard's sticky footer slid under the bottom dock and hid Send. It is no longer pinned below 600 px.
- A failed screenshot upload was silent. It is now said on the raised card, and the ticket is kept.
- A missing ticket or article gave "Something went wrong". Each is now said as missing, with the way back.
- Cancel acted at once. It now asks first.
- The reply, the rating and the search were disabled or unchecked. Each is now checked on press. The search survives a refresh (`?q=`).
- The guide's task links were 18 px tall.

**P746 `/admin/support`**
- Resolve, Ask, Send correction and Save article were disabled or had browser bubbles only. Each is now checked on press.
- A ticket resolved meanwhile gave a generic error. A 409 now keeps the text and offers **Reload**.
- The correction form did not say who approves before sending. It now does.
- The queue had no scope, and a filter with nothing was blank. It now says its scope and offers **Show all**.
- The dashboard had no definitions or as-of time. It showed no satisfaction as "—" with no reason, and its groups had no totals. It now has all three (see above), with each group's status and team linked to the queue.
- A missing ticket gave "Something went wrong". It is now said as missing.

## Invariants checked

- **Privileged approval:**
  - SYSADM alone sets policies and makes jobs. The maker may not approve their own job; the auditor approves it.
  - A disposal or erasure proposed by the auditor waits for a director.
  - A data correction waits for its owner, and for financial modules then the auditor. The agent may not implement it.
  - Only the support team works a ticket, and only its raiser rates it.
- **Retry and de-duplication:**
  - Every write sends an idempotency key, and a draft keeps one key until it is sent. A hold or ticket retried after a lost answer is one record (spec and unit test).
  - A second hold on a held record, a stale job decision, a stale resolve and a second rating are each 409.
- **Staging restore drills:** not touched by these routes (P743).
- **Scope-safe export:** the disposal certificate goes through the server route the director may call. The archive's and the dashboard's figures equal the server's (spec and unit test).
- **Progress and audit:** preview, certificate, raise and save each say they are running, then their outcome. The server's audit of each write is unchanged.
- **No sensitive data in logs:** an archived employee's personal fields stay masked in the snapshot, unchanged. The pages log nothing of the records.

## Findings for the module owner (not changed here)

1. **Telugu keys were already missing.** The `hd` namespace in `te` lacks `supportDesk.finJournals`, `supportDesk.siteDprs` and `supportDesk.seCm`. They fall back to English. The new keys of this round are in `en`, `hi` and `te`.
2. **The assigned scope keeps closed tickets.** "Assigned to me" counts a ticket after it is resolved and rated (the server's `assigned` scope has no status filter). The page says what the server returns; whether closed tickets belong there is for the help-desk owner.

## Checks run

- `e2e/adm-p744.spec.js` (ctr config): **9/9**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P744 (SYSADM, AUD, ITADM, DIR; HRMGR refused):**
    - the tiles and the table equal to the server's report;
    - an untouched policy, said, with nothing saved;
    - a policy archived after its retention, said, with the basis kept;
    - the policy saved;
    - the preview and its cut-off; an untouched job reason, with no job made;
    - a reject without a comment; a job approved meanwhile (409, Reload);
    - an untouched hold; a record that does not exist, on its field, with the reason kept;
    - a hold whose answer was lost, sent again: one hold;
    - a release without a reason;
    - the disposal and erasure checks; an active employee refused, a former one sent to the director;
    - a search with nothing (Show all); the archive's scope; a missing record; a record read-only with its caption;
    - the director's reject without a comment, the approval and the certificate's outcome.
  - **P745 (SE; X-CLI refused):**
    - each step checked on Next, linked to its field, with the values kept on Back;
    - a send whose answer was lost, sent again: one ticket;
    - a missing ticket; the list's scope;
    - a reply without text; a cancel asked first and kept;
    - a rating without stars, then four;
    - a one-letter search; a search with nothing (Show all); a missing article;
    - the guide's links at 44 px.
  - **P746 (ITADM, the second ITADM; AUD refused):**
    - the as-of line; past SLA first; the tiles equal to the server; each group's subtotal equal to the open tickets;
    - a drill to a status, giving the queue with that status;
    - a team with nothing (Show all); past SLA only;
    - the other agent with nothing assigned; a missing ticket;
    - a resolve without text; a ticket resolved meanwhile (409, text kept, Reload);
    - the correction checks, who approves, a table not in lower case, then sent to ACCMGR;
    - the corrections' scope;
    - the article checks (a route that is not a route, an announcement that ends before it starts), then saved.
  - Each test also checks 44 px, no sideways overflow and no console errors.
- `tests/admin-p744-scope.test.js`: **pass**. It checks the server the pages rest on:
  - **Access:** each route's roles are unchanged.
  - **Archive:**
    - a policy archived after its retention, or with a short basis, is refused, saves nothing, and IT may not set it;
    - holds: a missing record is 404; one key gives one hold; a held record is 409; a short release reason is refused;
    - the preview; the maker may not approve; a reject needs a comment; a decided job is 409;
    - the report equals the archive; a missing record is 404.
  - **Help:**
    - one key gives one ticket; a short subject is refused;
    - a missing or another person's ticket is 404; the raiser may not resolve;
    - a stale resolve is 409; no stars is refused; a second rating is 409;
    - a draft article is 404 to a reader; a one-letter search is refused; an announcement ending before it starts is refused; a reader may not write an article.
  - **Support:**
    - each dashboard group adds up to the open tickets, which equal the queue;
    - nothing is assigned to the stale agent;
    - a financial correction goes to ACCMGR, then the auditor; a table not in lower case is refused.
- **Existing specs** (local config, desktop and phone): `admin-archive` and `admin-helpdesk`, **4/4**. Their pinned labels and texts are kept.
- **Unit tests:** admin-*, ui-v3*, i18n*, client-route-permissions and tst-catalogue, **58/58**.
- **Ratchets:**
  - hard-coded text: 785, no growth;
  - `ui_v3_audit --check` is up to date;
  - isolation audit: 475 specs, 0 writes into company 1;
  - flag check, route check and permission audit all OK.
- ESLint clean; `tsc` clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS form and overview floorplan defaults. The baseline is in `baseline/`.

## Next dependency

None blocks these routes. Finding 1 is for the Telugu translation; finding 2 is for the help-desk module owner. Next in the queue: P747 `/admin/integration-matrix` and P748 `/admin/reconciliation-health` (W14 / M-TST).
