import Truncate from '../../platform/design/Truncate.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, trn } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import AsOf from './AsOf.jsx';
import { useAddressTab, writeParam } from './hrAddress.js';

// Mandatory Training Compliance (HR, part 07.10, FR-02 and FR-06): for every mandatory course, who has done it, whose is due within 30 days, whose has lapsed and who has never done it, for a site and a course, with the sessions that
// will close each gap; and the cost of training by project and department for a period. A figure opens the people behind it; the tables export to CSV; the page prints.
// P237: the tab, the site, course and status, and the period of the cost are in the address (`tab=`, `site=`, `course=`, `status=`, `from=`, `to=`); a figure is a button that shows the people
// behind it (and again for all); both reports are dated in India time with a way to read them again; the CSV headings follow the language; 44 px; the texts in en, hi and te.
const TONE = { COMPLIANT: 'COMPLETED', DUE_SOON: 'AT_RISK', OVERDUE: 'OVERDUE', NOT_DONE: 'REJECTED' };
const inr = (n) => (n == null ? '—' : `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const saveCsv = (name, lines) => {
  const blob = new Blob([lines.map((l) => l.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
};
const FIGURE = { compliant: 'COMPLIANT', dueSoon: 'DUE_SOON', overdue: 'OVERDUE', notDone: 'NOT_DONE' };
/** The filters and the period the address asks for. */
export const complianceOf = (search) => {
  const p = new URLSearchParams(search); const day = (k, d) => (/^\d{4}-\d{2}-\d{2}$/.test(p.get(k) ?? '') ? p.get(k) : d);
  return { f: { siteId: /^\d+$/.test(p.get('site') ?? '') ? p.get('site') : '', courseId: /^\d+$/.test(p.get('course') ?? '') ? p.get('course') : '', status: TONE[p.get('status')] ? p.get('status') : '' }, range: { from: day('from', `${dayIST(0).slice(0, 4)}-04-01`), to: day('to', dayIST(0)) } };
};
export default function ComplianceReportPage() {
  const t = useT('trn');
  usePageTitle(t('comp.title'));
  const [tab0, setTab] = useAddressTab('compliance');
  const tab = tab0 === 'cost' ? 'cost' : 'compliance';
  const [start] = useState(() => complianceOf(window.location.search));
  const [f, setF0] = useState(start.f);
  const setF = (x) => { setF0(x); writeParam('site', x.siteId); writeParam('course', x.courseId); writeParam('status', x.status); };
  const [range, setRange0] = useState(start.range);
  const setRange = (x) => { setRange0(x); writeParam('from', x.from, `${dayIST(0).slice(0, 4)}-04-01`); writeParam('to', x.to, dayIST(0)); };
  const courses = useQuery({ queryKey: ['trn', 'courses'], queryFn: trn.courses, retry: false });
  const q = useQuery({ queryKey: ['trn', 'compliance', f], queryFn: () => trn.compliance({ siteId: f.siteId || undefined, courseId: f.courseId || undefined, status: f.status || undefined, limit: 500 }), retry: false });
  const cost = useQuery({ queryKey: ['trn', 'costs', range], queryFn: () => trn.costs(range), enabled: tab === 'cost', retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('comp.title')} permission="hr.training.report" />;
  const d = q.data;
  const tile = (k, v) => {
    const st = FIGURE[k] ?? '';
    const on = f.status === st;
    return <div key={k}><dt><Truncate text={t(`comp.${k}`)} lines={2} /></dt><dd><button type="button" className="btn btn-small" aria-pressed={on} onClick={() => setF({ ...f, status: on ? '' : st })} aria-label={`${t(`comp.${k}`)}: ${v}. ${on ? t('comp.showAll') : t('comp.showThese')}`} data-testid={`cp-tile-${k}`}><span data-testid={`cp-${k}`}>{v}</span></button></dd></div>;
  };
  return (
    <section aria-labelledby="cp-title" data-testid="compliance" className="hr-cls hr-workspace">
      <PageHeader id="cp-title" title={t('comp.title')} />
      <div className="actions-row no-print">
        <div role="tablist" aria-label={t('comp.title')} className="op-tabs">
        <button type="button" role="tab" aria-selected={tab === 'compliance'} className={tab === 'compliance' ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab('compliance')} data-testid="cp-tab-compliance"><Truncate text={t('comp.tabCompliance')} /></button>
        <button type="button" role="tab" aria-selected={tab === 'cost'} className={tab === 'cost' ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab('cost')} data-testid="cp-tab-cost"><Truncate text={t('comp.tabCost')} /></button></div>
        <button type="button" className="btn" onClick={() => window.print()} data-testid="cp-print"><Truncate text={t('cal.print')} /></button>
      </div>
      {tab === 'compliance' ? (
        <>
          <form className="srch-form mdm-fields no-print" aria-label={t('skill.filters')} onSubmit={(e) => e.preventDefault()}>
            <LookupField id="cp-site" label={t('s.site')} lookup="iam/sites" value={f.siteId} onChange={(x) => setF({ ...f, siteId: x })} />
            <Field label={t('s.course')} name="courseId" error={null}><select value={f.courseId} onChange={(e) => setF({ ...f, courseId: e.target.value })} data-testid="cp-course"><option value="">{t('comp.allCourses')}</option>{(courses.data ?? []).filter((c) => Object.keys(c.mandatoryFor ?? {}).length).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></Field>
            <Field label={t('s.status')} name="status" error={null}><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid="cp-status"><option value="">{t('comp.allStatus')}</option>{Object.keys(TONE).map((k) => <option key={k} value={k}>{t(`comp.st.${k}`)}</option>)}</select></Field>
          </form>
          {q.isPending ? <Skeleton label={t('comp.title')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
            <>
              <AsOf query={q} t={t} testid="cp-asof" />
              <dl className="op-figures" data-testid="cp-summary">{tile('required', d.summary.required)}{tile('compliant', d.summary.compliant)}{tile('dueSoon', d.summary.dueSoon)}{tile('overdue', d.summary.overdue)}{tile('notDone', d.summary.notDone)}</dl>
              {d.byCourse.length > 0 && <ul className="trn-bars" aria-label={t('comp.byCourse')} data-testid="cp-bars">{d.byCourse.map((c) => <li key={c.courseId}><span><Truncate text={c.course} /></span><span className="trn-bar" role="img" aria-label={`${c.pct ?? 0}%`}><span style={{ inlineSize: `${c.pct ?? 0}%` }} /></span><span>{c.compliant}/{c.required}</span></li>)}</ul>}
              <div className="actions-row no-print"><button type="button" className="btn" onClick={() => saveCsv('mandatory-training.csv', [[t('skill.person'), t('skill.code'), t('s.course'), t('comp.doneOn'), t('comp.dueOn'), t('s.status'), t('comp.next')], ...d.rows.map((r) => [r.person, r.code, r.course, r.doneOn, r.dueOn, t(`comp.st.${r.status}`), r.nextSession])])} data-testid="cp-export"><Truncate text={t('act.csv')} /></button></div>
              {d.rows.length === 0 ? <EmptyState title={t('comp.none')} message={t('comp.noneHint')} /> : (
                <div className="table-wrap" tabIndex={0} role="region" aria-label={t('comp.title')}>
                  <table className="grid" data-testid="cp-table"><thead><tr><th>{t('skill.person')}</th><th>{t('s.course')}</th><th>{t('comp.doneOn')}</th><th>{t('comp.dueOn')}</th><th>{t('s.status')}</th><th>{t('comp.next')}</th></tr></thead>
                    <tbody>{d.rows.map((r) => (
                      <tr key={`${r.personType}${r.personId}${r.courseId}`} data-testid="cp-row" data-status={r.status}>
                        <th scope="row" data-label={t('skill.person')}><Truncate text={r.person} /> <span className="muted small">{r.code}</span></th><td data-label={t('s.course')}><Truncate text={r.course} /></td><td data-label={t('comp.doneOn')}>{r.doneOn ?? '—'}</td><td data-label={t('comp.dueOn')}>{r.dueOn ?? '—'}</td>
                        <td data-label={t('s.status')}><StatusBadge status={TONE[r.status]} label={t(`comp.st.${r.status}`)} /></td><td data-label={t('comp.next')}>{r.nextSession ? r.nextSession.replace('T', ' ') : '—'}</td>
                      </tr>))}</tbody></table>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <form className="srch-form mdm-fields no-print" aria-label={t('comp.period')} onSubmit={(e) => e.preventDefault()}>
            <Field label={t('comp.from')} name="from" error={null}><input type="date" value={range.from} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} data-testid="cc-from" /></Field>
            <Field label={t('comp.to')} name="to" error={null}><input type="date" value={range.to} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} data-testid="cc-to" /></Field>
          </form>
          {cost.isPending ? <Skeleton label={t('comp.tabCost')} rows={3} /> : cost.isError ? <ErrorState error={cost.error} onRetry={cost.refetch} /> : (
            <>
              <AsOf query={cost} t={t} testid="cc-asof" />
              <dl className="op-figures" data-testid="cc-summary"><div><dt><Truncate text={t('comp.total')} lines={2} /></dt><dd data-testid="cc-total">{inr(cost.data.total)}</dd></div><div><dt><Truncate text={t('comp.sessions')} lines={2} /></dt><dd>{cost.data.sessions}</dd></div><div><dt><Truncate text={t('comp.attended')} lines={2} /></dt><dd>{cost.data.attended}</dd></div></dl>
              {[['byProject', 'comp.byProject'], ['byDepartment', 'comp.byDepartment']].map(([k, label]) => (
                <div key={k}><h2 className={cost.data[k]?.length ? 'sr-only' : undefined}>{t(label)}</h2>
                  {cost.data[k].length === 0 ? <p className="muted">{t('comp.noCost')}</p> : (
                    <PlainTable title={t(label)} rows={cost.data[k]} testId={`cc-${k}`} columns={[
                      { key: 'name', label: t(label) },
                      { key: 'sessions', label: t('comp.sessions'), type: 'number' },
                      { key: 'attended', label: t('comp.attended'), type: 'number' },
                      { key: 'cost', label: t('comp.total'), type: 'money' },
                      { key: 'perHead', label: t('comp.perHead'), type: 'money' },
                    ]}>
                      {(g) => <tr key={g.id ?? 'none'}><th scope="row" data-label={t(label)}><Truncate text={g.name} /></th><td data-label={t('comp.sessions')}>{g.sessions}</td><td data-label={t('comp.attended')}>{g.attended}</td><td data-label={t('comp.total')}>{inr(g.cost)}</td><td data-label={t('comp.perHead')}>{inr(g.perHead)}</td></tr>}
                    </PlainTable>
                  )}
                </div>))}
              <div className="actions-row no-print"><button type="button" className="btn" onClick={() => saveCsv('training-cost.csv', [[t('comp.group'), t('comp.name'), t('comp.sessions'), t('comp.attended'), t('comp.total'), t('comp.perHead')], ...cost.data.byProject.map((g) => [t('comp.byProject'), g.name, g.sessions, g.attended, g.cost, g.perHead]), ...cost.data.byDepartment.map((g) => [t('comp.byDepartment'), g.name, g.sessions, g.attended, g.cost, g.perHead])])} data-testid="cc-export"><Truncate text={t('act.csv')} /></button></div>
            </>
          )}
        </>
      )}
      <p className="small hr-links"><Link to="/training"><Truncate text={t('cal.title')} /></Link><Link to="/training/certifications"><Truncate text={t('cert.title')} /></Link></p>
    </section>
  );
}
