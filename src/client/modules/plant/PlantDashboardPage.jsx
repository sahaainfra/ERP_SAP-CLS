import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { AsOf } from '../bd/cls.js';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, pl } from './api.js';
import { ExportButton, FilterPanel, RecordTable } from './PlantParts.jsx';
import { Related, useAddress } from './plant-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';
import OverviewSwitch from '../../platform/dashboard/OverviewSwitch.jsx';

// Plant dashboard (part 17.01): the fleet by status, utilisation, breakdowns, certificates that have expired or expire soon, the machines that cannot be put to work, and what waits for approval.
// Every tile and chart opens the machines or certificates behind it; the server works every figure out from the register inside the data scope of the person.
// P486: the project, the site and the records opened are kept in the address (a reload, a shared link or Back shows the same view). The page says its scope, the day and when it was read; the tiles that
// need a decision come first (on a phone too); the fleet by status is checked against the fleet count; the records say how many of how many are shown; an export says it is ready or why it failed.
const RANK = { bad: 0, warn: 1, ok: 2, good: 2, neutral: 3 };
const n = (r) => Number(r.value ?? r.count ?? 0);
function PlantDashboardPageClassic() {
  const t = useT('plant'); usePageTitle(t('dashTitle')); const [a, set] = useAddress({ projectId: '', siteId: '', open: '' }); const f = { projectId: a.projectId, siteId: a.siteId }; const open = a.open || null;
  const q = useQuery({ queryKey: ['plant', 'dash', f], queryFn: () => pl.dashboard(f), retry: false, placeholderData: (x) => x }); const tq = useQuery({ queryKey: ['plant', 'tasks'], queryFn: pl.myTasks, retry: false });
  const dq = useQuery({ queryKey: ['plant', 'drill', f, open], queryFn: () => pl.drill({ ...f, kind: open }), enabled: Boolean(open), retry: false });
  const toggle = (kind) => set('open', open === kind ? '' : kind);
  if (q.error?.status === 403) return <NoPermission what={t('dashTitle')} permission="plant.equipment.view" />;
  if (q.isPending) return <Skeleton label={t('dashTitle')} rows={5} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const k = d.kpis;
  const tiles = [
    ['fleet', t('tileFleet'), k.fleet.count, 'neutral', t('fleetHint', { o: k.fleet.owned, h: k.fleet.hired, s: k.fleet.subcontractor }), 'fleet'],
    ['util', t('tileUtil'), k.utilisation.pct == null ? '—' : `${k.utilisation.pct}%`, k.utilisation.status, t('utilHint', { d: k.utilisation.deployed, w: k.utilisation.working, t: k.utilisation.target }), 'DEPLOYED'],
    ['available', t('tileAvailable'), k.available.count, 'neutral', '', 'AVAILABLE'], ['breakdown', t('tileBreakdown'), k.breakdown.count, k.breakdown.status, '', 'BREAKDOWN'], ['maintenance', t('tileMaintenance'), k.maintenance.count, 'neutral', '', 'UNDER_MAINTENANCE'],
    ['expired', t('tileExpired'), k.expired.count, k.expired.status, k.nonCompliant.blocks ? t('blocksHint') : t('warnsHint'), 'expired'], ['expiring', t('tileExpiring'), k.expiring.count, k.expiring.status, t('withinDays', { n: k.expiring.days }), 'expiring'],
    ['noncompliant', t('tileNonCompliant'), k.nonCompliant.count, k.nonCompliant.status, t('missingHint', { n: k.nonCompliant.missing }), 'nonCompliant'], ['pending', t('tilePending'), k.pendingApprovals.count, k.pendingApprovals.count > 0 ? 'warn' : 'neutral', '', 'pending'],
  ].map((x, i) => [...x, i]).sort((x, y) => (RANK[x[3]] ?? 3) - (RANK[y[3]] ?? 3) || x[6] - y[6]);
  const attention = tiles.filter((x) => x[3] === 'bad' || x[3] === 'warn').length;
  const queues = Object.values(d.queues); const stateSum = d.charts.byState.reduce((s, r) => s + n(r), 0); const off = k.fleet.count > 0 && stateSum !== k.fleet.count;
  const scope = d.project ? `${d.project.code} · ${d.project.name}` : t('allProjects');
  return (
    <section className="hr-cls bd-pages" aria-labelledby="pd-h" data-testid="plant-pd"><PageHeader id="pd-h" title={t('dashTitle')} subtitle={t('dashIntro')} />
      <p data-testid="pd-scope">{t('dashScope', { scope, day: fmtDate(d.today) })}</p>
      <AsOf query={q} t={t} testid="pd-asof" />
      <FilterPanel value={f} onChange={(v) => { set('projectId', v.projectId); set('siteId', v.siteId); set('open', ''); }} />
      <Related t={t} links={[{ to: '/approvals', text: `${t('myActions')}${tq.data != null ? ` (${tq.data})` : ''}`, testid: 'pd-my' }, { to: '/plant/equipment', text: t('registerTitle'), testid: 'pd-register' }, { to: '/plant/equipment/new', text: t('newTitle'), testid: 'pd-new' }, { to: '/plant/requisitions', text: t('rqTitle'), testid: 'pd-rq' }]} testid="pd-related" />
      {d.canExport && <div className="pr-actions pr-big no-print"><ExportButton query={{ ...f, kind: 'register' }} name="equipment-register.csv" /></div>}
      <p role="status" data-testid="pd-attention">{attention ? t('attentionN', { n: attention }) : t('attentionNone')}</p>
      <KpiRow data-testid="pd-tiles" label={t('keyFigures')}>{tiles.map(([id, label, value, status, hint, kind]) => <div key={id} className="tile-wrap pl-tile" data-status={status}><Tile label={label} value={value} status={status === 'warn' ? 'neutral' : status} hint={status === 'warn' ? [t('watch'), hint].filter(Boolean).join(' · ') : hint} testId={`pd-${id}`} /><button type="button" className="btn" onClick={() => toggle(kind)} aria-expanded={open === kind} aria-controls="pd-drill" aria-label={`${t('records')}: ${label}`} data-testid={`pd-open-${id}`}>{t('records')}</button></div>)}</KpiRow>
      {open && <section id="pd-drill" className="mdm-panel" aria-labelledby="pd-drill-h" data-testid="pd-drill"><div className="pr-actions"><h2 id="pd-drill-h">{dq.data?.title ?? t('records')}</h2><button type="button" className="btn" onClick={() => set('open', '')} data-testid="pd-drill-close">{t('cls.close')}</button></div>{dq.isPending ? <Skeleton label={t('records')} rows={3} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : <><p className="muted small" data-testid="pd-shown">{t('shown', { n: dq.data.rows.length, total: dq.data.total })}</p><RecordTable rows={dq.data.rows} caption={dq.data.title} />{d.canExport && <div className="pr-actions pr-big no-print"><ExportButton query={{ ...f, kind: open }} name={`plant-${open}.csv`} testId="pd-export-drill" /></div>}</>}</section>}
      <section className="mdm-panel" aria-labelledby="pd-alerts-h" data-testid="pd-alerts"><h2 id="pd-alerts-h">{t('alerts')}</h2>{d.alerts.length === 0 ? <p className="muted" data-testid="pd-alerts-empty">{t('noAlerts')}</p> : <ul className="pl-list">{d.alerts.map((x) => <li key={x.code} data-testid="pd-alert" className={x.level === 'bad' ? 'field-error' : ''}><button type="button" className="btn" onClick={() => set('open', x.drill)}>{x.text}</button></li>)}</ul>}</section>
      <h2>{t('queues')}</h2>
      <div className="pl-grid" data-testid="pd-queues">{queues.map((qq) => <section key={qq.label} className="mdm-panel" aria-label={qq.label} data-testid="pd-queue"><h3>{qq.label} <strong data-testid="pd-queue-count">{qq.count}</strong></h3>
        {qq.records.length === 0 ? <p className="muted">{t('queueEmpty')}</p> : <><ul className="pl-list">{qq.records.map((r, i) => <li key={`${r.id}-${i}`}><Link to={r.link}>{r.docNo}</Link> {r.label}{r.note ? <span className="muted small"> · {r.note}</span> : null}{r.ageDays != null ? <span className="muted small"> · {t('daysN', { n: r.ageDays })}</span> : null}</li>)}</ul>{qq.count > qq.records.length && <p className="muted small">{t('shown', { n: qq.records.length, total: qq.count })}</p>}</>}
        <div className="pr-actions pr-big no-print"><button type="button" className="btn" onClick={() => set('open', qq.drill)} aria-label={`${t('records')}: ${qq.label}`}>{t('records')}</button></div></section>)}</div>
      {k.fleet.count === 0 ? <div className="mdm-panel" data-testid="pd-empty"><h2>{t('emptyTitle')}</h2><p className="muted">{t('emptyBody')}</p><Link to="/plant/equipment/new" className="btn">{t('newTitle')}</Link></div>
        : <div className="pl-grid">
          <section className="mdm-panel" aria-labelledby="pd-st-h"><h2 id="pd-st-h">{t('byState')}</h2><Bars rows={d.charts.byState} format={(x) => String(x)} testId="pd-bars-state" label={t('byState')} />{off && <p className="field-error" role="alert" data-testid="pd-state-off">{t('stateOff', { sum: stateSum, fleet: k.fleet.count })}</p>}</section>
          <section className="mdm-panel" aria-labelledby="pd-ow-h"><h2 id="pd-ow-h">{t('byOwnership')}</h2><Bars rows={d.charts.byOwnership} format={(x) => String(x)} testId="pd-bars-own" label={t('byOwnership')} /></section>
          <section className="mdm-panel" aria-labelledby="pd-cl-h"><h2 id="pd-cl-h">{t('byClass')}</h2><Bars rows={d.charts.byClass} format={(x) => String(x)} testId="pd-bars-class" label={t('byClass')} /></section>
          <section className="mdm-panel" aria-labelledby="pd-ex-h"><h2 id="pd-ex-h">{t('expiryByMonth')}</h2><Bars rows={d.charts.expiryByMonth} format={(x) => String(x)} testId="pd-bars-expiry" label={t('expiryByMonth')} /></section></div>}
    </section>
  );
}

/** With ff.ui.p16605 the overview page of cards (part 166.5), else the page as it was. */
export default function PlantDashboardPage() {
  return <OverviewSwitch code="ov-plant" heading="Plant Dashboard" intro="The fleet, its utilisation, breakdowns and documents about to expire, from the plant dashboard service." Classic={PlantDashboardPageClassic} />;
}
