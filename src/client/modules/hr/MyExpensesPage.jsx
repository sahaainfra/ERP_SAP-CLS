import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';

// My Claims & Advances (HR, part 07.12): the list reports of expense claims, advances and travel requests: an employee sees their own, a manager those of the team, accounts and HR all of them; each opens the record; New starts a draft.
// P247: the list shown (`tab=`) and its search, sort, page, size and filters are in the address (a reload, a shared link or Back from a claim opens the same rows); another list starts from its own
// defaults; the links under the lists only to pages the person may open; 44 px targets.
const TABS = [['claims', 'hr.claims', '/hr/claims', '/expenses/claim', 'hr.claim.create'], ['advances', 'hr.advances', '/hr/advances', '/expenses/advance', 'hr.advance.create'], ['travel', 'hr.travel_requests', '/hr/travel-requests', '/expenses/travel', 'hr.travel_request.create']];
/** The list the address asks for, or the claims. */
export const expenseTabOf = (search) => { const k = new URLSearchParams(search).get('tab'); return TABS.some(([x]) => x === k) ? k : 'claims'; };
export default function MyExpensesPage() {
  const t = useT('exp');
  usePageTitle(t('my.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const [tab, setTab0] = useState(() => expenseTabOf(window.location.search));
  useEffect(() => { const back = () => setTab0(expenseTabOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // another list: its own search, sort, page and filters start afresh (the address keeps only the list chosen)
  const setTab = (k) => {
    if (k === tab) return;
    const url = `${window.location.pathname}${k === 'claims' ? '' : `?tab=${k}`}`;
    window.history.replaceState(window.history.state, '', url);
    setTab0(k);
  };
  const [, code, endpoint, route, create] = TABS.find((x) => x[0] === tab);
  const fields = { claims: ['docNo', 'purpose', 'total', 'status'], advances: ['docNo', 'type', 'amount', 'balance', 'status'], travel: ['docNo', 'to', 'startDate', 'estCost', 'status'] }[tab];
  const links = [['hr.claim.approve', '/expenses/approvals', t('appr.title')], ['hr.expense.report', '/expenses/analysis', t('ana.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="me-title" data-testid="my-expenses" className="hr-cls hr-workspace">
      <PageHeader id="me-title" srOnly title={t('my.title')} />
      <div className="op-tabs" role="tablist" aria-label={t('my.title')}>{TABS.map(([k]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab(k)} data-testid={`me-tab-${k}`}><Truncate text={t(`my.tab.${k}`)} /></button>)}</div>
      <ListReport key={tab} listCode={code} endpoint={endpoint} title={t(`my.tab.${tab}`)} session={session.data} address rowHref={(r) => `${route}?id=${r.id}`} onOpen={(r) => navigateTo(`${route}?id=${r.id}`)} cardFields={fields} statusKey="status" dateKey={{ claims: 'periodFrom', travel: 'startDate' }[tab]}
        newAction={perms.includes(create) ? { label: t(`my.new.${tab}`), onClick: () => navigateTo(route) } : undefined} empty={{ title: t('my.emptyTitle'), text: t('my.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="me-links">{links.map(([p, to, label], i) => <span key={p}>{i > 0 && ' · '}<Link to={to}><Truncate text={label} /></Link></span>)}</p>}
    </section>
  );
}
