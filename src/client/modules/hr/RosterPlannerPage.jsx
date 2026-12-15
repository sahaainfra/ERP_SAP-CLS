import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDate } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { DAY_TYPES, REQ_STATUS, att, dayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Roster Planner (HR, part 07.04, FR-02): a calendar grid for a site (or one crew): a row for each person deployed there, a column for each day, and in each cell the shift that resolves for the day (the rotating pattern, an approved change,
// the assignment). A change of one day is asked for with the cell's list (keyboard and phone) or by dragging a shift from the palette onto a cell; dragging one person's cell onto another person's cell on the same day asks for a swap.
// Every change goes to the supervisor and the project manager and shows as "waiting" until approved; Undo withdraws it. Rotating patterns are made below for the days after today. Legend, zoom, days shown and Print are on the page.
// P199: the site, crew, first day and number of days are in the address (a reload, a shared link or Back opens the same plan); a reason under five characters is said on the page before a change is
// sent; a change, a swap or an Undo shows that it is working and cannot be started twice; the people and days shown are said with the time the plan was read; a new pattern is checked (a name, every
// day chosen, a start after today) before it is sent; 44 px targets; the texts in en, hi and te.
/** The filters of the planner in the address: site, crew, first day (today when absent) and 7, 14 or 28 days. */
export function rosterFiltersOf(search, today) {
  const sp = new URLSearchParams(search);
  const from = sp.get('from');
  const days = Number(sp.get('days'));
  return { siteId: sp.get('siteId') ?? '', crewId: sp.get('crewId') ?? '', from: from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : today, days: [7, 14, 28].includes(days) ? days : 7 };
}
const SHIFT_CLASS = (i) => `att-s${i % 6}`;
export default function RosterPlannerPage() {
  const t = useT('hr');
  usePageTitle(t('rosterPlanner.rosterPlanner'));
  const qc = useQueryClient();
  const [f, setF] = useState(() => rosterFiltersOf(window.location.search, dayIST(0)));
  useEffect(() => { const back = () => setF(rosterFiltersOf(window.location.search, dayIST(0))); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const { siteId, crewId, from, days } = f;
  const put = (p) => { setF((x) => ({ ...x, ...p })); for (const [k, v] of Object.entries(p)) writeParam(k, String(v ?? ''), k === 'from' ? dayIST(0) : k === 'days' ? '7' : ''); };
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [reason, setReason] = useState('Roster change');
  const [error, setError] = useState(null);
  const [undo, setUndo] = useState(null);
  const [drag, setDrag] = useState(null);
  const q = useQuery({ queryKey: ['hr', 'roster-board', siteId, crewId, from, days], queryFn: () => att.rosters.board({ siteId, crewId: crewId || undefined, from, days }), enabled: Boolean(siteId), retry: false });
  const changes = useQuery({ queryKey: ['hr', 'roster-changes', siteId], queryFn: () => att.rosters.changes({ siteId }), enabled: Boolean(siteId), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr'] });
  const b = q.data;
  const idx = (id) => Math.max(0, (b?.shifts ?? []).findIndex((s) => s.id === id));
  const send = async (body, label) => {
    if (busy) return;
    if (reason.trim().length < 5) { setError({ form: t('rosterPlanner.reasonFirst'), fields: { reason: t('requisition.reasonTooShort') } }); document.querySelector('[data-testid="rp-reason"]')?.focus(); return; }
    setError(null); setBusy(true);
    try { const out = await att.rosters.change({ siteId: Number(siteId), reason: reason.trim(), submit: true, ...body }); setUndo({ id: out.id, label, docNo: out.docNo }); await refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const change = (row, date, value) => send({ kind: 'CHANGE', employeeId: row.employeeId, workDate: date, ...(value === 'OFF' ? { isOff: true } : { shiftId: Number(value) }) }, t('rosterPlanner.personDay', { name: row.name, date: formatDate(date) }));
  const swap = (a, c, date) => send({ kind: 'SWAP', employeeId: a.employeeId, swapEmployeeId: c.employeeId, workDate: date }, t('rosterPlanner.swapDay', { first: a.name, second: c.name, date: formatDate(date) }));
  const undoIt = async () => { if (busy) return; setBusy(true); try { await att.rosters.cancelChange(undo.id, 'Undone from the roster planner'); setUndo(null); await refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); } };
  const editable = (date) => b?.canChange && date >= dayIST(0) && !(b.closedUpTo && date <= b.closedUpTo);
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.theRosterPlanner')} permission="att.roster.view" />;
  return (
    <section aria-labelledby="rp-title" data-testid="roster-planner" className="hr-cls hr-workspace">
      <PageHeader id="rp-title" title={t('rosterPlanner.rosterPlanner')} />
      <form className="srch-form" aria-label={t('rosterPlanner.filters')} onSubmit={(e) => e.preventDefault()}>
        <LookupField id="rp-site" label={t('rosterPlanner.site')} lookup="iam/sites" value={siteId} onChange={(x) => put({ siteId: x, crewId: '' })} required />
        <Field label={t('rosterPlanner.crew')} name="crew" error={null}><select value={crewId} onChange={(e) => put({ crewId: e.target.value })} data-testid="rp-crew"><option value="">{t('rosterPlanner.allPeopleOfThe')}</option>{(b?.crews ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label={t('rosterPlanner.from2')} name="from" error={null}><input type="date" value={from} onChange={(e) => put({ from: e.target.value || dayIST(0) })} data-testid="rp-from" /></Field>
        <Field label={t('rosterPlanner.days')} name="days" error={null}><select value={days} onChange={(e) => put({ days: Number(e.target.value) })} data-testid="rp-days">{[7, 14, 28].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
        <label className="field"><span>{t('rosterPlanner.zoom', { zoom: zoom ?? '' })}%</span><input type="range" min="80" max="140" step="10" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label={t('rosterPlanner.zoom2')} /></label>
        <button type="button" className="btn" onClick={() => window.print()} data-testid="rp-print"><Truncate text={t('rosterPlanner.print')} /></button>
      </form>
      {!siteId ? <EmptyState title={t('rosterPlanner.chooseASite')} message={t('rosterPlanner.chooseHelp')} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('rosterPlanner.loadingTheRoster')} rows={5} /> : (
        <>
          <p className="muted small hr-asof" data-testid="rp-asof">{t('rosterPlanner.shownRead', { people: b.rows.length, days: b.dates.length, ...readAt(q.dataUpdatedAt) })}</p>
          <p className="muted small" data-testid="rp-legend"><span className="att-chip att-s0">{t('rosterPlanner.aShift')}</span>{' '}{t('rosterPlanner.theShiftOfThe')}{' '}<span className="att-chip att-off">{t('rosterPlanner.off')}</span>{' '}{t('rosterPlanner.offInTheRoster')}{' '}<span className="att-chip att-wo">{t('rosterPlanner.wo')}</span>{' '}{t('rosterPlanner.weeklyOff')}{' '}<span className="att-chip att-ho">{t('rosterPlanner.holiday')}</span> · <span className="att-chip att-pending">{t('rosterPlanner.waiting')}</span>{' '}{t('rosterPlanner.aChangeWaitsFor')}</p>
          {b.canChange && (
            <div className="mdm-panel" aria-label={t('rosterPlanner.shiftsToDrag')}>
              <Field label={t('rosterPlanner.reasonForTheChanges')} name="reason" error={error}><input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} data-testid="rp-reason" /></Field>
              <p className="att-palette" data-testid="rp-palette">{b.shifts.map((s, i) => <span key={s.id} className={`att-chip ${SHIFT_CLASS(i)}`} draggable onDragStart={() => setDrag({ kind: 'shift', value: String(s.id) })} title={`${s.name} ${s.startTime}-${s.endTime}`}>{s.code} {s.startTime}-{s.endTime}</span>)}<span className="att-chip att-off" draggable onDragStart={() => setDrag({ kind: 'shift', value: 'OFF' })}>{t('rosterPlanner.off')}</span></p>
            </div>
          )}
          {error?.form && <p className="field-error" role="alert" data-testid="rp-error">{error.form}{error.fields ? ` ${Object.entries(error.fields).filter(([k]) => k !== 'reason').map(([, x]) => x).join('; ')}` : ''}</p>}
          {undo && <p className="mdm-banner" role="status" data-testid="rp-undo">{undo.label}{' '}{t('rosterPlanner.sentForApproval', { docNo: undo.docNo ?? '' })}). <button type="button" className="btn btn-small" onClick={undoIt} disabled={busy} aria-busy={busy} data-testid="rp-undo-go"><Truncate text={t('rosterPlanner.undo')} /></button></p>}
          {b.rows.length === 0 ? <EmptyState title={t('rosterPlanner.nobodyIsDeployedHere')} message={t('rosterPlanner.nobodyHelp')} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('rosterPlanner.roster')} style={{ fontSize: `${zoom}%` }}>
              <table className="grid att-grid" data-testid="rp-grid"><thead><tr><th scope="col">{t('rosterPlanner.person')}</th>{b.dates.map((d) => <th scope="col" key={d}>{formatDate(d)}</th>)}</tr></thead>
                <tbody>{b.rows.map((row) => (
                  <tr key={row.employeeId} data-testid="rp-row"><th scope="row">{row.name}<span className="muted small"> {row.code}{row.designation ? ` · ${row.designation}` : ''}</span></th>
                    {row.days.map((d) => {
                      const pending = b.pending.includes(`${row.employeeId}|${d.date}`);
                      const cls = pending ? 'att-pending' : d.holiday ? 'att-ho' : d.dayType === 'WEEKLY_OFF' ? 'att-wo' : d.shiftId ? SHIFT_CLASS(idx(d.shiftId)) : 'att-off';
                      return (
                        <td key={d.date} data-label={formatDate(d.date)} data-testid="rp-cell" onDragOver={(e) => e.preventDefault()}
                          onDrop={() => { if (!drag || !editable(d.date)) return; if (drag.kind === 'shift') change(row, d.date, drag.value); else if (drag.kind === 'cell' && drag.date === d.date && drag.row.employeeId !== row.employeeId) swap(drag.row, row, d.date); setDrag(null); }}>
                          <span className={`att-chip ${cls}`} draggable={editable(d.date) && !pending} onDragStart={() => setDrag({ kind: 'cell', row, date: d.date })} title={optionLabel(DAY_TYPES[d.dayType])}>{d.holiday ? d.holiday : d.dayType === 'WEEKLY_OFF' ? t('rosterPlanner.wo') : d.shift ?? t('rosterPlanner.off')}{d.source === 'ROSTER_CHANGE' ? '*' : ''}</span>
                          {editable(d.date) && !pending && (
                            <select aria-label={t('rosterPlanner.changeLabel', { name: row.name, day: formatDate(d.date) })} value="" disabled={busy} onChange={(e) => { if (e.target.value) change(row, d.date, e.target.value); }} data-testid="rp-change">
                              <option value="">…</option>{b.shifts.filter((s) => s.id !== d.shiftId).map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}<option value="OFF">{t('rosterPlanner.off')}</option></select>
                          )}
                        </td>
                      );
                    })}</tr>))}</tbody></table>
            </div>
          )}
          {b.canEdit && <Patterns b={b} refresh={refresh} />}
          {changes.data?.length > 0 && (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('rosterPlanner.recentChanges')}><table className="grid" data-testid="rp-changes"><caption>{t('rosterPlanner.changesAskedForAt')}</caption><thead><tr><th>{t('rosterPlanner.no')}</th><th>{t('rosterPlanner.day')}</th><th>{t('rosterPlanner.person')}</th><th>{t('rosterPlanner.to')}</th><th>{t('rosterPlanner.status')}</th></tr></thead>
              <tbody>{changes.data.slice(0, 15).map((c) => <tr key={c.id}><td data-label={t('rosterPlanner.no')}>{c.docNo}</td><td data-label={t('rosterPlanner.day')}>{formatDate(c.workDate)}</td><td data-label={t('rosterPlanner.person')}>{c.employee}{c.swapEmployee ? ` ⇄ ${c.swapEmployee}` : ''}</td><td data-label={t('rosterPlanner.to')}>{c.shift}{c.swapShift ? ` / ${c.swapShift}` : ''}</td><td data-label={t('rosterPlanner.status')}>{optionLabel(REQ_STATUS[c.status]?.[1]) ?? c.status}</td></tr>)}</tbody></table></div>
          )}
        </>
      )}
      <p className="small hr-links"><Link to="/hr/attendance/shifts"><Truncate text={t('rosterPlanner.shifts')} /></Link> · <Link to="/hr/attendance/assignment"><Truncate text={t('rosterPlanner.policyAssignment')} /></Link> · <Link to="/hr/deployments"><Truncate text={t('rosterPlanner.deployments')} /></Link></p>
    </section>
  );
}

/** What is wrong with a new pattern before it is sent: a name of at least 2 characters, every day of the cycle chosen (a shift or Off), a start after today. */
export function checkPattern(p, today) {
  const out = {};
  if (p.name.trim().length < 2) out.name = 'name';
  if (p.cycle.some((x) => x === '')) out.cycle = 'cycle';
  if (!p.fromDate) out.fromDate = 'from';
  else if (p.fromDate <= today) out.fromDate = 'fromPast';
  return out;
}

/** Rotating patterns: a cycle of days, each a shift or a day off, starting on a date after today and repeating. */
function Patterns({ b, refresh }) {
  const t = useT('hr');
  const q = useQuery({ queryKey: ['hr', 'rosters', b.siteId], queryFn: () => att.rosters.list({ siteId: b.siteId }), retry: false });
  const [name, setName] = useState('');
  const [crew, setCrew] = useState('');
  const [cycle, setCycle] = useState(['', '', '', 'OFF']);
  const [fromDate, setFromDate] = useState(dayIST(7));
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const create = async (e) => {
    e.preventDefault();
    if (busy) return;
    const local = checkPattern({ name, cycle, fromDate }, dayIST(0));
    if (Object.keys(local).length) { setNote(null); setError({ form: t('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`rosterPlanner.check.${m}`)])) }); return; }
    setError(null); setNote(null); setBusy(true);
    try { await att.rosters.create({ siteId: b.siteId, crewId: crew ? Number(crew) : null, name: name.trim(), cycle: cycle.map((x) => (x === 'OFF' || x === '' ? null : Number(x))), fromDate }); setNote(t('rosterPlanner.notePattern', { name: name.trim() })); setName(''); refresh(); q.refetch(); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  return (
    <section className="mdm-panel" aria-labelledby="pt-title" data-testid="rp-patterns">
      <h2 id="pt-title">{t('rosterPlanner.rotatingPatterns')}</h2>
      {q.data?.length > 0 && <ul className="mdm-list">{q.data.map((r) => <li key={r.id}>{r.name}{r.crew ? ` (${r.crew})` : " " + t('rosterPlanner.theWholeSite2')}: {r.cycle.map((x) => b.shifts.find((s) => s.id === x)?.code ?? translate('hr', 'rosterPlanner.off')).join(' → ')}{' '}{t('rosterPlanner.from', { fromDate: formatDate(r.fromDate) })}{r.toDate ? t('rosterPlanner.untilDate', { date: formatDate(r.toDate) }) : ''}</li>)}</ul>}
      <form className="mdm-fields" noValidate onSubmit={create} aria-label={t('rosterPlanner.newPattern')}>
        <Field label={t('rosterPlanner.name')} name="name" error={error}><input value={name} onChange={(e) => setName(e.target.value)} required data-testid="pt-name" /></Field>
        <Field label={t('rosterPlanner.crewEmptyTheWhole')} name="crewId" error={error}><select value={crew} onChange={(e) => setCrew(e.target.value)} data-testid="pt-crew"><option value="">{t('rosterPlanner.theWholeSite')}</option>{b.crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label={t('rosterPlanner.startsOnTomorrowOr')} name="fromDate" error={error}><input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} data-testid="pt-from" /></Field>
        <div role="group" aria-label={t('rosterPlanner.theDaysOfThe')} className="att-cycle">{cycle.map((x, i) => <label key={i} className="field"><span>{t('rosterPlanner.day2', { v: i + 1 })}</span><select value={x} onChange={(e) => setCycle(cycle.map((y, j) => (j === i ? e.target.value : y)))} data-testid={`pt-day-${i}`}><option value="">{t('rosterPlanner.choose')}</option><option value="OFF">{t('rosterPlanner.off')}</option>{b.shifts.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</select></label>)}
          <button type="button" className="btn btn-small" onClick={() => setCycle([...cycle, ''])} data-testid="pt-add-day"><Truncate text={t('rosterPlanner.addADay')} /></button>{cycle.length > 1 && <button type="button" className="btn btn-small" onClick={() => setCycle(cycle.slice(0, -1))}><Truncate text={t('rosterPlanner.removeTheLastDay')} /></button>}</div>
        {error?.form && <p className="field-error" role="alert" data-testid="pt-error">{error.form}{error.fields?.cycle ? ` ${error.fields.cycle}` : ''}</p>}{note && <p role="status" className="mdm-banner" data-testid="pt-note">{note}</p>}
        <ActionBar><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="pt-create"><Truncate text={t('rosterPlanner.makeThePattern')} /></button></ActionBar>
      </form>
    </section>
  );
}
