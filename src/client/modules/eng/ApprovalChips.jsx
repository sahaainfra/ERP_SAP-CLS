import { todayIST } from '../../../shared/dates.js';
import { useT } from '../../platform/i18n/index.js';
import { Link } from '../core/pages/ui.jsx';
import Truncate from '../../platform/design/Truncate.jsx';

export function dueToday(row) {
  return Boolean(row.dueAt) && todayIST(new Date(row.dueAt)) === todayIST();
}

export const slaKeys = {
  ON_TRACK: 'inbox.onTrack',
  DUE_SOON: 'inbox.dueSoon2',
  OVERDUE: 'inbox.pastDue',
  ESCALATED: 'inbox.escalated',
};

// Today has no corresponding server filter. Keep the server's order, selection
// and pagination intact and mark matches in the loaded page.
export default function ApprovalChips({ today, overdue, onToday, onOverdue, data }) {
  const t = useT('eng');
  const count = today ? data.rows.filter(dueToday).length : 0;
  return <>
    <div className="lr-quick eng-quick" role="group" aria-label={t('inbox.quick')}>
      <button type="button" className={today ? 'lr-chip is-on' : 'lr-chip'} aria-pressed={today} onClick={onToday}>
        <Truncate text={t('inbox.today')} />
      </button>
      <button type="button" className={overdue ? 'lr-chip is-on' : 'lr-chip'} aria-pressed={overdue} onClick={onOverdue}>
        <Truncate text={t('inbox.pastDue')} />
      </button>
      <Link className="lr-chip" to="/approvals/submissions"><Truncate text={t('inbox.byMe')} /></Link>
    </div>
    {today && <p className="small muted" role="status">
      {t('inbox.showToday')} <strong>{count}</strong> · {data.rows.length < data.total ? t('inbox.highlight') : t('inbox.todayScope')}
    </p>}
  </>;
}
