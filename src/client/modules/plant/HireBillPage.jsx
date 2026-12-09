import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { fmtDate, fmtQty, fmtRs, hr } from './api.js';
import { Act, Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkBill } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Compute hire bill (part 17.06, FR-02, BR-01): choose an approved agreement and a period; the server works out the hours from the verified logs (the hours still waiting are shown, not billed), the minimum guarantee, the breakdown deduction, fuel recovered and GST. A dispute is entered with its reason.
// P508: the agreement chosen is kept in the address, so a link from an agreement opens this form with it. Working the figures out and saving are never greyed out: the agreement, real days in
// order, a period that has ended and disputed hours (with their reason) are checked first and said in a summary linked to each field with every value kept. Any change to the form clears the
// figures, so what is saved is always what was shown. Saving is asked first, with the amount. The server still refuses a period that overlaps another bill or lies outside the agreement, and says so.
// Hours are hours and amounts rupees; the server's figures are shown as they are.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const back = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
export default function HireBillPage() {
  const t = useT('plant'); usePageTitle(t('h.computeBill')); const [a, setA] = useAddress({ agreementId: '' }); const act = usePlantAct();
  const [f, setF] = useState(() => ({ periodFrom: back(30), periodTo: back(1), disputeHrs: '', disputeReason: '' })); const [pv, setPv] = useState(null);
  const set = (k, v) => { setF((s) => ({ ...s, [k]: v })); setPv(null); };
  const aq = useQuery({ queryKey: ['plant', 'hire-approved'], queryFn: () => hr.agreements({ pageSize: 100, 'filter[status]': 'APPROVED' }), retry: false });
  if (aq.error?.status === 403) return <NoPermission what={t('h.computeBill')} permission="plant.hire_bill.create" />; if (aq.isPending) return <Skeleton label={t('h.computeBill')} rows={4} />; if (aq.isError) return <ErrorState error={aq.error} onRetry={aq.refetch} />;
  const list = aq.data.data ?? []; const chosen = list.find((x) => String(x.id) === a.agreementId); const all = { ...f, agreementId: a.agreementId };
  const body = () => ({ agreementId: Number(a.agreementId), periodFrom: f.periodFrom, periodTo: f.periodTo, ...(f.disputeHrs !== '' ? { disputeHrs: Number(f.disputeHrs) } : {}), ...(f.disputeReason.trim() ? { disputeReason: f.disputeReason.trim() } : {}) });
  const checked = () => { const found = checkBill(all, { today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return false; } return true; };
  const preview = async () => { if (!checked()) return; const d = await act.run('preview', () => hr.billPreview(body()), null); if (d) setPv(d); };
  const save = async () => { if (!checked()) return; if (!act.ask(t('h.saveAsk', { amount: pv?.amount == null ? '—' : fmtRs(pv.amount), from: fmtDate(f.periodFrom), to: fmtDate(f.periodTo) }))) return; const d = await act.run('save', () => hr.billCreate(body()), t('h.billSaved')); if (d) navigateTo(`/plant/hire-agreements?bill=${d.id}`, { force: true }); };
  const rs = (v) => (v == null ? '—' : fmtRs(v)); const req = <span aria-hidden="true" className="muted"> *</span>;
  const fieldOf = { agreementId: ['hc-agreement-i', t('h.agreement')], periodFrom: ['hc-from-i', t('h.from')], periodTo: ['hc-to-i', t('h.to')], disputeHrs: ['hc-dispute-hrs-i', t('h.disputeHrs')], disputeReason: ['hc-dispute-reason-i', t('h.disputeReason')] };
  const kv = (k, v, testid, unit = '') => <div><dt>{t(k)}{unit}</dt><dd data-testid={testid}>{v}</dd></div>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="hc-h" data-testid="plant-hire-bill"><PageHeader id="hc-h" title={t('h.computeBill')} subtitle={t('h.computeIntro')} />
      <Related t={t} links={[{ to: '/plant/hire-agreements', text: t('h.agreementsTitle'), testid: 'hc-agreements' }, ...(chosen ? [{ to: `/plant/hire-agreements?id=${chosen.id}`, text: chosen.docNo, testid: 'hc-agreement-link' }] : [])]} testid="hc-related" />
      <p className="muted small">{t('requiredNote')}</p>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="hc-h" testid="hc" />
      <form className="mdm-panel pr-form" noValidate onSubmit={(e) => { e.preventDefault(); preview(); }} aria-labelledby="hc-h"><div className="form-grid">
        <Field label={<>{t('h.agreement')}{req}</>} name="agreementId" error={act.error}><select id="hc-agreement-i" value={a.agreementId} onChange={(ev) => { setA('agreementId', ev.target.value); setPv(null); }} aria-required="true" data-testid="hc-agreement"><option value="">{t('choose')}</option>{list.map((x) => <option key={x.id} value={x.id}>{x.docNo} · {x.assetCode} · {t(`h.dir.${x.direction}`)}</option>)}</select></Field>
        <Field label={<>{t('h.from')}{req}</>} name="periodFrom" error={act.error}><input id="hc-from-i" type="date" value={f.periodFrom} max={today()} onChange={(ev) => set('periodFrom', ev.target.value)} aria-required="true" data-testid="hc-from" /></Field>
        <Field label={<>{t('h.to')}{req}</>} name="periodTo" error={act.error} hint={t('h.toHint')}><input id="hc-to-i" type="date" value={f.periodTo} min={f.periodFrom || undefined} max={today()} onChange={(ev) => set('periodTo', ev.target.value)} aria-required="true" data-testid="hc-to" /></Field>
        <Field label={`${t('h.disputeHrs')} (h)`} name="disputeHrs" error={act.error}><input id="hc-dispute-hrs-i" type="number" inputMode="decimal" step="any" value={f.disputeHrs} onChange={(ev) => set('disputeHrs', ev.target.value)} data-testid="hc-dispute-hrs" /></Field>
        <Field label={t('h.disputeReason')} name="disputeReason" error={act.error}><input id="hc-dispute-reason-i" value={f.disputeReason} maxLength={300} onChange={(ev) => set('disputeReason', ev.target.value)} data-testid="hc-dispute-reason" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="preview" primary={!pv} label={t('h.preview')} onClick={preview} testid="hc-preview" /></div></form>
      {pv && <section className="mdm-panel" aria-labelledby="hc-fig-h" data-testid="hc-result"><h2 id="hc-fig-h">{t('h.figures')}</h2>
        <p className="muted small" data-testid="hc-scope">{chosen ? `${chosen.docNo} · ${chosen.assetCode}` : ''} · {fmtDate(f.periodFrom)} – {fmtDate(f.periodTo)}</p>
        {pv.pendingHrs > 0 && <p className="mdm-banner" role="status" data-testid="hc-pending">{t('h.pending', { n: fmtQty(pv.pendingHrs) })}</p>}
        <dl className="kv">{kv('h.working', fmtQty(pv.workingHrs), 'hc-working', ' (h)')}{kv('h.idle', fmtQty(pv.idleHrs), undefined, ' (h)')}{kv('h.breakdown', fmtQty(pv.breakdownHrs), undefined, ' (h)')}{kv('h.guarantee', fmtQty(pv.guaranteeHrs), undefined, ' (h)')}{kv('h.billable', fmtQty(pv.billableHrs), 'hc-billable', ' (h)')}{kv('h.hireAmount', rs(pv.hireAmount))}{kv('h.mobAmount', rs(pv.mobAmount))}{kv('h.fuelRecovery', rs(pv.fuelRecovery))}{kv('h.gst', rs(pv.gstAmount))}{kv('h.amount', rs(pv.amount), 'hc-amount')}</dl>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="save" primary label={t('h.saveBill')} onClick={save} testid="hc-save" /></div></section>}
    </section>
  );
}
