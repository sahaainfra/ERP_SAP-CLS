// PACK-59: a person who reads Telugu gets Telugu. The language columns that still refused 'te' take it (migration 476); a person whose profile
// says Telugu gets the Telugu notification; an employee whose language is Telugu gets the payslip in Telugu (ff.pay.pack59), password-protected,
// with Telugu text that a PDF reader extracts exactly (the shaped A4 layout places Telugu vowel signs correctly, D-913).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready as qaReady, as, fill, key, U as QU } from './qa-helpers.js';
import { createVault } from '../src/server/platform/integrations/vault.js';
import { finOf } from '../src/server/modules/fin/service.js';
import { notificationsOf } from '../src/server/platform/notify/index.js';
import { opensWith } from '../src/server/modules/eng/tpl-protect.js';
import { LANGUAGES } from '../src/server/modules/iam/usermgmt/validators.js';
import { pdfText, squash } from './helpers/pdf-text.mjs';

const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, pay: as('PAY', 'pay1'), emp: as('EMP', 'ravi'), emp2: as('EMP', 'lakshmi') };
const P = '/api/v1/pay';

function payroll(r) {
  const d = r.d; const v = createVault(); finOf(d).ensureSetup(1);
  const uid = (u) => d.prepare('SELECT id FROM iam_users WHERE username = ?').get(u).id;
  const emp = (code, name, user, extra = {}) => {
    const id = fill(d, 'hr_employees', { company_id: 1, emp_code: code, first_name: name.split(' ')[0], full_name: name, gender: 'FEMALE', dob: '1991-03-05', mobile: '9000000000', employment_type: 'PERMANENT', doj: '2020-06-10', record_status: 'APPROVED', employment_status: 'ACTIVE', salary_payment_mode: 'BANK_TRANSFER', user_id: uid(user), email: `${code.toLowerCase()}@example.com`, ...extra });
    fill(d, 'hr_employee_statutory', { company_id: 1, employee_id: id, pf_applicable: 1, esi_applicable: 0, pt_state: 'TS', pan_last4: '1234' });
    fill(d, 'hr_employee_banks', { company_id: 1, employee_id: id, account_enc: v.encrypt(`50100${id}1234567`, `hr_employee_bank/1/${id}`), account_hash: `h${id}`, account_last4: '4567', ifsc: 'HDFC0000123', account_name: name.toUpperCase(), bank_status: 'ACTIVE', verified_status: 'VERIFIED', is_primary: 1 });
    return id;
  };
  const e1 = emp('T1', 'Ravi Kumar', 'ravi'); const e2 = emp('T2', 'Lakshmi Devi', 'lakshmi', { languages_json: '["te"]' });
  const comps = [{ code: 'BASIC', name: 'Basic pay', type: 'EARNING', amount: 25000 }, { code: 'HRA', name: 'House rent allowance', type: 'EARNING', amount: 15000 }, { code: 'PF_EE', name: 'Provident fund (employee)', type: 'DEDUCTION', amount: 1800 }];
  const run = fill(d, 'pay_runs', { company_id: 1, period: '2026-10', run_type: 'REGULAR', status: 'APPROVED', employees_count: 2, gross_paise: 8000000, net_paise: 7640000, tds_paise: 0, locked_at: '2026-11-02T00:00:00Z', doc_no: 'PRUN/2026-10' });
  for (const e of [e1, e2]) fill(d, 'pay_run_lines', { company_id: 1, run_id: run, employee_id: e, days_in_month: 31, payable_days: 31, paid_days: 31, lop_days: 0, components_json: JSON.stringify(comps), gross_paise: 4000000, taxable_paise: 4000000, deductions_paise: 180000, employer_paise: 0, net_paise: 3820000, tds_paise: 0, tds_json: '{"regime":"NEW"}', wages_json: '{}', flags_json: '[]', allocation_json: '[]', payment_mode: 'BANK_TRANSFER', bank_ok: 1 });
  return { run, e1, e2 };
}

test('the language columns take Telugu: a person\'s profile, a payslip and a manual (migration 476); a fourth language is still refused', async () => {
  const r = await qaReady(opened, { users: Object.values(U) }); const d = r.d;
  assert.deepEqual(LANGUAGES, ['en', 'hi', 'te'], 'user management offers Telugu');
  const uid = d.prepare("SELECT id FROM iam_users WHERE username = 'lakshmi'").get().id;
  d.prepare("INSERT INTO iam_user_profiles (company_id, user_id, lifecycle, user_type, language, created_by, source_type) VALUES (1, ?, 'ACTIVE', 'INTERNAL', 'te', 't', 'test') ON CONFLICT DO NOTHING").run(uid);
  d.prepare("UPDATE iam_user_profiles SET language = 'te' WHERE user_id = ?").run(uid);
  assert.equal(d.prepare('SELECT language FROM iam_user_profiles WHERE user_id = ?').get(uid).language, 'te');
  assert.throws(() => d.prepare("UPDATE iam_user_profiles SET language = 'ta' WHERE user_id = ?").run(uid), /CHECK constraint failed/);
  for (const [t, c] of [['pay_payslips', 'lang'], ['man_manuals', 'language']]) {
    const sql = d.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(t).sql;
    assert.match(sql, new RegExp(`${c}\\s+TEXT[^,]*CHECK \\(${c} IN \\('en', 'hi', 'te'\\)\\)`), `${t}.${c} takes te`);
  }
});

test('a person whose profile says Telugu gets the Telugu notification, without a screen preference of their own', async () => {
  const r = await qaReady(opened, { users: Object.values(U) }); const d = r.d;
  const uid = d.prepare("SELECT id FROM iam_users WHERE username = 'lakshmi'").get().id;
  if (d.prepare('SELECT 1 FROM iam_user_profiles WHERE user_id = ?').get(uid)) d.prepare("UPDATE iam_user_profiles SET language = 'te' WHERE user_id = ?").run(uid);
  else d.prepare("INSERT INTO iam_user_profiles (company_id, user_id, lifecycle, user_type, language, created_by, source_type) VALUES (1, ?, 'ACTIVE', 'INTERNAL', 'te', 't', 'test')").run(uid);
  d.prepare("DELETE FROM ui_user_preferences WHERE user_ref = 'lakshmi'").run();
  const n = notificationsOf(d);
  n.notify({ companyId: 1, templateCode: 'tsk.task.assigned', recipients: ['user:lakshmi', 'user:ravi'], data: { taskNo: 'TSK-7', title: 'Shuttering check', dueDate: '2026-12-01', actor: 'pm1', priority: 'high' }, eventKey: 'pack59:te:1', category: 'tasks' });
  const title = (u) => d.prepare("SELECT title FROM ntf_notifications WHERE user_ref = ? AND template_code = 'tsk.task.assigned' ORDER BY id DESC").get(u)?.title;
  assert.equal(title('lakshmi'), 'కొత్త పని: Shuttering check');
  assert.equal(title('ravi'), 'New task: Shuttering check');
});

test('an employee whose language is Telugu gets the payslip in Telugu with ff.pay.pack59 on (English with it off, as before); protected, verifiable', async () => {
  const r = await qaReady(opened, { users: Object.values(U) }); const d = r.d;
  const call = (who, method, path, body, k = key()) => r.api.call(method, `${P}${path}`, { ...who, headers: k, body });
  const f = payroll(r);
  // flag off: the Telugu reader still gets English (no change for a company that has not turned it on)
  let g = await call(U.pay, 'POST', '/payslips/generate', { runId: f.run, employeeIds: [f.e2] }); assert.equal(g.status, 202, JSON.stringify(g.json));
  let rows = (await call(U.pay, 'GET', `/payslips?runId=${f.run}`)).json.data.rows;
  assert.equal(rows.find((x) => x.employeeId === f.e2).lang, 'en');
  // flag on
  d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.pay.pack59', 1, 'PACK-59 test', 0, 1)").run();
  g = await call(U.pay, 'POST', '/payslips/generate', { runId: f.run }); assert.equal(g.status, 202, JSON.stringify(g.json)); assert.equal(g.json.data.generated, 2, JSON.stringify(g.json.data.failed));
  rows = (await call(U.pay, 'GET', `/payslips?runId=${f.run}`)).json.data.rows.filter((x) => x.employeeId === f.e2 || x.employeeId === f.e1);
  const slipTe = rows.find((x) => x.employeeId === f.e2); const slipEn = rows.find((x) => x.employeeId === f.e1);
  assert.equal(slipTe.lang, 'te'); assert.equal(slipEn.lang, 'en', 'an English reader is unchanged');
  // the employee downloads it: protected with her code and date of birth, readable only with them
  const mine = (await call(U.emp2, 'GET', '/payslips/mine')).json.data.rows; assert.equal(mine[0].lang, 'te');
  const pdf = await r.api.raw('GET', `${P}/payslips/${mine[0].id}/download`, U.emp2); assert.equal(pdf.status, 200);
  assert.ok(opensWith(pdf.buffer, 'T205031991'), 'the employee code and the date of birth open it'); assert.ok(!opensWith(pdf.buffer, 'T2'));
  const text = await pdfText(pdf.buffer, { password: 'T205031991' }); // secret-scan:allow (a made-up test value, not a credential)
  for (const w of ['జీతం స్లిప్', 'ఉద్యోగి', 'నికర', 'ధృవీకరణ కోడ్']) assert.ok(text.all.includes(squash(w)), `Telugu "${w}" extracts exactly: ${text.all.slice(0, 200)}`);
  assert.ok(text.all.includes(squash('Lakshmi Devi')), 'the name as entered');
  assert.ok(text.all.includes('38,200.00'), 'the net pay in Indian format');
  // the verification code printed on it is the one recorded for the document
  const doc = d.prepare("SELECT verify_code FROM tpl_generated_docs WHERE doc_type = 'PAYSLIP' AND entity_id LIKE ? AND is_current = 1").get(`PSL-${f.run}-${f.e2}`);
  assert.ok(doc && text.all.includes(squash(doc.verify_code)), 'the printed verification code is the recorded one');
  // the English reader's payslip still comes from the template renderer, in English
  const en = d.prepare('SELECT g.template_id, t.code FROM tpl_generated_docs g JOIN tpl_templates t ON t.id = g.template_id WHERE g.entity_id = ? AND g.is_current = 1').get(`PSL-${f.run}-${f.e1}`);
  assert.ok(en, 'recorded like before');
  // another employee cannot download it
  assert.equal((await r.api.raw('GET', `${P}/payslips/${slipTe.id}/download`, U.emp)).status, 404);
});

test('the translators\' workbook of the Telugu still to write: only missing texts of one namespace, the glossary terms named; unknown filters refused', async () => {
  const { setupCompany, startApi } = await import('./helpers.js');
  await import('../src/server/modules/registry.js');
  const readXlsxFile = (await import('read-excel-file/node')).default;
  const { CATALOGUE } = await import('../src/shared/i18n/locales/index.js');
  const api = await startApi(); await setupCompany(api, { company: '1' });
  const sys = as('SYSADM', 'sys1');
  const ns = 'proc'; // a namespace with English text and little or no Telugu
  const raw = await api.raw('GET', `/api/v1/ui/translations/export?lang=te&only=missing&namespace=${ns}`, sys);
  assert.equal(raw.status, 200);
  assert.match(raw.headers.get('content-disposition'), /translations-proc-te-missing-/);
  const book = await readXlsxFile(raw.buffer);
  const [head, ...rows] = Array.isArray(book[0]?.data) ? book[0].data : book; // a list of sheets in this version of read-excel-file
  const col = (n) => head.indexOf(n);
  const body = rows.filter((r) => r[col('Namespace')] === ns);
  const missing = Object.keys(CATALOGUE.en[ns]).filter((k) => !CATALOGUE.te[ns]?.[k]).length;
  assert.equal(body.length, missing, 'exactly the texts with no Telugu');
  assert.ok(body.every((r) => !r[col('Telugu')]), 'none of them has Telugu');
  const po = body.find((r) => /\bPO\b|\bGST\b/.test(r[col('English')] ?? ''));
  if (po) assert.match(po[col('Note')], /keep in English: /);
  assert.equal((await api.raw('GET', '/api/v1/ui/translations/export?lang=ta', sys)).status, 400, 'only Hindi or Telugu');
  await api.close();
});
