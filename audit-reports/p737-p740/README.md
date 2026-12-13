# P737–P740 Assistant, control center, connectors and API platform

Four routes (parts 28 and 29), one reviewed diff:
- **P737** `/ai/assistant` (`AssistantPage` in `ai/Assistant.jsx`, Report). No registry permission ("verify intended access"): the page opens for anyone with `ff.ai.p2801` and `ff.ai.p2802`, and what it offers follows the enabled scope of each AI feature. Acceptance roles:
  - the permitted users: the site engineer (SE) and the director (DIR), for whom Ask and Draft are live;
  - the governance reviewer: the auditor (AUD; nothing is live for this role, and the page says so).
- **P738** `/admin/control` (`Control` in `admin/Control.jsx`, Overview). Permission `adm.control.view`. Flag `ff.admin.p2901`. Acceptance roles: the IT administrator (ITADM, checker) and an independent maker-checker (SYSADM raises, ITADM decides; CFO or DIR second for financial parameters; AUD read only).
- **P739** `/admin/connectors` (`Connectors` in `admin/Connectors.jsx`, Form). Permission `adm.connector.view`. Flag `ff.admin.p2902`. Acceptance roles: ITADM (configures, proposes mappings) and the independent checker of each mapping (ACCMGR for ledgers, HRMGR for biometric users, PLANTMGR for equipment), with AUD read only.
- **P740** `/admin/api` (`ApiPlatform` in `admin/ApiPlatform.jsx`, Form). Permission `adm.api.view`. Flag `ff.admin.p2903`. Acceptance roles: ITADM (makes clients and webhooks) and the independent checker (DIR approves a client with write scopes), with AUD read only.

The admin pages share a new `admin/adminParts.jsx`, which re-exports the AI parts (`useAiAct` as `useAdmAct`, `FormErrors`, `check`, `summary`, `onFields`, `Tabs`, `Scroll`, `useExport` and `ExportOutcome`). The 44 px layout of `masters.css` now also names `.ai-aa`, `.adm-cc`, `.adm-con` and `.adm-dev`.

The baseline is `a169fdcd` (this branch after P734–P736). The implementation is commit `06af0a47`; the spec, unit test, an axe fix and this report are in the commit after it. No server code changed, and no role gains or loses access.

## The fixture

`e2e/ax-fixture.js` (`axWorld`) builds one company per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Flags and gates:** `ff.ai.p2801`, `ff.ai.p2802`, `ff.admin.p2901`–`p2903`, the BI flags `ff.bi.p2701`–`p2703` and `ff.plant.p1707`; the G1 and G2 gates. One user for each of 12 roles: SYSADM, ITADM, DIR, CFO, AUD, ACCMGR, HRMGR, FINEX, PLANTMGR, SE, PM and X-CLI.
- **Assistant:** the project FLY-&lt;tag&gt;; a sandbox AI connector `ai.box-<tag>` with the local deterministic provider; the features Ask and Draft, evaluated, submitted and approved by DIR, live for SE and DIR only.
- **Control:** SYSADM's change request to switch `ff.ai.p2801` (waiting for ITADM).
- **Connectors:**
  - an SBI connector that reads statements from a local statement server, and an HDFC connector on a closed port (limited connectivity);
  - a bank account; ACCMGR's two statement runs (one PARTIAL, one FAILED);
  - ITADM's mapping of ledger 1201 to "SBI Current A/c", waiting for ACCMGR.
- **API:** ITADM's read client "Partner dashboard" (PM, `plant:read`, sandbox) and the write client "Fleet tracker feed" (PLANTMGR, `plant:write`, waiting for DIR); a webhook to a local receiver, pinged until one delivery is DELIVERED.
- **Synthetic responses in the spec:**
  - no data: `?status=RETURNED` changes, `?status=RUNNING` runs, a filtered delivery log with no row, a period with no API call;
  - denied: PM, FINEX, CFO, SYSADM and X-CLI, each refused where their role is;
  - limited connectivity: an aborted question, then **Ask again** with the question kept; the closed-port bank connector;
  - conflicting version (409): a second request for a waiting key, and a decision on a stale version, which offers **Reload**.

## Results (probe, baseline → result)

`e2e/p737-probe.spec.js` checked 66 role-and-route entries at each size. On both sides 60 open the page and 6 are refused, and each role's menu is the same (all 27 role-and-route menu signatures are identical).

| Size | Controls under 44 px | axe violations | Sideways overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280×800 | 108 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 106 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 106 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The first result run found 2 axe violations at each size (the portal's endpoint list: `role="tabpanel"` on the `<ul>` took away its list role, so its items had no list). The tab panel is now a `div` around the list; the second run is the one in the table.

| Probe entry | Baseline | Result |
|---|---|---|
| `assistant` (DIR, SE) | Tabs without panels; nothing said about what the answers draw on | Scope line: the project open (or all projects you may see), what is live for the role, as of (IST); a tab set with a panel |
| `assistant` (PM, AUD, X-CLI) | Empty tabs | "Nothing is live for your role", and what to ask for |
| `assistant-ask-empty` (Ask, nothing typed) | Ask disabled, nothing said | Focused summary: "Ask a question of at least 3 characters." |
| `assistant-ask` | An answer and two small thumbs | "From the records you may see: n cited below · logged as call …"; 44 px Useful / Not useful with a "Thanks" status |
| `assistant-draft-empty` / `assistant-draft` | Browser bubble only | Summary of the brief, then of subject, required-by date and party; Keep and Discard; "Saved as a draft" |
| `control` (ITADM, SYSADM, DIR, CFO, AUD) | KPI tiles only | Each figure's definition and unit, "as of" (IST), a **Show as table** toggle with exact values; decision figures first on a phone |
| `control-approvals` / `control-return-empty` | Return and Reject disabled until a comment | A comment check per request ("Write a comment of at least 5 characters"); a stale version (409) offers **Reload** |
| `control-approvals-nodata` | A blank card | "No change is returned" |
| `control-change-empty` | Browser bubble only | Summary of key (empty or unknown), value, sort and reason; a 409 duplicate said at the key, values kept |
| `control-emergency` / `-empty` (ITADM), `control-emergency` (AUD) | Buttons disabled until a reason | The reason checked on press; the flag name checked; AUD told it is read only |
| `control-snapshots` | Export without progress | "Saving…", then the outcome (or `role=alert`); a bad import file is said |
| `connectors` (each role) | Cards, no scope | Scope line (what this role may see and run); each test and pull says what it is doing and its result |
| `connectors-penny-empty` | Validate disabled | Summary of IFSC, account number and name, each at its field |
| `mappings` / `mapping-propose-empty` / `mapping-reject-empty` | Reject disabled; browser bubbles | Summaries of internal, external and reason; reject needs a comment; who decides is said |
| `runs` / `runs-failed` / `runs-nodata` / `runs-export` | A list, no count; export without outcome | "Showing n of N runs · status"; "Nothing has this status now" with **Show all runs**; XLSX and CSV say what they hold, then the outcome; disabled at zero |
| `api` / `api-create-empty` / `api-rotate-empty` / `api-reject-empty` | Create, Rotate, Revoke and Reject disabled | Summaries of name, role, scopes and reason; Revoke asks first; reject and rotate need a comment or reason |
| `webhooks` / `webhooks-new-empty` / `webhooks-dead` / `webhooks-export` | Browser bubbles; log export without outcome | Summary of client, https URL and events; ping only when ACTIVE; the log's scope, export outcome and filtered empty state |
| `portal` / `portal-try-empty` | Language tabs without a panel | A tab set with a panel; the try-it form's summary of client id, secret and endpoint |
| `usage` | A table of rows | Scope line; "No call in this period" (zero, not missing) |
| Refusals (P738: PM, FINEX; P739: SYSADM, PM; P740: CFO, PM) | 6 refused | 6 refused |

## Defects found at baseline and fixed

**P737 `/ai/assistant`**
- Ask was a disabled button until three characters were typed. The form now has `noValidate`, a focused summary and a count.
- A lost connection was a generic error and the question was lost. It now offers **Ask again** with the question kept, and an "Asking…" status.
- An answer did not say what it drew on. It now says "From the records you may see", how many sources are cited and the call it was logged as.
- The feedback thumbs were under 44 px with no confirmation. They are now 44 px buttons with a status, and a failure is said.
- **Copilots and drafts:** browser bubbles only. Vendor, project, brief, subject, required-by date and party are now checked on submit, each error tied to its form.
- There was no scope or date line. It now says which project, what is live for the role and as of when.
- Tabs had no panels, and the dock's close button was under 44 px.

**P738 `/admin/control`**
- The dashboard's figures had no definition, unit or as-of time, and no exact values. Each now has its definition and unit, the page its as-of time, and **Show as table** gives the exact values; on a phone the decision figures come first.
- Return and Reject were disabled until a comment was typed. The comment is now checked on press, per request.
- A stale decision and a duplicate change request were generic errors. A 409 now offers **Reload**, and a duplicate is said at the key.
- **Change form:** browser bubbles only. Key, value, the 360 sort and the reason are checked, and the values are kept on an error.
- **Emergency:** buttons disabled until a reason. The reason and the flag name are checked on press; a viewer is told the page is read only.
- **Snapshots:** export without progress or outcome; a bad import file was silent.
- `NoPermission` was given the wrong props and showed its default text; it now gets `what` and `permission`.

**P739 `/admin/connectors`**
- No scope line on the connectors, mappings or runs. Each now says what this role may see and do.
- **Penny-drop and pulls:** browser bubbles and a disabled Validate. IFSC, account number, name and the period (given, end not before start, not in the future) are checked at their fields.
- Tests and pulls did not say they were running or what came back. Each button now has a busy label and a result.
- **Mappings:** Reject was disabled until a comment; the proposal had browser bubbles only. Both are checked, and who decides is said.
- **Runs:** no count; exports without outcome; a filter with no run was a blank list. It now says "n of N", the export says what it holds and then its outcome, and an empty status offers **Show all runs**.

**P740 `/admin/api`**
- Create client, Rotate, Revoke and Reject were disabled until filled. Name (3–80), role, scopes and reason are checked on submit; rotate and reject need a reason or comment.
- Revoke acted at once. It now asks first (**Keep it** / **Revoke**).
- A failed copy of the secret was silent. It is now said.
- **Webhooks:** browser bubbles only; ping offered on a paused hook. Client, https URL and events are checked; ping only when ACTIVE.
- **Delivery log:** no scope; export without outcome; a filter with no row was blank.
- **Portal:** tabs without a panel; the try-it form had no checks.
- **Usage:** no scope, and a period with no call was an empty table rather than zero.
- `.btn-small` controls throughout the four pages are now 44 px.

## Invariants checked

- **Scoped retrieval (P737):** an answer cites only records the asker may see; PM, AUD and X-CLI are offered nothing (no live feature) and a question from PM is refused by the server.
- **Provenance (P737):** each answer names its sources and its logged call.
- **Human confirmation (P737):** a draft is kept or discarded by a person; nothing is sent.
- **AI outside posting and approval (P737):** the assistant drafts and answers only; the AI features are approved by a person (DIR).
- **Privileged approval of keys and configuration (P738–P740):** a change waits for its checker and applies only once approved; the maker may not decide their own (SYSADM raises, ITADM decides); a write client waits for DIR; a mapping waits for its data owner, and the proposer may not approve it.
- **Retry and de-duplication:** a second request for a waiting key is 409; a stale decision is 409 with **Reload**; every write sends an idempotency key; a failed question can be asked again.
- **Scope-safe export:** the runs and delivery-log exports hold the listed rows only (the RUNNING export holds no run); exports are offered only to roles that may export.
- **No sensitive data in logs:** the client secret is shown once and never listed again; nothing the pages log carries a secret.

## Findings for the module owner (not changed here)

1. **"Approvals waiting" counts more than the approvals tab lists.** The dashboard counts every SUBMITTED row in `core_change_requests` (configuration changes, mappings and API clients: 3 in the fixture), while the approvals tab lists configuration changes only (1).
2. **The bank connector's health test does not call the bank.** `bank_http`'s health returns "Configured.", so the HDFC connector on a closed port is reported as reachable while its last call failed. On the card, "Reachable." from the test stands next to the failed last call and its error.
3. **The assistant has no registry permission.** Anyone with the two flags opens it; what it offers follows each feature's enabled roles (checked: PM, AUD and X-CLI see "Not enabled"). The brief asks to verify the intended access; that is for the AI owner.
4. **`Field` puts its hint and error into the label's accessible name.** A label lookup by its exact text fails while an error is shown. The webhook's events help is therefore a separate paragraph linked by `aria-describedby`.
5. **Order of the P738 spec.** Approving the `ff.ai.p2801` change turns AI off in that test company, so the P738 test runs after the P737 test in the same world.

## Checks run

- `e2e/ai-p737.spec.js` (ctr config): **12/12**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P737 (DIR, SE; PM and AUD with nothing live):** the scope line; a question too short; a lost connection, then Ask again with the question kept; provenance and feedback; the draft's brief and save checks; the DRAFT made only on save.
  - **P738 (ITADM, SYSADM, AUD; PM refused):** the as-of line and the table's exact values equal to the tiles and the server; a return without a comment; a stale approval offers Reload; the change form's checks and a duplicate request with the values kept; read-only on and off with reasons; the snapshot export; the catalogue's one-letter search; no data; a lost connection.
  - **P739 (ACCMGR, ITADM, AUD; SYSADM refused):** the health scope and the closed-port connector; a period backwards, kept as typed; a mapping refused without a comment, then approved; the proposal's checks; the run list's scope and its CSV holding the same runs; a status with no runs.
  - **P740 (ITADM, DIR, AUD; CFO refused):** the client form's checks; a revoke asked first; a reject without a comment; the webhook form's checks; the delivery log's scope and CSV; the try-it checks; usage with no calls.
  - Each test also checks 44 px and no sideways overflow on its page.
- `tests/admin-p737-scope.test.js`: **pass**. It checks the server the pages rest on:
  - **Access:** each route's roles are unchanged.
  - **Assistant:** PM is offered nothing, and its question is refused.
  - **Control:** a waiting change does not apply; a second request is 409; a short reason is 400; the checker cannot raise; the maker cannot decide; a return without a comment is 400; a stale approval is 409; approval applies the value; RETURNED is an empty list; read-only needs a reason and is 403 for AUD.
  - **Connectors:** the run total equals the rows; RUNNING is empty and its CSV holds no run; a bad status is 400; the data owner cannot propose a mapping; a reject needs a comment; the approver is ACCMGR, not the proposer.
  - **API:** a client without a scope is 400; AUD is 403; the secret is shown once and never listed; a write client waits for DIR and its maker cannot approve; a rotation needs a reason; an empty log and zero calls.
- **Existing specs** (local config, desktop and phone): ai-assistant, admin-control, admin-connectors and admin-api, **8/8**.
- **Unit tests:** ai-*, admin-*, ui-v3*, i18n* and client-route-permissions, **78/78**.
- **Ratchets:**
  - i18n coverage passes (Hindi 100 %, no namespace below its baseline, no glossary finding; `aa`, `adm`, `con` and `dev` have their Telugu keys);
  - hard-coded text: 785, no growth;
  - `ui_v3_audit --check` is up to date;
  - isolation audit: 471 specs, 0 writes into company 1.
- ESLint clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS report, overview and form floorplan defaults.

## Next dependency

None blocks these routes. Findings 1–2 are for the admin owner, finding 3 for the AI owner (the intended access of `/ai/assistant`), and finding 4 for the shared form parts.
