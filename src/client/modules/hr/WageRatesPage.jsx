import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { SKILL_LABELS, dayIST, lab } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Wage Rates & Minimum Wages (HR, part 07.08, FR-04): the minimum wage notifications by state and skill, and the rates contracted with each contractor by trade; effective-dated, daily, hourly or by the piece. A new rate is approved
// (HR manager; the commercial manager too for a contract rate) and replaces the old one from its date; a contract rate below the minimum wage of the state and skill on its date is refused. "What to pay" shows the rate that applies.
// P226: the list's search, sort, page, size and filters are in the address, and so is the open form of a new rate (`new=1`); what is wrong with a new rate is said in a summary at the top before anything is
// sent (each line moves to its field) with the values kept, as they are when the server refuses (a contract rate below the minimum wage); saving shows it is working and cannot be pressed twice; New rate
// only for those who keep the rates; 44 px targets; the texts in en, hi and te.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { kind: 'wr-f-kind', contractorId: 'wr-contractor', stateCode: 'wr-f-state', skillCategory: 'wr-f-skill', tradeCode: 'wr-f-trade', payBasis: 'wr-f-basis', rate: 'wr-f-rate', effectiveFrom: 'wr-f-from', minWageRef: 'wr-f-ref', reason: 'wr-f-rate' };
/** What is wrong with a new rate before it is saved or sent: the contractor of a contract rate, a state (2 characters or more), a rate above 0, and the day it starts. Returns { field: reason code }. */
export function checkWage(v) {
  const out = {};
  if (v.kind === 'CONTRACT' && !v.contractorId) out.contractorId = 'contractor';
  if ((v.stateCode ?? '').trim().length < 2) out.stateCode = 'state';
  if (!(Number(v.rate) > 0)) out.rate = 'rate';
  if (!DAY.test(v.effectiveFrom ?? '')) out.effectiveFrom = 'day';
  return out;
}
const blank = () => ({ kind: 'MINIMUM', contractorId: '', tradeCode: '', skillCategory: 'UNSKILLED', stateCode: '', payBasis: 'DAILY', rate: '', minWageRef: '', effectiveFrom: dayIST(0), reason: '' });
export default function WageRatesPage() {
  const tt = useT('hr');
  const codes = useFlagOn('ff.mdm.p16608'); // part 166.8 (S-05)
  usePageTitle(tt('wageRates.wageRatesMinimumWages'));
  const qc = useQueryClient();
  const session = useSession();
  const canEdit = (session.data?.permissions ?? []).includes('hr.worker.configure');
  const [v, setV] = useState(blank); const [open, setOpen0] = useState(() => new URLSearchParams(window.location.search).get('new') === '1'); const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const setOpen = (o) => { setOpen0(o); writeParam('new', o ? '1' : ''); if (!o) setError(null); };
  const [what, setWhat] = useState({ contractorId: '', tradeCode: '', skillCategory: 'SKILLED', stateCode: '', payBasis: 'DAILY' });
  const ap = useQuery({ queryKey: ['lab', 'applicable', what], queryFn: () => lab.wages.applicable({ ...what, tradeCode: what.tradeCode || undefined }), enabled: Boolean(what.contractorId && what.stateCode.length >= 2), retry: false });
  const trades = useQuery({ queryKey: ['lab', 'trades'], queryFn: lab.trades, retry: false });
  if (session.data && !(session.data.permissions ?? []).includes('hr.worker.view')) return <NoPermission what={tt('wageRates.wageRates')} permission="hr.worker.view" />;
  const set = (p) => setV((x) => ({ ...x, ...p }));
  const labels = { kind: tt('wageRates.kind'), contractorId: tt('wageRates.labourContractor'), stateCode: tt('wageRates.state'), skillCategory: tt('wageRates.skill'), tradeCode: tt('wageRates.tradeEmptyForAll'), payBasis: tt('wageRates.basis'), rate: tt('wageRates.rate'), effectiveFrom: tt('wageRates.effectiveFrom'), minWageRef: tt('wageRates.notificationNumberAndDate'), reason: tt('wageRates.rate') };
  const save = async (submit) => {
    if (busy) return;
    setNote(null);
    const local = checkWage(v);
    if (Object.keys(local).length) { setError({ form: tt('wageRates.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, tt(`wageRates.check.${m}`)])) }); return; }
    setError(null); setBusy(submit ? 'send' : 'save');
    try {
      const out = await lab.wages.create({ kind: v.kind, contractorId: v.kind === 'CONTRACT' ? Number(v.contractorId) || null : null, tradeCode: v.tradeCode || null, skillCategory: v.skillCategory, stateCode: v.stateCode.trim(), payBasis: v.payBasis, rate: Number(v.rate), minWageRef: v.minWageRef.trim() || null, effectiveFrom: v.effectiveFrom, reason: v.reason.trim() || null, submit });
      setNote(tt(submit ? 'wageRates.sent' : 'wageRates.saved', { docNo: out.docNo })); setOpen(false); setV(blank()); qc.invalidateQueries({ queryKey: ['lab'] }); qc.invalidateQueries({ queryKey: ['list'] });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="wr-title" data-testid="wages" className="hr-cls hr-workspace">
      <PageHeader id="wr-title" title={tt('wageRates.wageRatesMinimumWages')} />
      {codes && <p className="small muted hr-links" role="note" data-testid="wr-code">{tt('wageRates.minimumWagesAreNotified')}{' '}<Link to="/admin/master-data/common/labour-rules"><Truncate text={tt('wageRates.labourCodeRules')} /></Link>.</p>}
      {note && <p className="mdm-banner" role="status" data-testid="wr-note">{note}</p>}
      {canEdit && !open && <div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => setOpen(true)} data-testid="wr-new"><Truncate text={tt('wageRates.newRate')} /></button></div>}
      {open && canEdit && (
        <form className="mdm-panel" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} aria-label={tt('wageRates.wageRate')} data-testid="wr-form">
          <div data-testid="wr-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'wr-f-rate', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={tt('newRequisition.correlationId')} testid="wr-summary" /></div>
          <Field label={tt('wageRates.kind')} name="kind" error={error}><select id="wr-f-kind" value={v.kind} onChange={(e) => set({ kind: e.target.value })} data-testid="wr-kind"><option value="MINIMUM">{tt('wageRates.minimumWageNotification')}</option><option value="CONTRACT">{tt('wageRates.contractRate')}</option></select></Field>
          {v.kind === 'CONTRACT' && <LookupField id="wr-contractor" label={tt('wageRates.labourContractor')} lookup="mdm/labour-contractors" value={v.contractorId} onChange={(x) => set({ contractorId: x })} error={error?.fields?.contractorId} required />}
          <Field label={tt('wageRates.state')} name="stateCode" error={error}><input id="wr-f-state" value={v.stateCode} maxLength={40} onChange={(e) => set({ stateCode: e.target.value })} data-testid="wr-state" /></Field>
          <Field label={tt('wageRates.skill')} name="skillCategory" error={error}><select id="wr-f-skill" value={v.skillCategory} onChange={(e) => set({ skillCategory: e.target.value })} data-testid="wr-skill">{Object.entries(SKILL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={tt('wageRates.tradeEmptyForAll')} name="tradeCode" error={error}><select id="wr-f-trade" value={v.tradeCode} onChange={(e) => set({ tradeCode: e.target.value })} data-testid="wr-trade"><option value="">{tt('wageRates.allTrades')}</option>{(trades.data ?? []).map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ').toLowerCase()}</option>)}</select></Field>
          <Field label={tt('wageRates.basis')} name="payBasis" error={error}><select id="wr-f-basis" value={v.payBasis} onChange={(e) => set({ payBasis: e.target.value })} data-testid="wr-basis"><option value="DAILY">{tt('wageRates.daily')}</option><option value="HOURLY">{tt('wageRates.hourly')}</option>{v.kind === 'CONTRACT' && <option value="PIECE">{tt('wageRates.byThePiece')}</option>}</select></Field>
          <Field label={tt('wageRates.rate')} name="rate" error={error}><input id="wr-f-rate" type="number" min="0" step="0.01" inputMode="decimal" value={v.rate} onChange={(e) => set({ rate: e.target.value })} data-testid="wr-rate" /></Field>
          <Field label={tt('wageRates.effectiveFrom')} name="effectiveFrom" error={error}><input id="wr-f-from" type="date" value={v.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} data-testid="wr-from" /></Field>
          {v.kind === 'MINIMUM' && <Field label={tt('wageRates.notificationNumberAndDate')} name="minWageRef" error={error}><input id="wr-f-ref" value={v.minWageRef} maxLength={120} onChange={(e) => set({ minWageRef: e.target.value })} data-testid="wr-ref" /></Field>}
          <ActionBar><button type="button" className="btn" onClick={() => setOpen(false)}><Truncate text={tt('wageRates.close')} /></button><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={() => save(false)} data-testid="wr-save"><Truncate text={busy === 'save' ? tt('wageRates.saving') : tt('wageRates.saveDraft')} /></button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="wr-send"><Truncate text={busy === 'send' ? tt('wageRates.sending') : tt('wageRates.sendForApproval')} /></button></ActionBar>
        </form>
      )}
      <ListReport listCode="hr.wage_rates" endpoint="/hr/labour/wage-rates" title={tt('wageRates.wageRates')} session={session.data} address cardFields={['docNo', 'effectiveFrom', 'status', 'rate', 'kind', 'state']} statusKey="status" dateKey="effectiveFrom" empty={{ title: tt('wageRates.emptyTitle'), text: canEdit ? tt('wageRates.emptyCanEdit') : tt('wageRates.emptyReader') }} />
      <h2><Truncate text={tt('wageRates.whatToPay')} lines={2} /></h2>
      <form className="srch-form" aria-label={tt('wageRates.whatToPay')} onSubmit={(e) => e.preventDefault()}>
        <LookupField id="wp-contractor" label={tt('wageRates.contractor')} lookup="mdm/labour-contractors" value={what.contractorId} onChange={(x) => setWhat((w) => ({ ...w, contractorId: x }))} />
        <Field label={tt('wageRates.state')} name="state" error={null}><input value={what.stateCode} onChange={(e) => setWhat({ ...what, stateCode: e.target.value })} data-testid="wp-state" /></Field>
        <Field label={tt('wageRates.skill')} name="skill" error={null}><select value={what.skillCategory} onChange={(e) => setWhat({ ...what, skillCategory: e.target.value })}>{Object.entries(SKILL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </form>
      {ap.isPending && what.contractorId && what.stateCode.length >= 2 ? <Skeleton label={tt('wageRates.lookingUp')} rows={1} /> : ap.isError ? <ErrorState error={ap.error} onRetry={ap.refetch} /> : ap.data ? <p data-testid="wr-applicable">{ap.data.rate ? <>{tt('wageRates.pay')}{' '}<strong>{ap.data.rate.rate}</strong>{' '}{tt('wageRates.aDay')}{' '}<StatusBadge status="ACTIVE" label={ap.data.rate.source === 'CONTRACT' ? tt('wageRates.contractRate') : tt('wageRates.minimumWage2')} />{' '}{tt('wageRates.minimumWage')}{' '}{ap.data.minimum?.rate ?? tt('wageRates.notOnFile')}).</> : tt('wageRates.noRateAndNo')}</p> : <p className="muted">{tt('wageRates.chooseAContractorAnd')}</p>}
      <p className="small hr-links"><Link to="/labour/contractors"><Truncate text={tt('wageRates.labourContractors')} /></Link> · <Link to="/labour/workers"><Truncate text={tt('wageRates.workersRegister')} /></Link></p>
    </section>
  );
}
