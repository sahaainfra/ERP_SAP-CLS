import Truncate from '../../platform/design/Truncate.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { LICENCE_STATE, dayIST, lab } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Labour Contractors (HR, part 07.08, FR-01, FR-06 and FR-08): the labour contractors of the partner master with the state of the CLRA licence, the most workers allowed, the workers registered, deployed and punched in on the day,
// and a state that says which need attention (licence ended or ending, more workers than licensed). A row opens the compliance of the contractor.
// P224: the day of the strength is in the address (`date=`), so a reload, a shared link or Back from a contractor shows the same day; the count of contractors and of those needing attention is the
// server's own; the time the list was read is shown; 44 px targets; the texts in en, hi and te.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ATTENTION = new Set(['EXPIRING', 'EXPIRED', 'NO_LICENCE', 'OVER']);
/** The day in the address (`date=`): today when absent or not a date. */
export const strengthDayOf = (search) => { const d = new URLSearchParams(search).get('date'); return d && DAY.test(d) ? d : dayIST(0); };
export default function ContractorsPage() {
  const t = useT('hr');
  const columns = useMemo(() => [
    { key: 'name', label: t('contractors.contractor') },
    { key: 'state', label: t('contractors.licence'), ...statusOptions(LICENCE_STATE, code => t(`contractors.state.${code}`)) },
    { key: 'licenceValidUntil', label: t('contractors.validUntil'), type: 'date' },
    { key: 'maxWorkers', label: t('contractors.allowed'), type: 'number' },
    { key: 'registered', label: t('contractors.registered'), type: 'number' },
    { key: 'deployed', label: t('contractors.deployed'), type: 'number' },
    { key: 'present', label: t('contractors.present'), type: 'number' },
  ], [t]);
  usePageTitle(t('contractors.labourContractors'));
  const [date, setDate0] = useState(() => strengthDayOf(window.location.search));
  useEffect(() => { const back = () => setDate0(strengthDayOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setDate = (d) => { if (!DAY.test(d)) return; setDate0(d); writeParam('date', d, dayIST(0)); };
  const q = useQuery({ queryKey: ['lab', 'contractors', date], queryFn: () => lab.contractors({ date }), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('contractors.labourContractors')} permission="hr.worker.view" />;
  const rows = q.data ?? [];
  return (
    <section aria-labelledby="lc-title" data-testid="contractors" className="hr-cls hr-workspace">
      <PageHeader id="lc-title" title={t('contractors.labourContractors')} />
      <form className="srch-form" aria-label={t('contractors.parameters')} onSubmit={(e) => e.preventDefault()}><Field label={t('contractors.strengthOn')} name="date" error={null}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="lc-date" /></Field></form>
      {q.data && <p className="muted small hr-asof" data-testid="lc-asof">{t('contractors.countRead', { n: rows.length, attention: rows.filter((c) => ATTENTION.has(c.state)).length, ...readAt(q.dataUpdatedAt) })}</p>}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('contractors.loadingTheContractors')} rows={4} /> : rows.length === 0 ? <EmptyState title={t('contractors.noLabourContractor')} message={t('contractors.emptyHelp')} /> : (
        <PlainTable title={t('contractors.labourContractors2')} rows={rows} testId="lc-table" columns={columns}>
          {(c) => (
              <tr key={c.id} data-testid="lc-row" data-state={c.state}>
                <th scope="row" data-label={t('contractors.contractor')}><Link to={`/labour/contractors/contractor?id=${c.id}`}><Truncate text={c.name} /></Link> <span className="muted small">{c.code}</span></th>
                <td data-label={t('contractors.licence')}><StatusBadge status={LICENCE_STATE[c.state][0]} label={t(`contractors.state.${c.state}`)} /></td><td data-label={t('contractors.validUntil')}>{c.licenceValidUntil ?? '—'}</td>
                <td className="num" data-label={t('contractors.allowed')}>{c.maxWorkers ?? '—'}</td><td className="num" data-label={t('contractors.registered')}>{c.registered}</td><td className="num" data-label={t('contractors.deployed')}>{c.deployed}</td><td className="num" data-label={t('contractors.present')}>{c.present}</td>
              </tr>)}
        </PlainTable>
      )}
      <p className="small hr-links"><Link to="/labour/workers"><Truncate text={t('contractors.workersRegister')} /></Link> · <Link to="/labour/wages"><Truncate text={t('contractors.wageRatesMinimumWages')} /></Link></p>
    </section>
  );
}
