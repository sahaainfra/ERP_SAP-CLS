# OWASP ASVS 4.0.3 Level 2 — control map with evidence

PACK-72 (D-812, part 30.05), 2026-12-02, at main `da963391`. For the independent tester (`PENTEST_SCOPE.md`) and the owner.

**How to read it.** One row per ASVS section (V1.1 … V14.5) with the Level 2 requirements that matter most called out by number. Status:
- **MET**: implemented, with a test or a scan that proves it.
- **PARTIAL**: implemented with a known limit (named).
- **GAP**: not met; a defect is named.
- **VERIFY**: design evidence only; the tester confirms it.
- **N/A**: does not apply to this system.

Evidence is `file:line` at `da963391`, a test name, or a scan.

This map is a self-assessment by the development team. It is not an independent verification, and it covers sections, not every requirement line. The tester should treat every MET as a claim to try to break and work through the full requirement list of ASVS 4.0.3.

**Evidence run for this map** (passed locally on Linux, Node 24.23.0, unless stated):
- **Unit and API tests:** `tests/authz-api`, `tests/sct-authz-matrix`, `tests/sct-security` and `tests/security-api` (40 of 41). The one failure is D-961.
- **E2E:** `e2e/security.spec.js`, 6/6 on desktop and mobile.
- **DAST:** `scripts/dast_scan.mjs` on an empty local installation (result in `pack-reports/PACK-72_REPORT.md`).
- **Route policy:** 5,326 routes counted.
- **Dependencies:** `npm audit`, 0 vulnerabilities.
- **History:** a full git-history secret scan, 930 commits.

## V1 Architecture, design and threat modelling
| Section | Status | Evidence / note |
|---|---|---|
| V1.1 Secure development lifecycle (1.1.1 SDLC, 1.1.2 threat modelling, 1.1.3 security stories) | MET | `docs/erp/THREAT_MODEL.md` (STRIDE, reviewed 2026-11-25 and in PACK-72); `docs/erp/05_GLOBAL_STANDARDS.md`; PR template secure-coding checklist (`.github/pull_request_template.md`); CI gates (`.github/workflows/ci.yml`) |
| V1.2 Authentication architecture (1.2.1 least privilege for components, 1.2.3 one vetted mechanism) | MET | One identity service (`src/server/platform/identity/`, `src/server/modules/iam/auth.js`); external portal identities are separate (`ptl_accounts`, `ptl_sessions`, migration `20261227000378_portal_core`) |
| V1.4 Access control architecture (1.4.1 enforced at a trusted point, 1.4.4 one mechanism) | MET | Every route declared in `src/server/platform/security/route-policy.js` (5,326 routes: permission 4,806, own 266, record 205, public 45, infra 4); Authorise stage before the route; `assertPermission` in services (`src/server/platform/auth/index.js:79`); `tests/sct-authz-matrix.test.js` (every route × 44 roles) |
| V1.5 Input and output architecture | MET | Zod at every boundary (`parse`, `parseListQuery` `src/server/platform/pagination/index.js:14`); React output encoding |
| V1.6 Cryptographic architecture (1.6.1 key management policy) | PARTIAL | Keys only in the environment (`docs/erp/SECRETS.md`, PACK-58 secrets registry and rotation procedures); production key custody (vault) is the owner's (D-108: rotation needs a restart) |
| V1.7 Errors, logging and auditing architecture | MET | Central error mapping without internals (`src/server/platform/http/errors.js`); append-only hash-chained audit (`src/server/modules/core/audit/`) |
| V1.8 Data protection and privacy architecture | PARTIAL | Field masks, restricted exports, DPDP checklist (30.05 FR-04); classification is per field, not a formal inventory; D-941 (privacy notice, processor contracts) |
| V1.9 Communications architecture | VERIFY | TLS terminates at nginx (`infra/nginx/erp.conf`), HSTS from the app over https (`src/server/platform/security/headers.js:25`); production TLS config not yet seen (D-009 environments) |
| V1.10 Malicious software architecture (1.10.1 source control with review) | GAP | Repository public, `main` unprotected (`branches/main/protection` 404, 0 rulesets) so changes are not forced through review: D-010. Release workflow trusted fork CI runs until PACK-72: D-968 (fixed in this pack) |
| V1.11 Business logic architecture | MET | Maker-checker and segregation of duties (`sod-api` tests, approval engine), integer money (ADR-14) |
| V1.12 Secure file upload architecture | MET | Files outside the web root, signed links (`src/server/platform/files/`, `tests/files.test.js`, PACK-57 S3 adapter) |
| V1.14 Configuration architecture (1.14.6 no unsupported client tech) | MET | Configuration validated at start (`src/server/platform/config/index.js`): production refuses development identity headers, missing secrets, missing ClamAV |

## V2 Authentication
| Section | Status | Evidence / note |
|---|---|---|
| V2.1 Password security (2.1.1 ≥ 12 chars, 2.1.7 breached check, 2.1.9 no composition rules, 2.1.10 no forced rotation) | **PARTIAL** | Policy `src/server/platform/identity/policy.js:5`: `minLength: 10` (ASVS L2 asks **12**), `expiryDays: 90` and `historyCount: 5` (ASVS 2.1.10 says no periodic rotation); breached check `local` common list (`policy.js:66`) with optional HIBP (`modules/iam/auth.js:198`); per-company policy can be raised (`modules/iam/validators.js:43`, `minLength` 10–128). → **D-969** |
| V2.2 General authenticator security (2.2.1 anti-automation) | MET | Lockout with growing delay and CAPTCHA after 3 (`policy.js:6`, `modules/iam/auth.js:44`); rate classes `auth` (12 routes) and `otp` (11 routes); `security-api` T-02 |
| V2.3 Authenticator lifecycle (2.3.1 initial secrets random and expiring) | MET | Invitations and resets as hashed single-use tokens with expiry (`iam_invitations`, `iam_password_resets` with `token_hash`, migrations `…000022`, `…000026`) |
| V2.4 Credential storage (2.4.1 salted adaptive hash, 2.4.4 argon2/bcrypt/scrypt/PBKDF2) | MET | argon2id m=19456 KiB, t=2, p=1, 16-byte nonce (`src/server/platform/identity/password.js:10-18`), the OWASP minimum profile |
| V2.5 Credential recovery (2.5.2 no hints, 2.5.4 no shared accounts) | MET | Reset by e-mailed single-use token (`/iam/auth/password/forgot`, `/reset`); no security questions |
| V2.7 Out-of-band verifiers | VERIFY | MFA by e-mail/SMS code (`/iam/auth/mfa/send`) exists beside TOTP; ASVS restricts SMS; the tester checks expiry, single use and rate (`otp` class) |
| V2.8 One-time verifiers (TOTP) | MET | `src/server/platform/identity/totp.js`, replay guard (`last_counter` in `ptl_accounts`; `iam` MFA); mandatory for SYSADM, ITADM, CFO, DIR (`policy.js:7`) |
| V2.9 Cryptographic verifiers | N/A | No hardware or certificate authenticators |
| V2.10 Service authentication (2.10.1–2.10.4 no default or hard-coded credentials) | MET | API clients by key with scopes and tiers (29.03, `api_tokens.token_hash`); secrets in the environment; secret scan of the tree (0) and of the history (6 test fixtures, no real credential) |

## V3 Session management
| Section | Status | Evidence / note |
|---|---|---|
| V3.1 Fundamental (3.1.1 no tokens in URLs) | PARTIAL | Sessions use headers and cookies; **token links** carry a token in the URL by design (approval, vendor quote and PO, offer, invitation, signed file links: 19 public routes take a token or a verification code in the path), all hashed at rest, expiring; listed for the tester |
| V3.2 Session binding (3.2.1 new token on sign-in, 3.2.3 secure storage) | MET | New session and refresh token at sign-in (`modules/iam/auth.js:166`); refresh token hashed (`ux_iam_refresh_tokens_hash`) |
| V3.3 Session termination (3.3.1 logout, 3.3.2 idle and absolute, 3.3.3 terminate all on credential change) | MET / VERIFY | Idle 30 min, absolute 12 h, access token 10 min, 5 concurrent (`policy.js:8`); expiry enforced on refresh (`auth.js:344`); revoke-all on password change: tester to verify |
| V3.4 Cookie-based sessions (3.4.1 Secure, 3.4.2 HttpOnly, 3.4.3 SameSite, 3.4.5 path) | MET | Refresh cookie `HttpOnly; SameSite=Strict; Path=<sign-in path>; Secure` over https (`modules/iam/routes.js:29`) |
| V3.5 Token-based sessions (3.5.3 signed, algorithm pinned) | MET | HS256 JWT, algorithm pinned on verify, token type in the payload so tokens cannot be swapped (`src/server/platform/identity/tokens.js:9-25`); rotating refresh tokens with reuse detection (threat model; tester to try replay) |
| V3.7 Defences against session exploits (3.7.1 re-authentication for sensitive actions) | MET | Time-boxed elevation with an approver chain for privileged actions (`iam_elevations`, `sod-api`) |

## V4 Access control
| Section | Status | Evidence / note |
|---|---|---|
| V4.1 General (4.1.1 enforced server side, 4.1.3 least privilege, 4.1.5 fail securely) | MET | Deny by default; 44 role templates; `tests/sct-authz-matrix.test.js` asks every route × role (225,984 in-process cases) and 401/403 over HTTP; `security-api` T-01 self-test |
| V4.2 Operation level (4.2.1 IDOR, 4.2.2 CSRF) | MET / PARTIAL | Every record read scoped to the caller's company; `npm run erp:scope-probe` (every `/:id` and list route as another company, regression stage and CI) — PACK-46 D-916 resolved; CSRF header for cookie sessions (`modules/iam/routes.js:38`), bearer tokens otherwise. **GAP:** the governed BI page and its two write routes (D-961, D-964) |
| V4.3 Other (4.3.1 admin MFA, 4.3.2 directory browsing) | MET | Admin roles need MFA (`policy.js:7`); static client only from the build; no listings |

## V5 Validation, sanitisation and encoding
| Section | Status | Evidence / note |
|---|---|---|
| V5.1 Input validation (5.1.2 mass assignment, 5.1.3 allow-lists) | MET | Zod schemas with unknown fields rejected; list sort and filter allow-lists (`parseListQuery`); page size ≤ 200 (`tests/architecture.test.js` BR-02) |
| V5.2 Sanitisation and sandboxing (5.2.4 no eval, 5.2.6 SSRF) | MET / VERIFY | SAST rules for eval and shell templates (30.05, `src/server/modules/tst/security.js`); outbound connectors through the integration hub with configured hosts; **SSRF**: webhook URLs of API clients are owner-set — tester to try internal addresses |
| V5.3 Output encoding and injection (5.3.3 XSS, 5.3.4 SQL, 5.3.10 XPath n/a) | MET | React encoding, CSP `script-src 'self'` (`platform/security/settings.js:5`); parameterised SQL everywhere, identifiers in shared reads checked (`platform/db/records.js`, PACK-71); DAST injection payloads on every guarded list; spreadsheet formula neutralisation (`modules/eng/xl-xlsx.js:24`) |
| V5.4 Memory, string and unmanaged code | N/A | Node.js; native modules only from npm (sharp, tesseract wasm) |
| V5.5 Deserialisation (5.5.2 XML external entities) | VERIFY | JSON only on the API; XLSX and IFC files are read by own parsers (`modules/eng/xl-xlsx.js`, `platform/files/ifc.js`); tester to try XXE and zip bombs on imports |

## V6 Stored cryptography
| Section | Status | Evidence / note |
|---|---|---|
| V6.1 Data classification (6.1.1 regulated data encrypted at rest) | PARTIAL | Connector credentials AES-256-GCM (`src/server/platform/integrations/vault.js:20`); backups encrypted off-site (`src/server/platform/backup/index.js:147`); files in a bucket with SSE (PACK-57); **the SQLite database file itself is not encrypted** (disk encryption of the host is the owner's, `infra/terraform`) |
| V6.2 Algorithms (6.2.1 fail securely, 6.2.2 vetted) | MET | node:crypto only; AES-256-GCM, HMAC-SHA256, argon2id; no custom crypto apart from AWS SigV4 (published algorithm, test vectors in `tests/storage-contract.test.js`) |
| V6.3 Random values (6.3.1 CSPRNG) | MET | `randomBytes(32)` for tokens (`modules/eng/inbox.js:255`, `admin/apiplatform.js:112`); SAST rule against weak random for tokens |
| V6.4 Secret management (6.4.1 vault) | PARTIAL | Secrets from the environment / AWS Secrets Manager fetch (PACK-58 Ansible); rotation needs a restart (D-108) |

## V7 Error handling and logging
| Section | Status | Evidence / note |
|---|---|---|
| V7.1 Log content (7.1.1 no credentials, 7.1.2 no sensitive data) | MET / VERIFY | Every log entry is redacted before it is written: passwords, tokens, secrets, authorization, cookies and pay are removed by field name. Aadhaar, PAN, bank, GSTIN, phone and e-mail are masked to their last 4 characters. Document contents are never logged, and Bearer tokens and JWTs are caught inside text (`src/server/platform/observability/redact.js:1-20`). This runs in the HTTP logger (`platform/http/logger.js:3`), the integration hub and tracing. The tester should confirm on real log output |
| V7.2 Log processing (7.2.1 authentication events, 7.2.2 access control failures) | MET | Security events for sign-ins, refused requests, elevations, exports (`core_security_events`, `security-api`) |
| V7.3 Log protection (7.3.3 integrity) | MET / PARTIAL | Audit rows append-only by triggers and hash-chained, nightly verify (`core.audit_verify_nightly`, `modules/core/audit/index.js:30`); not by database privileges (D-100) |
| V7.4 Error handling (7.4.1 generic message with an id) | MET | Errors carry a correlation id, no stack (`platform/http/errors.js`); DAST checks error leakage |

## V8 Data protection
| Section | Status | Evidence / note |
|---|---|---|
| V8.1 General (8.1.1 no caching of sensitive data) | MET | `Cache-Control: no-store` on the API; file links `private, no-store` |
| V8.2 Client-side (8.2.1 anti-caching, 8.2.2 browser storage) | VERIFY | The PWA keeps offline work in IndexedDB (04.15 offline engine, PACK-66 forms): **in scope of the mobile/PWA review** — what is stored, for how long, cleared on sign-out |
| V8.3 Sensitive private data (8.3.1 not in URLs, 8.3.4 identified and policy, 8.3.6 erasure) | PARTIAL | DPDP checklist (30.05 FR-04), restricted exports with approval; token links in URLs carry no personal data (hash lookups); retention purge D-036 |

## V9 Communication
| Section | Status | Evidence / note |
|---|---|---|
| V9.1 Client communication security (9.1.1 TLS everywhere, 9.1.2 strong ciphers) | VERIFY | nginx TLS (`infra/nginx/erp.conf`), certificates (runbook `certificate-renewal.md`); HSTS over https; no production endpoint exists yet to test (D-009) |
| V9.2 Server communication security (9.2.1 TLS to back ends) | PARTIAL | Connectors, bucket and SMTP over https in production (`S3_ENDPOINT` https enforced in staging/production, PACK-57); ClamAV and Redis on the host network in clear |

## V10 Malicious code
| Section | Status | Evidence / note |
|---|---|---|
| V10.2 Malicious code search (10.2.1 no phone-home, 10.2.3 no back doors) | MET | SAST rules, CodeQL in CI, secret scan; dependency audit 0 |
| V10.3 Application integrity (10.3.2 signed updates, 10.3.3 subdomain takeover) | PARTIAL | Image built once and deployed by digest (PACK-50); **build provenance is not signed** (no cosign/attestation); release trusted fork runs until D-968 (fixed here) |

## V11 Business logic
| Section | Status | Evidence / note |
|---|---|---|
| V11.1 Business logic security (11.1.2 rate of business actions, 11.1.4 anti-automation, 11.1.6 race conditions) | MET / VERIFY | Idempotency keys required on submit, post, payment, stock and approval routes (`platform/http/idempotency.js:32`); optimistic locking (409); segregation of duties; integer money; **race conditions on approvals and stock** are worth a tester's time |

## V12 Files and resources
| Section | Status | Evidence / note |
|---|---|---|
| V12.1 Upload (12.1.1 size, 12.1.2 compressed files) | MET / VERIFY | Size limits per category, streaming limit (`tests/files.test.js`); zip/xlsx imports: tester to try decompression bombs |
| V12.2 Integrity (12.2.1 type validation) | MET | Allow-list with magic numbers (`src/server/platform/files/types.js:23`), executables refused whatever their name |
| V12.3 Execution (12.3.1 no user-controlled paths) | MET | Storage keys validated in both adapters (`platform/files/storage.js`, `s3.js`); DAST path traversal on file routes |
| V12.4 Storage (12.4.1 outside web root) | MET | Local folder outside the static root or the bucket |
| V12.5 Download (12.5.2 content type, disposition) | MET | Signed short-lived links, validated content type, CSP sandbox, `nosniff` (`modules/core/files/service.js:416-422`) |
| V12.6 SSRF protection (12.6.1 allow-list) | VERIFY | As V5.2 |

## V13 API and web services
| Section | Status | Evidence / note |
|---|---|---|
| V13.1 Generic (13.1.3 no secrets in URLs, 13.1.4 authorisation per resource) | MET / PARTIAL | API keys in headers; route policy per route; token links as V3.1 |
| V13.2 RESTful (13.2.1 methods, 13.2.3 CSRF, 13.2.5 content type) | MET | Methods declared per route; CORS allow-list (`platform/security/headers.js:43`), CSRF header; JSON only |
| V13.3 SOAP | N/A | — |
| V13.4 GraphQL | N/A | — |

## V14 Configuration
| Section | Status | Evidence / note |
|---|---|---|
| V14.1 Build and deploy (14.1.1 repeatable builds, 14.1.5 integrity check) | PARTIAL | Lock file, `npm ci`, one image by digest; no signed provenance (V10.3) |
| V14.2 Dependencies (14.2.1 up to date, 14.2.3 SRI, 14.2.6 unused removed) | MET / PARTIAL | `npm audit` 0 (403 dependencies), audit in CI `security`; **Dependabot security updates and GitHub secret scanning are off** for the repository (D-970); dependency review cannot run (Dependency graph off) |
| V14.3 Unintended disclosure (14.3.2 no debug, 14.3.3 no version headers) | MET | Production mode refuses development settings; `/about` reports the build id only to signed-in users (verify) |
| V14.4 HTTP security headers (14.4.1 content type, 14.4.3 CSP, 14.4.4 nosniff, 14.4.5 HSTS, 14.4.6 referrer, 14.4.7 framing) | MET | `src/server/platform/security/headers.js:17-25`, `platform/http/pipeline.js:19`, CSP `settings.js:5`; DAST header checks; `e2e/security.spec.js` T-03 |
| V14.5 HTTP request header validation (14.5.2 origin, 14.5.3 CORS) | MET | CORS allow-list; foreign origin gets no CORS headers (`security-api` CORS test) |

## Gaps and items for the tester, in priority order
1. **D-968: fixed in PACK-72.** The release pipeline trusted CI runs of fork pull requests (deploy key, `packages: write`). Re-test that a fork's PR cannot trigger the image job.
2. **D-961 / D-964:** the governed BI routes are not audited and the page has no permission (High).
3. **D-010:** `main` is not protected on a public repository (V1.10).
4. **D-969:** password policy defaults below ASVS L2: length 10 instead of 12, and forced 90-day rotation.
5. **D-970:** GitHub secret scanning, push protection and Dependabot are off; no `SECURITY.md` disclosure policy.
6. **VERIFY rows:** token links (expiry, single use, purchase-order links reusable by design), SSRF through webhook URLs, XXE and zip bombs on imports, PWA storage, revoke-all on password change, log content.
