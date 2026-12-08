import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CAL_TONE, DAYS, pl } from './api.js';
import { checkCalendar } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Work Calendars (part 13.01, FR-05): the working week, the hours of a day, a holiday calendar of 01.03 and site exceptions (a Sunday pour, a stoppage). A calendar is drafted by one person and put in force by another (maker-checker);
// the days of a month show what the server will count as working.
// P384: the calendar whose days are shown and the month in the address; the calendars read in India time with Refresh; the draft checked before sending (a code of 1 to 30, a name of 3 to 120, whole
// hours 1 to 24, at least one working day, a reason of 5 to 1000, each exception a date) in a summary linked to the field with what was typed kept (the button was greyed with no word why); putting in
// force asked first and cancelling asking why on the page (a dismissed browser prompt sent nothing and said nothing); each sent once with a working label; the table with the code as the row header
// in a labelled region; the month's days a labelled list (working, off, holiday in words, not colour alone); 44 px targets. The working days, the holidays and who may put a calendar in force stay the server's.
const blank = () => ({ code: '', name: '', week: [true, true, true, true, true, true, false], hoursPerDay: '8', holidayCalendarId: '', exceptions: [], reason: '' });
const monthOf = () => new Date(Date.now() + 19_800_000).toISOString().slice(0, 7);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { code: 'pcal-code', name: 'pcal-name', hoursPerDay: 'pcal-hours', holidayCalendarId: 'pcal-hc', reason: 'pcal-reason', week: 'pcal-day-mon', workWeek: 'pcal-day-mon', exceptions: 'pcal-exc-add' };

function Days({ cal, t, month, onMonth }) {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const q = useQuery({ queryKey: ['plan', 'cal-days', cal.id, month], queryFn: () => pl.calendarDays(cal.id, `${month}-01`, `${month}-${String(last).padStart(2, '0')}`), retry: false });
  return (
    <section className="mdm-panel" aria-labelledby="pcal-days-h" data-testid="pcal-days">
      <h2 id="pcal-days-h">{cal.code} · {t('cal.days')}</h2>
      <Field label={t('cal.month')} name="month"><input id="pcal-month" type="month" value={month} onChange={(e) => MONTH.test(e.target.value) && onMonth(e.target.value)} data-testid="pcal-month" /></Field>
      {q.isPending ? <Skeleton label={t('cal.days')} rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <p role="status" data-testid="pcal-working">{t('cal.workingCount', { n: q.data.working, of: q.data.days.length })}</p>
          <ul className="pl-days" aria-label={t('cal.daysOf', { m: month })}>{q.data.days.map((d) => <li key={d.date} className={`pl-day${d.working ? ' is-working' : ''}`} data-testid="pcal-day" data-working={d.working ? '1' : '0'}><span aria-hidden="true">{d.date.slice(8)}{d.holiday ? '*' : ''}</span><span className="sr-only">{d.date}: {d.holiday ? t('cal.holiday') : d.working ? t('cal.workDay') : t('cal.offDay')}</span></li>)}</ul>
          <p className="muted small">{t('cal.daysKey')}</p>
        </>
      )}
    </section>
  );
}

export default function CalendarsPage() {
  const t = useT('plan');
  usePageTitle(t('cal.title'));
  const session = useSession(); const perms = session.data?.permissions ?? []; const sp = useSearch();
  const q = useQuery({ queryKey: ['plan', 'calendars'], queryFn: pl.calendars, retry: false });
  const [f, setF] = useState(blank()); const act = useAct('plan'); const rowAct = useAct('plan'); const { error, busy } = act;
  const [showId, setShow0] = useState(Number(sp.get('cal')) || null); const m0 = sp.get('month'); const [month, setMonth0] = useState(MONTH.test(m0 ?? '') ? m0 : monthOf());
  const [target, setTarget] = useState(null);
  const setShow = (v) => { setShow0(v); writeParam('cal', v ? String(v) : '', ''); };
  const setMonth = (v) => { setMonth0(v); writeParam('month', v, monthOf()); };
  if (q.error?.status === 403) return <NoPermission what={t('cal.title')} permission="plan.calendar.view" />;
  if (q.isPending) return <Skeleton label={t('cal.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const show = d.rows.find((c) => c.id === showId) ?? null;
  const label = { code: t('f.code'), name: t('f.name'), hoursPerDay: t('cal.hours'), holidayCalendarId: t('cal.holidays'), reason: t('f.reason'), week: t('cal.week'), workWeek: t('cal.week'), exceptions: t('cal.exceptions') };
  const where = (k) => { const m = /^exceptions\.(\d+)\.(\w+)$/.exec(k); return m ? [`pcal-exc-${m[2]}-${m[1]}`, t('cal.excRow', { n: Number(m[1]) + 1 })] : [FIELD[k] ?? 'pcal-code', label[k] ?? k]; };
  const bad = (k) => Boolean(error?.fields?.[k]);
  const save = async (e) => {
    e.preventDefault();
    const b = checkCalendar(f); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    const r = await act.run('save', () => pl.createCalendar({ code: f.code.trim(), name: f.name.trim(), workWeek: f.week.map((x) => (x ? '1' : '0')).join(''), hoursPerDay: Number(f.hoursPerDay), holidayCalendarId: f.holidayCalendarId ? Number(f.holidayCalendarId) : null, exceptions: f.exceptions.filter((x) => x.date).map((x) => ({ date: x.date, working: x.working, note: x.note.trim() || null })), reason: f.reason.trim() }), t('cal.drafted'));
    if (r) setF(blank());
  };
  const setExc = (i, p) => setF({ ...f, exceptions: f.exceptions.map((y, k) => (k === i ? { ...y, ...p } : y)) });
  const askSend = async (reason) => Boolean(await rowAct.run('cancel', () => pl.calendarAct(target.id, 'cancel', { reason }), t('cal.cancelled'), rowAct.setAskError));
  return (
    <section aria-labelledby="pcal-h" data-testid="plan-calendars" className="hr-cls bd-pages" aria-busy={Boolean(busy || rowAct.busy)}>
      <PageHeader id="pcal-h" title={t('cal.title')} subtitle={<>{t('cal.intro')} <span data-testid="pcal-inforce">{t('cal.inForce', { n: d.inForce })}</span></>} />
      <AsOf query={q} t={t} testid="pcal-asof" />
      {(act.note || rowAct.note) && <p className="mdm-banner" role="status" data-testid="pcal-note">{act.note || rowAct.note}</p>}
      <FormSummary title={rowAct.error?.form ?? ''} items={[]} correlationId={rowAct.error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pcal-row-error" />
      {perms.includes('plan.calendar.manage') && (
        <form className="mdm-panel pl-params" onSubmit={save} data-testid="pcal-form" aria-label={t('cal.draft')} noValidate>
          <h2>{t('cal.draft')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [...where(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pcal-error" />
          <div className="form-grid">
            <Field label={t('f.code')} name="code"><input id="pcal-code" value={f.code} aria-invalid={bad('code')} onChange={(e) => setF({ ...f, code: e.target.value })} maxLength={30} data-testid="pcal-code" /></Field>
            <Field label={t('f.name')} name="name"><input id="pcal-name" value={f.name} aria-invalid={bad('name')} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} data-testid="pcal-name" /></Field>
            <Field label={t('cal.hours')} name="hoursPerDay"><input id="pcal-hours" className="pl-num" type="number" inputMode="numeric" min="1" max="24" step="1" value={f.hoursPerDay} aria-invalid={bad('hoursPerDay')} onChange={(e) => setF({ ...f, hoursPerDay: e.target.value })} data-testid="pcal-hours" /></Field>
            <Field label={t('cal.holidays')} name="holidayCalendarId"><select id="pcal-hc" value={f.holidayCalendarId} onChange={(e) => setF({ ...f, holidayCalendarId: e.target.value })} data-testid="pcal-hc"><option value="">—</option>{d.holidayCalendars.map((h) => <option key={h.id} value={h.id}>{h.code} {h.name}</option>)}</select></Field>
            <Field label={t('f.reason')} name="reason"><input id="pcal-reason" value={f.reason} aria-invalid={bad('reason')} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={1000} data-testid="pcal-reason" /></Field>
          </div>
          <fieldset className="pl-pick pl-row" aria-invalid={bad('week')}><legend>{t('cal.week')}</legend>{DAYS.map((x, i) => <label key={x}><input id={`pcal-day-${x}`} type="checkbox" checked={f.week[i]} onChange={(e) => setF({ ...f, week: f.week.map((w, k) => (k === i ? e.target.checked : w)) })} data-testid={`pcal-day-${x}`} /> {t(`day.${x}`)}</label>)}</fieldset>
          <fieldset className="pl-pick"><legend>{t('cal.exceptions')}</legend>
            {f.exceptions.map((x, i) => (
              <div className="form-grid" key={i} data-testid="pcal-exc">
                <Field label={t('cal.date')} name={`ex${i}`}><input id={`pcal-exc-date-${i}`} type="date" value={x.date} aria-invalid={bad(`exceptions.${i}.date`)} onChange={(e) => setExc(i, { date: e.target.value })} data-testid="pcal-exc-date" /></Field>
                <Field label={t('cal.works')} name={`exw${i}`}><select id={`pcal-exc-working-${i}`} value={x.working ? '1' : '0'} onChange={(e) => setExc(i, { working: e.target.value === '1' })} data-testid="pcal-exc-working"><option value="1">{t('cal.workDay')}</option><option value="0">{t('cal.offDay')}</option></select></Field>
                <Field label={t('cal.note')} name={`exn${i}`}><input id={`pcal-exc-note-${i}`} value={x.note} aria-invalid={bad(`exceptions.${i}.note`)} onChange={(e) => setExc(i, { note: e.target.value })} maxLength={120} /></Field>
                <div className="actions"><button type="button" className="btn" onClick={() => setF({ ...f, exceptions: f.exceptions.filter((_, k) => k !== i) })} aria-label={t('cal.removeExc', { n: i + 1 })}>{t('act.remove')}</button></div>
              </div>))}
            <div className="actions"><button id="pcal-exc-add" type="button" className="btn" onClick={() => setF({ ...f, exceptions: [...f.exceptions, { date: '', working: true, note: '' }] })} data-testid="pcal-exc-add">{t('cal.addException')}</button></div>
          </fieldset>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="pcal-save">{busy === 'save' ? t('cls.working') : t('cal.saveDraft')}</button></div>
        </form>
      )}
      {d.rows.length === 0 ? <p className="muted" data-testid="pcal-empty">{t('cal.empty')}</p> : (
        <div className="table-scroll" role="region" aria-label={t('cal.title')} tabIndex={0}><table className="data-table" data-testid="pcal-table"><caption className="sr-only">{t('cal.title')}</caption>
          <thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('f.name')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('cal.week')}</th><th scope="col">{t('cal.holidays')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('cal.by')}</th><th scope="col"><span className="sr-only">{t('act.actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((c) => (
            <tr key={c.id} data-testid="pcal-row" data-status={c.status}>
              <th scope="row">{c.code}</th><td>{c.name}</td><td>{c.project ?? t('cal.company')}</td><td>{DAYS.filter((_, i) => c.workWeek[i] === '1').map((x) => t(`day.${x}`).slice(0, 3)).join(' ')}</td><td>{c.holidayCalendar ? `${c.holidayCalendar} (${c.holidays})` : '—'}{c.exceptions.length ? ` · ${t('cal.exceptionCount', { n: c.exceptions.length })}` : ''}</td>
              <td><StatusBadge status={CAL_TONE[c.status]} label={t(`cst.${c.status}`)} /></td><td>{c.requestedBy}{c.approvedBy ? ` → ${c.approvedBy}` : ''}</td>
              <td className="pl-row-actions">
                <button type="button" className="btn" aria-pressed={showId === c.id} aria-label={t('cal.daysOfCal', { c: c.code })} onClick={() => setShow(showId === c.id ? null : c.id)} data-testid="pcal-show">{t('cal.days')}</button>
                {c.can.activate && <button type="button" className="btn btn-primary" disabled={Boolean(rowAct.busy)} aria-busy={rowAct.busy === `activate-${c.id}`} onClick={() => { if (rowAct.ask(t('cal.activateAsk', { c: c.code }))) rowAct.run(`activate-${c.id}`, () => pl.calendarAct(c.id, 'activate'), t('cal.activated')); }} data-testid="pcal-activate">{rowAct.busy === `activate-${c.id}` ? t('cls.working') : t('cal.activate')}</button>}
                {c.can.cancel && <button type="button" className="btn" disabled={Boolean(rowAct.busy)} onClick={() => { setTarget(c); rowAct.reason('cancel'); }} data-testid="pcal-cancel">{t('act.cancel')}</button>}
              </td>
            </tr>))}</tbody></table></div>
      )}
      {rowAct.asking && target && <ReasonPanel title={`${t('act.cancel')}: ${target.code}`} label={t('f.reason')} short={t('check.reason5')} go={t('act.cancel')} working={t('cls.working')} close={t('act.close')} busy={Boolean(rowAct.busy)} error={rowAct.askError?.form} onSend={askSend} onClose={rowAct.stop} testid="pcal-reason-panel" />}
      {show && <Days key={show.id} cal={show} t={t} month={month} onMonth={setMonth} />}
    </section>
  );
}
