import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { isValidId } from '../../../shared/forms/indian-ids.js';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CONSTITUTIONS, PARTNER_ROLES, keyMaker, mdm, partners } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './PartnerRegistrationPage.css';

// Partner Registration (Administration, part 06.04): a wizard. 1 Identity and roles (legal and trade name, constitution, PAN, MSME, CIN), with the partners that look like it found as it is typed (FR-07);
// 2 GST registrations per state and addresses; 3 contacts (a bank change is later confirmed with them); 4 bank account (IFSC checked, the bank found in the 06.02 list) and TDS; 5 review. "Save as prospect"
// keeps it to finish later; "Send for approval" goes to the steward of its roles and then the accounts manager. A prospect opened with ?id= is edited and sent from here.
// P171: each step is checked on the page as the server would (PAN, GSTIN with its state and the PAN inside, Udyam, CIN, PIN, mobile, e-mail, account and IFSC) with an error summary that links to the
// field; the server's own refusal is mapped to the same summary and the step that holds the field; entries are kept on any error; the step is in the address; unsaved entries of a new partner are kept
// in this browser only once something is typed, and offered back (Resume / Start again) instead of being filled in silently; Cancel asks in the page; a save is sent with one key per body, so a lost answer
// sent again registers the partner once; someone else's change to a prospect is said; 44 px targets.
const STEP_KEYS = ['identity', 'gst', 'contacts', 'bank', 'review'];
const DRAFT = 'erp.mdm.partner-draft';
const blank = () => ({ legalName: '', tradeName: '', constitution: '', pan: '', msmeNo: '', msmeCategory: '', cin: '', roles: [], categories: '', regions: '', gstins: [], addresses: [{ addressType: 'REGISTERED', address: '', city: '', stateCode: '', pin: '' }], contacts: [{ name: '', designation: '', email: '', mobile: '', isPrimary: true }], bank: { accountNo: '', ifsc: '', accountName: '' }, tds: [] });
const UDYAM = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
const CIN = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The step of the address (0 to 4). */
export const stepOf = (search) => { const n = STEP_KEYS.indexOf(new URLSearchParams(search).get('step') ?? ''); return n < 0 ? 0 : n; };
/** True while nothing has been typed: an untouched form is not kept. */
export const untouched = (v) => JSON.stringify(v) === JSON.stringify(blank());
/** The step that holds a field path (a server refusal opens the step of its first field). */
export const stepOfField = (path) => (/^(gstins|addresses)/.test(path) ? 1 : /^contacts/.test(path) ? 2 : /^(bank|tds)/.test(path) ? 3 : 0);
/** What is wrong with the entries of one step ({} when nothing). `t` gives the words. */
export function checkStep(step, v, t) {
  const e = {};
  if (step === 0) {
    if (!v.legalName.trim()) e.legalName = t('partnerRegistration.err.legalName');
    if (!v.constitution) e.constitution = t('partnerRegistration.err.constitution');
    if (!v.pan && v.constitution !== 'GOVERNMENT') e.pan = t('partnerRegistration.err.panRequired');
    // a PAN shown masked (an edit by someone who may not see it) is kept as it is
    else if (v.pan && !v.pan.includes('•') && !isValidId('pan', v.pan)) e.pan = t('partnerRegistration.err.pan');
    if (v.msmeNo && !UDYAM.test(v.msmeNo)) e.msmeNo = t('partnerRegistration.err.udyam');
    if (v.msmeNo && !v.msmeCategory) e.msmeCategory = t('partnerRegistration.err.msmeCategory');
    if (v.cin && !CIN.test(v.cin)) e.cin = t('partnerRegistration.err.cin');
    if (!v.roles.length) e.roles = t('partnerRegistration.err.roles');
    if (v.regions.split(',').map((x) => x.trim()).filter(Boolean).some((x) => !/^[A-Za-z]{2,3}$/.test(x))) e.regions = t('partnerRegistration.err.regions');
  }
  if (step === 1) {
    v.gstins.forEach((g, i) => {
      if (!g.gstin && !g.stateCode) return;
      if (!g.stateCode) e[`gstins.${i}.stateCode`] = t('partnerRegistration.err.state');
      if (!isValidId('gstin', g.gstin)) e[`gstins.${i}.gstin`] = t('partnerRegistration.err.gstin');
      else if (v.pan && !v.pan.includes('•') && g.gstin.slice(2, 12) !== v.pan) e[`gstins.${i}.gstin`] = t('partnerRegistration.err.gstinPan');
    });
    const seen = new Set();
    v.gstins.forEach((g, i) => { if (g.stateCode && seen.has(g.stateCode)) e[`gstins.${i}.stateCode`] = t('partnerRegistration.err.oneGstinPerState'); seen.add(g.stateCode); });
    const reg = v.addresses.findIndex((a) => a.addressType === 'REGISTERED');
    if (reg < 0) e['addresses.0.addressType'] = t('partnerRegistration.err.registered');
    else {
      if (!v.addresses[reg].address.trim()) e[`addresses.${reg}.address`] = t('partnerRegistration.err.address');
      if (!v.addresses[reg].stateCode) e[`addresses.${reg}.stateCode`] = t('partnerRegistration.err.state');
    }
    v.addresses.forEach((a, i) => { if (a.pin && !isValidId('pincode', a.pin)) e[`addresses.${i}.pin`] = t('partnerRegistration.err.pin'); if (i !== reg && a.address && !a.stateCode) e[`addresses.${i}.stateCode`] = t('partnerRegistration.err.state'); });
  }
  if (step === 2) {
    if (!v.contacts.some((c) => c.name.trim())) e['contacts.0.name'] = t('partnerRegistration.err.contact');
    v.contacts.forEach((c, i) => {
      if (c.mobile && !isValidId('mobile', c.mobile)) e[`contacts.${i}.mobile`] = t('partnerRegistration.err.mobile');
      if (c.email && !EMAIL.test(c.email)) e[`contacts.${i}.email`] = t('partnerRegistration.err.email');
      if ((c.mobile || c.email) && !c.name.trim()) e[`contacts.${i}.name`] = t('partnerRegistration.err.contactName');
    });
  }
  if (step === 3 && (v.bank.accountNo || v.bank.ifsc)) {
    if (!/^\d{9,18}$/.test(v.bank.accountNo)) e['bank.accountNo'] = t('partnerRegistration.err.account');
    if (!isValidId('ifsc', v.bank.ifsc)) e['bank.ifsc'] = t('partnerRegistration.err.ifsc');
    if (!v.bank.accountName.trim()) e['bank.accountName'] = t('partnerRegistration.err.accountName');
  }
  if (step === 3) v.tds.forEach((x, i) => { if (!x.section) e[`tds.${i}.section`] = t('partnerRegistration.err.section'); });
  return e;
}
const readKept = () => { try { const k = JSON.parse(localStorage.getItem(DRAFT) ?? 'null'); return k && !untouched(k) ? k : null; } catch { return null; } };
const forget = () => { try { localStorage.removeItem(DRAFT); } catch { /* storage off */ } };

export default function PartnerRegistrationPage() {
  const tt = useT('mdm');
  const editId = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(editId ? tt('partnerRegistration.partnerRegistrationEdit') : tt('partnerRegistration.partnerRegistration'));
  const states = useQuery({ queryKey: ['mdm', 'common', 'states', 'all'], queryFn: () => mdm.common('states', { limit: 100, offset: 0 }), retry: false, staleTime: 300_000 });
  const sections = useQuery({ queryKey: ['mdm', 'common', 'tds', 'all'], queryFn: () => mdm.common('tds-sections', { limit: 100, offset: 0 }), retry: false, staleTime: 300_000 });
  const existing = useQuery({ queryKey: ['mdm', 'partner', editId], queryFn: () => partners.get(editId), enabled: Boolean(editId), retry: false });
  const [step, setStep0] = useState(() => stepOf(window.location.search));
  const [v, setV] = useState(blank);
  const [kept, setKept] = useState(() => (editId ? null : readKept()));
  const [dups, setDups] = useState([]);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [conflict, setConflict] = useState(false);
  const keyOf = useRef(keyMaker()).current;
  const setStep = (n) => {
    setStep0(n);
    const p = new URLSearchParams(window.location.search);
    if (n) p.set('step', STEP_KEYS[n]); else p.delete('step');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`);
  };
  // a new partner's entries are kept in this browser once something is typed (and while a kept draft waits for an answer, it is not overwritten)
  useEffect(() => { if (editId || kept) return; try { if (untouched(v)) localStorage.removeItem(DRAFT); else localStorage.setItem(DRAFT, JSON.stringify(v)); } catch { /* storage off */ } }, [v, editId, kept]);
  useEffect(() => {
    const p = existing.data; if (!p) return;
    setV({ legalName: p.legalName, tradeName: p.tradeName ?? '', constitution: p.constitution, pan: p.pan ?? '', msmeNo: p.msmeNo ?? '', msmeCategory: p.msmeCategory ?? '', cin: p.cin ?? '', roles: p.roles, categories: p.categories.join(', '), regions: p.regions.join(', '),
      gstins: p.gstins.map((g) => ({ stateCode: g.stateCode, gstin: g.gstin })), addresses: p.addresses.map((a) => ({ addressType: a.type, address: a.address, city: a.city ?? '', stateCode: a.stateCode, pin: a.pin ?? '' })), contacts: p.contacts.map((c) => ({ name: c.name, designation: c.designation ?? '', email: c.email ?? '', mobile: c.mobile ?? '', isPrimary: c.isPrimary })),
      bank: { accountNo: '', ifsc: '', accountName: '' }, tds: p.tds.map((t) => ({ section: t.section, ldcNo: t.ldcNo ?? '', ldcRate: t.ldcRate ?? '', ldcLimit: t.ldcLimit ?? '', validFrom: t.validFrom ?? '', validUntil: t.validUntil ?? '' })) });
  }, [existing.data]);
  const body = () => ({
    legalName: v.legalName.trim(), tradeName: v.tradeName.trim() || null, constitution: v.constitution, pan: v.pan || null, msmeNo: v.msmeNo || null, msmeCategory: v.msmeCategory || null, cin: v.cin || null, roles: v.roles,
    categories: v.categories.split(',').map((x) => x.trim()).filter(Boolean), regions: v.regions.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean),
    gstins: v.gstins.filter((g) => g.gstin), addresses: v.addresses.filter((a) => a.address).map((a) => ({ ...a, city: a.city || null, pin: a.pin || null })), contacts: v.contacts.filter((c) => c.name).map((c) => ({ ...c, designation: c.designation || null, email: c.email || null, mobile: c.mobile || null })),
    bank: v.bank.accountNo ? v.bank : null, tds: v.tds.filter((t) => t.section).map((t) => ({ section: t.section, ldcNo: t.ldcNo || null, ldcRate: t.ldcRate || null, ldcLimit: t.ldcLimit || null, validFrom: t.validFrom || null, validUntil: t.validUntil || null })),
  });
  // the duplicate check as the identity is typed
  useEffect(() => { if (!v.legalName && !v.pan) return undefined; const t = setTimeout(async () => { try { const c = await partners.check({ legalName: v.legalName, pan: v.pan || null, roles: v.roles, constitution: v.constitution || 'OTHER', gstins: v.gstins.filter((g) => g.gstin), contacts: v.contacts.filter((c) => c.mobile).map((c) => ({ name: c.name || 'x x', mobile: c.mobile })), ...(v.bank.accountNo ? { bank: v.bank } : {}), ...(editId ? { partnerId: editId } : {}) }); setDups(c.duplicates); } catch { /* checked again on save */ } }, 400); return () => clearTimeout(t); }, [v.legalName, v.pan, v.gstins, v.contacts, v.bank, v.roles, v.constitution, editId]);
  if (editId && existing.isPending) return <Skeleton label={tt('partnerRegistration.loadingThePartner')} rows={4} />;
  if (editId && existing.error?.status === 403) return <NoPermission what={tt('partnerRegistration.what')} permission="mdm.partner.edit" />;
  if (editId && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  const set = (p) => setV((cur) => ({ ...cur, ...p }));
  const setIn = (list, i, p) => set({ [list]: v[list].map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const fields = error?.fields ?? {};
  const bad = (k) => (fields[k] ? { 'aria-invalid': true } : {});
  const fieldError = { fields };
  const STEPS = STEP_KEYS.map((k) => tt(`partnerRegistration.step.${k}`));
  const labels = { legalName: tt('partnerRegistration.legalNameRequired'), constitution: tt('partnerRegistration.constitutionRequired'), pan: tt('partnerRegistration.panRequiredUnlessA'), msmeNo: tt('partnerRegistration.udyamNumber'), msmeCategory: tt('partnerRegistration.msmeCategory'), cin: tt('partnerRegistration.cin'), roles: tt('partnerRegistration.rolesRequired'), regions: tt('partnerRegistration.regionsServedStateCodes'), stateCode: tt('partnerRegistration.state'), gstin: tt('partnerRegistration.gstin'), address: tt('partnerRegistration.address'), addressType: tt('partnerRegistration.kind'), pin: tt('partnerRegistration.pinCode'), name: tt('partnerRegistration.name'), mobile: tt('partnerRegistration.mobile'), email: tt('partnerRegistration.eMail'), accountNo: tt('partnerRegistration.accountNumber'), ifsc: tt('partnerRegistration.ifsc'), accountName: tt('partnerRegistration.nameOnTheAccount'), section: tt('partnerRegistration.tdsSection') };
  const labelOf = (path) => { const m = /^(\w+)\.(\d+)\.(\w+)$/.exec(path); if (m) return tt('partnerRegistration.rowField', { what: tt(`partnerRegistration.list.${m[1]}`), n: Number(m[2]) + 1, field: labels[m[3]] ?? m[3] }); const b = /^bank\.(\w+)$/.exec(path); return labels[b ? b[1] : path] ?? path; };
  const show = (found, form) => { setError({ form, fields: found }); const first = Object.keys(found)[0]; setTimeout(() => document.getElementById(`f-${first.replace(/[^A-Za-z0-9_-]+/g, '-')}`)?.focus(), 0); };
  const next = () => {
    setError(null);
    const found = checkStep(step, v, tt);
    if (Object.keys(found).length) { show(found, tt('partnerRegistration.correct')); return; }
    setStep(step + 1);
  };
  const save = async (submit) => {
    // every step again before anything is sent: a step reached by its button may not have been checked
    for (let s = 0; s < 4; s += 1) { const found = checkStep(s, v, tt); if (Object.keys(found).length) { setStep(s); show(found, tt('partnerRegistration.correct')); return; } }
    setBusy(true); setError(null); setConflict(false);
    const b = editId ? { ...body(), version: existing.data.rowVersion } : { ...body(), acknowledgeDuplicates: ack, submit };
    try {
      const key = keyOf(JSON.stringify([editId, submit, b]));
      const out = editId ? await partners.update(editId, b, key) : await partners.create(b, key);
      if (editId && submit && existing.data.status === 'PROSPECT') await partners.submit(editId, undefined, keyOf(JSON.stringify(['submit', editId])));
      forget();
      navigateTo(`/admin/partners/partner?id=${out.id}${submit ? '&sent=1' : '&saved=1'}`, { force: true });
    } catch (e) {
      if (!e.status) { setError({ form: tt('partnerRegistration.notSent') }); return; }
      if (e.status === 409 && e.code === 'VERSION_CONFLICT') { setConflict(true); setError({ form: tt('partnerRegistration.conflict') }); return; }
      const info = errorInfo(e);
      const f = info.fields ?? {};
      if (Object.keys(f).length) setStep(Math.min(...Object.keys(f).map(stepOfField)));
      setError({ ...info, form: e.code?.startsWith('DUPLICATE') ? e.message : info.form });
    } finally { setBusy(false); }
  };
  const stateOpts = (states.data?.rows ?? []).map((s) => <option key={s.id} value={s.code}>{s.name} ({s.gstCode})</option>);
  const input = (path, props) => ({ id: `f-${path.replace(/[^A-Za-z0-9_-]+/g, '-')}`, ...bad(path), ...props });
  return (
    <section aria-labelledby="pr-title" data-testid="partner-registration" className="pr-page">
      <PageHeader id="pr-title" title={editId ? tt('partnerRegistration.titleEdit', { code: existing.data?.code ?? '' }) : tt('partnerRegistration.partnerRegistration')} />
      {kept && <div className="mdm-banner" role="status" data-testid="pr-kept"><p>{tt('partnerRegistration.keptHere', { name: kept.legalName || tt('partnerRegistration.noNameYet') })}</p><div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => { setV({ ...blank(), ...kept }); setKept(null); }} data-testid="pr-resume">{tt('partnerRegistration.resume')}</button><button type="button" className="btn" onClick={() => { forget(); setKept(null); }} data-testid="pr-fresh">{tt('partnerRegistration.startAgain')}</button></div></div>}
      <ol className="wizard-steps" aria-label={tt('partnerRegistration.steps')}>{STEPS.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined} className={i === step ? 'is-current' : i < step ? 'is-done' : ''}><button type="button" className="btn btn-small" onClick={() => { setError(null); setStep(i); }} disabled={i > step} data-testid={`pr-step-${STEP_KEYS[i]}`}>{i + 1}. {s}</button></li>)}</ol>
      {dups.length > 0 && <div className="mdm-check" role="status" data-testid="pr-duplicates"><p><strong>{dups.some((d) => d.block) ? tt('partnerRegistration.alreadyRegistered') : tt('partnerRegistration.thisLooksLike')}</strong></p><ul>{dups.map((d) => <li key={`${d.id}${d.rule}`} className={d.block ? 'field-error' : ''}><a href={`/admin/partners/partner?id=${d.id}`} onClick={(e) => { e.preventDefault(); navigateTo(`/admin/partners/partner?id=${d.id}`); }}>{d.code} {d.name}</a> · {d.rule}</li>)}</ul></div>}
      <div data-testid="pr-error"><ErrorSummary formError={error ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} /></div>
      {conflict && <p><button type="button" className="btn" onClick={() => { setConflict(false); setError(null); existing.refetch(); }} data-testid="pr-theirs">{tt('partnerRegistration.loadTheirs')}</button></p>}
      {step === 0 && (
        <fieldset className="mdm-fields"><legend>{tt('partnerRegistration.identityAndRoles')}</legend>
          <Field label={tt('partnerRegistration.legalNameRequired')} name="legalName" error={fieldError}><input {...input('legalName')} value={v.legalName} maxLength={160} onChange={(e) => set({ legalName: e.target.value })} data-testid="pr-legal" /></Field>
          <Field label={tt('partnerRegistration.tradeName')} name="tradeName" error={fieldError}><input {...input('tradeName')} value={v.tradeName} maxLength={160} onChange={(e) => set({ tradeName: e.target.value })} /></Field>
          <Field label={tt('partnerRegistration.constitutionRequired')} name="constitution" error={fieldError}><select {...input('constitution')} value={v.constitution} onChange={(e) => set({ constitution: e.target.value })} data-testid="pr-constitution"><option value="">{tt('partnerRegistration.choose')}</option>{CONSTITUTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={tt('partnerRegistration.panRequiredUnlessA')} name="pan" error={fieldError} hint={tt('partnerRegistration.hint.pan')}><input {...input('pan')} value={v.pan} maxLength={10} onChange={(e) => set({ pan: e.target.value.toUpperCase().trim() })} autoComplete="off" data-testid="pr-pan" /></Field>
          <Field label={tt('partnerRegistration.udyamNumber')} name="msmeNo" error={fieldError} hint="UDYAM-MH-26-0012345"><input {...input('msmeNo')} value={v.msmeNo} maxLength={19} onChange={(e) => set({ msmeNo: e.target.value.toUpperCase() })} data-testid="pr-udyam" /></Field>
          <Field label={tt('partnerRegistration.msmeCategory')} name="msmeCategory" error={fieldError}><select {...input('msmeCategory')} value={v.msmeCategory} onChange={(e) => set({ msmeCategory: e.target.value })}><option value="">{tt('partnerRegistration.notMsme')}</option><option value="MICRO">{tt('partnerRegistration.micro')}</option><option value="SMALL">{tt('partnerRegistration.small')}</option><option value="MEDIUM">{tt('partnerRegistration.medium')}</option></select></Field>
          {['PRIVATE_LIMITED', 'PUBLIC_LIMITED'].includes(v.constitution) && <Field label={tt('partnerRegistration.cin')} name="cin" error={fieldError} hint="U45200MH2010PTC123456"><input {...input('cin')} value={v.cin} maxLength={21} onChange={(e) => set({ cin: e.target.value.toUpperCase() })} /></Field>}
          <fieldset data-field="roles"><legend>{tt('partnerRegistration.rolesRequired')}</legend><div className="actions-row">{PARTNER_ROLES.map(([k, l], i) => <label key={k} className="check"><input type="checkbox" {...(i === 0 ? { id: 'f-roles' } : {})} {...bad('roles')} checked={v.roles.includes(k)} onChange={(e) => set({ roles: e.target.checked ? [...v.roles, k] : v.roles.filter((x) => x !== k) })} data-testid={`pr-role-${k}`} /> {l}</label>)}</div>{fields.roles && <span className="field-error">{fields.roles}</span>}</fieldset>
          <Field label={tt('partnerRegistration.categoriesSuppliedCodesComma')} name="categories" error={fieldError} hint={tt('partnerRegistration.hint.categories')}><input {...input('categories')} value={v.categories} onChange={(e) => set({ categories: e.target.value })} /></Field>
          <Field label={tt('partnerRegistration.regionsServedStateCodes')} name="regions" error={fieldError} hint={tt('partnerRegistration.hint.regions')}><input {...input('regions')} value={v.regions} onChange={(e) => set({ regions: e.target.value })} data-testid="pr-regions" /></Field>
        </fieldset>
      )}
      {step === 1 && (
        <fieldset><legend>{tt('partnerRegistration.gstRegistrationsAndAddresses')}</legend>
          {v.gstins.map((g, i) => <div key={i} className="actions-row" data-testid="pr-gstin-row"><Field label={tt('partnerRegistration.state')} name={`gstins.${i}.stateCode`} error={fieldError}><select {...input(`gstins.${i}.stateCode`)} value={g.stateCode} onChange={(e) => setIn('gstins', i, { stateCode: e.target.value })} data-testid="pr-gst-state"><option value="">{tt('partnerRegistration.choose')}</option>{stateOpts}</select></Field><Field label={tt('partnerRegistration.gstin')} name={`gstins.${i}.gstin`} error={fieldError}><input {...input(`gstins.${i}.gstin`)} value={g.gstin} maxLength={15} onChange={(e) => setIn('gstins', i, { gstin: e.target.value.toUpperCase().trim() })} data-testid="pr-gstin" /></Field><button type="button" className="btn btn-small" onClick={() => set({ gstins: v.gstins.filter((_, j) => j !== i) })} aria-label={tt('partnerRegistration.removeN', { what: tt('partnerRegistration.list.gstins'), n: i + 1 })}>{tt('partnerRegistration.remove')}</button></div>)}
          <button type="button" className="btn btn-small" onClick={() => set({ gstins: [...v.gstins, { stateCode: '', gstin: '' }] })} data-testid="pr-add-gstin">{tt('partnerRegistration.addAGstRegistration')}</button>
          {v.addresses.map((a, i) => <div key={i} className="mdm-fields mdm-card" data-testid="pr-address"><Field label={tt('partnerRegistration.kind')} name={`addresses.${i}.addressType`} error={fieldError}><select {...input(`addresses.${i}.addressType`)} value={a.addressType} onChange={(e) => setIn('addresses', i, { addressType: e.target.value })}>{['REGISTERED', 'BILLING', 'SHIPPING', 'SITE', 'OTHER'].map((k) => <option key={k} value={k}>{tt(`partnerRegistration.addressKind.${k}`)}</option>)}</select></Field>
            <Field label={tt('partnerRegistration.address')} name={`addresses.${i}.address`} error={fieldError}><input {...input(`addresses.${i}.address`)} value={a.address} maxLength={300} onChange={(e) => setIn('addresses', i, { address: e.target.value })} data-testid="pr-addr" /></Field><Field label={tt('partnerRegistration.city')} name={`addresses.${i}.city`} error={fieldError}><input {...input(`addresses.${i}.city`)} value={a.city} onChange={(e) => setIn('addresses', i, { city: e.target.value })} /></Field>
            <Field label={tt('partnerRegistration.state')} name={`addresses.${i}.stateCode`} error={fieldError}><select {...input(`addresses.${i}.stateCode`)} value={a.stateCode} onChange={(e) => setIn('addresses', i, { stateCode: e.target.value })} data-testid="pr-addr-state"><option value="">{tt('partnerRegistration.choose')}</option>{stateOpts}</select></Field><Field label={tt('partnerRegistration.pinCode')} name={`addresses.${i}.pin`} error={fieldError}><input {...input(`addresses.${i}.pin`)} inputMode="numeric" value={a.pin} maxLength={6} onChange={(e) => setIn('addresses', i, { pin: e.target.value })} data-testid="pr-pin" /></Field>
            {i > 0 && <button type="button" className="btn btn-small" onClick={() => set({ addresses: v.addresses.filter((_, j) => j !== i) })} aria-label={tt('partnerRegistration.removeN', { what: tt('partnerRegistration.list.addresses'), n: i + 1 })}>{tt('partnerRegistration.remove')}</button>}</div>)}
          <button type="button" className="btn btn-small" onClick={() => set({ addresses: [...v.addresses, { addressType: 'BILLING', address: '', city: '', stateCode: '', pin: '' }] })}>{tt('partnerRegistration.addAnAddress')}</button>
        </fieldset>
      )}
      {step === 2 && (
        <fieldset><legend>{tt('partnerRegistration.contacts')}</legend>
          {v.contacts.map((c, i) => <div key={i} className="mdm-fields mdm-card" data-testid="pr-contact"><Field label={tt('partnerRegistration.name')} name={`contacts.${i}.name`} error={fieldError}><input {...input(`contacts.${i}.name`)} value={c.name} onChange={(e) => setIn('contacts', i, { name: e.target.value })} data-testid="pr-contact-name" /></Field><Field label={tt('partnerRegistration.designation')} name={`contacts.${i}.designation`} error={fieldError}><input {...input(`contacts.${i}.designation`)} value={c.designation} onChange={(e) => setIn('contacts', i, { designation: e.target.value })} /></Field>
            <Field label={tt('partnerRegistration.mobile')} name={`contacts.${i}.mobile`} error={fieldError} hint={tt('partnerRegistration.hint.mobile')}><input {...input(`contacts.${i}.mobile`)} inputMode="tel" value={c.mobile} onChange={(e) => setIn('contacts', i, { mobile: e.target.value.trim() })} data-testid="pr-contact-mobile" /></Field><Field label={tt('partnerRegistration.eMail')} name={`contacts.${i}.email`} error={fieldError}><input {...input(`contacts.${i}.email`)} type="email" value={c.email} onChange={(e) => setIn('contacts', i, { email: e.target.value.trim() })} data-testid="pr-contact-email" /></Field>
            <label className="check"><input type="radio" name="primary" checked={c.isPrimary} onChange={() => set({ contacts: v.contacts.map((x, j) => ({ ...x, isPrimary: j === i })) })} />{' '}{tt('partnerRegistration.primaryReceivesTheBank')}</label></div>)}
          <button type="button" className="btn btn-small" onClick={() => set({ contacts: [...v.contacts, { name: '', designation: '', email: '', mobile: '', isPrimary: false }] })}>{tt('partnerRegistration.addAContact')}</button>
        </fieldset>
      )}
      {step === 3 && (
        <fieldset><legend>{tt('partnerRegistration.bankAccountAndTds')}</legend>
          {editId ? <p className="muted">{tt('partnerRegistration.theBankAccountOf')}</p> : <div className="mdm-fields">
            <Field label={tt('partnerRegistration.accountNumber')} name="bank.accountNo" error={fieldError} hint={tt('partnerRegistration.hint.account')}><input {...input('bank.accountNo')} inputMode="numeric" value={v.bank.accountNo} autoComplete="off" onChange={(e) => set({ bank: { ...v.bank, accountNo: e.target.value.trim() } })} data-testid="pr-acct" /></Field>
            <Field label={tt('partnerRegistration.ifsc')} name="bank.ifsc" error={fieldError} hint={tt('partnerRegistration.hint.ifsc')}><input {...input('bank.ifsc')} value={v.bank.ifsc} maxLength={11} onChange={(e) => set({ bank: { ...v.bank, ifsc: e.target.value.toUpperCase().trim() } })} data-testid="pr-ifsc" /></Field>
            <Field label={tt('partnerRegistration.nameOnTheAccount')} name="bank.accountName" error={fieldError}><input {...input('bank.accountName')} value={v.bank.accountName} onChange={(e) => set({ bank: { ...v.bank, accountName: e.target.value } })} data-testid="pr-acct-name" /></Field></div>}
          {v.tds.map((t, i) => <div key={i} className="actions-row"><Field label={tt('partnerRegistration.tdsSection')} name={`tds.${i}.section`} error={fieldError}><select {...input(`tds.${i}.section`)} value={t.section} onChange={(e) => setIn('tds', i, { section: e.target.value })} data-testid="pr-tds"><option value="">{tt('partnerRegistration.choose')}</option>{(sections.data?.rows ?? []).map((s) => <option key={s.id} value={s.section}>{s.section} {s.description}</option>)}</select></Field><button type="button" className="btn btn-small" onClick={() => set({ tds: v.tds.filter((_, j) => j !== i) })} aria-label={tt('partnerRegistration.removeN', { what: tt('partnerRegistration.list.tds'), n: i + 1 })}>{tt('partnerRegistration.remove')}</button></div>)}
          <button type="button" className="btn btn-small" onClick={() => set({ tds: [...v.tds, { section: '' }] })} data-testid="pr-add-tds">{tt('partnerRegistration.addATdsSection')}</button>
          <p className="muted small">{tt('partnerRegistration.lowerDeductionCertificatesAnd')}</p>
        </fieldset>
      )}
      {step === 4 && (
        <div data-testid="pr-review"><dl className="kv-list">{[['legalName', v.legalName], ['tradeName', v.tradeName], ['constitution', CONSTITUTIONS.find(([k]) => k === v.constitution)?.[1]], ['pan', v.pan], ['roles', v.roles.map((r) => PARTNER_ROLES.find(([k]) => k === r)?.[1]).join(', ')], ['gstins', v.gstins.map((g) => `${g.stateCode} ${g.gstin}`).join(', ')], ['registered', v.addresses.find((a) => a.addressType === 'REGISTERED')?.address], ['contacts', v.contacts.map((c) => c.name).join(', ')], ['bank', v.bank.accountNo ? tt('partnerRegistration.accountEnding', { last4: v.bank.accountNo.slice(-4), ifsc: v.bank.ifsc }) : '—'], ['tds', v.tds.map((t) => t.section).join(', ')]].map(([k, x]) => <div className="kv" key={k}><dt>{tt(`partnerRegistration.r.${k}`)}</dt><dd>{x || '—'}</dd></div>)}</dl>
          {!editId && dups.some((d) => !d.block) && <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="pr-ack" />{' '}{tt('partnerRegistration.iCheckedThisIs')}</label>}
        </div>
      )}
      {asking && <div className="mdm-banner" role="alertdialog" aria-labelledby="pr-ask-text" data-testid="pr-ask"><p id="pr-ask-text">{editId ? tt('partnerRegistration.leaveEdit') : tt('partnerRegistration.leaveNew')}</p><div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => setAsking(false)} data-testid="pr-stay">{tt('partnerRegistration.stay')}</button><button type="button" className="btn" onClick={() => navigateTo(editId ? `/admin/partners/partner?id=${editId}` : '/admin/partners')} data-testid="pr-leave">{tt('partnerRegistration.leave')}</button></div></div>}
      <div className="actions">
        <button type="button" className="btn" onClick={() => (untouched(v) ? navigateTo(editId ? `/admin/partners/partner?id=${editId}` : '/admin/partners') : setAsking(true))} data-testid="pr-cancel">{tt('partnerRegistration.cancel')}</button>
        {step > 0 && <button type="button" className="btn" onClick={() => { setError(null); setStep(step - 1); }}>{tt('partnerRegistration.back')}</button>}
        {step < 4 ? <button type="button" className="btn btn-primary" onClick={next} data-testid="pr-next">{tt('partnerRegistration.next')}</button> : <>
          <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => save(false)} data-testid="pr-save">{tt('partnerRegistration.saveAsProspect')}</button>
          <button type="button" className="btn btn-primary" disabled={busy || dups.some((d) => d.block)} aria-busy={busy} onClick={() => save(true)} data-testid="pr-send">{busy ? tt('partnerRegistration.saving') : tt('partnerRegistration.sendForApproval')}</button></>}
      </div>
    </section>
  );
}
