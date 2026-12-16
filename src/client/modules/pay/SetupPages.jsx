import Truncate from '../../platform/design/Truncate.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { money } from '../fin/api.js';
import { AskPanel, GlError, useGlRunner } from '../fin/JournalsPage.jsx';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { Decide, RUPEES, Rows, Tabs, dateOk, istToday, summary, useKept } from '../fin/pageParts.jsx';
import { FileButton, FileError, fold, guardOf, useFile, usePerms } from './payParts.jsx';
import { TONE, setup } from './api.js';

// Part 24.01: payroll set-up — pay components and the formula builder, salary structures with the CTC preview, employee pay assignments and revisions (with the
// breakup, the previous assignment and the arrears of a retro revision, and the decision panel), statutory parameters by date and state, the payroll calendar.
// P685–P688: the four routes carry fin-masters (44 px targets) and their forms check what the server checks before sending, in a summary that takes the focus
// and links to each field, with the server's answers at their fields and what was typed kept. The tab, the status, the parameter and the year are kept in
// the address. A record that does not exist says so with the way back. A role that only reads is offered nothing to change and is told who changes it. The
// pay date and the deletion of a draft are asked on the page, not in a pop-up; a file that cannot be made is said on the page. No form is pinned on a phone.
const TYPES = ['EARNING', 'DEDUCTION', 'EMPLOYER', 'REIMBURSEMENT'];
const METHODS = ['FIXED', 'PERCENT', 'FORMULA', 'BALANCE', 'STATUTORY', 'INPUT'];
const CODE = /^[A-Z][A-Z0-9_]{1,19}$/;
const PERCENT = /^\d+(\.\d{1,2})?$/;
const amt = (v, t) => (v == null ? t('ps.masked') : money(v));
const status = (x, t) => <StatusBadge status={TONE[x.status] ?? 'CANCELLED'} label={t(`ps.st.${x.status}`)} />;
const missingOf = (t, to, back) => ({ title: t('ps.notFound'), body: t('ps.notFoundBody'), to, back });

function Breakup({ b, t, testid = 'ps-breakup' }) {
  return (<div data-testid={testid}><KpiRow label={t('ps.breakup')}><KpiTile label={t('ps.gross')} value={money(b.fullGross ?? b.gross)} amount={b.fullGross ?? b.gross} kind="money" valueTestid={`${testid}-gross`} /><KpiTile label={t('ps.employer')} value={money(b.employer)} amount={b.employer} kind="money" /><KpiTile label={t('ps.ctcMonthly')} value={money(b.ctcMonthly)} amount={b.ctcMonthly} kind="money" valueTestid={`${testid}-ctc`} /><KpiTile label={t('ps.net')} value={money(b.net)} amount={b.net} kind="money" /></KpiRow>
    {TYPES.map((ty) => { const ls = b.lines.filter((l) => l.type === ty && (l.amount || l.full)); return ls.length === 0 ? null : <div key={ty} className="mdm-panel pay-card"><h3 className="small">{t(`ps.type.${ty}`)}</h3><ul className="lp-list">{ls.map((l) => <li key={l.code} className="pay-line"><span>{l.code} · {l.name}</span><span className="num">{money(l.full ?? l.amount)}</span></li>)}</ul></div>; })}
    {b.wages && <p className="muted small">{t('ps.wagesNote', { wages: money(b.wages.codeWages), added: money(b.wages.addedBack), pf: money(b.pfWage) })}</p>}</div>);
}

// ---- P685: components and structures ----
function ComponentForm({ c, t, names, onDone, onClose }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner();
  const [f, setF] = useState({ code: c?.code ?? '', name: c?.name ?? '', type: c?.type ?? 'EARNING', method: c?.method ?? 'FIXED', formula: c?.formula ?? '', percent: c?.percent == null ? '' : String(c.percent), baseCodes: (c?.baseCodes ?? []).join(', '), sequence: String(c?.sequence ?? 100), wageClass: c?.wageClass ?? 'WAGES', taxable: c?.taxable ?? true, pf: c?.pf ?? false, esi: c?.esi ?? true, pt: c?.pt ?? true });
  const [test, setTest] = useState(null); const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const bases = () => f.baseCodes.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  const code = (c?.code ?? f.code).trim().toUpperCase();
  const body = () => ({ ...(c ? { id: c.id, version: c.version } : { code }), name: f.name.trim(), type: f.type, method: f.method, sequence: Number(f.sequence), wageClass: f.wageClass, taxable: f.taxable, pf: f.pf, esi: f.esi, pt: f.pt, ...(f.method === 'FORMULA' ? { formula: f.formula.trim() } : {}), ...(f.method === 'PERCENT' ? { percent: Number(f.percent), baseCodes: bases() } : {}) });
  const labels = { code: t('ps.code'), name: t('ps.name'), method: t('ps.method'), formula: t('ps.formula'), percent: t('ps.percent'), baseCodes: t('ps.baseCodes'), sequence: t('ps.sequence'), statutoryCode: t('ps.method') };
  const save = (e) => {
    e.preventDefault(); setTest(null);
    if (!check(setError, { code: !c && !CODE.test(code) && t('ps.v.code'), name: f.name.trim().length < 2 && t('ps.v.name'), sequence: !(/^\d{1,3}$/.test(f.sequence) && Number(f.sequence) >= 1) && t('ps.v.sequence'), formula: f.method === 'FORMULA' && !f.formula.trim() && t('ps.v.formula'), percent: f.method === 'PERCENT' && !(PERCENT.test(f.percent) && Number(f.percent) > 0 && Number(f.percent) <= 1000) && t('ps.v.percent'), baseCodes: f.method === 'PERCENT' && bases().length === 0 && t('ps.v.baseCodes') }, summary(tf))) return;
    run(() => setup.saveComponent(body())).then((r) => r && onDone(t('ps.savedCode', { code })));
  };
  const reload = error?.status === 409 && c ? <button type="button" className="btn" onClick={onClose} data-testid="ps-comp-reload">{t('ps.reload')}</button> : null;
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby={`ps-comp-h-${c?.id ?? 'new'}`} data-testid="ps-comp-form"><h2 id={`ps-comp-h-${c?.id ?? 'new'}`}>{c ? `${c.code} · ${c.name}` : t('ps.newComponent')}</h2>
    <FormErrors error={error} labels={labels} testid="ps-comp-errors" action={reload} />
    <div className="form-grid">
      {!c && <Field label={t('ps.code')} name="code" error={error} hint={t('ps.u.code')}><input name="code" value={f.code} onChange={set('code')} maxLength={20} autoCapitalize="characters" data-testid="ps-comp-code" /></Field>}
      <Field label={t('ps.name')} name="name" error={error}><input name="name" value={f.name} onChange={set('name')} maxLength={120} data-testid="ps-comp-name" /></Field>
      <Field label={t('ps.typeLabel')} name="type" error={error}><select name="type" value={f.type} onChange={set('type')}>{TYPES.map((x) => <option key={x} value={x}>{t(`ps.type.${x}`)}</option>)}</select></Field>
      <Field label={t('ps.method')} name="method" error={error}><select name="method" value={f.method} onChange={set('method')} data-testid="ps-comp-method">{METHODS.map((x) => <option key={x} value={x}>{t(`ps.m.${x}`)}</option>)}</select></Field>
      {f.method === 'FORMULA' && <Field label={t('ps.formula')} name="formula" error={error} hint={t('ps.formulaHelp', { names: names.join(', ') })}><input name="formula" className="pay-mono" value={f.formula} onChange={set('formula')} maxLength={500} data-testid="ps-comp-formula" /></Field>}
      {f.method === 'PERCENT' && <><Field label={t('ps.percent')} name="percent" error={error} hint={t('ps.u.percent')}><input name="percent" inputMode="decimal" value={f.percent} onChange={set('percent')} data-testid="ps-comp-percent" /></Field><Field label={t('ps.baseCodes')} name="baseCodes" error={error} hint={t('ps.u.baseCodes', { names: names.join(', ') })}><input name="baseCodes" value={f.baseCodes} onChange={set('baseCodes')} data-testid="ps-comp-bases" /></Field></>}
      <Field label={t('ps.sequence')} name="sequence" error={error} hint={t('ps.u.sequence')}><input name="sequence" inputMode="numeric" value={f.sequence} onChange={set('sequence')} data-testid="ps-comp-seq" /></Field>
      <Field label={t('ps.wageClass')} name="wageClass" error={error}><select name="wageClass" value={f.wageClass} onChange={set('wageClass')}>{['WAGES', 'EXCLUDED', 'NOT_REMUNERATION'].map((x) => <option key={x} value={x}>{t(`ps.wc.${x}`)}</option>)}</select></Field></div>
    <fieldset className="actions-row"><legend className="small">{t('ps.appliesTo')}</legend>{[['taxable', t('ps.taxable')], ['pf', 'PF'], ['esi', 'ESI'], ['pt', 'PT']].map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={f[k]} onChange={set(k)} />{l}</label>)}</fieldset>
    {test && <p className="small" data-testid="ps-formula-test" role="status">{test.ok ? t('ps.testResult', { amount: money(test.amount) }) : test.problems.join(' ')}</p>}
    <div className="actions-row ff-actionbar">
      {f.method === 'FORMULA' && <button type="button" className="btn" disabled={busy} onClick={() => { if (!check(setError, { formula: !f.formula.trim() && t('ps.v.formula') }, summary(tf))) return; run(() => setup.testFormula({ code: CODE.test(code) ? code : 'NEW_COMPONENT', formula: f.formula.trim(), values: { BASIC: 30000, DA: 0 } })).then((r) => r && setTest(r)); }} data-testid="ps-formula-test-btn">{t('ps.testFormula')}</button>}
      <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ps-comp-save">{busy ? t('ps.saving') : t('ps.save')}</button>
      <button type="button" className="btn" disabled={busy} onClick={onClose} data-testid="ps-comp-cancel">{t('ps.cancel')}</button></div></form>);
}

function StructureForm({ t, comps, onDone, onClose }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner();
  const [nf, setNf] = useState({ code: '', name: '', grade: '', senior: false, codes: ['BASIC', 'HRA', 'CONVEYANCE', 'SPECIAL', 'PF_EE', 'PT', 'PF_ER', 'EPS_ER', 'EDLI_ER', 'PF_ADMIN', 'GRATUITY'], values: { CONVEYANCE: '1600' } });
  const usable = comps.filter((c) => c.status === 'ACTIVE' && c.method !== 'INPUT'); const fixed = (code) => comps.find((c) => c.code === code)?.method === 'FIXED';
  const valueOf = (code) => String(nf.values[code] ?? '').trim();
  const save = (e) => {
    e.preventDefault(); const code = nf.code.trim().toUpperCase();
    const bad = Object.fromEntries(nf.codes.filter((k) => fixed(k) && valueOf(k) !== '' && !RUPEES.test(valueOf(k))).map((k) => [`value-${k}`, t('ps.v.amount')]));
    if (!check(setError, { code: !CODE.test(code) && t('ps.v.code'), name: nf.name.trim().length < 2 && t('ps.v.name'), components: nf.codes.length === 0 && t('ps.v.components'), ...bad }, summary(tf))) return;
    const components = nf.codes.map((k) => ({ code: k, ...(fixed(k) && valueOf(k) !== '' ? { value: Number(valueOf(k)) } : {}) }));
    run(() => setup.saveStructure({ code, name: nf.name.trim(), grade: nf.grade.trim() || null, senior: nf.senior, components })).then((r) => r && onDone(r));
  };
  // the server names a component by its place in what was sent: its message goes to that component's amount
  const shown = fold(error, (k) => { const m = /^components\.(\d+)\.(\w+)$/.exec(k); return m ? (m[2] === 'value' ? `value-${nf.codes[Number(m[1])]}` : 'components') : k; });
  const labels = { code: t('ps.code'), name: t('ps.name'), grade: t('ps.grade'), components: t('ps.componentsOf'), ...Object.fromEntries(nf.codes.map((k) => [`value-${k}`, `${k} ${t('ps.monthly')}`])) };
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="ps-struct-h" data-testid="ps-struct-form"><h2 id="ps-struct-h">{t('ps.newStructure')}</h2>
    <FormErrors error={shown} labels={labels} testid="ps-struct-errors" />
    <div className="form-grid"><Field label={t('ps.code')} name="code" error={shown} hint={t('ps.u.code')}><input name="code" value={nf.code} onChange={(e) => setNf({ ...nf, code: e.target.value })} maxLength={20} data-testid="ps-struct-code" /></Field><Field label={t('ps.name')} name="name" error={shown}><input name="name" value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} maxLength={120} data-testid="ps-struct-name" /></Field><Field label={t('ps.grade')} name="grade" error={shown}><input name="grade" value={nf.grade} onChange={(e) => setNf({ ...nf, grade: e.target.value })} maxLength={40} /></Field></div>
    <label className="check"><input type="checkbox" checked={nf.senior} onChange={(e) => setNf({ ...nf, senior: e.target.checked })} />{t('ps.senior')}</label>
    <fieldset id="components" tabIndex={-1}><legend>{t('ps.componentsOf')}</legend>{shown?.fields?.components && <p className="field-error">{shown.fields.components}</p>}
      <ul className="lp-list">{usable.map((c) => { const on = nf.codes.includes(c.code); const k = `value-${c.code}`; return <li key={c.code} className="pay-line"><label className="check"><input type="checkbox" checked={on} onChange={(e) => setNf({ ...nf, codes: e.target.checked ? [...nf.codes, c.code] : nf.codes.filter((x) => x !== c.code) })} />{c.code} · {c.name}</label>
        {c.method === 'FIXED' && on && <span><input name={k} id={k} inputMode="decimal" aria-label={`${c.code} ${t('ps.monthly')} (₹)`} aria-invalid={shown?.fields?.[k] ? true : undefined} value={nf.values[c.code] ?? ''} onChange={(e) => setNf({ ...nf, values: { ...nf.values, [c.code]: e.target.value } })} className="pay-amount" />{shown?.fields?.[k] && <span className="field-error">{shown.fields[k]}</span>}</span>}</li>; })}</ul></fieldset>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ps-struct-save">{busy ? t('ps.saving') : t('ps.save')}</button><button type="button" className="btn" disabled={busy} onClick={onClose}>{t('ps.cancel')}</button></div></form>);
}

function Preview({ s, t }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [ctc, setCtc] = useState('900000'); const [pt, setPt] = useState('TS'); const [pv, setPv] = useState(null);
  const go = (e) => { e.preventDefault(); setPv(null); if (!check(setError, { ctcAnnual: !(RUPEES.test(ctc.trim()) && Number(ctc) > 0) && t('ps.v.ctc'), ptState: Boolean(pt) && !/^[A-Z]{2}$/.test(pt) && t('ps.v.state') }, summary(tf))) return; run(() => setup.preview({ structureId: s.id, ctcAnnual: Number(ctc), ptState: pt || null, pf: true })).then((r) => r && setPv(r)); };
  return (<form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="ps-preview-h" data-testid="ps-preview"><h2 id="ps-preview-h">{t('ps.previewOf', { code: s.code })}</h2><p className="small">{s.components.map((c) => `${c.code}${c.value != null ? ` ${money(c.value)}` : ''}`).join(' · ')}</p>
    <FormErrors error={error} labels={{ ctcAnnual: t('ps.ctcAnnual'), ptState: t('ps.ptState') }} testid="ps-preview-errors" />
    <div className="form-grid"><Field label={t('ps.ctcAnnual')} name="ctcAnnual" error={error}><input name="ctcAnnual" inputMode="decimal" value={ctc} onChange={(e) => setCtc(e.target.value)} data-testid="ps-preview-ctc" /></Field><Field label={t('ps.ptState')} name="ptState" error={error} hint={t('ps.u.state')}><input name="ptState" value={pt} maxLength={2} onChange={(e) => setPt(e.target.value.toUpperCase())} /></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ps-preview-btn">{t('ps.preview')}</button></div>
    {pv && <Breakup b={pv} t={t} />}</form>);
}

function Structures({ t, canConfigure, comps }) {
  const q = useQuery({ queryKey: ['gl', 'pay-structs'], queryFn: () => setup.structures(), retry: false }); const [sel, setSel] = useState(null); const [nf, setNf] = useState(false); const [note, setNote] = useState(null);
  const g = guardOf(q, t('ps.structures'), 'pay.structure.view'); if (g) return g; const s = q.data.find((x) => x.id === sel);
  return (<div data-testid="ps-structures">
    {note && <p className="mdm-banner" role="status" data-testid="ps-struct-note">{note}</p>}
    {canConfigure && !nf && <button type="button" className="btn btn-primary pay-full" onClick={() => { setNf(true); setNote(null); }} data-testid="ps-struct-new">{t('ps.newStructure')}</button>}
    {nf && <StructureForm t={t} comps={comps} onClose={() => setNf(false)} onDone={(r) => { setNf(false); setSel(r.id); setNote(t('ps.savedCode', { code: r.code })); }} />}
    {q.data.length === 0 ? <EmptyState compact title={t('ps.noStructures')} message={canConfigure ? t('ps.noStructuresBody') : t('ps.readOnly')} /> : <ul className="lp-list">{q.data.map((x) => <li key={x.id} className="mdm-panel pay-card"><button type="button" className="pay-open" aria-pressed={sel === x.id} onClick={() => setSel(sel === x.id ? null : x.id)} data-testid={`ps-struct-${x.code}`}><span className="pay-row"><strong>{x.code} · <Truncate text={x.name} /></strong><span>{x.grade ?? '—'}{x.senior ? ` · ${t('ps.seniorShort')}` : ''} · v{x.versionNo}</span></span></button></li>)}</ul>}
    {s && <Preview key={s.id} s={s} t={t} />}
  </div>);
}

export function ComponentsPage() {
  const t = useT('ps'); usePageTitle(t('ps.componentsTitle')); const sp = useSearch(); const tab = useKept(sp, 'tab', () => 'components', (v) => ['components', 'structures'].includes(v));
  const [edit, setEdit] = useState(null); const [note, setNote] = useState(null);
  const q = useQuery({ queryKey: ['gl', 'pay-comps'], queryFn: setup.components, retry: false });
  const g = guardOf(q, t('ps.componentsTitle'), 'pay.component.view'); if (g) return g; const x = q.data;
  const done = (msg) => { setEdit(null); setNote(msg); };
  return (<section aria-labelledby="psc-h" data-testid="ps-components-page" className="fin-page fin-masters pay-page"><PageHeader id="psc-h" title={t('ps.componentsTitle')} subtitle={t('ps.componentsIntro')} meta={<Link to="/payroll/assignments">{t('ps.assignmentsTitle')}</Link>} />
    {!x.canConfigure && <p className="muted small" data-testid="ps-readonly">{t('ps.readOnly')}</p>}
    <Tabs tabs={[['components', t('ps.components')], ['structures', t('ps.structures')]]} tab={tab.value} setTab={(k) => { tab.setTyped(k); setNote(null); }} label={t('ps.componentsTitle')} prefix="ps-tab" />
    <div id="ps-tab-panel" role="tabpanel" aria-labelledby={`ps-tab-${tab.value}`}>
    {tab.value === 'structures' ? <Structures t={t} canConfigure={x.canConfigure} comps={x.components} /> : <>
      {note && <p className="mdm-banner" role="status" data-testid="ps-comp-note">{note}</p>}
      {x.canConfigure && edit !== 'new' && <button type="button" className="btn btn-primary pay-full" onClick={() => { setEdit('new'); setNote(null); }} data-testid="ps-comp-new">{t('ps.newComponent')}</button>}
      {edit === 'new' && <ComponentForm t={t} names={[...x.names, ...x.components.filter((c) => c.type === 'EARNING').map((c) => c.code)]} onDone={done} onClose={() => setEdit(null)} />}
      {TYPES.map((ty) => <div key={ty}><h2 className="small pay-section">{t(`ps.type.${ty}`)}</h2><ul className="lp-list" data-testid={`ps-list-${ty}`}>{x.components.filter((c) => c.type === ty).map((c) => { const what = <><span className="pay-row"><strong>{c.code} · <Truncate text={c.name} /></strong><span className="small">{t(`ps.m.${c.method}`)}</span></span>
        <span className="muted small">{c.method === 'FORMULA' ? c.formula : c.method === 'PERCENT' ? `${c.percent} % × ${c.baseCodes.join(' + ')}` : c.statutoryCode ?? ''} · {t(`ps.wc.${c.wageClass}`)}{c.pf ? ` ${t('setupPages.pf')}` : ''}{c.esi ? ` ${t('setupPages.esi')}` : ''}{c.taxable ? '' : ` · ${t('ps.notTaxable')}`}{c.status === 'INACTIVE' ? ` · ${t('ps.inactive')}` : ''}</span></>;
        return <li key={c.id} className="mdm-panel pay-card">{x.canConfigure ? <button type="button" className="pay-open" aria-expanded={edit === c.id} onClick={() => { setEdit(edit === c.id ? null : c.id); setNote(null); }} data-testid={`ps-comp-${c.code}`}>{what}</button> : <div className="pay-open">{what}</div>}
          {edit === c.id && <ComponentForm key={c.version} c={c} t={t} names={[...x.names, ...x.components.filter((y) => y.type === 'EARNING' && y.sequence < c.sequence).map((y) => y.code)]} onDone={done} onClose={() => { setEdit(null); q.refetch(); }} />}</li>; })}</ul></div>)}</>}
    </div>
  </section>);
}

// ---- P686: assignments ----
function Assignment({ id }) {
  const t = useT('ps'); const may = usePerms(); const q = useQuery({ queryKey: ['gl', 'pay-asg', id], queryFn: () => setup.assignment(id), retry: false }); const { error, note, busy, run } = useGlRunner(); const [ask, setAsk] = useState(false); const f = useFile(); usePageTitle(t('ps.assignmentsTitle'));
  const g = guardOf(q, t('ps.assignmentsTitle'), 'pay.assignment.view', missingOf(t, '/payroll/assignments', t('ps.backList'))); if (g) return g; const x = q.data; const c = x.can;
  return (<section aria-labelledby="psa-h" data-testid="ps-assignment" data-status={x.status} className="fin-page fin-masters pay-page"><PageHeader id="psa-h" title={`${x.docNo} · ${x.employee}`} subtitle={`${t(`ps.kind.${x.kind}`)} · ${t('ps.fromDate', { date: x.effectiveFrom })}${x.effectiveTo ? ` – ${x.effectiveTo}` : ''}`} meta={status(x, t)} />
    <p><Link to="/payroll/assignments">{t('ps.back')}</Link></p><GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="ps-asg-note">{note}</p>}
    <KpiRow label={t('ps.assignment')}><KpiTile label={t('ps.ctcAnnual')} value={amt(x.ctcAnnual, t)} amount={x.ctcAnnual ?? 0} kind="money" valueTestid="ps-asg-ctc" /><KpiTile label={t('ps.gross')} value={amt(x.grossMonthly, t)} amount={x.grossMonthly ?? 0} kind="money" /><KpiTile label={t('ps.increment')} value={x.incrementPct == null ? '—' : `${x.incrementPct} %`} /><KpiTile label={t('ps.arrears')} value={amt(x.arrears, t)} amount={x.arrears ?? 0} kind="money" valueTestid="ps-asg-arrears" /></KpiRow>
    <div className="mdm-panel"><Rows rows={[[t('ps.structure'), `${x.structure}${x.grade ? ` · ${x.grade}` : ''}${x.senior ? ` · ${t('ps.seniorShort')}` : ''}`], [t('ps.reason'), x.reason], [t('ps.rating'), x.rating], [t('ps.previous'), x.previous ? `${x.previous.docNo} · ${amt(x.previous.ctcAnnual, t)} ${t('ps.fromDate', { date: x.previous.effectiveFrom })}` : null]]} /></div>
    {x.masked && <p className="muted small" data-testid="ps-masked">{t('ps.maskedNote')}</p>}
    {x.breakup && <Breakup b={x.breakup} t={t} />}
    {x.arrearLines?.length > 0 && <div className="mdm-panel" data-testid="ps-arrears"><h2>{t('ps.arrears')}</h2><ul className="lp-list">{x.arrearLines.map((a, i) => <li key={i} className="pay-line"><span>{a.month} · {a.code}{a.factor < 1 ? ` (${Math.round(a.factor * 100)} %)` : ''}</span><span className="num">{money(a.amount)} · {t(`ps.as.${a.status}`)}</span></li>)}</ul></div>}
    <Decide x={x} run={run} busy={busy} t={t} p="ps" testid="ps-decide" />
    {ask && <AskPanel title={t('ps.deleteQ', { doc: x.docNo })} question={t('ps.deleteBody')} confirm={t('ps.delete')} busy={busy} testid="ps-asg-delete-ask" onClose={() => setAsk(false)} onConfirm={() => run(() => setup.removeAssignment(x.id), t('ps.deleted')).then((r) => { setAsk(false); if (r) navigateTo('/payroll/assignments'); })} />}
    <div className="actions-row">
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => setup.act(x.id, 'submit'), t('ps.sent'))} data-testid="ps-asg-submit">{t('ps.submit')}</button>}
      {c.delete && !ask && <button type="button" className="btn" disabled={busy} onClick={() => setAsk(true)} data-testid="ps-asg-delete">{t('ps.delete')}</button>}
      {!x.masked && may('pay.assignment.print') && <FileButton f={f} path={`/assignments/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('ps.print')} testid="ps-asg-print" />}
    </div><FileError f={f} testid="ps-asg-file-error" />
    {x.history?.approvals?.length > 0 && <div className="mdm-panel"><h2>{t('ps.history')}</h2><ul className="lp-list">{x.history.approvals.map((h, i) => <li key={i} className="pay-line">{String(h.at).slice(0, 16).replace('T', ' ')} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}</li>)}</ul></div>}
  </section>);
}

function NewAssignment({ t, preset, onClose }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner();
  const eq = useQuery({ queryKey: ['gl', 'pay-emps'], queryFn: () => setup.employees(), retry: false }); const sq = useQuery({ queryKey: ['gl', 'pay-structs'], queryFn: () => setup.structures(), retry: false });
  const [f, setF] = useState({ employeeId: preset ?? '', structureId: '', ctcAnnual: '', effectiveFrom: `${istToday().slice(0, 7)}-01`, reason: '' }); const [pv, setPv] = useState(null); const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPv(null); };
  const emp = (eq.data ?? []).find((e) => String(e.id) === String(f.employeeId));
  const problems = () => ({ employeeId: !f.employeeId && t('ps.v.employee'), structureId: !f.structureId && t('ps.v.structure'), ctcAnnual: !(RUPEES.test(f.ctcAnnual.trim()) && Number(f.ctcAnnual) > 0) && t('ps.v.ctc'), effectiveFrom: !dateOk(f.effectiveFrom) ? t('ps.v.date') : emp?.doj && f.effectiveFrom < emp.doj ? t('ps.v.joined', { date: emp.doj }) : emp?.current && f.effectiveFrom <= emp.current.from && t('ps.v.after', { date: emp.current.from }) });
  const labels = { employeeId: t('ps.employee'), structureId: t('ps.structure'), ctcAnnual: t('ps.ctcAnnual'), effectiveFrom: t('ps.effectiveFrom'), reason: t('ps.reason'), kind: t('ps.employee') };
  const preview = () => { setPv(null); if (!check(setError, problems(), summary(tf))) return; run(() => setup.preview({ structureId: Number(f.structureId), ctcAnnual: Number(f.ctcAnnual), employeeId: Number(f.employeeId), date: f.effectiveFrom })).then((r) => r && setPv(r)); };
  const save = (e) => { e.preventDefault(); if (!check(setError, { ...problems(), reason: f.reason.trim().length < 3 && t('ps.v.reason') }, summary(tf))) return; run(() => setup.createAssignment({ employeeId: Number(f.employeeId), structureId: Number(f.structureId), ctcAnnual: Number(f.ctcAnnual), effectiveFrom: f.effectiveFrom, reason: f.reason.trim() }), t('ps.created')).then((r) => r && navigateTo(`/payroll/assignments?id=${r.id}`)); };
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="ps-asg-new-h" data-testid="ps-asg-new"><h2 id="ps-asg-new-h">{t('ps.newAssignment')}</h2>
    <FormErrors error={error} labels={labels} testid="ps-asg-errors" />
    <div className="form-grid">
      <Field label={t('ps.employee')} name="employeeId" error={error}><select name="employeeId" value={f.employeeId} onChange={set('employeeId')} data-testid="ps-asg-emp"><option value="">{t('ps.choose')}</option>{(eq.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.code} {e.name}{e.current ? ` · ${t('ps.hasPay')}` : ''}</option>)}</select></Field>
      <Field label={t('ps.structure')} name="structureId" error={error}><select name="structureId" value={f.structureId} onChange={set('structureId')} data-testid="ps-asg-struct"><option value="">{t('ps.choose')}</option>{(sq.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
      <Field label={t('ps.ctcAnnual')} name="ctcAnnual" error={error}><input name="ctcAnnual" inputMode="decimal" value={f.ctcAnnual} onChange={set('ctcAnnual')} data-testid="ps-asg-ctc-in" /></Field>
      <Field label={t('ps.effectiveFrom')} name="effectiveFrom" error={error} hint={t('ps.u.from')}><input type="date" name="effectiveFrom" value={f.effectiveFrom} onChange={set('effectiveFrom')} data-testid="ps-asg-from" /></Field>
      <Field label={t('ps.reason')} name="reason" error={error}><input name="reason" value={f.reason} maxLength={500} onChange={set('reason')} data-testid="ps-asg-reason" /></Field></div>
    {emp?.current && <p className="muted small" data-testid="ps-asg-current">{t('ps.currentPay', { doc: emp.current.docNo, ctc: amt(emp.current.ctcAnnual, t), from: emp.current.from })} {t('ps.isRevision')}</p>}
    {pv && <Breakup b={pv} t={t} testid="ps-asg-preview" />}
    <div className="actions-row ff-actionbar"><button type="button" className="btn" disabled={busy} onClick={preview} data-testid="ps-asg-preview-btn">{t('ps.preview')}</button>
      <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ps-asg-save">{busy ? t('ps.saving') : t('ps.saveDraft')}</button>
      <button type="button" className="btn" disabled={busy} onClick={onClose}>{t('ps.cancel')}</button></div></form>);
}

const ASG_STATUS = ['', 'SUBMITTED', 'APPROVED', 'DRAFT', 'RETURNED'];
export function AssignmentsPage() {
  const t = useT('ps'); usePageTitle(t('ps.assignmentsTitle')); const may = usePerms(); const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const [open, setOpen] = useState(Boolean(sp.get('employeeId'))); const st = useKept(sp, 'status', () => '', (v) => ASG_STATUS.includes(v)); const f = useFile();
  const q = useQuery({ queryKey: ['gl', 'pay-asgs', st.value], queryFn: () => setup.assignments({ pageSize: 50, ...(st.value ? { 'filter[status]': st.value } : {}) }), retry: false, enabled: !id });
  if (id) return <Assignment id={id} />;
  const g = guardOf(q, t('ps.assignmentsTitle'), 'pay.assignment.view'); if (g) return g; const creates = may('pay.assignment.create');
  return (<section aria-labelledby="psl-h" data-testid="ps-assignments-page" className="fin-page fin-masters pay-page"><PageHeader id="psl-h" title={t('ps.assignmentsTitle')} subtitle={t('ps.assignmentsIntro')} meta={<span className="actions-row"><Link to="/payroll/statutory">{t('ps.statutoryTitle')}</Link><Link to="/payroll/calendar">{t('ps.calendarTitle')}</Link></span>} />
    {!creates && <p className="muted small" data-testid="ps-readonly">{t('ps.readOnlyAsg')}</p>}
    {creates && !open && <button type="button" className="btn btn-primary pay-full" onClick={() => setOpen(true)} data-testid="ps-asg-new-btn">{t('ps.newAssignment')}</button>}
    {creates && open && <NewAssignment t={t} preset={sp.get('employeeId')} onClose={() => setOpen(false)} />}
    <Tabs tabs={ASG_STATUS.map((k) => [k, k ? t(`ps.st.${k}`) : t('ps.all')])} tab={st.value} setTab={st.setTyped} label={t('ps.status')} prefix="ps-asg-filter" />
    <div id="ps-asg-filter-panel" role="tabpanel" aria-labelledby={`ps-asg-filter-${st.value}`}>
    {q.data.length === 0 ? <EmptyState compact title={t('ps.noAssignments')} message={st.value ? t('ps.noneInStatus') : creates ? t('ps.noAssignmentsBody') : t('ps.readOnlyAsg')} /> : <ul className="lp-list" data-testid="ps-asg-list">{q.data.map((x) => <li key={x.id} className="mdm-panel pay-card"><Link to={`/payroll/assignments?id=${x.id}`} className="pay-open">
      <span className="pay-row"><strong>{x.docNo}</strong><span>{amt(x.ctcAnnual, t)}</span></span><span className="small">{x.employee} · {t(`ps.kind.${x.kind}`)} · {t('ps.fromDate', { date: x.effectiveFrom })}</span><span>{status(x, t)}{x.arrears ? ` · ${t('ps.arrears')} ${amt(x.arrears, t)}` : ''}</span></Link></li>)}</ul>}
    </div>
    {may('pay.assignment.export') && <div className="actions-row"><FileButton f={f} path={`/assignments/export${st.value ? `?filter%5Bstatus%5D=${st.value}` : ''}`} name="pay-assignments.csv" label={t('ps.export')} testid="ps-asg-export" /></div>}<FileError f={f} testid="ps-asg-file-error" />
  </section>);
}

// ---- P687: statutory parameters ----
function ParamDetail({ id, t }) {
  const q = useQuery({ queryKey: ['gl', 'pay-param', id], queryFn: () => setup.param(id), retry: false }); const { error, note, busy, run } = useGlRunner();
  const g = guardOf(q, t('ps.statutoryTitle'), 'pay.statutory.view', missingOf(t, '/payroll/statutory', t('ps.backParamsList'))); if (g) return g; const x = q.data; const c = x.can;
  return (<section aria-labelledby="psp-h" data-testid="ps-param" data-status={x.status} className="fin-page fin-masters pay-page"><PageHeader id="psp-h" title={`${x.code} · ${x.state}`} subtitle={`${x.docNo ?? t('ps.system')} · ${t('ps.fromDate', { date: x.effectiveFrom })}${x.effectiveTo ? ` – ${x.effectiveTo}` : ''}`} meta={status(x, t)} />
    <p><Link to="/payroll/statutory">{t('ps.backParams')}</Link></p><GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="ps-param-note">{note}</p>}
    <div className="mdm-panel"><Rows rows={[[t('ps.legalRef'), x.legalRef], [t('ps.requestedBy'), x.requestedBy], [t('ps.approvedBy'), x.approvedBy]]} /><pre className="small pay-pre" data-testid="ps-param-values">{JSON.stringify(x.params, null, 1)}</pre></div>
    {x.system && <p className="muted small">{t('ps.systemNote')}</p>}
    <Decide x={x} run={run} busy={busy} t={t} p="ps" testid="ps-param-decide" />
    {c.submit && <div className="actions-row"><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => setup.paramAct(x.id, 'submit'), t('ps.sentCfo'))} data-testid="ps-param-submit">{t('ps.submitCfo')}</button></div>}
  </section>);
}

const SAMPLE = '{\n "slabs": [{ "upTo": 15000, "amount": 0 }, { "upTo": null, "amount": 200 }]\n}';
function NewParam({ t, codes, onClose }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [nf, setNf] = useState({ code: 'PT', state: 'TS', effectiveFrom: istToday(), params: SAMPLE, legalRef: '' });
  const set = (k) => (e) => setNf({ ...nf, [k]: k === 'state' ? e.target.value.toUpperCase() : e.target.value });
  const save = (e) => {
    e.preventDefault(); let p = null; try { p = JSON.parse(nf.params); } catch { p = null; }
    if (!check(setError, { state: !/^([A-Z]{2}|ALL)$/.test(nf.state.trim() || 'ALL') && t('ps.v.stateAll'), effectiveFrom: !dateOk(nf.effectiveFrom) && t('ps.v.date'), params: (!p || typeof p !== 'object' || Array.isArray(p)) && t('ps.badJson'), legalRef: nf.legalRef.trim().length < 5 && t('ps.v.legalRef') }, summary(tf))) return;
    run(() => setup.createParam({ code: nf.code, state: nf.state.trim() || 'ALL', effectiveFrom: nf.effectiveFrom, params: p, legalRef: nf.legalRef.trim() }), t('ps.created')).then((r) => r && navigateTo(`/payroll/statutory?id=${r.id}`));
  };
  const shown = fold(error, (k) => (k.startsWith('params.') ? 'params' : k));
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="ps-param-new-h" data-testid="ps-param-form"><h2 id="ps-param-new-h">{t('ps.proposeChange')}</h2>
    <FormErrors error={shown} labels={{ code: t('ps.paramCode'), state: t('ps.state'), effectiveFrom: t('ps.effectiveFrom'), params: t('ps.values'), legalRef: t('ps.legalRef') }} testid="ps-param-errors" />
    <div className="form-grid"><Field label={t('ps.paramCode')} name="code" error={shown}><select name="code" value={nf.code} onChange={set('code')} data-testid="ps-param-code">{codes.map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
      <Field label={t('ps.state')} name="state" error={shown} hint={t('ps.u.stateAll')}><input name="state" value={nf.state} maxLength={3} onChange={set('state')} data-testid="ps-param-state" /></Field>
      <Field label={t('ps.effectiveFrom')} name="effectiveFrom" error={shown} hint={t('ps.u.paramFrom')}><input type="date" name="effectiveFrom" value={nf.effectiveFrom} onChange={set('effectiveFrom')} data-testid="ps-param-from" /></Field>
      <Field label={t('ps.legalRef')} name="legalRef" error={shown} hint={t('ps.u.legalRef')}><input name="legalRef" value={nf.legalRef} maxLength={500} onChange={set('legalRef')} data-testid="ps-param-ref" /></Field></div>
    <Field label={t('ps.values')} name="params" error={shown} hint={t('ps.u.values')}><textarea name="params" value={nf.params} onChange={set('params')} rows={6} className="pay-mono pay-full" spellCheck={false} data-testid="ps-param-values-in" /></Field>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ps-param-save">{busy ? t('ps.saving') : t('ps.saveDraft')}</button><button type="button" className="btn" disabled={busy} onClick={onClose}>{t('ps.cancel')}</button></div></form>);
}

export function StatutoryPage() {
  const t = useT('ps'); usePageTitle(t('ps.statutoryTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const [nf, setNf] = useState(false);
  const code = useKept(sp, 'code', () => '', (v) => v === '' || /^[A-Z_]{2,10}$/.test(v));
  const q = useQuery({ queryKey: ['gl', 'pay-params', code.value], queryFn: () => setup.params(code.value ? { code: code.value } : {}), retry: false, enabled: !id });
  if (id) return <ParamDetail id={id} t={t} />;
  const g = guardOf(q, t('ps.statutoryTitle'), 'pay.statutory.view'); if (g) return g; const x = q.data;
  return (<section aria-labelledby="pss-h" data-testid="ps-statutory-page" className="fin-page fin-masters pay-page"><PageHeader id="pss-h" title={t('ps.statutoryTitle')} subtitle={t('ps.statutoryIntro')} meta={<Link to="/payroll/assignments">{t('ps.assignmentsTitle')}</Link>} />
    {!x.canCreate && <p className="muted small" data-testid="ps-readonly">{t('ps.readOnlyStat')}</p>}
    {x.canCreate && !nf && <button type="button" className="btn btn-primary pay-full" onClick={() => setNf(true)} data-testid="ps-param-new">{t('ps.proposeChange')}</button>}
    {nf && <NewParam t={t} codes={x.codes} onClose={() => setNf(false)} />}
    <Tabs tabs={[['', t('ps.all')], ...x.codes.map((k) => [k, k])]} tab={code.value} setTab={code.setTyped} label={t('ps.paramCode')} prefix="ps-param-filter" />
    <div id="ps-param-filter-panel" role="tabpanel" aria-labelledby={`ps-param-filter-${code.value}`}>
    {x.rows.length === 0 ? <EmptyState compact title={t('ps.noParams')} message={t('ps.noParamsBody')} /> : <ul className="lp-list" data-testid="ps-param-list">{x.rows.map((r) => <li key={r.id} className="mdm-panel pay-card"><Link to={`/payroll/statutory?id=${r.id}`} className="pay-open"><span className="pay-row"><strong>{r.code} · {r.state}</strong><span>{t('ps.fromDate', { date: r.effectiveFrom })}{r.effectiveTo ? ` – ${r.effectiveTo}` : ''}</span></span>
      <span className="small">{r.inForce && <strong>{t('ps.inForce')} · </strong>}{r.system ? t('ps.system') : t(`ps.st.${r.status}`)} · {r.legalRef}</span></Link></li>)}</ul>}
    </div>
  </section>);
}

// ---- P688: the calendar ----
const fyStart = () => { const d = istToday(); return Number(d.slice(5, 7)) >= 4 ? d.slice(0, 4) : String(Number(d.slice(0, 4)) - 1); };
const yearOk = (v) => /^\d{4}$/.test(v ?? '') && Number(v) >= 2000 && Number(v) <= Number(fyStart()) + 1;
export function CalendarPage() {
  const t = useT('ps'); const tf = useT('fin'); usePageTitle(t('ps.calendarTitle')); const sp = useSearch(); const fy = useKept(sp, 'fy', fyStart, yearOk);
  const [payDay, setPayDay] = useState('1'); const [ask, setAsk] = useState(null); const { error, setError, note, busy, run } = useGlRunner(); const [askErr, setAskErr] = useState(null);
  const q = useQuery({ queryKey: ['gl', 'pay-cal', fy.value], queryFn: () => setup.calendar({ fy: fy.value }), retry: false });
  const g = guardOf(q, t('ps.calendarTitle'), 'pay.calendar.view'); if (g) return g; const x = q.data;
  const generate = (e) => { e.preventDefault(); if (!check(setError, { payDay: !(/^\d{1,2}$/.test(payDay) && Number(payDay) >= 1 && Number(payDay) <= 28) && t('ps.v.payDay') }, summary(tf))) return; run(() => setup.generateCalendar({ fyStart: `${fy.value}-04-01`, payDay: Number(payDay) }), t('ps.generated')); };
  // a refusal reads the periods again: after a conflict (someone changed the period) the next try is made on the current version
  const change = (r) => ({ date }) => { setAskErr(null); if (date < r.from) { setAskErr({ form: summary(tf)(1), fields: { date: t('ps.v.payDate', { from: r.from }) } }); return; } run(() => setup.updatePeriod(r.id, { payDate: date, version: r.version }), t('ps.payDateSaved', { period: r.period, date })).then((ok) => { if (ok) setAsk(null); else q.refetch(); }); };
  const askError = askErr ?? (ask && error ? fold(error, (k) => (k === 'payDate' ? 'date' : k)) : null);
  return (<section aria-labelledby="psk-h" data-testid="ps-calendar-page" className="fin-page fin-masters pay-page"><PageHeader id="psk-h" title={t('ps.calendarTitle')} subtitle={t('ps.calendarIntro')} meta={<Link to="/payroll/assignments">{t('ps.assignmentsTitle')}</Link>} />
    {!x.canConfigure && <p className="muted small" data-testid="ps-readonly">{t('ps.readOnlyCal')}</p>}
    {note && <p className="mdm-banner" role="status" data-testid="ps-cal-note">{note}</p>}
    <div className="form-grid"><Field label={t('ps.fy')} name="fy" error={fy.valid ? null : { fields: { fy: t('ps.v.fy') } }} hint={t('ps.u.fy', { from: `${fy.value}-04`, to: `${Number(fy.value) + 1}-03` })}><input name="fy" inputMode="numeric" maxLength={4} value={fy.typed} onChange={(e) => fy.setTyped(e.target.value)} data-testid="ps-cal-fy" /></Field></div>
    {x.canConfigure && !ask && <form className="mdm-panel" onSubmit={generate} noValidate aria-labelledby="ps-cal-gen-h" data-testid="ps-cal-gen"><h2 id="ps-cal-gen-h" className="small">{t('ps.generateOf', { fy: `${fy.value}-${String((Number(fy.value) + 1) % 100).padStart(2, '0')}` })}</h2>
      <FormErrors error={error} labels={{ payDay: t('ps.payDay'), fyStart: t('ps.fy') }} testid="ps-cal-errors" />
      <div className="form-grid"><Field label={t('ps.payDay')} name="payDay" error={error} hint={t('ps.u.payDay')}><input name="payDay" inputMode="numeric" maxLength={2} value={payDay} onChange={(e) => setPayDay(e.target.value)} data-testid="ps-cal-payday" /></Field></div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy || !fy.valid} aria-busy={busy || undefined} data-testid="ps-cal-generate">{t('ps.generate')}</button></div></form>}
    {x.rows.length === 0 ? <EmptyState compact title={t('ps.noPeriods')} message={x.canConfigure ? t('ps.noPeriodsBody') : t('ps.readOnlyCal')} /> : <ul className="lp-list" data-testid="ps-cal-list">{x.rows.map((r) => <li key={r.id} className="mdm-panel pay-card" data-testid={`ps-cal-${r.period}`} data-status={r.status}><div className="pay-row"><strong>{r.period}</strong><span>{t(`ps.cs.${r.status}`)}</span></div><span className="small">{t('ps.cutoffs', { att: r.attendanceCutoff, inp: r.inputsCutoff, pay: r.payDate })}</span>
      {ask === r.id && <AskPanel title={t('ps.changePayDateOf', { period: r.period })} question={t('ps.changePayDateQ', { date: r.payDate })} dateLabel={t('ps.newPayDate')} dateDefault={r.payDate} confirm={t('ps.save')} busy={busy} serverError={askError} testid="ps-cal-ask" onClose={() => { setAsk(null); setAskErr(null); setError(null); }} onConfirm={change(r)} />}
      {x.canConfigure && r.status === 'OPEN' && ask !== r.id && <div className="actions-row"><button type="button" className="btn" disabled={busy} onClick={() => { setAsk(r.id); setAskErr(null); setError(null); }} data-testid={`ps-cal-change-${r.period}`}>{t('ps.changePayDate')}</button></div>}</li>)}</ul>}
  </section>);
}
