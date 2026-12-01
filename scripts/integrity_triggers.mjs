#!/usr/bin/env node
// node scripts/integrity_triggers.mjs <install|remove|status> --db <file>
// PACK-46 (D-003): install, remove or count the triggers that refuse a row pointing at another company's project or at a company that
// does not exist (src/server/platform/integrity/triggers.js). `install` first runs the cross_company_references integrity check and
// refuses while it fails: fix the data first. Take a backup before installing on a live database; `remove` is the rollback.
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { runChecks } from '../src/server/platform/integrity/index.js';
import { installIntegrityTriggers, installedTriggers, removeIntegrityTriggers } from '../src/server/platform/integrity/triggers.js';
import '../src/server/modules/registry.js';

const args = process.argv.slice(2);
const action = args[0];
const file = args.includes('--db') ? resolve(args[args.indexOf('--db') + 1]) : null;
if (!['install', 'remove', 'status'].includes(action) || !file) { console.error('Usage: node scripts/integrity_triggers.mjs <install|remove|status> --db <file>'); process.exit(2); }
if (!existsSync(file)) { console.error(`No database at ${file}`); process.exit(2); }
const db = new DatabaseSync(file);
let code = 0;
if (action === 'status') console.log(`${installedTriggers(db).length} PACK-46 integrity triggers installed in ${file}`);
if (action === 'remove') console.log(`Removed ${removeIntegrityTriggers(db)} PACK-46 integrity triggers.`);
if (action === 'install') {
  const r = runChecks(db, { only: ['cross_company_references'] }).results[0];
  if (r.status === 'fail') { console.error(`Not installed: ${r.failures} row(s) already point at another company. First ones: ${JSON.stringify(r.samples)}`); code = 1; }
  else console.log(`Installed: ${installIntegrityTriggers(db)} PACK-46 integrity triggers (${r.checked} references checked, none across companies).`);
}
db.close();
process.exit(code);
