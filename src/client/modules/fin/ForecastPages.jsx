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
import { JN_TONE, fc, money } from './api.js';
import { AskPanel, DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';
import { pct } from './finparts.jsx';
import { DECIMAL, Decide, RUPEES, Rows, Tabs, can, guardOf, istToday, lastMonth, monthOk, summary, useKept, useOpened } from './pageParts.jsx';

// Part 23.11: the forecast workbench (the projects of a month and their forecast; one forecast with its lines, the method of each, the EAC bridge chart and
// the approval) and the reports (the EAC trend of a project; forecast against budget for all projects).
// P670: the workbench carries fin-masters (44 px targets); the month is kept in the address and checked; a missing forecast says so with the way back; the
// line and the header check themselves before they are sent (amounts in rupees, a manual estimate with its justification, the lengths the server keeps) with
// a summary that takes the focus and keeps the values typed; a header that meets a newer version offers Reload and keeps what was typed; delete, withdraw,
// cancel and amend are asked on the page with the reason at its field; the print says it is working and a failure is said on the page.
const METHODS = ['REMAINING_BUDGET', 'CPI', 'BOTTOM_UP', 'COMMITTED_PLUS', 'MANUAL'];
const back = (t) => ({ testid: 'fc-missing', title: t('cx.missing'), body: t('cx.missingBody'), to: '/finance/cost-forecasts', back: t('fc.back') });
const blank = (v) => String(v ?? '').trim() === '';

function LineEditor({ x, l, t, onDone }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const { head, back: refocusBack } = useOpened();
  const [f, setF] = useState({ method: l.method, accrued: String(l.accrued ?? 0), remainingQty: l.remainingQty ?? '', rate: l.rate ?? '', manual: l.manual ?? '', notes: l.notes ?? '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const close = () => { onDone(false); refocusBack(); };
  const labels = { method: t('fc.method'), accrued: t('fc.accrued'), remainingQty: t('fc.remainingQty'), rate: t('fc.rate'), manual: t('fc.manual'), notes: f.method === 'MANUAL' ? t('fc.justification') : t('fc.notes') };
  // checked as the server checks it: amounts in rupees not below nil, a manual estimate with its justification, notes up to 1000 characters
  const save = async (e) => {
    e.preventDefault(); const money2 = (v) => !blank(v) && !RUPEES.test(String(v).trim());
    if (!check(setError, { accrued: money2(f.accrued) && t('cx.v.amount'), remainingQty: f.method === 'BOTTOM_UP' && !blank(f.remainingQty) && !DECIMAL.test(String(f.remainingQty).trim()) && t('cx.v.qty'), rate: f.method === 'BOTTOM_UP' && money2(f.rate) && t('cx.v.amount'), manual: f.method === 'MANUAL' && (blank(f.manual) ? t('cx.v.manual') : money2(f.manual) && t('cx.v.amount')), notes: f.method === 'MANUAL' && blank(f.notes) ? t('cx.v.justify') : String(f.notes).length > 1000 && t('cx.v.notes') }, summary(tf))) return;
    const r = await run(() => fc.line(x.id, l.id, { method: f.method, accrued: Number(f.accrued || 0), ...(f.method === 'BOTTOM_UP' ? { remainingQty: blank(f.remainingQty) ? null : Number(f.remainingQty), rate: blank(f.rate) ? null : Number(f.rate) } : {}), ...(f.method === 'MANUAL' ? { manual: Number(f.manual) } : {}), notes: String(f.notes).trim() || null }), t('fc.lineSaved'));
    if (r) onDone(true);
  };
  return (<form className="mdm-panel gl-ask" onSubmit={save} noValidate aria-labelledby={`fc-line-h-${l.id}`} data-testid="fc-line-edit">
    <h3 id={`fc-line-h-${l.id}`} tabIndex={-1} ref={head}>{t('fc.changeMethod')} · {l.label}</h3>
    <FormErrors error={error} labels={labels} testid="fc-line-errors" />
    <div className="form-grid">
      <Field label={t('fc.method')} name="method" error={error}><select name="method" value={f.method} onChange={set('method')} data-testid="fc-line-method">{METHODS.map((m) => <option key={m} value={m}>{t(`fc.m.${m}`)}</option>)}</select></Field>
      <Field label={t('fc.accrued')} name="accrued" error={error} hint={t('cx.u.rupees')}><input name="accrued" inputMode="decimal" value={f.accrued} onChange={set('accrued')} data-testid="fc-line-accrued" /></Field>
      {f.method === 'BOTTOM_UP' && <><Field label={t('fc.remainingQty')} name="remainingQty" error={error} hint={t('cx.u.qty', { unit: l.unit ?? '' })}><input name="remainingQty" inputMode="decimal" value={f.remainingQty} onChange={set('remainingQty')} placeholder={String(Math.max(0, (l.budgetQty ?? 0) - (l.actualQty ?? 0)))} /></Field><Field label={t('fc.rate')} name="rate" error={error} hint={t('cx.u.rate')}><input name="rate" inputMode="decimal" value={f.rate} onChange={set('rate')} placeholder={t('fc.rateHint')} /></Field></>}
      {f.method === 'MANUAL' && <Field label={t('fc.manual')} name="manual" error={error} hint={t('cx.u.rupees')}><input name="manual" inputMode="decimal" value={f.manual} onChange={set('manual')} data-testid="fc-line-manual" /></Field>}
      <Field label={labels.notes} name="notes" error={error}><input name="notes" value={f.notes} onChange={set('notes')} maxLength={1000} data-testid="fc-line-notes" /></Field></div>
    <div className="ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="fc-line-save">{t('fc.saveLine')}</button><button type="button" className="btn" onClick={close} data-testid="fc-line-close">{tf('masters.notNow')}</button></div></form>);
}
/** The header: what is typed stays in the form through a Reload (the newer version is sent with it) and after a save (it is what was saved). */
function Header({ x, t, onSaved, onReload }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner();
  const [h, setH] = useState({ pendingVarCost: String(x.pendingVarCost ?? 0), pendingVarNote: x.pendingVarNote ?? '', confidence: x.confidence, commentary: x.commentary ?? '' }); const set = (k) => (e) => setH({ ...h, [k]: e.target.value });
  const labels = { pendingVarCost: t('fc.pendingVar'), pendingVarNote: t('fc.pendingVarNote'), confidence: t('fc.confidence'), commentary: t('fc.commentary') };
  const save = async (e) => {
    e.preventDefault();
    if (!check(setError, { pendingVarCost: !blank(h.pendingVarCost) && !RUPEES.test(h.pendingVarCost.trim()) && t('cx.v.amount'), pendingVarNote: (h.pendingVarNote.length > 500 && t('cx.v.note500')) || (RUPEES.test(h.pendingVarCost.trim()) && Number(h.pendingVarCost) > 0 && !h.pendingVarNote.trim() && t('cx.v.varNote')), commentary: h.commentary.length > 2000 && t('cx.v.note2000') }, summary(tf))) return;
    const r = await run(() => fc.update(x.id, { pendingVarCost: Number(h.pendingVarCost || 0), pendingVarNote: h.pendingVarNote.trim() || null, confidence: h.confidence, commentary: h.commentary.trim() || null, version: x.version }), t('fc.saved')); if (r) onSaved();
  };
  // a newer version: Reload brings it, the values typed stay in the form to be sent again
  const reload = error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); onReload(); }} data-testid="fc-reload">{t('cx.reload')}</button> : null;
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="fc-header-h" data-testid="fc-header"><h2 id="fc-header-h">{t('fc.header')}</h2>
    <FormErrors error={error} labels={labels} testid="fc-header-errors" action={reload} />
    <div className="form-grid">
      <Field label={t('fc.pendingVar')} name="pendingVarCost" error={error} hint={t('cx.u.rupees')}><input name="pendingVarCost" inputMode="decimal" value={h.pendingVarCost} onChange={set('pendingVarCost')} data-testid="fc-pending" /></Field>
      <Field label={t('fc.pendingVarNote')} name="pendingVarNote" error={error}><input name="pendingVarNote" value={h.pendingVarNote} onChange={set('pendingVarNote')} maxLength={500} data-testid="fc-pending-note" /></Field>
      <Field label={t('fc.confidence')} name="confidence" error={error}><select name="confidence" value={h.confidence} onChange={set('confidence')} data-testid="fc-confidence">{['HIGH', 'MEDIUM', 'LOW'].map((k) => <option key={k} value={k}>{t(`fc.c.${k}`)}</option>)}</select></Field>
      <Field label={t('fc.commentary')} name="commentary" error={error}><textarea name="commentary" value={h.commentary} onChange={set('commentary')} rows={2} maxLength={2000} data-testid="fc-commentary" /></Field></div>
    <div className="ff-actionbar"><button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined} data-testid="fc-header-save">{t('fc.saveHeader')}</button></div></form>);
}
function Forecast({ id }) {
  const t = useT('fc'); const q = useQuery({ queryKey: ['gl', 'fc', id], queryFn: () => fc.get(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [edit, setEdit] = useState(null); const [mode, setMode] = useState(null); const [sent, setSent] = useState(null); usePageTitle(t('fc.title'));
  const dl = useDownload();
  const g = guardOf(q, t('fc.title'), 'fin.forecast.view', back(t)); if (g) return <section aria-labelledby="fc-h" className="fin-masters fin-view">{g}</section>; const x = q.data; const c = x.can;
  const ask = (m) => { setError(null); setSent(null); setMode(m); };
  return (
    <section aria-labelledby="fc-h" data-testid="fc-forecast" data-status={x.status} className="fin-masters fin-view">
      <PageHeader id="fc-h" title={`${x.docNo} · ${x.project}`} subtitle={`${t('fc.month')} ${x.period} · v${x.versionNo}`} meta={<StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`fc.st.${x.status}`)} />} />
      <p><Link to={`/finance/cost-forecasts?period=${x.period}`}>{t('fc.back')}</Link></p>
      {!mode && <FormErrors error={error} testid="fc-errors" />}{(note ?? sent) && <p className="mdm-banner" role="status" data-testid="fc-note">{note ?? sent}</p>}
      <KpiRow label={t('fc.title')}><KpiTile label={t('fc.eac')} value={money(x.eac)} amount={x.eac} kind="money" valueTestid="fc-eac" /><KpiTile label={t('fc.vac')} value={money(x.vac)} amount={x.vac} kind="money" /><KpiTile label={t('fc.budget')} value={money(x.budget)} amount={x.budget} kind="money" /><KpiTile label={t('fc.confidence')} value={t(`fc.c.${x.confidence}`)} /></KpiRow>
      {x.lossMaking && <p className="mdm-banner" role="status">{t('fc.lossMaking', { revenue: money(x.contractRevenue) })}</p>}
      <div className="mdm-panel"><Rows rows={[[t('fc.actual'), money(x.actual)], [t('fc.accrued'), money(x.accrued)], [t('fc.committed'), money(x.committed)], [t('fc.etc'), money(x.etc)], [t('fc.linesEac'), money(x.linesEac)], [t('fc.risk'), money(x.riskAllowance)], [t('fc.pendingVar'), x.pendingVarCost ? `${money(x.pendingVarCost)} · ${x.pendingVarNote ?? ''}` : null], [t('fc.contractRevenue'), x.contractRevenue ? money(x.contractRevenue) : null], [t('fc.commentary'), x.commentary]]} /></div>
      {x.bridge?.items?.length > 0 && <div className="mdm-panel" data-testid="fc-bridge"><Chart type="bar" data={{ categories: x.bridge.items.slice(0, 8).map((b) => b.label.slice(0, 24)), series: [{ name: t('fc.change'), values: x.bridge.items.slice(0, 8).map((b) => Math.round(b.change)) }], unit: '₹' }} title={t('fc.bridgeTitle', { from: money(x.bridge.from), to: money(x.bridge.to) })} exportName={`eac-bridge-${x.docNo}`} tableSwitch />
        <ul className="lp-list gst-log">{x.bridge.items.map((b, i) => <li key={i} className="gst-card-head"><span>{b.label}{b.why ? <span className="muted small"> · {b.why}</span> : null}</span><span className="num">{b.change > 0 ? '+' : ''}{money(b.change)}</span></li>)}</ul></div>}
      <h2>{t('fc.lines')}</h2>
      <ul className="lp-list" aria-label={t('fc.lines')}>{x.lines.map((l) => <li key={l.id} className="mdm-panel gst-card" data-testid="fc-line">
        <span className="gst-card-head"><strong>{l.label}</strong><span className="num">{t('fc.eac')} {money(l.eac)}</span></span>
        <span className="muted small">{t('fc.budget')} {money(l.budget)} · {t('fc.actual')} {money(l.actual)} · {t('fc.committed')} {money(l.committed)} · {t('fc.etc')} {money(l.etc)} ({t(`fc.m.${l.method}`)}) · {t('fc.vac')} {money(l.vac)}</span>
        {l.methodNote && <span className="muted small">{l.methodNote}{l.notes ? ` · ${l.notes}` : ''}</span>}
        {c.recompute && edit !== l.id && <div className="actions-row"><button type="button" className="btn" aria-label={`${t('fc.changeMethod')}: ${l.label}`} onClick={() => { setSent(null); setEdit(l.id); }} data-testid="fc-line-open">{t('fc.changeMethod')}</button></div>}
        {edit === l.id && <LineEditor x={x} l={l} t={t} onDone={(saved) => { setEdit(null); if (saved) { setSent(t('fc.lineSaved')); q.refetch(); } }} />}</li>)}</ul>
      {c.recompute && <><Header x={x} t={t} onSaved={() => { setSent(t('fc.saved')); q.refetch(); }} onReload={() => q.refetch()} />
        <div className="actions-row"><button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => fc.act(x.id, 'refresh'), t('fc.refreshed')).then((r) => r && q.refetch())} data-testid="fc-refresh">{t('fc.refresh')}</button></div></>}
      <Decide x={x} run={run} busy={busy} t={t} p="fc" testid="fc-decide" />
      {!mode && <div className="actions-row ff-actionbar">
        {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => fc.act(x.id, 'submit'), t('fc.sent'))} data-testid="fc-submit">{t('fc.submit')}</button>}
        {c.delete && <button type="button" className="btn" disabled={busy} onClick={() => ask('delete')} data-testid="fc-delete">{t('fc.delete')}</button>}
        {c.withdraw && <button type="button" className="btn" disabled={busy} onClick={() => ask('withdraw')} data-testid="fc-withdraw">{t('fc.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn" disabled={busy} onClick={() => ask('cancel')} data-testid="fc-cancel">{t('fc.cancel')}</button>}
        {c.amend && <button type="button" className="btn" disabled={busy} onClick={() => ask('amend')} data-testid="fc-amend">{t('fc.amend')}</button>}
        <DownloadButton dl={dl} path={`/cost-forecasts/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('fc.print')} testid="fc-print" />
      </div>}
      <DownloadError dl={dl} testid="fc-file-error" />
      {mode === 'delete' && <AskPanel title={`${t('fc.delete')} · ${x.docNo}`} question={t('fc.confirmDelete')} confirm={t('fc.delete')} busy={busy} serverError={error} onClose={() => setMode(null)} onConfirm={() => run(() => fc.remove(x.id), t('fc.deleted')).then((r) => r && navigateTo(`/finance/cost-forecasts?period=${x.period}`))} testid="fc-ask" />}
      {mode && mode !== 'delete' && <AskPanel title={`${t(`fc.${mode}`)} · ${x.docNo}`} question={t(`cx.q.${mode}`)} needReason reasonLabel={t('fc.reason')} reasonError={t('cx.v.reason')} confirm={t(`fc.${mode}`)} busy={busy} serverError={error} onClose={() => setMode(null)} onConfirm={({ reason }) => run(() => fc.act(x.id, mode, { reason }), t(`fc.${mode}Done`)).then((r) => { if (!r) return; setMode(null); if (mode === 'amend') navigateTo(`/finance/cost-forecasts?id=${r.id}`); else q.refetch(); })} testid="fc-ask" />}
      {x.history?.approvals?.length > 0 && <div className="mdm-panel"><h2>{t('fc.history')}</h2><ul className="lp-list gst-log">{x.history.approvals.map((hh, i) => <li key={i}>{String(hh.at).slice(0, 16).replace('T', ' ')} · {hh.event}{hh.step_code ? ` (${hh.step_code})` : ''} · {hh.actor}{hh.comment ? ` · ${hh.comment}` : ''}</li>)}</ul></div>}
    </section>
  );
}
export function ForecastWorkbenchPage() {
  const t = useT('fc'); usePageTitle(t('fc.title')); const sp = useSearch(); const session = useSession(); const id = Number(sp.get('id')) || null; const { error, note, busy, run } = useGlRunner();
  const m = useKept(sp, 'period', lastMonth, monthOk); const period = m.value;
  const q = useQuery({ queryKey: ['gl', 'fc-cand', period], queryFn: () => fc.candidates({ period }), retry: false, enabled: !id });
  if (id) return <Forecast key={id} id={id} />;
  const g = guardOf(q, t('fc.title'), 'fin.forecast.view'); const rows = q.data ?? []; const writer = can(session.data, 'fin.forecast.create');
  return (<section aria-labelledby="fcw-h" data-testid="fc-page" className="fin-masters fin-view"><PageHeader id="fcw-h" title={t('fc.title')} subtitle={t('fc.intro')} meta={<Link to="/finance/forecast-reports">{t('fr.title')}</Link>} />
    <FormErrors error={error} testid="fc-errors" />{note && <p className="mdm-banner" role="status" data-testid="fc-note">{note}</p>}
    <div className="form-grid"><Field label={t('fc.month')} name="period" error={m.valid ? null : { fields: { period: t('cx.v.month') } }}><input name="period" type="month" value={m.typed} max={istToday().slice(0, 7)} onChange={(e) => m.setTyped(e.target.value)} data-testid="fc-period" /></Field></div>
    <p className="muted small" data-testid="fc-scope">{t('cx.scope', { period })}{writer ? '' : ` ${t('cx.readOnly')}`}</p>
    {g ?? (rows.length === 0 ? <EmptyState compact title={t('fc.noProjects')} message={t('fc.noProjectsBody')} /> : <ul className="lp-list" aria-label={t('cx.projects', { period })}>{rows.map((p) => <li key={p.projectId} className="mdm-panel gst-card"><div className="gst-card-head">
      <strong>{p.project}</strong>{p.forecastId ? <Link className="btn" to={`/finance/cost-forecasts?id=${p.forecastId}`}>{p.docNo} v{p.versionNo} · {t(`fc.st.${p.status}`)}</Link> : writer ? <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} aria-label={`${t('fc.new')}: ${p.project}`} onClick={() => run(() => fc.create({ projectId: p.projectId, period }), t('fc.created')).then((r) => r && navigateTo(`/finance/cost-forecasts?id=${r.id}`))} data-testid="fc-new">{t('fc.new')}</button> : <span className="muted">{t('fc.none')}</span>}</div></li>)}</ul>)}
  </section>);
}

// P671: the reports carry fin-masters (44 px targets); the tab, the project of the trend and the month of the variance are kept in the address and the month is
// checked (one after this one is said at its field, the last good one stays shown); each says its scope; the tabs follow the keyboard.
function Trend() {
  const t = useT('fc'); const sp = useSearch(); const cq = useQuery({ queryKey: ['gl', 'fc-cand-all'], queryFn: () => fc.candidates({ period: lastMonth() }), retry: false });
  const [projectId, setProjectRaw] = useState(/^[1-9]\d*$/.test(sp.get('project') ?? '') ? sp.get('project') : ''); const setProjectId = (v) => { setProjectRaw(v); keepInAddress({ project: v }); };
  const q = useQuery({ queryKey: ['gl', 'fc-trend', projectId], queryFn: () => fc.trend({ projectId }), retry: false, enabled: Boolean(projectId) }); const x = q.data;
  return (<div data-testid="fr-trend"><div className="form-grid"><Field label={t('fr.project')} name="project" error={null}><select name="project" value={projectId} onChange={(e) => setProjectId(e.target.value)} data-testid="fr-project"><option value="">{t('fr.choose')}</option>{(cq.data ?? []).map((p) => <option key={p.projectId} value={p.projectId}>{p.project}</option>)}</select></Field></div>
    {!projectId ? <EmptyState compact title={t('fr.choose')} message={t('fr.chooseBody')} /> : guardOf(q, t('fr.trend'), 'fin.forecast.view') ?? (x.rows.length === 0 ? <EmptyState compact title={t('fr.noApproved')} message={t('fr.noApprovedBody')} /> : <>
      <p className="muted small" data-testid="fr-trend-scope">{t('rx.trendScope', { n: x.rows.length })}</p>
      <div className="mdm-panel"><Chart type="line" data={{ categories: x.rows.map((r) => r.period), series: [{ name: t('fc.eac'), values: x.rows.map((r) => Math.round(r.eac)) }, { name: t('fc.budget'), values: x.rows.map((r) => Math.round(r.budget)) }, ...(x.contractRevenue ? [{ name: t('fc.contractRevenue'), values: x.rows.map(() => Math.round(x.contractRevenue)) }] : [])], unit: '₹' }} title={t('fr.trendTitle')} exportName="eac-trend" tableSwitch /></div>
      <ul className="lp-list" aria-label={t('fr.trend')}>{x.rows.map((r) => <li key={r.id} className="mdm-panel gst-card"><Link to={`/finance/cost-forecasts?id=${r.id}`} className="fin-row"><strong>{r.period} v{r.versionNo}</strong><span className="muted small">{t('fc.eac')} {money(r.eac)} · {t('fc.vac')} {money(r.vac)} · {t(`fc.c.${r.confidence}`)}</span></Link></li>)}</ul></>)}
  </div>);
}
function Variance() {
  const t = useT('fc'); const sp = useSearch(); const m = useKept(sp, 'period', lastMonth, monthOk); const period = m.value;
  const q = useQuery({ queryKey: ['gl', 'fc-var', period], queryFn: () => fc.variance({ period }), retry: false }); const g = guardOf(q, t('fr.variance'), 'fin.forecast.view'); const x = q.data;
  return (<div data-testid="fr-variance"><div className="form-grid"><Field label={t('fc.month')} name="period" error={m.valid ? null : { fields: { period: t('cx.v.month') } }}><input name="period" type="month" value={m.typed} max={istToday().slice(0, 7)} onChange={(e) => m.setTyped(e.target.value)} data-testid="fr-period" /></Field></div>
    {g ?? (x.rows.length === 0 ? <EmptyState compact title={t('fr.noApproved')} message={t('fr.noApprovedBody')} /> : <>
      <p className="muted small" data-testid="fr-scope">{t('rx.varianceScope', { period, n: x.rows.length })}</p>
      <KpiRow label={t('fr.variance')}><KpiTile label={t('fc.budget')} value={money(x.totals.budget)} amount={x.totals.budget} kind="money" /><KpiTile label={t('fc.eac')} value={money(x.totals.eac)} amount={x.totals.eac} kind="money" /><KpiTile label={t('fc.vac')} value={money(x.totals.vac)} amount={x.totals.vac} kind="money" valueTestid="fr-vac" /></KpiRow>
      <div className="mdm-panel"><Chart type="bar" data={{ categories: x.rows.map((r) => r.project.split(' ')[0]), series: [{ name: t('fc.vac'), values: x.rows.map((r) => Math.round(r.vac)) }], unit: '₹' }} title={t('fr.varianceTitle')} exportName={`forecast-variance-${period}`} tableSwitch /></div>
      <ul className="lp-list" aria-label={t('fr.variance')}>{x.rows.map((r) => <li key={r.id} className="mdm-panel gst-card"><Link to={`/finance/cost-forecasts?id=${r.id}`} className="fin-row"><strong>{r.project}{r.lossMaking ? ` · ${t('fr.loss')}` : ''}</strong><span className="muted small">{r.period} · {t('fc.budget')} {money(r.budget)} · {t('fc.eac')} {money(r.eac)} · {t('fc.vac')} {money(r.vac)} ({pct(r.vacPct)})</span></Link></li>)}</ul></>)}
  </div>);
}
export function ForecastReportsPage() {
  const t = useT('fc'); usePageTitle(t('fr.title')); const sp = useSearch(); const session = useSession();
  const [tab, setTabRaw] = useState(sp.get('tab') === 'trend' ? 'trend' : 'variance');
  // each tab keeps its own value in the address: the next one starts from its default
  const setTab = (k) => { setTabRaw(k); keepInAddress({ tab: k === 'variance' ? '' : k, period: '', project: '' }); };
  return (<section aria-labelledby="fr-h" data-testid="fr-page" className="fin-masters fin-view"><PageHeader id="fr-h" title={t('fr.title')} subtitle={t('fr.intro')} meta={can(session.data, 'fin.forecast.view') ? <Link to="/finance/cost-forecasts">{t('fc.title')}</Link> : null} />
    <Tabs tabs={[['variance', t('fr.variance')], ['trend', t('fr.trend')]]} tab={tab} setTab={setTab} label={t('fr.title')} prefix="fr-tab" />
    <div role="tabpanel" id="fr-tab-panel" aria-labelledby={`fr-tab-${tab}`}>{tab === 'variance' ? <Variance /> : <Trend />}</div></section>);
}
