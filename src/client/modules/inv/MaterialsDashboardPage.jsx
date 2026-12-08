import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, mm, today } from './api.js';
import { Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import { checkMmdPeriod } from './inv-checks.js';
import { ExportButton, FilterPanel, RecordTable, rs } from './MmdParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// Materials management dashboard (part 16.11, FR-01 to FR-04): inventory value, stock turns, items below reorder, receipts waiting for inspection, open material requests, issues today, transfers in transit, non-moving value, wastage against the allowed
// and the reconciliation status; the work queues; the alerts. Company, project and store views are the same page with different filters. Every tile opens the records it counts; the server works every figure out from the ledgers.
// P484: the filters and the open records are kept in the address (a reload, a shared link or Back shows the same view) and the period is checked before it is asked for. The page says which view and
// period it shows and when it was read; the tiles that need a decision come first (on a phone too); the records say how many of how many are shown; a queue's count is checked against its records;
// an export says it is ready or why it failed on the page. Figures stay the server's.
const pctText = (p) => (p == null ? '—' : `${p}%`);
const RANK = { bad: 0, warn: 1, ok: 2, good: 2, neutral: 3 };
const KEYS = { projectId: '', storeId: '', from: '', to: '', open: '' };

export default function MaterialsDashboardPage() {
  const t = useT('inv'); usePageTitle(t('md.title')); const act = useInvAct();
  const [a, set] = useAddress(KEYS); const f = { projectId: a.projectId, storeId: a.storeId, from: a.from, to: a.to }; const open = a.open || null;
  const found = checkMmdPeriod(f, { today: today() }); const ok = Object.keys(found).length === 0; const err = ok ? null : mineOf(t, found);
  const q = useQuery({ queryKey: ['inv', 'mm-dash', f], queryFn: () => mm.dashboard(f), retry: false, enabled: ok, placeholderData: (x) => x }); const tq = useQuery({ queryKey: ['inv', 'mm-tasks'], queryFn: mm.myTasks, retry: false });
  const dq = useQuery({ queryKey: ['inv', 'mm-drill', f, open], queryFn: () => mm.drill({ ...f, kind: open }), enabled: Boolean(open) && ok, retry: false });
  const setF = (v) => { Object.entries(v).forEach(([k, x]) => set(k, x)); set('open', ''); };
  const toggle = (kind) => set('open', open === kind ? '' : kind);
  if (q.error?.status === 403) return <NoPermission what={t('md.title')} permission="inv.dashboard.view" />;
  const head = <PageHeader id="md-h" title={t('md.title')} subtitle={t('md.intro')} />;
  const filters = <FilterPanel value={f} onChange={setF} error={err} />;
  if (!ok) return <section className="hr-cls bd-pages" aria-labelledby="md-h" data-testid="inv-md">{head}{filters}<p className="field-error" role="alert" data-testid="md-period-error">{Object.values(err.fields).join(' ')}</p></section>;
  if (q.isPending) return <Skeleton label={t('md.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const k = d.kpis; const rc = k.reconciliation;
  const tiles = [
    ['value', t('md.tileValue'), d.canValues ? rs(k.inventoryValue.value) : '—', k.inventoryValue.status, k.inventoryValue.reconciled ? t('md.ledgerAgrees', { n: k.inventoryValue.items }) : t('md.ledgerDiffers', { v: rs(k.inventoryValue.difference) }), 'inventory', k.inventoryValue.changePct == null ? null : t(k.inventoryValue.changePct > 0 ? 'md.upPct' : 'md.downPct', { n: Math.abs(k.inventoryValue.changePct) })],
    ['turns', t('md.tileTurns'), k.stockTurns.turns == null ? '—' : k.stockTurns.turns, k.stockTurns.status, t('md.targetAtLeast', { n: k.stockTurns.target }), 'inventory'],
    ['reorder', t('md.tileReorder'), k.belowReorder.count, k.belowReorder.status, t('md.outOfStock', { n: k.belowReorder.out }), 'belowReorder'],
    ['inspection', t('md.tileInspection'), k.pendingGrnInspections.count, k.pendingGrnInspections.status, t('md.lateOldest', { late: k.pendingGrnInspections.late, n: k.pendingGrnInspections.oldestDays }), 'pendingGrn'],
    ['mrs', t('md.tileMrs'), k.openMrs.count, k.openMrs.status, t('md.awaitingLate', { a: k.openMrs.awaiting, l: k.openMrs.late }), 'openMrs'],
    ['issues', t('md.tileIssues'), k.issuesToday.count, 'neutral', d.canValues ? rs(k.issuesToday.value) : '', 'issuesToday'],
    ['transit', t('md.tileTransit'), k.transfersInTransit.count, k.transfersInTransit.status, t('md.late', { n: k.transfersInTransit.late }), 'inTransit'],
    ['nonmoving', t('md.tileNonMoving'), d.canValues ? rs(k.nonMoving.value) : '—', k.nonMoving.status, t('md.nonMovingHint', { p: pctText(k.nonMoving.pct), t: k.nonMoving.target, d: k.nonMoving.days }), 'nonMoving'],
    ['wastage', t('md.tileWastage'), k.wastage.available ? pctText(k.wastage.pct) : '—', k.wastage.status, k.wastage.available ? t('md.wastageHint', { a: pctText(k.wastage.allowedPct), n: k.wastage.overAllowed }) : t('md.unavailable'), 'wastage'],
    ['recon', t('md.tileRecon'), rc.available ? t('md.ofSites', { a: rc.approved, n: rc.sites }) : '—', rc.available ? rc.status : 'neutral', rc.available ? t('md.reconHint', { p: rc.period, m: rc.missing }) : t('md.unavailable'), null],
  ].map((x, i) => [...x, i]).sort((x, y) => (RANK[x[3]] ?? 3) - (RANK[y[3]] ?? 3) || x[7] - y[7]);
  const attention = tiles.filter((x) => x[3] === 'bad' || x[3] === 'warn').length;
  const queues = Object.values(d.queues); const fq = { projectId: f.projectId, storeId: f.storeId, from: f.from, to: f.to };
  const view = d.view === 'store' ? `${t('md.viewStore')} ${d.store.code}` : d.view === 'project' ? `${t('md.viewProject')} ${d.project.code}` : t('md.viewCompany');
  return (
    <section className="hr-cls bd-pages" aria-labelledby="md-h" data-testid="inv-md">{head}
      <p data-testid="md-scope">{t('md.scope', { view, from: fmtDate(d.period.from), to: fmtDate(d.period.to) })}</p>
      <AsOf query={q} t={t} testid="md-asof" />
      {filters}
      <Related t={t} links={[{ to: '/approvals', text: `${t('md.myActions')}${tq.data != null ? ` (${tq.data})` : ''}`, testid: 'md-my' }, { to: '/inv/material-funnel', text: t('md.funnelTitle'), testid: 'md-funnel' }, { to: '/inv/dashboard', text: t('dashTitle'), testid: 'md-stock' }, { to: '/inv/wastage-trend', text: t('mc.trendTitle'), testid: 'md-wastage' }, ...(d.procurement ? [{ to: d.procurement.route, text: t('md.procurement', { a: d.procurement.openPrs, b: d.procurement.ordersAwaitingApproval, c: d.procurement.overdueDeliveries }), testid: 'md-proc' }] : [])]} testid="md-related" />
      <Said t={t} act={act} fallback="md-h" testid="md" />
      <p role="status" data-testid="md-attention">{attention ? t('md.attentionN', { n: attention }) : t('md.attentionNone')}</p>
      <KpiRow data-testid="md-tiles" label={t('md.tiles')}>{tiles.map(([id, label, value, status, hint, kind, extra]) => <div key={id} className="tile-wrap iv-tile" data-status={status}><Tile label={label} value={value} status={status === 'warn' ? 'neutral' : status} hint={status === 'warn' ? `${t('md.watch')} · ${hint}` : hint} testId={`md-${id}`} />{extra && <span className="muted small" data-testid="md-trend">{extra}</span>}
        {kind ? <button type="button" className="btn" onClick={() => toggle(kind)} aria-expanded={open === kind} aria-controls="md-drill" aria-label={`${t('md.records')}: ${label}`} data-testid={`md-open-${id}`}>{t('md.records')}</button> : <Link to="/inv/reconciliations" className="btn">{t('md.openList')}</Link>}</div>)}</KpiRow>
      {d.canExport && <div className="pr-actions pr-big no-print"><ExportButton act={act} query={{ ...fq, kind: 'kpis' }} name="materials-dashboard.csv" /></div>}
      {open && <section id="md-drill" className="mdm-panel" aria-labelledby="md-drill-h" data-testid="md-drill"><div className="pr-actions"><h2 id="md-drill-h">{dq.data?.title ?? t('md.records')}</h2><button type="button" className="btn" onClick={() => set('open', '')} data-testid="md-drill-close">{t('cls.close')}</button></div>{dq.isPending ? <Skeleton label={t('md.records')} rows={3} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : <><p className="muted small" data-testid="md-shown">{t('md.shown', { n: dq.data.rows.length, total: dq.data.total })}</p><RecordTable rows={dq.data.rows} caption={dq.data.title} />{d.canExport && <div className="pr-actions pr-big no-print"><ExportButton act={act} query={{ ...fq, kind: open }} name={`materials-${open}.csv`} testId="md-export-drill" /></div>}</>}</section>}
      <section className="mdm-panel" aria-labelledby="md-alerts-h" data-testid="md-alerts"><h2 id="md-alerts-h">{t('md.alerts')}</h2>{d.alerts.length === 0 ? <p className="muted" data-testid="md-alerts-empty">{t('md.noAlerts')}</p> : <ul className="iv-rows">{d.alerts.map((x) => <li key={x.code} data-testid="md-alert" className={x.level === 'bad' ? 'field-error' : ''}>{x.drill ? <button type="button" className="btn" onClick={() => set('open', x.drill)}>{x.text}</button> : <Link to={x.link}>{x.text}</Link>}</li>)}</ul>}</section>
      <h2>{t('md.queues')}</h2>
      <div className="iv-grid" data-testid="md-queues">{queues.map((qq) => <section key={qq.label} className="mdm-panel" aria-label={qq.label} data-testid="md-queue"><h3>{qq.label} <strong data-testid="md-queue-count">{qq.count}</strong></h3>
        {qq.records.length === 0 ? <p className="muted">{t('md.queueEmpty')}</p> : <><ul className="iv-rows">{qq.records.map((r) => <li key={r.id}><span><Link to={r.link}>{r.docNo}</Link> {r.label}{r.ageDays != null ? <span className="muted small"> · {t('md.daysN', { n: r.ageDays })}</span> : null}{r.late ? <span className="field-error small"> · {t('md.lateTag')}</span> : null}</span></li>)}</ul>{qq.count > qq.records.length && <p className="muted small" data-testid="md-queue-shown">{t('md.shown', { n: qq.records.length, total: qq.count })}</p>}</>}
        <div className="pr-actions pr-big no-print"><button type="button" className="btn" onClick={() => set('open', qq.drill)} aria-label={`${t('md.records')}: ${qq.label}`} data-testid={`md-queue-open-${qq.drill}`}>{t('md.records')}</button><Link to={qq.route} className="btn">{t('md.openList')}</Link></div></section>)}</div>
      {d.canValues && d.charts.valueByStore.length > 0 ? <div className="iv-grid"><section className="mdm-panel" aria-labelledby="md-vs-h"><h2 id="md-vs-h">{t('md.valueByStore')}</h2><Bars rows={d.charts.valueByStore.map((s) => ({ key: s.id, label: `${s.code} ${s.name}`, value: s.value, link: s.link }))} format={rs} testId="md-bars-store" label={t('md.valueByStore')} /></section>
        <section className="mdm-panel" aria-labelledby="md-vp-h"><h2 id="md-vp-h">{t('md.valueByProject')}</h2><Bars rows={d.charts.valueByProject.map((p) => ({ key: p.key, label: p.label, value: p.value }))} format={rs} testId="md-bars-project" label={t('md.valueByProject')} /></section></div>
        : <div className="mdm-panel" data-testid="md-empty"><h2>{t('md.emptyTitle')}</h2><p className="muted">{t('md.emptyBody')}</p><Link to="/inv/stores?new=1" className="btn">{t('newStore')}</Link></div>}
      {d.canValues && d.charts.valueTrend.length > 0 && <section className="mdm-panel" aria-labelledby="md-tr-h"><h2 id="md-tr-h">{t('md.trend')}</h2><Bars rows={d.charts.valueTrend.map((m) => ({ key: m.month, label: m.month, value: Math.max(0, m.value) }))} format={rs} testId="md-bars-trend" label={t('md.trend')} /></section>}
    </section>
  );
}
