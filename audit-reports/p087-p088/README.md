# P087 RACI Matrix and P088 My Accountability

The reviewer approved both routes at 1280 × 800, 768 × 1024, and 360 × 740. The comparisons use the same synthetic HR manager, project manager, and draft project before and after the changes.

| Route | Desktop | Tablet | Phone |
| --- | --- | --- | --- |
| P087 `/admin/raci` | [Before](before-raci-1280.png) · [After](after-raci-1280.png) | [Before](before-raci-768.png) · [After](after-raci-768.png) | [Before](before-raci-360.png) · [After](after-raci-360.png) |
| P088 `/accountability` | [Before](before-accountability-1280.png) · [After](after-accountability-1280.png) | [Before](before-accountability-768.png) · [After](after-accountability-768.png) | [Before](before-accountability-360.png) · [After](after-accountability-360.png) |

## Route behavior

- **P087** uses `acc.raci.view` for access and `acc.raci.maintain` for edits. The HR manager can edit a draft project, apply a template, and check accountability gaps. Changing scope clears the previous scope’s draft. Refetching the same scope preserves edits. A save retry after a lost response reuses its idempotency key. A live project sends changes for approval. The storekeeper receives the permission state.
- **P088** shows the signed-in person’s responsibilities, overdue approvals, recent activity, and score. Project choices include their current project assignments and ledger history. The selected project scopes overdue approvals as well as activity. The selected period scopes recent activity and the score. Current responsibilities and overdue approvals are assessed as of today. A failed read retains the selected filters for Retry. A storekeeper with no assignments sees the empty state.

## Verification

The route tests use feature flag `ff.eng.p0405` and exercise direct and menu navigation, a disabled flag, keyboard focus, a 44px minimum for the sampled filter control, and page overflow at all three viewport sizes. Axe scanned the content of each route for WCAG 2 A/AA and 2.1 A/AA findings. All six scans had zero serious or critical findings.

The server regression run passed all 51 tests across accountability, documents, engineering, workflow and Excel. The baseline was `7e142c8`. The supplied briefs and the repository’s Form reference informed this change. The standalone prompt contract, M-ENG contract, and execution guide referenced by the briefs could not be located in the checkout.

Implementation commit `119cf56098c08358331f142720590b1b84e8c8a1` passed the production build, TypeScript, targeted ESLint, and whitespace checks. The focused browser scenario passed on the final build, including a server-accepted RACI save followed by a simulated lost response, a successful retry with the same key, filter recovery, navigation, and direct-link checks with the flag disabled. An earlier run stopped because the test’s project selector also matched the shell control. The corrected selector targets the project filter within My Accountability.

The final Playwright regression run across accountability, documents, and engineering passed 14 cases with two intentional skips. One scenario runs only on desktop and the other exercises all three sizes in one invocation. Both routes passed their acceptance checks. The next integration step is review of this branch for merge.
