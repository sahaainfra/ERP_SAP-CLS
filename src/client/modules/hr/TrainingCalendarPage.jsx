import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, trn } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import FormSummary from './FormSummary.jsx';
import AsOf from './AsOf.jsx';
import { writeParam } from './hrAddress.js';

// Training Calendar (HR, part 07.10, FR-01): the board of training sessions of a month. A session still being planned (a draft or returned) is dragged to another day, or moved with the date field of the list below it for those who do not drag;
// the server checks the move like a save and refuses the sessions that are open or approved (they are locked). A move can be undone. "Plan session" makes a draft; an internal session opens for nomination when it is sent, an external
// one with a fee goes to the manager and the HR manager. Print and CSV honour the month shown.
// P233: the month and the open form of a new session are in the address (`month=`, `new=1`); a session is moved from the list with its date and a Move button (not on each key of the date), one
// move at a time, and a move can be undone; what is wrong with a new session is said in a summary at the top before anything is sent, with the values kept; saving shows it is working and cannot be
// pressed twice; closing a form with changes asks first; the board is dated in India time; 44 px; the texts in en, hi and te.
export const SESSION_TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'ACTIVE', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', COMPLETED: 'COMPLETED' };
const pad = (n) => String(n).padStart(2, '0');
const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`; };
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };
/** The month the address asks for (yyyy-mm), or this month in India. */
export const calMonthOf = (search) => { const m = new URLSearchParams(search).get('month'); return m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : dayIST(0).slice(0, 7); };
export default function TrainingCalendarPage() {
  const t = useT('trn');
  const columns = useMemo(() => [
    { key: 'docNo', label: t('s.session') },
    { key: 'course', label: t('s.course') },
    { key: 'startAt', label: t('s.starts'), type: 'date' },
    { key: 'venue', label: t('s.venue') },
    { key: 'seatsTaken', label: t('s.seats'), type: 'number' },
    { key: 'status', label: t('s.status'), ...statusOptions(SESSION_TONE, code => t(`status.${code}`)) },
  ], [t]);
  usePageTitle(t('cal.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const [month, setMonth0] = useState(() => calMonthOf(window.location.search));
  const setMonth = (m) => { setMonth0(m); writeParam('month', m, dayIST(0).slice(0, 7)); };
  const [adding, setAdding0] = useState(() => new URLSearchParams(window.location.search).get('new') === '1');
  const setAdding = (o) => { setAdding0(o); writeParam('new', o ? '1' : ''); };
  const [note, setNote] = useState(null); const [error, setError] = useState(null); const [undo, setUndo] = useState(null); const [busy, setBusy] = useState(false); const [to_, setTo] = useState({});
  const from = `${month}-01`; const to = monthEnd(month);
  const q = useQuery({ queryKey: ['trn', 'calendar', month], queryFn: () => trn.calendar(from, to), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('cal.title')} permission="hr.session.view" />;
  const rows = q.data ?? [];
  const days = Array.from({ length: Number(to.slice(8)) }, (_, i) => `${month}-${pad(i + 1)}`);
  const firstDow = (new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7;
  const bySession = (d) => rows.filter((s) => s.startAt.slice(0, 10) === d);
  const move = async (s, day) => {
    if (busy || !day) return;
    setError(null); setNote(null);
    if (s.startAt.slice(0, 10) === day) return;
    const shift = (v) => `${day}T${v.slice(11)}`;
    setBusy(true);
    try { await trn.sessionAct(s.id, 'reschedule', { startAt: shift(s.startAt), endAt: shift(s.endAt) }); setUndo({ id: s.id, startAt: s.startAt, endAt: s.endAt }); setNote(t('cal.moved', { no: s.docNo, day })); setTo({}); qc.invalidateQueries({ queryKey: ['trn'] }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const doUndo = async () => { if (!undo || busy) return; setBusy(true); try { await trn.sessionAct(undo.id, 'reschedule', { startAt: undo.startAt, endAt: undo.endAt }); setUndo(null); setNote(t('cal.undone')); qc.invalidateQueries({ queryKey: ['trn'] }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); } };
  return (
    <section aria-labelledby="tc-title" data-testid="training-calendar" className="hr-cls hr-workspace">
      <PageHeader id="tc-title" title={t('cal.title')} />
      <div className="actions-row no-print">
        <button type="button" className="btn" onClick={() => setMonth(shiftMonth(month, -1))} data-testid="tcal-prev" aria-label={t('cal.prev')}>‹</button>
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={t('cal.month')} data-testid="tcal-month" />
        <button type="button" className="btn" onClick={() => setMonth(shiftMonth(month, 1))} data-testid="tcal-next" aria-label={t('cal.next')}>›</button>
        {perms.includes('hr.session.create') && <button type="button" className="btn btn-primary" onClick={() => setAdding(true)} data-testid="tcal-new"><Truncate text={t('cal.plan')} /></button>}
        {perms.includes('hr.session.export') && <a className="btn" href={`/api/v1/hr/sessions/export?format=csv&filter[startAt][gte]=${from}`} data-testid="tcal-export"><Truncate text={t('cal.export')} /></a>}
        <button type="button" className="btn" onClick={() => window.print()} data-testid="tcal-print"><Truncate text={t('cal.print')} /></button>
      </div>
      <ul className="trn-legend" aria-label={t('cal.legend')}>{Object.keys(SESSION_TONE).map((k) => <li key={k}><StatusBadge status={SESSION_TONE[k]} label={t(`status.${k}`)} /></li>)}</ul>
      {error?.form && <p className="field-error" role="alert" data-testid="tcal-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="tcal-note">{note} {undo && <button type="button" className="btn btn-small" onClick={doUndo} disabled={busy} data-testid="tcal-undo"><Truncate text={t('cal.undo')} /></button>}</p>}
      {adding && perms.includes('hr.session.create') && <SessionForm close={() => setAdding(false)} />}
      {q.isPending ? <Skeleton label={t('cal.title')} rows={6} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <AsOf query={q} t={t} testid="tcal-asof" />
          <div className="trn-cal" role="grid" aria-label={month} data-testid="tcal-grid">
            <div role="row" className="trn-week">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="trn-dow" role="columnheader">{t(`dow.${d}`)}</div>)}</div>
            {weeks(firstDow, days).map((week, w) => <div key={`w${w}`} role="row" className="trn-week">{week.map((d, i) => d === null ? <div key={`b${w}-${i}`} className="trn-blank" role="gridcell" /> : (
              <div key={d} className={`trn-day${bySession(d).length ? ' trn-has' : ''}`} role="gridcell" data-day={d} onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const s = rows.find((x) => x.id === Number(e.dataTransfer.getData('text/plain'))); if (s) move(s, d); }}>
                <span className="trn-date">{Number(d.slice(8))}</span>
                {bySession(d).map((s) => (
                  <a key={s.id} href={`/training/session?id=${s.id}`} onClick={(e) => { e.preventDefault(); navigateTo(`/training/session?id=${s.id}`); }} className={`trn-chip trn-${SESSION_TONE[s.status].toLowerCase()}`}
                    draggable={s.can.reschedule} onDragStart={(e) => e.dataTransfer.setData('text/plain', String(s.id))} data-testid="tcal-chip" data-status={s.status} title={`${s.docNo} · ${t(`status.${s.status}`)}`}>
                    <span>{s.startAt.slice(11, 16)} <Truncate text={s.course} /></span>
                  </a>
                ))}
              </div>
            ))}</div>)}
          </div>
          <h2 className={rows?.length ? 'sr-only' : undefined}>{t('cal.list')}</h2>
          {rows.length === 0 ? <div data-testid="tcal-none"><EmptyState compact title={t('cal.none')} /></div> : (
            <PlainTable title={t('cal.list')} rows={rows} testId="tcal-table" actions={t('cal.move')} columns={columns}>
              {(s) => (
                  <tr key={s.id} data-testid="tcal-row" data-status={s.status}>
                    <th scope="row" data-label={t('s.session')}><Link to={`/training/session?id=${s.id}`}>{s.docNo}</Link></th><td data-label={t('s.course')}><Truncate text={s.course} /></td><td data-label={t('s.starts')}>{s.startAt.replace('T', ' ')}</td>
                    <td data-label={t('s.venue')}>{s.venue ?? '—'}</td><td data-label={t('s.seats')}>{s.seatsTaken}/{s.capacity}</td><td data-label={t('s.status')}><StatusBadge status={SESSION_TONE[s.status]} label={t(`status.${s.status}`)} /></td>
                    <td data-label={t('cal.move')}>{s.can.reschedule && <span className="hr-said"><input type="date" aria-label={t('cal.moveTo', { no: s.docNo })} value={to_[s.id] ?? s.startAt.slice(0, 10)} onChange={(e) => setTo({ ...to_, [s.id]: e.target.value })} data-testid="tcal-move" /><button type="button" className="btn btn-small" disabled={busy || !to_[s.id] || to_[s.id] === s.startAt.slice(0, 10)} aria-busy={busy} onClick={() => move(s, to_[s.id])} data-testid="tcal-move-go"><Truncate text={t('cal.moveGo')} /></button></span>}</td>
                  </tr>)}
            </PlainTable>
          )}
        </>
      )}
    </section>
  );
}

// Part 30.07: the month grid in rows of seven (axe aria-required-children), blanks before the first day as empty cells.
const weeks = (firstDow, days) => { const cells = [...Array(firstDow).fill(null), ...days]; return Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => cells.slice(w * 7, w * 7 + 7)); };

const SF_IDS = { courseId: 'sf-f-course', startAt: 'sf-f-start', endAt: 'sf-f-end', trainer: 'sf-f-trainer', venue: 'sf-f-venue', capacity: 'sf-f-capacity', cost: 'sf-f-cost', projectId: 'sf-project', siteId: 'sf-site' };
/** What is wrong with a session before it is sent: a course, a start, an end after the start, a capacity of at least 1 and, for an external course, a fee of 0 or more. Returns { field: code }. */
export function checkSession(v, external = false) {
  const out = {};
  if (!v.courseId) out.courseId = 'course';
  if (!v.startAt) out.startAt = 'start';
  if (!v.endAt) out.endAt = 'end'; else if (v.startAt && v.endAt <= v.startAt) out.endAt = 'order';
  if (!(Number.isInteger(Number(v.capacity)) && Number(v.capacity) >= 1)) out.capacity = 'capacity';
  if (external && !(Number(v.cost || 0) >= 0)) out.cost = 'cost';
  return out;
}
export function SessionForm({ close, existing = null }) {
  const t = useT('trn');
  const qc = useQueryClient();
  const courses = useQuery({ queryKey: ['trn', 'courses'], queryFn: trn.courses, retry: false });
  const [v, setV] = useState(() => existing ? { courseId: String(existing.courseId), startAt: existing.startAt, endAt: existing.endAt, trainer: existing.trainer ?? '', venue: existing.venue ?? '', capacity: String(existing.capacity), cost: String(existing.cost ?? 0), projectId: existing.projectId ? String(existing.projectId) : '', siteId: existing.siteId ? String(existing.siteId) : '' } : { courseId: '', startAt: `${dayIST(1)}T09:00`, endAt: `${dayIST(1)}T17:00`, trainer: '', venue: '', capacity: '20', cost: '0', projectId: '', siteId: '' });
  const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const [dirty, setDirty] = useState(false);
  const set = (p) => { setDirty(true); setV((x) => ({ ...x, ...p })); };
  const chosen = (courses.data ?? []).find((c) => String(c.id) === v.courseId);
  const labels = { courseId: t('s.course'), startAt: t('s.starts'), endAt: t('s.ends'), trainer: t('s.trainer'), venue: t('s.venue'), capacity: t('s.capacity'), cost: t('s.fee'), projectId: t('s.project'), siteId: t('s.site') };
  const shut = () => { if (!dirty || window.confirm(t('sf.leaveAsk'))) close(); };
  const go = async (submit) => {
    if (busy) return;
    const local = checkSession(v, chosen?.mode === 'EXTERNAL');
    if (Object.keys(local).length) { setError({ form: t('sf.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`sf.check.${m}`)])) }); return; }
    setBusy(submit ? 'send' : 'save'); setError(null);
    const body = { courseId: Number(v.courseId), startAt: v.startAt, endAt: v.endAt, trainer: v.trainer.trim() || null, venue: v.venue.trim() || null, capacity: Number(v.capacity), cost: chosen?.mode === 'EXTERNAL' ? Number(v.cost || 0) : 0, projectId: v.projectId ? Number(v.projectId) : null, siteId: v.siteId ? Number(v.siteId) : null };
    try {
      const s = existing ? await trn.updateSession(existing.id, { ...body, version: existing.rowVersion }) : await trn.createSession({ ...body, submit });
      if (existing && submit) await trn.sessionAct(existing.id, 'submit', {});
      qc.invalidateQueries({ queryKey: ['trn'] }); if (existing) close(); else navigateTo(`/training/session?id=${s.id}`, { force: true });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };
  return (
    <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); go(false); }} data-testid="session-form" aria-label={existing ? t('act.edit') : t('cal.plan')}>
      <div className="hr-full" data-testid="sf-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [SF_IDS[k] ?? SF_IDS.courseId, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('sf.reference')} testid="sf-summary" /></div>
      <Field label={t('s.course')} name="courseId" error={error}><select value={v.courseId} onChange={(e) => set({ courseId: e.target.value })} id="sf-f-course" required data-testid="sf-course"><option value="">{t('s.pick')}</option>{(courses.data ?? []).filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.title} ({t(`mode.${c.mode}`)})</option>)}</select></Field>
      <Field label={t('s.starts')} name="startAt" error={error}><input type="datetime-local" value={v.startAt} onChange={(e) => set({ startAt: e.target.value })} id="sf-f-start" required data-testid="sf-start" /></Field>
      <Field label={t('s.ends')} name="endAt" error={error}><input type="datetime-local" value={v.endAt} onChange={(e) => set({ endAt: e.target.value })} id="sf-f-end" required data-testid="sf-end" /></Field>
      <Field label={t('s.trainer')} name="trainer" error={error}><input value={v.trainer} maxLength={100} onChange={(e) => set({ trainer: e.target.value })} id="sf-f-trainer" data-testid="sf-trainer" /></Field>
      <Field label={t('s.venue')} name="venue" error={error}><input value={v.venue} maxLength={150} onChange={(e) => set({ venue: e.target.value })} id="sf-f-venue" data-testid="sf-venue" /></Field>
      <LookupField id="sf-project" label={t('s.project')} lookup="iam/projects" value={v.projectId} onChange={(x) => set({ projectId: x, siteId: '' })} />
      <LookupField id="sf-site" label={t('s.site')} lookup="iam/sites" parent={v.projectId || undefined} parentLabel="project" value={v.siteId} onChange={(x) => set({ siteId: x })} />
      <Field label={t('s.capacity')} name="capacity" error={error}><input type="number" min="1" value={v.capacity} onChange={(e) => set({ capacity: e.target.value })} id="sf-f-capacity" required data-testid="sf-capacity" /></Field>
      {chosen?.mode === 'EXTERNAL' && <Field label={t('s.fee')} name="cost" error={error} hint={t('s.feeHint')}><input type="number" min="0" step="0.01" value={v.cost} onChange={(e) => set({ cost: e.target.value })} id="sf-f-cost" data-testid="sf-cost" /></Field>}
      <ActionBar><button type="button" className="btn" onClick={shut} data-testid="sf-close"><Truncate text={t('act.close')} /></button><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="sf-save"><Truncate text={busy === 'save' ? t('sf.saving') : t('act.saveDraft')} /></button>{!existing && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => go(true)} data-testid="sf-send"><Truncate text={busy === 'send' ? t('sf.sending') : t('act.saveSend')} /></button>}</ActionBar>
    </form>
  );
}
