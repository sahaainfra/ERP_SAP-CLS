import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { money } from '../fin/api.js';
import { GlError, useGlRunner } from '../fin/JournalsPage.jsx';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { ID, MONTH, RUPEES, Rows, Tabs, dateOk, fyNow, fyOk, istToday, lastMonth, summary, useKept } from '../fin/pageParts.jsx';
import { FileButton, FileError, fold, guardOf, useFile, usePerms } from './payParts.jsx';
import { TONE, setup, stat, wages } from './api.js';

// Part 24.04: statutory compliance. The statutory calendar as a board (to file, in approval, to pay, paid) with the filing of each item, its approval and
// its challan; the files and reports of a month (ECR, ESI, PT, LWF, the quarterly TDS statement); the BOCW cess of the projects; the statutory rules.
// The labour registers, the Form 16 / 130 batch, bonus and gratuity are on the registers page.
// P694–P695: both pages carry fin-masters (44 px targets). The year, the tab and the board's column are kept in the address and checked: a year that is not
// one is said at its field and the last good one stays (it was sent to the server and the board turned into an error). A filing opened from its
// notification (?id=) shows its year, its column and the filing itself. The forms check what the server checks, say what is wrong in a summary and at the
// field (the server's answers too), keep what was typed and say they are working. A site, a project or an employee is chosen from a list where the role
// may read one (it was a bare id). A role is offered only what its grants allow — preparing, sending, recording a challan, generating, downloading,
// recording the BOCW cost, adding a rule, the Form 16 batch — and told who does the rest; amounts that need the salary right are said so, not refused.
// A failed file is said on the page (it was a pop-up). The forms are not pinned to the bottom of a phone.
const COLS = ['TO_FILE', 'IN_APPROVAL', 'TO_PAY', 'PAID'];
const TABS = ['board', 'files', 'bocw', 'rules'];
const RTABS = ['labour', 'form16', 'bonus', 'gratuity'];
const LABOUR = ['WORKMEN_REGISTER', 'OVERTIME_REGISTER', 'DEDUCTION_REGISTER', 'ADVANCE_REGISTER'];
const RULES = ['ECR', 'ESI', 'PT', 'LWF', 'TDS_MONTHLY', 'TDS_MONTHLY_MAR', 'TDS_24Q_Q1', 'TDS_24Q_Q2', 'TDS_24Q_Q3', 'TDS_24Q_Q4', 'FORM16', 'BOCW', 'GRATUITY_CAP', 'BOCW_RATE'];
const STATE = /^[A-Z]{2}$/;
const fyNext = () => { const y = Number(fyNow().slice(0, 4)) + 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; };
// the board may look at next year's due dates too
const boardFyOk = (v) => fyOk(v) || v === fyNext();
const fyOf = (period) => { const y = Number(period.slice(0, 4)); const s = Number(period.slice(5, 7)) >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };
const monthOk = (v) => MONTH.test(v ?? '') && v <= istToday().slice(0, 7);
const paramsText = (p) => Object.entries(p ?? {}).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ');
/** The server's field message of a refused query (400), or null. */
const queryField = (q, field) => (q.error?.status === 400 ? ((q.error.errors ?? q.error.details ?? []).find((x) => x?.field === field)?.message ?? q.error.message) : null);

/** The sites (and their projects) a role may choose from, where it may read the wage-run options (empty while they load); otherwise null and the page asks for the number. */
function useSites() {
  const may = usePerms(); const q = useQuery({ queryKey: ['gl', 'wr-options'], queryFn: () => wages.options(), retry: false, enabled: may('pay.wage_run.view') });
  return may('pay.wage_run.view') && !q.isError ? (q.data?.sites ?? []) : null;
}

function Challan({ f, t, onClose }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [ch, setCh] = useState({ challanRef: '', challanDate: istToday(), paidOn: istToday(), paymentRef: '' });
  const set = (k) => (e) => setCh({ ...ch, [k]: e.target.value });
  const save = (e) => {
    e.preventDefault(); const today = istToday();
    if (!check(setError, { challanRef: ch.challanRef.trim().length < 3 && t('st.v.challanRef'), challanDate: (!dateOk(ch.challanDate) || ch.challanDate > today) && t('st.v.challanDate'), paidOn: (!dateOk(ch.paidOn) || ch.paidOn > today || ch.paidOn < ch.challanDate) && t('st.v.paidOn') }, summary(tf))) return;
    run(() => stat.challan(f.id, { challanRef: ch.challanRef.trim(), challanDate: ch.challanDate, paidOn: ch.paidOn, ...(ch.paymentRef.trim() ? { paymentRef: ch.paymentRef.trim() } : {}) }), t('st.recorded')).then((r) => r && onClose(t('st.recorded')));
  };
  const labels = { challanRef: t('st.challanRef'), challanDate: t('st.challanDate'), paidOn: t('st.paidOnL'), paymentRef: t('st.paymentRef') };
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-label={t('st.recordChallan')} data-testid="st-challan">
    <FormErrors error={error} labels={labels} testid="st-challan-errors" />
    <div className="form-grid">
      <Field label={`${labels.challanRef} *`} name="challanRef" error={error}><input name="challanRef" value={ch.challanRef} maxLength={60} onChange={set('challanRef')} data-testid="st-challan-ref" /></Field>
      <Field label={labels.challanDate} name="challanDate" error={error}><input type="date" name="challanDate" max={istToday()} value={ch.challanDate} onChange={set('challanDate')} data-testid="st-challan-date" /></Field>
      <Field label={labels.paidOn} name="paidOn" error={error} hint={t('st.u.paidOn')}><input type="date" name="paidOn" max={istToday()} value={ch.paidOn} onChange={set('paidOn')} data-testid="st-challan-paid" /></Field>
      <Field label={labels.paymentRef} name="paymentRef" error={error}><input name="paymentRef" value={ch.paymentRef} maxLength={80} onChange={set('paymentRef')} /></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="st-challan-save">{busy ? t('st.saving') : t('st.saveChallan')}</button><button type="button" className="btn" disabled={busy} onClick={() => onClose(null)}>{t('st.cancel')}</button></div></form>);
}

function Item({ it, t, busy, run, focused }) {
  const may = usePerms(); const [rec, setRec] = useState(false); const [done, setDone] = useState(null);
  const f = it.filing; const label = it.state !== 'ALL' ? `${it.label} · ${it.state}` : it.label; const prepare = !f && it.type !== 'TDS_24Q' && it.type !== 'FORM16';
  return (<li className={focused ? 'mdm-panel pay-card pay-picked' : 'mdm-panel pay-card'} data-testid={`st-item-${it.type}-${it.period}`} data-column={it.column} data-focus={focused ? '1' : undefined}>
    <div className="pay-row"><strong>{label}</strong><span className={it.overdue ? 'small pay-neg' : 'small'} data-testid="st-due">{t('st.dueOn', { d: it.dueDate })}{it.overdue ? ` · ${t('st.overdue')}` : it.dueIn >= 0 && it.dueIn <= 7 ? ` · ${t('st.inDays', { n: it.dueIn })}` : ''}</span></div>
    <span className="small">{t('st.period')}: {it.period}{it.amountPaise != null ? ` · ${money(it.amountPaise / 100)}` : ''}{it.ruleStatus === 'TO_CONFIRM' ? ` · ${t('st.toConfirm')}` : ''}</span>
    <span className="small muted">{it.legalRef}</span>
    {f && <span className="small"><StatusBadge status={TONE[f.status] ?? 'CANCELLED'} label={f.statusLabel} /> {f.docNo}{f.paidOn ? ` · ${t('st.paidOn', { d: f.paidOn })} · ${f.challanRef}` : ''}</span>}
    {prepare && it.ruleStatus === 'TO_CONFIRM' && may('pay.stat.filing.create') && <span className="small muted" data-testid="st-to-confirm">{t('st.toConfirmNote')}</span>}
    {done && <span className="small" role="status">{done}</span>}
    <div className="actions-row">
      {prepare && may('pay.stat.filing.create') && <button type="button" className="btn btn-primary" disabled={busy || it.ruleStatus === 'TO_CONFIRM'} aria-busy={busy || undefined} onClick={() => run(() => stat.createFiling({ type: it.type, period: it.period, ...(it.state !== 'ALL' ? { state: it.state } : {}) }), t('st.prepared'))} data-testid={`st-prepare-${it.type}-${it.period}`}>{t('st.prepare')}</button>}
      {f && f.status === 'DRAFT' && may('pay.stat.filing.submit') && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => stat.submitFiling(f.id), t('st.sent'))} data-testid={`st-submit-${f.id}`}>{t('st.submit')}</button>}
      {f && f.status === 'APPROVED' && !f.paidOn && may('pay.stat.filing.edit') && !rec && <button type="button" className="btn btn-primary" onClick={() => setRec(true)} data-testid={`st-record-${f.id}`}>{t('st.recordChallan')}</button>}
    </div>
    {rec && <Challan f={f} t={t} onClose={(msg) => { setRec(false); setDone(msg); }} />}
  </li>);
}

function Board({ t, fy, sp, focus }) {
  const may = usePerms(); const q = useQuery({ queryKey: ['gl', 'st-cal', fy], queryFn: () => stat.calendar(fy), retry: false }); const { error, note, busy, run } = useGlRunner();
  const col = useKept(sp, 'col', () => '', (v) => v === '' || COLS.includes(v));
  const g = guardOf(q, t('st.board'), 'pay.stat.calendar.view'); if (g) return g; const x = q.data; const by = (c) => x.items.filter((i) => i.column === c);
  const focused = focus ? x.items.find((i) => i.filing?.id === focus) : null; const cur = col.value || focused?.column || 'TO_FILE';
  const counts = Object.fromEntries(COLS.map((c) => [c, by(c).length]));
  return (<div data-testid="st-board"><GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="st-note">{note}</p>}
    <KpiRow label={t('st.summary')}><KpiTile label={t('st.toFile')} value={String(counts.TO_FILE)} valueTestid="st-count-tofile" /><KpiTile label={t('st.inApproval')} value={String(counts.IN_APPROVAL)} /><KpiTile label={t('st.toPay')} value={String(counts.TO_PAY)} /><KpiTile label={t('st.overdueN')} value={String(x.items.filter((i) => i.overdue).length)} valueTestid="st-overdue" /></KpiRow>
    {!may('pay.stat.filing.create') && <p className="muted small" data-testid="st-readonly">{t('st.readOnly')}</p>}
    <Tabs tabs={COLS.map((c) => [c, `${t(`st.col.${c}`)} (${counts[c]})`])} tab={cur} setTab={(c) => col.setTyped(c === 'TO_FILE' ? '' : c)} label={t('st.board')} prefix="st-col" />
    <div id="st-col-panel" role="tabpanel" aria-labelledby={`st-col-${cur}`}>
    {by(cur).length === 0 ? <EmptyState compact title={t('st.none')} message={t('st.noneBody')} /> : <ul className="lp-list">{by(cur).map((it) => <Item key={`${it.type}-${it.period}-${it.state}`} it={it} t={t} busy={busy} run={run} focused={focused === it} />)}</ul>}</div>
  </div>);
}

function Files({ t, fy }) {
  const tf = useT('fin'); const may = usePerms(); const fl = useFile(); const [f, setF] = useState({ registerType: 'ECR_FILE', period: lastMonth(), state: 'TS', quarter: `Q1 ${fy}` }); const { error, setError, note, busy, run } = useGlRunner();
  const lq = useQuery({ queryKey: ['gl', 'st-regs'], queryFn: () => stat.registers({}), retry: false });
  const quarter = f.registerType === 'TDS_24Q_FILE'; const byState = f.registerType === 'PT_REPORT' || f.registerType === 'LWF_REPORT';
  const go = (e) => {
    e.preventDefault();
    if (!check(setError, { period: !quarter && !monthOk(f.period) && t('st.v.month'), quarter: quarter && !/^Q[1-4] \d{4}-\d{2}$/.test(f.quarter) && t('st.v.quarter'), state: byState && !STATE.test(f.state) && t('st.v.state') }, summary(tf))) return;
    const b = { registerType: f.registerType, ...(quarter ? { quarter: f.quarter } : { period: f.period }), ...(byState ? { state: f.state } : {}) };
    run(() => stat.generate(b), t('st.generated')).then((r) => r && lq.refetch());
  };
  const labels = { registerType: t('st.fileType'), period: t('st.month'), quarter: t('st.quarter'), state: t('st.state') };
  return (<div data-testid="st-files">
    {may('pay.stat.register.generate') ? <form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="st-gen-h"><h2 id="st-gen-h">{t('st.generateFile')}</h2><p className="small">{t('st.fileHelp')}</p>
      <FormErrors error={error} labels={labels} testid="st-gen-errors" />{note && <p className="mdm-banner" role="status" data-testid="st-gen-note">{note}</p>}
      <div className="form-grid">
        <Field label={labels.registerType} name="registerType" error={error}><select name="registerType" value={f.registerType} onChange={(e) => setF({ ...f, registerType: e.target.value })} data-testid="st-file-type">{['ECR_FILE', 'ESI_FILE', 'PT_REPORT', 'LWF_REPORT', 'TDS_24Q_FILE'].map((k) => <option key={k} value={k}>{t(`st.rt.${k}`)}</option>)}</select></Field>
        {quarter ? <Field label={labels.quarter} name="quarter" error={error}><select name="quarter" value={f.quarter} onChange={(e) => setF({ ...f, quarter: e.target.value })} data-testid="st-quarter">{['Q1', 'Q2', 'Q3', 'Q4'].map((k) => <option key={k} value={`${k} ${fy}`}>{`${k} ${fy}`}</option>)}</select></Field>
          : <Field label={labels.period} name="period" error={error} hint={t('st.u.month')}><input type="month" name="period" max={istToday().slice(0, 7)} value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} data-testid="st-period" /></Field>}
        {byState && <Field label={labels.state} name="state" error={error} hint={t('st.u.state')}><input name="state" value={f.state} maxLength={2} onChange={(e) => setF({ ...f, state: e.target.value.toUpperCase() })} data-testid="st-state" /></Field>}</div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid="st-generate">{busy ? t('st.generating') : t('st.generate')}</button></div></form>
      : <p className="muted small" data-testid="st-files-readonly">{t('st.filesReadOnly')}</p>}
    <h2 className="small pay-section">{t('st.files')}</h2>
    {guardOf(lq, t('st.files'), 'pay.stat.register.view') ?? (lq.data.length === 0 ? <EmptyState compact title={t('st.noFiles')} message={t('st.noFilesBody')} /> : <ul className="lp-list" data-testid="st-file-list">{lq.data.map((r) => <li key={r.id} className="mdm-panel pay-card"><div className="pay-row"><strong>{r.typeLabel}</strong><span className="small">{r.period}{r.state ? ` · ${r.state}` : ''}</span></div><span className="small">{t('st.rows', { n: r.rows })} · {r.fileName} · {String(r.generatedAt).slice(0, 16).replace('T', ' ')}</span>
      {may('pay.stat.register.export') && <div className="actions-row"><FileButton f={fl} path={`/stat/registers/${r.id}/download`} name={r.fileName} label={t('st.download')} testid={`st-download-${r.id}`} /></div>}</li>)}</ul>)}
    <FileError f={fl} testid="st-file-error" />
  </div>);
}

function Bocw({ t, fy }) {
  const tf = useT('fin'); const may = usePerms(); const sites = useSites(); const [period, setPeriod] = useState(lastMonth()); const [good, setGood] = useState(lastMonth()); const [f, setF] = useState({ projectId: '', constructionCost: '', source: '' }); const { error, setError, note, busy, run } = useGlRunner();
  useEffect(() => { if (monthOk(period)) setGood(period); }, [period]);
  const lq = useQuery({ queryKey: ['gl', 'st-bocw', good], queryFn: () => stat.bocw({ period: good }), retry: false }); const g = guardOf(lq, t('st.bocw'), 'pay.stat.bocw.view'); if (g) return g;
  const projects = sites ? [...new Map(sites.map((s) => [s.projectId, s.label.split(' · ')[0]])).entries()] : null;
  const save = (e) => {
    e.preventDefault();
    if (!check(setError, { period: !monthOk(period) && t('st.v.month'), projectId: !ID.test(String(f.projectId)) && t('st.v.project'), constructionCost: !RUPEES.test(f.constructionCost.trim()) && t('st.v.cost'), source: f.source.trim().length < 5 && t('st.v.source') }, summary(tf))) return;
    run(() => stat.saveBocw({ projectId: Number(f.projectId), period, constructionCost: Number(f.constructionCost), source: f.source.trim() }), t('st.costSaved'));
  };
  const labels = { period: t('st.month'), projectId: t('st.project'), constructionCost: t('st.cost'), source: t('st.costSource') };
  return (<div data-testid="st-bocw">
    <p className="small muted">{t('st.bocwHelp', { fy })}</p>
    <Field label={labels.period} name="bocwPeriod" error={{ fields: { bocwPeriod: monthOk(period) ? null : t('st.v.month') } }}><input type="month" name="bocwPeriod" max={istToday().slice(0, 7)} value={period} onChange={(e) => setPeriod(e.target.value)} data-testid="st-bocw-period" /></Field>
    {may('pay.stat.bocw.manage') ? <form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="st-bocw-h"><h2 id="st-bocw-h">{t('st.recordCost')}</h2>
      <FormErrors error={error} labels={labels} testid="st-bocw-errors" />{note && <p className="mdm-banner" role="status" data-testid="st-bocw-note">{note}</p>}
      <div className="form-grid">
        <Field label={`${labels.projectId} *`} name="projectId" error={error}>{projects ? <select name="projectId" value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })} data-testid="st-bocw-project"><option value="">{t('st.choose')}</option>{projects.map(([pid, code]) => <option key={pid} value={pid}>{code}</option>)}</select>
          : <input name="projectId" inputMode="numeric" value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })} data-testid="st-bocw-project" />}</Field>
        <Field label={`${labels.constructionCost} *`} name="constructionCost" error={error}><input name="constructionCost" inputMode="decimal" value={f.constructionCost} onChange={(e) => setF({ ...f, constructionCost: e.target.value })} data-testid="st-bocw-cost" /></Field>
        <Field label={`${labels.source} *`} name="source" error={error} hint={t('st.costSourceHint')}><input name="source" value={f.source} maxLength={300} onChange={(e) => setF({ ...f, source: e.target.value })} data-testid="st-bocw-source" /></Field></div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid="st-bocw-save">{busy ? t('st.saving') : t('st.saveCost')}</button></div></form>
      : <p className="muted small" data-testid="st-bocw-readonly">{t('st.bocwReadOnly')}</p>}
    {(lq.data ?? []).length === 0 ? <EmptyState compact title={t('st.noBocw')} message={t('st.noBocwBody')} /> : <ul className="lp-list" data-testid="st-bocw-list">{lq.data.map((b) => <li key={b.id} className="mdm-panel pay-card"><div className="pay-row"><strong>{b.project}</strong><span className="num">{b.cess == null ? t('st.masked') : money(b.cess)}</span></div><span className="small">{t('st.costOf', { c: b.cost == null ? t('st.masked') : money(b.cost), r: b.rateBp / 100 })} · {b.costSource} · {t(`st.cs.${b.status}`)}</span></li>)}</ul>}
  </div>);
}

function Rules({ t }) {
  const tf = useT('fin'); const may = usePerms(); const q = useQuery({ queryKey: ['gl', 'st-rules'], queryFn: () => stat.rules(), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [f, setF] = useState({ type: 'PT', state: 'TS', offset: '1', day: '10', effectiveFrom: istToday(), legalRef: '' });
  const g = guardOf(q, t('st.rules'), 'pay.stat.rule.view'); if (g) return g;
  const set = (k) => (e) => setF({ ...f, [k]: k === 'state' ? e.target.value.toUpperCase() : e.target.value });
  const save = (e) => {
    e.preventDefault();
    if (!check(setError, { state: !(f.state === 'ALL' || STATE.test(f.state)) && t('st.v.stateAll'), offset: !(/^\d+$/.test(f.offset) && Number(f.offset) <= 12) && t('st.v.offset'), day: !(/^\d+$/.test(f.day) && Number(f.day) >= 1 && Number(f.day) <= 31) && t('st.v.day'), effectiveFrom: !dateOk(f.effectiveFrom) && t('st.v.date'), legalRef: f.legalRef.trim().length < 10 && t('st.v.legalRef') }, summary(tf))) return;
    run(() => stat.saveRule({ type: f.type, state: f.state, params: { offset: Number(f.offset), day: Number(f.day) }, effectiveFrom: f.effectiveFrom, legalRef: f.legalRef.trim(), status: 'APPROVED' }), t('st.ruleSaved'));
  };
  const shown = fold(error, (k) => (k.startsWith('params.') ? k.slice(7) : k));
  const labels = { type: t('st.ruleType'), state: t('st.state'), offset: t('st.offset'), day: t('st.day'), effectiveFrom: t('st.effectiveFrom'), legalRef: t('st.legalRef') };
  return (<div data-testid="st-rules">
    <p className="small muted">{t('st.rulesHelp')}</p>
    <ul className="lp-list">{q.data.map((r) => <li key={r.id} className="mdm-panel pay-card" data-testid={`st-rule-${r.id}`}><div className="pay-row"><strong>{r.type} · {r.state}</strong><StatusBadge status={r.status === 'APPROVED' ? 'APPROVED' : 'IN_REVIEW'} label={t(`st.rs.${r.status}`)} /></div><span className="small">{t('st.from', { d: r.effectiveFrom })} · {paramsText(r.params)}</span><span className="small muted">{r.legalRef}</span></li>)}</ul>
    {may('pay.stat.rule.configure') ? <form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="st-rule-h" data-testid="st-rule-form"><h2 id="st-rule-h">{t('st.addRule')}</h2><p className="small">{t('st.addRuleHelp')}</p>
      <FormErrors error={shown} labels={labels} testid="st-rule-errors" />{note && <p className="mdm-banner" role="status" data-testid="st-rule-note">{note}</p>}
      <div className="form-grid">
        <Field label={labels.type} name="type" error={shown}><select name="type" value={f.type} onChange={set('type')} data-testid="st-rule-type">{RULES.map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
        <Field label={labels.state} name="state" error={shown} hint={t('st.u.stateAll')}><input name="state" value={f.state} maxLength={3} onChange={set('state')} data-testid="st-rule-state" /></Field>
        <Field label={labels.offset} name="offset" error={shown} hint={t('st.u.offset')}><input name="offset" inputMode="numeric" value={f.offset} onChange={set('offset')} data-testid="st-rule-offset" /></Field>
        <Field label={labels.day} name="day" error={shown}><input name="day" inputMode="numeric" value={f.day} onChange={set('day')} data-testid="st-rule-day" /></Field>
        <Field label={labels.effectiveFrom} name="effectiveFrom" error={shown}><input type="date" name="effectiveFrom" value={f.effectiveFrom} onChange={set('effectiveFrom')} /></Field>
        <Field label={`${labels.legalRef} *`} name="legalRef" error={shown} hint={t('st.u.legalRef')}><input name="legalRef" value={f.legalRef} maxLength={600} onChange={set('legalRef')} data-testid="st-rule-ref" /></Field></div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid="st-rule-save">{busy ? t('st.saving') : t('st.saveRule')}</button></div></form>
      : <p className="muted small" data-testid="st-rules-readonly">{t('st.rulesReadOnly')}</p>}
  </div>);
}

export function ComplianceBoardPage() {
  const t = useT('st'); usePageTitle(t('st.title')); const may = usePerms(); const sp = useSearch(); const focus = Number(sp.get('id')) || null;
  const fy = useKept(sp, 'fy', fyNow, boardFyOk); const tab = useKept(sp, 'tab', () => 'board', (v) => TABS.includes(v));
  const fq = useQuery({ queryKey: ['gl', 'st-filing', focus], queryFn: () => stat.filing(focus), retry: false, enabled: Boolean(focus) });
  // a filing opened from its notification shows its year on the board
  useEffect(() => { if (fq.data?.period && MONTH.test(fq.data.period)) { fy.setTyped(fyOf(fq.data.period)); tab.setTyped('board'); } }, [fq.data?.id]);
  return (<section aria-labelledby="st-h" data-testid="st-page" className="fin-page fin-masters pay-page"><PageHeader id="st-h" title={t('st.title')} subtitle={t('st.intro')} meta={<Link to="/payroll/registers">{t('st.toRegisters')}</Link>} />
    <div className="form-grid"><Field label={t('st.fy')} name="fy" error={{ fields: { fy: fy.valid ? null : t('st.v.fy') } }} hint={t('st.u.fy')}><input name="fy" value={fy.typed} maxLength={7} onChange={(e) => fy.setTyped(e.target.value.trim())} data-testid="st-fy" /></Field></div>
    {focus && fq.data && <p className="small" role="status" data-testid="st-focus">{t('st.focus', { doc: fq.data.docNo, type: fq.data.typeLabel, period: fq.data.period, status: fq.data.statusLabel })}</p>}
    {focus && fq.error && <p className="small" role="status" data-testid="st-focus-missing">{fq.error.status === 404 ? t('st.focusMissing') : t('st.focusFailed')}</p>}
    <Tabs tabs={[['board', t('st.tabBoard')], ['files', t('st.tabFiles')], ['bocw', t('st.tabBocw')], ['rules', t('st.tabRules')]].filter(([k]) => k !== 'bocw' || may('pay.stat.bocw.view') || tab.value === 'bocw')} tab={tab.value} setTab={tab.setTyped} label={t('st.title')} prefix="st-tab" />
    <div id="st-tab-panel" role="tabpanel" aria-labelledby={`st-tab-${tab.value}`}>
    {tab.value === 'board' && <Board t={t} fy={fy.value} sp={sp} focus={fq.data ? focus : null} />}{tab.value === 'files' && <Files t={t} fy={fy.value} />}{tab.value === 'bocw' && <Bocw t={t} fy={fy.value} />}{tab.value === 'rules' && <Rules t={t} />}</div>
  </section>);
}

function Labour({ t }) {
  const tf = useT('fin'); const may = usePerms(); const fl = useFile(); const sites = useSites(); const { error, setError, note, busy, run } = useGlRunner(); const [site, setSite] = useState({ siteId: '', period: lastMonth(), registerType: 'WORKMEN_REGISTER' });
  const lq = useQuery({ queryKey: ['gl', 'st-regs2'], queryFn: () => stat.registers({}), retry: false });
  const go = (e) => {
    e.preventDefault();
    if (!check(setError, { siteId: !ID.test(String(site.siteId)) && t('rg.v.site'), period: !monthOk(site.period) && t('st.v.month') }, summary(tf))) return;
    run(() => stat.generate({ registerType: site.registerType, siteId: Number(site.siteId), period: site.period }), t('st.generated')).then((r) => r && lq.refetch());
  };
  const labels = { registerType: t('rg.register'), siteId: t('rg.site'), period: t('st.month') };
  const list = (lq.data ?? []).filter((r) => LABOUR.includes(r.type));
  return (<div data-testid="rg-labour">
    {may('pay.stat.register.generate') ? <form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="rg-gen-h"><h2 id="rg-gen-h">{t('rg.generate')}</h2><p className="small">{t('rg.labourHelp')}</p>
      <FormErrors error={error} labels={labels} testid="rg-gen-errors" />{note && <p className="mdm-banner" role="status" data-testid="rg-note">{note}</p>}
      <div className="form-grid">
        <Field label={labels.registerType} name="registerType" error={error}><select name="registerType" value={site.registerType} onChange={(e) => setSite({ ...site, registerType: e.target.value })} data-testid="rg-type">{LABOUR.map((k) => <option key={k} value={k}>{t(`st.rt.${k}`)}</option>)}</select></Field>
        <Field label={`${labels.siteId} *`} name="siteId" error={error} hint={sites ? null : t('rg.u.siteId')}>{sites ? <select name="siteId" value={site.siteId} onChange={(e) => setSite({ ...site, siteId: e.target.value })} data-testid="rg-site"><option value="">{t('st.choose')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
          : <input name="siteId" inputMode="numeric" value={site.siteId} onChange={(e) => setSite({ ...site, siteId: e.target.value })} data-testid="rg-site" />}</Field>
        <Field label={labels.period} name="period" error={error}><input type="month" name="period" max={istToday().slice(0, 7)} value={site.period} onChange={(e) => setSite({ ...site, period: e.target.value })} data-testid="rg-period" /></Field></div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid="rg-generate">{busy ? t('st.generating') : t('rg.generateBtn')}</button></div></form>
      : <p className="muted small" data-testid="rg-readonly">{t('rg.readOnly')}</p>}
    {guardOf(lq, t('rg.title'), 'pay.stat.register.view') ?? (list.length === 0 ? <EmptyState compact title={t('st.noFiles')} message={t('rg.noRegisters')} /> : <ul className="lp-list" data-testid="rg-list">{list.map((r) => <li key={r.id} className="mdm-panel pay-card"><div className="pay-row"><strong>{r.typeLabel}</strong><span className="small">{r.period} · {t('st.rows', { n: r.rows })}</span></div>{may('pay.stat.register.export') && <div className="actions-row"><FileButton f={fl} path={`/stat/registers/${r.id}/download`} name={r.fileName} label={t('st.download')} testid={`rg-download-${r.id}`} /></div>}</li>)}</ul>)}
    <FileError f={fl} testid="rg-file-error" />
  </div>);
}

function Form16({ t, fy }) {
  const may = usePerms(); const fl = useFile(); const { error, note, busy, run } = useGlRunner();
  if (!may('pay.stat.form16.generate')) return <div className="mdm-panel" data-testid="rg-form16"><h2>{t('rg.form16Title', { fy })}</h2><p className="muted small" data-testid="rg-form16-readonly">{t('rg.form16ReadOnly')}</p></div>;
  return (<div className="mdm-panel" data-testid="rg-form16"><h2>{t('rg.form16Title', { fy })}</h2><p className="small">{t('rg.form16Help')}</p><GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="rg-form16-note">{note}</p>}
    <div className="actions-row"><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => stat.generate({ registerType: 'FORM16_BATCH', fy }), t('st.generated'))} data-testid="rg-form16-generate">{busy ? t('st.generating') : t('rg.form16Gen')}</button><FileButton f={fl} path={`/stat/form16/pdf?fy=${fy}`} name={`form-16-${fy}.pdf`} label={t('rg.form16Pdf')} testid="rg-form16-pdf" /></div><FileError f={fl} testid="rg-form16-file-error" /></div>);
}

function Bonus({ t, fy }) {
  const may = usePerms(); const [pct, setPct] = useState('8.33'); const ok = /^\d+(\.\d{1,2})?$/.test(pct) && Number(pct) <= 100; const [good, setGood] = useState('8.33');
  useEffect(() => { if (ok) setGood(pct); }, [pct, ok]);
  const bq = useQuery({ queryKey: ['gl', 'st-bonus', fy, good], queryFn: () => stat.bonus({ fy, pct: good }), retry: false, enabled: may('pay.salary.view') });
  if (!may('pay.salary.view')) return <div data-testid="rg-bonus"><p className="muted small" data-testid="rg-masked">{t('rg.amountsHidden')}</p></div>;
  const server = queryField(bq, 'pct'); const err = { fields: { pct: (!ok && t('rg.v.pct')) || (good === pct && server) || null } };
  return (<div data-testid="rg-bonus"><div className="form-grid"><Field label={t('rg.pct')} name="pct" error={err} hint={t('rg.pctHint')}><input name="pct" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value.trim())} data-testid="rg-pct" /></Field></div>
    {bq.error?.status === 400 ? null : guardOf(bq, t('rg.bonus'), 'pay.stat.register.view') ?? (<><KpiRow label={t('rg.bonus')}><KpiTile label={t('rg.eligible')} value={String(bq.data.totals.eligible)} valueTestid="rg-eligible" /><KpiTile label={t('rg.bonusTotal')} value={money(bq.data.totals.bonus)} amount={bq.data.totals.bonus} kind="money" /></KpiRow>
      {bq.data.rows.length === 0 ? <EmptyState compact title={t('rg.noBonus')} message={t('rg.noBonusBody')} /> : <ul className="lp-list" data-testid="rg-bonus-rows">{bq.data.rows.map((r) => <li key={r.employee} className="mdm-panel pay-card"><div className="pay-row"><strong><Truncate text={r.employee} /></strong><span className="num">{r.eligible ? money(r.bonus) : t('rg.notEligible')}</span></div><span className="small">{t('rg.months', { n: r.months })} · {t('rg.base', { b: money(r.bonusBase) })}</span></li>)}</ul>}</>)}</div>);
}

function GratuityResult({ t, gr }) {
  const q = useQuery({ queryKey: ['gl', 'st-grat', gr.employeeId, gr.leavingDate], queryFn: () => stat.gratuity({ employeeId: Number(gr.employeeId), leavingDate: gr.leavingDate }), retry: false, enabled: ID.test(String(gr.employeeId)) && dateOk(gr.leavingDate) });
  if (!ID.test(String(gr.employeeId)) || !dateOk(gr.leavingDate)) return null;
  if (q.error?.status === 404) return <p className="field-error" role="alert" data-testid="rg-grat-missing">{t('rg.noEmployee')}</p>;
  if (q.error?.status === 400) return <p className="field-error" role="alert" data-testid="rg-grat-error">{queryField(q, 'leavingDate')}</p>;
  const g = guardOf(q, t('rg.gratuity'), 'pay.stat.register.view'); if (g) return g; const x = q.data;
  return (<div className="mdm-panel" data-testid="rg-grat-result"><Rows rows={[[t('rg.employee'), x.employee], [t('rg.years'), String(x.completedYears)], [t('rg.eligibleL'), x.eligible ? t('rg.yes') : x.reason], [t('rg.lastWages'), x.lastWages == null ? t('st.masked') : money(x.lastWages)], [t('rg.formula'), x.formula], [t('rg.capL'), money(x.capPaise / 100)], [t('rg.amount'), x.amount == null ? t('st.masked') : money(x.amount)]]} />{x.capped && <p className="small">{t('rg.capped')}</p>}</div>);
}

function Gratuity({ t, fy }) {
  const may = usePerms(); const [gr, setGr] = useState({ employeeId: '', leavingDate: istToday() });
  const eq = useQuery({ queryKey: ['gl', 'st-emps'], queryFn: () => setup.employees({}), retry: false, enabled: may('pay.assignment.view') && may('pay.salary.view') });
  const pq = useQuery({ queryKey: ['gl', 'st-prov', fy], queryFn: () => stat.provision({ fy }), retry: false, enabled: may('pay.salary.view') });
  const emps = may('pay.assignment.view') && !eq.isError ? (eq.data ?? []) : null;
  if (!may('pay.salary.view')) return <div data-testid="rg-gratuity"><p className="muted small" data-testid="rg-masked">{t('rg.amountsHidden')}</p></div>;
  const err = { fields: { employeeId: gr.employeeId !== '' && !ID.test(gr.employeeId) ? t('rg.v.employee') : null, leavingDate: dateOk(gr.leavingDate) ? null : t('st.v.date') } };
  return (<div data-testid="rg-gratuity"><div className="mdm-panel"><h2>{t('rg.gratuityTitle')}</h2><p className="small">{t('rg.gratuityHelp')}</p><div className="form-grid">
    <Field label={`${t('rg.employee')} *`} name="employeeId" error={err} hint={emps ? null : t('rg.u.employeeId')}>{emps ? <select name="employeeId" value={gr.employeeId} onChange={(e) => setGr({ ...gr, employeeId: e.target.value })} data-testid="rg-emp"><option value="">{t('st.choose')}</option>{emps.map((e) => <option key={e.id} value={String(e.id)}>{e.empCode ?? e.emp_code} · {e.name ?? e.full_name}</option>)}</select>
      : <input name="employeeId" inputMode="numeric" value={gr.employeeId} onChange={(e) => setGr({ ...gr, employeeId: e.target.value.trim() })} data-testid="rg-emp" />}</Field>
    <Field label={t('rg.leavingDate')} name="leavingDate" error={err}><input type="date" name="leavingDate" value={gr.leavingDate} onChange={(e) => setGr({ ...gr, leavingDate: e.target.value })} data-testid="rg-leaving" /></Field></div>
    <GratuityResult t={t} gr={gr} /></div>
    {guardOf(pq, t('rg.provision'), 'pay.stat.register.view') ?? <div className="mdm-panel" data-testid="rg-provision"><h2>{t('rg.provisionTitle', { fy })}</h2><KpiRow label={t('rg.provision')}><KpiTile label={t('rg.provision')} value={money(pq.data.totals.provision)} amount={pq.data.totals.provision} kind="money" valueTestid="rg-prov-total" /></KpiRow></div>}</div>);
}

export function RegistersPage() {
  const t = useT('st'); usePageTitle(t('rg.title')); const sp = useSearch();
  const fy = useKept(sp, 'fy', fyNow, fyOk); const tab = useKept(sp, 'tab', () => 'labour', (v) => RTABS.includes(v));
  return (<section aria-labelledby="rg-h" data-testid="rg-page" className="fin-page fin-masters pay-page"><PageHeader id="rg-h" title={t('rg.title')} subtitle={t('rg.intro')} meta={<Link to="/payroll/compliance">{t('st.title')}</Link>} />
    <div className="form-grid"><Field label={t('st.fy')} name="fy" error={{ fields: { fy: fy.valid ? null : t('rg.v.fy') } }} hint={t('st.u.fy')}><input name="fy" value={fy.typed} maxLength={7} onChange={(e) => fy.setTyped(e.target.value.trim())} data-testid="rg-fy" /></Field></div>
    <Tabs tabs={[['labour', t('rg.tabLabour')], ['form16', t('rg.tabForm16')], ['bonus', t('rg.tabBonus')], ['gratuity', t('rg.tabGratuity')]]} tab={tab.value} setTab={tab.setTyped} label={t('rg.title')} prefix="rg-tab2" />
    <div id="rg-tab2-panel" role="tabpanel" aria-labelledby={`rg-tab2-${tab.value}`}>
    {tab.value === 'labour' && <Labour t={t} />}{tab.value === 'form16' && <Form16 t={t} fy={fy.value} />}{tab.value === 'bonus' && <Bonus t={t} fy={fy.value} />}{tab.value === 'gratuity' && <Gratuity t={t} fy={fy.value} />}</div>
  </section>);
}
