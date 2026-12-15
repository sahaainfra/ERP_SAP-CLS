import Truncate from '../../platform/design/Truncate.jsx';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { ess } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { readAt } from './hrAddress.js';
import './hr-pages.css';

// My HR (HR, part 07.09, FR-01 and FR-04): the home of an employee on a phone or a computer, in English or Hindi: where I stand today (in, out, late), the month so far, my leave balances, what is waiting (my requests in approval,
// what was returned to me, what waits for my decision, policies to acknowledge) and the doors to what I do most: punch, apply for leave, correct a punch, ask for a letter, change my details. Everything on it is my own.
// P228: the time the page was read is shown (India time) with Refresh, so a phone left open says how old its figures are; each count is the server's own and opens the list behind it; 44 px targets
// for the links and the doors; the texts in en, hi and te.
const TONE = { WORKING: 'ACTIVE', PRESENT: 'ACTIVE', ON_DUTY: 'ACTIVE', HALF_DAY: 'AT_RISK', NOT_IN: 'AT_RISK', ON_LEAVE: 'IN_REVIEW', ABSENT: 'OVERDUE', MISSING_PUNCH: 'OVERDUE', WEEKLY_OFF: 'CLOSED', HOLIDAY: 'CLOSED', COMP_OFF: 'ACTIVE' };
export default function MyHrPage() {
  const t = useT('ess');
  usePageTitle(t('home.title'));
  const q = useQuery({ queryKey: ['ess', 'home'], queryFn: ess.home, retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('home.title')} permission="hr.ess.view" />;
  if (q.isPending) return <Skeleton label={t('home.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const h = q.data;
  const pend = [['leave', '/leave/my'], ['regularisations', '/att/regularisation'], ['overtime', '/att/overtime'], ['letters', '/my-hr/letters'], ['profile', '/my-hr/profile']].filter(([k]) => h.pending[k] > 0);
  const stat = (k, v) => <div key={k}><dt><Truncate text={t(`month.${k}`)} lines={2} /></dt><dd data-testid={`mh-month-${k}`}>{v}</dd></div>;
  return (
    <section aria-labelledby="mh-title" data-testid="my-hr" className="hr-cls hr-workspace">
      <PageHeader id="mh-title" title={t('home.title')} />
      <p className="muted small hr-asof hr-said" data-testid="mh-asof"><span>{t('home.readAt', readAt(q.dataUpdatedAt))}</span><button type="button" className="btn btn-small" onClick={() => q.refetch()} disabled={q.isFetching} data-testid="mh-refresh"><Truncate text={q.isFetching ? t('home.refreshing') : t('home.refresh')} /></button></p>
      <p data-testid="mh-who"><strong>{h.employee.name}</strong> <span className="muted small">{h.employee.code}{h.employee.designation ? ` · ${h.employee.designation}` : ''}{h.employee.site ? ` · ${h.employee.site}` : ''}</span></p>
      <div className="mdm-panel" data-testid="mh-today">
        <h2><Truncate text={t('home.today')} lines={2} /></h2>
        <p><StatusBadge status={TONE[h.today.status] ?? 'ACTIVE'} label={t(`status.${h.today.status}`)} /> {h.today.late && <StatusBadge status="AT_RISK" label={t('home.late')} />}</p>
        <p className="muted" data-testid="mh-times">{h.today.inTime ? t('home.in', { time: h.today.inTime }) : t('home.noPunch')}{h.today.outTime ? ` · ${t('home.out', { time: h.today.outTime })}` : ''}</p>
      </div>
      <h2><Truncate text={t('home.month')} lines={2} /></h2>
      <dl className="op-figures" data-testid="mh-month">{stat('present', h.month.present)}{stat('absent', h.month.absent)}{stat('late', h.month.late)}{stat('leave', h.month.leave)}{stat('missing', h.month.missing)}</dl>
      {h.balances.length > 0 && <><h2><Truncate text={t('home.balances')} lines={2} /></h2><dl className="op-figures" data-testid="mh-balances">{h.balances.map((b) => <div key={b.code}><dt><Truncate text={b.name} lines={2} /></dt><dd data-code={b.code}>{b.remaining}</dd></div>)}</dl></>}
      <h2><Truncate text={t('home.pending')} lines={2} /></h2>
      <ul className="mdm-list" data-testid="mh-pending">
        {h.waitingForMe > 0 && <li><Link to="/work/approvals">{t('pending.waiting')}: {h.waitingForMe}</Link></li>}
        {h.pending.returned > 0 && <li data-testid="mh-returned">{t('pending.returned')}: {h.pending.returned}</li>}
        {pend.map(([k, to]) => <li key={k}><Link to={to}>{t(`pending.${k}`)}: {h.pending[k]}</Link></li>)}
        {h.policies?.toAcknowledge > 0 && <li><Link to="/collab/my-policies">{t('pending.policies')}: {h.policies.toAcknowledge}</Link></li>}
        {!h.waitingForMe && !h.pending.returned && pend.length === 0 && !(h.policies?.toAcknowledge > 0) && <li className="muted">{t('pending.none')}</li>}
      </ul>
      <h2><Truncate text={t('home.actions')} lines={2} /></h2>
      <div className="actions-row" data-testid="mh-actions">
        <Link to="/att/punch" className="btn btn-primary"><Truncate text={t('act.punch')} /></Link>
        {h.can.leave && <Link to="/leave/apply" className="btn"><Truncate text={t('act.leave')} /></Link>}
        {h.can.regularise && <Link to="/att/regularisation" className="btn"><Truncate text={t('act.regularise')} /></Link>}
        {h.can.letter && <Link to="/my-hr/letters" className="btn"><Truncate text={t('act.letter')} /></Link>}
        <Link to="/my-hr/profile" className="btn"><Truncate text={t('act.profile')} /></Link>
        <Link to="/my-hr/attendance" className="btn"><Truncate text={t('act.attendance')} /></Link>
        {h.can.leave && <Link to="/leave/my" className="btn"><Truncate text={t('act.myleave')} /></Link>}
        {h.isManager && <Link to="/my-team" className="btn" data-testid="mh-team"><Truncate text={t('act.team')} /></Link>}
      </div>
    </section>
  );
}
