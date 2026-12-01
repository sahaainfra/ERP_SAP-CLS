import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Workers Register (HR, part 07.08): the List Report of contract workers: search, filters by contractor, trade, skill, induction, medical and status, saved views, totals and the export (masked: the ID shows its last four digits,
// the mobile number only to those who may see it). Each user sees the workers they registered or those deployed to sites their role reaches; HR and safety see all.
export default function WorkersPage() {
  const t = useT('hr');
  usePageTitle(t('workers.workersRegister'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.worker.create');
  return (
    <section aria-labelledby="wk-title" data-testid="workers">
      <PageHeader id="wk-title" srOnly title={t('workers.workersRegister')} />
      <ListReport listCode="hr.workers" endpoint="/hr/workers" title={t('workers.workersRegister')} session={session.data}
        rowHref={(r) => `/labour/workers/worker?id=${r.id}`} onOpen={(r) => navigateTo(`/labour/workers/worker?id=${r.id}`)}
        cardFields={['workerCode', 'name', 'trade', 'contractor', 'status']} statusKey="status"
        newAction={canNew ? { label: 'Register worker', onClick: () => navigateTo('/labour/workers/new') } : undefined}
        empty={{ title: 'No worker registered', text: canNew ? 'Register the first worker with Register worker.' : 'Workers appear here once a supervisor registers them.' }} />
      <p className="small"><Link to="/labour/contractors">{t('workers.labourContractors')}</Link>{perms.includes('hr.worker.print') && <> · <Link to="/labour/cards">{t('workers.printLabourIdCards')}</Link></>} · <Link to="/labour/wages">{t('workers.wageRatesMinimumWages')}</Link></p>
    </section>
  );
}
