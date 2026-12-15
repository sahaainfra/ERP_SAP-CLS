import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Separations (HR, part 07.13): the list of resignations and terminations with their last working day and status; HR starts a termination here (the HR manager and the director approve it) and reads the analysis of the exit interviews:
// how many leavers were interviewed, the average rating, how many would come back, the reasons and the departments.
// P255: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back from a separation opens the same rows) and so is the open termination form (`new=1`);
// what is wrong with a termination is said in a summary before anything is sent (each line moves to its field), with the server's refusals, and what was typed stays; sending asks first (it starts the
// approval and, once approved, ends the person's access) and cannot be pressed twice; closing a form with something typed asks first; the analysis with "Read on …" (India time); the links only to
// pages the person may open.
const REASONS = ['MISCONDUCT', 'PERFORMANCE', 'REDUNDANCY', 'CONTRACT_END', 'OTHER'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { employeeId: 'sl-emp', reasonCode: 'sl-f-code', reason: 'sl-f-reason', submittedOn: 'sl-f-on', requestedLwd: 'sl-f-lwd' };
/** What is wrong with a termination before it is sent (the server's rules): the person, a reason of at least 5 characters, the day it is given and a last day not before it. Returns { field: code }. */
export function checkTermination(v) {
  const out = {};
  if (!v.employeeId) out.employeeId = 'person';
  if ((v.reason ?? '').trim().length < 5) out.reason = 'reason';
  if (!DAY.test(v.submittedOn ?? '')) out.submittedOn = 'date';
  if (v.requestedLwd && (!DAY.test(v.requestedLwd) || (!out.submittedOn && v.requestedLwd < v.submittedOn))) out.requestedLwd = 'order';
  return out;
}
const blank = () => ({ employeeId: '', reasonCode: 'MISCONDUCT', reason: '', submittedOn: dayIST(0), requestedLwd: '' });
export default function SeparationsPage() {
  const t = useT('sep');
  usePageTitle(t('list.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canTerminate = perms.includes('hr.separation.terminate');
  const [adding, setAdding0] = useState(() => new URLSearchParams(window.location.search).get('new') === '1');
  useEffect(() => { const back = () => setAdding0(new URLSearchParams(window.location.search).get('new') === '1'); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setAdding = (x) => { setAdding0(x); writeParam('new', x ? '1' : ''); };
  const [v, setV] = useState(blank);
  const [person, setPerson] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false); const busyRef = useRef(false);
  const an = useQuery({ queryKey: ['ext', 'analytics'], queryFn: () => ext.analytics({}), enabled: perms.includes('hr.separation.interview'), retry: false });
  const labels = { employeeId: t('list.employee'), reasonCode: t('resign.reasonCode'), reason: t('resign.reason'), submittedOn: t('resign.submittedOn'), requestedLwd: t('resign.lwd') };
  const typed = Boolean(v.employeeId || v.reason.trim() || v.requestedLwd);
  const close = () => { if (typed && !window.confirm(t('list.closeAsk'))) return; setAdding(false); setV(blank()); setError(null); };
  const start = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkTermination(v);
    if (Object.keys(local).length) { setError({ form: t('list.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`list.check.${m}`)])) }); return; }
    if (!window.confirm(t('list.terminateAsk', { name: person || `#${v.employeeId}` }))) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      const s = await ext.createSeparation({ type: 'TERMINATION', employeeId: Number(v.employeeId), reasonCode: v.reasonCode, reason: v.reason.trim(), submittedOn: v.submittedOn, requestedLwd: v.requestedLwd || null, submit: true });
      qc.invalidateQueries({ queryKey: ['ui', 'list'] });
      writeParam('new', '');
      navigateTo(`/exit/separation?id=${s.id}`, { force: true });
    } catch (x) { setError(errorInfo(x)); } finally { busyRef.current = false; setBusy(false); }
  };
  const a = an.data;
  return (
    <section aria-labelledby="sl-title" data-testid="separations" className="hr-cls hr-workspace">
      <PageHeader id="sl-title" srOnly title={t('list.title')} />
      <ListReport listCode="hr.separations" endpoint="/hr/separations" title={t('list.title')} session={session.data} address rowHref={(r) => `/exit/separation?id=${r.id}`} onOpen={(r) => navigateTo(`/exit/separation?id=${r.id}`)} cardFields={['employee', 'type', 'lastWorkingDay', 'status']} statusKey="status" dateKey="lastWorkingDay"
        newAction={canTerminate ? { label: t('list.terminate'), onClick: () => setAdding(true) } : undefined} empty={{ title: t('list.emptyTitle'), text: t('list.emptyText') }} />
      {adding && canTerminate && (
        <form className="mdm-panel mdm-fields" noValidate onSubmit={start} data-testid="sl-terminate" aria-label={t('list.terminate')}>
          <h3><Truncate text={t('list.terminate')} lines={2} /></h3>
          <div className="hr-full" data-testid="sl-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.reason, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="sl-summary" /></div>
          <LookupField id={IDS.employeeId} label={labels.employeeId} lookup="hr/employees" value={v.employeeId} onChange={(x) => setV({ ...v, employeeId: x })} onPick={(r) => setPerson(r ? `${r.code} ${r.name}` : '')} error={error?.fields?.employeeId} required />
          <Field label={labels.reasonCode} name="reasonCode" error={error}><select id={IDS.reasonCode} value={v.reasonCode} onChange={(e) => setV({ ...v, reasonCode: e.target.value })} data-testid="sl-reason-code">{REASONS.map((r) => <option key={r} value={r}>{t(`reason.${r}`)}</option>)}</select></Field>
          <Field label={labels.reason} name="reason" error={error}><textarea id={IDS.reason} rows="3" value={v.reason} maxLength={1000} onChange={(e) => setV({ ...v, reason: e.target.value })} required data-testid="sl-reason" /></Field>
          <Field label={labels.submittedOn} name="submittedOn" error={error}><input id={IDS.submittedOn} type="date" value={v.submittedOn} onChange={(e) => setV({ ...v, submittedOn: e.target.value })} data-testid="sl-on" /></Field>
          <Field label={labels.requestedLwd} name="requestedLwd" error={error} hint={t('list.lwdHint')}><input id={IDS.requestedLwd} type="date" value={v.requestedLwd} onChange={(e) => setV({ ...v, requestedLwd: e.target.value })} data-testid="sl-lwd" /></Field>
          <ActionBar><button type="button" className="btn" onClick={close} data-testid="sl-close"><Truncate text={t('act.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="sl-send"><Truncate text={busy ? t('act.working') : t('act.send')} /></button></ActionBar>
        </form>
      )}
      {a && (
        <div data-testid="sl-analytics">
          <h2><Truncate text={t('an.title')} lines={2} /></h2>
          <AsOf query={an} t={t} testid="sl-asof" />
          <dl className="op-figures"><div><dt><Truncate text={t('an.leavers')} lines={2} /></dt><dd data-testid="sl-leavers">{a.leavers}</dd></div><div><dt><Truncate text={t('an.interviews')} lines={2} /></dt><dd data-testid="sl-interviews">{a.interviews}</dd></div><div><dt><Truncate text={t('an.rating')} lines={2} /></dt><dd>{a.avgRating ?? '—'}</dd></div><div><dt><Truncate text={t('an.rejoin')} lines={2} /></dt><dd>{a.wouldRejoinPct == null ? '—' : `${a.wouldRejoinPct}%`}</dd></div></dl>
          {a.byReason.length > 0 && <ul className="trn-bars" aria-label={t('an.reasons')}>{a.byReason.map((r) => <li key={r.key}><span>{t(`reason.${r.key}`)}</span><span className="trn-bar" role="img" aria-label={String(r.n)}><span style={{ inlineSize: `${a.interviews ? Math.round((r.n / a.interviews) * 100) : 0}%` }} /></span><span>{r.n}</span></li>)}</ul>}
        </div>
      )}
      <p className="small hr-links" data-testid="sl-links">
        {[['hr.clearance.view', '/exit/clearances', t('clr.title')], ['hr.grievance.view', '/grievances', t('grv.title')]].filter(([p]) => perms.includes(p)).map(([p, to, label], i) => <span key={p}>{i > 0 && ' · '}<Link to={to}><Truncate text={label} /></Link></span>)}
      </p>
    </section>
  );
}
