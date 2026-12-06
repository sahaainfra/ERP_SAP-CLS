import { useEffect, useState } from 'react';
import ListReport from '../../platform/list/ListReport.jsx';
import { useSession } from '../core/api/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { formatDate } from '../../platform/format.js';
import { PARTNER_ROLES, todayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './BusinessPartnersPage.css';

// Business Partners (Administration, part 06.04): the List Report of partners (search, filters by status and the other columns, sort, saved views, column chooser, 25/50/100 a page, export XLSX/CSV/PDF with the PAN
// hidden from roles outside finance) with quick filters for a role, a category and the compliance documents that expire within 30 days. "New partner" opens the registration wizard.
// P169: the quick filters, and the list's own search, sort, page, size and filters, are in the address (a reload, a shared link or Back from a partner opens the list as it was); the expiry window is
// said with its last day (today in India + 30, that day included); what the quick filters narrow is said in one line with Clear; on a phone the quick filters fold into a sheet; 44 px targets.
/** The last day of the expiry window: today in India plus 30 days, included. */
export const expiryLimit = (today = todayIST()) => new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
/** The quick filters of the address: { role, category, expiring }; a role the list does not know is dropped. */
export const quickFromSearch = (search) => {
  const p = new URLSearchParams(search);
  const role = p.get('role') ?? '';
  return { role: PARTNER_ROLES.some(([k]) => k === role) ? role : '', category: (p.get('category') ?? '').trim().toUpperCase().slice(0, 40), expiring: p.get('expiring') === '1' };
};
const wide = () => typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 48rem)').matches;
export default function BusinessPartnersPage() {
  const t = useT('mdm');
  usePageTitle(t('businessPartners.businessPartners'));
  const session = useSession();
  const [quick, setQuick] = useState(() => quickFromSearch(window.location.search));
  const [sheet, setSheet] = useState(wide);
  const { role, category, expiring } = quick;
  const limit = expiryLimit();
  // the quick filters follow into the address; the list's own keys (q, sort, page, filter[...]) are kept as they are
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of [['role', role], ['category', category], ['expiring', expiring ? '1' : '']]) { if (v) p.set(k, v); else p.delete(k); }
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [role, category, expiring]);
  const ctx = [...(role ? [{ key: 'roles', op: 'contains', value: role }] : []), ...(category ? [{ key: 'categories', op: 'contains', value: category }] : []), ...(expiring ? [{ key: 'nextExpiry', op: 'lte', value: limit }] : [])];
  const said = [role && PARTNER_ROLES.find(([k]) => k === role)?.[1], category && t('businessPartners.categoryIs', { category }), expiring && t('businessPartners.expiringBy', { date: formatDate(limit) })].filter(Boolean);
  // a new set of quick filters is a different list: it starts again at page 1
  const change = (next) => {
    const p = new URLSearchParams(window.location.search);
    if (p.has('page')) { p.delete('page'); window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`); }
    setQuick(next);
  };
  const canNew = session.data?.permissions?.includes('mdm.partner.edit');
  // the ListReport is keyed by the quick filters so it reads the address afresh when they change
  const key = `${role}|${category}|${expiring}`;
  return (
    <section aria-labelledby="bp-title" data-testid="business-partners" className="bp-page">
      <PageHeader id="bp-title" srOnly title={t('businessPartners.businessPartners')} />
      <details className="bp-sheet" open={sheet} onToggle={(e) => setSheet(e.currentTarget.open)} data-testid="bp-sheet">
        <summary data-testid="bp-sheet-toggle">{t('businessPartners.quickFilters')}{said.length && !sheet ? ` · ${said.join(' · ')}` : ''}</summary>
        <form className="bp-filters" aria-label={t('businessPartners.quickFilters')} onSubmit={(e) => e.preventDefault()}>
          <Field label={t('businessPartners.role')} name="role" error={null}><select value={role} onChange={(e) => change({ ...quick, role: e.target.value })} data-testid="bp-role"><option value="">{t('businessPartners.allRoles')}</option>{PARTNER_ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={t('businessPartners.category')} name="category" error={null} hint={t('businessPartners.categoryHint')}><input value={category} maxLength={40} onChange={(e) => change({ ...quick, category: e.target.value.toUpperCase() })} placeholder={t('businessPartners.forExampleSteel')} data-testid="bp-category" /></Field>
          <label className="check"><input type="checkbox" checked={expiring} onChange={(e) => change({ ...quick, expiring: e.target.checked })} data-testid="bp-expiring" />{' '}{t('businessPartners.expiringUntil', { date: formatDate(limit) })}</label>
        </form>
      </details>
      {said.length > 0 && <p className="bp-said" data-testid="bp-said"><span>{t('businessPartners.narrowedTo', { v: said.join(' · ') })}</span> <button type="button" className="btn btn-small" onClick={() => change({ role: '', category: '', expiring: false })} data-testid="bp-clear">{t('businessPartners.clear')}</button></p>}
      <ListReport key={key} listCode="mdm.partners" endpoint="/mdm/partners/register" title={t('businessPartners.businessPartners')} session={session.data} address
        rowHref={(r) => `/admin/partners/partner?id=${r.id}`} onOpen={(r) => navigateTo(`/admin/partners/partner?id=${r.id}`)}
        cardFields={['code', 'legalName', 'roles', 'status', 'nextExpiry']} statusKey="status" dateKey="updatedAt" contextFilters={ctx}
        newAction={canNew ? { label: t('businessPartners.newPartner'), onClick: () => navigateTo('/admin/partners/new') } : undefined}
        empty={{ title: said.length ? t('businessPartners.noneMatch') : t('businessPartners.noPartnerHere'), text: said.length ? t('businessPartners.noneMatchText') : canNew ? t('businessPartners.emptyKeeper') : t('businessPartners.emptyReader') }} />
      <p className="small bp-links"><Link to="/admin/partners/approvals">{t('businessPartners.partnerApprovalsAndBank')}</Link> · <Link to="/import">{t('businessPartners.importOrExport')}</Link></p>
    </section>
  );
}
