#!/usr/bin/env node
// PACK-37: the dead-letter drill (docs/erp/runbooks/dead-letter-drill.md), run on a throwaway in-memory database: a job type and an event
// consumer that fail until their cause is fixed. It shows what an operator sees at each step: the job retried with back-off and then dead, the
// health summary CRITICAL, the alert dataset row that tells the administrators, the cause fixed, the job retried and the event re-driven, and the
// health back to OK. Nothing touches a real database, sends a message or calls an outside system. Usage: node scripts/dead_letter_drill.mjs
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { migrateUp } from '../src/server/platform/db/index.js';
import { createJobRunner } from '../src/server/platform/jobs/index.js';
import { createEventBus } from '../src/server/platform/events/bus.js';
import { publishEvent } from '../src/server/platform/events/index.js';
import { alertDatasets } from '../src/server/platform/alerts/index.js';
import '../src/server/modules/eng/alert-datasets.js';

/** Run the drill; returns the steps with what was seen at each. @param {{ log?: (line: string) => void }} [o] */
export async function deadLetterDrill({ log = () => {} } = {}) {
  const db = new DatabaseSync(':memory:'); migrateUp(db);
  db.prepare("INSERT OR IGNORE INTO org_companies (id, code, legal_name, short_name, created_by, source_type) VALUES (1, 'DRILL', 'Drill company', 'Drill', 'drill', 'drill')").run();
  db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.eng.pack37', 1, 'drill', 0, 1)").run();
  let clock = Date.parse('2026-12-01T05:00:00Z'); const now = () => new Date(clock);
  const jobs = createJobRunner({ db, now, backoffMs: (n) => n * 60_000 });
  const bus = createEventBus({ db, now, maxAttempts: 3, backoffMs: () => 0 });
  let fixed = false; const steps = []; const step = (name, seen) => { steps.push({ name, ...seen }); log(`${steps.length}. ${name}: ${JSON.stringify(seen)}`); };
  jobs.register('drill.bank_file', () => { if (!fixed) throw new Error('The bank SFTP host refused the connection'); return { sent: 1 }; }, { maxAttempts: 3 });
  bus.subscribe('drill.payment.released', () => { if (!fixed) throw new Error('Ledger account 2101 is blocked'); }, { consumer: 'drill.ledger', maxAttempts: 3 });
  const health = () => jobs.health({ companyId: 1 }); const rows = () => alertDatasets.get('core.job_health').query(db, { companyId: 1, now: now(), today: '2026-12-01' });

  const job = jobs.enqueue('drill.bank_file', { run: 'PAY/1' }, { createdBy: 'drill', companyId: 1 });
  for (let i = 0; i < 3; i += 1) { await jobs.runNext(); clock += 10 * 60_000; }
  const j = jobs.get(db.prepare('SELECT id FROM core_jobs WHERE job_id = ?').get(job.jobId).id);
  step('the job failed three times with back-off and is dead', { status: j.status, attempts: j.attempts, error: j.error });
  publishEvent(db, { type: 'drill.payment.released', entity: 'payment', entityId: 1, actorId: 'drill', companyId: 1, data: { amount: 100 } });
  bus.drain(); const dead = db.prepare("SELECT id, status, attempts FROM core_inbox WHERE consumer = 'drill.ledger'").get();
  step('the event consumer failed three times and the event is a dead letter', { status: dead.status, attempts: dead.attempts });
  const h1 = health(); step('the health summary', { status: h1.status, deadJobs: h1.deadJobs.length, deadEvents: h1.deadEvents.length });
  const r1 = rows(); step('the alert dataset core.job_health (rule jobs.dead_letter tells the administrators)', { rows: r1.map((r) => r.fields.kind) });
  fixed = true; step('the cause is fixed (the host and the account are open again)', { fixed });
  const again = jobs.retry(j.id, { actor: 'drill', reason: 'Bank host back after the drill' }); await jobs.runNext();
  bus.redrive(dead.id, { actor: 'drill', reason: 'Ledger account unblocked in the drill' }); bus.drain();
  const j2 = jobs.get(db.prepare('SELECT id FROM core_jobs WHERE job_id = ?').get(again.jobId).id); const e2 = db.prepare('SELECT status FROM core_inbox WHERE id = ?').get(dead.id);
  step('the job is retried as a new job and the event re-driven', { job: j2.status, event: e2.status });
  clock += 8 * 86_400_000; const h2 = health(); step('a week later the summary is OK again and nothing is listed', { status: h2.status, rows: rows().length });
  const audit = db.prepare("SELECT entity, action FROM core_audit_log WHERE action IN ('retry', 'redrive') ORDER BY id").all();
  step('the retry and the re-drive are in the audit trail', { audit: audit.map((a) => `${a.entity}:${a.action}`) });
  db.close();
  return steps;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await deadLetterDrill({ log: (s) => console.log(s) });
