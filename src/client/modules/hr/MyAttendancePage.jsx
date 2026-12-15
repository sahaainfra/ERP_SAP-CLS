import Truncate from '../../platform/design/Truncate.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, ess } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// My Attendance (HR, part 07.09, FR-01): my days of a month from the register (in, out, late, hours, paid or not) and the punches of today, with the doors to correct a punch. Only my own days are ever read.
// P229: the month is in the address (`month=`), so a reload, a shared link or Back opens the same month (a month to come, or not a month, opens this one); the totals are the server's own; the punches
// of today are in India time; the time the page was read is shown; 44 px targets; the texts in en, hi and te.
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The month in the address (`month=`): this month when absent, not a month or still to come. */
export const myMonthOf = (search, now = dayIST(0).slice(0, 7)) => { const m = new URLSearchParams(search).get('month'); return m && MONTH.test(m) && m <= now ? m : now; };
const ist = (iso) => new Date(Date.parse(iso) + 19_800_000).toISOString().slice(11, 16);
const TONE = { PRESENT: 'ACTIVE', ON_DUTY: 'ACTIVE', HALF_DAY: 'AT_RISK', ON_LEAVE: 'IN_REVIEW', ABSENT: 'OVERDUE', MISSING_PUNCH: 'OVERDUE', WEEKLY_OFF: 'CLOSED', HOLIDAY: 'CLOSED', COMP_OFF: 'ACTIVE', HOLIDAY_WORKED: 'ACTIVE', WEEKLY_OFF_WORKED: 'ACTIVE' };
export default function MyAttendancePage() {
  const t = useT('ess');
  const columns = useMemo(() => [
    { key: 'date', label: t('team.date'), type: 'date' },
    { key: 'status', label: t('att.title'), ...statusOptions(TONE, code => t(`status.${code}`)) },
    { key: 'in', label: t('att.in') },
    { key: 'out', label: t('att.out') },
  ], [t]);
  usePageTitle(t('att.title'));
  const [month, setMonth0] = useState(() => myMonthOf(window.location.search));
  useEffect(() => { const back = () => setMonth0(myMonthOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setMonth = (m) => { if (!MONTH.test(m) || m > dayIST(0).slice(0, 7)) return; setMonth0(m); writeParam('month', m, dayIST(0).slice(0, 7)); };
  const q = useQuery({ queryKey: ['ess', 'attendance', month], queryFn: () => ess.attendance(month), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('att.title')} permission="hr.ess.view" />;
  const d = q.data;
  return (
    <section aria-labelledby="ma-title" data-testid="my-attendance" className="hr-cls hr-workspace">
      <PageHeader id="ma-title" title={t('att.title')} />
      <form className="srch-form" aria-label={t('att.month')} onSubmit={(e) => e.preventDefault()}><Field label={t('att.month')} name="month" error={null}><input type="month" value={month} max={dayIST(0).slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} data-testid="ma-month" /></Field></form>
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('att.title')} rows={5} /> : (
        <>
          <p className="muted small hr-asof" data-testid="ma-asof">{t('att.readAt', { days: d.days.length, ...readAt(q.dataUpdatedAt) })}</p>
          <div className="mdm-panel" data-testid="ma-today"><h2><Truncate text={t('att.punches')} lines={2} /></h2>
            <p><StatusBadge status={TONE[d.today.status] ?? 'ACTIVE'} label={t(`status.${d.today.status}`)} /></p>
            {d.today.punches.length === 0 ? <p className="muted">{t('home.noPunch')}</p> : <ul className="mdm-list">{d.today.punches.map((p, i) => <li key={i}>{p.type === 'IN' ? t('home.in', { time: ist(p.at) }) : t('home.out', { time: ist(p.at) })} ({t(`result.${p.result}`)})</li>)}</ul>}
          </div>
          <dl className="op-figures" data-testid="ma-totals"><div><dt><Truncate text={t('att.paid')} lines={2} /></dt><dd data-testid="ma-paid">{d.totals.paidDays}</dd></div><div><dt><Truncate text={t('att.lop')} lines={2} /></dt><dd data-testid="ma-lop">{d.totals.lopDays}</dd></div><div><dt><Truncate text={t('att.late')} lines={2} /></dt><dd data-testid="ma-late">{d.totals.lateMarks}</dd></div><div><dt><Truncate text={t('att.ot')} lines={2} /></dt><dd data-testid="ma-ot">{d.totals.otMinutes}</dd></div></dl>
          {d.days.length === 0 ? <EmptyState title={t('att.empty')} message="" /> : (
            <PlainTable title={t('att.legend')} rows={d.days} testId="ma-table" columns={columns}>
              {(x) => (
                  <tr key={x.date} data-testid="ma-row" data-status={x.status}><th scope="row" data-label={t('team.date')}>{x.date}</th><td data-label={t('att.title')}><StatusBadge status={TONE[x.status] ?? 'ACTIVE'} label={t(`status.${x.status}`)} />{x.late ? ` · ${t('home.late')}` : ''}</td><td data-label={t('att.in')}>{x.in ?? '—'}</td><td data-label={t('att.out')}>{x.out ?? '—'}</td></tr>)}
            </PlainTable>
          )}
          <p className="small hr-links"><Link to="/att/regularisation"><Truncate text={t('act.regularise')} /></Link> · <Link to="/my-hr"><Truncate text={t('home.title')} /></Link></p>
        </>
      )}
    </section>
  );
}
