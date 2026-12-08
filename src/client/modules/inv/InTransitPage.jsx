import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, fmtRs, saveCsv, tr } from './api.js';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// In-Transit Stock Ageing (part 16.05, FR-04): what has left a store and is not yet in another, or is held as a discrepancy, with its age and value; every row opens its transfer.
// P466: the store is kept in the address (a reload or Back shows the same report) and named with the time the figures were read. The ageing bands and the totals stay the server's; the table foot adds
// the rows up again (on the road and held) and the bands' lines are checked against the rows, a difference said. A row beyond the alert days is marked in words as well as colour. The CSV names the store
// and says when it is ready.
const sum = (rows, k) => rows.reduce((s, x) => s + Number(x[k] || 0), 0);
export default function InTransitPage() {
  const t = useT('inv'); usePageTitle(t('tr.reportTitle')); const session = useSession(); const perms = session.data?.permissions ?? []; const [p, setP] = useAddress({ store: '' }); const storeId = p.store; const act = useInvAct();
  const oq = useQuery({ queryKey: ['inv', 'transfer-options'], queryFn: tr.options, retry: false }); const rq = useQuery({ queryKey: ['inv', 'in-transit', storeId], queryFn: () => tr.inTransit(storeId ? { storeId } : {}), retry: false });
  if (rq.error?.status === 403) return <NoPermission what={t('tr.reportTitle')} permission="inv.transfer.view" />;
  const d = rq.data; const rows = d?.rows ?? []; const store = (oq.data?.stores ?? []).find((s) => String(s.id) === String(storeId));
  const bandLines = (d?.ageing ?? []).reduce((s, b) => s + Number(b.lines || 0), 0); const off = d && rows.length > 0 && bandLines !== rows.length;
  const csv = () => act.run('csv', async () => saveCsv(`in-transit-${store?.code ?? 'all'}.csv`, [[t('tr.title'), t('item'), t('tr.from'), t('tr.to'), t('tr.dispatched'), t('tr.age'), t('tr.onTheRoad'), t('tr.held'), t('r.valueRs')], ...rows.map((x) => [x.docNo, x.item, x.from, x.to, x.dispatchDate, x.ageDays, x.onTheRoadQty, x.heldQty, x.value == null ? '' : x.value / 100])]), t('cls.fileReady'));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="it-h" data-testid="in-transit"><PageHeader id="it-h" title={t('tr.reportTitle')} subtitle={t('tr.reportIntro')} />
      <Related t={t} links={[{ to: '/inv/transfers?transit=1', text: t('tr.title'), testid: 'it-transfers' }]} />
      <form className="mdm-panel pr-form no-print" aria-label={t('tr.reportParams')} onSubmit={(ev) => ev.preventDefault()}>
        <Said t={t} act={act} fieldOf={{}} fallback="it-h" testid="it" />
        <div className="form-grid"><Field label={t('tr.store')} name="storeId" error={null}><select id="it-store-i" value={storeId} onChange={(ev) => setP('store', ev.target.value)} data-testid="it-store"><option value="">{t('tr.allStores')}</option>{(oq.data?.stores ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field></div>
        {rows.length > 0 && perms.includes('inv.transfer.export') && <div className="pr-actions pr-big"><Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="it-export" /></div>}</form>
      <p className="muted" data-testid="it-scope">{t('tr.reportScope', { store: store ? `${store.code} · ${store.name}` : t('tr.allStores') })}</p>
      <AsOf query={rq} t={t} testid="it-asof" />
      {rq.isPending ? <Skeleton label={t('tr.reportTitle')} rows={3} /> : rq.isError ? <ErrorState error={rq.error} onRetry={rq.refetch} /> : rows.length === 0 ? <div className="mdm-panel" data-testid="it-empty"><h2>{t('tr.itEmptyTitle')}</h2><p>{t('tr.itEmptyBody')}</p></div> : (<>
        <ul className="kpi-row iv-rows-reset" aria-label={t('tr.ageing')} data-testid="it-ageing">{d.ageing.map((b) => <li key={b.label}><div className="kpi-tile" data-testid={`it-bucket-${b.label}`}><span className="kpi-value">{b.lines}</span><span className="kpi-label">{t('tr.bandOf', { label: b.label })} · {fmtQty(b.qty)}{b.value != null ? ` · ${fmtRs(b.value)}` : ''}</span></div></li>)}</ul>
        <p data-testid="it-totals">{t('tr.totalsLine', { n: d.totals.transfers, o: d.totals.overdue, days: d.alertDays })}{d.totals.value != null ? ` · ${fmtRs(d.totals.value)}` : ''}</p>
        {off && <p className="mdm-banner" role="alert" data-testid="it-off">{t('i.totalsDiffer')}</p>}
        <Region label={t('tr.reportTitle')} testid="it-table-region"><table className="data-table" data-testid="it-table"><caption>{t('tr.reportTitle')} <span className="muted">({rows.length})</span></caption><thead><tr><th scope="col">{t('tr.title')}</th><th scope="col">{t('item')}</th><th scope="col">{t('tr.from')}</th><th scope="col">{t('tr.to')}</th><th scope="col">{t('tr.dispatched')}</th><th scope="col" className="num">{t('tr.ageDays')}</th><th scope="col" className="num">{t('tr.onTheRoad')}</th><th scope="col" className="num">{t('tr.held')}</th><th scope="col" className="num">{t('r.valueRs')}</th></tr></thead>
          <tbody>{rows.map((x, i) => { const late = x.ageDays > d.alertDays; return <tr key={i} className={late ? 'is-warn' : ''} data-testid={`it-row-${i}`}><th scope="row" data-label={t('tr.title')}><Link to={`/inv/transfers?id=${x.transferId}`}>{x.docNo}</Link></th><td data-label={t('item')}>{x.item}</td><td data-label={t('tr.from')}>{x.from}</td><td data-label={t('tr.to')}>{x.to}</td><td data-label={t('tr.dispatched')}>{x.dispatchDate ? fmtDate(x.dispatchDate) : '—'}</td><td className="num" data-label={t('tr.ageDays')}>{x.ageDays}{late ? ` · ${t('tr.late')}` : ''}</td><td className="num" data-label={t('tr.onTheRoad')}>{fmtQty(x.onTheRoadQty)}</td><td className="num" data-label={t('tr.held')}>{fmtQty(x.heldQty)}</td><td className="num" data-label={t('r.valueRs')}>{x.value == null ? '—' : fmtRs(x.value)}</td></tr>; })}</tbody>
          {rows.length > 1 && <tfoot><tr data-testid="it-total"><th scope="row" colSpan={6}>{t('total')}</th><td className="num">{fmtQty(sum(rows, 'onTheRoadQty'))}</td><td className="num">{fmtQty(sum(rows, 'heldQty'))}</td><td className="num">{rows.some((x) => x.value == null) ? '—' : fmtRs(sum(rows, 'value'))}</td></tr></tfoot>}</table></Region></>)}
    </section>
  );
}
