import Truncate from '../../platform/design/Truncate.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, ess } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import AsOf from './AsOf.jsx';
import { writeParam } from './hrAddress.js';

// My Team (HR, part 07.09, FR-02): for a manager, the people who report to them, directly or through others: who is in, on leave, absent or not in yet on a day, what waits for the manager's decision (leave, regularisation, overtime, letters
// and the rest), who is away in the next 14 days. A team member shows name, post, place and today only: no bank, ID, salary or address. Works on a phone, in English or Hindi.
const TONE = { WORKING: 'ACTIVE', PRESENT: 'ACTIVE', ON_DUTY: 'ACTIVE', HALF_DAY: 'AT_RISK', NOT_IN: 'AT_RISK', ON_LEAVE: 'IN_REVIEW', ABSENT: 'OVERDUE', MISSING_PUNCH: 'OVERDUE', WEEKLY_OFF: 'CLOSED', HOLIDAY: 'CLOSED', COMP_OFF: 'ACTIVE' };
const WHERE = { leave: '/leave/approvals', regularisation: '/att/approvals', overtime: '/att/approvals', manual: '/att/approvals', letter: '/work/approvals', worker: '/work/approvals', visit: '/work/approvals' };
// P232: the day is in the address (`date=`; a reload, a shared link and Back show the same day), with a button back to today; the figures are the server's own, dated in India time with a way
// to read them again; each link and control is 44 px; the texts in en, hi and te.
/** The day the address asks for (yyyy-mm-dd), or today in India. */
export const teamDayOf = (search) => { const d = new URLSearchParams(search).get('date'); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : dayIST(0); };
export default function MyTeamPage() {
  const t = useT('ess');
  const columns = useMemo(() => [
    { key: 'name', label: t('team.members') },
    { key: 'status', label: t('att.title'), ...statusOptions(TONE, code => t(`status.${code}`)) },
    { key: 'inTime', label: t('home.in', { time: '' }).trim() },
    { key: 'outTime', label: t('home.out', { time: '' }).trim() },
  ], [t]);
  usePageTitle(t('team.title'));
  const [date, setDate0] = useState(() => teamDayOf(window.location.search));
  const setDate = (d) => { setDate0(d); writeParam('date', d, dayIST(0)); };
  const q = useQuery({ queryKey: ['ess', 'team', date], queryFn: () => ess.team(date), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('team.title')} permission="hr.ess.team" />;
  const d = q.data;
  return (
    <section aria-labelledby="mt-title" data-testid="my-team" className="hr-cls hr-workspace">
      <PageHeader id="mt-title" title={t('team.title')} />
      <form className="srch-form" aria-label={t('team.date')} onSubmit={(e) => e.preventDefault()}><Field label={t('team.date')} name="date" error={null}><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} data-testid="mt-date" /></Field>{date !== dayIST(0) && <div className="actions"><button type="button" className="btn" onClick={() => setDate(dayIST(0))} data-testid="mt-today"><Truncate text={t('team.today')} /></button></div>}</form>
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('team.title')} rows={5} /> : d.members.length === 0 ? <EmptyState title={t('team.none')} message="" /> : (
        <>
          <AsOf query={q} t={t} keys={['home.readAt', 'home.refresh', 'home.refreshing']} testid="mt-asof" />
          <dl className="op-figures" data-testid="mt-summary">{[['total', d.summary.total], ['present', d.summary.present], ['onLeave', d.summary.onLeave], ['absent', d.summary.absent], ['notIn', d.summary.notIn], ['late', d.summary.late]].map(([k, n]) => <div key={k}><dt><Truncate text={t(`team.${k}`)} lines={2} /></dt><dd data-testid={`mt-${k}`}>{n}</dd></div>)}</dl>
          <h2><Truncate text={t('team.approvals')} lines={2} /></h2>
          {d.approvalsTotal === 0 ? <p className="muted">{t('pending.none')}</p> : <ul className="mdm-list" data-testid="mt-approvals">{Object.entries(d.approvals).map(([k, n]) => <li key={k}><Link to={WHERE[k] ?? '/work/approvals'}>{t(`team.kind.${k}`)}: {n}</Link></li>)}</ul>}
          <h2><Truncate text={t('team.away')} lines={2} /></h2>
          {d.away.length === 0 ? <p className="muted">{t('team.nobodyAway')}</p> : <ul className="mdm-list" data-testid="mt-away">{d.away.map((a) => <li key={a.id}>{a.name}: {a.from}{a.to !== a.from ? ` – ${a.to}` : ''} ({a.type}{a.waiting ? `, ${t('team.waiting')}` : ''})</li>)}</ul>}
          <h2 className="sr-only">{t('team.members')}</h2>
          <PlainTable title={t('team.members')} rows={d.members} testId="mt-table" columns={columns}>
            {(m) => (
                <tr key={m.id} data-testid="mt-row" data-code={m.code} data-status={m.status}>
                  <th scope="row" data-label={t('team.members')}><Truncate text={m.name} /> <span className="muted small">{m.code}{m.designation ? ` · ${m.designation}` : ''}{m.direct ? '' : ` · ${t('team.indirect')}`}</span></th>
                  <td data-label={t('att.title')}><StatusBadge status={TONE[m.status] ?? 'ACTIVE'} label={m.leaveType && m.status === 'ON_LEAVE' ? `${t('status.ON_LEAVE')}: ${m.leaveType}` : t(`status.${m.status}`)} />{m.late ? ` · ${t('home.late')}` : ''}</td><td data-label={t('home.in', { time: '' }).trim()}>{m.inTime ?? '—'}</td><td data-label={t('home.out', { time: '' }).trim()}>{m.outTime ?? '—'}</td>
                </tr>)}
          </PlainTable>
          <p className="small hr-links"><Link to="/leave/calendar"><Truncate text={t('act.myleave')} /></Link> · <Link to="/my-hr"><Truncate text={t('home.title')} /></Link></p>
        </>
      )}
    </section>
  );
}
