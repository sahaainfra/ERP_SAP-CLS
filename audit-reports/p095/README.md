# P095 Channel Settings

Route `/admin/communication-channels` requires `comm.channel.view` and company flag `ff.eng.p0407`. Proposals, sample delivery and provider sync additionally require `comm.channel.edit`. The test fixture uses development role identities, an isolated company and sandbox connectors.

Baseline `78bc36e97e55ad3a0e262b0afe261db114b589e6`. Implementation `ed878b649de08ddfb9f96390a4a7068fb14adbc6`.

| Chromium viewport | Original | Updated | Result |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) | Pass |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) | Pass |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) | Pass |

## Acceptance

- The ITADM maker opened the direct URL and entered from the menu. An untouched form, a reason alone and a reverted rate kept submission disabled. Invalid rates failed browser validation. Enabling e-mail with no first connector displayed the service’s validation message.
- A sample POST succeeded on the server and lost its response in the browser test. The retry replayed the original request key. The entered recipient, configuration rate and proposal reason survived. An initial settings read failure showed a retry action and recovered to the approved settings.
- A missing WhatsApp connector previously produced a generic server error when the sign-in policy specified an unconfigured connector code. The route now reports the missing configuration. After registering the sandbox connector, retry read four templates and preserved the open draft.
- A separate SYSADM had read-only settings and no sample action. Returning the ITADM proposal kept the active rate at 600. The maker sent a revised proposal, and SYSADM approval activated the revised rate of 126. The existing communication scenarios also exercised connector failover, DLT text registration, sample delivery and the communication log.
- EMP saw the denied state on direct entry and had no menu link. Disabling the flag gated direct access and removed the ITADM menu link.
- At each size, the rate field received keyboard focus, had a minimum height of 44 CSS pixels and the page fit the viewport width. Scoped WCAG 2 and 2.1 A/AA axe scans found zero serious or critical violations.

The page brief, existing form floorplan evidence and part 04.07 module documentation supplied the acceptance criteria. The separately named prompt contract, M-ENG and Form instructions and execution guide were unavailable. The next dependency is owner visual approval against a chosen page and device reference.

## Verification

The production build, TypeScript, changed-file ESLint and Git patch checks passed. All 21 unit and API tests in documents, eng-pack37 and communication passed. Playwright passed 15 communication, documents and engg cases. One mobile-project repeat was skipped because the P095 scenario exercises all three sizes in its desktop-project run.
