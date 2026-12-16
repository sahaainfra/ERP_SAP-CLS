import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, cf, gl, money } from './api.js';
import { AskPanel, DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';
import { Decide, ID, ISO, RUPEES, Rows, Tabs, can, guardOf, istToday, summary, useOpened } from './pageParts.jsx';

// Part 23.13: the treasury and cash position (bank balances, OD use, guarantee limits, facilities, the published forecast), the 13-week cash forecast object
// (the weeks, the lines by category and source, adjustments with their reason, the scenarios, the ACCMGR → CFO publication), the payment priority, and the
// reports (the project cash curve; actual against forecast).
// P674–P675: the sections carry fin-masters (44 px targets); the tab, the scenario, the week and the project are kept in the address; a missing forecast says
// so with the way back; the adjustment, the facility and the critical supplier check themselves before they are sent as the server checks them (amounts in
// rupees, the date within the forecast's weeks, the reason) with a summary that takes the focus and keeps the values typed; removing an adjustment or a
// critical supplier is asked on the page with its reason (it was a browser prompt); the print and the export say they are working, a failure is said on
// the page and Export is offered only with fin.cash_forecast.export; a negative figure says so in words as well as colour.
const CATS = ['AR_OPEN', 'BILLS_PENDING', 'UNBILLED', 'RETENTION', 'ADVANCE_IN', 'OTHER_IN', 'AP_DUE', 'COMMITMENTS', 'PAYROLL', 'STATUTORY', 'LOAN_EMI', 'CAPEX', 'OVERHEADS', 'OTHER_OUT'];
const SCEN = ['BASE', 'DELAYED_COLLECTIONS', 'ACCELERATED_PAYMENTS', 'BOTH'];
const plus = (iso, days) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
/** A figure below nil: red and bold, and named for who cannot see the colour. */
const Neg = ({ v, children, t }) => (v < 0 ? <span className="num-neg">{children}<span className="sr-only"> ({t('tx.short')})</span></span> : children);

function Adjust({ x, t, onDone }) {
  const tf = useT('fin'); const last = plus(x.weekStart, 7 * x.weeks - 1); const { error, setError, busy, run } = useGlRunner();
  const [f, setF] = useState({ category: 'OTHER_IN', date: x.weekStart, amount: '', reason: '' }); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { category: t('cf.category'), date: t('cf.date'), amount: t('cf.amount'), reason: t('cf.reason') };
  // checked as the server checks it: a date within the weeks of the forecast, an amount above nil in rupees, why
  const go = async (e) => {
    e.preventDefault();
    if (!check(setError, { date: !(ISO.test(f.date) && f.date >= x.weekStart && f.date <= last) && t('tx.v.week', { from: x.weekStart, to: last }), amount: !(RUPEES.test(f.amount.trim()) && Number(f.amount) > 0) && t('cf.giveAmount'), reason: f.reason.trim().length < 5 && t('cf.sayWhy') }, summary(tf))) return;
    const r = await run(() => cf.adjust(x.id, { category: f.category, date: f.date, amount: f.amount.trim(), reason: f.reason.trim() }), t('cf.adjusted'));
    if (r) { setF({ ...f, amount: '', reason: '' }); onDone(t('cf.adjusted')); }
  };
  return (<form className="mdm-panel" data-testid="cf-adjust" onSubmit={go} noValidate aria-labelledby="cf-adjust-h"><h2 id="cf-adjust-h">{t('cf.adjust')}</h2>
    <FormErrors error={error} labels={labels} testid="cf-adj-errors" />
    <div className="form-grid"><Field label={t('cf.category')} name="category" error={error}><select name="category" value={f.category} onChange={set('category')} data-testid="cf-adj-cat">{CATS.map((c) => <option key={c} value={c}>{t(`cf.cat.${c}`)}</option>)}</select></Field>
      <Field label={t('cf.date')} name="date" error={error} hint={t('tx.u.week', { from: x.weekStart, to: last })}><input name="date" type="date" min={x.weekStart} max={last} value={f.date} onChange={set('date')} data-testid="cf-adj-date" /></Field>
      <Field label={t('cf.amount')} name="amount" error={error} hint={t('tx.u.rupees')}><input name="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} data-testid="cf-adj-amount" /></Field>
      <Field label={t('cf.reason')} name="reason" error={error}><input name="reason" value={f.reason} onChange={set('reason')} maxLength={500} data-testid="cf-adj-reason" /></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="cf-adj-save">{t('cf.addAdjustment')}</button></div></form>);
}

function Forecast({ id }) {
  const t = useT('cf'); const sp = useSearch(); const session = useSession(); usePageTitle(t('cf.forecast'));
  const [scenario, setScenarioRaw] = useState(SCEN.includes(sp.get('scenario')) ? sp.get('scenario') : 'BASE'); const setScenario = (v) => { setScenarioRaw(v); keepInAddress({ scenario: v === 'BASE' ? '' : v }); };
  const [tab, setTabRaw] = useState(['weeks', 'lines', 'sources', 'history'].includes(sp.get('view')) ? sp.get('view') : 'weeks'); const [week, setWeekRaw] = useState(ISO.test(sp.get('week') ?? '') ? sp.get('week') : null);
  const setTab = (k) => { setTabRaw(k); keepInAddress({ view: k === 'weeks' ? '' : k }); }; const setWeek = (w) => { setWeekRaw(w); keepInAddress({ week: w ?? '' }); };
  const q = useQuery({ queryKey: ['gl', 'cf', id, scenario], queryFn: () => cf.get(id, { scenario }), retry: false }); const { error, setError, note, setNote, busy, run } = useGlRunner(); const [removing, setRemoving] = useState(null); const dl = useDownload();
  const g = guardOf(q, t('cf.forecast'), 'fin.cash_forecast.view', { testid: 'cf-missing', title: t('tx.missing'), body: t('tx.missingBody'), to: '/finance/treasury', back: t('cf.back') }); if (g) return <section aria-labelledby="cf-h" className="fin-masters fin-view">{g}</section>; const x = q.data; const c = x.can;
  const lines = week ? x.lines.filter((l) => l.week === week) : x.lines;
  return (<section aria-labelledby="cf-h" data-testid="cf-forecast" data-status={x.status} className="fin-masters fin-view">
    <PageHeader id="cf-h" title={`${x.docNo} · ${t('cf.weekOf', { week: x.weekStart })}`} subtitle={t('cf.weeksN', { n: x.weeks })} meta={<StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`cf.st.${x.status}`)} />} />
    <p><Link to="/finance/treasury">{t('cf.back')}</Link></p>
    {!removing && <FormErrors error={error} testid="cf-errors" />}{note && <p className="mdm-banner" role="status" data-testid="cf-note">{note}</p>}
    <KpiRow label={t('cf.forecast')}><KpiTile label={t('cf.opening')} value={money(x.opening)} amount={x.opening} kind="money" /><KpiTile label={t('cf.inflow')} value={money(x.inflow)} amount={x.inflow} kind="money" /><KpiTile label={t('cf.outflow')} value={money(x.outflow)} amount={x.outflow} kind="money" /><KpiTile label={t('cf.closing')} value={money(x.scenario.closing)} amount={x.scenario.closing} kind="money" valueTestid="cf-closing" /><KpiTile label={t('cf.lowest')} value={`${money(x.scenario.lowest)} · ${x.scenario.lowestWeek ?? '—'}`} valueTestid="cf-lowest" /></KpiRow>
    {x.scenario.lowest < 0 && <p className="mdm-banner" role="alert" data-testid="cf-short">{t('cf.shortBanner', { week: x.scenario.lowestWeek, amount: money(x.scenario.lowest) })}</p>}
    <div className="form-grid"><Field label={t('cf.scenario')} name="scenario" error={null}><select name="scenario" value={scenario} onChange={(e) => setScenario(e.target.value)} data-testid="cf-scenario">{SCEN.map((s) => <option key={s} value={s}>{t(`cf.sc.${s}`)}</option>)}</select></Field></div>
    <div className="mdm-panel"><Chart type="line" data={{ categories: x.weeksTable.map((w) => w.week.slice(5)), series: [{ name: t('cf.closing'), values: x.weeksTable.map((w) => Math.round(w.closing)) }, { name: t('cf.inflow'), values: x.weeksTable.map((w) => Math.round(w.inflow)) }, { name: t('cf.outflow'), values: x.weeksTable.map((w) => Math.round(w.outflow)) }], unit: '₹' }} title={t('cf.chart')} exportName={`cash-forecast-${x.weekStart}`} tableSwitch /></div>
    <Tabs tabs={[['weeks', t('cf.tab.weeks')], ['lines', t('cf.tab.lines')], ['sources', t('cf.tab.sources')], ['history', t('cf.tab.history')]]} tab={tab} setTab={setTab} label={t('cf.forecast')} prefix="cf-tab" />
    <div role="tabpanel" id="cf-tab-panel" aria-labelledby={`cf-tab-${tab}`}>
      {tab === 'weeks' && <ul className="lp-list" data-testid="cf-weeks" aria-label={t('cf.tab.weeks')}>{x.weeksTable.map((w) => <li key={w.week} className="mdm-panel gst-card"><button type="button" className="btn-link gst-card-head pl-line" aria-label={`${t('tx.openWeek')}: ${w.week}`} onClick={() => { setWeek(w.week); setTab('lines'); }}>
        <strong>{w.week}</strong><span className="num">+{money(w.inflow)} · −{money(w.outflow)} · <Neg v={w.closing} t={t}>{money(w.closing)}</Neg></span></button></li>)}</ul>}
      {tab === 'lines' && <>{week && <p className="gst-card-head">{t('cf.weekOf', { week })}<button type="button" className="btn" onClick={() => setWeek(null)} data-testid="cf-all-weeks">{t('cf.allWeeks')}</button></p>}
        {lines.length === 0 ? <EmptyState compact title={t('cf.noLines')} message={t('cf.noLinesBody')} /> : <ul className="lp-list gst-log" data-testid="cf-lines" aria-label={t('cf.tab.lines')}>{lines.map((l) => <li key={l.id} className="fin-row"><span className="gst-card-head"><strong>{t(`cf.cat.${l.category}`)}{l.project ? ` · ${l.project}` : ''}</strong><span className="num">{l.inflow ? `+${money(l.inflow)}` : `−${money(l.outflow)}`}</span></span>
          <span className="muted small">{l.week}{l.dueDate ? ` · ${t('cf.due')} ${l.dueDate}` : ''}{l.sourceDoc ? ` · ${l.sourceDoc}` : ''}{l.counterparty ? ` · ${l.counterparty}` : ''} · {t(`cf.conf.${l.confidence}`)}{l.source === 'MANUAL' ? ` · ${t('cf.manual')}: ${l.reason}` : ''}</span>
          {l.source === 'MANUAL' && c.adjust && removing !== l.id && <span><button type="button" className="btn" disabled={busy} aria-label={`${t('cf.remove')}: ${t(`cf.cat.${l.category}`)} ${l.week}`} onClick={() => { setError(null); setRemoving(l.id); }} data-testid={`cf-unadjust-${l.id}`}>{t('cf.remove')}</button></span>}
          {removing === l.id && <AskPanel title={`${t('cf.remove')} · ${t(`cf.cat.${l.category}`)}`} question={t('tx.removeAdjQ')} needReason reasonLabel={t('cf.reason')} reasonError={t('cf.sayWhy')} confirm={t('cf.remove')} busy={busy} serverError={error} onClose={() => setRemoving(null)} onConfirm={({ reason }) => run(() => cf.unadjust(x.id, l.id, reason), t('cf.removed')).then((r) => { if (r) { setRemoving(null); q.refetch(); } })} testid="cf-ask" />}</li>)}</ul>}</>}
      {tab === 'sources' && <div className="mdm-panel"><Rows rows={(x.sources ?? []).map((s) => [t(`cf.cat.${s.code}`), `${s.available ? t('cf.nLines', { n: s.lines }) : t('cf.notAvailable')}${s.note ? ` · ${s.note}` : ''}`])} /></div>}
      {tab === 'history' && <div className="mdm-panel"><ul className="lp-list gst-log">{(x.history?.approvals ?? []).map((h, i) => <li key={i}>{String(h.at).slice(0, 16).replace('T', ' ')} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}</li>)}</ul></div>}
    </div>
    {c.adjust && <Adjust x={x} t={t} onDone={(msg) => { setNote(msg); q.refetch(); }} />}
    <Decide x={x} run={run} busy={busy} t={t} p="cf" testid="cf-decide" />
    <div className="actions-row ff-actionbar fin-unpin-phone">
      {c.adjust && <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => cf.act(x.id, 'refresh'), t('cf.refreshed')).then((r) => r && q.refetch())} data-testid="cf-refresh">{t('cf.refresh')}</button>}
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => cf.act(x.id, 'submit'), t('cf.sent'))} data-testid="cf-submit">{t('cf.submit')}</button>}
      <DownloadButton dl={dl} path={`/cash-forecasts/${x.id}/print?scenario=${scenario}`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('cf.print')} testid="cf-print" />
      {can(session.data, 'fin.cash_forecast.export') && <DownloadButton dl={dl} path={`/cash-forecasts/${x.id}/export`} name={`${x.docNo.replaceAll('/', '-')}-lines.csv`} label={t('cf.export')} testid="cf-export" />}
    </div>
    <DownloadError dl={dl} testid="cf-file-error" />
  </section>);
}

const LIMITS = ['TERM_LOAN', 'CASH_CREDIT', 'OVERDRAFT', 'BG', 'LC', 'OTHER'];
function Facility({ t, onSaved }) {
  const [open, setOpen] = useState(false);
  if (!open) return <div className="actions-row"><button type="button" className="btn" onClick={() => setOpen(true)} data-testid="tr-facility-new">{t('cf.addFacility')}</button></div>;
  return <FacilityForm t={t} onClose={() => setOpen(false)} onSaved={onSaved} />;
}
function FacilityForm({ t, onClose, onSaved }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const { head, back } = useOpened();
  const [f, setF] = useState({ bankName: '', limitType: 'CASH_CREDIT', limit: '', utilised: '', emi: '', emiDay: '' }); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { bankName: t('cf.bank'), limitType: t('cf.type'), limit: t('cf.limit'), utilised: t('cf.utilised'), emi: t('cf.emi'), emiDay: t('cf.emiDay') };
  const rupees = (v, required) => (required ? !(RUPEES.test(v.trim()) && Number(v) > 0) : v.trim() !== '' && !RUPEES.test(v.trim()));
  // checked as the server checks it: the bank's name, a limit above nil, amounts in rupees, the day of a term loan's instalment (1 to 28) when it has one
  const go = async (e) => {
    e.preventDefault(); const loan = f.limitType === 'TERM_LOAN';
    if (!check(setError, { bankName: f.bankName.trim().length < 2 && t('tx.v.bank'), limit: rupees(f.limit, true) && t('tx.v.limit'), utilised: rupees(f.utilised, false) && t('tx.v.amount'), emi: loan && rupees(f.emi, false) && t('tx.v.amount'), emiDay: loan && ((f.emiDay.trim() !== '' && !(ID.test(f.emiDay.trim()) && Number(f.emiDay) <= 28)) || (Number(f.emi) > 0 && f.emiDay.trim() === '')) && t('tx.v.emiDay') }, summary(tf))) return;
    const r = await run(() => cf.facility({ bankName: f.bankName.trim(), limitType: f.limitType, limit: f.limit.trim(), utilised: f.utilised.trim() || '0', emi: loan ? f.emi.trim() || '0' : '0', emiDay: loan && f.emiDay.trim() ? Number(f.emiDay) : null }), t('cf.facilitySaved'));
    if (r) { onClose(); onSaved(t('cf.facilitySaved')); }
  };
  return (<form className="mdm-panel gl-ask" onSubmit={go} noValidate aria-labelledby="tr-facility-h" data-testid="tr-facility-form"><h3 id="tr-facility-h" tabIndex={-1} ref={head}>{t('cf.addFacility')}</h3>
    <FormErrors error={error} labels={labels} testid="tr-facility-errors" />
    <div className="form-grid">
      <Field label={t('cf.bank')} name="bankName" error={error}><input name="bankName" value={f.bankName} onChange={set('bankName')} maxLength={120} data-testid="tr-facility-bank" /></Field>
      <Field label={t('cf.type')} name="limitType" error={error}><select name="limitType" value={f.limitType} onChange={set('limitType')} data-testid="tr-facility-type">{LIMITS.map((k) => <option key={k} value={k}>{t(`cf.lt.${k}`)}</option>)}</select></Field>
      <Field label={t('cf.limit')} name="limit" error={error} hint={t('tx.u.rupees')}><input name="limit" inputMode="decimal" value={f.limit} onChange={set('limit')} data-testid="tr-facility-limit" /></Field>
      <Field label={t('cf.utilised')} name="utilised" error={error} hint={t('tx.u.rupees')}><input name="utilised" inputMode="decimal" value={f.utilised} onChange={set('utilised')} /></Field>
      {f.limitType === 'TERM_LOAN' && <><Field label={t('cf.emi')} name="emi" error={error} hint={t('tx.u.rupees')}><input name="emi" inputMode="decimal" value={f.emi} onChange={set('emi')} /></Field><Field label={t('cf.emiDay')} name="emiDay" error={error} hint={t('tx.u.emiDay')}><input name="emiDay" inputMode="numeric" value={f.emiDay} onChange={set('emiDay')} /></Field></>}
    </div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="tr-facility-save">{t('cf.save')}</button><button type="button" className="btn" onClick={() => { onClose(); back(); }} data-testid="tr-facility-close">{tf('masters.notNow')}</button></div></form>);
}

function Priorities({ t, manage }) {
  const tf = useT('fin'); const q = useQuery({ queryKey: ['gl', 'cf-prio'], queryFn: () => cf.priorities(), retry: false }); const oq = useQuery({ queryKey: ['gl', 'jn-options'], queryFn: gl.options, retry: false, enabled: manage });
  const { error, setError, note, busy, run } = useGlRunner(); const [f, setF] = useState({ partnerId: '', reason: '' }); const [removing, setRemoving] = useState(null);
  const g = guardOf(q, t('cf.priority'), 'fin.cash_forecast.view'); if (g) return g; const x = q.data;
  const mark = async (e) => {
    e.preventDefault();
    if (!check(setError, { partnerId: !f.partnerId && t('tx.v.supplier'), reason: f.reason.trim().length < 5 && t('cf.sayWhy') }, summary(tf))) return;
    const r = await run(() => cf.critical({ partnerId: Number(f.partnerId), reason: f.reason.trim() }), t('cf.marked')); if (r) { setF({ partnerId: '', reason: '' }); q.refetch(); }
  };
  return (<div data-testid="cf-priorities">{!removing && <FormErrors error={error} labels={{ partnerId: t('cf.supplier'), reason: t('cf.reason') }} testid="cf-prio-errors" />}{note && <p className="mdm-banner" role="status" data-testid="cf-prio-note">{note}</p>}
    <p className="muted">{t('cf.priorityIntro', { date: x.dueBy, amount: money(x.available) })}</p>
    {x.rows.length === 0 ? <EmptyState compact title={t('cf.nothingDue')} message={t('cf.nothingDueBody')} /> : <ul className="lp-list gst-log">{x.rows.map((r, i) => <li key={i} className="fin-row"><span className="gst-card-head"><strong>{t(`cf.pc.${r.class}`)} · {r.label}</strong><span className="num">{money(r.amount)}</span></span><span className="muted small">{t('cf.due')} {r.due} · {t('cf.cumulative')} {money(r.cumulative)} · {r.covered ? t('cf.covered') : <span className="num-neg">{t('cf.notCovered')}</span>}</span></li>)}</ul>}
    <h3>{t('cf.criticalSuppliers')}</h3>
    {x.critical.length === 0 ? <p className="muted">{t('cf.noCritical')}</p> : <ul className="lp-list gst-log">{x.critical.map((c) => <li key={c.id}><span className="gst-card-head"><span>{c.partner} · <span className="muted small">{c.reason}</span></span>{manage && removing !== c.id && <button type="button" className="btn" disabled={busy} aria-label={`${t('cf.remove')}: ${c.partner}`} onClick={() => { setError(null); setRemoving(c.id); }} data-testid={`cf-uncritical-${c.id}`}>{t('cf.remove')}</button>}</span>
      {removing === c.id && <AskPanel title={`${t('cf.remove')} · ${c.partner}`} question={t('tx.uncriticalQ')} needReason reasonLabel={t('cf.reason')} reasonError={t('cf.sayWhy')} confirm={t('cf.remove')} busy={busy} serverError={error} onClose={() => setRemoving(null)} onConfirm={({ reason }) => run(() => cf.uncritical(c.id, reason), t('cf.removed')).then((r) => { if (r) { setRemoving(null); q.refetch(); } })} testid="cf-ask" />}</li>)}</ul>}
    {manage && <form onSubmit={mark} noValidate data-testid="cf-critical-form"><div className="form-grid"><Field label={t('cf.supplier')} name="partnerId" error={error}><select name="partnerId" value={f.partnerId} onChange={(e) => setF({ ...f, partnerId: e.target.value })} data-testid="cf-critical-partner"><option value="">{t('cf.choose')}</option>{(oq.data?.partners ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label={t('cf.reason')} name="reason" error={error}><input name="reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={300} data-testid="cf-critical-reason" /></Field></div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined} data-testid="cf-critical-go">{t('cf.markCritical')}</button></div></form>}
  </div>);
}

const TABS = ['position', 'facilities', 'priority', 'forecasts'];
export function TreasuryPage() {
  const t = useT('cf'); usePageTitle(t('cf.title')); const sp = useSearch(); const session = useSession(); const fid = Number(sp.get('forecast')) || null;
  const [tab, setTabRaw] = useState(TABS.includes(sp.get('tab')) ? sp.get('tab') : 'position'); const setTab = (k) => { setTabRaw(k); keepInAddress({ tab: k === 'position' ? '' : k }); };
  const { error, note, setNote, busy, run } = useGlRunner();
  const q = useQuery({ queryKey: ['gl', 'treasury'], queryFn: cf.treasury, retry: false, enabled: !fid }); const lq = useQuery({ queryKey: ['gl', 'cf-list'], queryFn: () => cf.list({ pageSize: 25 }), retry: false, enabled: !fid && tab === 'forecasts' });
  if (fid) return <Forecast key={fid} id={fid} />;
  const g = guardOf(q, t('cf.title'), 'fin.cash_forecast.view'); if (g) return <section aria-labelledby="tr-h" className="fin-masters fin-view">{g}</section>; const x = q.data;
  const create = () => run(() => cf.create({ weekStart: istToday() }), t('cf.created')).then((r) => r && navigateTo(`/finance/treasury?forecast=${r.id}`));
  return (<section aria-labelledby="tr-h" data-testid="treasury-page" className="fin-masters fin-view"><PageHeader id="tr-h" title={t('cf.title')} subtitle={t('cf.intro', { date: x.date })} meta={can(session.data, 'fin.cash_curve.view') ? <Link to="/finance/cash-reports">{t('cr.title')}</Link> : null} />
    <FormErrors error={error} testid="tr-errors" />{note && <p className="mdm-banner" role="status" data-testid="tr-note">{note}</p>}
    <KpiRow label={t('cf.position')}><KpiTile label={t('cf.balance')} value={money(x.totals.balance)} amount={x.totals.balance} kind="money" valueTestid="tr-balance" /><KpiTile label={t('cf.available')} value={money(x.totals.available)} amount={x.totals.available} kind="money" valueTestid="tr-available" /><KpiTile label={t('cf.blocked')} value={money(x.totals.blocked)} amount={x.totals.blocked} kind="money" /><KpiTile label={t('cf.odUsed')} value={`${money(x.totals.odUsed)} / ${money(x.totals.odLimit)}`} /></KpiRow>
    {x.forecast ? <div className="mdm-panel" data-testid="tr-forecast"><div className="gst-card-head"><strong>{t('cf.published')}: <Link to={`/finance/treasury?forecast=${x.forecast.id}`}>{x.forecast.docNo}</Link> · {t('cf.weekOf', { week: x.forecast.weekStart })}</strong><span className="num">{t('cf.closing')} {money(x.forecast.closing)} · {t('cf.lowest')} <Neg v={x.forecast.lowest} t={t}>{money(x.forecast.lowest)}</Neg> ({x.forecast.lowestWeek})</span></div></div>
      : <EmptyState compact title={t('cf.noPublished')} message={t('cf.noPublishedBody')} />}
    <div className="actions-row ff-actionbar fin-unpin-phone">{x.open ? <Link to={`/finance/treasury?forecast=${x.open.id}`} className="btn" data-testid="cf-open-draft">{t('cf.openDraft', { doc: x.open.docNo })}</Link> : x.can.create && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={create} data-testid="cf-create">{t('cf.prepare')}</button>}</div>
    <Tabs tabs={[['position', t('cf.tab.position')], ['facilities', t('cf.tab.facilities')], ['priority', t('cf.tab.priority')], ['forecasts', t('cf.tab.forecasts')]]} tab={tab} setTab={setTab} label={t('cf.title')} prefix="tr-tab" />
    <div role="tabpanel" id="tr-tab-panel" aria-labelledby={`tr-tab-${tab}`}>
      {tab === 'position' && <ul className="lp-list" data-testid="tr-banks" aria-label={t('cf.tab.position')}>{x.banks.map((b) => <li key={b.id} className="mdm-panel gst-card"><div className="gst-card-head"><strong>{b.name} · {b.account}</strong><span className="num"><Neg v={b.balance} t={t}>{money(b.balance)}</Neg></span></div><span className="muted small">{b.bank} · {t(`cf.kind.${b.kind}`)}{b.odLimit ? ` · ${t('cf.odLimit')} ${money(b.odLimit)}` : ''} · {t('cf.available')} {money(b.available)}</span></li>)}
        <li className="mdm-panel gst-card"><div className="gst-card-head"><strong>{t('cf.cashOnHand')}</strong><span className="num">{money(x.cashOnHand)}</span></div></li></ul>}
      {tab === 'facilities' && <div data-testid="tr-facilities">{x.bgLimits.length > 0 && <><h3>{t('cf.bgLimits')}</h3><ul className="lp-list gst-log">{x.bgLimits.map((l) => <li key={l.bank} className="fin-row"><span className="gst-card-head"><strong>{l.bank}</strong><span className="num">{money(l.used)} / {money(l.limit)} ({l.usedPct} %)</span></span><span className="muted small">{t('cf.free')} {money(l.free)} · {t('cf.nGuarantees', { n: l.guarantees })}</span></li>)}</ul></>}
        <h3>{t('cf.facilities')}</h3>{x.facilities.length === 0 ? <p className="muted">{t('cf.noFacilities')}</p> : <ul className="lp-list gst-log">{x.facilities.map((f) => <li key={f.id} className="fin-row"><span className="gst-card-head"><strong>{f.bank} · {t(`cf.lt.${f.type}`)}</strong><span className="num">{money(f.utilised)} / {money(f.limit)}</span></span><span className="muted small">{t('cf.free')} {money(f.free)}{f.emi ? ` · ${t('cf.emi')} ${money(f.emi)} (${f.emiDay})` : ''}{f.endDate ? ` · ${f.endDate}` : ''} · {f.status}</span></li>)}</ul>}
        {x.can.manage && <Facility t={t} onSaved={(msg) => { setNote(msg); q.refetch(); }} />}</div>}
      {tab === 'priority' && <Priorities t={t} manage={x.can.manage} />}
      {tab === 'forecasts' && (guardOf(lq, t('cf.forecasts'), 'fin.cash_forecast.view') ?? ((lq.data ?? []).length === 0 ? <EmptyState compact title={t('tx.noForecasts')} message={t('tx.noForecastsBody')} /> : <ul className="lp-list gst-log" data-testid="cf-list" aria-label={t('cf.tab.forecasts')}>{(lq.data ?? []).map((f) => <li key={f.id} className="gst-card-head"><Link className="btn" to={`/finance/treasury?forecast=${f.id}`}>{f.docNo} · {f.weekStart}</Link><span className="num">{money(f.closing)} · {t(`cf.st.${f.status}`)}</span></li>)}</ul>))}
    </div>
  </section>);
}

function Curve({ t }) {
  // the projects come from the journal options; while they load the list waits (disabled), and only if they cannot be read is the project typed by its number
  const oq = useQuery({ queryKey: ['gl', 'jn-options'], queryFn: gl.options, retry: false }); const sp = useSearch();
  const [projectId, setProjectRaw] = useState(ID.test(sp.get('projectId') ?? '') ? sp.get('projectId') : ''); const setProjectId = (v) => { setProjectRaw(v); keepInAddress({ projectId: ID.test(v) ? v : '' }); };
  const valid = projectId === '' || ID.test(projectId);
  const q = useQuery({ queryKey: ['gl', 'cf-curve', projectId], queryFn: () => cf.curve({ projectId }), retry: false, enabled: Boolean(projectId) && valid }); const x = q.data;
  return (<div data-testid="cr-curve"><div className="form-grid"><Field label={t('cf.project')} name="project" error={valid ? null : { fields: { project: t('tx.v.project') } }}>{!oq.isError ? <select name="project" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={oq.isPending} aria-busy={oq.isPending || undefined} data-testid="cr-project"><option value="">{t('cf.choose')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select> : <input name="project" inputMode="numeric" value={projectId} onChange={(e) => setProjectId(e.target.value.trim())} data-testid="cr-project" />}</Field></div>
    {!projectId || !valid ? <EmptyState compact title={t('cf.choose')} message={t('cr.chooseBody')} /> : guardOf(q, t('cr.curve'), 'fin.cash_curve.view') ?? <>
      <p className="muted small" data-testid="cr-scope">{t('tx.curveScope', { project: x.project, n: x.rows.length })}</p>
      <KpiRow label={x.project}><KpiTile label={t('cr.contract')} value={money(x.contractRevenue)} amount={x.contractRevenue} kind="money" /><KpiTile label={t('cr.eac')} value={x.eac == null ? '—' : money(x.eac)} /><KpiTile label={t('cr.peakNeed')} value={money(x.peakNeed)} valueTestid="cr-peak" /><KpiTile label={t('cr.completion')} value={x.completion == null ? '—' : `${x.completion} %`} /></KpiRow>
      {x.rows.length === 0 ? <EmptyState compact title={t('cr.noMonths')} message={t('cr.noMonthsBody')} /> : <><div className="mdm-panel"><Chart type="line" data={{ categories: x.rows.map((r) => r.month), series: [{ name: t('cr.cumulative'), values: x.rows.map((r) => Math.round(r.cumulative)) }, { name: t('cr.net'), values: x.rows.map((r) => Math.round(r.net)) }], unit: '₹' }} title={t('cr.curve')} exportName={`cash-curve-${x.projectId}`} tableSwitch /></div>
        <ul className="lp-list gst-log" aria-label={t('cr.curve')}>{x.rows.map((r) => <li key={r.month} className="fin-row"><span className="gst-card-head"><strong>{r.month} · {r.actual ? t('cr.actual') : t('cr.forecast')}</strong><span className="num"><Neg v={r.cumulative} t={t}>{money(r.cumulative)}</Neg></span></span><span className="muted small">+{money(r.actual ? r.actualIn : r.forecastIn)} · −{money(r.actual ? r.actualOut : r.forecastOut)}</span></li>)}</ul></>}
    </>}</div>);
}

function Variance({ t }) {
  const q = useQuery({ queryKey: ['gl', 'cf-var'], queryFn: () => cf.variance(), retry: false }); const g = guardOf(q, t('cr.variance'), 'fin.cash_forecast.view'); if (g) return g; const x = q.data;
  if (!x.forecast) return <EmptyState compact title={t('cf.noPublished')} message={t('cf.noPublishedBody')} />;
  return (<div data-testid="cr-variance"><p className="muted">{t('cr.varianceOf', { doc: x.forecast.docNo, week: x.forecast.weekStart })}</p>
    {x.rows.length === 0 ? <EmptyState compact title={t('cr.noWeeks')} message={t('cr.noWeeksBody')} /> : <><div className="mdm-panel"><Chart type="bar" data={{ categories: x.rows.map((r) => r.week.slice(5)), series: [{ name: t('cr.forecastNet'), values: x.rows.map((r) => Math.round(r.forecastNet)) }, { name: t('cr.actualNet'), values: x.rows.map((r) => Math.round(r.actualNet)) }], unit: '₹' }} title={t('cr.variance')} exportName="cash-variance" tableSwitch /></div>
      <ul className="lp-list gst-log" aria-label={t('cr.variance')}>{x.rows.map((r) => <li key={r.week} className="fin-row"><span className="gst-card-head"><strong>{r.week}{r.complete ? '' : ` · ${t('cr.running')}`}</strong><span className="num"><Neg v={r.varianceNet} t={t}>{money(r.varianceNet)}</Neg></span></span><span className="muted small">{t('cf.inflow')} {money(r.actualIn)} / {money(r.forecastIn)} · {t('cf.outflow')} {money(r.actualOut)} / {money(r.forecastOut)}</span></li>)}</ul></>}</div>);
}

export function CashReportsPage() {
  const t = useT('cf'); usePageTitle(t('cr.title')); const sp = useSearch(); const session = useSession();
  // the variance reads the published forecast (fin.cash_forecast.view): it is offered with that grant only; the tab is kept in the address
  const tabs = [['curve', t('cr.curve')], ...(can(session.data, 'fin.cash_forecast.view') ? [['variance', t('cr.variance')]] : [])];
  const [want, setWant] = useState(sp.get('tab') ?? ''); const tab = tabs.some(([k]) => k === want) ? want : 'curve';
  const setTab = (k) => { setWant(k); keepInAddress({ tab: k === 'curve' ? '' : k, projectId: k === 'curve' ? sp.get('projectId') ?? '' : '' }); };
  return (<section aria-labelledby="cr-h" data-testid="cash-reports-page" className="fin-masters fin-view"><PageHeader id="cr-h" title={t('cr.title')} subtitle={t('cr.intro')} meta={can(session.data, 'fin.cash_forecast.view') ? <Link to="/finance/treasury">{t('cf.title')}</Link> : null} />
    {tabs.length > 1 && <Tabs tabs={tabs} tab={tab} setTab={setTab} label={t('cr.title')} prefix="cr-tab" />}
    <div role="tabpanel" id="cr-tab-panel" aria-labelledby={`cr-tab-${tab}`}>{tab === 'curve' ? <Curve t={t} /> : <Variance t={t} />}</div></section>);
}
