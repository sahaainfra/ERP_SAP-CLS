import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { LEVEL_TONE, fmtDate, fmtQty, pc, procFile } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, useAddressParams } from '../site/records-parts.jsx';
import { Act, Related, Said } from './proc-parts.jsx';

// Shortage Heat-map and Long-Lead Items (part 15.02, FR-05, FR-06): for the latest run of a project (or the one named), every item against every week of the horizon, coloured by how short it is (short; critical when the order-by date has passed or the
// item is long-lead), and the long-lead materials with their lead time, order-by date, days left to it and the supplier's capacity. Exports to Excel, CSV and PDF.
// P416: the project and run are kept in the address; the map says when it was read and which run it shows; each cell says its level in words as well as colour; the net shortage of each week is summed
// from the rows the server sent (the chart's figures, also shown as a table by the chart); the exports say why they failed, have a working label and are never sent twice; the tables have row headers
// and scroll on a phone. The netting, the levels and who may export stay the server's.
export default function MrpHeatmapPage() {
  const t = useT('proc'); usePageTitle(t('p.heatmapTitle'));
  const [a, setA] = useAddressParams({ projectId: '', runId: '' }); const named = Number(a.runId) || null;
  const pq = useQuery({ queryKey: ['proc', 'mrp-projects'], queryFn: pc.mrpProjects, retry: false }); const act = useAct('proc');
  const projects = pq.data ?? []; const pid = a.projectId || (projects[0] ? String(projects[0].id) : '');
  const rq = useQuery({ queryKey: ['proc', 'runs', pid], queryFn: () => pc.runs(pid), enabled: Boolean(pid) && !named, retry: false });
  const runId = named ?? (rq.data ?? []).find((x) => x.status === 'COMPLETED' || x.status === 'CLOSED')?.id ?? null;
  const hq = useQuery({ queryKey: ['proc', 'heatmap', runId], queryFn: () => pc.heatmap(runId), enabled: Boolean(runId), retry: false });
  const lq = useQuery({ queryKey: ['proc', 'long-lead', runId], queryFn: () => pc.longLead(runId), enabled: Boolean(runId), retry: false });
  if (pq.error?.status === 403 || hq.error?.status === 403) return <NoPermission what={t('p.heatmapTitle')} permission="proc.run.view" />;
  if (pq.isPending) return <Skeleton label={t('p.heatmapTitle')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const h = hq.data; const l = lq.data;
  const exp = (kind, format) => act.run(`${kind}-${format}`, () => procFile(`/runs/${runId}/export?kind=${kind}&format=${format}`, { name: `${kind.toLowerCase()}.${format}`, t }), t('cls.fileReady'));
  const perWeek = h ? h.weeks.map((_, i) => h.items.reduce((n, it) => n + it.weeks[i].net, 0)) : [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="hm-h" data-testid="proc-heatmap">
      <PageHeader id="hm-h" title={t('p.heatmapTitle')} subtitle={t('p.heatmapIntro')} />
      <Related t={t} links={[{ to: '/proc/mrp', text: t('p.mrpTitle'), testid: 'hm-to-mrp' }, { to: runId ? `/proc/mrp-proposals?runId=${runId}` : '/proc/mrp-proposals', text: t('p.proposals'), testid: 'hm-to-proposals' }, { to: '/proc/item-params', text: t('p.paramsTitle'), testid: 'hm-to-params' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('p.params')}><div className="form-grid"><Field label={t('p.project')} name="projectId"><select id="hm-project-i" value={pid} onChange={(e) => setA({ projectId: e.target.value, runId: '' })} data-testid="hm-project">{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field></div></form>
      {projects.length === 0 && <div className="mdm-panel" data-testid="hm-no-project"><h2>{t('p.noProject')}</h2><p className="muted">{t('p.noProjectBody')}</p></div>}
      {rq.isError && <ErrorState error={rq.error} onRetry={rq.refetch} />}
      {pid && !runId && rq.isSuccess && <div className="mdm-panel" data-testid="hm-empty"><h2>{t('p.noRunYet')}</h2><p className="muted">{t('p.noRunYetBody')}</p><Link to="/proc/mrp" className="st-tab">{t('p.mrpTitle')}</Link></div>}
      {hq.isPending && runId && <Skeleton label={t('p.heatmapTitle')} rows={5} />}{hq.isError && hq.error?.status !== 403 && <ErrorState error={hq.error} onRetry={hq.refetch} />}
      <Said t={t} act={act} fallback="hm-h" testid="hm" />
      {h && (
        <>
          <p data-testid="hm-run">{t('p.ofRun')} <Link to={`/proc/mrp?id=${h.run.id}`} className="st-tab">{h.run.docNo}</Link> · {t('p.runAt')} {h.run.runAt ? fmtDate(h.run.runAt.slice(0, 10)) : '—'}</p>
          <AsOf query={hq} t={t} testid="hm-asof" />
          <KpiRow label={t('p.heatmapTitle')} testid="hm-tiles"><KpiTile kind="count" label={t('p.itemsN')} value={h.totals.items} testid="hm-items" /><KpiTile kind="count" label={t('p.itemsShort')} value={h.totals.short} testid="hm-short" /><KpiTile kind="count" tone={h.totals.critical > 0 ? 'error' : 'neutral'} label={t('p.itemsCritical')} value={h.totals.critical} testid="hm-critical" /></KpiRow>
          {h.run.can.export && <div className="pr-actions no-print">{['xlsx', 'csv', 'pdf'].map((f) => <Act key={f} t={t} act={act} k={`HEATMAP-${f}`} label={f.toUpperCase()} onClick={() => exp('HEATMAP', f)} testid={`hm-export-${f}`} />)}</div>}
          <section className="mdm-panel" aria-labelledby="hm-chart-h" data-testid="hm-chart"><h2 id="hm-chart-h">{t('p.shortByWeek')}</h2><Chart type="bar" data={{ categories: h.weeks.map((w) => w.slice(5)), series: [{ name: t('p.net'), values: perWeek }] }} title={t('p.shortByWeek')} /></section>
          {h.items.length === 0 ? <p className="muted" data-testid="hm-none">{t('p.nothingNeededBody')}</p> : (
            <Region label={t('p.heatmap')} testid="hm-grid-region"><table className="data-table" data-testid="hm-grid"><caption>{t('p.heatmap')}</caption>
              <thead><tr><th scope="col">{t('p.item')}</th>{h.weeks.map((w) => <th key={w} scope="col" className="num">{w.slice(5)}</th>)}<th scope="col" className="num">{t('p.totalShort')}</th></tr></thead>
              <tbody>{h.items.map((it) => <tr key={it.itemId} data-testid="hm-row"><th scope="row">{it.code} · {it.name} {it.longLead && <StatusBadge status="RETURNED" label={t('p.longLead')} />}</th>{it.weeks.map((w) => <td key={w.weekStart} className="num" data-testid="hm-cell" data-level={w.level} title={`${t(`p.lvl.${w.level}`)}: ${t('p.gross')} ${fmtQty(w.gross)}, ${t('p.net')} ${fmtQty(w.net)}`}>{w.level === 'NONE' ? '' : w.net > 0 ? <StatusBadge status={LEVEL_TONE[w.level]} label={`${fmtQty(w.net)}`} /> : <span className="muted">{fmtQty(w.gross)}</span>}{w.level !== 'NONE' && <span className="sr-only"> {t(`p.lvl.${w.level}`)}</span>}</td>)}<td className="num"><strong>{fmtQty(it.totalShort)} {it.uom}</strong></td></tr>)}</tbody>
              <tfoot><tr data-testid="hm-week-totals"><th scope="row">{t('hm.weekNet')}</th>{perWeek.map((n, i) => <td key={h.weeks[i]} className="num" data-testid="hm-week-total">{fmtQty(n)}</td>)}<td /></tr></tfoot></table></Region>
          )}
          <p className="muted small">{t('p.legend')}</p>
        </>
      )}
      {l && (
        <section className="mdm-panel" aria-labelledby="ll-h" data-testid="ll-panel"><h2 id="ll-h">{t('p.longLeadTitle')}</h2>
          {l.rows.length === 0 ? <p className="muted" data-testid="ll-empty">{t('p.noLongLead')}</p> : (
            <Region label={t('p.longLeadTitle')} testid="ll-grid-region"><table className="data-table" data-testid="ll-grid"><caption className="sr-only">{t('p.longLeadTitle')}</caption><thead><tr><th scope="col">{t('p.item')}</th><th scope="col" className="num">{t('p.leadDays')}</th><th scope="col" className="num">{t('p.totalShort')}</th><th scope="col">{t('p.requiredBy')}</th><th scope="col">{t('p.orderBy')}</th><th scope="col" className="num">{t('p.daysToOrder')}</th><th scope="col">{t('p.supplier')}</th><th scope="col">{t('p.capacity')}</th></tr></thead>
              <tbody>{l.rows.map((x) => <tr key={x.itemId} data-testid="ll-row" data-late={x.late ? '1' : '0'}><th scope="row">{x.code} · {x.name}</th><td className="num">{x.leadDays}</td><td className="num">{fmtQty(x.totalShort)} {x.uom}</td><td>{x.requiredBy ? fmtDate(x.requiredBy) : '—'}</td><td>{x.orderBy ? fmtDate(x.orderBy) : '—'}</td><td className="num">{x.daysToOrder == null ? '—' : x.late ? <StatusBadge status="REJECTED" label={t('p.daysLate', { n: -x.daysToOrder })} /> : x.daysToOrder}</td><td>{x.vendor ?? '—'}</td><td>{x.capacityNote ?? '—'}</td></tr>)}</tbody></table></Region>
          )}
          {l.run.can.export && <div className="pr-actions no-print">{['xlsx', 'csv', 'pdf'].map((f) => <Act key={f} t={t} act={act} k={`LONG_LEAD-${f}`} label={f.toUpperCase()} onClick={() => exp('LONG_LEAD', f)} testid={`ll-export-${f}`} />)}</div>}
        </section>
      )}
    </section>
  );
}
