import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { fmtQty, iv, today } from './api.js';
import { Act, Related, useInvAct } from './inv-cls.jsx';
import { checkMovement, parseOpeningLines } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stock posting and opening stock (part 16.01, FR-03, FR-08): a receipt, issue, return, scrap or transfer posted by hand with its reason until the receiving and issuing documents of the later parts post them, and the opening stock loaded from lines (all or nothing, once).
// P450: a movement is checked before it is sent (store, a different receiving store for a transfer, item, a quantity above zero with 3 decimals, a rate for a receipt or return, the date not after
// today, a reason of 5 or more), each problem said in a summary linked to its field; the unit of the item is shown with the quantity and the rate is per unit in rupees. Posting is asked first,
// naming the movement, because a posted entry is only corrected by a reversing one; it goes once with a working label, and what was typed stays when the server refuses. The opening lines are
// checked line by line before they are sent (the first wrong line is named) and loading them is asked first with the number of lines; the text stays when the server refuses any of them.
// The posted entries are listed with their running balance. Balances, rates and values stay the server's.
const KINDS = ['RECEIPT', 'ISSUE', 'RETURN', 'SCRAP', 'TRANSFER'];

export default function StockPostingPage() {
  const t = useT('inv'); usePageTitle(t('postingTitle')); const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false }); const iq = useQuery({ queryKey: ['inv', 'items-pick'], queryFn: () => iv.items(''), retry: false });
  const [f, setF] = useState({ kind: 'RECEIPT', storeId: '', toStoreId: '', itemId: '', qty: '', rate: '', batchNo: '', serialNo: '', date: today(), reason: '' }); const [paste, setPaste] = useState(''); const [out, setOut] = useState(null); const mv = useInvAct(); const op = useInvAct(); const set = (k, v) => setF({ ...f, [k]: v });
  if (sq.error?.status === 403) return <NoPermission what={t('postingTitle')} permission="inv.stock.post" />;
  if (sq.isPending || iq.isPending) return <Skeleton label={t('postingTitle')} rows={3} />;
  if (sq.isError) return <ErrorState error={sq.error} onRetry={sq.refetch} />;
  const stores = (sq.data ?? []).filter((s) => s.status === 'ACTIVE'); const needsRate = ['RECEIPT', 'RETURN'].includes(f.kind); const transfer = f.kind === 'TRANSFER';
  const item = (iq.data ?? []).find((i) => String(i.id) === f.itemId); const store = stores.find((s) => String(s.id) === f.storeId); const to = stores.find((s) => String(s.id) === f.toStoreId);
  const kindLabel = (k) => t(`tx.${k === 'TRANSFER' ? 'TRANSFER_OUT' : k}`);
  const post = () => {
    const found = checkMovement(f, { today: today() }); if (Object.keys(found).length) { mv.setError(mineOf(t, found)); return; }
    if (!mv.ask(t('postAsk', { kind: kindLabel(f.kind), qty: fmtQty(Number(f.qty)), uom: item?.base_uom ?? '', item: item ? `${item.code} ${item.name}` : '', store: transfer ? `${store?.code} → ${to?.code}` : store?.code ?? '' }))) return;
    mv.run('post', async () => { const common = { itemId: Number(f.itemId), qty: Number(f.qty), batchNo: f.batchNo || null, serialNo: f.serialNo || null, date: f.date, reason: f.reason.trim() }; const r = transfer ? await iv.transfer({ ...common, fromStoreId: Number(f.storeId), toStoreId: Number(f.toStoreId) }) : await iv.move({ ...common, storeId: Number(f.storeId), type: f.kind, ...(needsRate ? { rate: Number(f.rate) } : {}) }); setOut(r); return r; }, t('posted'));
  };
  const load = async () => {
    const p = parseOpeningLines(paste);
    if (p.line) { op.setError({ form: t('cls.fixFirst'), fields: { paste: t('check.pasteLine', { n: p.line }) } }); return; }
    if (Object.keys(p.found).length) { op.setError(mineOf(t, p.found)); return; }
    if (!op.ask(t('openingAsk', { n: p.rows.length }))) return;
    if (await op.run('load', () => iv.opening(p.rows), t('openingLoaded'))) setPaste('');
  };
  const entries = out ? (out.entries ?? [...(out.out ?? []), ...(out.in ?? [])]) : [];
  const fieldOf = { type: ['po-kind-i', t('movement')], storeId: ['po-store-i', t('store')], fromStoreId: ['po-store-i', t('fromStore')], toStoreId: ['po-to-i', t('toStore')], itemId: ['po-item-i', t('item')], qty: ['po-qty-i', t('qty')], rate: ['po-rate-i', t('rateRs')], batchNo: ['po-batch-i', t('batch')], date: ['po-date-i', t('date')], reason: ['po-reason-i', t('reason')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="po-h" data-testid="inv-po"><PageHeader id="po-h" title={t('postingTitle')} subtitle={t('postingIntro')} />
      <Related t={t} links={[{ to: '/inv/balances', text: t('balancesTitle'), testid: 'po-balances' }, { to: '/inv/ledger', text: t('ledgerTitle'), testid: 'po-ledger' }]} />
      <form className="mdm-panel pr-form" onSubmit={(e) => { e.preventDefault(); post(); }} noValidate aria-labelledby="po-form-h" data-testid="po-form"><h2 id="po-form-h">{t('postMovement')}</h2>
        <Summary t={t} error={mv.error} fieldOf={fieldOf} fallback="po-form-h" testid="po-error" />
        {mv.note && <p className="mdm-banner" role="status" data-testid="po-note">{mv.note}</p>}
        <div className="form-grid">
          <Field label={t('movement')} name="type" error={mv.error}><select id="po-kind-i" value={f.kind} onChange={(ev) => set('kind', ev.target.value)} data-testid="po-kind">{KINDS.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}</select></Field>
          <Field label={transfer ? t('fromStore') : t('store')} name={transfer ? 'fromStoreId' : 'storeId'} error={mv.error}><select id="po-store-i" value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} data-testid="po-store"><option value="">{t('choose')}</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
          {transfer && <Field label={t('toStore')} name="toStoreId" error={mv.error}><select id="po-to-i" value={f.toStoreId} onChange={(ev) => set('toStoreId', ev.target.value)} data-testid="po-to"><option value="">{t('choose')}</option>{stores.filter((s) => String(s.id) !== f.storeId).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>}
          <Field label={t('item')} name="itemId" error={mv.error}><select id="po-item-i" value={f.itemId} onChange={(ev) => set('itemId', ev.target.value)} data-testid="po-item"><option value="">{t('choose')}</option>{(iq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name} ({i.base_uom})</option>)}</select></Field>
          <Field label={`${t('qty')}${item ? ` (${item.base_uom})` : ''}`} name="qty" error={mv.error}><input id="po-qty-i" type="number" min="0" step="0.001" inputMode="decimal" value={f.qty} onChange={(ev) => set('qty', ev.target.value)} data-testid="po-qty" /></Field>
          {needsRate && <Field label={item ? t('perUnit', { uom: item.base_uom }) : t('rateRs')} name="rate" error={mv.error}><input id="po-rate-i" type="number" min="0" step="0.01" inputMode="decimal" value={f.rate} onChange={(ev) => set('rate', ev.target.value)} data-testid="po-rate" /></Field>}
          <Field label={t('batch')} name="batchNo" error={mv.error}><input id="po-batch-i" value={f.batchNo} maxLength={40} onChange={(ev) => set('batchNo', ev.target.value)} data-testid="po-batch" /></Field>
          <Field label={t('date')} name="date" error={mv.error}><input id="po-date-i" type="date" max={today()} value={f.date} onChange={(ev) => set('date', ev.target.value)} data-testid="po-date" /></Field>
          <Field label={t('reason')} name="reason" error={mv.error}><input id="po-reason-i" value={f.reason} maxLength={1000} onChange={(ev) => set('reason', ev.target.value)} data-testid="po-reason" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={mv} k="post" primary label={t('post')} onClick={post} testid="po-save" /></div>
        {entries.length > 0 && <Region label={t('posted')} testid="po-result-region"><table className="data-table" data-testid="po-result"><caption>{t('posted')}</caption><thead><tr><th scope="col">{t('entry')}</th><th scope="col">{t('type')}</th><th scope="col" className="num">{t('in')}</th><th scope="col" className="num">{t('out')}</th><th scope="col" className="num">{t('balance')}</th></tr></thead><tbody>{entries.map((e) => <tr key={e.id} data-testid="po-result-row"><th scope="row">{e.docNo}</th><td>{t(`tx.${e.type}`)}</td><td className="num">{e.qtyIn ? fmtQty(e.qtyIn) : ''}</td><td className="num">{e.qtyOut ? fmtQty(e.qtyOut) : ''}</td><td className="num" data-testid="po-result-balance">{fmtQty(e.balanceQty)}</td></tr>)}</tbody></table></Region>}</form>
      <form className="mdm-panel pr-form" onSubmit={(e) => { e.preventDefault(); load(); }} noValidate aria-labelledby="po-opening-h" data-testid="po-opening"><h2 id="po-opening-h">{t('openingStock')}</h2><p className="muted" id="po-paste-help">{t('openingHelp')} {t('openingFormat')}</p>
        <Summary t={t} error={op.error} fieldOf={{ paste: ['po-paste-i', t('openingLines')] }} fallback="po-opening-h" testid="po-op-error" />
        {op.note && <p className="mdm-banner" role="status" data-testid="po-op-note">{op.note}</p>}
        <Field label={t('openingLines')} name="paste" error={op.error}><textarea id="po-paste-i" rows={5} value={paste} onChange={(ev) => setPaste(ev.target.value)} placeholder={t('stockPosting.stACemOpc53')} aria-describedby="po-paste-help" className="pr-wide-input" data-testid="po-paste" /></Field>
        <div className="pr-actions pr-big"><Act t={t} act={op} k="load" label={t('loadOpening')} onClick={load} testid="po-load" /></div></form>
    </section>
  );
}
