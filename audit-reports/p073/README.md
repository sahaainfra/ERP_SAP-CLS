# P073 Approval Matrix

The W02 / M-ENG route is `/admin/approval-matrix`. Baseline `a44ebf2e6605cc8085566f14a56138d3568965f4` includes the approved P071–P072 work. Implementation commit `29210aeaa5b2899ff290bf5148a485499454ab6a` is on `p073/approval-matrix`.

| Browser size | Role | Expected result | Outcome |
| --- | --- | --- | --- |
| 1280 × 800 | SYSADM | Filter to Payment release, read its version, focus the new-version selector. | Passed. [Before](before-1280.png) · [After](after-1280.png) |
| 768 × 1024 | SYSADM | Same record and controls fit the tablet shell. | Passed. [Before](before-768.png) · [After](after-768.png) |
| 360 × 740 | SYSADM | Read results without horizontal page overflow and operate the selector by keyboard. | Passed. [Before](before-360.png) · [After](after-360.png) |

At each size the selector measured at least 44 CSS pixels tall and the route's axe scan found zero serious or critical WCAG 2.1 A/AA issues. The checked-in desktop and mobile form floorplans and the supplied brief guided the changes. The separate prompt contract, M-ENG contract and execution guide were unavailable. The reviewer approved all three sizes on 2026-12-05.

The SYSADM maker entered by menu and direct link. The AUD viewer had no creation control. The SK requester received the permission-denied state. The route requires `eng.matrix.view`, creation requires `eng.matrix.manage`, and disabling `ff.eng.p0402` blocked the route.

In an isolated company the browser filtered to a seeded payment matrix, then to an empty result. It verified zero payment drafts before selection, the server's refusal to create a reference-only subcontract work order version, and preservation of that selection. After the server created a payment draft, the test interrupted the response. Retry opened the saved editor ID and the draft count remained one. A failing filtered read retained the name input and recovered through the retry control.

The production build, typecheck, changed-file lint and 47 Node tests passed. These covered approval routing, activation, delegation, escalation, project and company scope, versioned documents, and Excel row validation. Initial browser assertions were corrected to expect the client's normalized HTTP 503 error and to interrupt all automatic read retries when testing manual recovery.

The final matrix, document and engineering browser run passed 17 cases and skipped seven viewport-specific cases as configured. An earlier run on an alternate database hit duplicate fixture keys because the engineering spec writes directly to the standard database. The final run used the repository configuration and passed. The route checkpoint is complete.
