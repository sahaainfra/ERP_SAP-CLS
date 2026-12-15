import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import FormSummary from './FormSummary.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import { whenIST } from './hrAddress.js';
import './hr-pages.css';

// Grievances (HR, part 07.13, FR-06): the register of grievances: a person sees what they raised, the officers all of them with the officer, the date to resolve by and the status. An anonymous grievance is followed with its tracking code here.
// P258: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back from a grievance opens the same rows); the tracking code never is (it is the only key to an
// anonymous grievance); a code that is not 12 letters and digits is said before anything is asked, with what was typed kept; accepting the resolution asks first, reopening asks its reason on the page;
// one answer at a time; the notes in India time; the links only to pages the person may open.
const CODE = /^[0-9A-F]{12}$/;
/** What is wrong with a tracking code before it is looked up: 12 letters A-F and digits. Returns 'code' or null. */
export const checkTrackingCode = (code) => (CODE.test(String(code ?? '').trim().toUpperCase()) ? null : 'code');
const TONE = (s) => (s === 'CLOSED' ? 'COMPLETED' : s === 'RESOLVED' ? 'APPROVED' : s === 'REJECTED' ? 'REJECTED' : s === 'CANCELLED' ? 'CANCELLED' : 'IN_REVIEW');
export default function GrievancesPage() {
  const t = useT('sep');
  usePageTitle(t('grv.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const [code, setCode] = useState(''); const [tr, setTr] = useState(null); const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [reopening, setReopening] = useState(false); const [reopenError, setReopenError] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const theCode = () => code.trim().toUpperCase();
  /** One request at a time. Resolves true when the server took it. */
  const run = async (key, fn, onError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key);
    try { await fn(); return true; } catch (x) { onError(errorInfo(x)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const track = async (e) => {
    e.preventDefault();
    setNote(null);
    if (checkTrackingCode(code)) { setTr(null); setError({ form: t('grv.fixFirst'), fields: { code: t('grv.check.code') } }); return; }
    setError(null); setReopening(false);
    await run('track', async () => setTr(await ext.track(theCode())), (x) => { setTr(null); setError(x); });
  };
  const answer = (accept, reason) => run(accept ? 'accept' : 'reopen', async () => {
    await ext.trackRespond({ code: theCode(), accept, reason: reason ?? null });
    setNote(accept ? t('grv.closed') : t('grv.reopened'));
    setTr(await ext.track(theCode()));
    qc.invalidateQueries({ queryKey: ['ui', 'list'] });
  }, accept ? setError : setReopenError);
  const accept = () => { if (busyRef.current || !window.confirm(t('grv.acceptAsk', { no: tr.docNo }))) return; setError(null); answer(true); };
  return (
    <section aria-labelledby="gl-title" data-testid="grievances" className="hr-cls hr-workspace">
      <PageHeader id="gl-title" srOnly title={t('grv.title')} />
      <ListReport listCode="hr.grievances" endpoint="/hr/grievances" title={t('grv.title')} session={session.data} address rowHref={(r) => `/grievances/grievance?id=${r.id}`} onOpen={(r) => navigateTo(`/grievances/grievance?id=${r.id}`)} cardFields={['subject', 'slaDue', 'status', 'docNo']} statusKey="status" dateKey="slaDue"
        newAction={perms.includes('hr.grievance.create') ? { label: t('grv.raise'), onClick: () => navigateTo('/grievances/new') } : undefined} empty={{ title: t('grv.emptyTitle'), text: t('grv.emptyText') }} />
      <form className="mdm-panel mdm-fields" noValidate onSubmit={track} data-testid="gl-track" aria-label={t('grv.track')}>
        <h2><Truncate text={t('grv.track')} lines={2} /></h2>
        <p className="muted small hr-wide">{t('grv.trackHint')}</p>
        <div className="hr-full"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([, m]) => ['gl-code', t('grv.code'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="gl-summary" /></div>
        <Field label={t('grv.code')} name="code" error={error}><input id="gl-code" value={code} maxLength={12} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} data-testid="gl-code" /></Field>
        <ActionBar><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'track'} data-testid="gl-track-go"><Truncate text={busy === 'track' ? t('act.working') : t('grv.find')} /></button></ActionBar>
      </form>
      {error?.form && !error.fields && <p className="field-error" role="alert" data-testid="gl-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="gl-note">{note}</p>}
      {tr && (
        <div className="mdm-panel" data-testid="gl-tracked"><h2>{tr.docNo}: {tr.subject}</h2><p><StatusBadge status={TONE(tr.status)} label={t(`gst.${tr.status}`)} /> · {t(`gcat.${tr.category}`)} · {t('grv.by', { date: tr.slaDue ?? '—' })}</p>
          {tr.notes.length > 0 && <ul className="mdm-list" data-testid="gl-notes">{tr.notes.map((n, i) => <li key={i} className="small"><span className="muted">{whenIST(n.at)}</span> · {n.text}</li>)}</ul>}
          {tr.resolution && <><h3><Truncate text={t('grv.resolution')} lines={2} /></h3><p data-testid="gl-resolution">{tr.resolution}</p></>}
          {reopening && <ReasonPanel title={`${t('grv.reopen')}: ${tr.docNo}`} label={t('grv.reopenWhy')} short={t('act.why')} go={t('grv.reopen')} working={t('act.working')} close={t('act.close')} busy={Boolean(busy)} error={reopenError?.form}
            onSend={(r) => answer(false, r)} onClose={() => { setReopening(false); setReopenError(null); }} testid="gl-reason" />}
          {tr.can.accept && !reopening && <ActionBar><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'accept'} onClick={accept} data-testid="gl-accept"><Truncate text={busy === 'accept' ? t('act.working') : t('grv.accept')} /></button><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setReopenError(null); setReopening(true); }} data-testid="gl-reopen"><Truncate text={t('grv.reopen')} /></button></ActionBar>}
        </div>
      )}
      <p className="small hr-links" data-testid="gl-links">
        {[['hr.grievance.create', '/grievances/new', t('grv.raise')], ['hr.separation.view_all', '/exit/separations', t('list.title')]].filter(([p]) => perms.includes(p)).map(([p, to, label], i) => <span key={p}>{i > 0 && ' · '}<Link to={to}><Truncate text={label} /></Link></span>)}
      </p>
    </section>
  );
}
