import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { GATE_TONE, download, fmtDate, fmtQty, fmtTime, gt, today } from './api.js';
import { OfflineNotice, useOnline } from './GateParts.jsx';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkPass } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Gate Pass request (part 16.02, FR-05): what leaves the site, where it goes and why. Returnable material needs a return date. The construction manager (or the store manager) approves; non-returnable material and scrap also need the project manager. The approved pass carries the QR code that the gate scans.
// P455: the request is checked before anything is sent (site, a returnable pass's return date not before today, a vendor return's vendor, destination, purpose, the vehicle and each item described with a
// quantity above zero and a unit), each problem said in a summary that moves to the field, and what was typed stays when the server refuses (a pass changed by someone else meanwhile says so). The
// items are counted. Withdrawing, amending and cancelling ask the reason on the page; discarding a draft is asked first; a return or a rejection says why; every action goes once with a working label.
// The approval route, the QR code and the overdue days stay the server's.
const TYPES = ['RETURNABLE', 'NON_RETURNABLE', 'SCRAP', 'VENDOR_RETURN'];
const blank = () => ({ siteId: '', type: 'RETURNABLE', expectedReturn: '', vendorId: '', vehicleNo: '', driverName: '', destination: '', purpose: '', items: [{ description: '', qty: '', uom: 'nos' }] });
const toBody = (f, withSite) => ({ ...(withSite ? { siteId: Number(f.siteId) } : {}), type: f.type, expectedReturn: f.type === 'RETURNABLE' ? f.expectedReturn || null : null, vendorId: f.type === 'VENDOR_RETURN' && f.vendorId ? Number(f.vendorId) : null, vehicleNo: f.vehicleNo.trim() || null, driverName: f.driverName.trim() || null, destination: f.destination.trim(), purpose: f.purpose.trim(), items: f.items.map((l) => ({ description: l.description.trim(), qty: Number(l.qty), uom: l.uom.trim() })) });

function PassForm({ t, edit }) {
  const qc = useQueryClient(); const opt = useQuery({ queryKey: ['inv', 'gate-options'], queryFn: gt.options, retry: false }); const vq = useQuery({ queryKey: ['inv', 'gate-vendors', ''], queryFn: () => gt.vendors(''), retry: false });
  const [f, setF] = useState(() => (edit ? { siteId: String(edit.siteId), type: edit.type, expectedReturn: edit.expectedReturn ?? '', vendorId: edit.vendorId ? String(edit.vendorId) : '', vehicleNo: edit.vehicleNo ?? '', driverName: edit.driverName ?? '', destination: edit.destination, purpose: edit.purpose, items: edit.items.map((l) => ({ description: l.description, qty: String(l.qty), uom: l.uom })) } : blank()));
  const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const line = (i, k, v) => setF((x) => ({ ...x, items: x.items.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  usePageTitle(t('g.passTitle'));
  if (opt.error?.status === 403) return <NoPermission what={t('g.passTitle')} permission="inv.pass.create" />;
  if (opt.isPending) return <Skeleton label={t('g.passTitle')} rows={4} />;
  if (opt.isError) return <ErrorState error={opt.error} onRetry={opt.refetch} />;
  const save = async (send) => {
    if (busy) return;
    const found = checkPass(f, { today: today(), editing: Boolean(edit) }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = edit ? await gt.passUpdate(edit.id, { ...toBody(f, false), rowVersion: edit.rowVersion }) : await gt.passCreate(toBody(f, true)); if (send) d = await gt.passAct(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/gate-pass?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { siteId: ['gp-site-i', t('g.site')], type: ['gp-type-i', t('g.passType')], expectedReturn: ['gp-return-i', t('g.expectedReturn')], vendorId: ['gp-vendor-i', t('g.vendor')], destination: ['gp-destination-i', t('g.destination')], purpose: ['gp-purpose-i', t('g.purpose')], vehicleNo: ['gp-vehicle-i', t('g.vehicleNo')], driverName: ['gp-driver-i', t('g.driver')], items: ['gp-item-0-i', t('g.items')],
    ...Object.fromEntries(f.items.flatMap((_, i) => [[`items.${i}.description`, [`gp-item-${i}-i`, t('g.itemN', { n: i + 1 })]], [`items.${i}.qty`, [`gp-qty-${i}-i`, `${t('g.itemN', { n: i + 1 })} · ${t('qty')}`]], [`items.${i}.uom`, [`gp-uom-${i}-i`, `${t('g.itemN', { n: i + 1 })} · ${t('uom')}`]]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="gp-h" data-testid="gate-pass-form"><PageHeader id="gp-h" title={edit ? edit.docNo : t('g.passTitle')} subtitle={t('g.passHelp')} />
      <Related t={t} links={[{ to: edit ? `/inv/gate-pass?id=${edit.id}` : '/inv/gate-passes', text: edit ? t('back') : t('g.returnables'), testid: 'gp-back' }]} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="gp-h" testid="gp-error" />
        <div className="form-grid">
          <Field label={t('g.site')} name="siteId" error={error}><select id="gp-site-i" required value={f.siteId} disabled={Boolean(edit)} onChange={(ev) => set('siteId', ev.target.value)} data-testid="gp-site"><option value="">{t('choose')}</option>{opt.data.sites.map((s) => <option key={s.id} value={s.id}>{s.project} · {s.name}</option>)}</select></Field>
          <Field label={t('g.passType')} name="type" error={error}><select id="gp-type-i" value={f.type} onChange={(ev) => set('type', ev.target.value)} data-testid="gp-type">{TYPES.map((x) => <option key={x} value={x}>{t(`g.pt.${x}`)}</option>)}</select></Field>
          {f.type === 'RETURNABLE' && <Field label={t('g.expectedReturn')} name="expectedReturn" error={error}><input id="gp-return-i" required type="date" min={today()} value={f.expectedReturn} onChange={(ev) => set('expectedReturn', ev.target.value)} data-testid="gp-return" /></Field>}
          {f.type === 'VENDOR_RETURN' && <Field label={t('g.vendor')} name="vendorId" error={error}><select id="gp-vendor-i" required value={f.vendorId} onChange={(ev) => set('vendorId', ev.target.value)} data-testid="gp-vendor"><option value="">{t('choose')}</option>{(vq.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>}
          <Field label={t('g.destination')} name="destination" error={error}><input id="gp-destination-i" required value={f.destination} onChange={(ev) => set('destination', ev.target.value)} maxLength={200} data-testid="gp-destination" /></Field>
          <Field label={t('g.purpose')} name="purpose" error={error}><input id="gp-purpose-i" required value={f.purpose} onChange={(ev) => set('purpose', ev.target.value)} maxLength={300} data-testid="gp-purpose" /></Field>
          <Field label={t('g.vehicleNo')} name="vehicleNo" error={error}><input id="gp-vehicle-i" value={f.vehicleNo} onChange={(ev) => set('vehicleNo', ev.target.value.toUpperCase())} maxLength={20} autoComplete="off" data-testid="gp-vehicle" /></Field>
          <Field label={t('g.driver')} name="driverName" error={error}><input id="gp-driver-i" value={f.driverName} onChange={(ev) => set('driverName', ev.target.value)} maxLength={80} /></Field></div>
        <Region label={t('g.items')} testid="gp-items-region"><table className="data-table" data-testid="gp-items"><caption>{t('g.items')} <span className="muted">({f.items.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('qty')}</th><th scope="col">{t('uom')}</th><th scope="col"><span className="sr-only">{t('remove')}</span></th></tr></thead>
          <tbody>{f.items.map((l, i) => <tr key={i}><td data-label={t('item')}><input id={`gp-item-${i}-i`} aria-label={t('g.itemN', { n: i + 1 })} value={l.description} onChange={(ev) => line(i, 'description', ev.target.value)} maxLength={200} data-testid={`gp-item-${i}`} /></td><td data-label={t('qty')}><input id={`gp-qty-${i}-i`} aria-label={`${t('g.itemN', { n: i + 1 })} · ${t('qty')}`} type="number" inputMode="decimal" min="0" step="0.001" value={l.qty} onChange={(ev) => line(i, 'qty', ev.target.value)} className="pr-cell" data-testid={`gp-qty-${i}`} /></td><td data-label={t('uom')}><input id={`gp-uom-${i}-i`} aria-label={`${t('g.itemN', { n: i + 1 })} · ${t('uom')}`} value={l.uom} onChange={(ev) => line(i, 'uom', ev.target.value)} maxLength={20} className="pr-cell" data-testid={`gp-uom-${i}`} /></td><td>{f.items.length > 1 && <button type="button" className="btn" aria-label={`${t('remove')} ${t('g.itemN', { n: i + 1 })}`} onClick={() => setF((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }))} data-testid={`gp-remove-${i}`}>{t('remove')}</button>}</td></tr>)}</tbody></table></Region>
        <div className="pr-actions"><button type="button" className="btn" disabled={f.items.length >= 100} onClick={() => setF((x) => ({ ...x, items: [...x.items, { description: '', qty: '', uom: 'nos' }] }))} data-testid="gp-add-item">{t('g.addItem')}</button></div>
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="gp-save">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="gp-send">{busy === 'send' ? t('cls.working') : t('sendForApproval')}</button></div></form></section>
  );
}

function Pass({ t, id }) {
  const online = useOnline(); const q = useQuery({ queryKey: ['inv', 'pass', id], queryFn: () => gt.pass(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'pass-history', id, q.data?.status], queryFn: () => gt.passHistory(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); usePageTitle(t('g.passTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('g.passTitle')} permission="inv.pass.view" />;
  if (q.isPending) return <Skeleton label={t('g.passTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const p = q.data; const can = p.can;
  const done = { withdraw: t('withdrawn'), amend: t('g.amended'), cancel: t('cancelled') };
  const discard = () => { if (act.ask(t('g.discardAsk', { no: p.docNo }))) act.run('discard', async () => { await gt.passDelete(p.id); navigateTo('/inv/gate-passes'); return true; }, null); };
  const totalQty = p.items.reduce((s, l) => s + Number(l.qty || 0), 0); const oneUom = new Set(p.items.map((l) => l.uom)).size === 1;
  return (
    <div data-testid="gp-object" data-status={p.status}>
      <PageHeader id="gp-h" title={<>{p.docNo} <StatusBadge status={GATE_TONE[p.status]} label={t(`gps.${p.status}`)} /> {p.overdue && <strong data-testid="gp-overdue">{t('g.overdueDays', { n: p.daysOverdue })}</strong>}</>} meta={<>{p.site} · {t(`g.pt.${p.type}`)}</>} />
      <Related t={t} links={[{ to: '/inv/gate-passes', text: t('g.returnables'), testid: 'gp-list' }, { to: '/inv/gate-register?tab=out', text: t('g.registerTitle'), testid: 'gp-register' }, { to: `/workflow/instance?id=${p.workflowInstanceId}`, text: t('approval'), testid: 'gp-approval', show: Boolean(p.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="gp-asof" />
      <OfflineNotice t={t} on={online} />
      <Said t={t} act={act} fieldOf={{ comment: ['gp-comment-i', t('comment')] }} fallback="gp-h" testid="gp" />
      <dl className="kv"><div><dt>{t('g.destination')}</dt><dd>{p.destination}</dd></div><div><dt>{t('g.purpose')}</dt><dd>{p.purpose}</dd></div>{p.returnable && <div><dt>{t('g.expectedReturn')}</dt><dd>{fmtDate(p.expectedReturn)}</dd></div>}{p.vendor && <div><dt>{t('g.vendor')}</dt><dd>{p.vendor}</dd></div>}<div><dt>{t('g.vehicleNo')}</dt><dd>{p.vehicleNo ?? '—'} {p.driverName ?? ''}</dd></div><div><dt>{t('g.requestedBy')}</dt><dd>{p.requestedBy}</dd></div>{p.approvedBy && <div><dt>{t('approvedBy')}</dt><dd>{p.approvedBy}</dd></div>}{p.timeOut && <div><dt>{t('g.timeOut')}</dt><dd>{fmtTime(p.timeOut)} ({p.verifiedBy})</dd></div>}{p.returnedOn && <div><dt>{t('g.returnedOn')}</dt><dd>{fmtDate(p.returnedOn)}</dd></div>}</dl>
      <Region label={t('g.items')} testid="gp-lines-region"><table className="data-table" data-testid="gp-lines"><caption>{t('g.items')} <span className="muted">({p.items.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('qty')}</th><th scope="col">{t('uom')}</th></tr></thead><tbody>{p.items.map((l, i) => <tr key={i}><th scope="row">{l.description}</th><td className="num">{fmtQty(l.qty)}</td><td>{l.uom}</td></tr>)}</tbody>
        {oneUom && p.items.length > 1 && <tfoot><tr><th scope="row">{t('total')}</th><td className="num" data-testid="gp-lines-total">{fmtQty(totalQty)}</td><td>{p.items[0].uom}</td></tr></tfoot>}</table></Region>
      {p.qrImage && <figure className="mdm-panel" data-testid="gp-qr"><img src={p.qrImage} alt={t('g.qrAlt', { code: p.docNo })} width={220} height={220} /><figcaption>{p.qrCode}</figcaption></figure>}
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), amend: t('g.amend'), cancel: t('cancel') }} send={(action, reason) => gt.passAct(p.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="gp-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="gp-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => gt.passAct(p.id, 'submit'), t('submitted'))} testid="gp-submit" />}
        {can.edit && <Link to={`/inv/gate-pass?edit=${p.id}`} className="btn" data-testid="gp-edit">{t('g.edit')}</Link>}
        {can.markReturned && <Act t={t} act={act} k="return" primary label={t('g.markBack')} onClick={() => act.run('return', () => gt.passAct(p.id, 'return', {}), t('g.markedBack'))} testid="gp-return-btn" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="gp-withdraw">{t('withdraw')}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="gp-amend">{t('g.amend')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="gp-cancel">{t('cancel')}</button>}
        {can.delete && <Act t={t} act={act} k="discard" label={t('g.discard')} onClick={discard} testid="gp-discard" />}
        {['APPROVED', 'OUT', 'CLOSED'].includes(p.status) && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/passes/${p.id}/print`, `${p.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="gp-print" />}
      </div>
      {p.taskId && <Decide t={t} act={act} taskId={p.taskId} testid="gp" />}
      <History t={t} data={hq.data} testId="gp-history" />
    </div>
  );
}
export default function GatePassPage() {
  const t = useT('inv'); const sp = useSearch(); const id = Number(sp.get('id')) || null; const edit = Number(sp.get('edit')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const eq = useQuery({ queryKey: ['inv', 'pass', edit], queryFn: () => gt.pass(edit), enabled: Boolean(edit), retry: false });
  if (edit) return eq.error?.status === 403 || eq.error?.status === 404 ? <NoPermission what={t('g.passTitle')} permission="inv.pass.edit" /> : eq.isPending ? <Skeleton label={t('g.passTitle')} rows={4} /> : eq.isError ? <ErrorState error={eq.error} onRetry={eq.refetch} /> : <PassForm key={edit} t={t} edit={eq.data} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="gp-h" data-testid="gate-pass"><Pass key={id} t={t} id={id} /></section>;
  if (session.isSuccess && !perms.includes('inv.pass.create')) return <NoPermission what={t('g.passTitle')} permission="inv.pass.create" />;
  return <PassForm t={t} edit={null} />;
}
