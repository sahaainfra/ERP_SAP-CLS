import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, iv } from './api.js';
import { Act, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkReservation } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stock balances (part 16.01, FR-04, FR-06): by item, store, bin, batch and owner, with available, reserved, under inspection and in transit; reservations against work authorisations, material requests and transfers.
// P446: the list keeps its search, sort and page in the address (ListReport) and Back returns to it; a row opens the item's ledger. The active reservations say when they were read and how many
// there are, each named by its row header; releasing one asks the reason on the page (no browser prompt) and keeps it when the server refuses; a new reservation is checked before it is sent
// (store, item, a quantity above zero with 3 decimals, the source number), each problem linked to its field, and what was typed stays. The free stock and the allocation stay the server's.
/** A balance opens the ledger of its item in its store (P446: the list gave no item, so the ledger opened empty). */
const ledgerOf = (x) => `/inv/ledger?itemId=${x.itemId ?? ''}${x.storeId ? `&storeId=${x.storeId}` : ''}`;
const BLANK = { storeId: '', itemId: '', qty: '', sourceType: 'WORK_AUTHORISATION', sourceId: '' };

export default function StockBalancesPage() {
  const t = useT('inv'); usePageTitle(t('balancesTitle')); const session = useSession(); const perms = session.data?.permissions ?? []; const act = useInvAct(); const [r, setR] = useState(BLANK);
  const rq = useQuery({ queryKey: ['inv', 'reservations'], queryFn: () => iv.reservations({ status: 'ACTIVE' }), retry: false }); const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false }); const iq = useQuery({ queryKey: ['inv', 'items-pick'], queryFn: () => iv.items(''), retry: false });
  if (rq.error?.status === 403) return <NoPermission what={t('balancesTitle')} permission="inv.reservation.view" />;
  const canReserve = perms.includes('inv.reservation.reserve');
  const reserve = async () => {
    const found = checkReservation(r); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('reserve', () => iv.reserve({ storeId: Number(r.storeId), itemId: Number(r.itemId), qty: Number(r.qty), sourceType: r.sourceType, sourceId: r.sourceId.trim() }), t('reserved'))) setR({ ...r, qty: '', sourceId: '' });
  };
  const fieldOf = { storeId: ['sb-r-store-i', t('store')], itemId: ['sb-r-item-i', t('item')], qty: ['sb-r-qty-i', t('qty')], sourceType: ['sb-r-type-i', t('source')], sourceId: ['sb-r-source-i', t('sourceNo')] };
  const rows = rq.data ?? [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sb-h" data-testid="inv-sb"><PageHeader id="sb-h" title={t('balancesTitle')} subtitle={t('balancesIntro')} />
      <Related t={t} links={[{ to: '/inv/ledger', text: t('ledgerTitle'), testid: 'sb-ledger' }, { to: '/inv/dashboard', text: t('dashTitle'), testid: 'sb-dash' }, { to: '/inv/posting', text: t('postingTitle'), testid: 'sb-posting', show: perms.includes('inv.stock.post') }]} />
      <p className="muted" data-testid="sb-units">{t('balancesUnits')}</p>
      <ListReport listCode="inv.balances" endpoint="/inv/balances" exportEndpoint="/ui/lists/inv.balances/export" title={t('balancesTitle')} session={session.data} rowHref={ledgerOf} onOpen={(x) => navigateTo(ledgerOf(x))} cardFields={['itemCode', 'item', 'store', 'onHand', 'available']} empty={{ title: t('balancesEmptyTitle'), text: t('balancesEmptyBody') }} address />
      <h2 id="sb-res-h">{t('reservations')} {rq.isSuccess && <span className="muted" data-testid="sb-res-count">({rows.length})</span>}</h2>
      {rq.isPending ? <Skeleton label={t('reservations')} rows={2} /> : rq.isError ? <ErrorState error={rq.error} onRetry={rq.refetch} /> : <>
        <AsOf query={rq} t={t} testid="sb-asof" />
        {rows.length === 0 ? <p className="muted" data-testid="sb-res-none">{t('noReservations')}</p>
          : <Region label={t('reservations')} testid="sb-res-region"><table className="data-table" data-testid="sb-reservations"><caption className="sr-only">{t('reservations')}</caption><thead><tr><th scope="col">{t('reservation')}</th><th scope="col">{t('item')}</th><th scope="col">{t('store')}</th><th scope="col" className="num">{t('qty')}</th><th scope="col">{t('source')}</th><th scope="col">{t('neededBy')}</th><th scope="col"><span className="sr-only">{t('release')}</span></th></tr></thead>
            <tbody>{rows.map((x) => <tr key={x.id} data-testid="sb-res"><th scope="row">{x.docNo}</th><td>{x.item.code} {x.item.name}</td><td>{x.store}</td><td className="num">{fmtQty(x.qty)}</td><td>{t(`src.${x.sourceType}`)} {x.sourceId}</td><td>{x.neededBy ? fmtDate(x.neededBy) : '—'}</td>
              <td>{x.can.release && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`release-${x.id}`)} aria-label={`${t('release')} ${x.docNo}`} data-testid="sb-release">{t('release')}</button>}</td></tr>)}</tbody></table></Region>}</>}
      <Why t={t} act={act} titles={Object.fromEntries(rows.map((x) => [`release-${x.id}`, `${t('release')} ${x.docNo}`]))} send={(k, reason) => iv.release(Number(k.slice(8)), reason).then((x) => { act.setNote(t('released')); return x; })} testid="sb-why" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="sb-h" testid="sb" />
      {canReserve && <section className="mdm-panel no-print pr-form" aria-labelledby="sb-reserve-h" data-testid="sb-reserve"><h2 id="sb-reserve-h">{t('newReservation')}</h2><div className="form-grid">
        <Field label={t('store')} name="storeId" error={act.error}><select id="sb-r-store-i" value={r.storeId} onChange={(ev) => setR({ ...r, storeId: ev.target.value })} data-testid="sb-r-store"><option value="">{t('choose')}</option>{(sq.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label={t('item')} name="itemId" error={act.error}><select id="sb-r-item-i" value={r.itemId} onChange={(ev) => setR({ ...r, itemId: ev.target.value })} data-testid="sb-r-item"><option value="">{t('choose')}</option>{(iq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name} ({i.base_uom})</option>)}</select></Field>
        <Field label={t('qty')} name="qty" error={act.error}><input id="sb-r-qty-i" type="number" min="0" step="0.001" inputMode="decimal" value={r.qty} onChange={(ev) => setR({ ...r, qty: ev.target.value })} data-testid="sb-r-qty" /></Field>
        <Field label={t('source')} name="sourceType" error={act.error}><select id="sb-r-type-i" value={r.sourceType} onChange={(ev) => setR({ ...r, sourceType: ev.target.value })} data-testid="sb-r-type">{['WORK_AUTHORISATION', 'MATERIAL_REQUEST', 'TRANSFER', 'OTHER'].map((k) => <option key={k} value={k}>{t(`src.${k}`)}</option>)}</select></Field>
        <Field label={t('sourceNo')} name="sourceId" error={act.error}><input id="sb-r-source-i" value={r.sourceId} maxLength={60} onChange={(ev) => setR({ ...r, sourceId: ev.target.value })} data-testid="sb-r-source" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="reserve" label={t('reserve')} onClick={reserve} testid="sb-r-save" /></div></section>}
    </section>
  );
}
