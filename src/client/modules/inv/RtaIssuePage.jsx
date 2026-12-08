import { Fragment, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Summary, mineOf } from '../site/records-parts.jsx';
import { fmtQty, ra, today } from './api.js';
import { ScanInput } from './ScanParts.jsx';
import { Related } from './inv-cls.jsx';
import { checkRtaMovement } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Issue or return assets (part 16.08, FR-03, mobile): one form for the issue to a work front or subcontractor, the return by condition, a receipt, a transfer, a hire-in or hire-out and a repair.
// P477: everything the server checks is checked before it is sent (the stores the movement needs, not the same twice; for an issue a work front or subcontractor, the project and a return day not before the
// movement; for a return what is held and a split above zero and not above it; for a hire-in the vendor and a rate above zero; a quantity above zero; a day not after today), said in one summary linked to the
// field, and what was typed stays when the server refuses or the connection drops. A movement saved but not sent is not saved twice: the page says its number and sending again only sends it. A return
// shows the split against what is held (conservation of quantity).
const TYPES = ['ISSUE', 'RETURN', 'RECEIPT', 'TRANSFER', 'HIRE_IN', 'HIRE_OUT', 'REPAIR_OUT', 'REPAIR_IN'];
const FROM = ['ISSUE', 'TRANSFER', 'HIRE_OUT', 'REPAIR_OUT', 'REPAIR_IN']; const TO = ['RECEIPT', 'TRANSFER', 'HIRE_IN', 'RETURN'];
const SPLIT = [['qtyGood', 'ra.qtyGood', 'ri-good'], ['qtyRepairable', 'ra.qtyRepairable', 'ri-repairable'], ['qtyScrap', 'ra.qtyScrap', 'ri-scrap'], ['qtyLost', 'ra.qtyLost', 'ri-lost']];
export default function RtaIssuePage() {
  const t = useT('inv'); usePageTitle(t('ra.issueTitle')); const qc = useQueryClient(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [f, setF] = useState({ type: 'ISSUE', itemId: '', qty: '', fromStoreId: '', toStoreId: '', partyId: '', workFront: '', projectId: '', expectedReturn: '', movementDate: today(), ownership: 'OWNED', hireId: '', holdingId: '', qtyGood: '', qtyRepairable: '', qtyScrap: '', qtyLost: '', vendorId: '', hireRate: '', hireBasis: 'DAY', orderRef: '', reason: '' });
  const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const [made, setMade] = useState(null); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const oq = useQuery({ queryKey: ['inv', 'rta-options'], queryFn: ra.options, retry: false }); const hq = useQuery({ queryKey: ['inv', 'rta-holdings', f.itemId], queryFn: () => ra.holdings(f.itemId), retry: false, enabled: f.type === 'RETURN' && !!f.itemId });
  if (oq.error?.status === 403 || (session.isSuccess && !perms.includes('inv.movement.create'))) return <NoPermission what={t('ra.issueTitle')} permission="inv.movement.create" />;
  if (oq.isPending) return <Skeleton label={t('ra.issueTitle')} rows={4} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const T = f.type; const n = (v) => (v === '' ? undefined : Number(v));
  const items = o.items; const hires = o.hires.filter((h) => !f.itemId || String(h.itemId) === f.itemId); const holds = hq.data ?? []; const holding = holds.find((h) => String(h.id) === f.holdingId);
  const body = () => ({ type: T, itemId: Number(f.itemId), movementDate: f.movementDate, reason: f.reason.trim() || null,
    ...(T === 'RETURN' ? { holdingId: Number(f.holdingId), toStoreId: Number(f.toStoreId), qtyGood: n(f.qtyGood) ?? 0, qtyRepairable: n(f.qtyRepairable) ?? 0, qtyScrap: n(f.qtyScrap) ?? 0, qtyLost: n(f.qtyLost) ?? 0 } : { qty: Number(f.qty) }),
    ...(FROM.includes(T) ? { fromStoreId: Number(f.fromStoreId) } : {}), ...(TO.includes(T) && T !== 'RETURN' ? { toStoreId: Number(f.toStoreId) } : {}),
    ...(T === 'ISSUE' ? { ...(f.partyId ? { partyId: Number(f.partyId) } : {}), ...(f.workFront.trim() ? { workFront: f.workFront.trim() } : {}), projectId: Number(f.projectId), expectedReturn: f.expectedReturn || undefined, ownership: f.ownership, ...(f.ownership === 'HIRED' ? { hireId: Number(f.hireId) } : {}) } : {}),
    ...(T === 'HIRE_IN' ? { vendorId: Number(f.vendorId), hireRate: Number(f.hireRate), hireBasis: f.hireBasis, ...(f.orderRef.trim() ? { orderRef: f.orderRef.trim() } : {}) } : {}), ...(T === 'HIRE_OUT' ? { hireId: Number(f.hireId) } : {}) });
  const save = async (send) => {
    if (busy) return;
    const found = made ? {} : checkRtaMovement(f, { today: today(), held: holding ? holding.qty : null }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(send ? 'send' : 'save'); let d = made;
    try { if (!d) { d = await ra.create(body()); setMade(d); } if (send) d = await ra.act(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/rta-movements?id=${d.id}`); }
    catch (x) { const e = errorInfo(x); setError(d ? { ...e, form: t('tr.madeNotSent', { no: d.docNo, why: e.form ?? '' }) } : e); } finally { setBusy(null); }
  };
  const fieldOf = { type: ['ri-type-i', t('ra.what')], itemId: ['ri-item-i', t('item')], fromStoreId: ['ri-from-i', t('ra.fromStore')], toStoreId: ['ri-to-i', t('ra.toStore')], holdingId: ['ri-holding-i', t('ra.holding')], qty: ['ri-qty-i', t('i.qty')],
    qtyGood: ['ri-good-i', t('ra.qtyGood')], qtyRepairable: ['ri-repairable-i', t('ra.qtyRepairable')], qtyScrap: ['ri-scrap-i', t('ra.qtyScrap')], qtyLost: ['ri-lost-i', t('ra.qtyLost')], partyId: ['ri-party-i', t('ra.party')], workFront: ['ri-front-i', t('ra.workFront')],
    projectId: ['ri-project-i', t('ra.project')], expectedReturn: ['ri-expected-i', t('ra.expected')], hireId: ['ri-hire-i', t('ra.hire')], vendorId: ['ri-vendor-i', t('ra.vendor')], hireRate: ['ri-rate-i', t('ra.hireRate')], orderRef: ['ri-order-i', t('ra.orderRef')], movementDate: ['ri-date-i', t('r.date')], reason: ['ri-reason-i', t('cn.reason')] };
  const sel = (k, list, label, testid, empty = t('choose')) => <select id={`${testid}-i`} value={f[k]} onChange={(ev) => set(k, ev.target.value)} aria-invalid={Boolean(error?.fields?.[k])} data-testid={testid}><option value="">{empty}</option>{list.map((x) => <option key={x.id} value={x.id}>{label(x)}</option>)}</select>;
  const qtyIn = (k, label, testid, step = '0.001') => <Field label={label} name={k} error={error}><input id={`${testid}-i`} type="number" inputMode="decimal" min="0" step={step} value={f[k]} onChange={(ev) => set(k, ev.target.value)} className="iv-result" data-testid={testid} /></Field>;
  const split = SPLIT.reduce((s, [k]) => s + (Number(f[k]) || 0), 0);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ri-h" data-testid="rta-issue"><PageHeader id="ri-h" title={t('ra.issueTitle')} subtitle={t('ra.issueHelp')} />
      <Related t={t} links={[{ to: '/inv/rta-movements', text: t('ra.movementsTitle'), testid: 'ri-movements' }, { to: '/inv/rta', text: t('ra.title'), testid: 'ri-dashboard' }]} />
      {!made && <ScanInput t={t} testId="ri-scan" onResult={(r) => { if (r.itemId && items.some((i) => i.id === r.itemId)) set('itemId', String(r.itemId)); }} />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="ri-h" testid="ri-error" />
        {made && <p className="mdm-banner" role="status" data-testid="ri-made">{t('tr.madeAs', { no: made.docNo })}</p>}
        <fieldset disabled={Boolean(made)} className="iv-fieldset"><legend className="sr-only">{t('ra.issueTitle')}</legend><div className="form-grid">
          <Field label={t('ra.what')} name="type" error={error}><select id="ri-type-i" value={T} onChange={(ev) => setF({ ...f, type: ev.target.value, holdingId: '' })} data-testid="ri-type">{TYPES.map((x) => <option key={x} value={x}>{t(`ra.mt.${x}`)}</option>)}</select></Field>
          <Field label={t('item')} name="itemId" error={error}>{sel('itemId', items, (i) => `${i.code} · ${i.name}`, 'ri-item')}</Field>
          {FROM.includes(T) && <Field label={t('ra.fromStore')} name="fromStoreId" error={error}>{sel('fromStoreId', o.stores, (s) => `${s.code} · ${s.name}`, 'ri-from')}</Field>}
          {TO.includes(T) && <Field label={t('ra.toStore')} name="toStoreId" error={error}>{sel('toStoreId', o.stores.filter((s) => T !== 'TRANSFER' || String(s.id) !== f.fromStoreId), (s) => `${s.code} · ${s.name}`, 'ri-to')}</Field>}
          {T === 'RETURN' ? <Field label={t('ra.holding')} name="holdingId" error={error}><select id="ri-holding-i" value={f.holdingId} onChange={(ev) => set('holdingId', ev.target.value)} aria-invalid={Boolean(error?.fields?.holdingId)} data-testid="ri-holding"><option value="">{f.itemId ? t('choose') : t('ra.pickItemFirst')}</option>{holds.map((h) => <option key={h.id} value={h.id}>{h.party ?? h.workFront} · {fmtQty(h.qty)}{h.overdue ? ` · ${t('ra.overdue')}` : ''}</option>)}</select></Field>
            : qtyIn('qty', t('i.qty'), 'ri-qty')}
          {T === 'RETURN' && SPLIT.map(([k, label, testid]) => <Fragment key={k}>{qtyIn(k, t(label), testid)}</Fragment>)}
          {T === 'ISSUE' && <>
            <Field label={t('ra.party')} name="partyId" error={error}>{sel('partyId', o.parties, (p) => p.name, 'ri-party', t('ra.noParty'))}</Field>
            <Field label={t('ra.workFront')} name="workFront" error={error}><input id="ri-front-i" value={f.workFront} onChange={(ev) => set('workFront', ev.target.value)} maxLength={80} data-testid="ri-front" /></Field>
            <Field label={t('ra.project')} name="projectId" error={error}>{sel('projectId', o.projects, (p) => `${p.code} · ${p.name}`, 'ri-project')}</Field>
            <Field label={t('ra.expected')} name="expectedReturn" error={error}><input id="ri-expected-i" type="date" min={f.movementDate || undefined} value={f.expectedReturn} onChange={(ev) => set('expectedReturn', ev.target.value)} data-testid="ri-expected" /></Field>
            <Field label={t('ra.ownership')} name="ownership" error={error}><select id="ri-ownership-i" value={f.ownership} onChange={(ev) => set('ownership', ev.target.value)} data-testid="ri-ownership"><option value="OWNED">{t('ra.own')}</option><option value="HIRED">{t('ra.hired')}</option></select></Field></>}
          {(T === 'HIRE_OUT' || (T === 'ISSUE' && f.ownership === 'HIRED')) && <Field label={t('ra.hire')} name="hireId" error={error}>{sel('hireId', hires, (h) => `${h.label} · ${fmtQty(h.qty)}`, 'ri-hire')}</Field>}
          {T === 'HIRE_IN' && <><Field label={t('ra.vendor')} name="vendorId" error={error}>{sel('vendorId', o.parties, (p) => p.name, 'ri-vendor')}</Field>{qtyIn('hireRate', t('ra.hireRate'), 'ri-rate', '0.01')}
            <Field label={t('ra.basis')} name="hireBasis" error={error}><select id="ri-basis-i" value={f.hireBasis} onChange={(ev) => set('hireBasis', ev.target.value)} data-testid="ri-basis"><option value="DAY">{t('ra.b.DAY')}</option><option value="MONTH">{t('ra.b.MONTH')}</option></select></Field>
            <Field label={t('ra.orderRef')} name="orderRef" error={error}><input id="ri-order-i" value={f.orderRef} onChange={(ev) => set('orderRef', ev.target.value)} maxLength={60} data-testid="ri-order" /></Field></>}
          <Field label={t('r.date')} name="movementDate" error={error}><input id="ri-date-i" type="date" max={today()} value={f.movementDate} onChange={(ev) => set('movementDate', ev.target.value)} data-testid="ri-date" /></Field>
          <Field label={t('cn.reason')} name="reason" error={error}><input id="ri-reason-i" value={f.reason} onChange={(ev) => set('reason', ev.target.value)} maxLength={500} data-testid="ri-reason" /></Field></div>
          {T === 'RETURN' && <p className={holding && split > holding.qty + 1e-9 ? 'mdm-banner' : 'muted'} role="status" data-testid="ri-split">{holding ? t('ra.splitOfHeld', { n: fmtQty(split), held: fmtQty(holding.qty) }) : t('ra.splitTotal', { n: fmtQty(split) })}</p>}</fieldset>
        <div className="pr-actions pr-big">{!made && <button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="ri-draft">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button>}<button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="ri-send">{busy === 'send' ? t('cls.working') : made ? t('tr.sendNow') : t('sendForApproval')}</button></div></form>
    </section>
  );
}
