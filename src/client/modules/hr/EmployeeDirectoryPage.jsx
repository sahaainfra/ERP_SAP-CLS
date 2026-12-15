import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import ListReport from '../../platform/list/ListReport.jsx';
import { useSession } from '../core/api/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Employee Directory (HR, part 07.01): the List Report of employees (search, filters by department, site, designation, status and type, sort, saved views, column chooser, 25/50/100 a page, export XLSX/CSV/PDF with the PAN
// masked for people who may not see it). HR and payroll see the company; a manager sees the people in the reporting line and the staff deployed to their projects and sites (basic data). "New employee" opens the wizard.
// P177: the quick filters (status, type, work location) and the list's own search, sort, page, size and filters are in the address (a reload, a shared link or Back from an employee opens the list as it was);
// what the quick filters narrow is said in one line with Clear; a new set of quick filters starts again at page 1; 44 px targets; the texts in en, hi and te.
const LOCATIONS = ['HO', 'SITE'];
/** The quick filters of the address: { status, type, location }; a value the directory does not know is dropped. */
export const directoryQuickOf = (search) => {
  const p = new URLSearchParams(search);
  const pick = (k, ok) => { const v = p.get(k) ?? ''; return ok.includes(v) ? v : ''; };
  return { status: pick('status', Object.keys(EMPLOYMENT_STATUS)), type: pick('type', EMPLOYMENT_TYPES.map(([k]) => k)), location: pick('location', LOCATIONS) };
};
export default function EmployeeDirectoryPage() {
  const t = useT('hr');
  usePageTitle(t('employeeDirectory.employeeDirectory'));
  const session = useSession();
  const [quick, setQuick] = useState(() => directoryQuickOf(window.location.search));
  const { status, type, location } = quick;
  // the quick filters follow into the address; the list's own keys (q, sort, page, filter[...]) are kept as they are
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of [['status', status], ['type', type], ['location', location]]) { if (v) p.set(k, v); else p.delete(k); }
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [status, type, location]);
  // a new set of quick filters is a different list: it starts again at page 1
  const change = (next) => {
    const p = new URLSearchParams(window.location.search);
    if (p.has('page')) { p.delete('page'); window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`); }
    setQuick(next);
  };
  const ctx = [...(status ? [{ key: 'status', op: 'eq', value: status }] : []), ...(type ? [{ key: 'employmentType', op: 'eq', value: type }] : []), ...(location ? [{ key: 'locationType', op: 'eq', value: location }] : [])];
  const said = [status && optionLabel(EMPLOYMENT_STATUS[status][1]), type && optionLabel(EMPLOYMENT_TYPES.find(([k]) => k === type)?.[1]), location && (location === 'SITE' ? t('employeeDirectory.site') : t('employeeDirectory.headOffice'))].filter(Boolean);
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.employee.create');
  return (
    <section aria-labelledby="ed-title" data-testid="employee-directory" className="hr-cls hr-workspace">
      <PageHeader id="ed-title" srOnly title={t('employeeDirectory.employeeDirectory')} />
      <form className="srch-form" aria-label={t('employeeDirectory.quickFilters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('employeeDirectory.status')} name="status" error={null}><select value={status} onChange={(e) => change({ ...quick, status: e.target.value })} data-testid="ed-status"><option value="">{t('employeeDirectory.all')}</option>{Object.entries(EMPLOYMENT_STATUS).map(([k, [, l]]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
        <Field label={t('employeeDirectory.type')} name="type" error={null}><select value={type} onChange={(e) => change({ ...quick, type: e.target.value })} data-testid="ed-type"><option value="">{t('employeeDirectory.all')}</option>{EMPLOYMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
        <Field label={t('employeeDirectory.workLocation')} name="location" error={null}><select value={location} onChange={(e) => change({ ...quick, location: e.target.value })} data-testid="ed-location"><option value="">{t('employeeDirectory.all')}</option><option value="HO">{t('employeeDirectory.headOffice')}</option><option value="SITE">{t('employeeDirectory.site')}</option></select></Field>
      </form>
      {said.length > 0 && <p className="hr-said" data-testid="ed-said"><span>{t('employeeDirectory.narrowedTo', { v: said.join(' · ') })}</span> <button type="button" className="btn btn-small" onClick={() => change({ status: '', type: '', location: '' })} data-testid="ed-clear"><Truncate text={t('employeeDirectory.clear')} /></button></p>}
      <ListReport key={`${status}|${type}|${location}`} listCode="hr.employees" endpoint="/hr/employees" title={t('employeeDirectory.employeeDirectory')} session={session.data} address
        rowHref={(r) => `/hr/employees/employee?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/employees/employee?id=${r.id}`)}
        cardFields={['name', 'doj', 'status', 'code', 'designation', 'department']} statusKey="status" dateKey="doj" contextFilters={ctx}
        newAction={canNew ? { label: t('employeeDirectory.newEmployee'), onClick: () => navigateTo('/hr/employees/new') } : undefined}
        empty={{ title: said.length ? t('employeeDirectory.noneMatch') : t('employeeDirectory.noEmployeeHere'), text: said.length ? t('employeeDirectory.noneMatchText') : canNew ? t('employeeDirectory.emptyMaker') : t('employeeDirectory.emptyReader') }} />
      <p className="small hr-links"><Link to="/hr"><Truncate text={t('employeeDirectory.hrOverview')} /></Link>{perms.includes('hr.employee.import') && <> · <Link to="/import"><Truncate text={t('employeeDirectory.importOrExport')} /></Link></>}</p>
    </section>
  );
}
