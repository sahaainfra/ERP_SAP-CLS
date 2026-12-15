import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { LICENCE_STATE, lab } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt } from './hrAddress.js';
import './hr-pages.css';

// Contractor compliance (HR, part 07.08, FR-01): the CLRA licence number and its validity, the most workers the licence allows, the PF and ESI registrations, the work order, and the documents held in the partner master. Whoever
// keeps the compliance (HR, the subcontractor coordinator, commercial) edits it; HR is told when the licence is about to end, and no worker of the contractor is deployed once it has.
// P225: what is wrong is said in a summary at the top before anything is sent (each line moves to its field) and the values typed are kept, as they are when the server refuses (a change saved meanwhile
// by somebody else is refused and said); saving shows it is working and cannot be pressed twice; a reader sees why the fields cannot be changed; the time the record was read is shown; 44 px targets;
// the texts in en, hi and te.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { clraLicenceNo: 'cp-f-licence', licenceValidUntil: 'cp-f-valid', maxWorkers: 'cp-f-max', pfCode: 'cp-f-pf', esiCode: 'cp-f-esi', woReference: 'cp-f-wo', woValidUntil: 'cp-f-wo-valid' };
/** What is wrong with the compliance before it is saved: a licence validity needs the licence number, the most workers is a whole number from 0, and the dates are dates. Returns { field: reason code }. */
export function checkCompliance(f) {
  const out = {};
  if (f.licenceValidUntil && !DAY.test(f.licenceValidUntil)) out.licenceValidUntil = 'day';
  else if (f.licenceValidUntil && !String(f.clraLicenceNo ?? '').trim()) out.clraLicenceNo = 'licenceNeeded';
  if (f.maxWorkers !== '' && f.maxWorkers != null && !/^\d{1,6}$/.test(String(f.maxWorkers))) out.maxWorkers = 'whole';
  if (f.woValidUntil && !DAY.test(f.woValidUntil)) out.woValidUntil = 'day';
  return out;
}
export default function ContractorPage() {
  const t = useT('hr');
  const osh = useFlagOn('ff.mdm.p16608'); // part 166.8 (S-05): the licence under the OSH Code, 2020, which replaced the Contract Labour Act; the data is the same
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(t('contractor.contractorCompliance'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['lab', 'contractor', id], queryFn: () => lab.contractor(id), enabled: Boolean(id), retry: false });
  const [f, setF] = useState(null); const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { const c = q.data?.compliance; setF({ clraLicenceNo: c?.clraLicenceNo ?? '', licenceValidUntil: c?.licenceValidUntil ?? '', maxWorkers: c?.maxWorkers ?? '', pfCode: c?.pfCode ?? '', esiCode: c?.esiCode ?? '', woReference: c?.woReference ?? '', woValidUntil: c?.woValidUntil ?? '' }); }, [q.data]);
  if (!id) return <section aria-labelledby="contractor-h" data-testid="contractor-none"><PageHeader id="contractor-h" title={t('contractor.contractorCompliance')} subtitle={<>{t('contractor.openAContractorFrom')}{' '}<Link to="/labour/contractors"><Truncate text={t('contractor.labourContractors')} /></Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('contractors.labourContractors')} permission="hr.worker.view" />;
  if (q.isPending || !f) return <Skeleton label={t('contractor.loadingTheContractor')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const set = (p) => setF((x) => ({ ...x, ...p }));
  const labels = { clraLicenceNo: osh ? t('contractor.contractLabourLicenceNumber') : t('contractor.clraLicenceNumber'), licenceValidUntil: t('contractor.licenceValidUntil'), maxWorkers: t('contractor.mostWorkersAllowed'), pfCode: t('contractor.pfRegistration'), esiCode: t('contractor.esiRegistration'), woReference: t('contractor.workOrderReference'), woValidUntil: t('contractor.workOrderValidUntil'), version: t('contractor.licenceValidUntil') };
  const save = async () => {
    if (busy) return;
    setNote(null);
    const local = checkCompliance(f);
    if (Object.keys(local).length) { setError({ form: t('contractor.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`contractor.check.${m}`)])) }); return; }
    setError(null); setBusy(true);
    try { await lab.setCompliance(id, { clraLicenceNo: f.clraLicenceNo.trim() || null, licenceValidUntil: f.licenceValidUntil || null, maxWorkers: f.maxWorkers === '' ? null : Number(f.maxWorkers), pfCode: f.pfCode.trim() || null, esiCode: f.esiCode.trim() || null, woReference: f.woReference.trim() || null, woValidUntil: f.woValidUntil || null, version: d.compliance?.rowVersion ?? 0 }); setNote(t('contractor.saved')); qc.invalidateQueries({ queryKey: ['lab'] }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="cp-title" data-testid="contractor" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/labour/contractors"><Truncate text={t('contractor.labourContractors2')} /></Link></p>
      <PageHeader id="cp-title" title={<>{d.name} <span className="muted small">{d.code}</span></>} meta={<><StatusBadge status={LICENCE_STATE[d.state][0]} label={t(`contractors.state.${d.state}`)} data-testid="cp-state" /> <span className="muted small">{t('contractor.registeredDeployedTodayPresent', { registered: d.registered ?? '', deployed: d.deployed ?? '', present: d.present ?? '' })}</span></>} />
      <p className="muted small hr-asof" data-testid="cp-asof">{t('contractor.readAt', readAt(q.dataUpdatedAt))}</p>
      {!d.can.edit && <p className="muted" role="note" data-testid="cp-readonly">{t('contractor.readOnly')}</p>}
      <div data-testid="cp-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'cp-f-licence', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="cp-summary" /></div>
      {note && <p className="mdm-banner" role="status" data-testid="cp-note">{note}</p>}
      <form className="mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label={osh ? t('contractor.contractLabourLicenceNumber') : t('contractor.clraLicenceNumber')} name="clraLicenceNo" error={error}><input id="cp-f-licence" value={f.clraLicenceNo} maxLength={60} disabled={!d.can.edit} onChange={(e) => set({ clraLicenceNo: e.target.value })} data-testid="cp-licence" /></Field>
        <Field label={t('contractor.licenceValidUntil')} name="licenceValidUntil" error={error}><input id="cp-f-valid" type="date" value={f.licenceValidUntil} disabled={!d.can.edit} onChange={(e) => set({ licenceValidUntil: e.target.value })} data-testid="cp-valid" /></Field>
        <Field label={t('contractor.mostWorkersAllowed')} name="maxWorkers" error={error}><input id="cp-f-max" type="number" min="0" step="1" inputMode="numeric" value={f.maxWorkers} disabled={!d.can.edit} onChange={(e) => set({ maxWorkers: e.target.value })} data-testid="cp-max" /></Field>
        <Field label={t('contractor.pfRegistration')} name="pfCode" error={error}><input id="cp-f-pf" value={f.pfCode} maxLength={40} disabled={!d.can.edit} onChange={(e) => set({ pfCode: e.target.value })} /></Field>
        <Field label={t('contractor.esiRegistration')} name="esiCode" error={error}><input id="cp-f-esi" value={f.esiCode} maxLength={40} disabled={!d.can.edit} onChange={(e) => set({ esiCode: e.target.value })} /></Field>
        <Field label={t('contractor.workOrderReference')} name="woReference" error={error}><input id="cp-f-wo" value={f.woReference} maxLength={80} disabled={!d.can.edit} onChange={(e) => set({ woReference: e.target.value })} /></Field>
        <Field label={t('contractor.workOrderValidUntil')} name="woValidUntil" error={error}><input id="cp-f-wo-valid" type="date" value={f.woValidUntil} disabled={!d.can.edit} onChange={(e) => set({ woValidUntil: e.target.value })} /></Field>
      </form>
      {d.can.edit && <ActionBar><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={save} data-testid="cp-save"><Truncate text={busy ? t('contractor.saving') : t('contractor.save')} /></button></ActionBar>}
      <h2><Truncate text={t('contractor.documentsInThePartner')} lines={2} /></h2>
      {d.documents.length === 0 ? <p className="muted">{t('contractor.noneComplianceDocumentsAre')}</p> : <ul className="mdm-list" data-testid="cp-docs">{d.documents.map((x, i) => <li key={i}>{x.type}{x.number ? ` ${x.number}` : ''}{x.validTo ? `, ${t('contractor.validUntilDate', { date: x.validTo })}` : ''}</li>)}</ul>}
    </section>
  );
}
