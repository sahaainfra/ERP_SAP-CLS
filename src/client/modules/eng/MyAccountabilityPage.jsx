import './AccountabilityPages.css';
import { useState } from 'react';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useMe } from '../../platform/accountability/api.js';
import { Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';

// My Accountability (part 04.05, section 7.2): what I answer for, what of mine is past its time, what I did lately, and my own figures. It needs no permission: it is only
// about the person who opens it. The figures are an input to a review by a person, never a penalty on their own.
export const ACTION = { created: 'Created', submitted: 'Submitted', verified: 'Verified', approved: 'Approved', rejected: 'Rejected', modified: 'Modified', executed: 'Executed', recorded: 'Recorded', reconciled: 'Reconciled', cancelled: 'Cancelled', reversed: 'Reversed', closed: 'Closed' };
const RACI = { R: 'Responsible', A: 'Accountable', C: 'Consulted', I: 'Informed' };

export default function MyAccountabilityPage() {
  const t = useT('eng');
  usePageTitle(t('myAccountability.myAccountability'));
  const [filters, setFilters] = useState({ projectId: '', projectLabel: '', days: '90' });
  const from = todayIst(Date.now() - Number(filters.days) * 86_400_000);
  const q = useMe({ projectId: filters.projectId, from });
  const d = q.data;
  return (
    <section aria-labelledby="ma-title" data-testid="my-accountability">
      <PageHeader id="ma-title" title={t('myAccountability.myAccountability')} />
      <form className="srch-form" role="search" aria-label={t('myAccountability.filter')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('myAccountability.project')}</span><select value={filters.projectId} onChange={(e) => setFilters({ ...filters, projectId: e.target.value, projectLabel: e.target.selectedOptions[0].text })}><option value="">{t('myAccountability.allProjects')}</option>{!d && filters.projectId && <option value={filters.projectId}>{filters.projectLabel}</option>}{(d?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <label className="field"><span>{t('myAccountability.period')}</span><select value={filters.days} onChange={(e) => setFilters({ ...filters, days: e.target.value })}><option value="30">{t('myAccountability.last30Days')}</option><option value="90">{t('myAccountability.last90Days')}</option><option value="180">{t('myAccountability.last180Days')}</option><option value="365">{t('myAccountability.lastYear')}</option></select></label>
      </form>
      {q.isPending && <Skeleton label={t('myAccountability.loadingYourAccountability')} rows={4} />}
      {q.isError && <ErrorState title={t('myAccountability.yourAccountabilityCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
      {d && (
        <>
          <KpiRow data-testid="ma-tiles">
            <Tile label={t('myAccountability.processesIAmAccountable')} value={d.counts.accountable} testId="ma-accountable" />
            <Tile label={t('myAccountability.processesIAmResponsible')} value={d.counts.responsible} testId="ma-responsible" />
            <Tile label={t('myAccountability.ofMinePastTheir')} value={d.overdue.length} status={d.overdue.length ? 'bad' : 'ok'} to="/approvals" testId="ma-overdue" />
            <Tile label={t('myAccountability.onTime')} value={d.score.onTimePct == null ? 'No timed action yet' : `${d.score.onTimePct} %`} status={d.score.onTimePct == null ? 'neutral' : d.score.onTimePct >= 90 ? 'ok' : 'warn'} testId="ma-ontime" />
            <Tile label={t('myAccountability.myFigureForA')} value={d.score.score} hint={`${d.score.actions} action(s); ${d.score.returnsReceived} returned, ${d.score.rejectsReceived} rejected`} testId="ma-score" />
          </KpiRow>
          <p className="muted small" data-testid="ma-note">{d.note}</p>
          <h2>{t('myAccountability.whatIAnswerFor')}</h2>
          {d.responsibilities.length === 0 ? <EmptyState title={t('myAccountability.nothingIsAssignedTo')} message="When you are named, or your role is named, for a process in the RACI of a project, site or department, it appears here." action={undefined} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('myAccountability.responsibilities')}>
              <table className="grid"><thead><tr><th>{t('myAccountability.process')}</th><th>{t('myAccountability.iAm')}</th><th>{t('myAccountability.where')}</th><th>{t('myAccountability.because')}</th><th>{t('myAccountability.from')}</th></tr></thead>
                <tbody>{d.responsibilities.map((r, i) => <tr key={i}><th scope="row" data-label="Process">{r.process}</th><td data-label="I am">{RACI[r.raci]}</td><td data-label="Where">{r.scope}</td><td data-label="Because">{r.via}</td><td data-label="From">{r.from}</td></tr>)}</tbody></table>
            </div>
          )}
          <h2>{t('myAccountability.minePastTheirTime')}</h2>
          {d.overdue.length === 0 ? <p className="muted" data-testid="ma-none-overdue">{t('myAccountability.nothingOfYoursIs')}</p> : (
            <ul className="lp-list" data-testid="ma-overdue-list">{d.overdue.map((o) => <li key={o.taskId}><Link to={`/approvals/task?id=${o.taskId}`}>{o.title}</Link>{t('myAccountability.due', { dueAt: formatDateTime(o.dueAt) })}, {o.hoursOverdue}{' '}{t('myAccountability.hourSLate')}</li>)}</ul>
          )}
          <h2>{t('myAccountability.whatIDidLately')}</h2>
          {d.recent.length === 0 ? <EmptyState title={t('myAccountability.noActionRecordedYet')} message="Your actions on documents (creating, submitting, approving, returning) are recorded here as you do them." /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('myAccountability.myRecentActions')}>
              <table className="grid"><thead><tr><th>{t('myAccountability.when')}</th><th>{t('myAccountability.action')}</th><th>{t('myAccountability.on')}</th><th>{t('myAccountability.result')}</th><th>{t('myAccountability.time')}</th></tr></thead>
                <tbody>{d.recent.map((e) => <tr key={e.id}><td data-label="When">{formatDateTime(e.at)}</td><td data-label="Action">{ACTION[e.action]}</td><th scope="row" data-label="On">{e.entityRef ?? `${e.entity} ${e.entityId}`}</th><td data-label="Result">{e.outcome.replaceAll('_', ' ').toLowerCase()}</td><td data-label="Time">{e.onTime == null ? '' : e.onTime ? t('myAccountability.onTime') : t('myAccountability.late')}</td></tr>)}</tbody></table>
            </div>
          )}
          <p className="muted small"><Link to="/admin/raci">{t('myAccountability.raciMatrix')}</Link> · <Link to="/reports/accountability">{t('myAccountability.accountabilityReport')}</Link></p>
        </>
      )}
    </section>
  );
}
