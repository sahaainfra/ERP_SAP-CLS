#!/usr/bin/env node
// PACK-53 (30.10), read-only: the go-live readiness board as the application evaluates it, on a freshly migrated database (no production records
// exist), with the repository evidence of each criterion. Writes pack-reports/PACK-53/: board.json (the app's own evaluation),
// readiness-import.json (per criterion: proposed status, evidence, note — for its owner to review and enter through
// POST /api/v1/tst/golive/checklist/:id), decision-draft.json (a NO_GO record for the go/no-go meeting to complete: attendees and
// minutes are the meeting's). Nothing is signed or submitted by this tool.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApi } from '../../tests/helpers.js';
import '../../src/server/modules/registry.js';

const out = join(process.cwd(), 'pack-reports', 'PACK-53'); mkdirSync(out, { recursive: true });
const api = await startApi();
api.db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.qa.p3010', 1, 'PACK-53 evaluation', 0, 1)").run();
const H = { user: 'pack53', roles: 'PCMGR', company: '1', headers: { 'idempotency-key': `p53-${Date.now()}` } };
const ev = await api.call('POST', '/api/v1/tst/golive/evaluate', H);
if (ev.status !== 200) { console.error(ev.status, JSON.stringify(ev.json)); process.exit(1); }
const board = ev.json.data;
await api.close();

// the evidence in the repository, by criterion: [proposed status, evidence (files, defects, commands), note for the owner]
const E = {
  GATE_G1: ['NOT_MET', ['docs/erp/PROGRESS.csv (196 parts Ready for review, 40 In progress; no gate record)', 'pack-reports/PACK-52_REPORT.md'], 'No programme gate has been passed by its approvers; gates are signed by people in the app (G1-G7).'],
  SECURITY: ['NOT_MET', ['D-812: independent penetration test not performed', 'scripts/scope_probe.mjs: 0 read/write leaks (PACK-46)', 'D-905, D-906, D-916 open (Medium/Low)'], 'Automated scans and the cross-company probe are clean; the independent penetration test (D-812, High) has not been done.'],
  PERFORMANCE: ['NOT_MET', ['D-814: load test target not met on the lab machine', 'docs/erp/perf/pack45/', 'D-683: phone Lighthouse targets not met on 4 of 5 pages'], 'Needs a load test on production-sized hardware.'],
  BACKUPS: ['NOT_MET', ['docs/erp/dr/DRILL_LOG.md (clean-machine drills: RTO 56 s / 101 s, RPO 55.5 s / 64 s)', 'scripts/dr_clean_restore.mjs', 'D-009: no production host'], 'Proven on this machine; the criterion needs a verified backup and a restore test of the production installation.'],
  RUNBOOKS: ['OPEN', ['docs/erp/runbooks/ (deploy, restore with the clean-machine procedure, rollback, incident-response, rotate-secrets, ...)'], 'Written; each runbook is approved in the app by its owner.'],
  ONCALL: ['OPEN', ['docs/erp/runbooks/incident-response.md'], 'Needs named L1, L2 and L3 people for the four weeks after go-live.'],
  SUPPORT_MODEL: ['OPEN', ['docs/erp/guides/README.md (site role guides en/hi/te)', 'Help & Support (29.08)'], 'Manual criterion: the business agrees the support model and contacts.'],
  ACCESSIBILITY: ['NOT_MET', ['docs/erp/a11y/REAL_DEVICE_UAT.md (not yet run, D-146)', 'PACK-44 phone sweep: 755 pages, none scrolls sideways', 'D-901 visual baseline'], 'Real-device and screen-reader sessions are done by people (D-146).'],
  DOCUMENTATION: ['OPEN', ['Documentation Library (30.09): manuals generated, owner approvals pending (D-816)', 'docs/erp/guides/REVIEW.md (native review of hi/te)', 'D-913'], 'The owners approve the package of the release build.'],
  TRAINING: ['OPEN', ['docs/erp/guides/ (role guides and video scripts)'], 'Training sessions and their attendance (>= 90 % of active users) are recorded by HR.'],
  UAT_SIGNED: ['NOT_MET', ['UAT scripts are generated in the app (POST /tst/golive/uat/scripts/generate); none run'], 'Business users run the scripts; each module owner signs off.'],
  NO_S1_S2: ['OPEN', ['docs/erp/DEFECTS.md: 788 open rows (development register; severities High/Medium/Low, not UAT S1-S4)'], 'UAT defects are triaged in the app once UAT starts.'],
  DATA_MIGRATION: ['NOT_MET', ['29.05 In progress (docs/erp/COMPLETION/29.05.md)', 'Part 64 (legacy import) not started'], 'Migration objects are signed by their owners.'],
  DRY_RUN: ['NOT_MET', ['scripts/rehearse_image_pipeline.sh (containers, this machine)', 'scripts/rollback_drill.mjs', 'D-009: no staging host'], 'A cut-over dry run on the target environment inside its window.'],
  COMMUNICATION: ['OPEN', [], 'Optional: the communication plan (dates, freeze, who to call).'],
};
for (const g of ['G2', 'G3', 'G4', 'G5', 'G6', 'G7']) E[`GATE_${g}`] = E.GATE_G1;
const missingFiles = [];
const items = board.items.map((it) => {
  const [status, evidence, note] = E[it.criterion] ?? ['OPEN', [], 'no repository evidence mapped'];
  for (const e of evidence) { const f = /^((?:docs|scripts|pack-reports|src)\/[^\s:(]+)/.exec(e)?.[1]; if (f && !existsSync(f.replace(/\/$/, ''))) missingFiles.push(f); }
  return { id: it.id, criterion: it.criterion, title: it.title, mandatory: it.mandatory, owner: it.ownerRole, appStatus: it.status, appDetail: it.detail ?? null, proposed: { status, evidence: evidence.map((x) => x.slice(0, 300)), note } };
});
const blocking = items.filter((i) => i.mandatory && i.proposed.status !== 'MET');
const draft = { meetingAt: null, attendees: [], recommendation: 'NO_GO', goLiveAt: null, minutes: `Recommendation NO_GO (prepared ${new Date().toISOString().slice(0, 10)}, PACK-53). Mandatory criteria not met: ${blocking.map((b) => b.criterion).join(', ')}. The application is built and tested; what blocks is evidence that only the production installation and people can give: gate approvals, the independent penetration test (D-812), a production-sized load test (D-814), production backups and a dry run on the target host (D-009), UAT and module sign-offs, training, data migration sign-off. Attendees, meeting time and these minutes are completed by the meeting before submission (POST /api/v1/tst/golive/decisions).` };
writeFileSync(join(out, 'board.json'), `${JSON.stringify(board, null, 1)}\n`);
writeFileSync(join(out, 'readiness-import.json'), `${JSON.stringify(items, null, 1)}\n`);
writeFileSync(join(out, 'decision-draft.json'), `${JSON.stringify(draft, null, 1)}\n`);
console.log(JSON.stringify({ criteria: items.length, mandatory: items.filter((i) => i.mandatory).length, appReady: board.ready, appNotMet: board.mandatoryOpen.length, proposedBlocking: blocking.length, missingFiles }, null, 1));
