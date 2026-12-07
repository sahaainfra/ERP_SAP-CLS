import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo } from '../core/pages/ui.jsx';
import { TYPES, bd, dayIST } from './api.js';
import { checkInteraction } from './checks.js';
import { FormSummary, eventWords, whenIST } from './cls.js';

/** The query of the address, followed when a page moves to another record of the same route (the shell re-renders only when the path changes). */
export function useSearch() {
  const [search, setSearch] = useState(window.location.search);
  useEffect(() => { const on = () => setSearch(window.location.search); window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); }, []);
  return new URLSearchParams(search);
}

/** The tabs of an object page (Details, Interactions, Documents, Approvals, Timeline, Related): a tab list a keyboard can walk with the arrow keys. */
export function Tabs({ tabs, active, onChange, label }) {
  const t = useT('bd');
  const move = (e, i) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length; onChange(tabs[n]); document.getElementById(`tab-${tabs[n]}`)?.focus(); } };
  return (
    <div role="tablist" aria-label={label} className="tabs no-print" data-testid="tabs">
      {tabs.map((k, i) => <button key={k} id={`tab-${k}`} type="button" role="tab" aria-selected={active === k} tabIndex={active === k ? 0 : -1} className={`btn${active === k ? ' btn-primary' : ''}`} onClick={() => onChange(k)} onKeyDown={(e) => move(e, i)} data-testid={`tab-${k}`}>{t(`tab.${k}`)}</button>)}
    </div>
  );
}

/** FR-03: the interactions of a lead, an opportunity or a client, and the form to log one with its next action (which makes a reminder task).
 * P265/P269: what is wrong (what happened in at least 3 characters, a date not after today, a next action's date without the action or before the interaction) is said in a summary before anything
 * is sent, each line moving to its field, with the server's refusals, and what was typed stays; removing an interaction asks first; one action at a time, the button saying it is working. */
const INT_IDS = { type: 'int-f-type', date: 'int-f-date', participants: 'int-f-participants', notes: 'int-f-notes', emailRef: 'int-f-email', nextAction: 'int-f-next', nextActionDate: 'int-f-next-date' };
export function InteractionsPanel({ entity, entityId, canLog }) {
  const t = useT('bd');
  const qc = useQueryClient();
  const key = ['bd', 'interactions', entity, entityId];
  const q = useQuery({ queryKey: key, queryFn: () => bd.interactions(entity, entityId), retry: false });
  const blank = { type: 'CALL', date: dayIST(0), participants: '', notes: '', emailRef: '', nextAction: '', nextActionDate: '' };
  const [v, setV] = useState(blank); const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  /** One action at a time; its result said above the list. Resolves true when the server took it. */
  const run = async (k, fn, done) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(k); setError(null); setNote(null);
    try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['bd'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const labels = { type: t('int.type'), date: t('int.date'), participants: t('int.participants'), notes: t('int.notes'), emailRef: t('int.emailRef'), nextAction: t('int.next'), nextActionDate: t('int.nextDate') };
  const submit = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkInteraction(v, dayIST(0));
    if (Object.keys(local).length) { setNote(null); setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); return; }
    if (await run('log', () => bd.logInteraction({ entity, entityId, type: v.type, date: v.date, participants: v.participants.split(',').map((x) => x.trim()).filter(Boolean), notes: v.notes.trim(), emailRef: v.emailRef.trim() || null, nextAction: v.nextAction.trim() || null, nextActionDate: v.nextActionDate || null }), t('int.logged'))) setV(blank);
  };
  const remove = (x) => { if (busyRef.current || !window.confirm(t('int.removeAsk', { what: `${t(`itype.${x.type}`)} · ${x.date}` }))) return; run(`remove-${x.id}`, () => bd.removeInteraction(x.id), t('int.removed')); };
  return (
    <div data-testid="interactions">
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [INT_IDS[k] ?? INT_IDS.notes, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="int-error" />
      {note && <p className="mdm-banner" role="status" data-testid="int-note">{note}</p>}
      {canLog && (
        <form className="mdm-panel mdm-fields no-print" noValidate onSubmit={submit} data-testid="int-form" aria-label={t('int.log')}>
          <h3>{t('int.log')}</h3>
          <Field label={labels.type} name="type" error={error}><select id={INT_IDS.type} value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })} data-testid="int-type">{TYPES.map((k) => <option key={k} value={k}>{t(`itype.${k}`)}</option>)}</select></Field>
          <Field label={labels.date} name="date" error={error}><input id={INT_IDS.date} type="date" value={v.date} max={dayIST(0)} onChange={(e) => setV({ ...v, date: e.target.value })} data-testid="int-date" /></Field>
          <Field label={labels.participants} name="participants" error={error} hint={t('int.participantsHint')}><input id={INT_IDS.participants} value={v.participants} onChange={(e) => setV({ ...v, participants: e.target.value })} data-testid="int-participants" /></Field>
          <Field label={labels.notes} name="notes" error={error}><textarea id={INT_IDS.notes} rows="3" value={v.notes} maxLength={2000} onChange={(e) => setV({ ...v, notes: e.target.value })} required data-testid="int-notes" /></Field>
          {v.type === 'EMAIL' && <Field label={labels.emailRef} name="emailRef" error={error}><input id={INT_IDS.emailRef} value={v.emailRef} maxLength={120} onChange={(e) => setV({ ...v, emailRef: e.target.value })} data-testid="int-email" /></Field>}
          <Field label={labels.nextAction} name="nextAction" error={error}><input id={INT_IDS.nextAction} value={v.nextAction} maxLength={200} onChange={(e) => setV({ ...v, nextAction: e.target.value })} data-testid="int-next" /></Field>
          <Field label={labels.nextActionDate} name="nextActionDate" error={error}><input id={INT_IDS.nextActionDate} type="date" value={v.nextActionDate} min={v.date} onChange={(e) => setV({ ...v, nextActionDate: e.target.value })} data-testid="int-next-date" /></Field>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'log'} data-testid="int-save">{busy === 'log' ? t('cls.working') : t('int.save')}</button></div>
        </form>
      )}
      {q.isPending ? <Skeleton label={t('tab.interactions')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.rows.length === 0 ? <EmptyState title={t('int.none')} message={canLog ? t('int.noneHint') : ''} /> : (
        <ul className="mdm-list" data-testid="int-list">{q.data.rows.map((x) => (
          <li key={x.id} data-testid="int-row" data-type={x.type}>
            <strong>{t(`itype.${x.type}`)}</strong> · {x.date} · <span className="muted small">{x.createdBy}{x.fromLead ? ` · ${t('int.fromLead')}` : ''}{x.participants.length ? ` · ${x.participants.join(', ')}` : ''}</span>
            <p>{x.notes}</p>
            {x.nextAction && <p className={x.overdue ? 'field-error' : 'muted'} data-testid="int-next-row">{t('int.nextLabel')}: {x.nextAction} · {x.nextActionDate}{x.nextDone ? ` · ${t('int.done')}` : ''}</p>}
            <div className="actions no-print">
              {x.can.done && <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `done-${x.id}`} onClick={() => run(`done-${x.id}`, () => bd.interactionDone(x.id), t('int.markedDone'))} data-testid="int-done">{busy === `done-${x.id}` ? t('cls.working') : t('int.markDone')}</button>}
              {x.can.edit && <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `remove-${x.id}`} onClick={() => remove(x)} data-testid="int-remove">{busy === `remove-${x.id}` ? t('cls.working') : t('int.remove')}</button>}
            </div>
          </li>))}</ul>
      )}
    </div>
  );
}

/** The approval history, the pipeline moves and the amendments of a record; each time in India time (P265, P269). */
export function TimelinePanel({ load, kind }) {
  const t = useT('bd');
  const q = useQuery({ queryKey: ['bd', 'history', kind], queryFn: load, retry: false });
  if (q.isPending) return <Skeleton label={t('tab.timeline')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const approvals = [...(d.approvals ?? []), ...(d.awardApprovals ?? [])];
  return (
    <div data-testid="timeline">
      <h2>{t('tab.approvals')}</h2>
      {approvals.length === 0 ? <p className="muted">{t('tl.noApprovals')}</p> : <ul className="mdm-list" data-testid="tl-approvals">{approvals.map((a, i) => <li key={i}><strong>{eventWords(a.event)}</strong> · {a.actor}{a.step_code ? ` · ${a.step_code}` : ''} · <span className="muted small">{whenIST(a.at)}</span>{a.comment ? <><br />{a.comment}</> : null}</li>)}</ul>}
      {d.stages && <><h2>{t('tl.stages')}</h2><ul className="mdm-list" data-testid="tl-stages">{d.stages.map((s, i) => <li key={i}>{s.fromStage ? `${t(`stage.${s.fromStage}`)} → ` : ''}<strong>{t(`stage.${s.toStage}`)}</strong> · {s.probability}% · {s.by} · <span className="muted small">{whenIST(s.at)}</span>{s.reason ? <><br />{s.reason}</> : null}</li>)}</ul></>}
      <h2>{t('tl.audit')}</h2>
      <ul className="mdm-list">{d.audit.map((a, i) => <li key={i}>{eventWords(a.action)} · {a.actor} · <span className="muted small">{whenIST(a.at)}</span>{a.reason ? ` · ${a.reason}` : ''}</li>)}</ul>
    </div>
  );
}
