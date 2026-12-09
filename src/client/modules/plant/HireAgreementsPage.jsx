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
import { AsOf, whenIST } from '../bd/cls.js';
import { HIRE_TONE, fmtDate, fmtQty, fmtRs, hr, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Act, Decide, Related, Said, Why, usePlantAct } from './plant-cls.jsx';
import { checkAgreement, checkBill } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Hire agreements (part 17.06): hire-in from a vendor, hire-out to a third party or subcontractor, internal hire from the plant division to a project; the agreement with its logs and bills; and the certification of a hire bill.
// P507: the list keeps its search, filters, sort and page in the address, so Back from an agreement or a bill shows the same rows. Saving an agreement is never greyed out: the machine, the party,
// a rate more than zero in paise, the guarantee in hours, a GST rate of 0 to 100 and real dates in order are checked first and said in a summary linked to each field with every value kept. Sending
// and certifying are asked first; withdraw, cancel and amend ask their reason on the page (never a browser prompt); a return or rejection says why; a second decision or a change made by someone
// else is refused by the server and said. Rates and amounts are rupees, hours are hours, times are IST and each record says when it was read. The figures and who may act stay the server's.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const req = <span aria-hidden="true" className="muted"> *</span>;
function History({ data, testid }) {
  const t = useT('plant'); if (!data) return null;
  const rows = [...data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, c: a.comment })), ...data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, c: a.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (!rows.length) return null;
  return <Region label={t('approvals')} testid={testid}><table className="data-table"><caption>{t('approvals')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('who')}</th><th scope="col">{t('event')}</th><th scope="col">{t('comment')}</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><th scope="row" data-label={t('when')}>{whenIST(r.at)}</th><td data-label={t('who')}>{r.who}</td><td data-label={t('event')}>{r.what}</td><td data-label={t('comment')}>{r.c ?? ''}</td></tr>)}</tbody></table></Region>;
}
const DONE = { withdraw: 'withdrawn', cancel: 'h.cancelled', amend: 'h.amended' };
function Bill({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'hire-bill', id], queryFn: () => hr.bill(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'hire-bill-history', id, q.data?.status], queryFn: () => hr.billHistory(id), enabled: q.isSuccess, retry: false }); const act = usePlantAct(); const [dh, setDh] = useState(''); const [dr, setDr] = useState(''); usePageTitle(t('h.billTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('h.billTitle')} permission="plant.hire_bill.view" />; if (q.isPending) return <Skeleton label={t('h.billTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const kv = (k, v, unit = '') => <div><dt>{t(k)}{unit}</dt><dd>{v ?? '—'}</dd></div>; const rs = (v) => (v == null ? null : fmtRs(v));
  const send = async (action, reason) => { const r = await hr.billAct(x.id, action, { reason }); act.setNote(t(DONE[action])); act.stop(); return r ?? true; };
  const certify = () => { if (act.ask(t('h.certifyAsk', { doc: x.docNo, amount: rs(x.amount) ?? '—' }))) act.run('submit', () => hr.billAct(x.id, 'submit'), t('submitted')); };
  const recompute = () => { const all = checkBill({ agreementId: x.agreementId, periodFrom: x.periodFrom, periodTo: x.periodTo, disputeHrs: dh, disputeReason: dr }); const found = Object.fromEntries(Object.entries(all).filter(([k]) => k === 'disputeHrs' || k === 'disputeReason')); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return null; } return act.run('recompute', () => hr.billUpdate(x.id, { disputeHrs: Number(dh || 0), disputeReason: dr.trim() || null, rowVersion: x.version }), t('h.recomputed')); };
  const print = () => act.run('print', () => pl.exportFile({}, `${x.docNo.replaceAll('/', '-')}.pdf`, `/hire-bills/${x.id}/print`), t('cls.fileReady'));
  const fieldOf = { disputeHrs: ['hb-dispute-hrs-i', t('h.disputeHrs')], disputeReason: ['hb-dispute-reason-i', t('h.disputeReason')], comment: ['hb-comment-i', t('comment')] };
  return (
    <div data-testid="hb-object" data-status={x.status}><PageHeader id="hb-h" title={<>{x.docNo} <StatusBadge status={HIRE_TONE[x.status]} label={t(`rs.${x.status}`)} /></>} subtitle={<>{x.assetCode} · {t(`h.dir.${x.direction}`)} · {fmtDate(x.periodFrom)} – {fmtDate(x.periodTo)}</>} />
      <Related t={t} links={[{ to: `/plant/hire-agreements?id=${x.agreementId}`, text: x.agreement, testid: 'hb-agreement' }, { to: '/plant/hire-agreements', text: t('h.agreementsTitle'), testid: 'hb-back' }]} testid="hb-related" />
      <AsOf query={q} t={t} testid="hb-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="hb-h" testid="hb" />
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), amend: t('amend') }} send={send} testid="hb-why" />
      {x.pendingHrs > 0 && <p className="mdm-banner" role="status" data-testid="hb-pending">{t('h.pending', { n: fmtQty(x.pendingHrs) })}</p>}
      <div className="pr-actions pr-big no-print">{can.submit && <Act t={t} act={act} k="submit" primary label={t('h.certify')} onClick={certify} testid="hb-submit" />}
        {['withdraw', 'cancel', 'amend'].filter((k) => can[k]).map((k) => <button key={k} type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(k)} data-testid={`hb-${k}`}>{t(k)}</button>)}
        {can.print && <Act t={t} act={act} k="print" label={t('print')} onClick={print} testid="hb-print" />}</div>
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="hb" />}
      <dl className="kv" data-testid="hb-details">{kv('h.working', fmtQty(x.workingHrs), ' (h)')}{kv('h.idle', fmtQty(x.idleHrs), ' (h)')}{kv('h.breakdown', fmtQty(x.breakdownHrs), ' (h)')}{kv('h.guarantee', fmtQty(x.guaranteeHrs), ' (h)')}{kv('h.billable', fmtQty(x.billableHrs), ' (h)')}{x.disputeHrs !== 0 && kv('h.dispute', `${fmtQty(x.disputeHrs)} h: ${x.disputeReason}`)}{kv('h.hireAmount', rs(x.hireAmount))}{kv('h.mobAmount', rs(x.mobAmount))}{kv('h.fuelRecovery', rs(x.fuelRecovery))}{kv('h.gst', rs(x.gstAmount))}{kv('h.amount', rs(x.amount))}{kv('h.logCount', x.logCount)}</dl>
      {can.edit && <form className="mdm-panel no-print pr-form" noValidate onSubmit={(e) => { e.preventDefault(); recompute(); }} aria-labelledby="hb-dispute-h" data-testid="hb-dispute"><h2 id="hb-dispute-h">{t('h.disputeTitle')}</h2><div className="form-grid">
        <Field label={`${t('h.disputeHrs')} (h)`} name="disputeHrs" error={act.error}><input id="hb-dispute-hrs-i" type="number" inputMode="decimal" step="any" value={dh} onChange={(ev) => setDh(ev.target.value)} data-testid="hb-dispute-hrs" /></Field>
        <Field label={t('h.disputeReason')} name="disputeReason" error={act.error}><input id="hb-dispute-reason-i" value={dr} onChange={(ev) => setDr(ev.target.value)} maxLength={300} data-testid="hb-dispute-reason" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="recompute" label={t('h.recompute')} onClick={recompute} testid="hb-recompute" /></div></form>}
      <History data={hq.data} testid="hb-history" />
    </div>
  );
}
const NEW = () => ({ direction: 'OUT', equipmentId: '', partnerId: '', projectId: '', rateBasis: 'HOUR', rate: '', minGuarantee: '', fuelIncluded: false, operatorIncluded: false, idleRule: 'NO_IDLE', breakdownRule: 'DEDUCT', mobCharge: '', demobCharge: '', gstPct: '18', from: today(), to: '' });
function NewAgreement() {
  const t = useT('plant'); usePageTitle(t('h.newAgreement')); const oq = useQuery({ queryKey: ['plant', 'hire-options'], queryFn: hr.options, retry: false }); const act = usePlantAct();
  const [f, setF] = useState(NEW); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  if (oq.error?.status === 403) return <NoPermission what={t('h.newAgreement')} permission="plant.hire_agreement.create" />; if (oq.isPending) return <Skeleton label={t('h.newAgreement')} rows={4} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const machines = o.equipment.filter((e) => (f.direction === 'IN' ? e.ownership !== 'OWNED' : e.ownership === 'OWNED')); const num = (v) => (v === '' ? 0 : Number(v));
  const save = async () => {
    const found = checkAgreement(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const d = await act.run('save', () => hr.agrCreate({ equipmentId: Number(f.equipmentId), direction: f.direction, partnerId: f.direction === 'INTERNAL' || !f.partnerId ? null : Number(f.partnerId), projectId: f.projectId ? Number(f.projectId) : null, rateBasis: f.rateBasis, rate: num(f.rate), minGuarantee: num(f.minGuarantee), fuelIncluded: f.fuelIncluded, operatorIncluded: f.operatorIncluded, idleRule: f.idleRule, breakdownRule: f.breakdownRule, mobCharge: num(f.mobCharge), demobCharge: num(f.demobCharge), gstPct: f.direction === 'INTERNAL' ? 0 : num(f.gstPct), from: f.from, to: f.to }), t('h.saved'));
    if (d) navigateTo(`/plant/hire-agreements?id=${d.id}`, { force: true });
  };
  const partnerLabel = f.direction === 'IN' ? t('h.vendor') : t('h.customer');
  const L = { direction: t('h.direction'), equipmentId: t('assetCode'), partnerId: partnerLabel, projectId: t('project'), rateBasis: t('h.rateBasis'), rate: `${t('h.rate')} (₹)`, minGuarantee: `${t('h.minGuarantee')} (h)`, idleRule: t('h.idleRule'), breakdownRule: t('h.breakdownRule'), mobCharge: `${t('h.mobCharge')} (₹)`, demobCharge: `${t('h.demobCharge')} (₹)`, gstPct: `${t('h.gstPct')} (%)`, from: t('h.from'), to: t('h.to') };
  const must = new Set(['direction', 'equipmentId', 'rate', 'from', 'to', ...(f.direction !== 'INTERNAL' ? ['partnerId'] : [])]);
  const label = (k) => <>{L[k]}{must.has(k) ? req : null}</>;
  const inp = (k, extra = {}) => <Field label={label(k)} name={k} error={act.error}><input id={`hn-${k}-i`} value={f[k]} onChange={(ev) => set(k, ev.target.value)} data-testid={`hn-${k}`} inputMode={extra.type === 'number' ? 'decimal' : undefined} aria-required={must.has(k) || undefined} {...extra} /></Field>;
  const sel = (k, list) => <Field label={label(k)} name={k} error={act.error}><select id={`hn-${k}-i`} value={f[k]} onChange={(ev) => set(k, ev.target.value)} aria-required={must.has(k) || undefined} data-testid={`hn-${k}`}>{list}</select></Field>;
  const choose = <option key="" value="">{t('choose')}</option>;
  const fieldOf = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, [`hn-${k}-i`, v]]));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="hn-h" data-testid="plant-hire-new"><PageHeader id="hn-h" title={t('h.newAgreement')} subtitle={t('h.newIntro')} />
      <Related t={t} links={[{ to: '/plant/hire-agreements', text: t('h.agreementsTitle'), testid: 'hn-back' }]} testid="hn-related" />
      <p className="muted small">{t('requiredNote')}</p>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="hn-h" testid="hn" />
      <form className="mdm-panel pr-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-labelledby="hn-h"><div className="form-grid">{sel('direction', ['IN', 'OUT', 'INTERNAL'].map((k) => <option key={k} value={k}>{t(`h.dir.${k}`)}</option>))}
        {sel('equipmentId', [choose, ...machines.map((e) => <option key={e.id} value={e.id}>{e.assetCode}</option>)])}
        {f.direction !== 'INTERNAL' && sel('partnerId', [choose, ...o.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)])}
        {sel('projectId', [<option key="" value="">{t('none')}</option>, ...o.projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)])}
        {sel('rateBasis', ['HOUR', 'DAY', 'MONTH'].map((k) => <option key={k} value={k}>{t(`h.basis.${k}`)}</option>))}{inp('rate', { type: 'number', step: 'any', min: 0 })}{inp('minGuarantee', { type: 'number', step: 'any', min: 0 })}
        {sel('idleRule', ['NO_IDLE', 'BILL_IDLE'].map((k) => <option key={k} value={k}>{t(`h.idle.${k}`)}</option>))}{sel('breakdownRule', ['DEDUCT', 'NO_DEDUCT'].map((k) => <option key={k} value={k}>{t(`h.bd.${k}`)}</option>))}
        {inp('mobCharge', { type: 'number', step: 'any', min: 0 })}{inp('demobCharge', { type: 'number', step: 'any', min: 0 })}{f.direction !== 'INTERNAL' && inp('gstPct', { type: 'number', step: 'any', min: 0, max: 100 })}{inp('from', { type: 'date' })}{inp('to', { type: 'date', min: f.from || undefined })}</div>
        <label className="pl-check"><input type="checkbox" checked={f.fuelIncluded} onChange={(ev) => set('fuelIncluded', ev.target.checked)} data-testid="hn-fuel" />{t('h.fuelIncluded')}</label><label className="pl-check"><input type="checkbox" checked={f.operatorIncluded} onChange={(ev) => set('operatorIncluded', ev.target.checked)} data-testid="hn-operator" />{t('h.operatorIncluded')}</label>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="save" primary label={t('h.saveAgreement')} onClick={save} testid="hn-save" /></div></form>
    </section>
  );
}
function Agreement({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'hire-agr', id], queryFn: () => hr.agreement(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'hire-agr-history', id, q.data?.status], queryFn: () => hr.agrHistory(id), enabled: q.isSuccess, retry: false }); const act = usePlantAct(); usePageTitle(t('h.agreementTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('h.agreementTitle')} permission="plant.hire_agreement.view" />; if (q.isPending) return <Skeleton label={t('h.agreementTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const kv = (k, v, unit = '') => <div><dt>{t(k)}{unit}</dt><dd>{v ?? '—'}</dd></div>; const rs = (v) => (v == null ? null : fmtRs(v));
  const send = async (action, reason) => { const r = await hr.agrAct(x.id, action, { reason }); act.setNote(t(DONE[action])); act.stop(); return r ?? true; };
  const submit = () => { if (act.ask(t('h.sendAsk', { doc: x.docNo, asset: x.assetCode }))) act.run('submit', () => hr.agrAct(x.id, 'submit'), t('submitted')); };
  const print = () => act.run('print', () => pl.exportFile({}, `${x.docNo.replaceAll('/', '-')}.pdf`, `/hire-agreements/${x.id}/print`), t('cls.fileReady'));
  return (
    <div data-testid="ha-object" data-status={x.status}><PageHeader id="ha-h" title={<>{x.docNo} <StatusBadge status={HIRE_TONE[x.status]} label={t(`rs.${x.status}`)} /></>} subtitle={<>{x.assetCode} · {t(`h.dir.${x.direction}`)} · {x.partner ?? x.project}</>} />
      <Related t={t} links={[{ to: '/plant/hire-agreements', text: t('h.agreementsTitle'), testid: 'ha-back' }, { to: `/plant/equipment?id=${x.equipmentId}`, text: x.assetCode, testid: 'ha-machine' }, { to: `/plant/hire-bill?agreementId=${x.id}`, text: t('h.computeBill'), testid: 'ha-bill', show: Boolean(can.bill) }]} testid="ha-related" />
      <AsOf query={q} t={t} testid="ha-asof" />
      <Said t={t} act={act} fieldOf={{ comment: ['ha-comment-i', t('comment')] }} fallback="ha-h" testid="ha" />
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), amend: t('amend') }} send={send} testid="ha-why" />
      {x.needsPlantManager && <p className="mdm-banner" role="status" data-testid="ha-limit">{t('h.needsPlant')}</p>}
      <div className="pr-actions pr-big no-print">{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={submit} testid="ha-submit" />}
        {['withdraw', 'cancel', 'amend'].filter((k) => can[k]).map((k) => <button key={k} type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(k)} data-testid={`ha-${k}`}>{t(k)}</button>)}
        {can.print && <Act t={t} act={act} k="print" label={t('print')} onClick={print} testid="ha-print" />}</div>
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="ha" />}
      <dl className="kv" data-testid="ha-details">{kv('h.rateBasis', t(`h.basis.${x.rateBasis}`))}{kv('h.rate', rs(x.rate))}{kv('h.minGuarantee', fmtQty(x.minGuarantee), ' (h)')}{kv('h.idleRule', t(`h.idle.${x.idleRule}`))}{kv('h.breakdownRule', t(`h.bd.${x.breakdownRule}`))}{kv('h.fuelIncluded', x.fuelIncluded ? t('yes') : t('no'))}{kv('h.operatorIncluded', x.operatorIncluded ? t('yes') : t('no'))}{kv('h.mobCharge', rs(x.mobCharge))}{kv('h.demobCharge', rs(x.demobCharge))}{kv('h.gstPct', `${x.gstPct}%`)}{kv('h.from', fmtDate(x.from))}{kv('h.to', fmtDate(x.to))}{kv('h.monthlyValue', rs(x.monthlyValue))}</dl>
      <section className="mdm-panel" aria-labelledby="ha-bills-h"><h2 id="ha-bills-h">{t('h.bills')}</h2>{x.bills.length === 0 ? <p className="muted" data-testid="ha-bills-empty">{t('h.billsNone')}</p> : <Region label={t('h.bills')} testid="ha-bills-region"><table className="data-table" data-testid="ha-bills"><caption>{t('h.bills')}</caption><thead><tr><th scope="col">{t('h.bill')}</th><th scope="col">{t('h.period')}</th><th scope="col" className="num">{t('h.billable')} (h)</th><th scope="col" className="num">{t('h.amount')}</th><th scope="col">{t('h.status')}</th></tr></thead><tbody>{x.bills.map((b) => <tr key={b.id} data-testid="ha-bill-row"><th scope="row" data-label={t('h.bill')}><Link to={`/plant/hire-agreements?bill=${b.id}`}>{b.docNo}</Link></th><td data-label={t('h.period')}>{fmtDate(b.periodFrom)} – {fmtDate(b.periodTo)}</td><td className="num" data-label={t('h.billable')}>{fmtQty(b.billableHrs)}</td><td className="num" data-label={t('h.amount')}>{b.amount == null ? '—' : fmtRs(b.amount)}</td><td data-label={t('h.status')}>{t(`rs.${b.status}`)}</td></tr>)}</tbody></table></Region>}</section>
      <section className="mdm-panel" aria-labelledby="ha-logs-h"><h2 id="ha-logs-h">{t('h.logs')}</h2>{x.logs.length === 0 ? <p className="muted" data-testid="ha-logs-empty">{t('h.logsNone')}</p> : <Region label={t('h.logs')} testid="ha-logs-region"><table className="data-table" data-testid="ha-logs"><caption>{t('h.logs')} · h</caption><thead><tr><th scope="col">{t('h.log')}</th><th scope="col">{t('date')}</th><th scope="col" className="num">{t('h.working')}</th><th scope="col" className="num">{t('h.idle')}</th><th scope="col" className="num">{t('h.breakdown')}</th><th scope="col">{t('h.status')}</th></tr></thead><tbody>{x.logs.map((l) => <tr key={l.docNo}><th scope="row" data-label={t('h.log')}>{l.docNo}</th><td data-label={t('date')}>{fmtDate(l.date)}</td><td className="num" data-label={t('h.working')}>{fmtQty(l.working)}</td><td className="num" data-label={t('h.idle')}>{fmtQty(l.idle)}</td><td className="num" data-label={t('h.breakdown')}>{fmtQty(l.breakdown)}</td><td data-label={t('h.status')}>{t(`rs.${l.status}`)}</td></tr>)}</tbody></table></Region>}</section>
      <History data={hq.data} testid="ha-history" />
    </div>
  );
}
export default function HireAgreementsPage() {
  const t = useT('plant'); usePageTitle(t('h.agreementsTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const billId = Number(sp.get('bill')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new')) return <NewAgreement />; if (billId) return <section className="hr-cls bd-pages" aria-labelledby="hb-h"><Bill key={billId} id={billId} /></section>; if (id) return <section className="hr-cls bd-pages" aria-labelledby="ha-h"><Agreement key={id} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="hl-h" data-testid="plant-hire-agreements"><PageHeader id="hl-h" title={t('h.agreementsTitle')} subtitle={t('h.agreementsIntro')} />
      <Related t={t} links={[{ to: '/plant/hire-agreements?new=1', text: t('h.newAgreement'), testid: 'hl-new', show: perms.includes('plant.hire_agreement.create') }, { to: '/plant/hire-bill', text: t('h.computeBill'), testid: 'hl-bill', show: perms.includes('plant.hire_bill.create') }, { to: '/plant/hire-comparison', text: t('h.comparisonTitle'), testid: 'hl-comparison', show: perms.includes('plant.hire.report') }]} testid="hl-related" />
      {perms.includes('plant.hire_agreement.export') && <div className="pr-actions pr-big no-print"><ExportButton query={{ kind: 'agreements' }} name="hire-agreements.csv" path="/hire/export" testId="hl-export" /></div>}
      <ListReport listCode="plant.hire_agreements" endpoint="/plant/hire-agreements" title={t('h.agreementsTitle')} session={session.data} address rowHref={(r) => `/plant/hire-agreements?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/hire-agreements?id=${r.id}`)} cardFields={['docNo', 'assetCode', 'direction', 'status']} statusKey="status" dateKey="from" empty={{ title: t('h.agreementsEmptyTitle'), text: t('h.agreementsEmptyBody') }} />
    </section>
  );
}
