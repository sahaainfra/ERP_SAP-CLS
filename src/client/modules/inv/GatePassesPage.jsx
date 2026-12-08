import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Related } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Returnable Gate Passes (part 16.02, FR-06): tools and equipment that left the site and are due back, with the overdue filter. The same alert is sent every morning for each pass past its date.
// P454: "all" and "overdue" are two 44 px tabs, the one shown marked current and kept in the address (`overdue=1`); the list keeps its search, sort and page in the address too, so Back from a pass
// returns to the same rows. Which passes are overdue (out, returnable, past the return date in India time) stays the server's.
export default function GatePassesPage() {
  const t = useT('inv'); usePageTitle(t('g.returnables')); const session = useSession(); const sp = useSearch(); const overdue = sp.get('overdue') === '1'; const perms = session.data?.permissions ?? [];
  const views = [['all', '/inv/gate-passes', t('g.showAll'), !overdue], ['overdue', '/inv/gate-passes?overdue=1', t('g.showOverdue'), overdue]];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="gp-h" data-testid="gate-passes"><PageHeader id="gp-h" title={t('g.returnables')} subtitle={overdue ? t('g.overdueIntro') : t('g.returnablesIntro')} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('g.passViews')} data-testid="gp-views">{views.map(([k, to, text, on]) => <Link key={k} to={to} className={`st-tab${on ? ' is-current' : ''}`} aria-current={on ? 'page' : undefined} data-testid={k === 'overdue' ? 'gp-overdue-toggle' : 'gp-all-toggle'}>{text}</Link>)}</nav>
      <Related t={t} links={[{ to: '/inv/gate-register', text: t('g.registerTitle'), testid: 'gp-register' }, { to: '/inv/gate-pass', text: t('g.newPass'), testid: 'gp-new', show: perms.includes('inv.pass.create') }]} />
      <ListReport key={overdue ? 'o' : 'a'} listCode="inv.gate_passes" endpoint="/inv/passes" exportEndpoint="/ui/lists/inv.gate_passes/export" title={overdue ? t('g.showOverdue') : t('g.returnables')} session={session.data} rowHref={(r) => `/inv/gate-pass?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/gate-pass?id=${r.id}`)} cardFields={['docNo', 'destination', 'expectedReturn', 'status']} statusKey="status" dateKey="date"
        contextFilters={[{ key: 'returnable', op: 'eq', value: 'Y' }, ...(overdue ? [{ key: 'overdue', op: 'eq', value: 'Y' }] : [])]} empty={overdue ? { title: t('g.overdueEmptyTitle'), text: t('g.overdueEmptyBody') } : { title: t('g.passEmptyTitle'), text: t('g.passEmptyBody') }} address /></section>
  );
}
