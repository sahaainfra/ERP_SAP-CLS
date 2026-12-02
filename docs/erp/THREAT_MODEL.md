# Threat model

Part 02.07, FR-07; reviewed 2026-11-25 after the technical audit (AUD-DEF-006) for the platform as built through part 30.10, and again on 2026-12-02 (PACK-72) for the public repository and the pen-test scope (`security/PENTEST_SCOPE.md`, `security/ASVS_L2_MAPPING.md`). A model of the platform in STRIDE form, with the control that answers each threat and where it is tested. It is reviewed when a part adds an entry point (a socket server, a mobile sync, a public form) or a trust boundary (a new connector, a payment gateway). OWASP ASVS level 2 is the target; the accepted deviations are in `DECISIONS.md` and `DEFECTS.md`.

## What is protected

People's identities and credentials, the construction, financial and HR records of every company, the approval history and audit trail, connector credentials, and the availability of the system to site teams on weak networks.

## Who and what we trust

- **Not trusted:** the browser and everything it sends (including headers, ids and totals), other websites the user has open, uploaded files, webhook senders until their signature is verified, a person's own claim about their role.
- **Trusted with limits:** signed-in people (only for what their role, scope and elevation allow, checked on every request), administrators (their changes are approved by someone else and audited), connectors (only through the integration hub).
- **Trusted:** the server process and its environment, the database file and the secrets in the environment. Someone with the database file is outside what the application can prevent; the audit chain shows what they change (D-100).

## Entry points

- **The REST API** under `/api/v1`. It has 5,326 routes in 49 modules (2026-12-02), each declared in `platform/security/route-policy.js` (`npm run erp:route-check`): permission 4,806, own account 266, record rules 205, public 45, infrastructure 4.
- **The 45 public routes** (42 at the 2026-11-25 review; the list is in `security/PENTEST_SCOPE.md` §10). They answer without a session:
  - sign-in, second step and password reset;
  - invitations;
  - portal invitation, activation and supplier registration (25.x);
  - token links:
    - approval links (04.03);
    - vendor quotation and purchase-order links (15.x);
    - offer links (07.02);
    - document verification by QR code (04.12);
    - generated files;
  - incoming connector webhooks (signed) and the biometric device endpoint (`iclock`, by device serial).
- **The real-time socket server** (`platform/realtime/socket.js`, Socket.IO). An optional Redis adapter is used when `REDIS_URL` is set.
- **The public API for API clients**, with keys, tiers and outgoing webhooks (29.03), and the **business connectors** for banks, Tally, biometrics and telematics (29.02).
- **The offline field sync** of the phone (04.15).
- **The external portals** for suppliers, subcontractors, clients and consultants (25.x).
- **The rest:** signed file links, the health and metrics routes (token or permission), the static client, and the container image (`Dockerfile`).

## Threats and controls

| Threat (STRIDE) | Control | Where tested |
|---|---|---|
| **Spoofing** a person: guessed or stolen password, token theft, a forged token | Password policy and breached-password check, lockout with growing delay, captcha, second step for privileged roles, short-lived signed access tokens, rotating refresh tokens with reuse detection, HttpOnly SameSite cookie for the refresh token, per-address and per-person rate limits on sign-in and second-step routes | `iam-api`, `sod-api`, `security-api` T-02 |
| **Spoofing** a site: a hostile page makes the browser call the API | Strict CORS allow-list (a foreign origin gets no CORS headers and cannot change data), the CSRF header for cookie sessions, bearer tokens in a header (not a cookie) for everything else | `security-api` CORS and CSRF |
| **Tampering** with data in a request: client-supplied totals, ids of another company, mass assignment | Server-side Zod validation on every input (unknown fields rejected), totals recomputed on the server, every query scoped by company (and project or site grants), optimistic locking | each module's API tests |
| **Tampering** with the audit trail | Append-only triggers, a hash chain over every audit row, a nightly check that raises a critical alert, sealed monthly segments | `audit-api` T-02, T-03 |
| **Tampering** with the application's own protections: a route added without a permission | Route policy: an undeclared route stops a staging or production start and fails CI (`erp:route-check`); the Authorise stage refuses a person who holds none of a route's declared permissions before the route runs; the self-test calls every route with no sign-in and no permission | `security-api` T-01, BR-01 |
| **Repudiation**: "I did not do that" | Audit entries with person, address, device, correlation id and old and new values; security events for sign-ins, permission changes, elevations, refused requests and exports; segregation of duties stops one person doing both halves of a control | `audit-api`, `sod-api` |
| **Information disclosure** by an over-broad answer | Deny by default; permission and scope checked in the service; field masks in the API, exports and the audit trail; errors without stack traces or SQL; `Cache-Control: no-store` on API answers; no secret in any answer | `authz-api`, `security-api` |
| **Information disclosure** by an export | `*.export` permission, a row limit, an approval for bulk exports of personal data that can be used once, formula neutralisation, every export in the audit trail and the security log | `security-api` FR-08 |
| **Information disclosure** by an uploaded file | Document service: type allow-list, size limit, virus scan, quarantine, signed short-lived links | `files` |
| **Information disclosure** of secrets | Secrets only in the environment; AES-256-GCM for stored credentials; CI secret scan; rotation procedures | `secret_scan`, `security-api` FR-05, `docs/erp/SECRETS.md` |
| **Denial of service**: floods, expensive requests | Per-address and per-person rate limits by class (stricter for sign-in, second step and exports), a request body limit, pagination limits, large exports refused (they belong in jobs), job retry with back-off | `security-api` T-02 |
| **Elevation of privilege**: a role that grants too much, a person who holds both halves of a control, standing admin rights | Role templates and an approved change process for custom roles, scoped assignments, segregation-of-duties rules at assignment and at action, time-boxed elevated access with an approver chain, quarterly access reviews, dormant account suspension | `authz-api`, `sod-api` |
| **Elevation of privilege** through the browser: script injection | A content security policy that allows only this application's scripts, output encoding by React, no inline script, `frame-ancestors 'none'` | `security-api` headers, `e2e/security.spec.js` T-03 |
| **Elevation of privilege** through a dependency | `npm audit` (high and critical block), dependency review on pull requests, lock file, CodeQL | CI |
| **Real-time**: a socket joins a room it may not see, or keeps receiving after losing access | Permission checked on join and again for each member on every event; a refused join is a security event | `security-api` BR-02 |
| **Information disclosure** across companies: a record read by its id from another company | Every read of a record by id is scoped to the caller's company in the service; `npm run erp:scope-probe` asks every `/:id` and list route as a new company on a copy of the E2E database (a regression stage and a CI step); it found and now guards the three leaks of the audit (D-819, D-820) | `scope_probe`, `performance` and `expenses` BR-SCOPE |
| **Spoofing** through the development identity headers on a real installation | The configuration refuses `AUTH_MODE=dev-headers` when `NODE_ENV` or `ERP_ENVIRONMENT` is staging or production; deploys to staging and production start with sign-in (`AUTH_MODE=iam`) unless they are rehearsals (D-821) | `config` BR-AUD-007, `release-env` |
| **Elevation of privilege** through an uploaded document: a PDF that runs a script or a program when downloaded | A scanner that always runs parses each PDF (compressed object streams included) and quarantines one with JavaScript or a launch action; the in-app viewer (pdf.js) does not run scripts | `files` BR-AUD-010 |
| **Denial of service** and misuse by an API client | A key per client (service account with scopes; write scopes need a director's approval), rate tiers of 60, 300 or 1,200 calls a minute, the secret shown once (a hint is kept), calls, errors and throttles counted per day and endpoint, approvals audited | `admin-api-platform` (29.03) |
| **Background work**: a job acting for a person with more rights than they have | Work for a person runs with that person's grants and only while they can sign in | `security-api` FR-02 |

## The repository is public (PACK-W0-01 / W0-03, reviewed in PACK-72)

The repository `github.com/sahaainfra/ERP_SAP-CLS` has been **public since about 2026-11-26** (D-010). The design assumes an attacker has the source code, the route policy, the infrastructure code and the full git history. Security must not depend on any of them being secret, and it does not: secrets come from the environment and the vault, and every control is enforced on the server. The decision itself is not recorded as an ADR; this section records what it changes.

| Threat (STRIDE) | Control | Status / where checked |
|---|---|---|
| **Information disclosure** of secrets through the code or its **history** | Secrets never in the tree (CI secret scan); `infra/environments/*.env` hold non-secret configuration only (PACK-58 secrets check) | PACK-72 scanned every added line of all 930 commits (5,036,310 lines) with the repository's patterns: 6 hits, all test fixtures or AWS's documentation example key, no real credential. No `.env`, key, certificate or database file was ever committed |
| **Information disclosure** of the attack surface: route policy, OpenAPI, infrastructure (Terraform, Ansible, nginx), runbooks | Accepted: the surface is the same for anyone; it is also what the tester needs. Host names in `infra/` are placeholders (`example.in`) | Owner: do not commit real host names, IP addresses or account ids |
| **Tampering** with the code: a direct push or force push to `main` | Branch protection or a ruleset on `main` (required checks, a review, no force push) | **GAP D-010**: `main` is not protected (no rulesets, protection 404 on 2026-12-02); the ruleset is written in `RELEASE.md` §2 |
| **Elevation of privilege** through CI: a pull request from a fork reaches deploy secrets or registry write | CI runs `pull_request` (not `pull_request_target`) with `contents: read`; `release.yml` runs only for a successful CI run of a **push** to this repository's `main` | **D-968, fixed in PACK-72**: until then the release trusted any successful CI run whose head branch was named `main`, a fork's included, and checked out that commit with `packages: write`. Guarded by `tests/release-workflow.test.js`. The owner also keeps "Require approval for all outside collaborators" on for fork workflows |
| **Spoofing / tampering** through leaked credentials pushed later | GitHub secret scanning and push protection | **GAP D-970**: secret scanning, push protection and Dependabot security updates are disabled (2026-12-02); the repository's own scan runs in CI only |
| **Repudiation / disclosure**: no channel to report a vulnerability privately | A `SECURITY.md` with a private reporting route (GitHub private vulnerability reporting or a mailbox) | **GAP D-970**: no `SECURITY.md`; no licence file (an owner decision, not a security control) |
| **Elevation of privilege** through a dependency | `npm audit` (high and critical block) in CI `security`, lock file, CodeQL; Dependency review on pull requests | `npm audit` 0 (2026-12-02); Dependency review cannot run while Dependency graph is off (D-970) |

## Known gaps

Recorded in `DEFECTS.md`:

- **D-100, D-107–D-111.** Triggers, not database privileges, keep the audit trail append-only. Rate-limit counts live in one process. The browser sends the CSP policy, but reports (`report-uri`) are not collected.
- **D-108.** A secret rotation needs a (zero-downtime) restart.
- **Single instance.** In-memory state, socket rooms included, assumes one instance unless the Redis adapter is configured.
- **D-031.** No anti-virus (ClamAV) is connected in this environment.
- **D-815.** The container image is defined but has not been scanned here.
- **D-812.** No independent penetration test has been done; the scope pack for a CERT-In empanelled tester is `security/PENTEST_SCOPE.md` (PACK-72).
- **D-961, D-964.** The governed BI routes are not audited (`POST /bi/governed/query`, `POST /bi/governed/reports/:id/run`), and the `/bi/governed` page declares no permission.
- **D-969.** The password policy defaults (minimum length 10, 90-day expiry with history) are below or against ASVS L2 (12 characters, no forced rotation).
- **D-010, D-970.** Public repository settings: `main` is unprotected; secret scanning, push protection and Dependabot are off; there is no `SECURITY.md`.

**Checked on 2026-12-02 (PACK-72), from the schema and the code. The pen test confirms the behaviour:**

- **Token links** are stored only as hashes, and each has an expiry:
  - approval: `wf_link_tokens.token_hash`, `expires_at`, and `status` ISSUED, USED, EXPIRED or REVOKED, so single use;
  - offer: `hr_offers.token_hash`, `valid_until`, and a `response` once answered;
  - vendor quotation: `proc_rfq_vendors.token_hash`, `token_expires`, `token_used_at`;
  - purchase order: `proc_purchase_orders.ack_token_hash`, `ack_expires`. Reusable until it expires, by design: acknowledge, dispatch and milestones;
  - invitations, password resets and refresh tokens: hashed, with unique indexes.
- **External portal identities** are a separate store, `ptl_accounts`, with their own password hash, TOTP with a replay counter, lockout and invitation expiry, per company and partner. They use their own hashed bearer sessions (`ptl_sessions`) and their own router under `/api/v1/portal`. The tester checks that a portal token is refused by internal routes and the reverse (`security/PENTEST_SCOPE.md` §3).

## Review

Next review: with the penetration test's report (D-812), before the first production go-live, and when a new public route, connector, portal or CI workflow with secrets is added.
