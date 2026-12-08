import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { Region, Summary, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, fmtRs, iv, saveCsv } from './api.js';
import { Act, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkPeriod } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stock ledger / item card (part 16.01, FR-03): every movement of an item with the running balance; an entry is never changed, a wrong one is corrected by a reversing entry.
// P447: the item, store and period are kept in the address (a reload, a shared link and Back show the same; the balances list and the dashboard open it on an item). A period that ends before it
// starts is said and not asked for. The page says when it was read and what it shows (the item and its unit, the store or all, the period). With a store chosen the opening balance comes first
// and the foot shows opening + in − out against the closing balance; the entries are named by their row header; a cut list is said. Reversing an entry asks the reason on the page (no browser
// prompt) and keeps it when the server refuses. The CSV names the item and period and says when it is ready. Balances, rates and values stay the server's.
export default function StockLedgerPage() {
  const t = useT('inv'); usePageTitle(t('ledgerTitle')); const [a, setA] = useAddressParams({ itemId: '', storeId: '', from: '', to: '' }); const act = useInvAct();
  const found = checkPeriod(a); const ok = Object.keys(found).length === 0; const f = { itemId: a.itemId, storeId: a.storeId, from: a.from, to: a.to };
  const iq = useQuery({ queryKey: ['inv', 'items-pick'], queryFn: () => iv.items(''), retry: false }); const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false });
  const q = useQuery({ queryKey: ['inv', 'card', f], queryFn: () => iv.card(f), enabled: Boolean(a.itemId) && ok, retry: false, placeholderData: (x) => (x && String(x.item.id) === a.itemId ? x : undefined) });
  if (iq.error?.status === 403 || q.error?.status === 403) return <NoPermission what={t('ledgerTitle')} permission="inv.stock.view" />;
  const d = q.data; const err = ok ? null : mineOf(t, found);
  const store = (sq.data ?? []).find((s) => String(s.id) === a.storeId);
  // a person without inv.stock.values gets no rate or value from the server: the rupee columns are then left out of the table and the CSV, not shown empty under a ₹ heading
  const money = Boolean(d) && (d.rows.some((l) => l.value != null || l.rate != null) || d.opening?.value != null);
  const exportCsv = () => act.run('csv', async () => saveCsv(`stock-ledger-${d.item.code}-${d.from ?? 'start'}-to-${d.to}.csv`, [[t('entry'), t('date'), t('store'), t('bin'), t('batch'), t('type'), t('in'), t('out'), ...(money ? [t('rateRs'), t('valueRs')] : []), t('balance'), ...(money ? [t('balanceValue')] : [])], ...d.rows.map((l) => [l.docNo, l.date, l.store, l.bin ?? '', [l.batch, l.serial].filter(Boolean).join(' '), t(`tx.${l.type}`), l.qtyIn, l.qtyOut, ...(money ? [l.rate == null ? '' : l.rate / 100, l.value == null ? '' : l.value / 100] : []), l.balanceQty, ...(money ? [l.balanceValue == null ? '' : l.balanceValue / 100] : [])])]), t('cls.fileReady'));
  const withOpening = Boolean(d && a.storeId && a.from);
  const closing = d && d.rows.length ? d.rows[d.rows.length - 1].balanceQty : d?.opening.qty;
  const worked = d ? Math.round(((withOpening ? d.opening.qty : 0) + d.totals.qtyIn - d.totals.qtyOut) * 1000) / 1000 : null;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="lg-h" data-testid="inv-lg"><PageHeader id="lg-h" title={t('ledgerTitle')} subtitle={t('ledgerIntro')} />
      <Related t={t} links={[{ to: '/inv/balances', text: t('balancesTitle'), testid: 'lg-balances' }, { to: '/inv/dashboard', text: t('dashTitle'), testid: 'lg-dash' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('ledgerTitle')} data-testid="lg-params"><div className="form-grid">
        <Field label={t('item')} name="itemId"><select id="lg-item-i" value={a.itemId} onChange={(ev) => setA({ itemId: ev.target.value })} data-testid="lg-item"><option value="">{t('choose')}</option>{(iq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name}</option>)}</select></Field>
        <Field label={t('store')} name="storeId"><select id="lg-store-i" value={a.storeId} onChange={(ev) => setA({ storeId: ev.target.value })} data-testid="lg-store"><option value="">{t('allStores')}</option>{(sq.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</select></Field>
        <Field label={t('from')} name="from" error={err}><input id="lg-from-i" type="date" value={a.from} onChange={(ev) => setA({ from: ev.target.value })} data-testid="lg-from" /></Field>
        <Field label={t('to')} name="to" error={err}><input id="lg-to-i" type="date" value={a.to} onChange={(ev) => setA({ to: ev.target.value })} data-testid="lg-to" /></Field></div>
        {!ok && <Summary t={t} error={err} fieldOf={{ from: ['lg-from-i', t('from')], to: ['lg-to-i', t('to')] }} fallback="lg-h" testid="lg-period-error" />}</form>
      {!a.itemId ? <p className="muted" data-testid="lg-pick">{t('pickItem')}</p> : !d && !ok ? null : q.isPending ? <Skeleton label={t('ledgerTitle')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : <>
          <AsOf query={q} t={t} testid="lg-asof" />
          <h2 data-testid="lg-item-h">{d.item.code} {d.item.name} <span className="muted">({t('unitIs', { uom: d.item.uom })})</span></h2>
          <p className="muted" data-testid="lg-scope">{store ? `${store.code} · ${store.name}` : t('allStores')} · {d.from ? fmtDate(d.from) : t('fromStart')} – {fmtDate(d.to)}{money ? ` · ${t('valuesInRs')}` : ''}{!a.storeId ? ` · ${t('balancePerStore')}` : ''}</p>
          <Said t={t} act={act} fallback="lg-h" testid="lg" />
          <Why t={t} act={act} titles={Object.fromEntries(d.rows.map((l) => [`rev-${l.id}`, `${t('reverse')} ${l.docNo}`]))} send={(k, reason) => iv.reverse(Number(k.slice(4)), reason).then((x) => { act.setNote(t('reversedDone')); return x; })} testid="lg-why" />
          {d.rows.length === 0 && !withOpening ? <section aria-labelledby="lg-empty-h" data-testid="lg-empty"><h3 id="lg-empty-h">{t('emptyTitle')}</h3><p className="muted">{t('ledgerEmpty')}</p><Related t={t} links={[{ to: '/inv/posting', text: t('postingTitle'), testid: 'lg-empty-posting' }]} testid="lg-empty-links" /></section>
            : <>
              <p className="muted" data-testid="lg-count">{t('entriesShown', { n: d.rows.length })}</p>
              <Region label={`${t('ledgerTitle')} · ${d.item.code}`} testid="lg-region"><table className="data-table" data-testid="lg-table"><caption className="sr-only">{t('ledgerTitle')} · {d.item.code} {d.item.name}</caption><thead><tr><th scope="col">{t('entry')}</th><th scope="col">{t('date')}</th><th scope="col">{t('store')}</th><th scope="col">{t('bin')}</th><th scope="col">{t('batch')}</th><th scope="col">{t('type')}</th><th scope="col" className="num">{t('in')}</th><th scope="col" className="num">{t('out')}</th>{money && <><th scope="col" className="num">{t('rateRs')}</th><th scope="col" className="num">{t('valueRs')}</th></>}<th scope="col" className="num">{t('balance')}</th>{money && <th scope="col" className="num">{t('balanceValue')}</th>}<th scope="col"><span className="sr-only">{t('reverse')}</span></th></tr></thead>
                <tbody>{withOpening && <tr data-testid="lg-opening"><th scope="row" colSpan={money ? 10 : 8}>{t('opening')} ({fmtDate(d.from)})</th><td className="num" data-testid="lg-opening-qty">{fmtQty(d.opening.qty)}</td>{money && <td className="num">{fmtRs(d.opening.value)}</td>}<td /></tr>}
                  {d.rows.map((l) => <tr key={l.id} data-testid="lg-row" data-type={l.type}><th scope="row">{l.docNo}</th><td>{fmtDate(l.date)}</td><td>{l.store}</td><td>{l.bin}</td><td>{l.batch}{l.serial}</td><td>{t(`tx.${l.type}`)}{l.reversed && <span className="muted"> · {t('reversed')}</span>}</td><td className="num">{l.qtyIn ? fmtQty(l.qtyIn) : ''}</td><td className="num">{l.qtyOut ? fmtQty(l.qtyOut) : ''}</td>{money && <><td className="num">{fmtRs(l.rate)}</td><td className="num">{fmtRs(l.value)}</td></>}<td className="num" data-testid="lg-balance">{fmtQty(l.balanceQty)}</td>{money && <td className="num">{fmtRs(l.balanceValue)}</td>}
                    <td>{d.canReverse && l.type !== 'REVERSAL' && !l.reversed && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`rev-${l.id}`)} aria-label={`${t('reverse')} ${l.docNo}`} data-testid="lg-reverse">{t('reverse')}</button>}</td></tr>)}</tbody>
                <tfoot><tr><th scope="row" colSpan={6}>{t('total')}</th><td className="num" data-testid="lg-in">{fmtQty(d.totals.qtyIn)}</td><td className="num" data-testid="lg-out">{fmtQty(d.totals.qtyOut)}</td><td colSpan={money ? 5 : 2} /></tr></tfoot></table></Region>
              {a.storeId && <p data-testid="lg-reconcile" className={worked === closing ? 'muted' : 'field-error'} role={worked === closing ? undefined : 'alert'}>{t('reconcile', { opening: fmtQty(withOpening ? d.opening.qty : 0), in: fmtQty(d.totals.qtyIn), out: fmtQty(d.totals.qtyOut), closing: fmtQty(closing), uom: d.item.uom })}{worked === closing ? ` ${t('reconcileOk')}` : ` ${t('reconcileOff', { worked: fmtQty(worked) })}`}</p>}
              {d.truncated && <p className="muted" data-testid="lg-truncated">{t('truncated')}</p>}
              <div className="pr-actions pr-big pr-form no-print"><Act t={t} act={act} k="csv" label={t('exportCsv')} onClick={exportCsv} testid="lg-export" /></div></>}</>}
    </section>
  );
}
