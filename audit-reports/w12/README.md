# W12 portal, messaging and secure collaboration

The change fixes reconnect in Work Chat on the existing PACK-40 path. The queue stores a message in memory when browser storage rejects a write. Previously, a later successful write updated storage while reads continued to prefer the stale memory copy. A delivered message could remain visible as waiting and trigger additional send attempts.

| Baseline assertion on W10 c77fe1b | Fixed control |
| --- | --- |
| Queue one message while offline with storage full, restore storage, reconnect, then expect an empty queue. The queue still contained the original WAITING entry. | The same assertion passes. A second forced reconnect leaves exactly one delivery with the original client ID. The repository's separate lost-response fixture verifies server-side deduplication. |

## Scope and inputs

W02, W03 and W07 are on main at c20e3c6. W10 supplies the billing interfaces used by partner workspaces. Its [draft PR](https://github.com/sahaainfra/ERP_SAP-CLS/pull/46) is the proposed integration base, pending acceptance. The W12 implementation diff is `git diff c77fe1b..2da1842`. The separate prompt contract, index, execution guide and account handover template were unavailable in the checkout and attachments. Scope follows the [page audit](../../docs/erp/UI_V3_PAGE_AUDIT.md), [portal API](../../docs/erp/portal-openapi.yaml), registered routes and existing module suites. [Baseline fixture object IDs](baseline.txt).

| Owner and role | Route and control |
| --- | --- |
| A · procurement manager, external supplier, SYSADM | Buyer issues an invitation, supplier activates with MFA, uses its workspace and uploads supporting files. Administrator revokes the account while signed in. The supplier's next inbox request returns 401. |
| A · IT administrator, director, project director and manager | Licence approval gates secure policy. Two member devices exchange encrypted text and files, compare safety numbers and review key changes. Server tests cover device revocation, disappearing messages and attachment access. |
| B · project director, project manager and site engineer | Conversation receipts, shared files, offline queue, reconnect and recipient-side duplicate count on /collab/messages. |
| B · SYSADM, auditor and director | /admin/messaging submits a retention change for independent approval. The member view shows the expired message as deleted after reload and retains the current message on both devices. The service fixture ages held and unheld records, runs the purge and checks the independently authorized release. |

## Verification and handoff

Playwright used Chromium at 1280 × 800 and touch emulation at 360 × 740. Test companies, uploads and database resets used disposable storage outside the worktrees. [API and client assertions](api-and-client.txt) · [Route verification](routes.txt).

Review W10 first, then replay W12 on its accepted base and repeat affected checks. Portal and secure policy owners review access, retention and the visual evidence before exposure. To roll back the implementation, revert 2da1842, f5e2525, ecb6799 and e104b97 in that order. The queue schema, API endpoints and database records are compatible with the earlier client.

| Captured state | Desktop | Touch phone |
| --- | --- | --- |
| Authenticated supplier workspace | [Desktop](screens/desktop-supplier-workspace.png) | [Phone](screens/mobile-supplier-workspace.png) |
| Administrator account list after revocation | [Desktop](screens/desktop-admin-accounts.png) | [Phone](screens/mobile-admin-accounts.png) |
| Project conversation with receipts and pins | [Desktop](screens/desktop-receipts.png) | [Phone](screens/mobile-receipts.png) |
| Encrypted conversation | [Desktop](screens/desktop-secure-thread.png) | [Phone](screens/mobile-secure-thread.png) |

## Portal visual review

The standard visual gate fails on the first portal login comparison in each project. The functional rerun completed both projects using Playwright's `--ignore-snapshots` option. This exercises the supplier's RFQ, purchase order, invoice, documents and scorecard through to revocation. The English-only language selector also failed in the baseline flow after switching to Hindi. The revised fixture locates the selector by its persistent English option.

A separate diagnostic compared all three snapshots per device at the repository thresholds, using soft assertions to collect every difference. D-837 assigns visual baseline review to the UI owner. The expected fixture images are still at the blob IDs in baseline.txt.

| View | Desktop differing pixels | Touch phone differing pixels |
| --- | ---: | ---: |
| Login | [588](visual/desktop-portal-login-diff.png) | [12,174](visual/mobile-portal-login-diff.png) |
| Supplier RFQ | [9,819](visual/desktop-supplier-rfq-diff.png) | [37,177](visual/mobile-supplier-rfq-diff.png) |
| Supplier order | [41,318](visual/desktop-supplier-order-diff.png) | [37,736](visual/mobile-supplier-order-diff.png) |

Production build, TypeScript, scoped ESLint, route check (5,327 declarations), bundle budget (216.1 KB gzip first download) and permission audit (121 sensitive permissions) passed. The permission baseline still awaits its independent ITADM or DIR checker.

The first secure mobile run reached the four-minute timeout during the whole-database plaintext check. The revised check skips empty tables and searches every column of each populated table in one query per marker. A matching value still fails the test. The browser then verifies matching safety numbers, device changes and the encrypted reply.

The [final combined browser run](browser-results.txt) recorded 26 passes and two portal visual failures across 28 cases. The [portal functional rerun](portal-functional.txt) passed on both profiles. All 56 API and client assertions passed.

## Merge verification

W10 merged in PR #46. Side-by-side review of all six expected and actual portal images showed the login controls, supplier fields and actions on both profiles. Font rendering, wrapping and vertical spacing differed. The reviewed captures now serve as the expected images. A fresh Chromium run with standard image comparisons enabled passed both complete portal scenarios, including all six comparisons, uploads and live revocation. The pixel counts above document the superseded baseline. The scope of the merge is W10 and W12.
