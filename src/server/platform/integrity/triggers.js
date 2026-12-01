// PACK-46 (D-003): triggers that refuse a row pointing at another company's project, or at a company that does not exist, on the
// tables whose company_id has no foreign key. They are not in a migration: 1,900 triggers would add about 1.3 s to every freshly
// migrated database (each unit test makes several). An operator installs them on a real database with
// `node scripts/integrity_triggers.mjs install --db <file>` once the cross_company_references integrity check passes there (ADR-802).
import { ident } from '../db/schema.js';

export const TRIGGER_PREFIX = 'tg_pack46_';

/** The trigger statements for the schema of `db`, one pair per table. */
export function integrityTriggerSql(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  const lit = (t) => `'${t.replaceAll("'", "''")}'`;
  const cols = (t) => db.prepare(`SELECT name FROM pragma_table_info(${lit(t)})`).all().map((r) => r.name);
  const companyFk = (t) => db.prepare(`SELECT 1 FROM pragma_foreign_key_list(${lit(t)}) WHERE "from" = 'company_id'`).get();
  const out = [];
  for (const t of tables) {
    const c = cols(t);
    if (!c.includes('company_id') || t === 'org_companies') continue;
    const tests = [];
    if (c.includes('project_id') && t !== 'org_projects') tests.push(['project_id', "NEW.project_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM org_projects p WHERE p.id = NEW.project_id AND p.company_id = NEW.company_id)", 'the project belongs to another company or does not exist']);
    if (!companyFk(t)) tests.push(['company_id', 'NEW.company_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM org_companies o WHERE o.id = NEW.company_id)', 'no such company']);
    if (!tests.length) continue;
    const when = tests.map(([, w]) => `(${w})`).join(' OR ');
    const watched = [...new Set(['company_id', ...tests.map(([col]) => col)])].join(', ');
    const message = `${t}: ${tests.map(([, , m]) => m).join(' / ')}`.replaceAll("'", "''");
    out.push(`CREATE TRIGGER IF NOT EXISTS ${ident(`${TRIGGER_PREFIX}${t}_ins`)} BEFORE INSERT ON ${ident(t)} WHEN ${when} BEGIN SELECT RAISE(ABORT, '${message}'); END`);
    out.push(`CREATE TRIGGER IF NOT EXISTS ${ident(`${TRIGGER_PREFIX}${t}_upd`)} BEFORE UPDATE OF ${watched} ON ${ident(t)} WHEN ${when} BEGIN SELECT RAISE(ABORT, '${message}'); END`);
  }
  return out;
}

export const installedTriggers = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE ?").all(`${TRIGGER_PREFIX}%`).map((r) => r.name);

export function installIntegrityTriggers(db) {
  const sql = integrityTriggerSql(db);
  db.exec('BEGIN');
  try { for (const s of sql) db.exec(s); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  return installedTriggers(db).length;
}

export function removeIntegrityTriggers(db) {
  const names = installedTriggers(db);
  db.exec('BEGIN');
  try { for (const n of names) db.exec(`DROP TRIGGER IF EXISTS ${ident(n)}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  return names.length;
}
