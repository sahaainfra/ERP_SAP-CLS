import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { COUNT_TONE, fmtDate, fmtQty, iv, ro, saveCsv, today } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useAddress, useInvAct } from './inv-cls.jsx';
import { checkReorderChange } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Reorder Parameters (part 16.07, FR-01): the live parameters per store and item; any change is a change set that another person approves (maker-checker). Nothing in force changes before the approval.
// P471: the store is kept in the address (a reload or Back shows the same store) and the change sets list keeps its search, sort and page there too. A change is checked before it is sent (each item once,
// levels of zero or more with 3 decimals, lead days 0 to 365, a real effective day, a reason up to 500), said in one summary linked to the cell, and what was typed stays when the server refuses or the
// connection drops; a change saved but not sent is not saved twice. Withdraw and cancel ask the reason on the page; the decision is the shared panel. The CSV and import say when they are done.
const LEVELS = ['minQty', 'reorderLevel', 'reorderQty', 'maxQty'];
const emptyRow = () => ({ itemId: '', minQty: '', maxQty: '', reorderLevel: '', reorderQty: '', leadDays: '3', autoCalc: false });
function Change({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'rchange', id], queryFn: () => ro.change(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'rchange-history', id, q.data?.status], queryFn: () => ro.changeHistory(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); usePageTitle(t('ro.changeTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('ro.title')} permission="inv.reorder.view" />;
  if (q.isPending) return <Skeleton label={t('ro.title')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const send = (k, reason) => ro.changeAct(x.id, k, { reason }).then((r) => { act.setNote(done[k]); return r; });
  return (
    <div data-testid="rchange-object" data-status={x.status}>
      <PageHeader id="rc-h" title={<>{x.docNo} <StatusBadge status={COUNT_TONE[x.status]} label={t(`ro.cs.${x.status}`)} /></>} meta={<>{x.store} · {t('ro.effective')} {fmtDate(x.effectiveFrom)}{x.reason ? ` · ${x.reason}` : ''}</>} />
      <Related t={t} links={[{ to: `/inv/reorder-params${x.storeId ? `?store=${x.storeId}` : ''}`, text: t('ro.title'), testid: 'rchange-list' }, { to: '/inv/reorder-suggestions', text: t('rs.title'), testid: 'rchange-suggestions' }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'rchange-approval', show: Boolean(x.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="rchange-asof" />
      <Said t={t} act={act} fieldOf={{ comment: ['rchange-comment-i', t('comment')] }} fallback="rc-h" testid="rchange" />
      <Region label={t('r.lines')} testid="rchange-lines-region"><table className="data-table" data-testid="rchange-lines"><caption>{t('r.lines')} <span className="muted">({x.lines.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('ro.min')}</th><th scope="col" className="num">{t('ro.level')}</th><th scope="col" className="num">{t('ro.qty')}</th><th scope="col" className="num">{t('ro.max')}</th><th scope="col" className="num">{t('ro.lead')}</th><th scope="col">{t('ro.auto')}</th></tr></thead>
        <tbody>{x.lines.map((l) => <tr key={l.itemId} data-testid={`rchange-line-${l.itemId}`}><th scope="row" data-label={t('item')}>{l.item}</th><td className="num" data-label={t('ro.min')}>{fmtQty(l.minQty)}</td><td className="num" data-label={t('ro.level')}>{fmtQty(l.reorderLevel)}</td><td className="num" data-label={t('ro.qty')}>{fmtQty(l.reorderQty)}</td><td className="num" data-label={t('ro.max')}>{fmtQty(l.maxQty)}</td><td className="num" data-label={t('ro.lead')}>{l.leadDays}</td><td data-label={t('ro.auto')}>{l.autoCalc ? t('cn.yes') : t('cn.no')}</td></tr>)}</tbody></table></Region>
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={send} testid="rchange-why" />
      <div className="pr-actions pr-big no-print" data-testid="rchange-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => ro.changeAct(x.id, 'submit'), t('submitted'))} testid="rchange-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="rchange-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="rchange-cancel">{t('cancel')}</button>}</div>
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="rchange" />}
      <History t={t} data={hq.data} testId="rchange-history" />
    </div>
  );
}
function Editor({ t, storeId, live, items, onSaved }) {
  const [rows, setRows] = useState(() => live.map((p) => ({ itemId: String(p.itemId), minQty: String(p.minQty), maxQty: String(p.maxQty), reorderLevel: String(p.reorderLevel), reorderQty: String(p.reorderQty), leadDays: String(p.leadDays), autoCalc: p.autoCalc })));
  const [reason, setReason] = useState(''); const [eff, setEff] = useState(today()); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const [made, setMade] = useState(null);
  const set = (i, k, v) => setRows((x) => x.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const body = () => ({ storeId: Number(storeId), effectiveFrom: eff, reason: reason.trim() || null, lines: rows.filter((r) => r.itemId).map((r) => ({ itemId: Number(r.itemId), minQty: Number(r.minQty) || 0, maxQty: Number(r.maxQty) || 0, reorderLevel: Number(r.reorderLevel) || 0, reorderQty: Number(r.reorderQty) || 0, leadDays: Number(r.leadDays) || 0, autoCalc: r.autoCalc })) });
  const save = async (send) => {
    if (busy) return;
    const found = made ? {} : checkReorderChange({ lines: rows, effectiveFrom: eff, reason }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(send ? 'send' : 'save'); let c = made;
    try { if (!c) { c = await ro.changeCreate(body()); setMade(c); } if (send) c = await ro.changeAct(c.id, 'submit'); onSaved(c); }
    catch (x) { const e = errorInfo(x); setError(c ? { ...e, form: t('tr.madeNotSent', { no: c.docNo, why: e.form ?? '' }) } : e); } finally { setBusy(null); }
  };
  const label = { minQty: t('ro.minQty'), reorderLevel: t('ro.reorderLevel'), reorderQty: t('ro.reorderQty'), maxQty: t('ro.maxQty'), leadDays: t('ro.leadDays') };
  const fieldOf = { effectiveFrom: ['rp-effective-i', t('ro.effective')], reason: ['rp-reason-i', t('cn.reason')], lines: ['rp-add', t('r.lines')],
    ...Object.fromEntries(rows.flatMap((_, i) => [[`l.${i}.itemId`, [`rp-item-${i}-i`, `${t('item')} ${i + 1}`]], ...[...LEVELS, 'leadDays'].map((k) => [`l.${i}.${k}`, [`rp-${k}-${i}-i`, `${label[k]} ${i + 1}`]])])) };
  const cell = (i, k, step = '0.001') => <input id={`rp-${k}-${i}-i`} type="number" inputMode="decimal" min="0" step={step} value={rows[i][k]} onChange={(ev) => set(i, k, ev.target.value)} className="pr-cell" aria-label={`${label[k]} ${i + 1}`} aria-invalid={Boolean(error?.fields?.[`l.${i}.${k}`])} data-testid={`rp-${k}-${i}`} />;
  const filled = rows.filter((r) => r.itemId).length;
  return (
    <form className="mdm-panel pr-form no-print" aria-labelledby="rp-edit-h" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate data-testid="rp-editor"><h2 id="rp-edit-h">{t('ro.editTitle')}</h2>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="rp-edit-h" testid="rp-error" />
      {made && <p className="mdm-banner" role="status" data-testid="rp-made">{t('tr.madeAs', { no: made.docNo })}</p>}
      <fieldset disabled={Boolean(made)} className="iv-fieldset"><legend className="sr-only">{t('ro.editTitle')}</legend>
        <Region label={t('ro.editTitle')} testid="rp-grid-region"><table className="data-table" data-testid="rp-grid"><caption>{t('ro.editTitle')} <span className="muted" data-testid="rp-filled">{t('i.filledOf', { n: filled, of: rows.length })}</span></caption><thead><tr><th scope="col">{t('item')}</th>{LEVELS.map((k) => <th key={k} scope="col" className="num">{label[k]}</th>)}<th scope="col" className="num">{label.leadDays}</th><th scope="col">{t('ro.auto')}</th><th scope="col"><span className="sr-only">{t('remove')}</span></th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} data-testid={`rp-row-${i}`}><td data-label={t('item')}><select id={`rp-item-${i}-i`} value={r.itemId} onChange={(ev) => set(i, 'itemId', ev.target.value)} aria-label={`${t('item')} ${i + 1}`} aria-invalid={Boolean(error?.fields?.[`l.${i}.itemId`])} data-testid={`rp-item-${i}`}><option value="">{t('choose')}</option>{items.map((it) => <option key={it.id} value={it.id}>{it.code} · {it.name}</option>)}</select></td>
            {LEVELS.map((k) => <td key={k} className="num" data-label={label[k]}>{cell(i, k)}</td>)}<td className="num" data-label={label.leadDays}>{cell(i, 'leadDays', '1')}</td>
            <td data-label={t('ro.auto')}><label className="check"><input type="checkbox" checked={r.autoCalc} onChange={(ev) => set(i, 'autoCalc', ev.target.checked)} data-testid={`rp-auto-${i}`} /> <span className="sr-only">{t('ro.auto')} {i + 1}</span></label></td>
            <td><button type="button" className="btn" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label={`${t('remove')} ${i + 1}`} data-testid={`rp-remove-${i}`}>{t('remove')}</button></td></tr>)}</tbody></table></Region>
        <div className="pr-actions pr-big"><button type="button" id="rp-add" className="btn" onClick={() => setRows((x) => [...x, emptyRow()])} data-testid="rp-add">{t('g.addItem')}</button></div>
        <div className="form-grid"><Field label={t('ro.effective')} name="effectiveFrom" error={error}><input id="rp-effective-i" type="date" value={eff} onChange={(ev) => setEff(ev.target.value)} data-testid="rp-effective" /></Field><Field label={t('cn.reason')} name="reason" error={error}><input id="rp-reason-i" value={reason} onChange={(ev) => setReason(ev.target.value)} maxLength={500} data-testid="rp-reason" /></Field></div></fieldset>
      <div className="pr-actions pr-big">{!made && <button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="rp-save">{busy === 'save' ? t('cls.working') : t('ro.saveDraft')}</button>}<button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="rp-send">{busy === 'send' ? t('cls.working') : made ? t('tr.sendNow') : t('sendForApproval')}</button></div></form>
  );
}
export default function ReorderParamsPage() {
  const t = useT('inv'); usePageTitle(t('ro.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? []; const [p, setP] = useAddress({ store: '' }); const storeId = p.store; const [editing, setEditing] = useState(false); const act = useInvAct();
  const oq = useQuery({ queryKey: ['inv', 'reorder-options'], queryFn: ro.options, retry: false, enabled: !id }); const pq = useQuery({ queryKey: ['inv', 'reorder-params', storeId], queryFn: () => ro.params(storeId), retry: false, enabled: !id && !!storeId }); const iq = useQuery({ queryKey: ['inv', 'items-pick'], queryFn: () => iv.items(''), retry: false, enabled: editing });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="rc-h" data-testid="reorder-params"><Change key={id} t={t} id={id} /></section>;
  if (oq.error?.status === 403) return <NoPermission what={t('ro.title')} permission="inv.reorder.view" />; const live = pq.data ?? []; const stores = oq.data?.stores ?? []; const store = stores.find((s) => String(s.id) === String(storeId));
  const importFile = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return;
    const lines = (await f.text()).split(/\r?\n/).filter((l) => l.trim()).slice(1);
    if (lines.length === 0 || lines.length > 1000) { act.setError({ form: t('cls.fixFirst'), fields: { import: t('check.importRows') } }); return; }
    const rows = lines.map((l) => l.split(',').map((c) => c.replace(/^"|"$/g, '').trim())).map(([storeCode, itemCode, minQty, maxQty, reorderLevel, reorderQty, leadDays, autoCalc]) => ({ storeCode, itemCode, minQty: Number(minQty), maxQty: Number(maxQty), reorderLevel: Number(reorderLevel), reorderQty: Number(reorderQty), leadDays: Number(leadDays) || 0, autoCalc: /^(1|true|y)/i.test(autoCalc ?? '') }));
    await act.run('import', () => ro.importRows(rows), t('ro.imported'));
  };
  const csv = () => act.run('csv', async () => saveCsv(`reorder-parameters-${store ? store.code : storeId}.csv`, [['store', 'item', 'min', 'max', 'level', 'qty', 'lead', 'auto'], ...live.map((x) => [x.store, x.item.split(' ')[0], x.minQty, x.maxQty, x.reorderLevel, x.reorderQty, x.leadDays, x.autoCalc ? 1 : 0])]), t('cls.fileReady'));
  const below = live.filter((x) => x.projected < x.reorderLevel).length; const canEdit = perms.includes('inv.reorder.edit');
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rp-h" data-testid="reorder-params"><PageHeader id="rp-h" title={t('ro.title')} subtitle={t('ro.intro')} />
      <Related t={t} links={[{ to: '/inv/reorder-suggestions', text: t('rs.title'), testid: 'rp-suggestions' }, { to: '/inv/ageing', text: t('ag.title'), testid: 'rp-ageing' }]} />
      <div className="mdm-panel pr-form no-print"><Said t={t} act={act} fieldOf={{ import: ['rp-import', t('ro.import')] }} fallback="rp-h" testid="rp-page" />
        <div className="form-grid"><Field label={t('tr.store')} name="storeId" error={null}><select id="rp-store-i" value={storeId} onChange={(ev) => { setP('store', ev.target.value); setEditing(false); }} data-testid="rp-store"><option value="">{t('choose')}</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field></div>
        <div className="pr-actions pr-big">{storeId && canEdit && <button type="button" className={editing ? 'btn' : 'btn btn-primary'} aria-pressed={editing} onClick={() => setEditing(!editing)} data-testid="rp-edit">{t('ro.edit')}</button>}
          {storeId && canEdit && <Act t={t} act={act} k="recalc" label={t('ro.recalc')} onClick={async () => { const c = await act.run('recalc', () => ro.recalc(Number(storeId)), t('ro.recalced')); if (c?.id) navigateTo(`/inv/reorder-params?id=${c.id}`); }} testid="rp-recalc" />}
          {storeId && live.length > 0 && perms.includes('inv.reorder.export') && <Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="rp-export" />}
          {perms.includes('inv.reorder.import') && <label className="btn" aria-busy={act.busy === 'import'}>{act.busy === 'import' ? t('cls.working') : t('ro.import')}<input id="rp-import" type="file" accept=".csv,text/csv" onChange={importFile} disabled={Boolean(act.busy)} className="sr-only" data-testid="rp-import" /></label>}</div>
        {!storeId && <p className="muted" data-testid="rp-pick-store">{t('ro.pickStore')}</p>}</div>
      {storeId && <AsOf query={pq} t={t} testid="rp-asof" />}
      {storeId && (pq.isPending ? <Skeleton label={t('ro.title')} rows={3} /> : pq.isError ? <ErrorState error={pq.error} onRetry={pq.refetch} /> : editing ? (iq.isPending ? <Skeleton label={t('ro.title')} rows={3} /> : iq.isError ? <ErrorState error={iq.error} onRetry={iq.refetch} /> : <Editor key={storeId} t={t} storeId={storeId} live={live} items={iq.data ?? []} onSaved={(d) => navigateTo(`/inv/reorder-params?id=${d.id}`)} />) : live.length === 0 ? <div className="mdm-panel" data-testid="rp-empty"><h2>{t('ro.emptyTitle')}</h2><p>{t('ro.emptyBody')}</p></div> : (
        <Region label={t('ro.title')} testid="rp-table-region"><table className="data-table" data-testid="rp-table"><caption>{t('ro.title')} · {store ? `${store.code} · ${store.name}` : ''} <span className="muted" data-testid="rp-below">{t('ro.belowCount', { n: below, of: live.length })}</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('ro.minQty')}</th><th scope="col" className="num">{t('ro.reorderLevel')}</th><th scope="col" className="num">{t('ro.reorderQty')}</th><th scope="col" className="num">{t('ro.maxQty')}</th><th scope="col" className="num">{t('ro.leadDays')}</th><th scope="col" className="num">{t('ro.projected')}</th><th scope="col">{t('ro.auto')}</th></tr></thead>
          <tbody>{live.map((x) => <tr key={x.id} className={x.projected < x.reorderLevel ? 'is-warn' : ''} data-testid={`rp-live-${x.id}`}><th scope="row" data-label={t('item')}>{x.item}</th><td className="num" data-label={t('ro.minQty')}>{fmtQty(x.minQty)}</td><td className="num" data-label={t('ro.reorderLevel')}>{fmtQty(x.reorderLevel)}</td><td className="num" data-label={t('ro.reorderQty')}>{fmtQty(x.reorderQty)}</td><td className="num" data-label={t('ro.maxQty')}>{fmtQty(x.maxQty)}</td><td className="num" data-label={t('ro.leadDays')}>{x.leadDays}</td><td className="num" data-label={t('ro.projected')}>{fmtQty(x.projected)} {x.uom}{x.projected < x.reorderLevel ? ` · ${t('ro.belowLevel')}` : ''}</td><td data-label={t('ro.auto')}>{x.autoCalc ? t('cn.yes') : t('cn.no')}</td></tr>)}</tbody></table></Region>))}
      <h2>{t('ro.changesTitle')}</h2>
      <ListReport listCode="inv.reorder_changes" endpoint="/inv/reorder-changes" exportEndpoint="/ui/lists/inv.reorder_changes/export" title={t('ro.changesTitle')} session={session.data} rowHref={(r) => `/inv/reorder-params?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/reorder-params?id=${r.id}`)} cardFields={['docNo', 'store', 'status']} statusKey="status" dateKey="date" empty={{ title: t('ro.changesEmptyTitle'), text: t('ro.changesEmptyBody') }} address /></section>
  );
}
