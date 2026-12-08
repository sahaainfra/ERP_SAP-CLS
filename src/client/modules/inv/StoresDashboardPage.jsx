import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, fmtQty, fmtRs, iv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import OverviewSwitch from '../../platform/dashboard/OverviewSwitch.jsx';
import { AsOf } from '../bd/cls.js';
import { Region, useAddressParams } from '../site/records-parts.jsx';
import { Related } from './inv-cls.jsx';

// Stores dashboard (part 16.01): stock value by store, items below their reorder level, the age of the stock, what waits for approval, the latest movements and the state of the books (balances against the ledger).
// P444: the project is kept in the address (a reload, a shared link and Back show the same) and the page says when it was read and what it covers (the project or every store the person may see,
// values in rupees). The decision figures come first (on a phone too): items below their reorder level, what waits for approval and the books, then value. Each tile opens the records behind it;
// a value the role may not see says so instead of a figure, apart from a zero. Each chart has the exact table under it whose foot adds up to the tile, and draws no bar for zero; a project with
// no store says so once. Every figure stays the server's.
function StoresDashboardPageClassic() {
  const t = useT('inv'); usePageTitle(t('dashTitle')); const [a, setA] = useAddressParams({ projectId: '' });
  const pq = useQuery({ queryKey: ['inv', 'projects'], queryFn: iv.projects, retry: false }); const q = useQuery({ queryKey: ['inv', 'dash', a.projectId], queryFn: () => iv.dashboard({ projectId: a.projectId }), retry: false, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('dashTitle')} permission="inv.stock.view" />;
  if (q.isPending) return <Skeleton label={t('dashTitle')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const k = d.tiles; const project = (pq.data ?? []).find((p) => String(p.id) === a.projectId);
  const noValue = <span className="muted small">{t('valuesHidden')}</span>;
  const inBars = (rows) => rows.filter((r) => (r.value ?? 0) !== 0);
  const storeSum = d.byStore.reduce((s, x) => s + (x.value ?? 0), 0);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sd-h" data-testid="inv-sd"><PageHeader id="sd-h" title={<>{t('dashTitle')}{project ? ` · ${project.code}` : ''}</>} subtitle={t('dashIntro')} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('dashTitle')} data-testid="sd-params"><div className="form-grid">
        <Field label={t('project')} name="projectId"><select id="sd-project-i" value={a.projectId} onChange={(ev) => setA({ projectId: ev.target.value })} data-testid="sd-project"><option value="">{t('allProjects')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field></div></form>
      <AsOf query={q} t={t} testid="sd-asof" />
      <p className="muted" data-testid="sd-scope">{project ? `${project.code} · ${project.name}` : t('allStoresSeen')}{d.canValues ? ` · ${t('valuesInRs')}` : ''}</p>
      <KpiRow label={t('dashTitle')} testid="sd-tiles">
        <KpiTile kind="risk" tone={k.belowReorder ? 'bad' : 'ok'} label={t('tileReorder')} value={k.belowReorder} testid="sd-reorder-tile" valueTestid="sd-reorder"><span className="muted small">{t('itemsUnit')}</span></KpiTile>
        <KpiTile kind="count" tone={k.pendingApprovals ? 'warning' : 'neutral'} label={t('tilePending')} value={k.pendingApprovals} to="/approvals" testid="sd-pending-tile" valueTestid="sd-pending"><span className="muted small">{t('pendingSplit', { stores: d.pending.stores, adj: d.pending.adjustments })}</span></KpiTile>
        {k.integrityProblems != null && <KpiTile kind="risk" tone={k.integrityProblems ? 'bad' : 'ok'} label={t('tileBooks')} value={k.integrityProblems === 0 ? t('booksOk') : k.integrityProblems} testid="sd-books-tile" valueTestid="sd-books" />}
        <KpiTile kind="money" label={t('tileValue')} value={k.totalValue == null ? '—' : fmtRs(k.totalValue)} to={d.canValues ? '/inv/valuation' : undefined} testid="sd-value-tile" valueTestid="sd-value">{k.totalValue == null && noValue}</KpiTile>
        <KpiTile kind="count" label={t('tileStores')} value={k.stores} to="/inv/stores" testid="sd-stores-tile" valueTestid="sd-stores" />
        <KpiTile kind="count" label={t('tileReserved')} value={k.reservedLines} to="/inv/balances" testid="sd-reserved-tile" valueTestid="sd-reserved"><span className="muted small">{t('linesUnit')}</span></KpiTile>
      </KpiRow>
      {d.integrity?.length > 0 && <p className="field-error" role="alert" data-testid="sd-integrity">{t('booksProblem', { n: d.integrity.length })}</p>}
      <Related t={t} links={[{ to: '/inv/stores', text: t('storesTitle'), testid: 'sd-l-stores' }, { to: '/inv/balances', text: t('balancesTitle'), testid: 'sd-l-balances' }, { to: '/inv/ledger', text: t('ledgerTitle'), testid: 'sd-l-ledger' }, { to: '/inv/valuation', text: t('valuationTitle'), testid: 'sd-l-valuation', show: d.canValues }, { to: '/inv/adjustments', text: t('adjTitle'), testid: 'sd-l-adj' }]} />
      {d.byStore.length === 0 ? <section aria-labelledby="sd-empty-h" data-testid="sd-empty"><h2 id="sd-empty-h">{t('emptyTitle')}</h2><p className="muted">{project ? t('noStoreInProject') : t('emptyBody')}</p><Related t={t} links={[{ to: '/inv/stores?new=1', text: t('newStore'), testid: 'sd-new-store' }]} testid="sd-empty-links" /></section> : <>
        <h2 id="sd-reorder-h">{t('belowReorder')}</h2>
        {d.belowReorder.length === 0 ? <p className="muted" data-testid="sd-reorder-none">{t('nothingBelow')}</p>
          : <Region label={t('belowReorder')} testid="sd-reorder-region"><table className="data-table" data-testid="sd-reorder-table"><caption className="sr-only">{t('belowReorder')}</caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('freeNow')}</th><th scope="col" className="num">{t('reorderLevel')}</th></tr></thead>
            <tbody>{d.belowReorder.map((r) => <tr key={r.itemId} data-testid="sd-reorder-row"><th scope="row"><Link to={`/inv/ledger?itemId=${r.itemId}`}>{r.code} {r.name}</Link></th><td className="num">{fmtQty(r.free)} {r.uom}</td><td className="num">{fmtQty(r.reorderLevel)} {r.uom}</td></tr>)}</tbody></table></Region>}
        {d.canValues && <section className="mdm-panel" aria-labelledby="sd-bystore-h"><h2 id="sd-bystore-h">{t('valueByStore')}</h2>
          {inBars(d.byStore).length === 0 ? <p className="muted" data-testid="sd-bars-none">{t('noStockValue')}</p> : <Bars rows={inBars(d.byStore).map((s) => ({ key: s.id, label: `${s.code} ${s.name}`, value: s.value, link: `/inv/balances?q=${encodeURIComponent(s.code)}` }))} format={fmtRs} testId="sd-bars" label={t('valueByStore')} />}
          <Region label={t('valueByStore')} testid="sd-bystore-region"><table className="data-table" data-testid="sd-bystore"><caption className="sr-only">{t('valueByStore')}</caption><thead><tr><th scope="col">{t('store')}</th><th scope="col" className="num">{t('itemsHeld')}</th><th scope="col" className="num">{t('valueRs')}</th></tr></thead>
            <tbody>{d.byStore.map((s) => <tr key={s.id} data-testid="sd-bystore-row"><th scope="row">{s.code} {s.name}</th><td className="num">{s.items}</td><td className="num">{fmtRs(s.value)}</td></tr>)}</tbody>
            <tfoot><tr><th scope="row">{t('total')}</th><td /><td className="num" data-testid="sd-bystore-total">{fmtRs(storeSum)}</td></tr></tfoot></table></Region></section>}
        {d.canValues && <section className="mdm-panel" aria-labelledby="sd-age-h"><h2 id="sd-age-h">{t('ageing')}</h2>
          {inBars(d.ageing).length === 0 ? <p className="muted" data-testid="sd-age-none">{t('noStockValue')}</p> : <Bars rows={inBars(d.ageing).map((x) => ({ key: x.label, label: `${x.label} ${t('days')}`, value: x.value }))} format={fmtRs} testId="sd-age" label={t('ageing')} />}
          <Region label={t('ageing')} testid="sd-age-region"><table className="data-table" data-testid="sd-age-table"><caption className="sr-only">{t('ageing')}</caption><thead><tr><th scope="col">{t('ageBand')}</th><th scope="col" className="num">{t('stockLines')}</th><th scope="col" className="num">{t('valueRs')}</th></tr></thead>
            <tbody>{d.ageing.map((x) => <tr key={x.label} data-testid="sd-age-row"><th scope="row">{x.label} {t('days')}</th><td className="num">{x.lines}</td><td className="num">{fmtRs(x.value)}</td></tr>)}</tbody>
            <tfoot><tr><th scope="row">{t('total')}</th><td className="num">{d.ageing.reduce((s, x) => s + x.lines, 0)}</td><td className="num" data-testid="sd-age-total">{fmtRs(d.ageing.reduce((s, x) => s + (x.value ?? 0), 0))}</td></tr></tfoot></table></Region></section>}
        <h2>{t('recent')}</h2>
        {d.recent.length === 0 ? <p className="muted" data-testid="sd-recent-none">{t('noMovements')}</p>
          : <Region label={t('recent')} testid="sd-recent-region"><table className="data-table" data-testid="sd-recent"><caption className="sr-only">{t('recent')}</caption><thead><tr><th scope="col">{t('entry')}</th><th scope="col">{t('item')}</th><th scope="col">{t('store')}</th><th scope="col">{t('date')}</th><th scope="col" className="num">{t('in')}</th><th scope="col" className="num">{t('out')}</th></tr></thead>
            <tbody>{d.recent.map((l) => <tr key={l.id}><th scope="row">{l.docNo}</th><td>{l.item?.code} {l.item?.name}</td><td>{l.store}</td><td>{fmtDate(l.date)}</td><td className="num">{l.qtyIn ? fmtQty(l.qtyIn) : ''}</td><td className="num">{l.qtyOut ? fmtQty(l.qtyOut) : ''}</td></tr>)}</tbody></table></Region>}
      </>}
    </section>
  );
}

/** With ff.ui.p16605 the overview page of cards (part 166.5), else the page as it was. */
export default function StoresDashboardPage() {
  return <OverviewSwitch code="ov-stores" heading="Stores Dashboard" intro="Stock value, items below their reorder level, the age of the stock and what waits for approval, from the stores dashboard service." Classic={StoresDashboardPageClassic} />;
}
