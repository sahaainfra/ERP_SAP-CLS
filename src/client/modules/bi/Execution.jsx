import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from './api.js';
import { FormErrors, Scroll, useAct } from './biParts.jsx';

// Part 27.06: daily execution intelligence (overview page, UI v3 §3.4) and the work-done / WIP valuation report. Every figure comes from the
// daily snapshots of approved DPRs (GET /bi/execution); the budget cost and margin are hidden for roles without bi.execution.cost.
// P724: the scope line (project, site, day, sites reporting, units); a day with no captured DPR shows no data, not ₹0; the site table and the
// valuation have total rows equal to their tiles; a date the server refuses is said at its field; a project outside the scope is said with the
// way back; the export and the recompute show that they run and say what they did.
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const read = async (path) => (await api.get(path)).data;
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); const s = p.toString(); return s ? `?${s}` : ''; };
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/bi/execution${p.toString() ? `?${p}` : ''}`);
};

function Filters({ options, search, date, error }) {
  const t = useT('ex');
  const projectId = search.get('projectId') ?? '';
  const siteId = search.get('siteId') ?? '';
  const sites = options.sites.filter((s) => !projectId || String(s.projectId) === projectId);
  const filtered = Boolean(projectId || siteId || search.get('date'));
  return <div className="actions-row" data-testid="ex-filters">
    <Field name="projectId" label={t('f.project')} error={error}><select id="ex-project" name="projectId" value={projectId} onChange={(e) => go({ projectId: e.target.value, siteId: '' })} data-testid="ex-f-project"><option value="">{t('f.all')}</option>{options.projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}{projectId && !options.projects.some((p) => String(p.id) === projectId) && <option value={projectId}>{t('f.otherProject')}</option>}</select></Field>
    <Field name="siteId" label={t('f.site')} error={error}><select id="ex-site" name="siteId" value={siteId} onChange={(e) => go({ siteId: e.target.value })} data-testid="ex-f-site"><option value="">{t('f.all')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}{siteId && !sites.some((s) => String(s.id) === siteId) && <option value={siteId}>{t('f.otherSite')}</option>}</select></Field>
    <Field name="date" label={t('f.date')} error={error}><input id="ex-date" name="date" type="date" value={DATE.test(date) ? date : ''} onChange={(e) => go({ date: e.target.value })} data-testid="ex-f-date" /></Field>
    {filtered && <button type="button" className="btn" onClick={() => go({ projectId: '', siteId: '', date: '' })} data-testid="ex-clear">{t('f.clear')}</button>}
  </div>;
}

function Overview({ d }) {
  const t = useT('ex');
  const { money, number, date: fmtDate } = useFormat();
  const inr = (v) => (v == null ? '—' : money(String(v)));
  const n = (v, dec = 0) => (v == null ? '—' : number(String(v), { decimals: dec }));
  const T = d.tiles;
  // no approved DPR captured for the day in this scope: the day's figures are not measured (no data), not ₹0
  const none = !T.sitesReporting;
  // WIP, billed gap, cumulative and balance come from each project's latest snapshot on or before the day; none at all is no data either
  const noLatest = !d.projects.length;
  const day = (v) => (none ? '—' : v);
  const asOf = [...new Set(d.projects.map((p) => p.asOf))].sort();
  const pct = T.planned ? Math.round((T.executed * 1000) / T.planned) / 10 : null;
  const trend = { categories: d.trend.map((r) => r.date.slice(5)), series: [{ name: t('t.planned'), values: d.trend.map((r) => r.planned ?? 0) }, { name: t('t.executed'), values: d.trend.map((r) => r.executed ?? 0),
    drill: d.trend.map((r) => `/bi/execution?date=${r.date}`) }], unit: '₹' };
  const sum = (k) => Math.round(d.sites.reduce((a, s) => a + (s[k] ?? 0), 0) * 100) / 100;
  return <>
    {none && <p className="fin-note" role="note" data-testid="ex-nodata">{t('noData')}{noLatest ? ` ${t('noDataLatest')}` : ` ${t('latestAsOf', { date: asOf.map((x) => fmtDate(x)).join(', ') })}`}</p>}
    <KpiRow testid="ex-tiles" label={t('tab.overview')}>
      <KpiTile testid="ex-tile-executed" valueTestid="ex-executed" label={t('t.executed')} kind="money" amount={none ? undefined : T.executed} value={day(inr(T.executed))} tone={none || pct == null ? 'neutral' : pct < 80 ? 'warning' : 'success'}
        trend={!none && T.previousExecuted != null ? { previous: T.previousExecuted, better: 'up', label: t('vsYesterday') } : undefined} to={`/bi/execution?tab=valuation&date=${d.date}`}>{none || pct == null ? null : `${n(pct, 1)}% ${t('vsPlan')}`}</KpiTile>
      <KpiTile testid="ex-tile-planned" valueTestid="ex-planned" label={t('t.planned')} kind="money" amount={none ? undefined : T.planned} value={day(inr(T.planned))} to={`/bi/execution?tab=valuation&date=${d.date}`} />
      <KpiTile testid="ex-tile-wip" label={t('t.wip')} kind="money" amount={noLatest ? undefined : T.wip} value={noLatest ? '—' : inr(T.wip)} tone={!noLatest && T.wip ? 'warning' : 'neutral'} to="/bill/qty-recon" />
      <KpiTile testid="ex-tile-gap" label={t('t.billedGap')} kind="money" amount={noLatest ? undefined : T.billedGap} value={noLatest ? '—' : inr(T.billedGap)} to="/bill/qs-dashboard" />
      <KpiTile testid="ex-tile-cumulative" label={t('t.cumulative')} kind="money" amount={noLatest ? undefined : T.cumulative} value={noLatest ? '—' : inr(T.cumulative)} to="/bill/qty-recon" />
      <KpiTile testid="ex-tile-balance" label={t('t.balance')} kind="money" amount={noLatest ? undefined : T.balance} value={noLatest ? '—' : inr(T.balance)} to="/bill/qty-recon" />
      <KpiTile testid="ex-tile-cost" label={t('t.cost')} kind="money" amount={none ? undefined : T.cost ?? undefined} value={d.costVisible ? day(inr(T.cost)) : t('masked')} />
      <KpiTile testid="ex-tile-margin" label={t('t.margin')} kind="money" amount={none ? undefined : T.margin ?? undefined} value={d.costVisible ? day(inr(T.margin)) : t('masked')} tone={!none && T.margin != null && T.margin < 0 ? 'error' : 'neutral'}>{!none && T.marginPct != null ? `${n(T.marginPct, 1)}%` : null}</KpiTile>
      <KpiTile testid="ex-tile-labour" label={t('t.labour')} kind="people" value={day(n(T.labour))} to={`/site/dprs?date=${d.date}`} />
      <KpiTile testid="ex-tile-plant" label={t('t.plant')} kind="time" value={day(n(T.plantHours, 1))} unit={none ? undefined : 'h'} to={`/site/dprs?date=${d.date}`} />
      <KpiTile testid="ex-tile-hindrances" label={t('t.hindrances')} kind="risk" value={day(n(T.hindrances))} tone={none ? 'neutral' : T.hindrances ? 'warning' : 'success'} to="/site/hindrances" />
      <KpiTile testid="ex-tile-rfis" label={t('t.rfis')} kind="count" value={none ? '—' : `${n(T.rfisRaised)} / ${n(T.rfisAnswered)}`} to="/engg/rfis" />
    </KpiRow>
    <CardGrid testid="ex-cards">
      <Card title={t('c.trend')} subtitle={t('c.trendSub')} viewAll={`/bi/execution?tab=valuation&date=${d.date}`} viewAllLabel={t('viewAllOf', { what: t('c.trend') })} testid="ex-card-trend">
        {d.trend.length ? <Chart type="line" data={trend} title={t('c.trend')} onDrill={(to) => navigateTo(to)} exportName="work-done-trend" /> : <EmptyState compact title={t('c.noTrend')} />}
      </Card>
      <Card title={t('c.exceptions')} count={{ shown: Math.min(d.exceptions.length, 10), total: d.exceptions.length }} testid="ex-card-exceptions" viewAll="/site/hindrances" viewAllLabel={t('viewAllOf', { what: t('c.exceptions') })}>
        {none ? <EmptyState compact title={t('m.empty')} /> : d.exceptions.length === 0 ? <EmptyState compact title={t('c.noExceptions')} /> : <ul className="wd-todo">{d.exceptions.slice(0, 10).map((x) => <li key={`${x.kind}${x.site}`} data-kind={x.kind} data-testid="ex-exception">
          <StatusBadge status={x.kind === 'BEHIND_PLAN' ? 'AT_RISK' : 'RETURNED'} label={x.kind === 'BEHIND_PLAN' ? t('m.achieved') : t('m.hindrances')} size="sm" /> <Link to={x.route}>{t(`x.${x.kind}`, { site: x.site, project: x.project, pct: x.achievedPct, count: x.count })}</Link></li>)}</ul>}
      </Card>
    </CardGrid>
    <Card title={t('c.sites')} testid="ex-card-sites">
      {d.sites.length === 0 ? <EmptyState title={t('m.empty')} message={t('m.emptyBody')} action={<Link to="/site/dprs">{t('m.dprs')}</Link>} />
        : <Scroll label={t('c.sites')}><table className="data-table" data-testid="ex-sites">
          <thead><tr><th scope="col">{t('m.site')}</th><th scope="col">{t('m.project')}</th><th scope="col" className="num">{t('m.planned')}</th><th scope="col" className="num">{t('m.executed')}</th><th scope="col" className="num">{t('m.achieved')}</th>{d.costVisible && <th scope="col" className="num">{t('m.cost')}</th>}<th scope="col" className="num">{t('m.labour')}</th><th scope="col" className="num">{t('m.plant')}</th><th scope="col" className="num">{t('m.hindrances')}</th></tr></thead>
          <tbody>{d.sites.map((s) => <tr key={s.siteId} data-testid="ex-site-row" data-site={s.siteId}>
            <td data-label={t('m.site')}><Link to={s.valuation}>{s.site}</Link></td><td data-label={t('m.project')}>{s.project}</td>
            <td data-label={t('m.planned')} className="num">{inr(s.planned)}</td><td data-label={t('m.executed')} className="num">{inr(s.executed)}</td>
            <td data-label={t('m.achieved')} className="num">{s.achievedPct == null ? '—' : `${n(s.achievedPct, 1)}%`}</td>
            {d.costVisible && <td data-label={t('m.cost')} className="num">{inr(s.cost)}</td>}
            <td data-label={t('m.labour')} className="num">{n(s.labour)}</td><td data-label={t('m.plant')} className="num">{n(s.plantHours, 1)}</td>
            <td data-label={t('m.hindrances')} className="num">{s.hindrances ? <Link to={`/site/hindrances?siteId=${s.siteId}`} aria-label={t('m.hindrancesOf', { n: s.hindrances, site: s.site })}>{s.hindrances}</Link> : 0}</td>
          </tr>)}</tbody>
          <tfoot><tr data-testid="ex-sites-total"><th scope="row" colSpan={2}>{t('m.total', { n: d.sites.length })}</th>
            <td data-label={t('m.planned')} className="num">{inr(sum('planned'))}</td><td data-label={t('m.executed')} className="num">{inr(sum('executed'))}</td>
            <td data-label={t('m.achieved')} className="num">{pct == null ? '—' : `${n(pct, 1)}%`}</td>
            {d.costVisible && <td data-label={t('m.cost')} className="num">{inr(T.cost)}</td>}
            <td data-label={t('m.labour')} className="num">{n(sum('labour'))}</td><td data-label={t('m.plant')} className="num">{n(sum('plantHours'), 1)}</td><td data-label={t('m.hindrances')} className="num">{n(sum('hindrances'))}</td></tr></tfoot>
        </table></Scroll>}
    </Card>
  </>;
}

function Valuation({ search, date, canExport }) {
  const t = useT('ex');
  const { money, number, date: fmtDate } = useFormat();
  const inr = (v) => (v == null ? '—' : money(String(v)));
  const projectId = search.get('projectId'); const siteId = search.get('siteId');
  const params = { projectId, siteId, date };
  const q = useQuery({ queryKey: ['bi', 'valuation', params], queryFn: () => read(`/bi/execution/valuation${qs(params)}`), enabled: Boolean(projectId), retry: false });
  const [format, setFormat] = useState('xlsx');
  const exp = useAct(); const [exported, setExported] = useState(null);
  if (!projectId) return <EmptyState title={t('v.choose')} message={t('v.chooseBody')} />;
  if (q.isPending) return <Skeleton label={t('valuationTitle')} rows={5} />;
  // a project that does not exist or is outside the scope (404) says so, with the way back
  if (q.error?.status === 404) return <div data-testid="bi-missing"><EmptyState title={t('v.missing')} message={t('v.missingBody')} action={<button type="button" className="btn" onClick={() => go({ projectId: '', siteId: '' })} data-testid="ex-missing-back">{t('f.clear')}</button>} /></div>;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const v = q.data;
  if (!v.captured || !v.items.length) return <><p className="fin-note" role="note" data-testid="ex-v-nodata">{t('v.noData', { date: fmtDate(date) })}</p><EmptyState title={t('m.empty')} message={t('m.emptyBody')} action={<Link to="/site/dprs">{t('m.dprs')}</Link>} /></>;
  const download = async () => {
    setExported(null);
    if (await exp.go(() => downloadReport(`/api/v1/bi/execution/valuation/export${qs({ ...params, format })}`, `work-done.${format}`).then(() => true))) setExported(t('exported', { n: v.items.length, format: format.toUpperCase() }));
  };
  return <>
    <p className="muted" data-testid="ex-v-scope">{t('v.scope', { project: v.project, site: v.site ?? t('f.allSites'), date: fmtDate(v.date), n: v.items.length })}</p>
    {canExport && <div className="actions-row"><label className="sr-only" htmlFor="ex-format">{t('format')}</label>
      <select id="ex-format" value={format} onChange={(e) => setFormat(e.target.value)} data-testid="ex-format">{['xlsx', 'csv', 'pdf'].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select>
      <button type="button" className="btn" onClick={download} disabled={exp.busy} aria-busy={exp.busy || undefined} data-testid="ex-export">{exp.busy ? t('exporting') : t('export')}</button></div>}
    <FormErrors error={exp.error} testid="ex-export-errors" />
    {exported && <p role="status" data-testid="ex-exported">{exported}</p>}
    <KpiRow testid="ex-v-tiles">
      <KpiTile testid="ex-v-executed" label={t('t.executed')} kind="money" amount={v.totals.executed} value={inr(v.totals.executed)} />
      <KpiTile testid="ex-v-planned" label={t('t.planned')} kind="money" amount={v.totals.planned} value={inr(v.totals.planned)} />
      {v.totals.wip != null && <KpiTile label={t('t.wip')} kind="money" amount={v.totals.wip} value={inr(v.totals.wip)} />}
      <KpiTile testid="ex-v-cost" label={t('t.cost')} kind="money" amount={v.totals.cost ?? undefined} value={v.costVisible ? inr(v.totals.cost) : t('masked')} />
    </KpiRow>
    <Scroll label={t('valuationTitle')}><table className="data-table" data-testid="ex-valuation">
      <thead><tr><th scope="col">{t('v.item')}</th><th scope="col">{t('v.description')}</th><th scope="col" className="num">{t('v.qty')}</th><th scope="col" className="num">{t('v.rate')}</th><th scope="col" className="num">{t('v.value')}</th>{v.costVisible && <><th scope="col" className="num">{t('v.cost')}</th><th scope="col" className="num">{t('v.margin')}</th></>}<th scope="col">{t('v.dprs')}</th></tr></thead>
      <tbody>{v.items.map((it) => <tr key={it.code} data-testid="ex-valuation-row" data-code={it.code}>
        <td data-label={t('v.item')}>{it.code}</td><td data-label={t('v.description')}>{it.description}</td>
        <td data-label={t('v.qty')} className="num">{number(String(it.qty), { decimals: 3 })} {it.uom}</td><td data-label={t('v.rate')} className="num">{inr(it.rate)}</td>
        <td data-label={t('v.value')} className="num">{inr(it.value)}</td>
        {v.costVisible && <><td data-label={t('v.cost')} className="num">{inr(it.cost)}</td><td data-label={t('v.margin')} className="num">{inr(it.margin)}</td></>}
        <td data-label={t('v.dprs')}><span className="actions-row">{it.dprs.map((x) => <Link key={x.id} to={x.route}>{x.no}</Link>)}</span></td>
      </tr>)}</tbody>
      <tfoot><tr data-testid="ex-valuation-total"><th scope="row" colSpan={4}>{t('v.totalOf', { n: v.items.length })}</th><td data-label={t('v.value')} className="num">{inr(v.totals.executed)}</td>
        {v.costVisible && <><td data-label={t('v.cost')} className="num">{inr(v.totals.cost)}</td><td data-label={t('v.margin')} className="num">{v.totals.cost == null ? '—' : inr(Math.round((v.totals.executed - v.totals.cost) * 100) / 100)}</td></>}<td /></tr></tfoot>
    </table></Scroll>
  </>;
}

export function ExecutionIntelligence() {
  const t = useT('ex');
  const { dateTime, date: fmtDate } = useFormat();
  const search = useSearch();
  const tab = search.get('tab') === 'valuation' ? 'valuation' : 'overview';
  usePageTitle(tab === 'valuation' ? t('valuationTitle') : t('title'));
  const filters = { projectId: search.get('projectId') ?? '', siteId: search.get('siteId') ?? '', date: search.get('date') ?? '' };
  // a date the server would refuse (?date=2026-13-45 in the address) is said at the date field; the page keeps its filters and the way back
  const badDate = filters.date && !(DATE.test(filters.date) && !Number.isNaN(Date.parse(`${filters.date}T00:00:00Z`)) && new Date(`${filters.date}T00:00:00Z`).toISOString().slice(0, 10) === filters.date);
  const query = badDate ? { ...filters, date: '' } : filters;
  const q = useQuery({ queryKey: ['bi', 'execution', query], queryFn: () => read(`/bi/execution${qs(query)}`), retry: false, placeholderData: (p) => p });
  const run = useAct(); const [queued, setQueued] = useState(null);
  const title = tab === 'valuation' ? t('valuationTitle') : t('title');
  if (q.error?.status === 403) return <NoPermission what={t('noPermission')} permission="bi.execution.view" />;
  if (q.isPending) return <section className="fin-page fin-masters bi-ex"><PageHeader title={title} /><Skeleton label={t('title')} rows={6} /></section>;
  if (q.error) return <section className="fin-page fin-masters bi-ex"><PageHeader title={title} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data;
  const dateError = badDate ? { form: t('v.dateSummary'), fields: { date: t('v.date') }, status: 400 } : null;
  const project = d.options.projects.find((p) => String(p.id) === filters.projectId);
  const site = d.options.sites.find((s) => String(s.id) === filters.siteId);
  const recompute = async () => { setQueued(null); if (await run.go(() => api.post('/bi/execution/captures', { date: d.date, ...(filters.projectId ? { projectId: Number(filters.projectId) } : {}) }, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } }))) setQueued(t('queuedOf', { date: fmtDate(d.date), scope: project ? `${project.code} ${project.name}` : t('scopeAll') })); };
  return <section aria-labelledby="ex-h" data-testid="bi-execution" className="fin-page fin-masters bi-ex" data-tab={tab}>
    <PageHeader id="ex-h" title={title}
      subtitle={d.lastCapturedAt ? t('asOf', { date: fmtDate(d.date), time: dateTime(d.lastCapturedAt) }) : t('notCaptured')}
      actions={d.can.run && <button type="button" className="btn" onClick={recompute} disabled={run.busy} aria-busy={run.busy || undefined} data-testid="ex-recompute">{run.busy ? t('recomputing') : t('recompute')}</button>} />
    {queued && <p role="status" data-testid="ex-queued">{queued}</p>}
    <FormErrors error={run.error} testid="ex-run-errors" />
    <div role="tablist" aria-label={t('title')} className="tabs" data-testid="ex-tabs">
      {['overview', 'valuation'].map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} aria-controls="ex-panel" className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => go({ tab: k === 'overview' ? '' : k })}>{t(`tab.${k}`)}</button>)}
    </div>
    <Filters options={d.options} search={search} date={badDate ? filters.date : d.date} error={dateError} />
    {dateError && <FormErrors error={dateError} labels={{ date: t('f.date') }} testid="ex-date-errors" action={<button type="button" className="btn" onClick={() => go({ date: '' })} data-testid="ex-today">{t('today')}</button>} />}
    <p className="muted" data-testid="ex-scope">{t('scope', { project: project ? `${project.code} ${project.name}` : filters.projectId ? t('f.otherProject') : t('scopeAll'), site: site ? `${site.code} ${site.name}` : filters.siteId ? t('f.otherSite') : t('f.allSites'), date: fmtDate(d.date), n: d.tiles.sitesReporting })}</p>
    <div id="ex-panel" role="tabpanel" aria-label={t(`tab.${tab}`)}>
      {tab === 'overview' ? <Overview d={d} /> : <Valuation search={search} date={d.date} canExport={d.can.export} />}
    </div>
  </section>;
}
