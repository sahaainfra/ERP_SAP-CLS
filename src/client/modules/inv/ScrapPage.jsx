import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { COUNT_TONE, cn, download, fmtDate, fmtQty, fmtRs, iv } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useAddress, useInvAct } from './inv-cls.jsx';
import { checkDisposal, checkInvoice, checkScrapEntry } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Scrap, Disposal and Expiry (part 16.06, FR-05 and FR-06): the scrap register, the disposals (sale, auction, write-off) that go through approval and make the gate pass, and the shelf-life stock that is expired or about to expire.
// P470: the register, the disposals and the expiry are tabs kept in the address, each list keeping its search, sort and page there too, so Back from a disposal shows the same rows. Scrap and a disposal
// are checked before they are sent (the store, what it is, a quantity above zero, a weight of zero or more; the scrap chosen, and for a sale the dealer and the amount), each problem linked to its field, and
// what was typed stays. A disposal says when it was read and adds up its scrap; the invoice is checked before it is saved; withdrawing and cancelling ask the reason on the page; a return or a rejection
// says why; every action goes once with a working label. The book value, the gain or loss and the gate pass stay the server's.
const SOURCES = ['DAMAGED', 'EXPIRED', 'CUT_PIECES', 'OTHER'];
const TABS = ['register', 'disposals', 'expiry'];
function NewEntry({ t, stores }) {
  const act = useInvAct(); const [f, setF] = useState({ storeId: '', source: 'DAMAGED', description: '', qty: '', uom: '', weightKg: '', itemId: '', fromStock: false });
  const iq = useQuery({ queryKey: ['inv', 'items-pick'], queryFn: () => iv.items(''), retry: false }); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const go = async () => {
    const found = checkScrapEntry(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const body = { storeId: Number(f.storeId), source: f.source, description: f.description.trim(), qty: Number(f.qty), ...(f.uom.trim() && !f.itemId ? { uom: f.uom.trim() } : {}), ...(String(f.weightKg).trim() ? { weightKg: Number(f.weightKg) } : {}), ...(f.itemId ? { itemId: Number(f.itemId), fromStock: f.fromStock } : {}) };
    const d = await act.run('entry', () => cn.entryCreate(body), t('cn.entryAdded')); if (d) setF((x) => ({ ...x, description: '', qty: '', weightKg: '' }));
  };
  const fieldOf = { storeId: ['entry-store-i', t('tr.store')], source: ['entry-source-i', t('cn.source')], description: ['entry-what-i', t('cn.what')], itemId: ['entry-item-i', t('item')], qty: ['entry-qty-i', t('i.qty')], uom: ['entry-uom-i', t('cn.uom')], weightKg: ['entry-weight-i', t('cn.weight')] };
  return (
    <form className="mdm-panel pr-form no-print" aria-labelledby="entry-new-h" onSubmit={(ev) => { ev.preventDefault(); go(); }} noValidate data-testid="entry-new"><h2 id="entry-new-h">{t('cn.entryTitle')}</h2>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="entry-new-h" testid="entry" />
      <div className="form-grid">
        <Field label={t('tr.store')} name="storeId" error={act.error}><select id="entry-store-i" required value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} data-testid="entry-store"><option value="">{t('choose')}</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label={t('cn.source')} name="source" error={act.error}><select id="entry-source-i" value={f.source} onChange={(ev) => set('source', ev.target.value)} data-testid="entry-source">{SOURCES.map((s) => <option key={s} value={s}>{t(`cn.src.${s}`)}</option>)}</select></Field>
        <Field label={t('cn.what')} name="description" error={act.error}><input id="entry-what-i" required value={f.description} onChange={(ev) => set('description', ev.target.value)} maxLength={200} data-testid="entry-what" /></Field>
        <Field label={t('item')} name="itemId" error={act.error}><select id="entry-item-i" value={f.itemId} onChange={(ev) => set('itemId', ev.target.value)} data-testid="entry-item"><option value="">{t('cn.notAnItem')}</option>{(iq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name}</option>)}</select></Field>
        <Field label={t('i.qty')} name="qty" error={act.error}><input id="entry-qty-i" required type="number" inputMode="decimal" min="0" step="any" value={f.qty} onChange={(ev) => set('qty', ev.target.value)} data-testid="entry-qty" /></Field>
        {!f.itemId && <Field label={t('cn.uom')} name="uom" error={act.error} hint={t('cn.uomHint')}><input id="entry-uom-i" value={f.uom} onChange={(ev) => set('uom', ev.target.value)} maxLength={20} data-testid="entry-uom" /></Field>}
        <Field label={t('cn.weight')} name="weightKg" error={act.error}><input id="entry-weight-i" type="number" inputMode="decimal" min="0" step="any" value={f.weightKg} onChange={(ev) => set('weightKg', ev.target.value)} data-testid="entry-weight" /></Field></div>
      {f.itemId && <label className="check"><input type="checkbox" checked={f.fromStock} onChange={(ev) => set('fromStock', ev.target.checked)} data-testid="entry-from-stock" /> {t('cn.fromStock')}</label>}
      <div className="pr-actions pr-big"><Act t={t} act={act} k="entry" primary label={t('cn.addEntry')} onClick={go} testid="entry-save" /></div></form>
  );
}

function NewDisposal({ t, stores, onDone }) {
  const act = useInvAct(); const [f, setF] = useState({ storeId: '', method: 'SALE', buyerPartnerId: '', amount: '', reason: '', ids: [] }); const [dq, setDq] = useState(''); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const eq = useQuery({ queryKey: ['inv', 'entries-held'], queryFn: () => cn.entries({ pageSize: 100, 'filter[status]': 'HELD' }), retry: false }); const dl = useQuery({ queryKey: ['inv', 'dealers', dq], queryFn: () => cn.dealers(dq), retry: false, enabled: f.method !== 'WRITE_OFF' });
  const held = (Array.isArray(eq.data) ? eq.data : eq.data?.rows ?? []).filter((e) => String(e.storeId) === f.storeId); const toggle = (id) => set('ids', f.ids.includes(id) ? f.ids.filter((x) => x !== id) : [...f.ids, id]);
  const chosen = held.filter((e) => f.ids.includes(e.id)); const kg = chosen.reduce((s, e) => s + Number(e.weightKg || 0), 0);
  const go = async () => {
    const found = checkDisposal(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const d = await act.run('create', () => cn.disposalCreate({ storeId: Number(f.storeId), method: f.method, entryIds: f.ids, reason: f.reason.trim() || undefined, ...(f.method !== 'WRITE_OFF' ? { buyerPartnerId: Number(f.buyerPartnerId), amount: Number(f.amount) } : {}) })); if (d && d.id) onDone(d);
  };
  const fieldOf = { storeId: ['disp-store-i', t('tr.store')], method: ['disp-method-i', t('cn.method')], buyerPartnerId: ['disp-dealer-i', t('cn.dealer')], amount: ['disp-amount-i', t('cn.amountRs')], reason: ['disp-reason-i', t('cn.reason')], entryIds: [held[0] ? `disp-pick-${held[0].id}` : 'disp-store-i', t('cn.pickScrap')] };
  return (
    <form className="mdm-panel pr-form no-print" aria-labelledby="disposal-new-h" onSubmit={(ev) => { ev.preventDefault(); go(); }} noValidate data-testid="disposal-new"><h2 id="disposal-new-h">{t('cn.disposalNew')}</h2>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="disposal-new-h" testid="disposal-new" />
      <div className="form-grid">
        <Field label={t('tr.store')} name="storeId" error={act.error}><select id="disp-store-i" required value={f.storeId} onChange={(ev) => setF({ ...f, storeId: ev.target.value, ids: [] })} data-testid="disp-store"><option value="">{t('choose')}</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label={t('cn.method')} name="method" error={act.error}><select id="disp-method-i" value={f.method} onChange={(ev) => set('method', ev.target.value)} data-testid="disp-method">{['SALE', 'AUCTION', 'WRITE_OFF'].map((m) => <option key={m} value={m}>{t(`cn.m.${m}`)}</option>)}</select></Field>
        {f.method !== 'WRITE_OFF' && <><Field label={t('cn.searchDealer')} name="dealerQ" error={null}><input value={dq} onChange={(ev) => setDq(ev.target.value)} autoComplete="off" data-testid="disp-dealer-search" /></Field>
          <Field label={t('cn.dealer')} name="buyerPartnerId" error={act.error}><select id="disp-dealer-i" required value={f.buyerPartnerId} onChange={(ev) => set('buyerPartnerId', ev.target.value)} data-testid="disp-dealer"><option value="">{t('choose')}</option>{(dl.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('cn.amountRs')} name="amount" error={act.error}><input id="disp-amount-i" required type="number" inputMode="decimal" min="0" step="0.01" value={f.amount} onChange={(ev) => set('amount', ev.target.value)} data-testid="disp-amount" /></Field></>}
        <Field label={t('cn.reason')} name="reason" error={act.error}><input id="disp-reason-i" value={f.reason} onChange={(ev) => set('reason', ev.target.value)} maxLength={500} data-testid="disp-reason" /></Field></div>
      <fieldset className="iv-fieldset" data-testid="disp-scrap"><legend>{t('cn.pickScrap')} <span className="muted" data-testid="disp-chosen">{t('cn.chosenKg', { n: chosen.length, of: held.length, kg: fmtQty(kg) })}</span></legend>{!f.storeId ? <p className="muted">{t('cn.storeFirst')}</p> : held.length === 0 ? <p className="muted" data-testid="disp-no-scrap">{t('cn.noScrapHeld')}</p> : <ul className="iv-rows">{held.map((e) => <li key={e.id}><label className="check"><input id={`disp-pick-${e.id}`} type="checkbox" checked={f.ids.includes(e.id)} onChange={() => toggle(e.id)} data-testid={`disp-pick-${e.id}`} /> {e.docNo} · {e.description} · {fmtQty(e.qty)} {e.uom}</label></li>)}</ul>}</fieldset>
      <div className="pr-actions pr-big"><Act t={t} act={act} k="create" primary label={t('cn.createDisposal')} onClick={go} testid="disp-create" /></div></form>
  );
}

function Disposal({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'disposal', id], queryFn: () => cn.disposal(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'disposal-history', id, q.data?.status], queryFn: () => cn.disposalHistory(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); const [invoice, setInvoice] = useState(null); usePageTitle(t('cn.disposalTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('cn.disposalTitle')} permission="inv.scrap_disposal.view" />;
  if (q.isPending) return <Skeleton label={t('cn.disposalTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const saveInvoice = () => { const v = invoice ?? x.invoiceNo ?? ''; const found = checkInvoice(v); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } act.run('invoice', () => cn.disposalUpdate(x.id, { invoiceNo: v.trim() }), t('cn.invoiceSaved')); };
  const units = new Set(x.entries.map((e) => e.uom)); const one = x.entries.length > 1;
  return (
    <div data-testid="disposal-object" data-status={x.status}>
      <PageHeader id="dsp-h" title={<>{x.docNo} <StatusBadge status={COUNT_TONE[x.status]} label={t(`cn.ds.${x.status}`)} /></>} meta={<>{x.store} · {t(`cn.m.${x.method}`)}{x.buyer ? ` · ${x.buyer}` : ''}</>} />
      <Related t={t} links={[{ to: '/inv/scrap?tab=disposals', text: t('cn.disposalTitle'), testid: 'disposal-list' }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'disposal-approval', show: Boolean(x.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="disposal-asof" />
      <Said t={t} act={act} fieldOf={{ invoiceNo: ['disp-invoice-i', t('cn.invoice')], comment: ['disposal-comment-i', t('comment')] }} fallback="dsp-h" testid="disposal" />
      <dl className="kv"><div><dt>{t('cn.weightKg')}</dt><dd data-testid="disposal-weight">{fmtQty(x.weightKg)}</dd></div>{x.amount != null && <div><dt>{t('cn.amountRs')}</dt><dd data-testid="disposal-amount">{fmtRs(x.amount)}</dd></div>}{x.bookValue != null && <div><dt>{t('cn.bookValueRs')}</dt><dd data-testid="disposal-book">{fmtRs(x.bookValue)}</dd></div>}{x.amount != null && x.bookValue != null && <div><dt>{t('cn.gainLossRs')}</dt><dd data-testid="disposal-gain">{fmtRs(x.amount - x.bookValue)}</dd></div>}<div><dt>{t('cn.invoice')}</dt><dd>{x.invoiceNo ?? '—'}</dd></div>{x.gatePass && <div><dt>{t('r.gatePass')}</dt><dd data-testid="disposal-pass"><Link to={`/inv/gate-pass?id=${x.gatePass.id}`} className="st-tab">{x.gatePass.doc_no}</Link></dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{x.requestedBy}</dd></div>{x.reason && <div><dt>{t('cn.reason')}</dt><dd>{x.reason}</dd></div>}</dl>
      <Region label={t('cn.pickScrap')} testid="disposal-entries-region"><table className="data-table" data-testid="disposal-entries"><caption>{t('cn.pickScrap')} <span className="muted">({x.entries.length})</span></caption><thead><tr><th scope="col">{t('cn.entry')}</th><th scope="col">{t('cn.what')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col">{t('uom')}</th><th scope="col" className="num">{t('cn.weightKg')}</th><th scope="col">{t('tr.status')}</th></tr></thead>
        <tbody>{x.entries.map((e) => <tr key={e.id}><th scope="row" data-label={t('cn.entry')}>{e.docNo}</th><td data-label={t('cn.what')}>{e.description}</td><td className="num" data-label={t('i.qty')}>{fmtQty(e.qty)}</td><td data-label={t('uom')}>{e.uom}</td><td className="num" data-label={t('cn.weightKg')}>{fmtQty(e.weightKg)}</td><td data-label={t('tr.status')}>{t(`cn.es.${e.status}`)}</td></tr>)}</tbody>
        {one && <tfoot><tr data-testid="disposal-entries-total"><th scope="row" colSpan={2}>{t('total')}</th><td className="num">{units.size === 1 ? fmtQty(x.entries.reduce((s, e) => s + Number(e.qty || 0), 0)) : '—'}</td><td>{units.size === 1 ? [...units][0] : ''}</td><td className="num">{fmtQty(x.entries.reduce((s, e) => s + Number(e.weightKg || 0), 0))}</td><td /></tr></tfoot>}</table></Region>
      {can.edit && x.method !== 'WRITE_OFF' && <form className="mdm-panel pr-form no-print" aria-label={t('cn.invoice')} onSubmit={(ev) => { ev.preventDefault(); saveInvoice(); }} noValidate><Field label={t('cn.invoice')} name="invoiceNo" error={act.error}><input id="disp-invoice-i" value={invoice ?? x.invoiceNo ?? ''} onChange={(ev) => setInvoice(ev.target.value)} maxLength={40} data-testid="disp-invoice" /></Field><div className="pr-actions pr-big"><Act t={t} act={act} k="invoice" label={t('cn.saveInvoice')} onClick={saveInvoice} testid="disp-invoice-save" /></div></form>}
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => cn.disposalAct(x.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="disposal-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="disposal-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => cn.disposalAct(x.id, 'submit'), t('submitted'))} testid="disposal-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="disposal-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="disposal-cancel">{t('cancel')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/scrap-disposals/${x.id}/print`, `${x.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="disposal-print" />}</div>
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="disposal" />}
      <History t={t} data={hq.data} testId="disposal-history" />
    </div>
  );
}

function Expiry({ t }) {
  const [p, setP] = useAddress({ all: '' }); const all = p.all === '1'; const q = useQuery({ queryKey: ['inv', 'expiry', all], queryFn: () => cn.expiry(all ? { all: '1' } : {}), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('cn.expiryTitle')} permission="inv.scrap_disposal.view" />; if (q.isPending) return <Skeleton label={t('cn.expiryTitle')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  return (
    <div data-testid="expiry"><p className="muted">{t('cn.expiryIntro', { days: d.alertDays })}</p><label className="check"><input type="checkbox" checked={all} onChange={(ev) => setP('all', ev.target.checked ? '1' : '')} data-testid="expiry-all" /> {t('cn.showAllShelf')}</label>
      <AsOf query={q} t={t} testid="expiry-asof" />
      <p data-testid="expiry-totals">{t('cn.expiryTotals', { e: d.totals.expired, s: d.totals.expiring })}</p>
      {d.rows.length === 0 ? <div className="mdm-panel" data-testid="expiry-empty"><h2>{t('cn.expiryEmptyTitle')}</h2><p>{t('cn.expiryEmptyBody')}</p></div> : (
        <Region label={t('cn.expiryTitle')} testid="expiry-table-region"><table className="data-table" data-testid="expiry-table"><caption>{t('cn.expiryTitle')} <span className="muted">({d.rows.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col">{t('tr.store')}</th><th scope="col">{t('cn.batch')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col">{t('cn.mfg')}</th><th scope="col">{t('cn.expires')}</th><th scope="col" className="num">{t('cn.daysLeft')}</th><th scope="col" className="num">{t('r.valueRs')}</th><th scope="col">{t('tr.status')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.balanceId} className={r.status === 'EXPIRED' ? 'is-warn' : ''} data-testid={`expiry-row-${r.balanceId}`}><th scope="row" data-label={t('item')}>{r.item}</th><td data-label={t('tr.store')}>{r.store}</td><td data-label={t('cn.batch')}>{r.batchNo || '—'}</td><td className="num" data-label={t('i.qty')}>{fmtQty(r.qty)} {r.uom}</td><td data-label={t('cn.mfg')}>{fmtDate(r.mfgDate)}</td><td data-label={t('cn.expires')}>{fmtDate(r.expiryDate)}</td><td className="num" data-label={t('cn.daysLeft')}>{r.daysLeft}</td><td className="num" data-label={t('r.valueRs')}>{r.value == null ? '—' : fmtRs(r.value)}</td><td data-label={t('tr.status')}>{t(`cn.x.${r.status}`)}</td></tr>)}</tbody></table></Region>)}
    </div>
  );
}

export default function ScrapPage() {
  const t = useT('inv'); usePageTitle(t('cn.scrapTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const tab = TABS.includes(sp.get('tab')) ? sp.get('tab') : 'register'; const session = useSession(); const perms = session.data?.permissions ?? [];
  const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false }); const stores = sq.data ?? []; const [adding, setAdding] = useState(false);
  if (session.isSuccess && !perms.includes('inv.scrap_disposal.view')) return <NoPermission what={t('cn.scrapTitle')} permission="inv.scrap_disposal.view" />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="dsp-h" data-testid="scrap"><Disposal key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sc-h" data-testid="scrap"><PageHeader id="sc-h" title={t('cn.scrapTitle')} subtitle={t('cn.scrapIntro')} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('cn.scrapViews')} data-testid="scrap-tabs">{TABS.map((k) => <Link key={k} to={`/inv/scrap?tab=${k}`} className={`st-tab${tab === k ? ' is-current' : ''}`} aria-current={tab === k ? 'page' : undefined} data-testid={`scrap-tab-${k}`}>{t(`cn.tab.${k}`)}</Link>)}</nav>
      {tab === 'register' && <>{perms.includes('inv.scrap_disposal.register') && <NewEntry t={t} stores={stores} />}<ListReport key="register" listCode="inv.scrap_entries" endpoint="/inv/scrap-entries" exportEndpoint="/ui/lists/inv.scrap_entries/export" title={t('cn.tab.register')} session={session.data} cardFields={['docNo', 'description', 'store', 'status']} statusKey="status" dateKey="date" empty={{ title: t('cn.regEmptyTitle'), text: t('cn.regEmptyBody') }} address /></>}
      {tab === 'disposals' && <>{perms.includes('inv.scrap_disposal.create') && <div className="pr-actions pr-big no-print"><button type="button" className="btn btn-primary" aria-expanded={adding} aria-controls="disposal-new-h" onClick={() => setAdding(!adding)} data-testid="disposal-add">{t('cn.disposalNew')}</button></div>}{adding && <NewDisposal t={t} stores={stores} onDone={(d) => navigateTo(`/inv/scrap?id=${d.id}`)} />}<ListReport key="disposals" listCode="inv.scrap_disposals" endpoint="/inv/scrap-disposals" exportEndpoint="/ui/lists/inv.scrap_disposals/export" title={t('cn.tab.disposals')} session={session.data} rowHref={(r) => `/inv/scrap?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/scrap?id=${r.id}`)} cardFields={['docNo', 'store', 'method', 'status']} statusKey="status" dateKey="date" empty={{ title: t('cn.dispEmptyTitle'), text: t('cn.dispEmptyBody') }} address /></>}
      {tab === 'expiry' && <Expiry t={t} />}
    </section>
  );
}
