# P092–P094 admin notifications and communications

Baseline `78bc36e97e55ad3a0e262b0afe261db114b589e6`. Implementation `9f4cfa5da307c730f2a00101392e10a72f9a59dd`. The browser scenarios use a fresh synthetic company, development role headers, a personal test notification and a sample addressed to fixture@example.com.

| Route | Role and permission | Feature flag | Verified behavior |
| --- | --- | --- | --- |
| /admin/notification-templates | SYSADM maker, ntf.template.view and ntf.template.edit. ITADM approves. | ff.eng.p0406 | Open a seeded template, preview a translation, reject an unknown fact, retain the draft through a failed request, retry preview and replay an accepted proposal using its original request key. The previous version remains active until approval. |
| /admin/notification-deliveries | ITADM, ntf.delivery.view and ntf.delivery.retry | ff.eng.p0406 | List, totals, chart and CSV use the same company and filter criteria. Retry a failed delivery and verify the service rejects a second retry while it is pending. Addresses stay masked. |
| /admin/communication-log | ITADM, comm.log.view | ff.eng.p0407 | Reconcile filtered counts and CSV using outgoing blocked SMS fixtures. Preserve the connector trail, direction, masked address and reason. All communication statuses are represented in the chart. |

The report date fields use inclusive UTC days. Searches that match nothing show zero totals. Reversed dates disable export. The browser exercises a failed export and a successful retry. Exports keep their existing audited schema and limit of 100 records, with a visible limit notice when more records match.

## Screen captures

| Route | 1280 × 800 | 768 × 1024 | 360 × 740 |
| --- | --- | --- | --- |
| notification-templates | [Before](baseline-notification-templates-1280.png) · [After](updated-notification-templates-1280.png) | [Before](baseline-notification-templates-768.png) · [After](updated-notification-templates-768.png) | [Before](baseline-notification-templates-360.png) · [After](updated-notification-templates-360.png) |
| notification-deliveries | [Before](baseline-notification-deliveries-1280.png) · [After](updated-notification-deliveries-1280.png) | [Before](baseline-notification-deliveries-768.png) · [After](updated-notification-deliveries-768.png) | [Before](baseline-notification-deliveries-360.png) · [After](updated-notification-deliveries-360.png) |
| communication-log | [Before](baseline-communication-log-1280.png) · [After](updated-communication-log-1280.png) | [Before](baseline-communication-log-768.png) · [After](updated-communication-log-768.png) | [Before](baseline-communication-log-360.png) · [After](updated-communication-log-360.png) |

The three-route test checks the menu and direct entry, restricted PM and flag-off states, keyboard focus, a 44px minimum control height, horizontal page overflow and scoped axe WCAG 2 A/AA and 2.1 A/AA findings. The page briefs and the repository’s part 04.06 and 04.07 contracts supplied the acceptance criteria. The separately named prompt contract, M-ENG contract, floorplan instructions and execution guide were unavailable. Visual sign-off is pending an approved page and device reference.

## Verification

The production build, TypeScript, changed-file ESLint and Git patch checks passed. All 29 tests in documents, eng-pack37, notifications and communication passed. The three-route Chromium run passed all three viewport checks with zero serious or critical axe findings.

The final browser regression run covered notifications, communication, documents and engg. Chromium passed 20 cases and skipped four mobile-project repeats as configured. The P092–P094 case exercised all three viewport sizes in its desktop-project run.
