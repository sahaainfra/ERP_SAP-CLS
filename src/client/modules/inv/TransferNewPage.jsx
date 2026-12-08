import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { fmtQty, iv, today, tr } from './api.js';
import { ScanInput } from './ScanParts.jsx';
import { Related } from './inv-cls.jsx';
import { checkTransfer } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Transfer Request (part 16.05, FR-01): from store, to store, items, quantities and the date it is wanted. The request is approved by the construction manager of the source; between projects the project managers of both approve too.
// P464: everything is checked before it is sent (the two stores, not the same; a wanted-by day not before today; a reason up to 500; each line with an item and a quantity above zero), said in one summary
// linked to the field, and what was typed stays when the server refuses or the connection drops. A request made but not sent (the connection dropped between saving and sending) is not made twice: the
// page says its number and sending again only sends it. Each line names its unit; the lines filled are counted. Who approves and whether it is between projects stay the server's.
export default function TransferNewPage() {
  const t = useT('inv'); usePageTitle(t('tr.newTitle')); const qc = useQueryClient(); const sp = useSearch(); const mrId = Number(sp.get('mr')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const [f, setF] = useState({ fromStoreId: '', toStoreId: '', requiredBy: '', interState: false, reason: '', lines: [{ itemId: '', qty: '' }] }); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const [made, setMade] = useState(null); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const oq = useQuery({ queryKey: ['inv', 'transfer-options'], queryFn: tr.options, retry: false }); const iq = useQuery({ queryKey: ['inv', 'items-pick'], queryFn: () => iv.items(''), retry: false });
  const pf = useQuery({ queryKey: ['inv', 'transfer-prefill', mrId], queryFn: () => tr.prefill({ mrId }), enabled: Boolean(mrId), retry: false });
  useEffect(() => { if (pf.data) setF((x) => ({ ...x, requiredBy: pf.data.requiredBy ?? '', lines: pf.data.lines.map((l) => ({ itemId: String(l.itemId), qty: String(l.qty) })) })); }, [pf.data]);
  if (oq.error?.status === 403 || (session.isSuccess && !perms.includes('inv.transfer.create'))) return <NoPermission what={t('tr.newTitle')} permission="inv.transfer.create" />;
  if (oq.isPending || iq.isPending) return <Skeleton label={t('tr.newTitle')} rows={4} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const stores = oq.data.stores; const items = iq.data ?? []; const from = stores.find((s) => String(s.id) === f.fromStoreId); const to = stores.find((s) => String(s.id) === f.toStoreId); const inter = from && to && (from.projectId ?? 0) !== (to.projectId ?? 0);
  const line = (i, k, v) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const unitOf = (itemId) => { const it = items.find((x) => String(x.id) === String(itemId)); return it ? (it.uom ?? it.baseUom ?? '') : ''; };
  const body = () => ({ fromStoreId: Number(f.fromStoreId), toStoreId: Number(f.toStoreId), requiredBy: f.requiredBy || null, interState: f.interState, reason: f.reason.trim() || null, ...(mrId ? { mrId } : {}), lines: f.lines.filter((l) => l.itemId && Number(l.qty) > 0).map((l) => ({ itemId: Number(l.itemId), qty: Number(l.qty) })) });
  const save = async (send) => {
    if (busy) return;
    const found = made ? {} : checkTransfer(f, { today: today() }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(send ? 'send' : 'save'); let d = made;
    try { if (!d) { d = await tr.create(body()); setMade(d); } if (send) d = await tr.act(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/transfers?id=${d.id}`); }
    catch (x) { const e = errorInfo(x); setError(d ? { ...e, form: t('tr.madeNotSent', { no: d.docNo, why: e.form ?? '' }) } : e); } finally { setBusy(null); }
  };
  const filled = f.lines.filter((l) => l.itemId && Number(l.qty) > 0).length;
  const fieldOf = { fromStoreId: ['tn-from-i', t('tr.from')], toStoreId: ['tn-to-i', t('tr.to')], requiredBy: ['tn-required-i', t('tr.requiredBy')], reason: ['tn-reason-i', t('reason')], lines: ['tn-item-0-i', t('r.lines')],
    ...Object.fromEntries(f.lines.flatMap((_, i) => [[`lines.${i}.itemId`, [`tn-item-${i}-i`, `${t('item')} ${i + 1}`]], [`lines.${i}.qty`, [`tn-qty-${i}-i`, `${t('i.qty')} ${i + 1}`]]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="tn-h" data-testid="transfer-new"><PageHeader id="tn-h" title={t('tr.newTitle')} subtitle={t('tr.newHelp')} meta={pf.data ? <>{pf.data.mrNo}</> : null} />
      <Related t={t} links={[{ to: '/inv/transfers', text: t('tr.title'), testid: 'tn-list' }]} />
      {!made && <ScanInput t={t} testId="tn-scan" onResult={(r) => { if (r.itemId) setF((x) => { const i = x.lines.findIndex((l) => !l.itemId); return i >= 0 ? { ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, itemId: String(r.itemId) } : l)) } : { ...x, lines: [...x.lines, { itemId: String(r.itemId), qty: '' }] }; }); }} />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="tn-h" testid="tn-error" />
        {made && <p className="mdm-banner" role="status" data-testid="tn-made">{t('tr.madeAs', { no: made.docNo })}</p>}
        <fieldset disabled={Boolean(made)} className="iv-fieldset"><legend className="sr-only">{t('tr.newTitle')}</legend><div className="form-grid">
          <Field label={t('tr.from')} name="fromStoreId" error={error}><select id="tn-from-i" required value={f.fromStoreId} onChange={(ev) => set('fromStoreId', ev.target.value)} data-testid="tn-from"><option value="">{t('choose')}</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}{s.project ? ` (${s.project})` : ''}</option>)}</select></Field>
          <Field label={t('tr.to')} name="toStoreId" error={error}><select id="tn-to-i" required value={f.toStoreId} onChange={(ev) => set('toStoreId', ev.target.value)} data-testid="tn-to"><option value="">{t('choose')}</option>{stores.filter((s) => String(s.id) !== f.fromStoreId).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}{s.project ? ` (${s.project})` : ''}</option>)}</select></Field>
          <Field label={t('tr.requiredBy')} name="requiredBy" error={error}><input id="tn-required-i" type="date" min={today()} value={f.requiredBy} onChange={(ev) => set('requiredBy', ev.target.value)} data-testid="tn-required" /></Field>
          <Field label={t('reason')} name="reason" error={error}><input id="tn-reason-i" value={f.reason} maxLength={500} onChange={(ev) => set('reason', ev.target.value)} data-testid="tn-reason" /></Field></div>
          {inter && <p className="mdm-banner" role="status" data-testid="tn-inter">{t('tr.interNote')}</p>}
          <label className="check"><input type="checkbox" checked={f.interState} onChange={(ev) => set('interState', ev.target.checked)} data-testid="tn-state" /> {t('tr.interState')}</label>
          <Region label={t('r.lines')} testid="tn-lines-region"><table className="data-table" data-testid="tn-lines"><caption>{t('r.lines')} <span className="muted" data-testid="tn-filled">{t('i.filledOf', { n: filled, of: f.lines.length })}</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col">{t('uom')}</th><th scope="col"><span className="sr-only">{t('remove')}</span></th></tr></thead>
            <tbody>{f.lines.map((l, i) => <tr key={i}><td data-label={t('item')}><select id={`tn-item-${i}-i`} aria-label={`${t('item')} ${i + 1}`} aria-invalid={Boolean(error?.fields?.[`lines.${i}.itemId`])} value={l.itemId} onChange={(ev) => line(i, 'itemId', ev.target.value)} data-testid={`tn-item-${i}`}><option value="">{t('choose')}</option>{items.map((it) => <option key={it.id} value={it.id}>{it.code} · {it.name}</option>)}</select></td>
              <td data-label={t('i.qty')}><input id={`tn-qty-${i}-i`} aria-label={`${t('i.qty')} ${i + 1}`} aria-invalid={Boolean(error?.fields?.[`lines.${i}.qty`])} type="number" inputMode="decimal" min="0" step="0.001" value={l.qty} onChange={(ev) => line(i, 'qty', ev.target.value)} className="pr-cell" data-testid={`tn-qty-${i}`} /></td>
              <td data-label={t('uom')} data-testid={`tn-uom-${i}`}>{unitOf(l.itemId) || '—'}{l.qty && Number(l.qty) > 0 ? ` · ${fmtQty(Number(l.qty))}` : ''}</td>
              <td>{f.lines.length > 1 && <button type="button" className="btn" aria-label={`${t('remove')} ${i + 1}`} onClick={() => setF((x) => ({ ...x, lines: x.lines.filter((_, j) => j !== i) }))} data-testid={`tn-remove-${i}`}>{t('remove')}</button>}</td></tr>)}</tbody></table></Region>
          <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => setF((x) => ({ ...x, lines: [...x.lines, { itemId: '', qty: '' }] }))} data-testid="tn-add">{t('g.addItem')}</button></div></fieldset>
        <div className="pr-actions pr-big">{!made && <button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="tn-save">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button>}<button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="tn-send">{busy === 'send' ? t('cls.working') : made ? t('tr.sendNow') : t('sendForApproval')}</button></div></form></section>
  );
}
