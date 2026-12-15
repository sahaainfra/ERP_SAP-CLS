import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { IdField } from '../../platform/forms/IdField.jsx';
import { useFeatureFlag } from '../core/api/index.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { SKILL_LABELS, dayIST, lab } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import './hr-pages.css';

// Register Worker (HR, part 07.08, FR-02): for the supervisor or the subcontractor coordinator, on a phone or a computer: name, date of birth (nobody under 18 is registered: the page says so as soon as the date is typed), ID number
// (only its last four digits are kept), mobile, contractor, trade and skill, home state, and the numbers of the statutory registrations. It is sent for approval: supervisor, then the HR manager (KYC). A draft or returned
// registration opened with ?id= is corrected here; the photo is added on the worker page.
// P222: what is wrong is said in a summary at the top before anything is sent (each line moves to its field) and the values typed are kept, as they are when the server refuses; the buttons show they
// are working and cannot be pressed twice; Cancel with something typed asks first; 44 px targets; the texts in en, hi and te.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { name: 'rw-f-name', dob: 'rw-f-dob', aadhaar: 'rw-aadhaar', mobile: 'rw-mobile', contractorId: 'rw-contractor', tradeCode: 'rw-f-trade', skillCategory: 'rw-f-skill', homeState: 'rw-f-state', bocwNo: 'rw-f-bocw', uan: 'rw-uan', esicIp: 'rw-f-esic', bankAccount: 'rw-f-bank', ifsc: 'rw-ifsc', emergencyName: 'rw-f-emergency', emergencyMobile: 'rw-emergencyMobile', gender: 'rw-f-gender' };
/** What is wrong with a registration before it is saved or sent (the same rules the server applies): a name, a date of birth of somebody 18 or over, the ID number (12 digits; a new registration
 * needs it, a correction keeps the one held when left empty), a 10-digit mobile starting 6 to 9, the contractor, and the optional numbers in their shape. Returns { field: reason code }. */
export function checkWorker(v, { editing = false, age = null } = {}) {
  const out = {};
  const mobile = (x) => !x || /^[6-9]\d{9}$/.test(x);
  if ((v.name ?? '').trim().length < 2) out.name = 'name';
  if (!DAY.test(v.dob ?? '')) out.dob = 'dob';
  else if (age != null && age < 18) out.dob = 'under';
  if (!editing && !v.aadhaar) out.aadhaar = 'aadhaarNeeded';
  else if (v.aadhaar && !/^\d{12}$/.test(v.aadhaar)) out.aadhaar = 'aadhaar';
  if (!mobile(v.mobile)) out.mobile = 'mobile';
  if (!v.contractorId) out.contractorId = 'contractor';
  if (v.bankAccount && !/^\d{9,18}$/.test(v.bankAccount)) out.bankAccount = 'bank';
  if (v.esicIp && !/^\d{10,17}$/.test(v.esicIp)) out.esicIp = 'esic';
  if (!mobile(v.emergencyMobile)) out.emergencyMobile = 'mobile';
  return out;
}
const blank = () => ({ name: '', dob: '', gender: 'MALE', aadhaar: '', mobile: '', homeState: '', tradeCode: 'HELPER', skillCategory: 'UNSKILLED', contractorId: '', bankAccount: '', ifsc: '', uan: '', esicIp: '', bocwNo: '', emergencyName: '', emergencyMobile: '' });
const ageOf = (dob) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null; const t = dayIST(0); let a = Number(t.slice(0, 4)) - Number(dob.slice(0, 4)); if (t.slice(5) < dob.slice(5)) a -= 1; return a; };
export default function RegisterWorkerPage() {
  const tt = useT('hr');
  const editId = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(editId ? tt('registerWorker.workerCorrect') : tt('registerWorker.registerWorker'));
  const existing = useQuery({ queryKey: ['lab', 'worker', editId], queryFn: () => lab.workers.get(editId), enabled: Boolean(editId), retry: false });
  const trades = useQuery({ queryKey: ['lab', 'trades'], queryFn: lab.trades, retry: false });
  const ids = useFeatureFlag('ff.forms.pack09'); // PACK-09: the shared Indian identifier fields (same checks as the server)
  const [v, setV] = useState(blank);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const start = useRef(blank());
  const set = (p) => setV((x) => ({ ...x, ...p }));
  useEffect(() => { const w = existing.data; if (!w) return; const was = { ...blank(), name: w.name, dob: w.dob ?? '', gender: w.gender, mobile: '', homeState: w.homeState ?? '', tradeCode: w.tradeCode, skillCategory: w.skillCategory, contractorId: w.contractorId, bocwNo: w.bocwNo ?? '' }; start.current = was; setV(was); }, [existing.data]);
  if (editId && existing.isPending) return <Skeleton label={tt('registerWorker.loadingTheWorker')} rows={4} />;
  if (editId && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  const age = ageOf(v.dob); const under = age != null && age < 18;
  const text = (k) => v[k].trim() || null;
  const body = () => ({ name: v.name.trim(), photoFileId: existing.data?.photoFileId ?? null, aadhaar: text('aadhaar'), mobile: text('mobile'), dob: v.dob, gender: v.gender, homeState: text('homeState'), tradeCode: v.tradeCode, skillCategory: v.skillCategory, contractorId: Number(v.contractorId) || null, bankAccount: text('bankAccount'), ifsc: text('ifsc'), uan: text('uan'), esicIp: text('esicIp'), bocwNo: text('bocwNo'), emergencyName: text('emergencyName'), emergencyMobile: text('emergencyMobile') });
  const dirty = JSON.stringify(v) !== JSON.stringify(start.current);
  const labels = { name: tt('registerWorker.name'), dob: tt('registerWorker.dateOfBirth'), gender: tt('registerWorker.gender'), aadhaar: tt('registerWorker.idNumberAadhaar'), mobile: tt('registerWorker.mobile'), contractorId: tt('registerWorker.labourContractor'), tradeCode: tt('registerWorker.trade'), skillCategory: tt('registerWorker.skill'), homeState: tt('registerWorker.homeState'), bocwNo: tt('registerWorker.bocwRegistrationNumber'), uan: tt('registerWorker.uanIfAny'), esicIp: tt('registerWorker.esicNumberIfAny'), bankAccount: tt('registerWorker.bankAccountOptional'), ifsc: tt('registerWorker.ifscWithTheAccount'), emergencyName: tt('registerWorker.emergencyContact'), emergencyMobile: tt('registerWorker.emergencyMobile') };
  const save = async (submit) => {
    if (busy) return;
    const local = checkWorker(v, { editing: Boolean(editId), age });
    if (Object.keys(local).length) { setError({ form: tt('registerWorker.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, tt(`registerWorker.check.${m}`)])) }); return; }
    setBusy(submit ? 'send' : 'save'); setError(null);
    try {
      const out = editId ? await lab.workers.update(editId, { ...body(), version: existing.data.rowVersion }) : await lab.workers.create({ ...body(), submit });
      if (editId && submit) await lab.workers.submit(editId);
      navigateTo(`/labour/workers/worker?id=${out.id}${submit ? '&sent=1' : ''}`, { force: true });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const fe = (k) => error?.fields?.[k];
  const cancel = () => { if (dirty && !window.confirm(tt('registerWorker.leaveConfirm'))) return; navigateTo(editId ? `/labour/workers/worker?id=${editId}` : '/labour/workers'); };
  return (
    <section aria-labelledby="rw-title" data-testid="register-worker" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/labour/workers"><Truncate text={tt('registerWorker.workersRegister')} /></Link></p>
      <PageHeader id="rw-title" title={editId ? tt('registerWorker.workerCode', { code: existing.data?.workerCode ?? '' }) : tt('registerWorker.registerWorker')} />
      <div data-testid="rw-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'rw-f-name', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={tt('newRequisition.correlationId')} testid="rw-summary" /></div>
      <form className="mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <Field label={tt('registerWorker.name')} name="name" error={error}><input id="rw-f-name" value={v.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} data-testid="rw-name" autoComplete="off" /></Field>
        <Field label={tt('registerWorker.dateOfBirth')} name="dob" error={error}><input id="rw-f-dob" type="date" value={v.dob} max={dayIST(0)} onChange={(e) => set({ dob: e.target.value })} data-testid="rw-dob" /></Field>
        {age != null && <p className={under ? 'field-error' : 'muted'} role={under ? 'alert' : 'status'} data-testid="rw-age">{under ? tt('registerWorker.underAge', { age }) : tt('registerWorker.ageYears', { age })}</p>}
        <Field label={tt('registerWorker.gender')} name="gender" error={error}><select id="rw-f-gender" value={v.gender} onChange={(e) => set({ gender: e.target.value })} data-testid="rw-gender"><option value="MALE">{tt('registerWorker.male')}</option><option value="FEMALE">{tt('registerWorker.female')}</option><option value="OTHER">{tt('registerWorker.other')}</option></select></Field>
        {ids ? <IdField id="rw-aadhaar" kind="aadhaar" label={editId ? tt('registerWorker.idNumberAadhaarOnly') : tt('registerWorker.idNumberAadhaar')} value={v.aadhaar} onChange={(x) => set({ aadhaar: x })} error={fe('aadhaar')} />
          : <Field label={editId ? tt('registerWorker.idNumberAadhaarOnly') : tt('registerWorker.idNumberAadhaar')} name="aadhaar" error={error}><input id="rw-aadhaar" inputMode="numeric" maxLength={12} value={v.aadhaar} onChange={(e) => set({ aadhaar: e.target.value.replace(/\D/g, '') })} data-testid="rw-aadhaar" autoComplete="off" /></Field>}
        {ids ? <IdField id="rw-mobile" kind="mobile" label={tt('registerWorker.mobile')} value={v.mobile} onChange={(x) => set({ mobile: x })} error={fe('mobile')} />
          : <Field label={tt('registerWorker.mobile')} name="mobile" error={error}><input id="rw-mobile" inputMode="numeric" maxLength={10} value={v.mobile} onChange={(e) => set({ mobile: e.target.value.replace(/\D/g, '') })} data-testid="rw-mobile" /></Field>}
        <LookupField id="rw-contractor" label={tt('registerWorker.labourContractor')} lookup="mdm/labour-contractors" value={v.contractorId} onChange={(x) => set({ contractorId: x })} error={fe('contractorId')} required />
        <Field label={tt('registerWorker.trade')} name="tradeCode" error={error}><select id="rw-f-trade" value={v.tradeCode} onChange={(e) => set({ tradeCode: e.target.value })} data-testid="rw-trade">{(trades.data ?? [v.tradeCode]).map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</option>)}</select></Field>
        <Field label={tt('registerWorker.skill')} name="skillCategory" error={error}><select id="rw-f-skill" value={v.skillCategory} onChange={(e) => set({ skillCategory: e.target.value })} data-testid="rw-skill">{Object.entries(SKILL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={tt('registerWorker.homeState')} name="homeState" error={error}><input id="rw-f-state" value={v.homeState} maxLength={40} onChange={(e) => set({ homeState: e.target.value })} data-testid="rw-state" /></Field>
        <Field label={tt('registerWorker.bocwRegistrationNumber')} name="bocwNo" error={error}><input id="rw-f-bocw" value={v.bocwNo} maxLength={40} onChange={(e) => set({ bocwNo: e.target.value })} /></Field>
        {ids ? <IdField id="rw-uan" kind="uan" label={tt('registerWorker.uanIfAny')} value={v.uan} onChange={(x) => set({ uan: x })} error={fe('uan')} />
          : <Field label={tt('registerWorker.uanIfAny')} name="uan" error={error}><input id="rw-uan" inputMode="numeric" maxLength={12} value={v.uan} onChange={(e) => set({ uan: e.target.value.replace(/\D/g, '') })} /></Field>}
        <Field label={tt('registerWorker.esicNumberIfAny')} name="esicIp" error={error}><input id="rw-f-esic" inputMode="numeric" maxLength={17} value={v.esicIp} onChange={(e) => set({ esicIp: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label={tt('registerWorker.bankAccountOptional')} name="bankAccount" error={error}><input id="rw-f-bank" inputMode="numeric" maxLength={18} value={v.bankAccount} onChange={(e) => set({ bankAccount: e.target.value.replace(/\D/g, '') })} autoComplete="off" /></Field>
        {ids ? <IdField id="rw-ifsc" kind="ifsc" label={tt('registerWorker.ifscWithTheAccount')} value={v.ifsc} onChange={(x) => set({ ifsc: x })} error={fe('ifsc')} />
          : <Field label={tt('registerWorker.ifscWithTheAccount')} name="ifsc" error={error}><input id="rw-ifsc" value={v.ifsc} maxLength={11} onChange={(e) => set({ ifsc: e.target.value.toUpperCase() })} /></Field>}
        <Field label={tt('registerWorker.emergencyContact')} name="emergencyName" error={error}><input id="rw-f-emergency" value={v.emergencyName} maxLength={100} onChange={(e) => set({ emergencyName: e.target.value })} /></Field>
        {ids ? <IdField id="rw-emergencyMobile" kind="mobile" label={tt('registerWorker.emergencyMobile')} value={v.emergencyMobile} onChange={(x) => set({ emergencyMobile: x })} error={fe('emergencyMobile')} />
          : <Field label={tt('registerWorker.emergencyMobile')} name="emergencyMobile" error={error}><input id="rw-emergencyMobile" inputMode="numeric" maxLength={10} value={v.emergencyMobile} onChange={(e) => set({ emergencyMobile: e.target.value.replace(/\D/g, '') })} /></Field>}
      </form>
      <ActionBar>
        <button type="button" className="btn" onClick={cancel} data-testid="rw-cancel"><Truncate text={tt('registerWorker.cancel')} /></button>
        <button type="button" className="btn" disabled={Boolean(busy) || under} aria-busy={busy === 'save'} onClick={() => save(false)} data-testid="rw-save"><Truncate text={busy === 'save' ? tt('registerWorker.saving') : tt('registerWorker.saveDraft')} /></button>
        <button type="button" className="btn btn-primary" disabled={Boolean(busy) || under} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="rw-send"><Truncate text={busy === 'send' ? tt('registerWorker.sending') : tt('registerWorker.sendForApproval')} /></button>
      </ActionBar>
    </section>
  );
}
