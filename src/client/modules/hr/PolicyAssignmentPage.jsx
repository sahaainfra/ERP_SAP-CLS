import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDate } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { DAY_TYPES, WEEKDAYS, att, dayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Policy Assignment (HR, part 07.04, FR-05 and FR-06): the configuration of what governs attendance. The hierarchy is the company default, then a site, a crew and an employee override, each with effective dates; the most specific one
// that says something about the policy, the shift, the weekly off or the holiday calendar wins, attribute by attribute. A new assignment of the same place ends the one before it the day before. "Who gets what" resolves any person on any day
// and names the level each part came from. The attendance period (calendar month, or from a start day such as the 26th) and its closing are below; a closed period is never recalculated.
// P202: "show ended" and the person and day of "Who gets what" are in the address (`ended=1`, `emp=`, `on=`), so a reload or a shared link shows the same answer; the form says what is missing in a summary at the top,
// each line a link to its field, with the server's refusals in it, and keeps what was typed; ending an assignment or closing a period asks first; an action shows it is working and cannot be pressed twice;
// the time the assignments were read is shown; 44 px targets; the texts in en, hi and te.
const LEVELS = [['COMPANY', 'Company default'], ['SITE', 'Sites'], ['CREW', 'Crews'], ['EMPLOYEE', 'Employee overrides']];
/** What is wrong with an assignment before it is sent: the site, crew or employee it is for, a start date, an end not before the start, and something to assign. */
export function checkAssignment(v) {
  const out = {};
  if (v.scopeType !== 'COMPANY' && !v.scopeId) out.scopeId = 'scope';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.effectiveFrom)) out.effectiveFrom = 'from';
  else if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) out.effectiveTo = 'to';
  if (!v.policyCode && !v.shiftId && !v.offOn && !v.calendarId) out.policyCode = 'nothing';
  return out;
}
const IDS = { scopeType: 'pa-f-scope', scopeId: 'pa-scope-id', policyCode: 'pa-f-policy', shiftId: 'pa-f-shift', holidayCalendarId: 'pa-f-cal', effectiveFrom: 'pa-f-from', effectiveTo: 'pa-f-to', reason: 'pa-f-reason', weeklyOff: 'pa-off-on' };
const offText = (o) => (!o ? '—' : o.type === 'ROTATIONAL' ? translate('hr', 'policyAssignment.rotation', { n: o.cycle.length, date: o.anchor }) : `${o.days.map((d) => optionLabel(WEEKDAYS[d][1])).join(', ') || translate('hr', 'people.none')}${o.nthSaturdayOff?.length ? translate('hr', 'policyAssignment.saturdays', { days: o.nthSaturdayOff.join(translate('hr', 'people.and')) }) : ''}`);
export default function PolicyAssignmentPage() {
  const t = useT('hr');
  usePageTitle(t('policyAssignment.policyAssignment'));
  const qc = useQueryClient();
  const [ended, setEnded0] = useState(() => new URLSearchParams(window.location.search).get('ended') === '1');
  useEffect(() => { const back = () => setEnded0(new URLSearchParams(window.location.search).get('ended') === '1'); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setEnded = (on) => { setEnded0(on); writeParam('ended', on ? '1' : ''); };
  const q = useQuery({ queryKey: ['hr', 'att-assign', ended], queryFn: () => att.assignments.list({ includeEnded: ended }), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr'] });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.attendanceAssignments')} permission="att.assignment.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <section aria-labelledby="pa-title" data-testid="policy-assignment" className="hr-cls hr-workspace">
      <PageHeader id="pa-title" title={t('policyAssignment.policyAssignment')} />
      {q.data && <p className="muted small hr-asof" data-testid="pa-asof">{t('policyAssignment.shownRead', { n: q.data.length, ...readAt(q.dataUpdatedAt) })}</p>}
      <label className="check"><input type="checkbox" checked={ended} onChange={(e) => setEnded(e.target.checked)} data-testid="pa-ended" />{' '}{t('policyAssignment.showAssignmentsThatHave')}</label>
      {q.isPending ? <Skeleton label={t('policyAssignment.loadingTheAssignments')} rows={4} /> : q.data.length === 0 ? <EmptyState title={t('policyAssignment.nothingIsAssignedYet')} message={t('policyAssignment.emptyHelp')} /> : (
        LEVELS.map(([level]) => { const rows = q.data.filter((a) => a.scopeType === level); return rows.length ? <Level key={level} label={t(`policyAssignment.level.${level}`)} rows={rows} refresh={refresh} /> : null; })
      )}
      <Add refresh={refresh} />
      <Resolve />
      <Period />
      <p className="small hr-links"><Link to="/hr/attendance/shifts"><Truncate text={t('policyAssignment.shifts')} /></Link> · <Link to="/hr/attendance/policies"><Truncate text={t('policyAssignment.attendancePolicies')} /></Link> · <Link to="/hr/attendance/roster"><Truncate text={t('policyAssignment.rosterPlanner')} /></Link></p>
    </section>
  );
}

function Level({ label, rows, refresh }) {
  const t = useT('hr');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const end = async (a) => {
    if (busy || !window.confirm(t('policyAssignment.endConfirm', { scope: a.scope }))) return;
    setError(null); setBusy(true);
    try { await att.assignments.end(a.id, dayIST(0), 'Ended from the assignment page'); refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="grid" data-testid={`pa-level-${rows[0].scopeType}`}><caption>{label}</caption><thead><tr><th>{t('policyAssignment.for')}</th><th>{t('policyAssignment.policy')}</th><th>{t('policyAssignment.shift')}</th><th>{t('policyAssignment.weeklyOff')}</th><th>{t('policyAssignment.holidays')}</th><th>{t('policyAssignment.from')}</th><th>{t('policyAssignment.to')}</th><th><span className="sr-only">{t('policyAssignment.actions')}</span></th></tr></thead>
        <tbody>{rows.map((a) => <tr key={a.id} data-testid="pa-row"><td data-label={t('policyAssignment.for')}>{a.scope}</td><td data-label={t('policyAssignment.policy')}>{a.policyCode ?? '—'}</td><td data-label={t('policyAssignment.shift')}>{a.shift ?? '—'}</td><td data-label={t('policyAssignment.weeklyOff')}>{offText(a.weeklyOff)}</td><td data-label={t('policyAssignment.holidays')}>{a.holidayCalendar ?? '—'}</td>
          <td data-label={t('policyAssignment.from')}>{formatDate(a.effectiveFrom)}{a.when === 'FUTURE' ? " " + t('policyAssignment.later') : ''}</td><td data-label={t('policyAssignment.to')}>{a.effectiveTo ? formatDate(a.effectiveTo) : t('policyAssignment.open')}</td>
          <td data-label={t('policyAssignment.actions')}>{a.when !== 'ENDED' && <button type="button" className="btn btn-small" disabled={busy} aria-busy={busy} onClick={() => end(a)} aria-label={t('policyAssignment.endFor', { scope: a.scope })} data-testid="pa-end"><Truncate text={t('policyAssignment.endToday')} /></button>}</td></tr>)}</tbody></table>
      {error?.form && <p className="field-error" role="alert" data-testid="pa-end-error">{error.form}</p>}
    </div>
  );
}

function Add({ refresh }) {
  const t = useT('hr');
  const codes = useQuery({ queryKey: ['hr', 'att-codes'], queryFn: att.policies.codes, retry: false });
  const shifts = useQuery({ queryKey: ['hr', 'shifts', 'active'], queryFn: att.shifts.active, retry: false });
  const cals = useQuery({ queryKey: ['hr', 'att-cals'], queryFn: att.calendars, retry: false });
  const [v, setV] = useState({ scopeType: 'COMPANY', scopeId: '', policyCode: '', shiftId: '', offOn: true, days: [0], sat: [], calendarId: '', effectiveFrom: dayIST(1), effectiveTo: '', reason: '' });
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => setV((x) => ({ ...x, ...p }));
  const lookup = { SITE: 'iam/sites', CREW: 'hr/crews', EMPLOYEE: 'hr/employees' }[v.scopeType];
  const go = async (e) => {
    e.preventDefault();
    if (busy) return;
    setNote(null);
    const local = checkAssignment(v);
    if (Object.keys(local).length) { setError({ form: t('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`policyAssignment.check.${m}`)])) }); return; }
    setError(null); setBusy(true);
    try {
      await att.assignments.create({ scopeType: v.scopeType, scopeId: v.scopeType === 'COMPANY' ? 0 : Number(v.scopeId), policyCode: v.policyCode || null, shiftId: v.shiftId ? Number(v.shiftId) : null, weeklyOff: v.offOn ? { type: 'FIXED', days: v.days, ...(v.sat.length ? { nthSaturdayOff: v.sat } : {}) } : null, holidayCalendarId: v.calendarId ? Number(v.calendarId) : null, effectiveFrom: v.effectiveFrom, effectiveTo: v.effectiveTo || null, reason: v.reason || null });
      setNote(t('policyAssignment.noteAssigned')); refresh();
    } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const labels = { scopeType: t('policyAssignment.to'), scopeId: v.scopeType === 'SITE' ? t('policyAssignment.site') : v.scopeType === 'CREW' ? t('policyAssignment.crew') : t('policyAssignment.employee'), policyCode: t('policyAssignment.policy'), shiftId: t('policyAssignment.shift'), holidayCalendarId: t('policyAssignment.holidayCalendar'), effectiveFrom: t('policyAssignment.from'), effectiveTo: t('policyAssignment.toEmptyForOpen'), reason: t('policyAssignment.why'), weeklyOff: t('policyAssignment.weeklyOff') };
  const toggle = (list, n) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort());
  return (
    <section className="mdm-panel" aria-labelledby="pa-add" data-testid="pa-add">
      <h2 id="pa-add">{t('policyAssignment.assign')}</h2>
      <form className="mdm-fields" onSubmit={go} noValidate aria-label={t('policyAssignment.assign')}>
        <div data-testid="pa-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'pa-f-scope', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="pa-summary" /></div>
        <Field label={t('policyAssignment.to')} name="scopeType" error={error}><select id="pa-f-scope" value={v.scopeType} onChange={(e) => set({ scopeType: e.target.value, scopeId: '' })} data-testid="pa-scope">{LEVELS.map(([k]) => <option key={k} value={k}>{k === 'COMPANY' ? t('policyAssignment.theCompany') : k === 'SITE' ? t('policyAssignment.aSite') : k === 'CREW' ? t('policyAssignment.aCrew') : t('policyAssignment.anEmployee')}</option>)}</select></Field>
        {lookup && <LookupField id="pa-scope-id" label={v.scopeType === 'SITE' ? t('policyAssignment.site') : v.scopeType === 'CREW' ? t('policyAssignment.crew') : t('policyAssignment.employee')} lookup={lookup} value={v.scopeId} onChange={(x) => set({ scopeId: x })} error={error?.fields?.scopeId} required />}
        <Field label={t('policyAssignment.policy')} name="policyCode" error={error} hint={t('policyAssignment.policyHint')}><select id="pa-f-policy" value={v.policyCode} onChange={(e) => set({ policyCode: e.target.value })} data-testid="pa-policy"><option value="">{t('policyAssignment.noChange')}</option>{(codes.data ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select></Field>
        <Field label={t('policyAssignment.shift')} name="shiftId" error={error}><select id="pa-f-shift" value={v.shiftId} onChange={(e) => set({ shiftId: e.target.value })} data-testid="pa-shift"><option value="">{t('policyAssignment.noChange')}</option>{(shifts.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.startTime}{' '}{t('policyAssignment.to2', { endTime: s.endTime ?? '' })}</option>)}</select></Field>
        <fieldset><legend>{t('policyAssignment.weeklyOff')}</legend>
          <label className="check"><input id="pa-off-on" type="checkbox" checked={v.offOn} onChange={(e) => set({ offOn: e.target.checked })} data-testid="pa-off-on" />{' '}{t('policyAssignment.setTheWeeklyOff')}</label>
          {v.offOn && <div role="group" aria-label={t('policyAssignment.daysOff')}>{WEEKDAYS.map(([n, l]) => <label key={n} className="check"><input type="checkbox" checked={v.days.includes(n)} onChange={() => set({ days: toggle(v.days, n) })} data-testid={`pa-day-${n}`} /> {optionLabel(l)}</label>)}</div>}
          {v.offOn && <div role="group" aria-label={t('policyAssignment.saturdaysOff')}>{[1, 2, 3, 4, 5].map((n) => <label key={n} className="check"><input type="checkbox" checked={v.sat.includes(n)} onChange={() => set({ sat: toggle(v.sat, n) })} />{' '}{t('policyAssignment.saturday', { n: n ?? '' })}</label>)}</div>}</fieldset>
        <Field label={t('policyAssignment.holidayCalendarEmptyThose')} name="holidayCalendarId" error={error}><select id="pa-f-cal" value={v.calendarId} onChange={(e) => set({ calendarId: e.target.value })}><option value="">{t('policyAssignment.noChange')}</option>{(cals.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label={t('policyAssignment.from')} name="effectiveFrom" error={error}><input id="pa-f-from" type="date" value={v.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} data-testid="pa-from" /></Field>
        <Field label={t('policyAssignment.toEmptyForOpen')} name="effectiveTo" error={error}><input id="pa-f-to" type="date" value={v.effectiveTo} onChange={(e) => set({ effectiveTo: e.target.value })} /></Field>
        <Field label={t('policyAssignment.why')} name="reason" error={error}><input id="pa-f-reason" value={v.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} /></Field>
        <ActionBar><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="pa-go"><Truncate text={busy ? t('requisition.working') : t('policyAssignment.assign')} /></button></ActionBar>
      </form>
      {note && <p role="status" className="mdm-banner" data-testid="pa-note">{note}</p>}
    </section>
  );
}

function Resolve() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const [emp, setEmp] = useState(() => sp.get('emp') ?? '');
  const [date, setDate] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(sp.get('on') ?? '') ? sp.get('on') : dayIST(0)));
  const [out, setOut] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const ask = async (e0, d0) => {
    if (!e0) { setError({ form: t('policyAssignment.check.employee') }); setOut(null); return; }
    setError(null); setBusy(true);
    try { setOut(await att.resolve(Number(e0), d0)); writeParam('emp', String(e0)); writeParam('on', d0, dayIST(0)); } catch (x) { setError(errorInfo(x)); setOut(null); } finally { setBusy(false); }
  };
  // a shared link names the person and the day: the answer is shown at once
  useEffect(() => { if (emp) ask(emp, date); }, []);
  const go = (e) => { e.preventDefault(); if (!busy) ask(emp, date); };
  const src = (s) => (s ? (LEVELS.some(([k]) => k === s.level) ? t(`policyAssignment.level.${s.level}`) : s.level.replace('_', ' ').toLowerCase()) : t('policyAssignment.nothingAssigned'));
  return (
    <section className="mdm-panel" aria-labelledby="pa-res" data-testid="pa-resolve">
      <h2 id="pa-res">{t('policyAssignment.whoGetsWhat')}</h2>
      <form className="mdm-fields" onSubmit={go} noValidate aria-label={t('policyAssignment.resolve')}>
        <LookupField id="pa-res-emp" label={t('policyAssignment.employee')} lookup="hr/employees" value={emp} onChange={setEmp} required />
        <Field label={t('policyAssignment.on')} name="date" error={null}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="pa-res-date" /></Field>
        <ActionBar><button type="submit" className="btn" disabled={busy} aria-busy={busy} data-testid="pa-res-go"><Truncate text={busy ? t('requisition.working') : t('policyAssignment.show')} /></button></ActionBar>
      </form>
      {error?.form && <p className="field-error" role="alert" data-testid="pa-res-error">{error.form}</p>}
      {out && (
        <dl className="kv-list" data-testid="pa-res-out">
          <div><dt>{t('policyAssignment.day')}</dt><dd data-testid="pa-res-day">{optionLabel(DAY_TYPES[out.dayType])}{out.holiday ? ` (${out.holiday.name})` : ''}</dd></div>
          <div><dt>{t('policyAssignment.policy')}</dt><dd data-testid="pa-res-policy">{out.policy ? t('policyAssignment.policyLine', { code: out.policy.code, version: out.policy.version, date: formatDate(out.policy.effectiveFrom) }) : t('policyAssignment.none')}{' '}{t('policyAssignment.from2')}{' '}{src(out.sources.policy)}</dd></div>
          <div><dt>{t('policyAssignment.shift')}</dt><dd data-testid="pa-res-shift">{out.shift ? t('policyAssignment.shiftLine', { code: out.shift.code, start: out.shift.startTime, end: out.shift.endTime, night: out.shift.nightShift ? t('policyAssignment.nightNote') : '' }) : t('policyAssignment.none')}{' '}{t('policyAssignment.from2')}{' '}{out.sources.shift?.level === 'ROSTER' ? t('policyAssignment.theRoster') : out.sources.shift?.level === 'ROSTER_CHANGE' ? t('policyAssignment.anApprovedRosterChange') : src(out.sources.shift)}</dd></div>
          <div><dt>{t('policyAssignment.weeklyOff')}</dt><dd>{out.weeklyOff ? t('policyAssignment.yes') : t('policyAssignment.no')}{' '}{t('policyAssignment.from2')}{' '}{src(out.sources.weeklyOff)}</dd></div>
          <div><dt>{t('policyAssignment.holidayCalendar')}</dt><dd>{src(out.sources.holidayCalendar)}</dd></div>
        </dl>
      )}
    </section>
  );
}

function Period() {
  const t = useT('hr');
  const qc = useQueryClient();
  const def = useQuery({ queryKey: ['hr', 'att-period'], queryFn: att.period.get, retry: false });
  const list = useQuery({ queryKey: ['hr', 'att-periods'], queryFn: () => att.period.list({}), retry: false });
  const [startDay, setStartDay] = useState('1');
  const [from, setFrom] = useState(dayIST(1));
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr'] });
  const act = async (fn, done) => { if (busy) return; setError(null); setNote(null); setBusy(true); try { await fn(); setNote(done); refresh(); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); } };
  const save = (e) => {
    e.preventDefault();
    const n = Number(startDay);
    if (!Number.isInteger(n) || n < 1 || n > 28) { setError({ form: t('newRequisition.fixBeforeSending'), fields: { startDay: t('policyAssignment.check.startDay') } }); return; }
    act(() => att.period.set({ startDay: n, effectiveFrom: from }), t('policyAssignment.notePeriodSet'));
  };
  const close = (p) => { if (window.confirm(t('policyAssignment.closeConfirm', { label: p.label }))) act(() => att.period.close(p.id), t('policyAssignment.notePeriodClosed', { label: p.label })); };
  return (
    <section className="mdm-panel" aria-labelledby="pa-per" data-testid="pa-period">
      <h2 id="pa-per">{t('policyAssignment.attendancePeriod')}</h2>
      {def.isSuccess && <p data-testid="pa-period-now">{t('policyAssignment.periodsStartOnDay', { current: def.data.current ?? '' })}{def.data.current === 1 ? " " + t('policyAssignment.theCalendarMonth') : ''}.{def.data.lastClosedEnd ? ` ${t('policyAssignment.closedUpTo', { date: formatDate(def.data.lastClosedEnd) })}` : ''}</p>}
      <form className="mdm-fields" onSubmit={save} noValidate aria-label={t('policyAssignment.attendancePeriod')}>
        <Field label={t('policyAssignment.startDayOfThe')} name="startDay" error={error}><input type="number" min="1" max="28" value={startDay} onChange={(e) => setStartDay(e.target.value)} data-testid="pa-period-day" /></Field>
        <Field label={t('policyAssignment.from')} name="effectiveFrom" error={error}><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="pa-period-from" /></Field>
        <ActionBar><button type="submit" className="btn" disabled={busy} aria-busy={busy} data-testid="pa-period-save"><Truncate text={t('policyAssignment.set')} /></button></ActionBar>
      </form>
      {error?.form && <p className="field-error" role="alert" data-testid="pa-period-error">{error.form}{error.fields?.startDay ? ` ${error.fields.startDay}` : ''}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="pa-period-note">{note}</p>}
      {list.isSuccess && (
        <PlainTable title={t('policyAssignment.periods')} rows={list.data} testId="pa-periods" actions={t('policyAssignment.actions')} columns={[
          { key: 'label', label: t('policyAssignment.period') },
          { key: 'start', label: t('policyAssignment.from'), type: 'date' },
          { key: 'end', label: t('policyAssignment.to'), type: 'date' },
          { key: 'status', label: t('policyAssignment.status'), type: 'status', order: ['OPEN', 'CLOSED'], labels: { OPEN: t('policyAssignment.open2'), CLOSED: t('policyAssignment.closed') } },
        ]}>
          {(p) => <tr key={p.id}><td data-label={t('policyAssignment.period')}>{p.label}</td><td data-label={t('policyAssignment.from')}>{formatDate(p.start)}</td><td data-label={t('policyAssignment.to')}>{formatDate(p.end)}</td><td data-label={t('policyAssignment.status')}>{p.status === 'CLOSED' ? t('policyAssignment.closed') : t('policyAssignment.open2')}</td>
            <td data-label={t('policyAssignment.actions')}>{p.status === 'OPEN' && p.end < dayIST(0) && <button type="button" className="btn btn-small" disabled={busy} onClick={() => close(p)} aria-label={t('policyAssignment.closeFor', { label: p.label })} data-testid="pa-close"><Truncate text={t('policyAssignment.close')} /></button>}</td></tr>}
        </PlainTable>
      )}
    </section>
  );
}
