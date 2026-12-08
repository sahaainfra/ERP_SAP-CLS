import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, fmtRs, ro, saveCsv } from './api.js';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stock Ageing and Non-moving, with Redeployment Opportunities (part 16.07, FR-03): stock by the age of its receipt, items that have not been issued for a long time, and other stores that are short of the same item.
// P473: the tab, the store and the class are kept in the address (a reload or Back shows the same report), named with the time the figures were read; the tabs are 44 px links that say which is open. The table
// foot adds the quantity and value up again and checks them against the server's bucket totals, a difference said. The chart is drawn with tokens and also said in words; the CSV names the filter and says
// when it is ready; a redeployment opens a transfer request from the store that has it.
const BUCKETS = ['0-30', '31-90', '91-180', '181-365', '>365'];
const sum = (rows, k) => rows.reduce((s, x) => s + Number(x[k] || 0), 0);
function Chart({ t, totals }) {
  const max = Math.max(1, ...totals.map((b) => b.qty)); return (
    <figure className="mdm-panel" data-testid="ageing-chart" aria-labelledby="ag-chart-h"><h2 id="ag-chart-h">{t('ag.chartTitle')}</h2>
      <ul className="iv-bars" aria-label={t('ag.chartLabel')}>{totals.map((b) => <li key={b.label} className="iv-bar" data-testid={`ageing-bucket-${b.label}`}><span>{b.label} {t('tr.days')}</span><span className="iv-bar-track" aria-hidden="true"><span className="iv-bar-fill" style={{ inlineSize: `${(b.qty / max) * 100}%` }} /></span><span className="num">{fmtQty(b.qty)}{b.value != null ? ` · ${fmtRs(b.value)}` : ''}</span></li>)}</ul></figure>
  );
}
export default function AgeingPage() {
  const t = useT('inv'); usePageTitle(t('ag.title')); const session = useSession(); const perms = session.data?.permissions ?? []; const [p, setP] = useAddress({ tab: 'ageing', store: '', class: '' }); const tab = p.tab === 'redeploy' ? 'redeploy' : 'ageing'; const cls = p.class; const storeId = p.store; const act = useInvAct();
  const oq = useQuery({ queryKey: ['inv', 'reorder-options'], queryFn: ro.options, retry: false }); const aq = useQuery({ queryKey: ['inv', 'ageing', cls, storeId], queryFn: () => ro.ageing({ class: cls, storeId }), retry: false, enabled: tab === 'ageing' }); const rq = useQuery({ queryKey: ['inv', 'redeploy'], queryFn: ro.redeploy, retry: false, enabled: tab === 'redeploy' });
  const q = tab === 'ageing' ? aq : rq; if (q.error?.status === 403) return <NoPermission what={t('ag.title')} permission="inv.ageing.view" />; const d = aq.data; const rd = rq.data; const stores = oq.data?.stores ?? []; const store = stores.find((s) => String(s.id) === String(storeId));
  const scope = t('ag.scope', { store: store ? `${store.code} · ${store.name}` : t('tr.allStores'), cls: cls ? t(`ag.c.${cls}`) : t('ag.allClasses') });
  const csv = () => act.run('csv', async () => saveCsv(`stock-ageing-${store ? store.code : 'all'}${cls ? `-${cls.toLowerCase()}` : ''}.csv`, [[t('tr.store'), t('item'), t('i.qty'), t('uom'), ...BUCKETS, t('ag.lastIssue'), t('ag.class'), t('r.value')], ...d.rows.map((r) => [r.store, r.item, r.qty, r.uom, ...r.buckets, r.lastIssue ?? '', r.class, r.value == null ? '' : r.value / 100])]), t('cls.fileReady'));
  const rows = d?.rows ?? []; const units = new Set(rows.map((r) => r.uom)); const valued = rows.every((r) => r.value != null);
  const off = d && rows.length > 0 && (Math.abs(sum(rows, 'qty') - sum(d.totals, 'qty')) > 0.001 || (valued && d.totals.every((b) => b.value != null) && Math.abs(sum(rows, 'value') - sum(d.totals, 'value')) > 0.5));
  const tabTo = (k) => `/inv/ageing?tab=${k}${storeId ? `&store=${storeId}` : ''}${cls ? `&class=${cls}` : ''}`;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ag-h" data-testid="ageing"><PageHeader id="ag-h" title={t('ag.title')} subtitle={t('ag.intro')} />
      <nav className="pr-actions pr-big no-print" aria-label={t('ag.title')}>{[['ageing', 'ag.tabAgeing'], ['redeploy', 'ag.tabRedeploy']].map(([k, l]) => <Link key={k} to={tabTo(k)} className={`st-tab${tab === k ? ' is-current' : ''}`} aria-current={tab === k ? 'page' : undefined} data-testid={`ageing-tab-${k}`}>{t(l)}</Link>)}</nav>
      <Related t={t} links={[{ to: '/inv/reorder-suggestions', text: t('rs.title'), testid: 'ageing-suggestions' }, { to: '/inv/transfers', text: t('tr.title'), testid: 'ageing-transfers' }]} />
      {tab === 'ageing' && <div className="mdm-panel pr-form no-print"><Said t={t} act={act} fieldOf={{}} fallback="ag-h" testid="ageing" />
        <div className="form-grid"><Field label={t('tr.store')} name="storeId" error={null}><select id="ageing-store-i" value={storeId} onChange={(ev) => setP('store', ev.target.value)} data-testid="ageing-store"><option value="">{t('tr.allStores')}</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
          <Field label={t('ag.class')} name="class" error={null}><select id="ageing-class-i" value={cls} onChange={(ev) => setP('class', ev.target.value)} data-testid="ageing-class"><option value="">{t('ag.allClasses')}</option>{['ACTIVE', 'SLOW', 'NON_MOVING'].map((c) => <option key={c} value={c}>{t(`ag.c.${c}`)}</option>)}</select></Field></div>
        {rows.length > 0 && perms.includes('inv.ageing.export') && <div className="pr-actions pr-big"><Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="ageing-export" /></div>}</div>}
      {tab === 'ageing' && <p className="muted" data-testid="ageing-scope">{scope}</p>}
      <AsOf query={q} t={t} testid="ageing-asof" />
      {q.isPending ? <Skeleton label={t('ag.title')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : tab === 'ageing' ? (rows.length === 0 ? <div className="mdm-panel" data-testid="ageing-empty"><h2>{t('ag.emptyTitle')}</h2><p>{t('ag.emptyBody')}</p></div> : (<>
        <ul className="kpi-row iv-rows-reset" aria-label={t('ag.title')} data-testid="ageing-kpis">{[['nonMoving', 'NON_MOVING'], ['slow', 'SLOW'], ['active', 'ACTIVE']].map(([k, c]) => <li key={k}><div className="kpi-tile" data-testid={`ageing-kpi-${k}`}><span className="kpi-value">{d.counts[k]}</span><span className="kpi-label">{t(`ag.c.${c}`)}</span></div></li>)}</ul>
        <p className="muted">{t('ag.rule', { slow: d.slowDays, dead: d.nonMovingDays })}</p><Chart t={t} totals={d.totals} />
        {off && <p className="mdm-banner" role="alert" data-testid="ageing-off">{t('i.totalsDiffer')}</p>}
        <Region label={t('ag.title')} testid="ageing-table-region"><table className="data-table" data-testid="ageing-table"><caption>{t('ag.title')} <span className="muted">({rows.length})</span></caption><thead><tr><th scope="col">{t('tr.store')}</th><th scope="col">{t('item')}</th><th scope="col" className="num">{t('i.qty')}</th>{BUCKETS.map((b) => <th key={b} scope="col" className="num">{b}</th>)}<th scope="col">{t('ag.lastIssue')}</th><th scope="col">{t('ag.class')}</th><th scope="col" className="num">{t('r.value')}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={`${r.storeId}-${r.itemId}`} className={r.class === 'NON_MOVING' ? 'is-warn' : ''} data-testid={`ageing-row-${r.store}-${r.itemId}`}><td data-label={t('tr.store')}>{r.store}</td><th scope="row" data-label={t('item')}>{r.item}</th><td className="num" data-label={t('i.qty')}>{fmtQty(r.qty)} {r.uom}</td>{r.buckets.map((b, i) => <td key={BUCKETS[i]} className="num" data-label={BUCKETS[i]}>{fmtQty(b)}</td>)}<td data-label={t('ag.lastIssue')}>{r.lastIssue ? fmtDate(r.lastIssue) : t('ag.never')}</td><td data-label={t('ag.class')}>{t(`ag.c.${r.class}`)}</td><td className="num" data-label={t('r.value')}>{r.value == null ? '—' : fmtRs(r.value)}</td></tr>)}</tbody>
          {rows.length > 1 && <tfoot><tr data-testid="ageing-total"><th scope="row" colSpan={2}>{t('total')}</th><td className="num">{units.size === 1 ? `${fmtQty(sum(rows, 'qty'))} ${[...units][0]}` : '—'}</td>{BUCKETS.map((b, i) => <td key={b} className="num">{units.size === 1 ? fmtQty(rows.reduce((s, r) => s + Number(r.buckets[i] || 0), 0)) : '—'}</td>)}<td /><td /><td className="num">{valued ? fmtRs(sum(rows, 'value')) : '—'}</td></tr></tfoot>}</table></Region></>)
      ) : (rd.rows.length === 0 ? <div className="mdm-panel" data-testid="redeploy-empty"><h2>{t('ag.rdEmptyTitle')}</h2><p>{t('ag.rdEmptyBody')}</p></div> : (
        <Region label={t('ag.tabRedeploy')} testid="redeploy-table-region"><table className="data-table" data-testid="redeploy-table"><caption>{t('ag.tabRedeploy')} <span className="muted">({rd.rows.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col">{t('tr.from')}</th><th scope="col">{t('ag.class')}</th><th scope="col">{t('tr.to')}</th><th scope="col" className="num">{t('ag.shortBy')}</th><th scope="col" className="num">{t('ag.canMove')}</th><th scope="col" className="num">{t('r.value')}</th><th scope="col"><span className="sr-only">{t('ag.transfer')}</span></th></tr></thead>
          <tbody>{rd.rows.map((r) => <tr key={`${r.fromStoreId}-${r.toStoreId}-${r.itemId}`} data-testid={`redeploy-row-${r.fromStore}-${r.toStore}`}><th scope="row" data-label={t('item')}>{r.item}</th><td data-label={t('tr.from')}>{r.fromStore}</td><td data-label={t('ag.class')}>{t(`ag.c.${r.class}`)} · {r.daysSinceMove} {t('tr.days')}</td><td data-label={t('tr.to')}>{r.toStore}{r.betweenProjects ? ` · ${t('tr.betweenProjects')}` : ''}</td><td className="num" data-label={t('ag.shortBy')}>{fmtQty(r.shortBy)}</td><td className="num" data-label={t('ag.canMove')}>{fmtQty(r.qty)} {r.uom}</td><td className="num" data-label={t('r.value')}>{r.value == null ? '—' : fmtRs(r.value)}</td><td>{perms.includes('inv.transfer.create') && <Link to="/inv/transfer-new" className="st-tab" data-testid={`redeploy-transfer-${r.fromStore}-${r.toStore}`}>{t('ag.transfer')}</Link>}</td></tr>)}</tbody>
          {rd.rows.length > 1 && rd.rows.every((r) => r.value != null) && <tfoot><tr data-testid="redeploy-total"><th scope="row" colSpan={6}>{t('total')}</th><td className="num">{fmtRs(sum(rd.rows, 'value'))}</td><td /></tr></tfoot>}</table></Region>))}
    </section>
  );
}
