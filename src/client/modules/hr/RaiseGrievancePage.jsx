import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useRef, useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { errorInfo, Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import FormSummary from './FormSummary.jsx';
import './hr-pages.css';

// Raise Grievance (HR, part 07.13, FR-06, mobile): the category, a subject and what happened; it can be anonymous: then no identity is kept and the person gets a tracking code, shown once, to follow it. A supervisor who sees the labour register
// can raise one for a worker. HR is told; harassment and safety have a shorter time to resolve.
// P259: what is wrong (a subject of at least 3 characters, what happened in at least 10, the worker when raised for one) is said in a summary before anything is sent, each line moving to its field,
// with the server's refusals, and what was typed stays; an anonymous grievance asks first (it cannot be changed, withdrawn or traced to the person afterwards); one send at a time, the button saying
// it is working; the tracking code is shown once with a way to copy it; the links only to pages the person may open.
const CATS = ['WAGES', 'WORKING_CONDITIONS', 'SAFETY', 'HARASSMENT', 'DISCRIMINATION', 'LEAVE', 'ACCOMMODATION', 'SUPERVISOR', 'OTHER'];
const IDS = { category: 'rg-f-category', subject: 'rg-f-subject', description: 'rg-f-description', workerId: 'rg-worker-id' };
/** What is wrong with a grievance before it is sent (the server's rules). Returns { field: code }. */
export function checkGrievance(v) {
  const out = {};
  if ((v.subject ?? '').trim().length < 3) out.subject = 'subject';
  if ((v.description ?? '').trim().length < 10) out.description = 'description';
  if (v.forWorker && !v.workerId) out.workerId = 'worker';
  return out;
}
export default function RaiseGrievancePage() {
  const t = useT('sep');
  usePageTitle(t('grv.raise'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canWorker = perms.includes('hr.worker.view');
  const [v, setV] = useState({ category: 'WAGES', subject: '', description: '', anonymous: false, forWorker: false, workerId: '' });
  const [error, setError] = useState(null); const [done, setDone] = useState(null); const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const labels = { category: t('grv.category'), subject: t('grv.subject'), description: t('grv.description'), workerId: t('grv.worker') };
  const send = async (submit) => {
    if (busyRef.current) return;
    const local = checkGrievance(v);
    if (Object.keys(local).length) { setError({ form: t('grv.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`grv.check.${m}`)])) }); return; }
    if (v.anonymous && !window.confirm(t('grv.anonAsk'))) return;
    busyRef.current = true; setBusy(submit ? 'send' : 'save'); setError(null);
    try {
      const r = await ext.createGrievance({ category: v.category, subject: v.subject.trim(), description: v.description.trim(), anonymous: v.anonymous, complainantType: v.forWorker ? 'WORKER' : 'EMPLOYEE', ...(v.forWorker ? { workerId: Number(v.workerId) } : {}), submit: v.anonymous ? true : submit });
      if (v.anonymous) setDone(r); else navigateTo(`/grievances/grievance?id=${r.id}`, { force: true });
    } catch (x) { setError(errorInfo(x)); } finally { busyRef.current = false; setBusy(null); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(done.trackingCode); setCopied(true); } catch { setCopied(false); } };
  const links = <p className="small hr-links" data-testid="rg-links">{perms.includes('hr.grievance.view') && <Link to="/grievances"><Truncate text={t('grv.title')} /></Link>}</p>;
  if (done) return (
    <section aria-labelledby="rg-title" data-testid="raise-grievance" className="hr-cls hr-workspace">
      <PageHeader id="rg-title" title={t('grv.raise')} />
      <div className="mdm-panel" role="status" data-testid="rg-done"><p>{t('grv.sentAnon', { no: done.docNo })}</p><p className="exp-code" data-testid="rg-code">{done.trackingCode}</p><p className="muted">{t('grv.keepCode')}</p>
        <div className="actions"><button type="button" className="btn" onClick={copy} data-testid="rg-copy"><Truncate text={t('grv.copyCode')} /></button>{copied && <span className="muted small" role="status" data-testid="rg-copied">{t('grv.copied')}</span>}</div></div>
      {links}
    </section>
  );
  return (
    <section aria-labelledby="rg-title" data-testid="raise-grievance" className="hr-cls hr-workspace">
      <PageHeader id="rg-title" title={t('grv.raise')} />
      <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); send(true); }} data-testid="rg-form" aria-label={t('grv.raise')}>
        <div className="hr-full" data-testid="rg-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.description, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rg-summary" /></div>
        {error?.form && !error.fields && <p className="field-error hr-wide" role="alert" data-testid="rg-error">{error.form}</p>}
        <Field label={labels.category} name="category" error={error}><select id={IDS.category} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} data-testid="rg-category">{CATS.map((c) => <option key={c} value={c}>{t(`gcat.${c}`)}</option>)}</select></Field>
        <Field label={labels.subject} name="subject" error={error}><input id={IDS.subject} value={v.subject} maxLength={150} onChange={(e) => setV({ ...v, subject: e.target.value })} required data-testid="rg-subject" /></Field>
        <Field label={labels.description} name="description" error={error} hint={t('grv.descriptionHint')}><textarea id={IDS.description} rows="5" value={v.description} maxLength={4000} onChange={(e) => setV({ ...v, description: e.target.value })} required data-testid="rg-description" /></Field>
        {canWorker && <label className="check hr-wide"><input type="checkbox" checked={v.forWorker} onChange={(e) => setV({ ...v, forWorker: e.target.checked, anonymous: false })} data-testid="rg-worker" /> {t('grv.forWorker')}</label>}
        {v.forWorker && <LookupField id={IDS.workerId} label={labels.workerId} lookup="hr/workers" value={v.workerId} onChange={(x) => setV({ ...v, workerId: x })} error={error?.fields?.workerId} required />}
        {!v.forWorker && <label className="check hr-wide"><input type="checkbox" checked={v.anonymous} onChange={(e) => setV({ ...v, anonymous: e.target.checked })} data-testid="rg-anonymous" /> {t('grv.anonymous')}</label>}
        {v.anonymous && <p className="muted small hr-wide" data-testid="rg-anon-hint">{t('grv.anonHint')}</p>}
        <ActionBar>
          {!v.anonymous && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={() => send(false)} data-testid="rg-save"><Truncate text={busy === 'save' ? t('act.working') : t('act.saveDraft')} /></button>}
          <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="rg-send"><Truncate text={busy === 'send' ? t('act.working') : t('act.send')} /></button>
        </ActionBar>
      </form>
      {links}
    </section>
  );
}
