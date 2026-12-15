import Truncate from '../../platform/design/Truncate.jsx';
import { RegisterTable } from './HrTables.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, lv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Team Leave Calendar (HR, part 07.07, FR-07): who is away when, by site or department, for a month or less: a row for each person, a mark for each day of leave (solid for approved, outlined for waiting for approval), a count of the
// people away for each day and the holidays. A mark opens the application. Print gives the page as it is.
// P217: the month and the site are in the address (`month=`, `site=`), so a reload, a shared link, Back or a print of another month opens the same calendar; the month that is shown, its people and
// days away are said with the time read; the marks and the counts have labels for a screen reader; the empty month says so; 44 px targets; the texts in en, hi and te.
/** The month (yyyy-mm) and site of the calendar, from the address: this month and every site when absent. */
export function calendarParamsOf(search) {
  const p = new URLSearchParams(search);
  return { month: /^\d{4}-(0[1-9]|1[0-2])$/.test(p.get('month') ?? '') ? p.get('month') : dayIST(0).slice(0, 7), siteId: /^\d+$/.test(p.get('site') ?? '') ? p.get('site') : '' };
}
export default function TeamLeaveCalendarPage() {
  const t = useT('hr');
  usePageTitle(t('teamLeaveCalendar.teamLeaveCalendar'));
  const [f, setF] = useState(() => calendarParamsOf(window.location.search));
  useEffect(() => { const back = () => setF(calendarParamsOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const thisMonth = dayIST(0).slice(0, 7);
  const from = `${f.month}-01`;
  const to = (() => { const d = new Date(`${from}T00:00:00Z`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10); })();
  const setMonth = (v) => { if (!/^\d{4}-\d{2}/.test(v ?? '')) return; const m = v.slice(0, 7); setF((x) => ({ ...x, month: m })); writeParam('month', m, thisMonth); };
  const setSiteId = (v) => { setF((x) => ({ ...x, siteId: v ? String(v) : '' })); writeParam('site', v ? String(v) : ''); };
  const q = useQuery({ queryKey: ['lv', 'calendar', from, f.siteId], queryFn: () => lv.calendar({ from, to, siteId: f.siteId || undefined }), retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.theTeamLeaveCalendar')} permission="lv.team.view" />;
  const d = q.data;
  const hol = new Map((d?.holidays ?? []).map((h) => [h.date, h.name]));
  const away = d ? Object.values(d.perDay ?? {}).reduce((s, n) => s + Number(n || 0), 0) : 0;
  return (
    <section aria-labelledby="tc-title" data-testid="team-calendar" className="hr-cls hr-workspace">
      <PageHeader id="tc-title" title={t('teamLeaveCalendar.teamLeaveCalendar')} />
      <form className="srch-form" aria-label={t('teamLeaveCalendar.parameters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('teamLeaveCalendar.monthStarting')} name="from" error={null}><input type="date" value={from} onChange={(e) => setMonth(e.target.value)} data-testid="tc-from" /></Field>
        <LookupField id="tc-site" label={t('teamLeaveCalendar.site')} lookup="iam/sites" value={f.siteId} onChange={setSiteId} />
        <button type="button" className="btn" onClick={() => window.print()} data-testid="tc-print"><Truncate text={t('teamLeaveCalendar.print')} /></button>
      </form>
      {d && <p className="small hr-asof" role="status" data-testid="tc-scope">{t('teamLeaveCalendar.scopeRead', { from, to, people: d.rows.length, days: away, ...readAt(q.dataUpdatedAt) })}</p>}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('teamLeaveCalendar.loadingTheCalendar')} rows={5} /> : d.rows.length === 0 ? <EmptyState title={t('teamLeaveCalendar.nobodyIsAway')} message={t('teamLeaveCalendar.emptyText')} /> : (
        <RegisterTable rows={d.rows} title={t('teamLeaveCalendar.leaveCalendar')} testId="tc-table"
          columns={[{ key: 'name', label: t('teamLeaveCalendar.person') }]}
          days={d.days.map((x, i) => <th key={x} scope="col" className={d.weekdays[i] === 0 || hol.has(x) ? 'att-sun' : ''} title={hol.get(x) ?? ''}>{x.slice(8)}</th>)}
          caption={t('teamLeaveCalendar.caption', { from, to })}
          summary={<tr data-testid="tc-count"><th scope="row">{t('teamLeaveCalendar.peopleAway')}</th>{d.days.map((x) => <td key={x} className="num" data-label={x.slice(8)}>{d.perDay[x] || ''}</td>)}</tr>}>
          {p => (
            <tr key={p.employeeId} data-testid="tc-row">
                <th scope="row" data-label={t('teamLeaveCalendar.person')}><Truncate text={p.name} /> <span className="muted small">{p.code}</span></th>
                {d.days.map((x) => { const c = p.cells[x]; return <td key={x} data-label={x.slice(8)} className={c ? `att-cell ${c.status === 'APPROVED' ? 'att-info' : 'att-warn'}` : 'att-cell'}>{c && <a href="/leave/my" className="att-cell-btn" aria-label={t(c.status === 'APPROVED' ? 'teamLeaveCalendar.markApproved' : 'teamLeaveCalendar.markWaiting', { name: p.name, day: x, type: c.type, half: c.half ? ` ${t('teamLeaveCalendar.halfDay')}` : '' })} data-testid="tc-cell" data-status={c.status}>{c.code}{c.half ? '½' : ''}</a>}</td>; })}
              </tr>
          )}
        </RegisterTable>
      )}
      <p className="muted small">{t('teamLeaveCalendar.solidApprovedAmberWaiting')}</p>
      <p className="small hr-links"><Link to="/leave/balances"><Truncate text={t('teamLeaveCalendar.leaveBalanceReport')} /></Link> · <Link to="/leave/apply"><Truncate text={t('teamLeaveCalendar.applyLeave')} /></Link></p>
    </section>
  );
}
