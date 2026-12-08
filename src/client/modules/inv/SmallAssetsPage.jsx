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
import { COUNT_TONE, at, download, fmtDate, fmtRs, iv } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkAssetAction, checkLossReport, checkSmallAsset } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Small Asset Register (part 16.09, FR-01 to FR-06): the register, the asset with its custody history, calibration and repairs, and the loss and damage reports.
// P479: the tab is a 44 px link that says which is open and the lists keep their search, sort and page in the address (a reload or Back from an asset shows the same list). A new asset, each action on an
// asset (hand-over, code, signature, return, inspection, calibration, repair, disposal, loss) and the investigation of a loss are checked before they are sent, as the server checks them, said in one summary
// linked to the field, and what was typed stays when the server refuses or the connection drops; each goes once however often it is pressed. Withdraw, cancel, amend, cancelling a hand-over and rejecting
// a disposal ask the reason on the page; decisions are the shared panel. The asset is named with the time it was read; the print says when the file is ready.
const CONDS = ['NEW', 'GOOD', 'FAIR', 'REPAIRABLE', 'DAMAGED', 'SCRAP'];
const freshAsset = { itemId: '', storeId: '', serialNo: '', make: '', model: '', value: '', purchaseRef: '', condition: 'NEW', calibrationRequired: false, calibrationDue: '', inspectionDays: '' };
function NewAsset({ t, onDone }) {
  const oq = useQuery({ queryKey: ['inv', 'asset-options'], queryFn: at.options, retry: false }); const act = useInvAct(); const [f, setF] = useState(freshAsset); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const go = async () => {
    const found = checkSmallAsset(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const d = await act.run('create', () => at.create({ itemId: Number(f.itemId), storeId: Number(f.storeId), serialNo: f.serialNo.trim() || null, make: f.make.trim() || null, model: f.model.trim() || null, value: Number(f.value) || 0, purchaseRef: f.purchaseRef.trim() || null, condition: f.condition, calibrationRequired: f.calibrationRequired, calibrationDue: f.calibrationRequired ? f.calibrationDue || null : null, inspectionDays: Number(f.inspectionDays) || 0 }));
    if (d?.id) onDone(d);
  };
  const o = oq.data;
  const fieldOf = { itemId: ['asset-item-i', t('item')], storeId: ['asset-store-i', t('tr.store')], serialNo: ['asset-serial-i', t('at.serial')], make: ['asset-make-i', t('at.make')], model: ['asset-model-i', t('at.model')], value: ['asset-value-i', t('at.value')], purchaseRef: ['asset-purchase-i', t('at.purchaseRef')], inspectionDays: ['asset-inspection-i', t('at.inspectionDays')], calibrationDue: ['asset-cal-due-i', t('at.calDue')] };
  const text = (k, id) => <input id={`asset-${id}-i`} value={f[k]} onChange={(ev) => set(k, ev.target.value)} maxLength={60} data-testid={`asset-${id}`} />;
  return (
    <form className="mdm-panel pr-form" aria-labelledby="asset-new-h" onSubmit={(ev) => { ev.preventDefault(); go(); }} noValidate data-testid="asset-new"><h2 id="asset-new-h">{t('at.newTitle')}</h2>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="asset-new-h" testid="asset-new" />
      {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
      <div className="form-grid">
        <Field label={t('item')} name="itemId" error={act.error}><select id="asset-item-i" required value={f.itemId} onChange={(ev) => set('itemId', ev.target.value)} data-testid="asset-item"><option value="">{t('choose')}</option>{(o?.items ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name}</option>)}</select></Field>
        <Field label={t('tr.store')} name="storeId" error={act.error}><select id="asset-store-i" required value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} data-testid="asset-store"><option value="">{t('choose')}</option>{(o?.stores ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label={t('at.serial')} name="serialNo" error={act.error}>{text('serialNo', 'serial')}</Field>
        <Field label={t('at.make')} name="make" error={act.error}>{text('make', 'make')}</Field>
        <Field label={t('at.model')} name="model" error={act.error}>{text('model', 'model')}</Field>
        <Field label={t('at.value')} name="value" error={act.error}><input id="asset-value-i" type="number" inputMode="decimal" min="0" step="0.01" value={f.value} onChange={(ev) => set('value', ev.target.value)} data-testid="asset-value" /></Field>
        <Field label={t('at.purchaseRef')} name="purchaseRef" error={act.error}>{text('purchaseRef', 'purchase')}</Field>
        <Field label={t('at.inspectionDays')} name="inspectionDays" error={act.error}><input id="asset-inspection-i" type="number" inputMode="numeric" min="0" max="3650" step="1" value={f.inspectionDays} onChange={(ev) => set('inspectionDays', ev.target.value)} data-testid="asset-inspection" /></Field></div>
      <label className="check"><input type="checkbox" checked={f.calibrationRequired} onChange={(ev) => set('calibrationRequired', ev.target.checked)} data-testid="asset-cal-required" /> {t('at.calRequired')}</label>
      {f.calibrationRequired && <Field label={t('at.calDue')} name="calibrationDue" error={act.error}><input id="asset-cal-due-i" type="date" value={f.calibrationDue} onChange={(ev) => set('calibrationDue', ev.target.value)} data-testid="asset-cal-due" /></Field>}
      <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'create'} data-testid="asset-create">{act.busy === 'create' ? t('cls.working') : t('at.create')}</button></div></form>
  );
}
const ACTIONS = [['issue', 'issue', 'at.issue'], ['transfer', 'transfer', 'at.transfer'], ['return', 'return', 'at.return'], ['inspect', 'inspect', 'at.inspect'], ['calibrate', 'calibrate', 'at.calibrate'], ['repairOut', 'repairOut', 'at.repairOut'], ['repairIn', 'repairIn', 'at.repairIn'], ['dispose', 'dispose', 'at.dispose']];
function Asset({ t, id, perms }) {
  const q = useQuery({ queryKey: ['inv', 'asset', id], queryFn: () => at.asset(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'asset-history', id, q.data?.status, q.data?.history?.length], queryFn: () => at.history(id), enabled: q.isSuccess, retry: false }); const oq = useQuery({ queryKey: ['inv', 'asset-options'], queryFn: at.options, retry: false, enabled: q.isSuccess });
  const act = useInvAct(); const [form, setForm] = useState(null); const [v, setV] = useState({}); const [qr, setQr] = useState(null); usePageTitle(t('at.title'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('at.title')} permission="inv.small_asset.view" />;
  if (q.isPending) return <Skeleton label={t('at.title')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const o = oq.data; const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  const done = { withdraw: t('withdrawn'), cancel: t('cancelled'), amend: t('at.amended'), 'cancel-handover': t('at.handoverCancelled') };
  const titles = { withdraw: t('withdraw'), cancel: t('cancel'), amend: t('at.amend'), 'cancel-handover': t('at.cancelHandover'), ...(x.disposeTaskId ? { [`dreject:${x.disposeTaskId}`]: `${t('reject')} · ${t(`at.m.${x.disposeMethod}`)}` } : {}) };
  const why = (key, reason) => (key.startsWith('dreject:') ? iv.decide(Number(key.split(':')[1]), 'reject', reason).then((r) => { act.setNote(t('done.reject')); return r; }) : at.act(x.id, key, { reason }).then((r) => { act.setNote(done[key]); return r; }));
  const open = (k, init = {}) => { act.setError(null); setForm(form === k ? null : k); setV(init); };
  const send = async (kind, action, body, msg) => {
    const found = checkAssetAction(kind, v); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const r = await act.run(`af-${kind}`, () => at.act(x.id, action, body), msg); if (r) setForm(null);
  };
  const loss = async () => {
    const found = checkAssetAction('loss', v); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const r = await act.run('af-loss', () => at.lossCreate({ assetId: x.id, kind: v.kind ?? 'LOSS', description: v.description.trim() }), t('at.lossMade')); if (r?.id) navigateTo(`/inv/small-assets?loss=${r.id}`);
  };
  const fieldOf = Object.fromEntries(['custodianId', 'otp', 'signedBy', 'note', 'nextDays', 'certificateNo', 'lab', 'dueDate', 'reference', 'cost', 'amount', 'reason', 'description'].map((k) => [k, [`af-${k}-i`, t({ custodianId: 'at.custodian', otp: 'at.code', signedBy: 'at.signedBy', note: 'cn.reason', nextDays: 'at.nextInDays', certificateNo: 'at.certificate', lab: 'at.lab', dueDate: 'at.nextDue', reference: 'at.repairRef', cost: 'at.repairCost', amount: 'cn.amount', reason: 'cn.reason', description: 'at.whatHappened' }[k])]]));
  fieldOf.comment = ['asset-comment-i', t('comment')];
  const fld = (k, label, el) => <Field label={label} name={k} error={act.error}>{el}</Field>;
  const inp = (k, type = 'text', extra = {}) => <input id={`af-${k}-i`} type={type} value={v[k] ?? ''} onChange={(ev) => set(k, ev.target.value)} aria-invalid={Boolean(act.error?.fields?.[k])} data-testid={`af-${k}`} {...extra} />;
  const sel = (k, list, label) => <select id={`af-${k}-i`} value={v[k] ?? ''} onChange={(ev) => set(k, ev.target.value)} aria-invalid={Boolean(act.error?.fields?.[k])} data-testid={`af-${k}`}><option value="">{t('choose')}</option>{list.map((i) => <option key={i.id} value={i.id}>{label(i)}</option>)}</select>;
  const condSel = (k, d = 'GOOD') => <select id={`af-${k}-i`} value={v[k] ?? d} onChange={(ev) => set(k, ev.target.value)} data-testid={`af-${k}`}>{CONDS.map((c) => <option key={c} value={c}>{t(`at.c.${c}`)}</option>)}</select>;
  const goBtn = (kind, label, onClick, testid = 'af-go') => <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === `af-${kind}`} onClick={(ev) => { ev.preventDefault(); onClick(); }} data-testid={testid}>{act.busy === `af-${kind}` ? t('cls.working') : label}</button></div>;
  const handover = (kind) => <>{fld('custodianType', t('at.custodianType'), <select id="af-custodianType-i" value={v.custodianType ?? 'EMPLOYEE'} onChange={(ev) => setV({ ...v, custodianType: ev.target.value, custodianId: '' })} data-testid="af-custodianType"><option value="EMPLOYEE">{t('at.employee')}</option><option value="PARTY">{t('at.party')}</option></select>)}{fld('custodianId', t('at.custodian'), (v.custodianType ?? 'EMPLOYEE') === 'EMPLOYEE' ? sel('custodianId', o?.employees ?? [], (e) => `${e.code} · ${e.name}`) : sel('custodianId', o?.parties ?? [], (p) => p.name))}
    {goBtn(kind, t(kind === 'issue' ? 'at.issue' : 'at.transfer'), () => send(kind, kind, { custodianType: v.custodianType ?? 'EMPLOYEE', custodianId: Number(v.custodianId) }, t(kind === 'issue' ? 'at.issued' : 'at.transferred')))}</>;
  const tag = async () => { const r = await act.run('tag', () => at.tag(x.id)); if (r && r !== true) setQr(r); };
  return (
    <div data-testid="asset-object" data-status={x.status} data-state={x.state}>
      <PageHeader id="ast-h" title={<>{x.tag} <StatusBadge status={COUNT_TONE[x.status]} label={t(`at.s.${x.status}`)} /> <StatusBadge status={x.state === 'LOST' || x.state === 'DISPOSED' ? 'CANCELLED' : 'IN_REVIEW'} label={t(`at.st.${x.state}`)} /></>} meta={<>{x.item} · {x.store}</>} />
      <Related t={t} links={[{ to: '/inv/small-assets', text: t('at.title'), testid: 'asset-list' }, { to: `/inv/asset-scan?tag=${encodeURIComponent(x.tag)}`, text: t('at.scanTitle'), testid: 'asset-scan-link' }, { to: '/inv/custody', text: t('at.custodyTitle'), testid: 'asset-custody' }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'asset-approval', show: Boolean(x.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="asset-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="ast-h" testid="asset" />
      {x.calibrationState === 'OVERDUE' && <p className="mdm-banner" role="alert" data-testid="asset-cal-overdue">{t('at.calOverdue', { d: fmtDate(x.calibrationDue) })}</p>}{x.pendingLogId && <p className="mdm-banner" role="status" data-testid="asset-pending">{t('at.pendingNote')}</p>}
      <dl className="kv"><div><dt>{t('at.serial')}</dt><dd>{x.serialNo ?? '—'}</dd></div><div><dt>{t('at.make')}</dt><dd>{[x.make, x.model].filter(Boolean).join(' ') || '—'}</dd></div><div><dt>{t('at.with')}</dt><dd data-testid="asset-custodian">{x.custodian ?? '—'}</dd></div><div><dt>{t('at.condition')}</dt><dd data-testid="asset-condition">{t(`at.c.${x.condition}`)}</dd></div>{x.value != null && <div><dt>{t('at.value')}</dt><dd>{fmtRs(x.value)}</dd></div>}{x.calibrationRequired && <div><dt>{t('at.calDue')}</dt><dd data-testid="asset-cal">{fmtDate(x.calibrationDue)}</dd></div>}{x.nextInspection && <div><dt>{t('at.nextInspection')}</dt><dd>{fmtDate(x.nextInspection)}</dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{x.requestedBy}</dd></div></dl>
      <Why t={t} act={act} titles={titles} send={why} testid="asset-why" />
      <div className="pr-actions pr-big no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => at.act(x.id, 'submit'), t('submitted'))} testid="asset-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="asset-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="asset-cancel">{t('cancel')}</button>}{can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="asset-amend">{t('at.amend')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/small-assets/${x.id}/print`, `${x.tag}.pdf`), t('cls.fileReady'))} testid="asset-print" />}{can.print && <Act t={t} act={act} k="tag" label={t('at.showTag')} onClick={tag} testid="asset-tag" />}</div>
      {qr && <div className="mdm-panel iv-qr" data-testid="asset-qr"><span className="iv-qr-code" dangerouslySetInnerHTML={{ __html: qr.svg }} /><span><strong>{qr.tag}</strong><br />{qr.title}<br /><code>{qr.code}</code><br /><button type="button" className="btn no-print" onClick={() => window.print()} data-testid="asset-qr-print">{t('g.print')}</button></span></div>}
      <div className="pr-actions pr-big no-print" data-testid="asset-actions">{ACTIONS.filter(([k]) => can[k]).map(([k, , l]) => <button key={k} type="button" className={`btn${form === k ? ' btn-primary' : ''}`} aria-expanded={form === k} onClick={() => open(k, k === 'return' || k === 'repairIn' ? { condition: 'GOOD' } : k === 'inspect' ? { passed: 'yes' } : {})} data-testid={`asset-act-${k}`}>{t(l)}</button>)}
        {can.cancelIssue && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel-handover')} data-testid="asset-cancel-handover">{t('at.cancelHandover')}</button>}{can.acknowledge && <button type="button" className={`btn${form === 'ack' ? ' btn-primary' : ''}`} aria-expanded={form === 'ack'} onClick={() => open('ack')} data-testid="asset-act-ack">{t('at.acknowledge')}</button>}{can.reportLoss && <button type="button" className={`btn${form === 'loss' ? ' btn-primary' : ''}`} aria-expanded={form === 'loss'} onClick={() => open('loss', { kind: 'LOSS' })} data-testid="asset-act-loss">{t('at.reportLoss')}</button>}</div>
      {form && <form className="mdm-panel pr-form no-print" noValidate onSubmit={(ev) => ev.preventDefault()} data-testid={`asset-form-${form}`}><div className="form-grid">
        {(form === 'issue' || form === 'transfer') && handover(form)}
        {form === 'ack' && <>{fld('otp', t('at.code'), inp('otp', 'text', { inputMode: 'numeric', maxLength: 6, autoComplete: 'one-time-code' }))}{goBtn('ack', t('at.confirmCode'), () => send('ack', 'acknowledge', { method: 'OTP', otp: String(v.otp).trim() }, t('at.acknowledged')), 'af-ack')}
          {perms.includes('inv.small_asset.custody') && <>{fld('signedBy', t('at.signedBy'), inp('signedBy', 'text', { maxLength: 80 }))}<div className="pr-actions pr-big"><button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'af-sign'} onClick={() => send('sign', 'acknowledge', { method: 'SIGNATURE', signedBy: String(v.signedBy ?? '').trim() }, t('at.acknowledged'))} data-testid="af-sign">{act.busy === 'af-sign' ? t('cls.working') : t('at.recordSignature')}</button></div></>}</>}
        {form === 'return' && <>{fld('condition', t('at.condition'), condSel('condition'))}{fld('note', t('cn.reason'), inp('note', 'text', { maxLength: 300 }))}{goBtn('return', t('at.return'), () => send('return', 'return', { condition: v.condition ?? 'GOOD', note: (v.note ?? '').trim() || null }, t('at.returned')))}</>}
        {form === 'inspect' && <>{fld('passed', t('at.result'), <select id="af-passed-i" value={v.passed ?? 'yes'} onChange={(ev) => set('passed', ev.target.value)} data-testid="af-passed"><option value="yes">{t('at.pass')}</option><option value="no">{t('at.fail')}</option></select>)}{v.passed === 'no' && fld('condition', t('at.condition'), condSel('condition', 'DAMAGED'))}{fld('nextDays', t('at.nextInDays'), inp('nextDays', 'number', { min: 0, max: 3650, step: 1, inputMode: 'numeric' }))}{fld('note', t('cn.reason'), inp('note', 'text', { maxLength: 300 }))}
          {goBtn('inspect', t('at.inspect'), () => send('inspect', 'inspect', { passed: (v.passed ?? 'yes') === 'yes', ...(v.passed === 'no' ? { condition: v.condition ?? 'DAMAGED' } : {}), ...(v.nextDays ? { nextDays: Number(v.nextDays) } : {}), note: (v.note ?? '').trim() || null }, t('at.inspected')))}</>}
        {form === 'calibrate' && <>{fld('certificateNo', t('at.certificate'), inp('certificateNo', 'text', { maxLength: 60 }))}{fld('lab', t('at.lab'), inp('lab', 'text', { maxLength: 120 }))}{fld('dueDate', t('at.nextDue'), inp('dueDate', 'date'))}{goBtn('calibrate', t('at.calibrate'), () => send('calibrate', 'calibrate', { certificateNo: String(v.certificateNo ?? '').trim(), lab: (v.lab ?? '').trim() || null, dueDate: v.dueDate }, t('at.calibrated')))}</>}
        {form === 'repairOut' && <>{fld('reference', t('at.repairRef'), inp('reference', 'text', { maxLength: 80 }))}{goBtn('repairOut', t('at.repairOut'), () => send('repairOut', 'repair-out', { reference: (v.reference ?? '').trim() || null }, t('at.sentRepair')))}</>}
        {form === 'repairIn' && <>{fld('condition', t('at.condition'), condSel('condition'))}{fld('cost', t('at.repairCost'), inp('cost', 'number', { min: 0, step: '0.01', inputMode: 'decimal' }))}{goBtn('repairIn', t('at.repairIn'), () => send('repairIn', 'repair-in', { condition: v.condition ?? 'GOOD', ...(v.cost ? { cost: Number(v.cost) } : {}) }, t('at.backRepair')))}</>}
        {form === 'dispose' && <>{fld('method', t('at.method'), <select id="af-method-i" value={v.method ?? 'SCRAP'} onChange={(ev) => set('method', ev.target.value)} data-testid="af-method">{['SCRAP', 'SALE', 'WRITE_OFF'].map((m) => <option key={m} value={m}>{t(`at.m.${m}`)}</option>)}</select>)}{(v.method ?? 'SCRAP') === 'SALE' && fld('amount', t('cn.amount'), inp('amount', 'number', { min: 0, step: '0.01', inputMode: 'decimal' }))}{fld('reason', t('cn.reason'), inp('reason', 'text', { maxLength: 1000 }))}
          {goBtn('dispose', t('at.dispose'), () => send('dispose', 'dispose', { method: v.method ?? 'SCRAP', ...(v.amount ? { amount: Number(v.amount) } : {}), reason: String(v.reason ?? '').trim() }, t('at.disposeSent')))}</>}
        {form === 'loss' && <>{fld('kind', t('at.lossKind'), <select id="af-kind-i" value={v.kind ?? 'LOSS'} onChange={(ev) => set('kind', ev.target.value)} data-testid="af-kind">{['LOSS', 'DAMAGE', 'THEFT'].map((k) => <option key={k} value={k}>{t(`at.lk.${k}`)}</option>)}</select>)}{fld('description', t('at.whatHappened'), inp('description', 'text', { maxLength: 1000 }))}{goBtn('loss', t('at.reportLoss'), loss)}</>}</div></form>}
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="asset" />}
      {x.disposeTaskId && <section className="mdm-panel pr-form no-print" aria-labelledby="asset-dispose-h" data-testid="asset-dispose-decide"><h2 id="asset-dispose-h">{t('at.disposeDecide', { m: t(`at.m.${x.disposeMethod}`) })}</h2><div className="pr-actions pr-big"><Act t={t} act={act} k="dapprove" primary label={t('approve')} onClick={() => act.run('dapprove', () => iv.decide(x.disposeTaskId, 'approve', null), t('done.approve'))} testid="asset-dispose-approve" /><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`dreject:${x.disposeTaskId}`)} data-testid="asset-dispose-reject">{t('reject')}</button></div></section>}
      <Region label={t('at.custodyHistory')} testid="asset-history-region"><table className="data-table" data-testid="asset-history"><caption>{t('at.custodyHistory')} <span className="muted">({x.history.length})</span></caption><thead><tr><th scope="col">{t('r.date')}</th><th scope="col">{t('at.action')}</th><th scope="col">{t('tr.from')}</th><th scope="col">{t('tr.to')}</th><th scope="col">{t('at.condition')}</th><th scope="col">{t('at.ack')}</th><th scope="col">{t('at.note')}</th></tr></thead><tbody>{x.history.map((h) => <tr key={h.id}><td data-label={t('r.date')}>{fmtDate(h.date)}</td><th scope="row" data-label={t('at.action')}>{t(`at.a.${h.action}`)}</th><td data-label={t('tr.from')}>{h.fromName ?? '—'}</td><td data-label={t('tr.to')}>{h.toName ?? '—'}</td><td data-label={t('at.condition')}>{h.condition ? t(`at.c.${h.condition}`) : '—'}</td><td data-label={t('at.ack')}>{h.ackStatus === 'NA' ? '—' : `${t(`at.as.${h.ackStatus}`)}${h.ackMethod ? ` · ${h.ackMethod}` : ''}`}</td><td data-label={t('at.note')}>{[h.reference, h.note].filter(Boolean).join(' · ')}</td></tr>)}</tbody></table></Region>
      {x.losses?.length > 0 && <section className="mdm-panel" aria-labelledby="asset-losses-h" data-testid="asset-losses"><h2 id="asset-losses-h">{t('at.lossTitle')}</h2><ul className="iv-rows">{x.losses.map((l) => <li key={l.id}><Link to={`/inv/small-assets?loss=${l.id}`} className="st-tab">{l.docNo}</Link> {t(`at.lk.${l.kind}`)} · {t(`at.ls.${l.status}`)}</li>)}</ul></section>}
      <History t={t} data={hq.data} testId="asset-approval-history" />
    </div>
  );
}
function Loss({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'loss', id], queryFn: () => at.loss(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'loss-history', id, q.data?.status], queryFn: () => at.lossHistory(id), enabled: q.isSuccess, retry: false }); const oq = useQuery({ queryKey: ['inv', 'asset-options'], queryFn: at.options, retry: false });
  const act = useInvAct(); const [f, setF] = useState(null); usePageTitle(t('at.lossTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('at.lossTitle')} permission="inv.loss_report.view" />;
  if (q.isPending) return <Skeleton label={t('at.lossTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const e = f ?? { investigation: x.investigation ?? '', recoveryFrom: x.recoveryFrom, recoveryAmount: x.recoveryAmount != null ? String(x.recoveryAmount / 100) : '', recoveryPartyId: x.recoveryPartyId ? String(x.recoveryPartyId) : '' }; const set = (k, v) => setF({ ...e, [k]: v });
  const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const recovers = ['SALARY', 'SUBCONTRACTOR'].includes(e.recoveryFrom);
  const save = () => {
    const found = checkLossReport(e, x.assetValue); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    act.run('save', () => at.lossUpdate(x.id, { investigation: e.investigation, recoveryFrom: e.recoveryFrom, recoveryAmount: recovers ? Number(e.recoveryAmount) || 0 : 0, ...(recovers && e.recoveryPartyId ? { recoveryPartyId: Number(e.recoveryPartyId) } : {}), rowVersion: x.rowVersion }), t('at.saved')).then((r) => { if (r) setF(null); });
  };
  const fieldOf = { investigation: ['loss-investigation-i', t('at.investigation')], recoveryPartyId: ['loss-party-i', t('at.recoverWho')], recoveryAmount: ['loss-amount-i', t('at.recoverAmount')], comment: ['loss-comment-i', t('comment')] };
  return (
    <div data-testid="loss-object" data-status={x.status}>
      <PageHeader id="loss-h" title={<>{x.docNo} <StatusBadge status={COUNT_TONE[x.status]} label={t(`at.ls.${x.status}`)} /></>} meta={<>{x.tag} · {x.item}</>} />
      <Related t={t} links={[{ to: '/inv/small-assets?tab=loss', text: t('at.lossTitle'), testid: 'loss-list' }, { to: `/inv/small-assets?id=${x.assetId}`, text: x.tag, testid: 'loss-asset' }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'loss-approval', show: Boolean(x.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="loss-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="loss-h" testid="loss" />
      <dl className="kv"><div><dt>{t('at.lossKind')}</dt><dd>{t(`at.lk.${x.kind}`)}</dd></div><div><dt>{t('r.date')}</dt><dd>{fmtDate(x.date)}</dd></div><div><dt>{t('at.with')}</dt><dd>{x.custodian ?? '—'}</dd></div><div><dt>{t('at.value')}</dt><dd>{fmtRs(x.assetValue)}</dd></div><div><dt>{t('at.whatHappened')}</dt><dd>{x.description}</dd></div></dl>
      {can.edit ? <form className="mdm-panel pr-form" noValidate onSubmit={(ev) => { ev.preventDefault(); save(); }} data-testid="loss-form"><Field label={t('at.investigation')} name="investigation" error={act.error}><textarea id="loss-investigation-i" value={e.investigation} onChange={(ev) => set('investigation', ev.target.value)} rows={4} maxLength={2000} className="iv-wide" data-testid="loss-investigation" /></Field>
        <div className="form-grid"><Field label={t('at.recoverFrom')} name="recoveryFrom" error={act.error}><select id="loss-from-i" value={e.recoveryFrom} onChange={(ev) => set('recoveryFrom', ev.target.value)} data-testid="loss-from">{['SALARY', 'SUBCONTRACTOR', 'WRITE_OFF', 'NONE'].map((k) => <option key={k} value={k}>{t(`at.rf.${k}`)}</option>)}</select></Field>
          {recovers && <Field label={t('at.recoverWho')} name="recoveryPartyId" error={act.error}><select id="loss-party-i" value={e.recoveryPartyId} onChange={(ev) => set('recoveryPartyId', ev.target.value)} data-testid="loss-party"><option value="">{t('choose')}</option>{(e.recoveryFrom === 'SALARY' ? (oq.data?.employees ?? []).map((p) => ({ ...p, name: `${p.code} · ${p.name}` })) : oq.data?.parties ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
          {recovers && <Field label={t('at.recoverAmount')} name="recoveryAmount" error={act.error} hint={t('at.recoverUpTo', { v: fmtRs(x.assetValue) })}><input id="loss-amount-i" type="number" inputMode="decimal" min="0" step="0.01" value={e.recoveryAmount} onChange={(ev) => set('recoveryAmount', ev.target.value)} data-testid="loss-amount" /></Field>}</div>
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'save'} data-testid="loss-save">{act.busy === 'save' ? t('cls.working') : t('saveDraft')}</button></div></form>
        : <dl className="kv"><div><dt>{t('at.investigation')}</dt><dd>{x.investigation ?? '—'}</dd></div><div><dt>{t('at.recoverFrom')}</dt><dd>{t(`at.rf.${x.recoveryFrom}`)}</dd></div>{x.recoveryAmount != null && <div><dt>{t('at.recoverAmount')}</dt><dd data-testid="loss-amount-view">{fmtRs(x.recoveryAmount)}</dd></div>}</dl>}
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(k, reason) => at.lossAct(x.id, k, { reason }).then((r) => { act.setNote(done[k]); return r; })} testid="loss-why" />
      <div className="pr-actions pr-big no-print">{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => (f ? act.setError({ form: t('at.saveFirst') }) : act.run('submit', () => at.lossAct(x.id, 'submit'), t('submitted')))} testid="loss-submit" />}{can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="loss-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="loss-cancel">{t('cancel')}</button>}</div>
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="loss" />}
      <History t={t} data={hq.data} testId="loss-history" />
    </div>
  );
}
export default function SmallAssetsPage() {
  const t = useT('inv'); usePageTitle(t('at.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const lossId = Number(sp.get('loss')) || null; const tab = sp.get('tab') === 'loss' ? 'loss' : 'register'; const session = useSession(); const perms = session.data?.permissions ?? []; const [adding, setAdding] = useState(false);
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="ast-h" data-testid="small-assets"><Asset key={id} t={t} id={id} perms={perms} /></section>;
  if (lossId) return <section className="hr-cls bd-pages" aria-labelledby="loss-h" data-testid="small-assets"><Loss key={lossId} t={t} id={lossId} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sa-h" data-testid="small-assets"><PageHeader id="sa-h" title={t('at.title')} subtitle={t('at.intro')} />
      <nav className="pr-actions pr-big no-print" aria-label={t('at.title')}>{[['register', 'at.tabRegister'], ['loss', 'at.lossTitle']].map(([k, l]) => <Link key={k} to={`/inv/small-assets?tab=${k}`} className={`st-tab${tab === k ? ' is-current' : ''}`} aria-current={tab === k ? 'page' : undefined} data-testid={`assets-tab-${k}`}>{t(l)}</Link>)}</nav>
      <Related t={t} links={[{ to: '/inv/asset-scan', text: t('at.scanTitle'), testid: 'sa-scan' }, { to: '/inv/custody', text: t('at.custodyTitle'), testid: 'sa-custody' }]} />
      {tab === 'register' ? <>{perms.includes('inv.small_asset.create') && <div className="pr-actions pr-big no-print"><button type="button" className={adding ? 'btn' : 'btn btn-primary'} aria-expanded={adding} onClick={() => setAdding(!adding)} data-testid="asset-add">{t('at.newTitle')}</button></div>}{adding && <NewAsset t={t} onDone={(d) => navigateTo(`/inv/small-assets?id=${d.id}`)} />}<ListReport key="register" listCode="inv.small_assets" endpoint="/inv/small-assets" exportEndpoint="/ui/lists/inv.small_assets/export" title={t('at.title')} session={session.data} rowHref={(r) => `/inv/small-assets?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/small-assets?id=${r.id}`)} cardFields={['tag', 'item', 'custodian', 'state']} statusKey="status" dateKey="created" empty={{ title: t('at.emptyTitle'), text: t('at.emptyBody') }} address /></>
        : <ListReport key="loss" listCode="inv.loss_reports" endpoint="/inv/loss-reports" exportEndpoint="/ui/lists/inv.loss_reports/export" title={t('at.lossTitle')} session={session.data} rowHref={(r) => `/inv/small-assets?loss=${r.id}`} onOpen={(r) => navigateTo(`/inv/small-assets?loss=${r.id}`)} cardFields={['docNo', 'tag', 'kind', 'status']} statusKey="status" dateKey="date" empty={{ title: t('at.lossEmptyTitle'), text: t('at.lossEmptyBody') }} address />}
    </section>
  );
}
