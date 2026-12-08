import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, fmtQty, pc } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf } from '../bd/cls.js';
import { Region, useAddressParams } from '../site/records-parts.jsx';
import { Related } from './proc-parts.jsx';

// Open PO and delivery tracker (part 15.05, FR-06, FR-09): every open delivery by due date with the days overdue, filtered by project or overdue only, and the delivery performance of each vendor (on time, quantity, quality) from the receipts.
// P425: the project and the overdue-only choice are kept in the address; the tracker says when it was read and what it shows (the project and whether only overdue lines); each tile is the server's
// count and the table's foot counts the rows shown and those overdue, so the two can be compared; each delivery has its order as the row header and says late or on track in words as well as
// colour; the vendor performance has the vendor as the row header; both tables scroll on a phone. What is open, overdue and the percentages stay the server's.
export default function PoTrackerPage() {
  const t = useT('proc'); usePageTitle(t('o.trackerTitle'));
  const [a, setA] = useAddressParams({ projectId: '', overdue: '' }); const overdue = a.overdue === '1';
  const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: pc.projects, retry: false });
  const qs = [a.projectId && `projectId=${a.projectId}`, overdue && 'overdueOnly=true'].filter(Boolean).join('&');
  const q = useQuery({ queryKey: ['proc', 'po-tracker', qs], queryFn: () => pc.tracker(qs), retry: false });
  const fq = useQuery({ queryKey: ['proc', 'po-perf'], queryFn: pc.performance, retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('o.trackerTitle')} permission="proc.purchase_order.view" />;
  if (q.isPending) return <Skeleton label={t('o.trackerTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const projects = pq.data ?? [];
  const project = projects.find((p) => String(p.id) === a.projectId);
  const late = d.rows.filter((x) => x.overdue).length;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="trk-h" data-testid="proc-po-tracker"><PageHeader id="trk-h" title={t('o.trackerTitle')} subtitle={t('o.trackerIntro')} />
      <Related t={t} links={[{ to: '/proc/purchase-orders', text: t('o.title'), testid: 'trk-to-pos' }, { to: '/proc/expediting', text: t('x.dashTitle'), testid: 'trk-to-xd' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('o.trackerTitle')}>
        <div className="form-grid">
          <Field label={t('o.project')} name="projectId"><select id="trk-project-i" value={a.projectId} onChange={(e) => setA({ projectId: e.target.value })} data-testid="trk-project"><option value="">{t('o.all')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field>
          <label className="pr-check"><input type="checkbox" checked={overdue} onChange={(e) => setA({ overdue: e.target.checked ? '1' : '' })} data-testid="trk-overdue" /> {t('o.overdueOnly')}</label>
        </div>
      </form>
      <AsOf query={q} t={t} testid="trk-asof" />
      <p className="muted" data-testid="trk-scope">{project ? `${project.code} · ${project.name}` : t('o.all')}{overdue ? ` · ${t('o.overdueOnly')}` : ''}</p>
      <KpiRow label={t('o.trackerTitle')} testid="trk-summary">
        <KpiTile kind="count" label={t('o.openDeliveries')} value={d.summary.open} testid="trk-open-tile" valueTestid="trk-open" />
        <KpiTile kind="count" tone={d.summary.overdue ? 'error' : 'neutral'} label={t('o.overdueDeliveries')} value={d.summary.overdue} testid="trk-overdue-n-tile" valueTestid="trk-overdue-n" />
        <KpiTile kind="count" label={t('o.openOrders')} value={d.summary.orders} testid="trk-orders-tile" valueTestid="trk-orders" />
        <KpiTile kind="count" tone={d.summary.unacknowledged ? 'warning' : 'neutral'} label={t('o.unacknowledged')} value={d.summary.unacknowledged} testid="trk-unack-tile" valueTestid="trk-unack" />
      </KpiRow>
      {d.rows.length === 0 ? <p className="muted" data-testid="trk-empty">{t('o.trackerEmpty')}</p> : (
        <Region label={t('o.trackerTitle')} testid="trk-region"><table className="data-table" data-testid="trk-table"><caption className="sr-only">{t('o.trackerTitle')}</caption><thead><tr><th scope="col">{t('o.order')}</th><th scope="col">{t('o.dueDate')}</th><th scope="col">{t('o.vendor')}</th><th scope="col">{t('o.item')}</th><th scope="col" className="num">{t('o.qty')}</th><th scope="col" className="num">{t('o.received')}</th><th scope="col" className="num">{t('o.balance')}</th><th scope="col">{t('o.days')}</th></tr></thead>
          <tbody>{d.rows.map((x, i) => <tr key={i} data-testid="trk-row" data-overdue={x.overdue ? '1' : '0'}><th scope="row"><Link to={`/proc/purchase-orders?id=${x.poId}`}>{x.docNo}</Link> {!x.acknowledged && <StatusBadge status="RETURNED" label={t('o.notAck')} />}</th><td>{fmtDate(x.dueDate)}</td><td>{x.vendor}</td><td>{x.lineNo}. {x.description}</td><td className="num">{fmtQty(x.qty)} {x.uom}</td><td className="num">{fmtQty(x.receivedQty)}</td><td className="num" data-testid="trk-balance">{fmtQty(x.balanceQty)} {x.uom}</td><td>{x.overdue ? <StatusBadge status="REJECTED" label={t('o.lateBy', { n: x.daysOverdue })} /> : t('o.onTrack')}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">{t('cls.shown')}</th><td data-testid="trk-shown">{d.rows.length}</td><th scope="row" colSpan={5} className="num">{t('o.overdueDeliveries')}</th><td data-testid="trk-shown-late">{late}</td></tr></tfoot></table></Region>)}
      {fq.data && fq.data.length > 0 && <Region label={t('o.performance')} testid="trk-perf-region"><table className="data-table" data-testid="trk-performance"><caption>{t('o.performance')}</caption><thead><tr><th scope="col">{t('o.vendor')}</th><th scope="col" className="num">{t('o.orders')}</th><th scope="col" className="num">{t('o.receipts')}</th><th scope="col" className="num">{t('o.onTimePct')}</th><th scope="col" className="num">{t('o.qtyPct')}</th><th scope="col" className="num">{t('o.qualityPct')}</th></tr></thead>
        <tbody>{fq.data.map((v) => <tr key={v.vendorId} data-testid="trk-perf-row"><th scope="row">{v.name}</th><td className="num">{v.orders}</td><td className="num">{v.receipts}</td><td className="num">{v.onTimePct == null ? '—' : `${v.onTimePct}%`}</td><td className="num">{v.quantityPct == null ? '—' : `${v.quantityPct}%`}</td><td className="num">{v.qualityPct == null ? '—' : `${v.qualityPct}%`}</td></tr>)}</tbody></table></Region>}
    </section>
  );
}
