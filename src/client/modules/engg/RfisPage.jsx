import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import '../hr/hr-pages.css';
import './engg-cls.css';

// RFI Register (part 11.02, FR-05): every RFI you may see with its ball in court, ageing and impacts; a new one is raised on the Raise RFI page.
// P341: the list's search, sort, page, size and filters in the address, the project kept (a reload, a shared link and Back from an RFI return to the same rows); Raise only with the right to raise, opening
// the raise page for the same project; the dashboard linked for the same project; 44 px targets. The rows, ball in court and ageing are the server's, within the person's project scope.
export default function RfisPage() {
  const t = useT('engg');
  usePageTitle(t('rfi.registerTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  return (
    <section aria-labelledby="rfis-h" data-testid="eg-rfis" className="hr-cls bd-pages">
      <PageHeader id="rfis-h" srOnly title={t('rfi.registerTitle')} />
      <div className="actions-row no-print">
        {perms.includes('engg.rfi.create') && <button type="button" className="btn btn-primary" onClick={() => navigateTo(fp ? `/engg/rfi-raise?projectId=${fp}` : '/engg/rfi-raise')} data-testid="rfi-new">{t('nav.raise')}</button>}
        <span className="hr-links" data-testid="rfis-links"><Link to={fp ? `/engg/rfi-dashboard?projectId=${fp}` : '/engg/rfi-dashboard'}>{t('rfid.title')}</Link></span>
      </div>
      <ListReport listCode="engg.rfis" endpoint="/engg/rfis" title={t('rfi.registerTitle')} session={session.data} address rowHref={(r) => `/engg/rfi?id=${r.id}`} onOpen={(r) => navigateTo(`/engg/rfi?id=${r.id}`)} cardFields={['rfiNo', 'subject', 'priorityLabel', 'statusLabel']} statusKey="statusLabel"
        empty={{ title: t('rfi.emptyTitle'), text: t('rfi.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
