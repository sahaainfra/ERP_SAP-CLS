import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, trn } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import FormSummary from './FormSummary.jsx';
import { writeParam } from './hrAddress.js';

// Certifications & Licences (HR, part 07.10, FR-03): the register of the certificates and licences of employees and workers (operator licences, safety tickets, welding certificates) with the filters for what has expired, what ends soon
// and what nobody has verified. Recording a certificate is open to HR and to each person for their own; a certificate counts for a check (permits, operator assignment, deployment) only when somebody else has verified it.
// P235: the list's search, sort, page, size and filters are in the address, and so is the open form of a new certificate (`new=1`); what is wrong with a certificate is said in a summary at the
// top before anything is sent, with the values kept; saving and each row action show they are working and run one at a time; a revocation asks its reason on the page (not a browser prompt); a
// delete is asked first; 44 px; the texts in en, hi and te.
export default function CertificationsPage() {
  const t = useT('trn');
  usePageTitle(t('cert.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canAdd = perms.includes('hr.cert.create') || perms.includes('hr.training.own');
  const [adding, setAdding0] = useState(() => new URLSearchParams(window.location.search).get('new') === '1'); const [note, setNote] = useState(null); const [error, setError] = useState(null);
  const setAdding = (o) => { setAdding0(o); writeParam('new', o ? '1' : ''); };
  const [busy, setBusy] = useState(false); const [revoke, setRevoke] = useState(null); const [reason, setReason] = useState('');
  const run = async (fn, done) => { if (busy) return false; setBusy(true); setError(null); setNote(null); try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['ui', 'list'] }); qc.invalidateQueries({ queryKey: ['trn'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { setBusy(false); } };
  const sendRevoke = async () => {
    if (reason.trim().length < 5) { setError({ form: t('ses.reasonShort'), fields: { reason: t('ses.reasonShort') } }); return; }
    if (await run(() => trn.revokeCert(revoke.id, reason.trim()), t('cert.revoked'))) { setRevoke(null); setReason(''); }
  };
  const label = (r) => [r.certName ?? r.certType, r.person].filter(Boolean).join(' · ');
  return (
    <section aria-labelledby="cr-title" data-testid="certifications" className="hr-cls hr-workspace">
      <PageHeader id="cr-title" srOnly title={t('cert.title')} />
      {error?.form && !revoke && <p className="field-error" role="alert" data-testid="cr-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="cr-note">{note}</p>}
      {revoke && (
        <form className="mdm-panel" noValidate aria-label={`${t('cert.revoke')} · ${label(revoke)}`} onSubmit={(e) => { e.preventDefault(); sendRevoke(); }} data-testid="cr-reason-form">
          <p><strong>{t('cert.revoke')} · {label(revoke)}</strong></p>
          {error?.form && <p className="field-error" role="alert" data-testid="cr-reason-error">{error.form}</p>}
          <Field label={t('cert.why')} name="reason" error={error}><textarea id="cr-f-reason" rows="2" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="cr-reason" /></Field>
          <ActionBar><button type="button" className="btn" onClick={() => { setRevoke(null); setError(null); }}><Truncate text={t('act.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cr-reason-go"><Truncate text={busy ? t('ses.working') : t('cert.revoke')} /></button></ActionBar>
        </form>
      )}
      <ListReport listCode="hr.certifications" endpoint="/hr/training/certs" title={t('cert.title')} session={session.data} address
        cardFields={['person', 'certType', 'validUntil', 'state']} statusKey="state" dateKey="validUntil"
        newAction={canAdd ? { label: t('cert.record'), onClick: () => setAdding(true) } : undefined}
        rowActions={(r) => [
          { label: t('cert.verify'), disabled: busy || !r.can?.verify, onSelect: () => run(() => trn.verifyCert(r.id), t('cert.verified')) },
          { label: t('cert.revoke'), disabled: busy || !r.can?.revoke, onSelect: () => { setRevoke(r); setReason(''); setError(null); setNote(null); } },
          { label: t('cert.delete'), disabled: busy || !r.can?.delete, onSelect: () => { if (window.confirm(t('cert.deleteAsk', { name: label(r) }))) run(() => trn.removeCert(r.id), t('cert.deleted')); } },
        ]}
        empty={{ title: t('cert.emptyTitle'), text: t('cert.emptyText') }} />
      {adding && canAdd && <CertForm close={() => setAdding(false)} done={(m) => { setNote(m); qc.invalidateQueries({ queryKey: ['ui', 'list'] }); }} />}
      <p className="small hr-links"><Link to="/training/compliance"><Truncate text={t('comp.title')} /></Link> · <Link to="/training/skills"><Truncate text={t('skill.title')} /></Link></p>
    </section>
  );
}

const CF_IDS = { certType: 'cf-f-type', number: 'cf-f-number', issuer: 'cf-f-issuer', validFrom: 'cf-f-from', validUntil: 'cf-f-until' };
/** What is wrong with a certificate before it is sent: the person (unless it is one's own), the type, a valid-from date and a valid-until date not before it. Returns { field: code }. */
export function checkCert(v, own = false) {
  const out = {};
  if (!own && !v.personId) out.personId = 'person';
  if (!v.certType) out.certType = 'type';
  if (!v.validFrom) out.validFrom = 'from';
  if (v.validUntil && v.validFrom && v.validUntil < v.validFrom) out.validUntil = 'order';
  return out;
}
export function CertForm({ close, done, own = null }) {
  const t = useT('trn');
  const types = useQuery({ queryKey: ['trn', 'cert-types'], queryFn: trn.certTypes, retry: false });
  const [v, setV] = useState({ kind: 'EMPLOYEE', personId: own ? String(own) : '', certType: '', number: '', issuer: '', validFrom: dayIST(0), validUntil: '' });
  const [error, setError] = useState(null); const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(false);
  const set = (p) => { setDirty(true); setV((x) => ({ ...x, ...p })); };
  const ids = { ...CF_IDS, personId: `cf-person-${v.kind}` };
  const labels = { personId: t('ses.person'), certType: t('cert.type'), number: t('cert.number'), issuer: t('cert.issuer'), validFrom: t('cert.from'), validUntil: t('cert.until') };
  const shut = () => { if (!dirty || window.confirm(t('sf.leaveAsk'))) close(); };
  const go = async (e) => {
    e.preventDefault();
    if (busy) return;
    const local = checkCert(v, Boolean(own));
    if (Object.keys(local).length) { setError({ form: t('sf.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`cf.check.${m}`)])) }); return; }
    setBusy(true); setError(null);
    try { const c = await trn.createCert({ personType: v.kind, personId: Number(v.personId), certType: v.certType, number: v.number.trim() || null, issuer: v.issuer.trim() || null, validFrom: v.validFrom, validUntil: v.validUntil || null, fileId: null }); done(t('cert.saved', { name: c.certName })); close(); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  return (
    <form className="mdm-panel mdm-fields" noValidate onSubmit={go} data-testid="cert-form" aria-label={t('cert.record')}>
      <div className="hr-full" data-testid="cf-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [ids[k] ?? CF_IDS.certType, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('sf.reference')} testid="cf-summary" /></div>
      {!own && <label>{t('ses.kind')} <select value={v.kind} onChange={(e) => set({ kind: e.target.value, personId: '' })} data-testid="cf-kind"><option value="EMPLOYEE">{t('ses.employee')}</option><option value="WORKER">{t('ses.worker')}</option></select></label>}
      {!own && <LookupField id={`cf-person-${v.kind}`} label={t('ses.person')} lookup={v.kind === 'EMPLOYEE' ? 'hr/employees' : 'hr/workers'} value={v.personId} onChange={(x) => set({ personId: x })} error={error?.fields?.personId} required />}
      <Field label={t('cert.type')} name="certType" error={error}><select value={v.certType} onChange={(e) => set({ certType: e.target.value })} id="cf-f-type" required data-testid="cf-type"><option value="">{t('s.pick')}</option>{(types.data ?? []).map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select></Field>
      <Field label={t('cert.number')} name="number" error={error}><input value={v.number} maxLength={60} onChange={(e) => set({ number: e.target.value })} id="cf-f-number" data-testid="cf-number" /></Field>
      <Field label={t('cert.issuer')} name="issuer" error={error}><input value={v.issuer} maxLength={100} onChange={(e) => set({ issuer: e.target.value })} id="cf-f-issuer" data-testid="cf-issuer" /></Field>
      <Field label={t('cert.from')} name="validFrom" error={error}><input type="date" value={v.validFrom} onChange={(e) => set({ validFrom: e.target.value })} id="cf-f-from" required data-testid="cf-from" /></Field>
      <Field label={t('cert.until')} name="validUntil" error={error} hint={t('cert.untilHint')}><input type="date" value={v.validUntil} onChange={(e) => set({ validUntil: e.target.value })} id="cf-f-until" data-testid="cf-until" /></Field>
      <ActionBar><button type="button" className="btn" onClick={shut} data-testid="cf-close"><Truncate text={t('act.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cf-save"><Truncate text={busy ? t('sf.saving') : t('act.save')} /></button></ActionBar>
    </form>
  );
}
