import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { ADJ_TONE, fmtQty, fmtRs, iv } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkAdjustment } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stock adjustments (part 16.01, FR-05): a count correction or a revaluation (a rate corrected after a GRN price correction) is prepared, approved by the store manager (and the accounts manager for a revaluation or a large value) and only then posted to the ledger.
// P449: the list keeps its search in the address (ListReport) and Back returns to it. An adjustment says when it was read, its value effect in rupees and its lines named by their row header with
// the total of the lines; sending it for approval is asked first; withdrawing and cancelling ask the reason on the page (no browser prompt) and keep it when the server refuses; a return or a
// rejection says why first. The form is checked before anything is sent (store, item, a change that is not zero with 3 decimals or the new rate, a reason of 5 or more), each problem linked to
// its field, and what was typed stays. Every action goes once with a working label. The approval route and the posting stay the server's.
function Adj({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'adj', id], queryFn: () => iv.adj(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'adj-history', id, q.data?.status], queryFn: () => iv.adjHistory(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct();
  usePageTitle(t('adjTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('adjTitle')} permission="inv.adjustment.view" />;
  if (q.isPending) return <Skeleton label={t('adjTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const a = q.data; const can = a.can; const reval = a.type === 'REVALUATION';
  const submit = () => { if (act.ask(t('sendAsk', { no: a.docNo }))) act.run('submit', () => iv.adjAct(a.id, 'submit'), t('submitted')); };
  const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const lineSum = a.lines.reduce((s, l) => s + (l.delta ?? 0), 0);
  return (
    <div data-testid="ad-object" data-status={a.status}>
      <PageHeader id="ad-h" title={<>{a.docNo} <StatusBadge status={ADJ_TONE[a.status]} label={t(`as.${a.status}`)} /></>} meta={<><Link to="/inv/adjustments">{t('back')}</Link> · {a.store} · {t(`at.${a.type}`)}</>} />
      <AsOf query={q} t={t} testid="ad-asof" />
      <dl className="kv"><div><dt>{t('reason')}</dt><dd>{a.reason}</dd></div>{a.valueDelta != null && <div><dt>{t('valueEffectRs')}</dt><dd data-testid="ad-delta">{fmtRs(a.valueDelta)}</dd></div>}<div><dt>{t('preparedBy')}</dt><dd>{a.requestedBy}</dd></div>{a.approvedBy && <div><dt>{t('approvedBy')}</dt><dd>{a.approvedBy}</dd></div>}</dl>
      <Said t={t} act={act} fieldOf={{ comment: ['ad-comment-i', t('comment')] }} fallback="ad-h" testid="ad" />
      <h2>{t('lines')} <span className="muted">({a.lines.length})</span></h2>
      <Region label={t('lines')} testid="ad-lines-region"><table className="data-table" data-testid="ad-lines"><caption className="sr-only">{t('lines')}</caption><thead><tr><th scope="col">{t('item')}</th>{reval ? <><th scope="col" className="num">{t('onHand')}</th><th scope="col" className="num">{t('oldRateRs')}</th><th scope="col" className="num">{t('newRateRs')}</th></> : <th scope="col" className="num">{t('qtyChange')}</th>}<th scope="col" className="num">{t('valueEffectRs')}</th></tr></thead>
        <tbody>{a.lines.map((l, i) => <tr key={i} data-testid="ad-line"><th scope="row">{l.code} {l.item}</th>{reval ? <><td className="num">{fmtQty(l.onHand)}</td><td className="num">{fmtRs(l.oldRate)}</td><td className="num">{fmtRs(l.newRate)}</td></> : <td className="num">{l.qtyDelta > 0 ? '+' : ''}{fmtQty(l.qtyDelta)}</td>}<td className="num">{fmtRs(l.delta)}</td></tr>)}</tbody>
        {a.lines.some((l) => l.delta != null) && <tfoot><tr><th scope="row" colSpan={reval ? 4 : 2}>{t('total')}</th><td className="num" data-testid="ad-lines-total">{fmtRs(lineSum)}</td></tr></tfoot>}</table></Region>
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => iv.adjAct(a.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="ad-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="ad-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('submit')} onClick={submit} testid="ad-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="ad-withdraw">{t('withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="ad-cancel">{t('cancel')}</button>}
        {a.workflowInstanceId && <Link to={`/workflow/instance?id=${a.workflowInstanceId}`} className="btn" data-testid="ad-approval">{t('approval')}</Link>}
      </div>
      {a.taskId && <Decide t={t} act={act} taskId={a.taskId} testid="ad" approveLabel={t('approvePost')} />}
      <History t={t} data={hq.data} testId="ad-history" />
    </div>
  );
}

function AdjForm({ t }) {
  const qc = useQueryClient();
  const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false }); const iq = useQuery({ queryKey: ['inv', 'items-pick'], queryFn: () => iv.items(''), retry: false });
  const [f, setF] = useState({ storeId: '', type: 'QUANTITY', reason: '', itemId: '', qtyDelta: '', rate: '', newRate: '' }); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const set = (k, v) => setF({ ...f, [k]: v });
  usePageTitle(t('newAdj'));
  if (sq.error?.status === 403) return <NoPermission what={t('newAdj')} permission="inv.adjustment.create" />;
  if (sq.isPending || iq.isPending) return <Skeleton label={t('newAdj')} rows={3} />;
  if (sq.isError) return <ErrorState error={sq.error} onRetry={sq.refetch} />;
  const item = (iq.data ?? []).find((i) => String(i.id) === f.itemId);
  const line = () => (f.type === 'REVALUATION' ? { itemId: Number(f.itemId), newRate: Number(f.newRate) } : { itemId: Number(f.itemId), qtyDelta: Number(f.qtyDelta), ...(f.rate ? { rate: Number(f.rate) } : {}) });
  const save = async (send) => {
    if (busy) return;
    const found = checkAdjustment(f); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    if (send && !window.confirm(t('sendAdjAsk', { item: item ? `${item.code} ${item.name}` : '' }))) return;
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = await iv.adjCreate({ storeId: Number(f.storeId), type: f.type, reason: f.reason.trim(), lines: [line()] }); if (send) d = await iv.adjAct(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/adjustments?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { storeId: ['adn-store-i', t('store')], type: ['adn-type-i', t('type')], 'lines.0.itemId': ['adn-item-i', t('item')], 'lines.0.qtyDelta': ['adn-qty-i', t('qtyChangeHelp')], 'lines.0.rate': ['adn-gain-i', t('rateIfGain')], 'lines.0.newRate': ['adn-rate-i', t('newRateHelp')], reason: ['adn-reason-i', t('reason')], lines: ['adn-item-i', t('item')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="adn-h" data-testid="inv-ad-form"><PageHeader id="adn-h" title={t('newAdj')} subtitle={t('newAdjHelp')} meta={<Link to="/inv/adjustments">{t('back')}</Link>} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="adn-h" testid="adn-error" />
        <div className="form-grid">
          <Field label={t('store')} name="storeId" error={error}><select id="adn-store-i" value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} data-testid="adn-store"><option value="">{t('choose')}</option>{(sq.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
          <Field label={t('type')} name="type" error={error}><select id="adn-type-i" value={f.type} onChange={(ev) => set('type', ev.target.value)} data-testid="adn-type"><option value="QUANTITY">{t('at.QUANTITY')}</option><option value="REVALUATION">{t('at.REVALUATION')}</option></select></Field>
          <Field label={t('item')} name="lines.0.itemId" error={error}><select id="adn-item-i" value={f.itemId} onChange={(ev) => set('itemId', ev.target.value)} data-testid="adn-item"><option value="">{t('choose')}</option>{(iq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name} ({i.base_uom})</option>)}</select></Field>
          {f.type === 'QUANTITY' ? <><Field label={`${t('qtyChangeHelp')}${item ? ` (${item.base_uom})` : ''}`} name="lines.0.qtyDelta" error={error}><input id="adn-qty-i" type="number" step="0.001" inputMode="decimal" value={f.qtyDelta} onChange={(ev) => set('qtyDelta', ev.target.value)} data-testid="adn-qty" /></Field><Field label={t('rateIfGain')} name="lines.0.rate" error={error}><input id="adn-gain-i" type="number" min="0" step="0.01" inputMode="decimal" value={f.rate} onChange={(ev) => set('rate', ev.target.value)} data-testid="adn-gain" /></Field></>
            : <Field label={t('newRateHelp')} name="lines.0.newRate" error={error}><input id="adn-rate-i" type="number" min="0" step="0.01" inputMode="decimal" value={f.newRate} onChange={(ev) => set('newRate', ev.target.value)} data-testid="adn-rate" /></Field>}
          <Field label={t('reason')} name="reason" error={error}><input id="adn-reason-i" value={f.reason} maxLength={1000} onChange={(ev) => set('reason', ev.target.value)} data-testid="adn-reason" /></Field></div>
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="adn-save">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="adn-send">{busy === 'send' ? t('cls.working') : t('sendForApproval')}</button></div></form></section>
  );
}

export default function StockAdjustmentsPage() {
  const t = useT('inv'); usePageTitle(t('adjTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <AdjForm t={t} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="ad-h" data-testid="inv-ad"><Adj key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ads-h" data-testid="inv-ad"><PageHeader id="ads-h" title={t('adjTitle')} subtitle={t('adjIntro')} />
      <Related t={t} links={[{ to: '/inv/adjustments?new=1', text: t('newAdj'), testid: 'ad-new', show: perms.includes('inv.adjustment.create') }, { to: '/inv/dashboard', text: t('dashTitle'), testid: 'ad-dash' }, { to: '/inv/ledger', text: t('ledgerTitle'), testid: 'ad-ledger' }]} />
      <ListReport listCode="inv.adjustments" endpoint="/inv/adjustments" exportEndpoint="/ui/lists/inv.adjustments/export" title={t('adjTitle')} session={session.data} rowHref={(r) => `/inv/adjustments?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/adjustments?id=${r.id}`)} cardFields={['docNo', 'store', 'date', 'type']} statusKey="status" empty={{ title: t('adjEmptyTitle'), text: t('adjEmptyBody') }} address /></section>
  );
}
