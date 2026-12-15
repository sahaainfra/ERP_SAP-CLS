import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import { whenIST, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Disciplinary Cases (HR, part 07.13, FR-07, restricted): HR and the director see the cases; HR opens one (incident, category, severity) and takes it through show-cause (with the day to answer by), inquiry, action and closing, each a dated line
// of the timeline; every look at a case is audited. An employee sees only the cases that concern them, without the file and the inquiry notes, and answers a show-cause here.
// P261/P262: the case shown is in the address (`case=`, kept on reload, Back and a shared link); what is wrong with a new case (the employee, the day of the incident not after today, what happened
// in at least 10 characters), a step (what is recorded in at least 5, the day to answer by from today) or an answer (at least 10) is said in a summary before anything is sent, each line moving
// to its field, with the server's refusals, and what was typed stays; recording the action, closing and dropping a case and sending an answer ask first (none can be taken back); one action at a
// time, the button saying it is working; the timeline and "Read on …" in India time; the links only to pages the person may open.
const TONE = { OPEN: 'IN_REVIEW', SHOW_CAUSE: 'AT_RISK', RESPONDED: 'IN_REVIEW', INQUIRY: 'IN_REVIEW', ACTION_TAKEN: 'APPROVED', CLOSED: 'COMPLETED', DROPPED: 'CANCELLED' };
const CATS = ['ATTENDANCE', 'CONDUCT', 'SAFETY_BREACH', 'FRAUD', 'HARASSMENT', 'NEGLIGENCE', 'OTHER'];
const STEPS = ['SHOW_CAUSE', 'INQUIRY', 'ACTION', 'CLOSE', 'DROP'];
const ACTIONS = ['WARNING', 'FINAL_WARNING', 'SUSPENSION', 'TERMINATION_RECOMMENDED', 'NONE'];
const ASK_FIRST = new Set(['ACTION', 'CLOSE', 'DROP']);
const IDS = { employeeId: 'dc-emp', incidentDate: 'dc-f-date', incident: 'dc-f-incident', stage: 'dc-f-stage', dueDate: 'dc-f-due', text: 'dc-f-text', answer: 'dc-f-answer' };
/** The case the address asks to show, or null. */
export const caseOf = (search) => { const n = Number(new URLSearchParams(search).get('case')); return Number.isInteger(n) && n > 0 ? n : null; };
/** What is wrong with a new case before it is sent (the server's rules). Returns { field: code }. */
export function checkCase(v, today) {
  const out = {};
  if (!v.employeeId) out.employeeId = 'employee';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.incidentDate ?? '')) || (today && v.incidentDate > today)) out.incidentDate = 'incidentDate';
  if (String(v.incident ?? '').trim().length < 10) out.incident = 'incident';
  return out;
}
/** What is wrong with a step (show-cause, inquiry, action, close, drop) before it is sent. Returns { field: code }. */
export function checkStep(st, today) {
  const out = {};
  if (st.stage === 'SHOW_CAUSE' && (!st.dueDate || (today && st.dueDate < today))) out.dueDate = 'dueDate';
  if (String(st.text ?? '').trim().length < 5) out.text = 'text';
  return out;
}
/** What is wrong with an answer to a show-cause (at least 10 characters). Returns { field: code }. */
export const checkAnswer = (text) => (String(text ?? '').trim().length < 10 ? { answer: 'answer' } : {});

export default function DisciplinaryPage() {
  const t = useT('sep');
  usePageTitle(t('dsc.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canManage = perms.includes('hr.disciplinary.manage');
  const q = useQuery({ queryKey: ['ext', 'cases'], queryFn: ext.cases, retry: false });
  const [open, setOpen0] = useState(() => caseOf(window.location.search));
  useEffect(() => { const back = () => setOpen0(caseOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setOpen = (id) => { setOpen0(id); writeParam('case', id ? String(id) : ''); };
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState({ employeeId: '', incidentDate: dayIST(0), category: 'CONDUCT', severity: 'MINOR', incident: '' });
  const [st, setSt] = useState({ stage: 'SHOW_CAUSE', text: '', dueDate: '', action: 'WARNING' });
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  /** One action at a time; its result said above the cases. Resolves what the server returned, or null. */
  const run = async (key, fn, done) => {
    if (busyRef.current) return null;
    busyRef.current = true; setBusy(key); setError(null); setNote(null);
    try { const r = await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['ext', 'cases'] }); return r ?? true; } catch (e) { setError({ ...errorInfo(e), where: key }); return null; } finally { busyRef.current = false; setBusy(null); }
  };
  const refuse = (where, local) => { setNote(null); setError({ where, form: t('dsc.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`dsc.check.${m}`)])) }); };
  const today = dayIST(0);
  const create = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkCase(v, today);
    if (Object.keys(local).length) { refuse('create', local); return; }
    const r = await run('create', () => ext.createCase({ employeeId: Number(v.employeeId), incidentDate: v.incidentDate, category: v.category, severity: v.severity, incident: v.incident.trim() }), t('dsc.opened'));
    if (r) { setAdding(false); setV({ employeeId: '', incidentDate: dayIST(0), category: 'CONDUCT', severity: 'MINOR', incident: '' }); if (r.id) setOpen(r.id); }
  };
  const list = q.data ?? [];
  const c = list.find((x) => x.id === open);
  const step = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkStep(st, today);
    if (Object.keys(local).length) { refuse('step', local); return; }
    if (ASK_FIRST.has(st.stage) && !window.confirm(t('dsc.stepAsk', { what: st.stage === 'ACTION' ? t(`act2.${st.action}`) : t(`step.${st.stage}`), no: c.docNo }))) return;
    const r = await run('step', () => ext.caseStep(c.id, { stage: st.stage, text: st.text.trim(), ...(st.stage === 'SHOW_CAUSE' ? { dueDate: st.dueDate } : {}), ...(st.stage === 'ACTION' ? { action: st.action } : {}), version: c.rowVersion }), t('dsc.stepped'));
    if (r) setSt({ ...st, text: '', dueDate: '' });
  };
  const respond = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkAnswer(answer);
    if (Object.keys(local).length) { refuse('respond', local); return; }
    if (!window.confirm(t('dsc.answerAsk', { no: c.docNo }))) return;
    if (await run('respond', () => ext.caseRespond(c.id, answer.trim()), t('dsc.answered'))) setAnswer('');
  };
  const labels = { employeeId: t('list.employee'), incidentDate: t('dsc.date'), incident: t('dsc.incident'), stage: t('dsc.next'), dueDate: t('dsc.dueDate'), text: t('dsc.text'), answer: t('dsc.answer'), action: t('dsc.action') };
  const summary = (where, testid) => (error?.where === where || (!error?.where && where === 'page') ? (
    <div className="hr-full"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.text, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} /></div>
  ) : null);
  const busyLabel = (k, label) => (busy === k ? t('act.working') : label);
  const onMine = window.location.pathname === '/disciplinary/mine';
  const links = [['hr.disciplinary.view', '/disciplinary', t('dsc.title')], ['hr.separation.view', '/disciplinary/mine', t('dsc.mine')]].filter(([p, to]) => perms.includes(p) && to !== (onMine ? '/disciplinary/mine' : '/disciplinary'));
  return (
    <section aria-labelledby="dc-title" data-testid="disciplinary" className="hr-cls hr-workspace">
      <PageHeader id="dc-title" title={onMine ? t('dsc.mine') : t('dsc.title')} />
      <p className="muted small">{canManage && !onMine ? t('dsc.restricted') : t('dsc.yours')}</p>
      {!q.isPending && !q.isError && <AsOf query={q} t={t} testid="dc-asof" />}
      {error && !['create', 'step', 'respond'].includes(error.where) && <FormSummary title={error.form} items={[]} correlationId={error.correlationId} correlationLabel={t('cls.correlationId')} testid="dc-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="dc-note">{note}</p>}
      {canManage && !onMine && !adding && <div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => { setError(null); setAdding(true); }} data-testid="dc-new"><Truncate text={t('dsc.open')} /></button></div>}
      {adding && (
        <form className="mdm-panel mdm-fields" noValidate onSubmit={create} data-testid="dc-form" aria-label={t('dsc.open')}>
          <h3><Truncate text={t('dsc.open')} lines={2} /></h3>
          {summary('create', 'dc-summary')}
          <LookupField id={IDS.employeeId} label={labels.employeeId} lookup="hr/employees" value={v.employeeId} onChange={(x) => setV({ ...v, employeeId: x })} error={error?.where === 'create' ? error.fields?.employeeId : undefined} required />
          <Field label={labels.incidentDate} name="incidentDate" error={error?.where === 'create' ? error : null}><input id={IDS.incidentDate} type="date" max={today} value={v.incidentDate} onChange={(e) => setV({ ...v, incidentDate: e.target.value })} data-testid="dc-date" /></Field>
          <Field label={t('dsc.category')} name="category" error={null}><select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} data-testid="dc-category">{CATS.map((k) => <option key={k} value={k}>{t(`dcat.${k}`)}</option>)}</select></Field>
          <Field label={t('dsc.severity')} name="severity" error={null}><select value={v.severity} onChange={(e) => setV({ ...v, severity: e.target.value })} data-testid="dc-severity">{['MINOR', 'MAJOR', 'GROSS'].map((k) => <option key={k} value={k}>{t(`sev.${k}`)}</option>)}</select></Field>
          <Field label={labels.incident} name="incident" error={error?.where === 'create' ? error : null} hint={t('dsc.incidentHint')}><textarea id={IDS.incident} rows="4" maxLength={4000} value={v.incident} onChange={(e) => setV({ ...v, incident: e.target.value })} required data-testid="dc-incident" /></Field>
          <ActionBar><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAdding(false); setError(null); }} data-testid="dc-form-close"><Truncate text={t('act.close')} /></button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="dc-create"><Truncate text={busyLabel('create', t('dsc.save'))} /></button></ActionBar>
        </form>
      )}
      {q.isPending ? <Skeleton label={t('dsc.title')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : list.length === 0 ? <EmptyState title={t('dsc.none')} message={canManage && !onMine ? t('dsc.noneHint') : ''} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('dsc.title')}>
          <table className="grid" data-testid="dc-table"><thead><tr><th>{t('dsc.case')}</th><th>{t('list.employee')}</th><th>{t('dsc.category')}</th><th>{t('dsc.severity')}</th><th>{t('sep.status')}</th></tr></thead>
            <tbody>{list.map((x) => (
              <tr key={x.id} data-testid="dc-row" data-status={x.status} data-id={x.id} aria-current={x.id === open ? 'true' : undefined}><th scope="row" data-label={t('dsc.case')}><button type="button" className="link-button" aria-pressed={x.id === open} onClick={() => { if (x.id !== open) { setError(null); setNote(null); } setOpen(x.id); }} data-testid="dc-open">{x.docNo}</button></th><td data-label={t('list.employee')}><Truncate text={x.employee} /> <span className="muted small">{x.employeeCode}</span></td><td data-label={t('dsc.category')}>{t(`dcat.${x.category}`)}</td><td data-label={t('dsc.severity')}>{t(`sev.${x.severity}`)}</td><td data-label={t('sep.status')}><StatusBadge status={TONE[x.status]} label={t(`cs.${x.status}`)} /></td></tr>))}</tbody></table>
        </div>
      )}
      {open && !q.isPending && !q.isError && !c && <p className="muted" role="status" data-testid="dc-gone">{t('dsc.gone')}</p>}
      {c && (
        <div className="mdm-panel" data-testid="dc-case" data-id={c.id}>
          <h2>{c.docNo} · {c.employee} <StatusBadge status={TONE[c.status]} label={t(`cs.${c.status}`)} /></h2>
          <p className="muted small">{t(`dcat.${c.category}`)} · {t(`sev.${c.severity}`)} · {t('dsc.on', { date: c.incidentDate })}</p>
          {c.incident && <p data-testid="dc-incident-text">{c.incident}</p>}
          {c.responseDue && <p className={c.status === 'SHOW_CAUSE' && c.responseDue < today ? 'field-error' : 'muted'} data-testid="dc-due-line">{t('dsc.answerBy', { date: c.responseDue })}</p>}
          <ol className="mdm-list" data-testid="dc-timeline">{c.actions.map((a, i) => <li key={i}><span className="muted small">{whenIST(a.at)} · {t(`stage.${a.stage}`)} · {a.by}</span>{a.text ? <><br />{a.text}</> : null}{a.outcome ? <strong> · {t(`act2.${a.outcome}`)}</strong> : null}</li>)}</ol>
          {c.can.respond && (
            <form className="mdm-fields" noValidate onSubmit={respond} data-testid="dc-respond" aria-label={t('dsc.answer')}>
              {summary('respond', 'dc-summary')}
              <Field label={labels.answer} name="answer" error={error?.where === 'respond' ? error : null} hint={t('dsc.answerHint')}><textarea id={IDS.answer} rows="4" maxLength={4000} value={answer} onChange={(e) => setAnswer(e.target.value)} required data-testid="dc-answer" /></Field>
              <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'respond'} data-testid="dc-answer-send"><Truncate text={busyLabel('respond', t('act.send'))} /></button></ActionBar>
            </form>
          )}
          {c.can.manage && (
            <form className="mdm-fields" noValidate onSubmit={step} data-testid="dc-step" aria-label={t('dsc.next')}>
              {summary('step', 'dc-summary')}
              <Field label={labels.stage} name="stage" error={null}><select id={IDS.stage} value={st.stage} onChange={(e) => setSt({ ...st, stage: e.target.value })} data-testid="dc-stage">{STEPS.map((k) => <option key={k} value={k}>{t(`step.${k}`)}</option>)}</select></Field>
              {st.stage === 'SHOW_CAUSE' && <Field label={labels.dueDate} name="dueDate" error={error?.where === 'step' ? error : null}><input id={IDS.dueDate} type="date" min={today} value={st.dueDate} onChange={(e) => setSt({ ...st, dueDate: e.target.value })} required data-testid="dc-due" /></Field>}
              {st.stage === 'ACTION' && <Field label={labels.action} name="action" error={null}><select value={st.action} onChange={(e) => setSt({ ...st, action: e.target.value })} data-testid="dc-action">{ACTIONS.map((k) => <option key={k} value={k}>{t(`act2.${k}`)}</option>)}</select></Field>}
              <Field label={labels.text} name="text" error={error?.where === 'step' ? error : null}><textarea id={IDS.text} rows="3" maxLength={4000} value={st.text} onChange={(e) => setSt({ ...st, text: e.target.value })} required data-testid="dc-text" /></Field>
              <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'step'} data-testid="dc-step-go"><Truncate text={busyLabel('step', t('dsc.record'))} /></button></ActionBar>
            </form>
          )}
          <div className="actions"><button type="button" className="btn" onClick={() => { setOpen(null); setError(null); }} data-testid="dc-case-close"><Truncate text={t('act.close')} /></button></div>
        </div>
      )}
      {links.length > 0 && <p className="small hr-links" data-testid="dc-links">{links.map(([p, to, label], i) => <span key={p}>{i > 0 && ' · '}<Link to={to}><Truncate text={label} /></Link></span>)}</p>}
    </section>
  );
}
