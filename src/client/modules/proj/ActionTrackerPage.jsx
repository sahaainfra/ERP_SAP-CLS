import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { ErrorState } from '../../platform/feedback/states.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { tm } from './api.js';
import { AsOf } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Action Item Tracker (part 10.05, FR-05): the actions of all issued minutes with the live status of their tasks, overdue ones marked; the figures above are the same data.
// P323: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a meeting return to the same rows); the figures read in India time with Refresh, each named
// and a failure to read them said with Try again (it was silent: the figures vanished); the meetings linked; 44 px targets. The rows, figures and export are the server's, within the person's project scope.
const FIGS = [['total', 'trk.total'], ['open', 'trk.open'], ['inProgress', 'trk.inProgress'], ['blocked', 'trk.blocked'], ['done', 'trk.done'], ['overdue', 'trk.overdueTitle']];
export default function ActionTrackerPage() {
  const t = useT('proj');
  usePageTitle(t('trk.title'));
  const session = useSession();
  const sq = useQuery({ queryKey: ['proj', 'action-summary'], queryFn: () => tm.actionSummary(null), retry: false });
  const s = sq.data;
  return (
    <section aria-labelledby="trk-h" data-testid="action-tracker" className="hr-cls bd-pages">
      <PageHeader id="trk-h" srOnly title={t('trk.title')} />
      <AsOf query={sq} t={t} testid="trk-asof" />
      {sq.isError && <ErrorState error={sq.error} onRetry={sq.refetch} />}
      {s && (
        <dl className="op-figures" data-testid="trk-figures" aria-label={t('trk.figures')}>
          {FIGS.map(([k, label]) => <div key={k}><dt>{t(label)}</dt><dd data-testid={`trk-${k === 'inProgress' ? 'in-progress' : k}`}>{s[k]}</dd></div>)}
        </dl>
      )}
      <ListReport listCode="proj.meeting_actions" endpoint="/proj/meeting-actions" exportEndpoint="/ui/lists/proj.meeting_actions/export" title={t('trk.title')} session={session.data} address rowHref={(r) => `/proj/meeting?id=${r.meetingId}&tab=actions`} onOpen={(r) => navigateTo(`/proj/meeting?id=${r.meetingId}&tab=actions`)} cardFields={['meeting', 'description', 'owner', 'dueDate', 'statusLabel']} empty={{ title: t('trk.emptyTitle'), text: t('trk.emptyText') }} />
      <p className="small hr-links"><Link to="/proj/meetings">{t('mtg.listTitle')}</Link></p>
    </section>
  );
}
