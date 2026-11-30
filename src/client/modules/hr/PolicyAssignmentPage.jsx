import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDate } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { DAY_TYPES, WEEKDAYS, att, dayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Policy Assignment (HR, part 07.04, FR-05 and FR-06): the configuration of what governs attendance. The hierarchy is the company default, then a site, a crew and an employee override, each with effective dates; the most specific one
// that says something about the policy, the shift, the weekly off or the holiday calendar wins, attribute by attribute. A new assignment of the same place ends the one before it the day before. "Who gets what" resolves any person on any day
// and names the level each part came from. The attendance period (calendar month, or from a start day such as the 26th) and its closing are below; a closed period is never recalculated.
const LEVELS = [['COMPANY', 'Company default'], ['SITE', 'Sites'], ['CREW', 'Crews'], ['EMPLOYEE', 'Employee overrides']];
const offText = (o) => (!o ? '—' : o.type === 'ROTATIONAL' ? `rotating (${o.cycle.length}-day cycle from ${o.anchor})` : `${o.days.map((d) => WEEKDAYS[d][1].slice(0, 3)).join(', ') || 'none'}${o.nthSaturdayOff?.length ? `, Saturdays ${o.nthSaturdayOff.join(' and ')}` : ''}`);
export default function PolicyAssignmentPage() {
  const t = useT('hr');
  usePageTitle(t('policyAssignment.policyAssignment'));
  const qc = useQueryClient();
  const [ended, setEnded] = useState(false);
  const q = useQuery({ queryKey: ['hr', 'att-assign', ended], queryFn: () => att.assignments.list({ includeEnded: ended }), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr'] });
  if (q.error?.status === 403) return <NoPermission what="attendance assignments" permission="att.assignment.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <section aria-labelledby="pa-title" data-testid="policy-assignment">
      <PageHeader id="pa-title" title={t('policyAssignment.policyAssignment')} />
      <label className="check"><input type="checkbox" checked={ended} onChange={(e) => setEnded(e.target.checked)} data-testid="pa-ended" />{' '}{t('policyAssignment.showAssignmentsThatHave')}</label>
      {q.isPending ? <Skeleton label={t('policyAssignment.loadingTheAssignments')} rows={4} /> : q.data.length === 0 ? <EmptyState title={t('policyAssignment.nothingIsAssignedYet')} message="Start with the company default: a policy, a shift and the weekly off." /> : (
        LEVELS.map(([level, label]) => { const rows = q.data.filter((a) => a.scopeType === level); return rows.length ? <Level key={level} label={label} rows={rows} refresh={refresh} /> : null; })
      )}
      <Add refresh={refresh} />
      <Resolve />
      <Period />
      <p className="small"><Link to="/hr/attendance/shifts">{t('policyAssignment.shifts')}</Link> · <Link to="/hr/attendance/policies">{t('policyAssignment.attendancePolicies')}</Link> · <Link to="/hr/attendance/roster">{t('policyAssignment.rosterPlanner')}</Link></p>
    </section>
  );
}

function Level({ label, rows, refresh }) {
  const t = useT('hr');
  const [error, setError] = useState(null);
  const end = async (a) => { setError(null); try { await att.assignments.end(a.id, dayIST(0), 'Ended from the assignment page'); refresh(); } catch (e) { setError(errorInfo(e)); } };
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="grid" data-testid={`pa-level-${rows[0].scopeType}`}><caption>{label}</caption><thead><tr><th>{t('policyAssignment.for')}</th><th>{t('policyAssignment.policy')}</th><th>{t('policyAssignment.shift')}</th><th>{t('policyAssignment.weeklyOff')}</th><th>{t('policyAssignment.holidays')}</th><th>{t('policyAssignment.from')}</th><th>{t('policyAssignment.to')}</th><th><span className="sr-only">{t('policyAssignment.actions')}</span></th></tr></thead>
        <tbody>{rows.map((a) => <tr key={a.id} data-testid="pa-row"><td data-label="For">{a.scope}</td><td data-label="Policy">{a.policyCode ?? '—'}</td><td data-label="Shift">{a.shift ?? '—'}</td><td data-label="Weekly off">{offText(a.weeklyOff)}</td><td data-label="Holidays">{a.holidayCalendar ?? '—'}</td>
          <td data-label="From">{formatDate(a.effectiveFrom)}{a.when === 'FUTURE' ? " " + t('policyAssignment.later') : ''}</td><td data-label="To">{a.effectiveTo ? formatDate(a.effectiveTo) : t('policyAssignment.open')}</td>
          <td data-label="Actions">{a.when !== 'ENDED' && <button type="button" className="btn btn-small" onClick={() => end(a)} data-testid="pa-end">{t('policyAssignment.endToday')}</button>}</td></tr>)}</tbody></table>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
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
  const set = (p) => setV((x) => ({ ...x, ...p }));
  const lookup = { SITE: 'iam/sites', CREW: 'hr/crews', EMPLOYEE: 'hr/employees' }[v.scopeType];
  const go = async (e) => {
    e.preventDefault(); setError(null); setNote(null);
    try {
      await att.assignments.create({ scopeType: v.scopeType, scopeId: v.scopeType === 'COMPANY' ? 0 : Number(v.scopeId), policyCode: v.policyCode || null, shiftId: v.shiftId ? Number(v.shiftId) : null, weeklyOff: v.offOn ? { type: 'FIXED', days: v.days, ...(v.sat.length ? { nthSaturdayOff: v.sat } : {}) } : null, holidayCalendarId: v.calendarId ? Number(v.calendarId) : null, effectiveFrom: v.effectiveFrom, effectiveTo: v.effectiveTo || null, reason: v.reason || null });
      setNote('Assigned.'); refresh();
    } catch (x) { setError(errorInfo(x)); }
  };
  const toggle = (list, n) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort());
  return (
    <section className="mdm-panel" aria-labelledby="pa-add" data-testid="pa-add">
      <h2 id="pa-add">{t('policyAssignment.assign')}</h2>
      <form className="mdm-fields" onSubmit={go} aria-label={t('policyAssignment.assign')}>
        <Field label={t('policyAssignment.to')} name="scopeType" error={error}><select value={v.scopeType} onChange={(e) => set({ scopeType: e.target.value, scopeId: '' })} data-testid="pa-scope">{LEVELS.map(([k]) => <option key={k} value={k}>{k === 'COMPANY' ? t('policyAssignment.theCompany') : k === 'SITE' ? t('policyAssignment.aSite') : k === 'CREW' ? t('policyAssignment.aCrew') : t('policyAssignment.anEmployee')}</option>)}</select></Field>
        {lookup && <LookupField id="pa-scope-id" label={v.scopeType === 'SITE' ? t('policyAssignment.site') : v.scopeType === 'CREW' ? t('policyAssignment.crew') : t('policyAssignment.employee')} lookup={lookup} value={v.scopeId} onChange={(x) => set({ scopeId: x })} error={error?.fields?.scopeId} required />}
        <Field label={t('policyAssignment.policy')} name="policyCode" error={error} hint="Only approved policies are listed."><select value={v.policyCode} onChange={(e) => set({ policyCode: e.target.value })} data-testid="pa-policy"><option value="">{t('policyAssignment.noChange')}</option>{(codes.data ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</select></Field>
        <Field label={t('policyAssignment.shift')} name="shiftId" error={error}><select value={v.shiftId} onChange={(e) => set({ shiftId: e.target.value })} data-testid="pa-shift"><option value="">{t('policyAssignment.noChange')}</option>{(shifts.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.startTime}{' '}{t('policyAssignment.to2', { endTime: s.endTime ?? '' })}</option>)}</select></Field>
        <fieldset><legend>{t('policyAssignment.weeklyOff')}</legend>
          <label className="check"><input type="checkbox" checked={v.offOn} onChange={(e) => set({ offOn: e.target.checked })} data-testid="pa-off-on" />{' '}{t('policyAssignment.setTheWeeklyOff')}</label>
          {v.offOn && <div role="group" aria-label={t('policyAssignment.daysOff')}>{WEEKDAYS.map(([n, l]) => <label key={n} className="check"><input type="checkbox" checked={v.days.includes(n)} onChange={() => set({ days: toggle(v.days, n) })} data-testid={`pa-day-${n}`} /> {l}</label>)}</div>}
          {v.offOn && <div role="group" aria-label={t('policyAssignment.saturdaysOff')}>{[1, 2, 3, 4, 5].map((n) => <label key={n} className="check"><input type="checkbox" checked={v.sat.includes(n)} onChange={() => set({ sat: toggle(v.sat, n) })} />{' '}{t('policyAssignment.saturday', { n: n ?? '' })}</label>)}</div>}</fieldset>
        <Field label={t('policyAssignment.holidayCalendarEmptyThose')} name="holidayCalendarId" error={error}><select value={v.calendarId} onChange={(e) => set({ calendarId: e.target.value })}><option value="">{t('policyAssignment.noChange')}</option>{(cals.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label={t('policyAssignment.from')} name="effectiveFrom" error={error}><input type="date" value={v.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} data-testid="pa-from" /></Field>
        <Field label={t('policyAssignment.toEmptyForOpen')} name="effectiveTo" error={error}><input type="date" value={v.effectiveTo} onChange={(e) => set({ effectiveTo: e.target.value })} /></Field>
        <Field label={t('policyAssignment.why')} name="reason" error={error}><input value={v.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
        {error?.form && <p className="field-error" role="alert" data-testid="pa-error">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
        <div className="actions"><button type="submit" className="btn btn-primary" data-testid="pa-go">{t('policyAssignment.assign')}</button></div>
      </form>
      {note && <p role="status" className="mdm-banner" data-testid="pa-note">{note}</p>}
    </section>
  );
}

function Resolve() {
  const t = useT('hr');
  const [emp, setEmp] = useState('');
  const [date, setDate] = useState(dayIST(0));
  const [out, setOut] = useState(null);
  const [error, setError] = useState(null);
  const go = async (e) => { e.preventDefault(); setError(null); try { setOut(await att.resolve(Number(emp), date)); } catch (x) { setError(errorInfo(x)); setOut(null); } };
  const src = (s) => (s ? `${LEVELS.find(([k]) => k === s.level)?.[1] ?? s.level.replace('_', ' ').toLowerCase()}` : 'nothing assigned');
  return (
    <section className="mdm-panel" aria-labelledby="pa-res" data-testid="pa-resolve">
      <h2 id="pa-res">{t('policyAssignment.whoGetsWhat')}</h2>
      <form className="mdm-fields" onSubmit={go} aria-label={t('policyAssignment.resolve')}>
        <LookupField id="pa-res-emp" label={t('policyAssignment.employee')} lookup="hr/employees" value={emp} onChange={setEmp} required />
        <Field label={t('policyAssignment.on')} name="date" error={null}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="pa-res-date" /></Field>
        <div className="actions"><button type="submit" className="btn" data-testid="pa-res-go">{t('policyAssignment.show')}</button></div>
      </form>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {out && (
        <dl className="kv-list" data-testid="pa-res-out">
          <div><dt>{t('policyAssignment.day')}</dt><dd data-testid="pa-res-day">{DAY_TYPES[out.dayType]}{out.holiday ? ` (${out.holiday.name})` : ''}</dd></div>
          <div><dt>{t('policyAssignment.policy')}</dt><dd data-testid="pa-res-policy">{out.policy ? `${out.policy.code}, version ${out.policy.version} from ${formatDate(out.policy.effectiveFrom)}` : t('policyAssignment.none')}{' '}{t('policyAssignment.from2')}{' '}{src(out.sources.policy)}</dd></div>
          <div><dt>{t('policyAssignment.shift')}</dt><dd data-testid="pa-res-shift">{out.shift ? `${out.shift.code} ${out.shift.startTime} to ${out.shift.endTime}${out.shift.nightShift ? ' (night)' : ''}` : t('policyAssignment.none')}{' '}{t('policyAssignment.from2')}{' '}{out.sources.shift?.level === 'ROSTER' ? t('policyAssignment.theRoster') : out.sources.shift?.level === 'ROSTER_CHANGE' ? t('policyAssignment.anApprovedRosterChange') : src(out.sources.shift)}</dd></div>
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
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr'] });
  const save = async (e) => { e.preventDefault(); setError(null); try { await att.period.set({ startDay: Number(startDay), effectiveFrom: from }); refresh(); } catch (x) { setError(errorInfo(x)); } };
  const close = async (p) => { setError(null); try { await att.period.close(p.id); refresh(); } catch (x) { setError(errorInfo(x)); } };
  return (
    <section className="mdm-panel" aria-labelledby="pa-per" data-testid="pa-period">
      <h2 id="pa-per">{t('policyAssignment.attendancePeriod')}</h2>
      {def.isSuccess && <p data-testid="pa-period-now">{t('policyAssignment.periodsStartOnDay', { current: def.data.current ?? '' })}{def.data.current === 1 ? " " + t('policyAssignment.theCalendarMonth') : ''}.{def.data.lastClosedEnd ? ` Closed up to ${formatDate(def.data.lastClosedEnd)}.` : ''}</p>}
      <form className="mdm-fields" onSubmit={save} aria-label={t('policyAssignment.attendancePeriod')}>
        <Field label={t('policyAssignment.startDayOfThe')} name="startDay" error={error}><input type="number" min="1" max="28" value={startDay} onChange={(e) => setStartDay(e.target.value)} data-testid="pa-period-day" /></Field>
        <Field label={t('policyAssignment.from')} name="effectiveFrom" error={error}><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="pa-period-from" /></Field>
        <div className="actions"><button type="submit" className="btn" data-testid="pa-period-save">{t('policyAssignment.set')}</button></div>
      </form>
      {error?.form && <p className="field-error" role="alert" data-testid="pa-period-error">{error.form}</p>}
      {list.isSuccess && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('policyAssignment.periods')}><table className="grid" data-testid="pa-periods"><thead><tr><th>{t('policyAssignment.period')}</th><th>{t('policyAssignment.from')}</th><th>{t('policyAssignment.to')}</th><th>{t('policyAssignment.status')}</th><th><span className="sr-only">{t('policyAssignment.actions')}</span></th></tr></thead>
          <tbody>{list.data.map((p) => <tr key={p.id}><td data-label="Period">{p.label}</td><td data-label="From">{formatDate(p.start)}</td><td data-label="To">{formatDate(p.end)}</td><td data-label="Status">{p.status === 'CLOSED' ? t('policyAssignment.closed') : t('policyAssignment.open2')}</td>
            <td data-label="Actions">{p.status === 'OPEN' && p.end < dayIST(0) && <button type="button" className="btn btn-small" onClick={() => close(p)} data-testid="pa-close">{t('policyAssignment.close')}</button>}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}
