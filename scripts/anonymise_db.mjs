#!/usr/bin/env node
// node scripts/anonymise_db.mjs --from <copy-of-production.sqlite> --out <staging-seed.sqlite>   (PACK-58, ADR-812)
// Staging holds anonymised data only. This makes an anonymised copy of an ERP database and a manifest beside it (<out>.anonymised.json)
// that infra/ansible checks before it loads the copy into staging. The source is opened read-only; --out must not exist.
//  1. replace   by column, across every table: people's names, user names (also in every *_by / actor column), e-mail, phone, address,
//               date of birth, PAN, Aadhaar, UAN, ESIC, bank accounts and IFSC become synthetic values; sign-in secrets, sessions, devices,
//               IP addresses and free text of people's records are removed
//  2. sweep     every original value replaced in step 1 is then replaced wherever else it appears in any text cell (JSON snapshots,
//               audit and event payloads, search index), so a copy cannot survive in a blob
//  3. scan      every text cell is searched for e-mail addresses, Indian mobile numbers, PANs and Aadhaar numbers (Verhoeff-checked) and
//               for any original name; the manifest records the counts per column (never the values) and must show 0 to be loaded
// The audit trail of the copy is emptied (its rows hold the old values and its hash chain cannot survive a rewrite); staging starts a new one.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const opt = (n, d = null) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
export const RULES_VERSION = 1;

// ------------------------------------------------------------ column rules
const PERSON_TABLE = /(_workers|_contacts|_visitors|_candidates|_employees|_nominees|_dependents|_family|_trainees|_drivers|_operators|_users)$/;
const NAME_COL = /^(first|middle|last|full|display|father|mother|spouse|nominee|emergency|driver|contact|custodian|checker|employee|worker|candidate|visitor|guardian|holder|operator|person|patient|witness|requester|from|bank_account)_?name$|^account_name$/;
const USER_COL = /(^|_)by$|^actor$|^(user|fallback_user|owner|sender|recipient|member|assignee)_ref$|^username$|^requested_for$/;
const EMAIL_COL = /(^|_)email(_to)?$|^email_address$/;
const PHONE_COL = /(^|_)(phone|mobile|whatsapp)(_no|_number)?$/;
const ADDRESS_COL = /(^|_)address(_json|_line\d?)?$|^address_line_\d$|^street$/;
const DOB_COL = /^(dob|date_of_birth|birth_date)$/;
const PAN_COL = /(^|_)pan(_no|_number)?$/;
const AADHAAR_COL = /aadha?ar/;
const STAT_COL = /^(uan|esic_ip|esic_no|passport_no|voter_id|driving_licen[cs]e_no)$/;
const BANK_COL = /^(account_(enc|hash|last4|no|no_enc|no_encrypted|number)|bank_account_no|ifsc|bank_ifsc)$/;
const SECRET_COL = /(password|secret|otp|mfa|recovery|refresh)_?(hash|secret|code|token)?$|^(token|token_hash|totp_secret|webauthn_.*)$/;
const TRACE_COL = /^(ip|ip_address|user_agent|device_fingerprint|device_label)$/;
const FREE_TEXT_COL = /^(body|message|text|remarks|notes|comment|comments|reason|description|details|summary|content)$/;
const PERSONAL_TEXT_TABLE = /^(hr_|lab_|msg_|comm_|ess_|scy_|iam_|pay_|hd_|sec_)|incident|induction|grievance|disciplin/;
const CATALOGUE_TABLE = /(permissions|roles|role_mapping|_rules|_templates|_settings|_types|_catalogue|_registry)$/; // configuration, not people's records
const CLEAR_TABLE = /^(iam_sessions|iam_password_resets|iam_login_events|iam_devices|iam_mfa.*|iam_webauthn.*|ui_push_subscriptions|sec_prekeys|sec_devices|off_devices|core_audit_log|core_audit_chain|core_audit_segments|core_outbox|core_security_events|core_idempotency.*|core_sessions?)$/;

const synth = {
  name: (n) => `Person ${n}`,
  user: (n) => `user${n}`,
  email: (n) => `user${n}@example.invalid`,
  phone: (n) => `9000${String(n % 1_000_000).padStart(6, '0')}`,
  address: (n) => `Address ${n}, Hyderabad 500001`,
  dob: () => '1990-01-01',
  pan: (n) => `ANONP${String(n % 10_000).padStart(4, '0')}Z`,
  aadhaar: (n) => String(n % 10_000).padStart(4, '0'),
  stat: (n) => `ANON${String(n).padStart(8, '0')}`,
  bank: (n) => `ANON${String(n).padStart(8, '0')}`,
};

// ------------------------------------------------------------ residual patterns
const VERHOEFF_D = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]];
const VERHOEFF_P = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]];
export const verhoeffValid = (digits) => { let c = 0; [...digits].reverse().forEach((ch, i) => { c = VERHOEFF_D[c][VERHOEFF_P[i % 8][Number(ch)]]; }); return c === 0; };
export const PATTERNS = {
  email: (s) => [...s.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].filter((m) => !/@example\.(invalid|com|in|org)$/i.test(m[0])).length,
  mobile: (s) => [...s.matchAll(/(?<![A-Za-z0-9/.-])(?:\+91[- ]?)?([6-9]\d{9})(?![A-Za-z0-9/.-])/g)].filter((m) => !m[1].startsWith('9000')).length,
  pan: (s) => [...s.matchAll(/\b[A-Z]{3}[PCHABGJLFT][A-Z]\d{4}[A-Z]\b/g)].filter((m) => !m[0].startsWith('ANON')).length,
  aadhaar: (s) => [...s.matchAll(/(?<![A-Za-z0-9])([2-9]\d{3})[ -]?(\d{4})[ -]?(\d{4})(?![A-Za-z0-9])/g)].filter((m) => verhoeffValid(m[1] + m[2] + m[3])).length,
};

/** @param {string} from @param {string} out @param {{log?: (message: string) => void}} [options] */
export function anonymise(from, out, { log = () => {} } = {}) {
  if (existsSync(out)) throw new Error(`${out} exists: choose a new file (nothing is overwritten).`);
  const src = new DatabaseSync(resolve(from), { readOnly: true });
  src.exec(`VACUUM INTO '${resolve(out).replace(/'/g, "''")}'`);
  src.close();
  const db = new DatabaseSync(resolve(out));
  db.exec('PRAGMA foreign_keys = OFF');
  const manifest = { anonymised: false, rulesVersion: RULES_VERSION, createdAt: new Date().toISOString(), replaced: {}, cleared: {}, swept: 0, residual: null };
  const objects = db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'").all();
  const virtual = objects.filter((o) => o.type === 'table' && /VIRTUAL\s+TABLE/i.test(String(o.sql))).map((o) => String(o.name));
  const isShadow = (n) => virtual.some((v) => n !== v && n.startsWith(`${v}_`));
  const tables = objects.filter((o) => o.type === 'table' && !virtual.includes(String(o.name)) && !isShadow(o.name)).map((o) => String(o.name));
  const triggers = objects.filter((o) => o.type === 'trigger');
  for (const t of triggers) db.exec(`DROP TRIGGER "${t.name}"`);

  const originals = new Map(); // original text -> replacement (for the sweep and the name scan)
  const remember = (orig, repl) => { if (typeof orig === 'string' && orig.trim().length >= 4 && orig !== repl) originals.set(orig, repl); };
  const users = new Map(); // user name -> alias, so *_by columns everywhere get the same alias
  if (tables.includes('iam_users')) db.prepare('SELECT id, username FROM iam_users').all().forEach((u) => users.set(u.username, synth.user(u.id)));
  for (const [u, a] of users) remember(u, a);

  db.exec('BEGIN');
  try {
    for (const t of tables) {
      if (CLEAR_TABLE.test(t)) { manifest.cleared[t] = Number(db.prepare(`DELETE FROM "${t}"`).run().changes); continue; }
      const cols = db.prepare('SELECT name, type, "notnull" AS nn FROM pragma_table_info(?)').all(t);
      const plan = [];
      for (const c of cols) {
        const n = String(c.name);
        let kind = null;
        if (EMAIL_COL.test(n)) kind = 'email';
        else if (PHONE_COL.test(n)) kind = 'phone';
        else if (DOB_COL.test(n)) kind = 'dob';
        else if (PAN_COL.test(n)) kind = 'pan';
        else if (AADHAAR_COL.test(n)) kind = 'aadhaar';
        else if (STAT_COL.test(n)) kind = 'stat';
        else if (BANK_COL.test(n)) kind = 'bank';
        else if (ADDRESS_COL.test(n) && n !== 'address_type' && n !== 'addressed_to') kind = 'address';
        else if (NAME_COL.test(n) || (n === 'name' && PERSON_TABLE.test(t))) kind = 'name';
        else if (t === 'iam_users' && n === 'username') kind = 'user';
        else if (USER_COL.test(n) && users.size) kind = 'userRef';
        else if (SECRET_COL.test(n) && !/_(id|at|count|type|kind|status)$/.test(n)) kind = 'secret';
        else if (TRACE_COL.test(n)) kind = 'trace';
        else if (FREE_TEXT_COL.test(n) && PERSONAL_TEXT_TABLE.test(t) && !CATALOGUE_TABLE.test(t)) kind = 'freeText';
        if (kind) plan.push({ col: n, kind, notNull: c.nn === 1 });
      }
      if (!plan.length) continue;
      const rows = db.prepare(`SELECT rowid AS _r, ${plan.map((p) => `"${p.col}"`).join(', ')} FROM "${t}"`).all();
      const upd = db.prepare(`UPDATE "${t}" SET ${plan.map((p) => `"${p.col}" = ?`).join(', ')} WHERE rowid = ?`);
      for (const r of rows) {
        const vals = plan.map((p) => {
          const v = r[p.col];
          if (v === null || v === undefined || v === '') return v ?? null;
          const id = Number(r._r);
          let nv;
          switch (p.kind) {
            case 'userRef': nv = typeof v === 'string' && users.has(v) ? users.get(v) : v; break;
            case 'user': nv = users.get(v) ?? synth.user(id); break;
            case 'secret': nv = p.notNull ? '' : null; break;
            case 'trace': nv = p.notNull ? '' : null; break;
            case 'freeText': nv = 'Redacted'; break;
            case 'dob': nv = synth.dob(); break;
            default: nv = synth[p.kind](id);
          }
          if (nv !== v) { manifest.replaced[`${t}.${p.col}`] = (manifest.replaced[`${t}.${p.col}`] ?? 0) + 1; if (['name', 'email', 'phone', 'address', 'pan', 'stat', 'bank'].includes(p.kind)) remember(String(v), String(nv)); }
          return nv;
        });
        upd.run(...vals, r._r);
      }
    }

    // ---- 2. sweep: the originals wherever they still appear (longest first, so a full name goes before a part of it)
    const pairs = [...originals.entries()].sort((a, b) => b[0].length - a[0].length);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const groups = [];
    for (let i = 0; i < pairs.length; i += 400) groups.push(pairs.slice(i, i + 400));
    const regexes = groups.map((g) => ({ re: new RegExp(g.map(([o]) => esc(o)).join('|'), 'g'), map: new Map(g) }));
    for (const t of tables) {
      if (CLEAR_TABLE.test(t)) continue;
      const textCols = db.prepare('SELECT name FROM pragma_table_info(?) WHERE type = \'TEXT\' OR type = \'\' OR type LIKE \'%CHAR%\' OR type LIKE \'%CLOB%\'').all(t).map((c) => String(c.name));
      if (!textCols.length || !regexes.length) continue;
      const rows = db.prepare(`SELECT rowid AS _r, ${textCols.map((c) => `"${c}"`).join(', ')} FROM "${t}"`).all();
      for (const r of rows) {
        for (const c of textCols) {
          const v = r[c];
          if (typeof v !== 'string' || v.length < 4) continue;
          let nv = v;
          for (const { re, map } of regexes) nv = nv.replace(re, (m) => map.get(m) ?? m);
          if (nv !== v) { db.prepare(`UPDATE "${t}" SET "${c}" = ? WHERE rowid = ?`).run(nv, r._r); manifest.swept += 1; }
        }
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }

  for (const t of triggers) db.exec(String(t.sql));
  for (const v of virtual) { try { db.exec(`INSERT INTO "${v}" ("${v}") VALUES ('rebuild')`); } catch { db.exec(`DELETE FROM "${v}"`); } }

  // ---- 3. scan
  manifest.residual = scan(db, tables, [...originals.keys()].filter((o) => o.length >= 5));
  db.exec('PRAGMA foreign_keys = ON');
  const fk = db.prepare('PRAGMA foreign_key_check').all().length;
  manifest.foreignKeyViolations = fk;
  db.exec('VACUUM');
  db.close();
  manifest.anonymised = manifest.residual.total === 0;
  manifest.sha256 = createHash('sha256').update(readFileSync(resolve(out))).digest('hex');
  writeFileSync(`${resolve(out)}.anonymised.json`, `${JSON.stringify(manifest, null, 1)}\n`);
  log(`${Object.values(manifest.replaced).reduce((a, b) => a + b, 0)} values replaced in ${Object.keys(manifest.replaced).length} columns, ${Object.values(manifest.cleared).reduce((a, b) => a + b, 0)} rows removed from ${Object.keys(manifest.cleared).length} tables, ${manifest.swept} cells swept; residual ${manifest.residual.total}.`);
  return manifest;
}

/** Residual personal data: counts per pattern and per table.column, never the values. */
export function scan(db, tables, names = []) {
  const res = { total: 0, byPattern: { email: 0, mobile: 0, pan: 0, aadhaar: 0, name: 0 }, columns: {} };
  const nameSet = new Set(names);
  for (const t of tables) {
    let cols;
    try { cols = db.prepare('SELECT name FROM pragma_table_info(?)').all(t).map((c) => String(c.name)); } catch { continue; }
    for (const r of db.prepare(`SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${t}"`).all()) {
      for (const c of cols) {
        const v = r[c];
        if (typeof v !== 'string' || v.length < 5) continue;
        const add = (k, n) => { if (!n) return; res.byPattern[k] += n; res.total += n; res.columns[`${t}.${c}`] = (res.columns[`${t}.${c}`] ?? 0) + n; };
        for (const [k, f] of Object.entries(PATTERNS)) add(k, f(v));
        if (nameSet.size && nameSet.has(v)) add('name', 1);
      }
    }
  }
  return res;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const from = opt('from'); const out = opt('out');
  if (!from || !out) { console.error('Usage: node scripts/anonymise_db.mjs --from <copy.sqlite> --out <seed.sqlite>'); process.exit(2); }
  const m = anonymise(from, out, { log: console.log });
  if (!m.anonymised) { console.error(`Residual personal data found (${m.residual.total}); see ${out}.anonymised.json (columns only). Not usable for staging.`); for (const [k, n] of Object.entries(m.residual.columns).slice(0, 20)) console.error(`  ${k}: ${n}`); process.exit(1); }
  console.log(`Anonymised copy: ${out} (sha256 ${m.sha256.slice(0, 16)}…), manifest ${out}.anonymised.json`);
}
