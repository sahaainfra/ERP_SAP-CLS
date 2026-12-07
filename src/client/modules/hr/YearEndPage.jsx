import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, lv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Year-End Processing (HR, part 07.07, FR-08): choose the leave year that has ended, see for each person and type what year-end will do (encash up to the limit, carry forward up to the limit, lapse the rest), and run it once.
// It does not run while applications of the year wait for a decision. The carried days open the next year; the encashment goes to payroll (24.02) as inputs.
// P220: the year is in the address (`year=`), so a reload or a shared link opens the same plan; a year that is not a year (2000 to 2100) is said at the field and nothing is asked of the server; why the
// run cannot be pressed is said beside it; the run asks first, says it is processing and cannot be pressed twice, and a failure is said in a summary with what to do; the totals are in days with the
// time read; the texts in en, hi and te; 44 px targets.
const lastYear = () => Number(dayIST(0).slice(0, 4)) - 1;
/** The year of the page, from the address: last year when absent or not a year. */
export const yearOf = (search) => { const y = Number(new URLSearchParams(search).get('year')); return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : lastYear(); };
export default function YearEndPage() {
  const t = useT('hr');
  usePageTitle(t('yearEnd.yearEndProcessing'));
  const qc = useQueryClient();
  const [typed, setTyped] = useState(() => String(yearOf(window.location.search)));
  useEffect(() => { const back = () => setTyped(String(yearOf(window.location.search))); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const n = Number(typed);
  const valid = /^\d{4}$/.test(typed) && n >= 2000 && n <= 2100;
  const year = valid ? n : null;
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['lv', 'yearend', year], queryFn: () => lv.yearEndPreview(year), enabled: valid, retry: false });
  const runs = useQuery({ queryKey: ['lv', 'yearend-runs'], queryFn: lv.yearEndRuns, retry: false });
  if (q.error?.status === 403) return <NoPermission what="year-end processing" permission="lv.yearend.run" />;
  const d = valid ? q.data : null;
  const setYear = (v) => { setTyped(v); setNote(null); setError(null); const y = Number(v); if (/^\d{4}$/.test(v) && y >= 2000 && y <= 2100) writeParam('year', v, String(lastYear())); };
  const run = async () => {
    if (busy || !d) return;
    setError(null); setNote(null);
    if (!window.confirm(t('yearEnd.runConfirm', { year }))) return;
    setBusy(true);
    try { const r = await lv.yearEndRun(year); setNote(t('yearEnd.processed', { year, people: r.people, carry: r.carry, lapse: r.lapse, encash: r.encash })); qc.invalidateQueries({ queryKey: ['lv'] }); } catch (e) { setError({ ...errorInfo(e), form: t('yearEnd.runFailed', { why: errorInfo(e).form ?? '' }) }); } finally { setBusy(false); }
  };
  const why = !d ? '' : d.done ? t('yearEnd.whyDone') : d.waiting > 0 ? t('yearEnd.whyWaiting') : d.rows.length === 0 ? t('yearEnd.whyNothing') : '';
  return (
    <section aria-labelledby="ye-title" data-testid="year-end" className="hr-cls">
      <PageHeader id="ye-title" title={t('yearEnd.yearEndProcessing')} />
      <form className="srch-form" aria-label={t('yearEnd.parameters')} noValidate onSubmit={(e) => e.preventDefault()}>
        <Field label={t('yearEnd.leaveYear')} name="year" error={valid ? null : { fields: { year: t('yearEnd.notAYear') } }}><input type="number" min="2000" max="2100" inputMode="numeric" value={typed} onChange={(e) => setYear(e.target.value)} data-testid="ye-year" /></Field>
      </form>
      <div data-testid="ye-error"><FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="ye-summary" /></div>
      {note && <p className="mdm-banner" role="status" data-testid="ye-note">{note}</p>}
      {!valid ? <p className="muted" data-testid="ye-invalid">{t('yearEnd.typeAYear')}</p> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('yearEnd.workingOutYearEnd')} rows={4} /> : (
        <>
          <p className="muted small hr-asof" data-testid="ye-asof">{t('yearEnd.planRead', { year, ...readAt(q.dataUpdatedAt) })}</p>
          {d.done && <p className="mdm-banner" data-testid="ye-done">{t('yearEnd.yearEndOfWas', { year: d.year ?? '', doneBy: d.doneBy ?? '' })}.</p>}
          {d.waiting > 0 && <p className="field-error" role="alert" data-testid="ye-waiting">{t('yearEnd.leaveApplicationSOf', { waiting: d.waiting ?? '', year: d.year ?? '' })} <Link to="/leave/approvals">{t('yearEnd.openApprovals')}</Link></p>}
          <dl className="op-figures" data-testid="ye-totals" aria-label={t('yearEnd.totalsDays')}><div><dt>{t('yearEnd.people')}</dt><dd>{d.totals.people}</dd></div><div><dt>{t('yearEnd.carriedForwardDays')}</dt><dd>{d.totals.carry}</dd></div><div><dt>{t('yearEnd.lapsingDays')}</dt><dd>{d.totals.lapse}</dd></div><div><dt>{t('yearEnd.toBeEncashedDays')}</dt><dd>{d.totals.encash}</dd></div></dl>
          {d.rows.length === 0 ? <EmptyState title={t('yearEnd.nothingToProcess')} message={t('yearEnd.emptyText')} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('yearEnd.yearEndPlan')}>
              <table className="grid" data-testid="ye-table"><caption className="sr-only">{t('yearEnd.caption', { year })}</caption><thead><tr><th>{t('yearEnd.person')}</th><th>{t('yearEnd.type')}</th><th className="num">{t('yearEnd.balance')}</th><th className="num">{t('yearEnd.encash')}</th><th className="num">{t('yearEnd.carryForward')}</th><th className="num">{t('yearEnd.lapse')}</th></tr></thead>
                <tbody>{d.rows.map((r) => <tr key={`${r.employeeId}-${r.type}`} data-testid="ye-row"><th scope="row" data-label={t('yearEnd.person')}>{r.employee} <span className="muted small">{r.code}</span></th><td data-label={t('yearEnd.type')}>{r.type}</td><td className="num" data-label={t('yearEnd.balance')}>{r.balance}</td><td className="num" data-label={t('yearEnd.encash')}>{r.encash}</td><td className="num" data-label={t('yearEnd.carryForward')}>{r.carry}</td><td className="num" data-label={t('yearEnd.lapse')}>{r.lapse}</td></tr>)}</tbody></table>
            </div>
          )}
          <div className="actions"><button type="button" className="btn btn-primary" disabled={d.done || d.waiting > 0 || d.rows.length === 0 || busy} aria-busy={busy} aria-describedby={why ? 'ye-why' : undefined} onClick={run} data-testid="ye-run">{busy ? t('yearEnd.processing') : t('yearEnd.runYearEndOf', { year })}</button>{why && <span id="ye-why" className="muted small" data-testid="ye-why">{' '}{why}</span>}</div>
        </>
      )}
      {runs.data?.length > 0 && <p className="muted small" data-testid="ye-runs">{t('yearEnd.earlierRuns', { v: runs.data.map((r) => `${r.year} (${r.runBy})`).join(', ') })}</p>}
      <p className="small hr-links"><Link to="/leave/balances">{t('yearEnd.leaveBalanceReport')}</Link> · <Link to="/leave/types">{t('yearEnd.leaveTypesRules')}</Link></p>
    </section>
  );
}
