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
import { JN_TONE, money, pa } from './api.js';
import { AskPanel, DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';
import { DECIMAL, Decide, ID, Rows, Tabs, can, dateOk, fyStartOf, guardOf, istToday, lastMonth, monthOk, summary, useKept } from './pageParts.jsx';

// Part 23.10: revenue recognition of a project for a month (choose, preview with the calculation and the journal, send for approval; the record with its
// approval, amendment and print) and the project accounts (project trial balance, WIP and unbilled revenue, the overhead allocated).
// P668–P669: the sections carry fin-masters (44 px targets); the tab, the month, the project and the dates are kept in the address and checked (a month or a
// date after now, a range that ends before it starts is said at its field, the last good one stays shown); a missing recognition says so with the way back;
// the run checks the project and the survey before the preview; the decision, delete, withdraw, cancel, amend and the posting of the overheads are asked on
// the page with the reason at its field; Recompute that meets a newer version offers Reload; the print and the exports say they are working, a failure is
// said on the page, and Export is offered only with its grant and covers every row.
const pct = (v) => `${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })} %`;
const back = (t) => ({ testid: 'rr-missing', title: t('px.missing'), body: t('px.missingBody'), to: '/finance/revenue-recognition', back: t('rr.back') });

/** The figures of a recognition (preview or record), the trace of each input and the journal. */
function Figures({ x, t }) {
  return (<>
    <KpiRow label={t('rr.figures')}><KpiTile label={t('rr.poc')} value={pct(x.pocPct)} valueTestid="rr-poc" /><KpiTile label={t('rr.thisMonth')} value={money(x.recognisedPeriod)} amount={x.recognisedPeriod} kind="money" valueTestid="rr-period" /><KpiTile label={x.unbilled ? t('rr.unbilled') : t('rr.excess')} value={money(x.unbilled || x.excess)} amount={x.unbilled || x.excess} kind="money" /><KpiTile label={t('rr.provision')} value={money(x.lossProvision)} amount={x.lossProvision} kind="money" /></KpiRow>
    <div className="mdm-panel"><Rows rows={[[t('rr.method'), x.methodLabel], [t('rr.costToDate'), money(x.costToDate)], [t('rr.eac'), x.eac ? `${money(x.eac)} (${x.eacRef ?? x.eacSource})` : null], [t('rr.output'), x.output ? money(x.output) : null], [t('rr.contractRevenue'), money(x.contractRevenue)], [t('rr.recognisedCum'), money(x.recognisedCum)], [t('rr.recognisedPrev'), money(x.recognisedPrev)], [t('rr.billed'), money(x.billed)], [t('rr.expectedLoss'), x.expectedLoss ? money(x.expectedLoss) : null]]} /></div>
    {x.trace && Object.keys(x.trace).length > 0 && <details className="mdm-panel"><summary className="gst-card-head">{t('rr.howWorked')}</summary><Rows rows={Object.entries(x.trace).map(([k, v]) => [t(`rr.tr.${k}`), v])} /></details>}
    {x.journal?.length > 0 && <div className="mdm-panel" data-testid="rr-journal"><h2>{x.journalId ? t('rr.journalPosted') : t('rr.journalProjected')}</h2><ul className="lp-list gst-log">{x.journal.map((l, i) => <li key={i} className="gst-card-head"><span>{l.code} {l.name ?? ''}</span><span className="num">{l.debit ? `Dr ${money(l.debit)}` : `Cr ${money(l.credit)}`}</span></li>)}</ul></div>}
  </>);
}
function Record({ id }) {
  const t = useT('pa'); const q = useQuery({ queryKey: ['gl', 'rr', id], queryFn: () => pa.get(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [mode, setMode] = useState(null); usePageTitle(t('rr.title'));
  const dl = useDownload();
  const g = guardOf(q, t('rr.title'), 'fin.revenue_recognition.view', back(t)); if (g) return <section aria-labelledby="rr-h" className="fin-masters fin-view">{g}</section>; const x = q.data; const c = x.can;
  const ask = (m) => { setError(null); setMode(m); };
  const act = (a, msg, body) => run(() => pa.act(x.id, a, body), t(msg)).then((r) => { if (!r) return; setMode(null); if (a === 'amend') navigateTo(`/finance/revenue-recognition?id=${r.id}`); });
  const reload = error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); q.refetch(); }} data-testid="rr-reload">{t('px.reload')}</button> : null;
  return (
    <section aria-labelledby="rr-h" data-testid="rr-record" className="fin-masters fin-view">
      <PageHeader id="rr-h" title={`${x.docNo} · ${x.project}`} subtitle={`${t('rr.month')} ${x.period}`} meta={<StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`rr.st.${x.status}`)} />} />
      <p><Link to="/finance/revenue-recognition?tab=list">{t('rr.back')}</Link></p>
      {!mode && <FormErrors error={error} testid="rr-errors" action={reload} />}{note && <p className="mdm-banner" role="status" data-testid="rr-note">{note}</p>}
      <Figures x={x} t={t} />
      <Decide x={x} run={run} busy={busy} t={t} p="rr" testid="rr-decide" approveTestid="rr-approve" />
      {!mode && <div className="actions-row ff-actionbar">
        {c.recompute && <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pa.update(x.id, { version: x.version }), t('rr.recomputed')).then((r) => r && q.refetch())} data-testid="rr-recompute">{t('rr.recompute')}</button>}
        {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pa.act(x.id, 'submit'), t('rr.sent'))} data-testid="rr-submit">{t('rr.submit')}</button>}
        {c.delete && <button type="button" className="btn" disabled={busy} onClick={() => ask('delete')} data-testid="rr-delete">{t('rr.delete')}</button>}
        {c.withdraw && <button type="button" className="btn" disabled={busy} onClick={() => ask('withdraw')} data-testid="rr-withdraw">{t('rr.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn" disabled={busy} onClick={() => ask('cancel')} data-testid="rr-cancel">{t('rr.cancel')}</button>}
        {c.amend && <button type="button" className="btn" disabled={busy} onClick={() => ask('amend')} data-testid="rr-amend">{t('rr.amend')}</button>}
        <DownloadButton dl={dl} path={`/revenue-recognition/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('rr.print')} testid="rr-print" />
      </div>}
      <DownloadError dl={dl} testid="rr-file-error" />
      {mode === 'delete' && <AskPanel title={`${t('rr.delete')} · ${x.docNo}`} question={t('rr.confirmDelete')} confirm={t('rr.delete')} busy={busy} serverError={error} onClose={() => setMode(null)} onConfirm={() => run(() => pa.remove(x.id), t('rr.deleted')).then((r) => r && navigateTo('/finance/revenue-recognition?tab=list'))} testid="rr-ask" />}
      {mode && mode !== 'delete' && <AskPanel title={`${t(`rr.${mode}`)} · ${x.docNo}`} question={t(`px.q.${mode}`)} needReason reasonLabel={t('rr.reason')} reasonError={t('px.v.reason')} confirm={t(`rr.${mode}`)} busy={busy} serverError={error} onClose={() => setMode(null)} onConfirm={({ reason }) => act(mode, `rr.${mode}Done`, { reason })} testid="rr-ask" />}
      {x.history?.approvals?.length > 0 && <div className="mdm-panel"><h2>{t('rr.history')}</h2><ul className="lp-list gst-log">{x.history.approvals.map((h, i) => <li key={i}>{String(h.at).slice(0, 16).replace('T', ' ')} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}{h.comment ? ` · ${h.comment}` : ''}</li>)}</ul></div>}
    </section>
  );
}
const MONTHISH = (v) => /^\d{4}-\d{2}$/.test(v ?? '');
const monthField = (m, t) => (m.valid ? null : { fields: { [m.name]: t('px.v.month') } });
/** The run of a month: 1 choose the project, 2 preview, 3 save and send. */
function Run() {
  const t = useT('pa'); const tf = useT('fin'); const session = useSession(); const sp = useSearch(); const m = { ...useKept(sp, 'period', lastMonth, monthOk), name: 'period' }; const period = m.value;
  const [step, setStep] = useState('choose'); const [f, setF] = useState({ projectId: '', method: 'COST_TO_COST', surveyPct: '', surveyNote: '' }); const { error, setError, note, busy, run } = useGlRunner();
  const cq = useQuery({ queryKey: ['gl', 'rr-cand', period], queryFn: () => pa.candidates({ period }), retry: false }); const [pv, setPv] = useState(null);
  const body = () => ({ projectId: Number(f.projectId), period, method: f.method, ...(f.method === 'OUTPUT' && f.surveyPct.trim() !== '' ? { surveyPct: Number(f.surveyPct), surveyNote: f.surveyNote.trim() || null } : {}) });
  const labels = { projectId: t('pa.project'), period: t('rr.month'), surveyPct: t('rr.surveyPct'), surveyNote: t('rr.surveyNote') };
  // checked as the server checks it: a month not after this one, a project chosen, a survey of 0 to 100 % with its note up to 500 characters
  const preview = async () => {
    const s = f.surveyPct.trim();
    if (!check(setError, { period: !m.valid && t('px.v.month'), projectId: !f.projectId && t('px.v.project'), surveyPct: f.method === 'OUTPUT' && s !== '' && !(DECIMAL.test(s) && Number(s) <= 100) && t('px.v.survey'), surveyNote: f.surveyNote.length > 500 && t('px.v.note') }, summary(tf))) return;
    const r = await run(() => pa.preview(body())); if (r) { setPv(r); setStep('preview'); }
  };
  const save = async (send) => { const r = await run(async () => { const x = await pa.create(body()); if (send) await pa.act(x.id, 'submit'); return x; }, send ? t('rr.sent') : t('rr.saved')); if (r) navigateTo(`/finance/revenue-recognition?id=${r.id}`); };
  const g = guardOf(cq, t('rr.title'), 'fin.revenue_recognition.view'); const rows = cq.data ?? []; const writer = can(session.data, 'fin.revenue_recognition.create');
  return (
    <div data-testid="rr-run">
      <Tabs tabs={[['choose', `1 · ${t('rr.choose')}`], ['preview', `2 · ${t('rr.preview')}`]]} tab={step} setTab={(k) => (k === 'choose' || pv) && setStep(k)} label={t('rr.run')} prefix="rr-step" />
      <div role="tabpanel" id="rr-step-panel" aria-labelledby={`rr-step-${step}`}>
        <FormErrors error={error} labels={labels} testid="rr-run-errors" />{note && <p className="mdm-banner" role="status" data-testid="rr-note">{note}</p>}
        {step === 'choose' && <form onSubmit={(e) => { e.preventDefault(); preview(); }} noValidate>
          <div className="form-grid"><Field label={t('rr.month')} name="period" error={error?.fields?.period ? error : monthField(m, t)}><input name="period" type="month" value={m.typed} max={istToday().slice(0, 7)} onChange={(e) => { m.setTyped(e.target.value); setPv(null); setF({ ...f, projectId: '' }); }} data-testid="rr-period-input" /></Field>
            <Field label={t('rr.method')} name="method" error={error}><select name="method" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} data-testid="rr-method"><option value="COST_TO_COST">{t('rr.m.COST_TO_COST')}</option><option value="OUTPUT">{t('rr.m.OUTPUT')}</option></select></Field>
            {f.method === 'OUTPUT' && <><Field label={t('rr.surveyPct')} name="surveyPct" error={error} hint={t('px.u.survey')}><input name="surveyPct" inputMode="decimal" value={f.surveyPct} onChange={(e) => setF({ ...f, surveyPct: e.target.value })} placeholder={t('rr.surveyHint')} data-testid="rr-survey" /></Field><Field label={t('rr.surveyNote')} name="surveyNote" error={error}><input name="surveyNote" value={f.surveyNote} onChange={(e) => setF({ ...f, surveyNote: e.target.value })} maxLength={500} /></Field></>}</div>
          {g ?? (rows.length === 0 ? <EmptyState compact title={t('rr.noProjects')} message={t('rr.noProjectsBody')} /> : <fieldset id="projectId" tabIndex={-1} className="rr-projects"><legend>{t('rr.projects')}</legend><ul className="lp-list">{rows.map((p) => <li key={p.projectId} className="mdm-panel gst-card"><div className="gst-card-head">
            <label className="check"><input type="radio" name="rr-project" checked={String(f.projectId) === String(p.projectId)} onChange={() => setF({ ...f, projectId: p.projectId })} disabled={Boolean(p.recognitionId)} /> {p.project}</label>
            {p.recognitionId ? <Link to={`/finance/revenue-recognition?id=${p.recognitionId}`}>{p.docNo} · {t(`rr.st.${p.status}`)}</Link> : <span className="muted">{t('rr.notYet')}</span>}</div></li>)}</ul>
            {error?.fields?.projectId && <p className="field-error" id="projectId-error">{error.fields.projectId}</p>}</fieldset>)}
          <div className="ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="rr-preview">{t('rr.previewGo')}</button></div>
        </form>}
        {step === 'preview' && pv && <>
          <h2>{pv.project} · {period}</h2><Figures x={pv} t={t} />
          {writer && <div className="ff-actionbar"><button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => save(false)} data-testid="rr-save">{t('rr.saveDraft')}</button><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => save(true)} data-testid="rr-send">{t('rr.saveSend')}</button></div>}
        </>}
      </div>
    </div>
  );
}
function List() {
  const t = useT('pa'); const session = useSession(); const sp = useSearch(); const [month, setMonthRaw] = useState(MONTHISH(sp.get('month')) ? sp.get('month') : '');
  const ok = month === '' || monthOk(month); const shown = ok ? month : '';
  const setMonth = (v) => { setMonthRaw(v); if (v === '' || monthOk(v)) keepInAddress({ month: v }); };
  const q = useQuery({ queryKey: ['gl', 'rr-list', shown], queryFn: () => pa.list({ pageSize: 50, ...(shown ? { 'filter[period]': shown } : {}) }), retry: false }); const dl = useDownload();
  const g = guardOf(q, t('rr.title'), 'fin.revenue_recognition.view'); const rows = q.data?.data ?? []; const total = q.data?.total ?? rows.length;
  return (<div data-testid="rr-list"><div className="form-grid"><Field label={t('rr.month')} name="month" error={ok ? null : { fields: { month: t('px.v.month') } }} hint={t('px.u.allMonths')}><input name="month" type="month" value={month} max={istToday().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} data-testid="rr-list-month" /></Field></div>
    {g ?? (rows.length === 0 ? <EmptyState compact title={t('rr.none')} message={t('rr.noneBody')} /> : <>
      <p className="muted small" role="status" data-testid="rr-list-count">{t('px.count', { n: rows.length, total })}</p>
      <ul className="lp-list" aria-label={t('rr.records')}>{rows.map((x) => <li key={x.id} className="mdm-panel gst-card"><Link to={`/finance/revenue-recognition?id=${x.id}`} className="gst-figures">
        <span className="gst-card-head"><strong>{x.docNo} · {x.project}</strong><StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`rr.st.${x.status}`)} /></span>
        <span className="muted small">{x.period} · {x.methodLabel} · {t('rr.poc')} {pct(x.pocPct)} · {t('rr.thisMonth')} {money(x.recognisedPeriod)}{x.unbilled ? ` · ${t('rr.unbilled')} ${money(x.unbilled)}` : ''}{x.excess ? ` · ${t('rr.excess')} ${money(x.excess)}` : ''}</span></Link></li>)}</ul></>)}
    {can(session.data, 'fin.revenue_recognition.export') && <div className="actions-row"><DownloadButton dl={dl} path={`/revenue-recognition/export${shown ? `?filter[period]=${shown}` : ''}`} name={`revenue-recognition${shown ? `-${shown}` : ''}.csv`} label={t('rr.export')} testid="rr-export" /></div>}
    <DownloadError dl={dl} testid="rr-file-error" /></div>);
}
export function RevenueRecognitionPage() {
  const t = useT('pa'); usePageTitle(t('rr.title')); const sp = useSearch(); const session = useSession(); const id = Number(sp.get('id')) || null;
  const writer = can(session.data, 'fin.revenue_recognition.create'); const [want, setWant] = useState(sp.get('tab') ?? ''); const tab = want === 'list' || !writer ? 'list' : 'run';
  const setTab = (k) => { setWant(k); keepInAddress({ tab: k === 'run' ? '' : k, period: '', month: '' }); };
  if (id) return <Record key={id} id={id} />;
  return (<section aria-labelledby="rrp-h" data-testid="rr-page" className="fin-masters fin-view"><PageHeader id="rrp-h" title={t('rr.title')} subtitle={t('rr.intro')} meta={can(session.data, 'fin.project_ledger.view') ? <Link to="/finance/project-accounts">{t('pa.title')}</Link> : null} />
    <Tabs tabs={[...(writer ? [['run', t('rr.run')]] : []), ['list', t('rr.records')]]} tab={tab} setTab={setTab} label={t('rr.title')} prefix="rr-tab" />
    <div role="tabpanel" id="rr-tab-panel" aria-labelledby={`rr-tab-${tab}`}>{tab === 'run' ? <Run /> : <List />}</div></section>);
}

// ---- the project accounts ----
const rangeOf = (sp, keys, fallback, ok) => { const v = keys.map((k) => sp.get(k)); return v.every(ok) && v[0] <= v[1] ? v : fallback; };
/** Two ends of a range kept in the address: each is checked, and the range must not end before it starts; the last good range stays shown. */
function useRange(sp, keys, fallback, ok, bad, t) {
  const [typed, setTyped] = useState(() => rangeOf(sp, keys, fallback, ok)); const [good, setGood] = useState(typed);
  const err = !ok(typed[0]) ? { [keys[0]]: bad } : !ok(typed[1]) ? { [keys[1]]: bad } : typed[0] > typed[1] ? { [keys[1]]: t('px.v.range') } : null;
  const set = (i) => (v) => { const n = [...typed]; n[i] = v; setTyped(n); const bad = !ok(n[0]) || !ok(n[1]) || n[0] > n[1]; if (!bad) { setGood(n); keepInAddress({ [keys[0]]: n[0], [keys[1]]: n[1] }); } };
  return { typed, good, error: err ? { fields: err } : null, set };
}
const todayOk = (v) => dateOk(v) && v <= istToday();
function TrialBalance() {
  const tt = useT('fin'); const t = useT('pa'); const session = useSession(); const sp = useSearch(); const dl = useDownload();
  const [projectId, setProjectRaw] = useState(ID.test(sp.get('project') ?? '') ? sp.get('project') : ''); const setProject = (v) => { setProjectRaw(v); keepInAddress({ project: v }); };
  const r = useRange(sp, ['from', 'to'], [fyStartOf(istToday()), istToday()], todayOk, t('px.v.date'), t); const [from, to] = r.good;
  const cq = useQuery({ queryKey: ['gl', 'pa-projects'], queryFn: () => pa.candidates({ period: istToday().slice(0, 7) }), retry: false });
  const f = { projectId, from, to }; const q = useQuery({ queryKey: ['gl', 'pa-tb', f], queryFn: () => pa.tb(f), retry: false, enabled: Boolean(projectId) }); const x = q.data;
  return (<div data-testid="pa-tb"><div className="form-grid"><Field label={t('pa.project')} name="project" error={null}><select name="project" value={projectId} onChange={(e) => setProject(e.target.value)} data-testid="pa-tb-project"><option value="">{t('pa.chooseProject')}</option>{(cq.data ?? []).map((p) => <option key={p.projectId} value={p.projectId}>{p.project}</option>)}</select></Field>
    <Field label={t('pa.from')} name="from" error={r.error}><input name="from" type="date" value={r.typed[0]} max={istToday()} onChange={(e) => r.set(0)(e.target.value)} data-testid="pa-from" /></Field><Field label={t('pa.to')} name="to" error={r.error}><input name="to" type="date" value={r.typed[1]} max={istToday()} onChange={(e) => r.set(1)(e.target.value)} data-testid="pa-to" /></Field></div>
    {!projectId ? <EmptyState compact title={t('pa.chooseProject')} message={t('pa.chooseBody')} /> : guardOf(q, t('pa.tb'), 'fin.project_ledger.view') ?? <>
      <p className="muted small" data-testid="pa-scope">{t('px.tbScope', { from, to })}</p>
      <KpiRow label={t('pa.tb')}><KpiTile label={t('pa.revenue')} value={money(x.heads.revenue)} amount={x.heads.revenue} kind="money" valueTestid="pa-revenue" /><KpiTile label={t('pa.directCost')} value={money(x.heads.directCost)} amount={x.heads.directCost} kind="money" /><KpiTile label={t('pa.overhead')} value={money(x.heads.overhead)} amount={x.heads.overhead} kind="money" /><KpiTile label={t('pa.margin')} value={money(x.heads.margin)} amount={x.heads.margin} kind="money" /></KpiRow>
      <div className="mdm-panel"><Chart type="bar" data={{ categories: [t('pa.revenue'), t('pa.directCost'), t('pa.overhead'), t('pa.margin')], series: [{ name: t('pa.amount'), values: [x.heads.revenue, x.heads.directCost, x.heads.overhead, x.heads.margin].map((v) => Math.round(v)) }], unit: '₹' }} title={t('pa.heads')} exportName="project-heads" tableSwitch /></div>
      {x.rows.length === 0 ? <EmptyState compact title={t('px.noRows')} message={t('px.noRowsBody')} /> : <ul className="lp-list" aria-label={t('pa.tb')}>{x.rows.map((row) => <li key={row.accountId} className="mdm-panel gst-card"><span className="gst-card-head"><strong>{row.code} {row.name}</strong><span className="num">{money(row.closing)}</span></span><span className="muted small">{t(`pa.h.${row.head}`)} · {t('pa.opening')} {money(row.opening)}{' '}{tt('projectAccountingPages.drCr', { debit: money(row.debit), credit: money(row.credit) })}</span></li>)}</ul>}
      <div className="ff-actionbar gst-totals" role="group" aria-label={t('px.totals')}><span>{tt('projectAccountingPages.dr')}{' '}<strong>{money(x.totals.debit)}</strong></span><span>{tt('projectAccountingPages.cr')}{' '}<strong>{money(x.totals.credit)}</strong></span>{can(session.data, 'fin.project_ledger.export') && <DownloadButton dl={dl} path={`/project-accounts/export?kind=tb&projectId=${projectId}&from=${from}&to=${to}`} name="project-trial-balance.csv" label={t('rr.export')} testid="pa-tb-export" />}</div><DownloadError dl={dl} testid="pa-file-error" /></>}
  </div>);
}
function Wip() {
  const t = useT('pa'); const session = useSession(); const sp = useSearch(); const m = { ...useKept(sp, 'period', () => istToday().slice(0, 7), monthOk), name: 'period' }; const period = m.value; const dl = useDownload();
  const q = useQuery({ queryKey: ['gl', 'pa-wip', period], queryFn: () => pa.wip({ period }), retry: false }); const g = guardOf(q, t('pa.wip'), 'fin.project_ledger.view'); const x = q.data;
  return (<div data-testid="pa-wip"><div className="form-grid"><Field label={t('rr.month')} name="period" error={monthField(m, t)}><input name="period" type="month" value={m.typed} max={istToday().slice(0, 7)} onChange={(e) => m.setTyped(e.target.value)} data-testid="pa-wip-month" /></Field></div>
    {g ?? (x.rows.length === 0 ? <EmptyState compact title={t('pa.noWip')} message={t('pa.noWipBody')} /> : <>
      <KpiRow label={t('pa.wip')}><KpiTile label={t('rr.unbilled')} value={money(x.totals.unbilled)} amount={x.totals.unbilled} kind="money" valueTestid="pa-unbilled" /><KpiTile label={t('rr.excess')} value={money(x.totals.excess)} amount={x.totals.excess} kind="money" /><KpiTile label={t('rr.recognisedCum')} value={money(x.totals.recognisedCum)} amount={x.totals.recognisedCum} kind="money" /><KpiTile label={t('rr.provision')} value={money(x.totals.lossProvision)} amount={x.totals.lossProvision} kind="money" /></KpiRow>
      <div className="mdm-panel"><Chart type="bar" data={{ categories: x.rows.map((r) => r.project.split(' ')[0]), series: [{ name: t('rr.recognisedCum'), values: x.rows.map((r) => Math.round(r.recognisedCum)) }, { name: t('rr.billed'), values: x.rows.map((r) => Math.round(r.billed)) }], unit: '₹' }} title={t('pa.wipChart')} exportName={`wip-${period}`} tableSwitch /></div>
      <ul className="lp-list" aria-label={t('pa.wip')}>{x.rows.map((r) => <li key={r.id} className="mdm-panel gst-card"><Link to={`/finance/revenue-recognition?id=${r.id}`} className="gst-figures"><strong>{r.project}</strong><span className="muted small">{r.period} · {t('rr.poc')} {pct(r.pocPct)} · {t('rr.recognisedCum')} {money(r.recognisedCum)} · {t('rr.billed')} {money(r.billed)} · {r.unbilled ? `${t('rr.unbilled')} ${money(r.unbilled)}` : `${t('rr.excess')} ${money(r.excess)}`}</span></Link></li>)}</ul>
      {can(session.data, 'fin.project_ledger.export') && <div className="ff-actionbar"><DownloadButton dl={dl} path={`/project-accounts/export?kind=wip&period=${period}`} name={`wip-${period}.csv`} label={t('rr.export')} testid="pa-wip-export" /></div>}<DownloadError dl={dl} testid="pa-file-error" /></>)}
  </div>);
}
function Overheads() {
  const t = useT('pa'); const session = useSession(); const sp = useSearch(); const dl = useDownload(); const [asking, setAsking] = useState(false);
  const r = useRange(sp, ['ofrom', 'oto'], [fyStartOf(istToday()).slice(0, 7), istToday().slice(0, 7)], monthOk, t('px.v.month'), t); const [from, to] = r.good;
  const q = useQuery({ queryKey: ['gl', 'pa-oh', { from, to }], queryFn: () => pa.overheads({ from, to }), retry: false }); const { error, note, busy, run } = useGlRunner(); const g = guardOf(q, t('pa.overheads'), 'fin.project_ledger.view'); const x = q.data;
  return (<div data-testid="pa-oh">{!asking && <FormErrors error={error} testid="pa-oh-errors" />}{note && <p className="mdm-banner" role="status" data-testid="pa-note">{note}</p>}<div className="form-grid"><Field label={t('pa.fromMonth')} name="ofrom" error={r.error}><input name="ofrom" type="month" value={r.typed[0]} max={istToday().slice(0, 7)} onChange={(e) => r.set(0)(e.target.value)} data-testid="pa-oh-from" /></Field><Field label={t('pa.toMonth')} name="oto" error={r.error}><input name="oto" type="month" value={r.typed[1]} max={istToday().slice(0, 7)} onChange={(e) => r.set(1)(e.target.value)} data-testid="pa-oh-to" /></Field></div>
    {g ?? <>
      {x.unposted.length > 0 && <div className="mdm-banner" role="status">{t('pa.unposted', { n: x.unposted.length })}{x.canPost && !asking && <> <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setAsking(true)} data-testid="pa-catchup">{t('pa.postNow')}</button></>}</div>}
      {asking && <AskPanel title={t('pa.postNow')} question={t('px.catchUpQ', { n: x.unposted.length })} confirm={t('pa.postNow')} busy={busy} serverError={error} onClose={() => setAsking(false)} onConfirm={() => run(() => pa.catchUp(), t('pa.caughtUp')).then((ok) => { if (ok) { setAsking(false); q.refetch(); } })} testid="pa-ask" />}
      {x.rows.length === 0 ? <EmptyState compact title={t('pa.noOverheads')} message={t('pa.noOverheadsBody')} /> : <>
        <KpiRow label={t('pa.overheads')}><KpiTile label={t('pa.allocated')} value={money(x.total)} amount={x.total} kind="money" valueTestid="pa-oh-total" /><KpiTile label={t('pa.projectsN')} value={String(x.byProject.length)} /></KpiRow>
        <div className="mdm-panel"><Chart type="bar" data={{ categories: x.byProject.map((row) => row.project.split(' ')[0]), series: [{ name: t('pa.allocated'), values: x.byProject.map((row) => Math.round(row.amount)) }], unit: '₹' }} title={t('pa.ohChart')} exportName="overheads" tableSwitch /></div>
        <ul className="lp-list" aria-label={t('pa.overheads')}>{x.rows.map((row) => <li key={row.id} className="mdm-panel gst-card"><span className="gst-card-head"><strong>{row.pool} · {row.project}</strong><span className="num">{money(row.amount)}</span></span><span className="muted small">{row.period} · {t(`pa.oh.${row.status}`)}</span></li>)}</ul>
        {can(session.data, 'fin.project_ledger.export') && <div className="ff-actionbar"><DownloadButton dl={dl} path={`/project-accounts/export?kind=overheads&from=${from}&to=${to}`} name="overheads.csv" label={t('rr.export')} testid="pa-oh-export" /></div>}<DownloadError dl={dl} testid="pa-file-error" /></>}</>}
  </div>);
}
export function ProjectAccountsPage() {
  const t = useT('pa'); usePageTitle(t('pa.title')); const sp = useSearch(); const session = useSession(); const tabs = [['tb', t('pa.tb')], ['wip', t('pa.wip')], ['oh', t('pa.overheads')]];
  const [tab, setTabRaw] = useState(tabs.some(([k]) => k === sp.get('tab')) ? sp.get('tab') : 'tb');
  // each tab keeps its own values in the address: the next one starts from its defaults
  const setTab = (k) => { setTabRaw(k); keepInAddress({ tab: k === 'tb' ? '' : k, project: '', from: '', to: '', period: '', ofrom: '', oto: '' }); };
  return (<section aria-labelledby="pa-h" data-testid="pa-page" className="fin-masters fin-view"><PageHeader id="pa-h" title={t('pa.title')} subtitle={t('pa.intro')} meta={can(session.data, 'fin.revenue_recognition.view') ? <Link to="/finance/revenue-recognition">{t('rr.title')}</Link> : null} />
    <Tabs tabs={tabs} tab={tab} setTab={setTab} label={t('pa.title')} prefix="pa-tab" />
    <div role="tabpanel" id="pa-tab-panel" aria-labelledby={`pa-tab-${tab}`}>{tab === 'tb' && <TrialBalance />}{tab === 'wip' && <Wip />}{tab === 'oh' && <Overheads />}</div></section>);
}
