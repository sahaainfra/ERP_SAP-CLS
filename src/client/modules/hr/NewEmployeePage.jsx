import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { BLOOD_GROUPS, DOC_TYPES, EMPLOYMENT_TYPES, GENDERS, MARITAL, PAYMENT_MODES, employees } from './api.js';
import { AddressFields, ContactsEditor, EmploymentFields, addressOrNull, blankAddress, blankContact, contactsOut } from './HrForms.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import './hr-pages.css';

// New Employee (HR, part 07.01): a wizard. 1 Personal details; 2 Employment (department, designation and grade filled from it, reporting manager, work location, cost centre); 3 Statutory and bank (PAN, Aadhaar
// last four digits only, UAN, ESIC, PF and ESI, the bank account); 4 Contacts, nominees, education and experience; 5 Review, with the people who look like this one found as it is typed (PAN, Aadhaar, mobile,
// name and date of birth); "Save draft" keeps it; 6 Documents (the files and their expiry) on the saved draft, then "Send for approval" goes to another HR manager. A draft opened with ?id= is corrected and sent from here.
// The draft is kept in this browser while it is typed. The wizard never shows a bank account or a PAN of someone else's record.
// P179: a draft kept in this browser is offered (Resume or Start again) instead of filled in silently, and an untouched form keeps nothing; what is wrong is said in a summary at the top, each line a
// link to its field, with the server's own refusals in the same summary; what was typed stays after an error; Cancel asks first only when something was typed; the saving buttons cannot be pressed twice;
// 44 px targets.
const IDS = { firstName: 'ne-f-firstName', gender: 'ne-f-gender', dob: 'ne-f-dob', mobile: 'ne-f-mobile', email: 'ne-f-email', departmentId: 'emp-department', designationId: 'emp-designation', siteId: 'emp-site', managerId: 'emp-manager', doj: 'ne-f-doj', employmentType: 'ne-f-type', 'statutory.pan': 'ne-f-pan', 'statutory.aadhaar': 'ne-f-aadhaar', 'bank.accountNo': 'ne-f-acct', 'bank.ifsc': 'ne-f-ifsc', 'bank.accountName': 'ne-f-acct-name' };
const STEP_OF = { firstName: 0, gender: 0, dob: 0, mobile: 0, email: 0, permanentAddress: 0, currentAddress: 0, departmentId: 1, designationId: 1, siteId: 1, managerId: 1, doj: 1, employmentType: 1, statutory: 2, bank: 2, contacts: 3, education: 3, experience: 3 };
const STEPS = ['people.personal', 'newEmployee.employment', 'employee360.statutoryAndBank', 'people.contactsAndBackground', 'people.review', 'newEmployee.documents'];
const DRAFT = 'erp.hr.employee-draft';
const blank = () => ({
  firstName: '', lastName: '', gender: '', dob: '', bloodGroup: '', maritalStatus: '', mobile: '', email: '', permanentAddress: blankAddress(), currentAddress: blankAddress(), sameAddress: true,
  departmentId: '', designationId: '', grade: '', gradeTouched: false, branchId: '', managerId: '', costCentreId: '', employmentType: 'PERMANENT', doj: '', confirmationDate: '', locationType: 'HO', siteId: '', salaryPaymentMode: 'BANK_TRANSFER',
  pan: '', aadhaar: '', uan: '', esicIp: '', pfApplicable: true, esiApplicable: false, ptState: '', lwfState: '', accountNo: '', ifsc: '', accountName: '',
  contacts: [blankContact('EMERGENCY')], education: [], experience: [], languages: '', skills: '',
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The draft kept in this browser, if it holds anything typed. */
const keptDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null'); return d && !same({ ...blank(), ...d }, blank()) ? { ...blank(), ...d } : null; } catch { return null; } };
const forgetDraft = () => { try { localStorage.removeItem(DRAFT); } catch { /* storage off */ } };
const num = (v) => (v === '' || v == null ? null : Number(v));
export default function NewEmployeePage() {
  const tt = useT('hr');
  const editId = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(editId ? tt('newEmployee.newEmployeeEditDraft') : tt('newEmployee.newEmployee'));
  const existing = useQuery({ queryKey: ['hr', 'employee', editId], queryFn: () => employees.get(editId), enabled: Boolean(editId), retry: false });
  const [step, setStep] = useState(0);
  const [v, setV] = useState(blank);
  const [kept, setKept] = useState(() => (editId ? null : keptDraft()));
  const [dups, setDups] = useState([]);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(editId ? { id: editId } : null);
  const [doc, setDoc] = useState({ docType: 'ID_PROOF', docNo: '', validFrom: '', validUntil: '' });
  const [docs, setDocs] = useState([]);
  // the typing is kept in this browser (never the bank account or the Aadhaar); an untouched form keeps nothing, and a kept draft waits for Resume or Start again
  useEffect(() => { if (editId || saved || kept) return; const keep = { ...v, accountNo: '', aadhaar: '' }; if (same(keep, { ...blank(), accountNo: '', aadhaar: '' })) return; try { localStorage.setItem(DRAFT, JSON.stringify(keep)); } catch { /* storage off */ } }, [v, editId, saved, kept]);
  useEffect(() => {
    const e = existing.data; if (!e) return;
    setV({
      ...blank(), firstName: e.firstName, lastName: e.lastName ?? '', gender: e.gender, dob: e.dob ?? '', bloodGroup: e.bloodGroup ?? '', maritalStatus: e.maritalStatus ?? '', mobile: e.mobile ?? '', email: e.email ?? '',
      permanentAddress: e.permanentAddress ?? blankAddress(), currentAddress: e.currentAddress ?? blankAddress(), sameAddress: !e.currentAddress,
      departmentId: e.departmentId ?? '', designationId: e.designationId ?? '', grade: e.grade ?? '', gradeTouched: true, branchId: e.branchId ?? '', managerId: e.managerId ?? '', costCentreId: e.costCentreId ?? '', employmentType: e.employmentType, doj: e.doj, confirmationDate: e.confirmationDate ?? '',
      locationType: e.locationType, siteId: e.siteId ?? '', salaryPaymentMode: e.salaryPaymentMode, pan: e.statutory?.pan && !e.masked ? e.statutory.pan : '', aadhaar: '', uan: e.masked ? '' : e.statutory?.uan ?? '', esicIp: e.masked ? '' : e.statutory?.esicIp ?? '',
      pfApplicable: e.statutory?.pfApplicable ?? false, esiApplicable: e.statutory?.esiApplicable ?? false, ptState: e.statutory?.ptState ?? '', lwfState: e.statutory?.lwfState ?? '',
      contacts: e.contacts.length ? e.contacts.map((c) => ({ type: c.type, name: c.name, relation: c.relation, phone: c.phone ?? '', dob: c.dob ?? '', sharePct: c.sharePct ?? '' })) : [blankContact('EMERGENCY')],
      education: e.education.map((x) => ({ qualification: x.qualification, institute: x.institute ?? '', year: x.year ?? '', grade: x.grade ?? '' })), experience: e.experience.map((x) => ({ employer: x.employer, jobTitle: x.jobTitle, fromDate: x.fromDate, toDate: x.toDate ?? '', leavingReason: x.leavingReason ?? '' })),
      languages: e.languages.join(', '), skills: e.skills.join(', '),
    });
    setDocs(e.documents ?? []);
  }, [existing.data]);
  const set = (p) => setV((x) => ({ ...x, ...p }));
  const split = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
  const body = () => ({
    firstName: v.firstName.trim(), lastName: v.lastName.trim() || null, gender: v.gender, dob: v.dob, bloodGroup: v.bloodGroup || null, maritalStatus: v.maritalStatus || null, mobile: v.mobile.replace(/[\s-]/g, '').replace(/^(\+91|0)/, ''), email: v.email.trim() || null,
    permanentAddress: addressOrNull(v.permanentAddress), currentAddress: v.sameAddress ? null : addressOrNull(v.currentAddress),
    branchId: num(v.branchId), departmentId: num(v.departmentId), designationId: num(v.designationId), grade: v.grade.trim() || null, employmentType: v.employmentType, doj: v.doj, confirmationDate: v.confirmationDate || null, managerId: num(v.managerId), costCentreId: num(v.costCentreId),
    locationType: v.locationType, siteId: v.locationType === 'SITE' ? num(v.siteId) : null, projectId: null, salaryPaymentMode: v.salaryPaymentMode, languages: split(v.languages), skills: split(v.skills),
    contacts: contactsOut(v.contacts), education: v.education.filter((x) => x.qualification.trim()).map((x) => ({ qualification: x.qualification.trim(), institute: x.institute?.trim() || null, year: num(x.year), grade: x.grade?.trim() || null })),
    experience: v.experience.filter((x) => x.employer.trim() && x.fromDate).map((x) => ({ employer: x.employer.trim(), jobTitle: x.jobTitle.trim() || 'Not stated', fromDate: x.fromDate, toDate: x.toDate || null, leavingReason: x.leavingReason?.trim() || null })),
    statutory: { pan: v.pan.trim().toUpperCase() || null, aadhaar: v.aadhaar.replace(/\s/g, '') || null, uan: v.uan.trim() || null, esicIp: v.esicIp.trim() || null, pfApplicable: v.pfApplicable, esiApplicable: v.esiApplicable, ptState: v.ptState.trim().toUpperCase() || null, lwfState: v.lwfState.trim().toUpperCase() || null },
    bank: v.accountNo.trim() ? { accountNo: v.accountNo.replace(/\s/g, ''), ifsc: v.ifsc.trim().toUpperCase(), accountName: v.accountName.trim() } : null,
  });
  // the duplicate check as the identity is typed (FR-09)
  useEffect(() => {
    if (!v.firstName && !v.pan && !v.mobile) return undefined;
    const t = setTimeout(async () => { try { const b = body(); const c = await employees.check({ ...b, employeeId: editId ?? undefined }); setDups(c.duplicates); } catch { setDups([]); } }, 600);
    return () => clearTimeout(t);
  }, [v.firstName, v.lastName, v.dob, v.mobile, v.pan, v.aadhaar]);
  if (editId && existing.isPending) return <Skeleton label={tt('newEmployee.loadingTheEmployee')} rows={4} />;
  if (editId && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  const fe = (k) => error?.fields?.[k];
  const labels = { firstName: tt('newEmployee.firstNameRequired'), gender: tt('newEmployee.genderRequired'), dob: tt('newEmployee.dateOfBirthRequired'), mobile: tt('newEmployee.mobileRequired'), email: tt('newEmployee.eMail'), departmentId: tt('newEmployee.department'), designationId: tt('newEmployee.designation'), siteId: tt('newEmployee.site'), doj: tt('newEmployee.dateOfJoiningRequired'), employmentType: tt('newEmployee.employmentTypeRequired'), 'statutory.pan': tt('newEmployee.panRequired'), 'statutory.aadhaar': tt('newEmployee.aadhaar'), 'bank.accountNo': tt('newEmployee.bankAccountNumber'), 'bank.ifsc': tt('newEmployee.ifsc'), 'bank.accountName': tt('newEmployee.nameOnTheAccount') };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'ne-title', labels[k] ?? k, m === 'required' ? tt('newEmployee.check.required') : m]);
  const typed = !editId && !saved && !same({ ...v }, blank());
  /** A field the summary names is on another step: the summary's link opens that step first. */
  const stepOfError = Object.keys(error?.fields ?? {}).map((k) => STEP_OF[k.split('.')[0]]).find((x) => x !== undefined);
  const next = () => {
    setError(null);
    const f = {};
    if (step === 0) { if (!v.firstName.trim()) f.firstName = 'required'; if (!v.gender) f.gender = 'required'; if (!v.dob) f.dob = 'required'; if (!v.mobile.trim()) f.mobile = 'required'; }
    if (step === 1) { if (!v.departmentId) f.departmentId = 'required'; if (!v.designationId) f.designationId = 'required'; if (!v.doj) f.doj = 'required'; if (v.locationType === 'SITE' && !v.siteId) f.siteId = 'required'; }
    if (step === 2 && !v.pan.trim()) f.pan = 'required';
    if (Object.keys(f).length) { setError({ form: tt('newEmployee.fillRequired'), fields: f }); return; }
    setStep(step + 1);
  };
  const save = async (andContinue) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const out = saved ? await employees.update(saved.id, { ...body(), version: existing.data?.rowVersion ?? saved.rowVersion, acknowledgeDuplicates: ack }) : await employees.create({ ...body(), acknowledgeDuplicates: ack, submit: false });
      setSaved({ id: out.id, rowVersion: out.rowVersion, code: out.code });
      forgetDraft();
      if (andContinue) setStep(5);
    } catch (e) { const info = e.code?.startsWith('DUPLICATE') ? { ...errorInfo(e), form: e.message } : errorInfo(e); setError(info); const back = Object.keys(info.fields ?? {}).map((k) => STEP_OF[k.split('.')[0]]).find((x) => x !== undefined); if (back !== undefined) setStep(back); } finally { setBusy(false); }
  };
  const send = async () => {
    setBusy(true); setError(null);
    try { const out = await employees.submit(saved.id); navigateTo(`/hr/employees/employee?id=${saved.id}&sent=${out.status === 'SUBMITTED' ? 1 : 0}`, { force: true }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const addDoc = async () => {
    setError(null);
    try { setDocs(await employees.addDocument(saved.id, { docType: doc.docType, docNo: doc.docNo || null, validFrom: doc.validFrom || null, validUntil: doc.validUntil || null })); setDoc({ docType: 'ID_PROOF', docNo: '', validFrom: '', validUntil: '' }); } catch (e) { setError(errorInfo(e)); }
  };
  const blocked = dups.some((d) => d.block);
  return (
    <section aria-labelledby="ne-title" data-testid="new-employee" className="hr-cls hr-workspace">
      <PageHeader id="ne-title" title={saved?.code ? tt('newEmployee.savedTitle', { code: saved.code }) : tt('newEmployee.newEmployee')} />
      <ol className="wizard-steps" aria-label={tt('newEmployee.steps')}>{STEPS.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined} className={i === step ? 'is-current' : i < step ? 'is-done' : ''}><button type="button" className="btn btn-small" onClick={() => setStep(i)} disabled={i > step || (i === 5 && !saved)}><Truncate text={`${i + 1}. ${tt(s)}`} /></button></li>)}</ol>
      {dups.length > 0 && <div className="mdm-check" role="status" data-testid="ne-duplicates"><p><strong>{blocked ? tt('newEmployee.alreadyEmployed') : tt('newEmployee.thisLooksLike')}</strong></p><ul>{dups.map((d) => <li key={`${d.id}${d.rule}`} className={d.block ? 'field-error' : ''}><a href={`/hr/employees/employee?id=${d.id}`} target="_blank" rel="noreferrer">{d.code} {d.name}</a>: {d.rule}{d.rehire ? " " + tt('newEmployee.hasLeftARehire') : ''}</li>)}</ul></div>}
      {kept && <div className="mdm-banner" role="status" data-testid="ne-kept"><p>{tt('newEmployee.keptHere', { name: `${kept.firstName} ${kept.lastName}`.trim() || tt('newEmployee.noNameYet') })}</p><div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => { setV(kept); setKept(null); }} data-testid="ne-resume"><Truncate text={tt('newEmployee.resume')} /></button><button type="button" className="btn" onClick={() => { forgetDraft(); setKept(null); }} data-testid="ne-fresh"><Truncate text={tt('newEmployee.startAgain')} /></button></div></div>}
      <div data-testid="ne-error">{error?.form && stepOfError !== undefined && stepOfError !== step && <p className="small"><button type="button" className="btn btn-small" onClick={() => setStep(stepOfError)} data-testid="ne-error-step"><Truncate text={tt('newEmployee.goToStep', { step: tt(STEPS[stepOfError]) })} /></button></p>}<FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={tt('newEmployee.correlationId')} testid="ne-summary" /></div>
      {step === 0 && (
        <fieldset className="mdm-fields"><legend>{tt('newEmployee.personalDetails')}</legend>
          <Field label={tt('newEmployee.firstNameRequired')} name="firstName" error={error}><input value={v.firstName} maxLength={60} onChange={(e) => set({ firstName: e.target.value })} aria-invalid={Boolean(fe('firstName'))} id="ne-f-firstName" data-testid="ne-first" autoComplete="given-name" /></Field>
          <Field label={tt('newEmployee.lastName')} name="lastName" error={error}><input value={v.lastName} maxLength={60} onChange={(e) => set({ lastName: e.target.value })} data-testid="ne-last" autoComplete="family-name" /></Field>
          <Field label={tt('newEmployee.genderRequired')} name="gender" error={error}><select value={v.gender} onChange={(e) => set({ gender: e.target.value })} id="ne-f-gender" data-testid="ne-gender"><option value="">{tt('newEmployee.choose')}</option>{GENDERS.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
          <Field label={tt('newEmployee.dateOfBirthRequired')} name="dob" error={error}><input type="date" value={v.dob} onChange={(e) => set({ dob: e.target.value })} id="ne-f-dob" data-testid="ne-dob" /></Field>
          <Field label={tt('newEmployee.bloodGroup')} name="bloodGroup" error={error}><select value={v.bloodGroup} onChange={(e) => set({ bloodGroup: e.target.value })}><option value="">{tt('newEmployee.notStated')}</option>{BLOOD_GROUPS.map((b) => <option key={b} value={b}>{b}</option>)}</select></Field>
          <Field label={tt('newEmployee.maritalStatus')} name="maritalStatus" error={error}><select value={v.maritalStatus} onChange={(e) => set({ maritalStatus: e.target.value })}><option value="">{tt('newEmployee.notStated')}</option>{MARITAL.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
          <Field label={tt('newEmployee.mobileRequired')} name="mobile" error={error} hint={translate('hr', 'people.tenDigits')}><input inputMode="tel" value={v.mobile} maxLength={16} onChange={(e) => set({ mobile: e.target.value })} id="ne-f-mobile" data-testid="ne-mobile" autoComplete="tel" /></Field>
          <Field label={tt('newEmployee.eMail')} name="email" error={error}><input type="email" value={v.email} maxLength={160} onChange={(e) => set({ email: e.target.value })} id="ne-f-email" data-testid="ne-email" autoComplete="email" /></Field>
          <AddressFields legend={translate('hr', 'people.permanentAddress')} prefix="permanentAddress" value={v.permanentAddress} onChange={(a) => set({ permanentAddress: a })} error={error} testId="ne-permanent" />
          <label className="check"><input type="checkbox" checked={v.sameAddress} onChange={(e) => set({ sameAddress: e.target.checked })} />{' '}{tt('newEmployee.theCurrentAddressIs')}</label>
          {!v.sameAddress && <AddressFields legend={translate('hr', 'people.currentAddress')} prefix="currentAddress" value={v.currentAddress} onChange={(a) => set({ currentAddress: a })} error={error} testId="ne-current" />}
        </fieldset>
      )}
      {step === 1 && (
        <fieldset><legend>{tt('newEmployee.employment')}</legend>
          <EmploymentFields v={v} set={set} error={error} />
          <div className="mdm-fields">
            <Field label={tt('newEmployee.employmentTypeRequired')} name="employmentType" error={error}><select value={v.employmentType} onChange={(e) => set({ employmentType: e.target.value })} id="ne-f-type" data-testid="ne-type">{EMPLOYMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
            <Field label={tt('newEmployee.dateOfJoiningRequired')} name="doj" error={error}><input type="date" value={v.doj} onChange={(e) => set({ doj: e.target.value })} id="ne-f-doj" data-testid="ne-doj" /></Field>
            <Field label={tt('newEmployee.confirmationDate')} name="confirmationDate" error={error}><input type="date" value={v.confirmationDate} onChange={(e) => set({ confirmationDate: e.target.value })} /></Field>
            <Field label={tt('newEmployee.salaryPayment')} name="salaryPaymentMode" error={error}><select value={v.salaryPaymentMode} onChange={(e) => set({ salaryPaymentMode: e.target.value })}>{PAYMENT_MODES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
          </div>
        </fieldset>
      )}
      {step === 2 && (
        <fieldset className="mdm-fields"><legend>{tt('newEmployee.statutoryAndBankRestricted')}</legend>
          <Field label={tt('newEmployee.panRequired')} name="statutory.pan" error={error} hint={translate('hr', 'people.fiveLettersFourDigitsALetter')}><input value={v.pan} maxLength={10} onChange={(e) => set({ pan: e.target.value.toUpperCase() })} autoComplete="off" id="ne-f-pan" data-testid="ne-pan" /></Field>
          <Field label={tt('newEmployee.aadhaar')} name="statutory.aadhaar" error={error} hint={translate('hr', 'people.onlyTheLastFourDigitsAre')}><input inputMode="numeric" value={v.aadhaar} maxLength={12} onChange={(e) => set({ aadhaar: e.target.value })} autoComplete="off" id="ne-f-aadhaar" data-testid="ne-aadhaar" /></Field>
          <Field label={tt('newEmployee.uan')} name="statutory.uan" error={error}><input inputMode="numeric" value={v.uan} maxLength={12} onChange={(e) => set({ uan: e.target.value })} /></Field>
          <Field label={tt('newEmployee.esicInsuranceNumber')} name="statutory.esicIp" error={error}><input inputMode="numeric" value={v.esicIp} maxLength={17} onChange={(e) => set({ esicIp: e.target.value })} /></Field>
          <label className="check"><input type="checkbox" checked={v.pfApplicable} onChange={(e) => set({ pfApplicable: e.target.checked })} />{' '}{tt('newEmployee.pfApplicable')}</label>
          <label className="check"><input type="checkbox" checked={v.esiApplicable} onChange={(e) => set({ esiApplicable: e.target.checked })} />{' '}{tt('newEmployee.esiApplicable')}</label>
          <Field label={tt('newEmployee.professionalTaxState')} name="statutory.ptState" error={error} hint={translate('hr', 'people.forExampleMh')}><input value={v.ptState} maxLength={3} onChange={(e) => set({ ptState: e.target.value.toUpperCase() })} /></Field>
          <Field label={tt('newEmployee.labourWelfareFundState')} name="statutory.lwfState" error={error}><input value={v.lwfState} maxLength={3} onChange={(e) => set({ lwfState: e.target.value.toUpperCase() })} /></Field>
          {v.salaryPaymentMode === 'BANK_TRANSFER' && <>
            <Field label={tt('newEmployee.bankAccountNumber')} name="bank.accountNo" error={error}><input inputMode="numeric" value={v.accountNo} autoComplete="off" onChange={(e) => set({ accountNo: e.target.value })} id="ne-f-acct" data-testid="ne-acct" /></Field>
            <Field label={tt('newEmployee.ifsc')} name="bank.ifsc" error={error} hint={translate('hr', 'people.fourLettersAZeroAndSix')}><input value={v.ifsc} maxLength={11} onChange={(e) => set({ ifsc: e.target.value.toUpperCase() })} id="ne-f-ifsc" data-testid="ne-ifsc" /></Field>
            <Field label={tt('newEmployee.nameOnTheAccount')} name="bank.accountName" error={error}><input value={v.accountName} onChange={(e) => set({ accountName: e.target.value })} id="ne-f-acct-name" data-testid="ne-acct-name" /></Field></>}
        </fieldset>
      )}
      {step === 3 && (
        <div>
          <ContactsEditor value={v.contacts} onChange={(c) => set({ contacts: c })} error={error} />
          <fieldset><legend>{tt('newEmployee.education')}</legend>
            {v.education.map((x, i) => <div key={i} className="mdm-fields mdm-card"><Field label={tt('newEmployee.qualification')} name={`education.${i}.qualification`} error={error}><input value={x.qualification} onChange={(e) => set({ education: v.education.map((y, j) => (j === i ? { ...y, qualification: e.target.value } : y)) })} /></Field>
              <Field label={tt('newEmployee.institute')} name={`education.${i}.institute`} error={error}><input value={x.institute} onChange={(e) => set({ education: v.education.map((y, j) => (j === i ? { ...y, institute: e.target.value } : y)) })} /></Field>
              <Field label={tt('newEmployee.year')} name={`education.${i}.year`} error={error}><input inputMode="numeric" value={x.year} maxLength={4} onChange={(e) => set({ education: v.education.map((y, j) => (j === i ? { ...y, year: e.target.value } : y)) })} /></Field>
              <button type="button" className="btn btn-small" onClick={() => set({ education: v.education.filter((_, j) => j !== i) })}><Truncate text={tt('newEmployee.remove')} /></button></div>)}
            <button type="button" className="btn btn-small" onClick={() => set({ education: [...v.education, { qualification: '', institute: '', year: '', grade: '' }] })} data-testid="add-education"><Truncate text={tt('newEmployee.addAQualification')} /></button>
          </fieldset>
          <fieldset><legend>{tt('newEmployee.previousExperience')}</legend>
            {v.experience.map((x, i) => <div key={i} className="mdm-fields mdm-card"><Field label={tt('newEmployee.employer')} name={`experience.${i}.employer`} error={error}><input value={x.employer} onChange={(e) => set({ experience: v.experience.map((y, j) => (j === i ? { ...y, employer: e.target.value } : y)) })} /></Field>
              <Field label={tt('newEmployee.jobTitle')} name={`experience.${i}.jobTitle`} error={error}><input value={x.jobTitle} onChange={(e) => set({ experience: v.experience.map((y, j) => (j === i ? { ...y, jobTitle: e.target.value } : y)) })} /></Field>
              <Field label={tt('newEmployee.from')} name={`experience.${i}.fromDate`} error={error}><input type="date" value={x.fromDate} onChange={(e) => set({ experience: v.experience.map((y, j) => (j === i ? { ...y, fromDate: e.target.value } : y)) })} /></Field>
              <Field label={tt('newEmployee.to')} name={`experience.${i}.toDate`} error={error}><input type="date" value={x.toDate} onChange={(e) => set({ experience: v.experience.map((y, j) => (j === i ? { ...y, toDate: e.target.value } : y)) })} /></Field>
              <button type="button" className="btn btn-small" onClick={() => set({ experience: v.experience.filter((_, j) => j !== i) })}><Truncate text={tt('newEmployee.remove')} /></button></div>)}
            <button type="button" className="btn btn-small" onClick={() => set({ experience: [...v.experience, { employer: '', jobTitle: '', fromDate: '', toDate: '', leavingReason: '' }] })} data-testid="add-experience"><Truncate text={tt('newEmployee.addAJob')} /></button>
          </fieldset>
          <div className="mdm-fields">
            <Field label={tt('newEmployee.languagesCommaSeparated')} name="languages" error={error}><input value={v.languages} onChange={(e) => set({ languages: e.target.value })} /></Field>
            <Field label={tt('newEmployee.skillsCommaSeparated')} name="skills" error={error} hint={translate('hr', 'people.detailedSkillsAndCertificatesAreKept')}><input value={v.skills} onChange={(e) => set({ skills: e.target.value })} /></Field>
          </div>
        </div>
      )}
      {step === 4 && (
        <div data-testid="ne-review">
          <dl className="kv-list">{[[translate('hr', 'people.name'), `${v.firstName} ${v.lastName}`.trim()], [translate('hr', 'people.gender'), optionLabel(GENDERS.find(([k]) => k === v.gender)?.[1])], [translate('hr', 'people.birthDate'), v.dob], [translate('hr', 'people.mobile'), v.mobile], [translate('hr', 'candidatePipeline.eMail'), v.email], [translate('hr', 'people.type'), optionLabel(EMPLOYMENT_TYPES.find(([k]) => k === v.employmentType)?.[1])], [translate('hr', 'offerBuilder.dateOfJoining'), v.doj], [translate('hr', 'hrOverview.workLocation'), v.locationType === 'SITE' ? translate('hr', 'newDeployment.site') : translate('hr', 'hrOverview.headOffice')], [translate('hr', 'offerBuilder.grade'), v.grade], ['PAN', v.pan ? `••••••${v.pan.slice(-4)}` : ''], [translate('hr', 'people.bankAccount'), v.accountNo ? `••••••${v.accountNo.slice(-4)} · ${v.ifsc}` : 'none'], [translate('hr', 'people.emergencyContacts'), String(v.contacts.filter((c) => c.type === 'EMERGENCY' && c.name).length)], [translate('hr', 'people.nominees'), String(v.contacts.filter((c) => c.type === 'NOMINEE' && c.name).length)]].map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x || '—'}</dd></div>)}</dl>
          {!blocked && dups.length > 0 && <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="ne-ack" />{' '}{tt('newEmployee.iCheckedThisIs')}</label>}
          <p className="muted small">{tt('newEmployee.savingKeepsADraft')}</p>
        </div>
      )}
      {step === 5 && saved && (
        <div data-testid="ne-documents">
          <h2>{tt('newEmployee.documents')}</h2>
          <p className="muted">{tt('newEmployee.uploadTheScannedDocuments')}{' '}{saved.code ?? tt('newEmployee.theEmployee')}{tt('newEmployee.thenRecordEachOne')}</p>
          <AttachmentList entity="hr_employee" entityId={saved.id} canEdit />
          <FileUploader entity="hr_employee" entityId={saved.id} />
          <form className="mdm-panel mdm-fields" onSubmit={(e) => { e.preventDefault(); addDoc(); }}>
            <Field label={tt('newEmployee.document')} name="docType" error={error}><select value={doc.docType} onChange={(e) => setDoc({ ...doc, docType: e.target.value })} data-testid="ne-doc-type">{DOC_TYPES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
            <Field label={tt('newEmployee.number')} name="docNo" error={error}><input value={doc.docNo} onChange={(e) => setDoc({ ...doc, docNo: e.target.value })} /></Field>
            <Field label={tt('newEmployee.validFrom')} name="validFrom" error={error}><input type="date" value={doc.validFrom} onChange={(e) => setDoc({ ...doc, validFrom: e.target.value })} /></Field>
            <Field label={tt('newEmployee.validUntil')} name="validUntil" error={error}><input type="date" value={doc.validUntil} onChange={(e) => setDoc({ ...doc, validUntil: e.target.value })} data-testid="ne-doc-until" /></Field>
            <button type="submit" className="btn" data-testid="ne-doc-add"><Truncate text={tt('newEmployee.recordTheDocument')} /></button>
          </form>
          {docs.length > 0 && <ul className="mdm-list" data-testid="ne-doc-list">{docs.map((d) => <li key={d.id}>{d.typeLabel}{d.number ? ` ${d.number}` : ''}{d.validUntil ? tt('newEmployee.validThrough', { date: d.validUntil }) : ''}</li>)}</ul>}
        </div>
      )}
      <ActionBar>
        <button type="button" className="btn" onClick={() => { if (!typed || window.confirm(tt('newEmployee.leaveTyped'))) navigateTo(editId ? `/hr/employees/employee?id=${editId}` : '/hr/employees'); }} data-testid="ne-cancel"><Truncate text={tt('newEmployee.cancel')} /></button>
        {step > 0 && <button type="button" className="btn" onClick={() => setStep(step - 1)}><Truncate text={tt('newEmployee.back')} /></button>}
        {step < 4 && <button type="button" className="btn btn-primary" onClick={next} data-testid="ne-next"><Truncate text={tt('newEmployee.next')} /></button>}
        {step === 4 && <><button type="button" className="btn" disabled={busy || blocked} aria-busy={busy} onClick={() => save(false)} data-testid="ne-save"><Truncate text={tt('newEmployee.saveDraft')} /></button><button type="button" className="btn btn-primary" disabled={busy || blocked} aria-busy={busy} onClick={() => save(true)} data-testid="ne-save-docs"><Truncate text={busy ? tt('newEmployee.saving') : tt('newEmployee.saveAndAddDocuments')} /></button></>}
        {step === 5 && <><button type="button" className="btn" onClick={() => navigateTo(`/hr/employees/employee?id=${saved.id}`)} data-testid="ne-later"><Truncate text={tt('newEmployee.finishLater')} /></button><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={send} data-testid="ne-send"><Truncate text={busy ? tt('newEmployee.sending') : tt('newEmployee.sendForApproval')} /></button></>}
      </ActionBar>
    </section>
  );
}
