// PACK-48 (AUD-DEF-017): where the E2E run writes its evidence (screenshots, the a11y and device JSON, the manual capture summary).
// A spec names the tracked place the evidence belongs to (`evidence('docs/erp/screenshots/23.03/x.png')`), but by default it is written
// under reports/e2e-evidence/ (ignored by git), so a full E2E run leaves `git status` clean. When a programme part is completed, its
// evidence is copied into docs/erp by `node scripts/promote_evidence.mjs <folder>` and reviewed like any other change (docs/erp/E2E_EVIDENCE.md).
// ERP_E2E_WRITE_DOCS=1 writes straight to docs/erp (the old behaviour, for one spec at a time).
import { join } from 'node:path';

export const EVIDENCE_ROOT = process.env.ERP_E2E_OUT ?? 'reports/e2e-evidence';

/** The path to write the evidence of a tracked docs/erp path to. */
export const evidence = (trackedPath) => (process.env.ERP_E2E_WRITE_DOCS === '1' || !String(trackedPath).startsWith('docs/erp/') ? trackedPath : join(EVIDENCE_ROOT, String(trackedPath).slice('docs/erp/'.length)));

// Billing and contracts audits also run inside CI. Keep the reviewed
// baseline and result directories untouched during normal test runs.
export const auditEvidence = (subdir) => join(EVIDENCE_ROOT, 'audit-reports', subdir);
