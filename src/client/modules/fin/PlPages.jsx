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
import { JN_TONE, money, pl } from './api.js';
import { DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, keepInAddress } from './masterParts.jsx';
import { pct } from './finparts.jsx';
import { Decide, ID, Rows, Tabs, can, dateOk, fyStartOf, guardOf, istToday, lastMonth, monthOk, useKept, useOpened } from './pageParts.jsx';

// Part 23.12: the project P&L (the month, the year, to date, budget and forecast side by side; margins; drill-down to the journal lines; the snapshot of
// the month and its freeze) and the profitability overview (KPIs, the ranking, sector, region and client, the loss-making projects).
// P672–P673: the sections carry fin-masters (44 px targets); the project, the month, the column, the dates and the segment are kept in the address and checked
// (a month or a date after today, a range that ends before it starts is said at its field, the last good one stays shown); each says its scope; a missing
// snapshot says so with the way back; the drill-down takes the focus and Close gives it back; the print says it is working and a failure is said on the page;
// the overview puts its decision figures first and each project opens its P&L of the same months.
const amt = (v, t) => (v == null ? t('pl.masked') : money(v));
const monthEnd = (period) => `${period}-${String(new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;

function Snapshot({ id }) {
  const t = useT('pl'); const q = useQuery({ queryKey: ['gl', 'pls', id], queryFn: () => pl.snapshot(id), retry: false }); const { error, note, busy, run } = useGlRunner(); usePageTitle(t('pl.snapshot')); const dl = useDownload();
  const g = guardOf(q, t('pl.snapshot'), 'fin.pl_snapshot.view', { testid: 'pl-missing', title: t('lx.missing'), body: t('lx.missingBody'), to: '/finance/project-pl', back: t('pl.back') }); if (g) return <section aria-labelledby="pls-h" className="fin-masters fin-view">{g}</section>; const x = q.data; const c = x.can;
  return (<section aria-labelledby="pls-h" data-testid="pl-snapshot" data-status={x.status} className="fin-masters fin-view">
    <PageHeader id="pls-h" title={`${x.docNo} · ${x.project}`} subtitle={`${t('pl.month')} ${x.period}`} meta={<StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={x.frozenAt ? t('pl.frozen') : t(`pl.st.${x.status}`)} />} />
    <p><Link to={`/finance/project-pl?projectId=${x.projectId}&period=${x.period}`}>{t('pl.back')}</Link></p>
    <FormErrors error={error} testid="pl-errors" />{note && <p className="mdm-banner" role="status" data-testid="pl-note">{note}</p>}
    <KpiRow label={t('pl.snapshot')}><KpiTile label={t('pl.revenue')} value={money(x.revenue)} amount={x.revenue} kind="money" /><KpiTile label={t('pl.grossProfit')} value={money(x.grossProfit)} amount={x.grossProfit} kind="money" /><KpiTile label={t('pl.operatingProfit')} value={amt(x.operatingProfit, t)} /><KpiTile label={t('pl.reconciled')} value={x.reconciled ? t('pl.equal') : t('pl.notEqual')} valueTestid="pl-snap-recon" /></KpiRow>
    <ul className="lp-list gst-log" aria-label={t('pl.lines')}>{x.lines.map((l) => <li key={l.code} className={`gst-card-head${l.subtotal ? ' pl-subtotal' : ''}`}><span>{l.name}</span><span className="num">{amt(l.amount, t)}{l.pct != null ? ` · ${pct(l.pct)}` : ''} · {t('pl.toDate')} {amt(l.cumulative, t)}</span></li>)}</ul>
    <Decide x={x} run={run} busy={busy} t={t} p="pl" testid="pl-decide" />
    <div className="actions-row ff-actionbar">
      {c.recompute && <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pl.act(x.id, 'recompute'), t('pl.recomputed'))} data-testid="pl-recompute">{t('pl.recompute')}</button>}
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pl.act(x.id, 'submit'), t('pl.sent'))} data-testid="pl-submit">{t('pl.submit')}</button>}
      <DownloadButton dl={dl} path={`/pl-snapshots/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('pl.print')} testid="pl-print" />
    </div>
    <DownloadError dl={dl} testid="pl-file-error" />
    {x.history?.approvals?.length > 0 && <div className="mdm-panel"><h2>{t('pl.history')}</h2><ul className="lp-list gst-log">{x.history.approvals.map((h, i) => <li key={i}>{String(h.at).slice(0, 16).replace('T', ' ')} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}</li>)}</ul></div>}
  </section>);
}
function Drill({ projectId, line, period, onClose }) {
  const t = useT('pl'); const from = fyStartOf(`${period}-01`); const to = monthEnd(period); const { head, back } = useOpened();
  const q = useQuery({ queryKey: ['gl', 'pl-drill', projectId, line, period], queryFn: () => pl.drill({ projectId, line, from, to }), retry: false });
  const g = guardOf(q, t('pl.drill'), 'fin.pl.view'); const close = () => { onClose(); back(); };
  return (<div className="mdm-panel gl-ask" data-testid="pl-drill" role="region" aria-labelledby="pl-drill-h"><h2 id="pl-drill-h" tabIndex={-1} ref={head}>{t('pl.drillOf', { line: q.data?.name ?? line })}</h2>
    <p className="muted small" data-testid="pl-drill-scope">{t('lx.drillScope', { from, to })}</p>
    {g ?? (q.data.rows.length === 0 ? <EmptyState compact title={t('pl.noLines')} message={t('pl.noLinesBody')} /> : <ul className="lp-list gst-log">{q.data.rows.map((r, i) => <li key={i} className="fin-row"><span className="gst-card-head"><strong>{r.voucherNo} · {r.date}</strong><span className="num">{r.debit ? `Dr ${money(r.debit)}` : `Cr ${money(r.credit)}`}</span></span><span className="muted small">{r.account} · {r.narration}{r.source ? ` · ${r.source}` : ''}</span></li>)}</ul>)}
    <div className="actions-row"><button type="button" className="btn" onClick={close} data-testid="pl-drill-close">{t('pl.close')}</button></div></div>);
}
export function ProjectPlPage() {
  const t = useT('pl'); usePageTitle(t('pl.title')); const sp = useSearch(); const session = useSession(); const snap = Number(sp.get('snapshot')) || null;
  const [projectId, setProjectRaw] = useState(ID.test(sp.get('projectId') ?? '') ? sp.get('projectId') : ''); const setProjectId = (v) => { setProjectRaw(v); setDrill(null); keepInAddress({ projectId: v }); };
  const m = useKept(sp, 'period', lastMonth, monthOk); const period = m.value;
  const [col, setColRaw] = useState(sp.get('col') ?? 'month'); const setCol = (k) => { setColRaw(k); setDrill(null); keepInAddress({ col: k === 'month' ? '' : k }); };
  const [drill, setDrill] = useState(null); const { error, note, busy, run } = useGlRunner();
  const pq = useQuery({ queryKey: ['gl', 'pl-projects'], queryFn: pl.projects, retry: false, enabled: !snap }); const q = useQuery({ queryKey: ['gl', 'pl', projectId, period], queryFn: () => pl.project({ projectId, period }), retry: false, enabled: Boolean(projectId) && !snap });
  if (snap) return <Snapshot key={snap} id={snap} />;
  const x = q.data; const cols = x ? [['month', t('pl.c.month'), x.month], ['ytd', t('pl.c.ytd'), x.ytd], ['cumulative', t('pl.c.cumulative'), x.cumulative], ...(x.budget ? [['budget', t('pl.c.budget'), x.budget.lines]] : []), ...(x.forecast ? [['forecast', t('pl.c.forecast'), x.forecast.lines]] : [])] : [];
  const shown = cols.some((c) => c[0] === col) ? col : 'month'; const lines = cols.find((c) => c[0] === shown)?.[2] ?? x?.month ?? []; const drillable = ['month', 'ytd', 'cumulative'].includes(shown);
  return (<section aria-labelledby="pl-h" data-testid="pl-page" className="fin-masters fin-view"><PageHeader id="pl-h" title={t('pl.title')} subtitle={t('pl.intro')} meta={<Link to="/finance/profitability">{t('pf.title')}</Link>} />
    <FormErrors error={error} testid="pl-errors" />{note && <p className="mdm-banner" role="status" data-testid="pl-note">{note}</p>}
    <div className="form-grid"><Field label={t('pl.project')} name="project" error={null}><select name="project" value={projectId} onChange={(e) => setProjectId(e.target.value)} data-testid="pl-project"><option value="">{t('pl.choose')}</option>{(pq.data ?? []).map((p) => <option key={p.projectId} value={p.projectId}>{p.project}</option>)}</select></Field>
      <Field label={t('pl.month')} name="period" error={m.valid ? null : { fields: { period: t('lx.v.month') } }}><input name="period" type="month" value={m.typed} max={istToday().slice(0, 7)} onChange={(e) => { m.setTyped(e.target.value); setDrill(null); }} data-testid="pl-period" /></Field></div>
    {!projectId ? <EmptyState compact title={t('pl.choose')} message={t('pl.chooseBody')} /> : guardOf(q, t('pl.title'), 'fin.pl.view') ?? <>
      <p className="muted small" data-testid="pl-scope">{t('lx.scope', { project: x.project ?? (pq.data ?? []).find((p) => String(p.projectId) === String(projectId))?.project ?? '', period, from: fyStartOf(`${period}-01`) })}</p>
      <KpiRow label={t('pl.title')}><KpiTile label={t('pl.revenue')} value={money(x.month.find((l) => l.type === 'REVENUE')?.amount ?? 0)} amount={x.month.find((l) => l.type === 'REVENUE')?.amount ?? 0} kind="money" valueTestid="pl-revenue" /><KpiTile label={t('pl.grossMargin')} value={pct(x.month.find((l) => l.type === 'GROSS_PROFIT')?.pct)} /><KpiTile label={t('pl.reconciled')} value={x.reconciled.equal ? t('pl.equal') : t('pl.notEqual')} valueTestid="pl-recon" /><KpiTile label={t('pl.snapshot')} value={x.snapshot ? (x.snapshot.frozenAt ? t('pl.frozen') : t(`pl.st.${x.snapshot.status}`)) : t('pl.none')} /></KpiRow>
      <div className="mdm-panel"><Chart type="bar" data={{ categories: x.trend.map((r) => r.period), series: [{ name: t('pl.revenue'), values: x.trend.map((r) => Math.round(r.revenue)) }, { name: t('pl.grossProfit'), values: x.trend.map((r) => Math.round(r.grossProfit)) }], unit: '₹' }} title={t('pl.trend')} exportName={`pl-${period}`} tableSwitch /></div>
      {x.overheadsMasked && <p className="muted small">{t('pl.maskedNote')}</p>}
      <Tabs tabs={cols.map(([k, l]) => [k, l])} tab={shown} setTab={setCol} label={t('pl.columns')} prefix="pl-col" />
      <div role="tabpanel" id="pl-col-panel" aria-labelledby={`pl-col-${shown}`}>
        {(shown === 'budget' || shown === 'forecast') && <p className="muted small">{shown === 'budget' ? x.budget?.ref : x.forecast?.ref}</p>}
        {drillable && <p className="muted small">{t('lx.drillHint')}</p>}
        <ul className="lp-list" aria-label={t('pl.lines')} data-testid="pl-lines">{lines.map((l) => { const can1 = drillable && !l.subtotal && !l.masked; const body = <><span>{l.name}</span><span className="num">{amt(l.amount, t)}{l.pct != null ? ` · ${pct(l.pct)}` : ''}</span></>;
          return <li key={l.code} className={`mdm-panel gst-card${l.subtotal ? ' pl-subtotal' : ''}`}>{can1 ? <button type="button" className="btn-link gst-card-head pl-line" aria-label={`${t('pl.drill')}: ${l.name}`} aria-expanded={drill === l.code} onClick={() => setDrill(l.code)}>{body}</button> : <div className="gst-card-head">{body}</div>}</li>; })}</ul>
        {drill && <Drill key={`${drill}-${period}`} projectId={projectId} line={drill} period={period} onClose={() => setDrill(null)} />}
      </div>
      <div className="ff-actionbar">{x.snapshot ? <Link className="btn" to={`/finance/project-pl?snapshot=${x.snapshot.id}`} data-testid="pl-snap-open">{x.snapshot.docNo}</Link> : x.canSnapshot && can(session.data, 'fin.pl_snapshot.create') && period < istToday().slice(0, 7) && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pl.createSnapshot({ projectId: Number(projectId), period }), t('pl.snapMade')).then((r) => r && navigateTo(`/finance/project-pl?snapshot=${r.id}`))} data-testid="pl-snap">{t('pl.makeSnapshot')}</button>}</div>
    </>}
  </section>);
}

const rangeOf = (sp) => { const f = sp.get('from'); const to = sp.get('to'); return dateOk(f) && dateOk(to) && f <= to && to <= istToday() ? [f, to] : [fyStartOf(istToday()), istToday()]; };
export function ProfitabilityPage() {
  const t = useT('pl'); usePageTitle(t('pf.title')); const sp = useSearch();
  // the dates are checked (not after today, the end not before the start) and kept in the address; the last good range stays shown
  const [typed, setTyped] = useState(() => rangeOf(sp)); const [f, setF] = useState(() => { const [from, to] = rangeOf(sp); return { from, to }; });
  const bad = (v) => !(dateOk(v) && v <= istToday()); const err = bad(typed[0]) ? { from: t('lx.v.date') } : bad(typed[1]) ? { to: t('lx.v.date') } : typed[0] > typed[1] ? { to: t('lx.v.range') } : null;
  const set = (i) => (e) => { const n = [...typed]; n[i] = e.target.value; setTyped(n); if (!bad(n[0]) && !bad(n[1]) && n[0] <= n[1]) { setF({ from: n[0], to: n[1] }); keepInAddress({ from: n[0], to: n[1] }); } };
  const [seg, setSegRaw] = useState(['sector', 'region', 'client'].includes(sp.get('segment')) ? sp.get('segment') : 'sector'); const setSeg = (k) => { setSegRaw(k); keepInAddress({ segment: k === 'sector' ? '' : k }); };
  const q = useQuery({ queryKey: ['gl', 'pf', f], queryFn: () => pl.portfolio(f), retry: false }); const g = guardOf(q, t('pf.title'), 'fin.pl.view'); const x = q.data;
  const toPl = (projectId) => `/finance/project-pl?projectId=${projectId}&period=${f.to.slice(0, 7) < istToday().slice(0, 7) ? f.to.slice(0, 7) : lastMonth()}`;
  return (<section aria-labelledby="pf-h" data-testid="pf-page" className="fin-masters fin-view"><PageHeader id="pf-h" title={t('pf.title')} subtitle={t('pf.intro')} meta={<Link to="/finance/project-pl">{t('pl.title')}</Link>} />
    {g ?? (x.rows.length === 0 ? <EmptyState compact title={t('pf.none')} message={t('pf.noneBody')} /> : <>
      <p className="muted small" role="status" data-testid="pf-scope">{t('lx.pfScope', { from: x.from, to: x.to, n: x.rows.length })}</p>
      <KpiRow label={t('pf.title')}><KpiTile label={t('pl.revenue')} value={money(x.kpis.revenue)} amount={x.kpis.revenue} kind="money" valueTestid="pf-revenue" /><KpiTile label={t('pl.grossMargin')} value={pct(x.kpis.grossMarginPct)} /><KpiTile label={t('pl.operatingProfit')} value={amt(x.kpis.operatingProfit, t)} /><KpiTile label={t('pf.lossMaking')} value={String(x.kpis.lossMaking)} valueTestid="pf-loss" /></KpiRow>
      {x.exceptions.length > 0 && <div className="mdm-panel" data-testid="pf-exceptions"><h2>{t('pf.exceptions')}</h2><ul className="lp-list">{x.exceptions.map((r) => <li key={r.projectId}><Link to={toPl(r.projectId)} className="gst-card-head pf-link"><span>{r.project}</span><span className="num">{money(r.grossProfit)}</span></Link></li>)}</ul></div>}
    </>)}
    <div className="form-grid"><Field label={t('pf.from')} name="from" error={err ? { fields: err } : null}><input name="from" type="date" value={typed[0]} max={istToday()} onChange={set(0)} data-testid="pf-from" /></Field><Field label={t('pf.to')} name="to" error={err ? { fields: err } : null}><input name="to" type="date" value={typed[1]} max={istToday()} onChange={set(1)} data-testid="pf-to" /></Field></div>
    {!g && x.rows.length > 0 && <>
      <div className="mdm-panel"><Chart type="bar" data={{ categories: x.rows.slice(0, 12).map((r) => r.project.split(' ')[0]), series: [{ name: t('pl.grossMargin'), values: x.rows.slice(0, 12).map((r) => r.grossMarginPct ?? 0) }], unit: '%' }} title={t('pf.ranking')} exportName="profitability-ranking" tableSwitch /></div>
      <div className="mdm-panel"><h2>{t('pf.segments')}</h2><Tabs tabs={[['sector', t('pf.s.sector')], ['region', t('pf.s.region')], ['client', t('pf.s.client')]]} tab={seg} setTab={setSeg} label={t('pf.segments')} prefix="pf-seg" />
        <div role="tabpanel" id="pf-seg-panel" aria-labelledby={`pf-seg-${seg}`}><ul className="lp-list gst-log" aria-label={t(`pf.s.${seg}`)} data-testid="pf-segments">{x.segments[seg].map((s) => <li key={s.name} className="gst-card-head"><span>{s.name} · {t('pf.projectsN', { n: s.projects })}</span><span className="num">{money(s.revenue)} · {pct(s.grossMarginPct)}</span></li>)}</ul></div></div>
      {x.kpis.snapshotsWaiting > 0 && <div className="mdm-panel"><h2>{t('pf.pending')}</h2><p>{t('pf.waiting', { n: x.kpis.snapshotsWaiting })}</p></div>}
      <div className="mdm-panel"><h2>{t('pf.projects')}</h2><ul className="lp-list" data-testid="pf-projects">{x.rows.map((r) => <li key={r.projectId}><Link to={toPl(r.projectId)} className="fin-row pf-link"><strong>{r.project}</strong><span className="muted small">{r.sector} · {r.region} · {r.client} · {t('pl.revenue')} {money(r.revenue)} · {t('pl.grossMargin')} {pct(r.grossMarginPct)}</span></Link></li>)}</ul></div>
      {x.overheadsMasked && <p className="muted small">{t('pl.maskedNote')}</p>}
      <Rows rows={[[t('pf.period'), `${x.from} – ${x.to}`]]} /></>}
  </section>);
}
