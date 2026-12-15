import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, exp } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Expense Analysis (HR, part 07.12, the report): what was claimed on approved, passed and paid claims, by project, by category and by employee for a period, with the GST (input credit), the number of lines and how many were flagged by the
// policy; each group links to the claims behind it. Anybody with the right sees all; a manager sees their team. Download CSV, print.
// P252: the period and the project (`from=`, `to=`, `project=`) are in the address (a reload or a shared link reads the same report); a period that ends before it starts or a date that is not a date
// is said in a summary and nothing is read, with what was typed kept; the scope read is said above the figures; the CSV carries the page's own headings and the scope; "Read on …" (India time) with Refresh.
const inr = (n) => (n == null ? '—' : `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { from: 'an-f-from', to: 'an-f-to' };
const saveCsv = (name, lines) => { const blob = new Blob([lines.map((l) => l.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href); };
/** The period of the report: the address's dates, else the financial year so far (April to today, India time). */
export function analysisOf(search) {
  const p = new URLSearchParams(search);
  const today = dayIST(0);
  const fy = `${Number(today.slice(5, 7)) >= 4 ? today.slice(0, 4) : Number(today.slice(0, 4)) - 1}-04-01`;
  const n = Number(p.get('project'));
  return { from: p.get('from') ?? fy, to: p.get('to') ?? today, projectId: Number.isInteger(n) && n > 0 ? String(n) : '' };
}
/** What is wrong with a period before it is read: two dates, the end not before the start. Returns { field: code }. */
export function checkPeriod(f) {
  const out = {};
  if (!DAY.test(f.from ?? '')) out.from = 'date';
  if (!DAY.test(f.to ?? '')) out.to = 'date';
  else if (!out.from && f.to < f.from) out.to = 'order';
  return out;
}
export default function ExpenseAnalysisPage() {
  const tt = useT('hr');
  const t = useT('exp');
  usePageTitle(t('ana.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const [f, setF] = useState(() => analysisOf(window.location.search));
  // what is read: the last period that was right
  const [read, setRead] = useState(() => (Object.keys(checkPeriod(analysisOf(window.location.search))).length ? null : analysisOf(window.location.search)));
  const [project, setProject] = useState('');
  useEffect(() => { const back = () => { const x = analysisOf(window.location.search); setF(x); setRead(Object.keys(checkPeriod(x)).length ? null : x); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const problems = checkPeriod(f);
  const set = (patch) => {
    const x = { ...f, ...patch };
    setF(x);
    if (Object.keys(checkPeriod(x)).length === 0) {
      setRead(x);
      const def = analysisOf('');
      writeParam('from', x.from, def.from); writeParam('to', x.to, def.to); writeParam('project', x.projectId);
    }
  };
  const q = useQuery({ queryKey: ['exp', 'analysis', read], queryFn: () => exp.analysis({ from: read.from, to: read.to, projectId: read.projectId || undefined }), enabled: Boolean(read), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('ana.title')} permission="hr.expense.report" />;
  const d = q.data;
  const labels = { from: t('ana.from'), to: t('ana.to') };
  const summaryItems = Object.entries(problems).map(([k, m]) => [IDS[k], labels[k], t(`ana.check.${m}`)]);
  const scope = read ? t('ana.scope', { from: read.from, to: read.to, project: read.projectId ? (project || `#${read.projectId}`) : t('ana.allProjects') }) : '';
  const heads = [t('ana.group'), t('claim.description'), t('claim.amount'), tt('expenseAnalysis.gst'), t('ana.lines'), t('ana.flagged')];
  const groups = [['byProject', 'ana.byProject'], ['byCategory', 'ana.byCategory'], ['byEmployee', 'ana.byEmployee']];
  const block = (key, label) => (
    <div key={key}><h2><Truncate text={t(label)} lines={2} /></h2>
      {d[key].length === 0 ? <p className="muted">{t('ana.none')}</p> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t(label)}>
          <table className="grid" data-testid={`an-${key}`}><thead><tr><th>{t(label)}</th><th>{t('claim.amount')}</th><th>{tt('expenseAnalysis.gst')}</th><th>{t('ana.lines')}</th><th>{t('ana.flagged')}</th><th>{t('ana.share')}</th></tr></thead>
            <tbody>{d[key].map((g) => { const pct = d.total ? Math.round((g.amount / d.total) * 100) : 0; return <tr key={g.key} data-testid="an-row"><th scope="row" data-label={t(label)}><Truncate text={g.name} /></th><td data-label={t('claim.amount')}>{inr(g.amount)}</td><td data-label={tt('expenseAnalysis.gst')}>{inr(g.gst)}</td><td data-label={t('ana.lines')}>{g.lines}</td><td data-label={t('ana.flagged')}>{g.flagged}</td><td data-label={t('ana.share')}><span className="trn-bar" role="img" aria-label={`${pct}%`}><span style={{ inlineSize: `${pct}%` }} /></span> <span className="small">{pct}%</span></td></tr>; })}</tbody></table>
        </div>
      )}
    </div>
  );
  return (
    <section aria-labelledby="an-title" data-testid="analysis" className="hr-cls hr-workspace">
      <PageHeader id="an-title" title={t('ana.title')} />
      <form className="mdm-panel mdm-fields no-print" noValidate aria-label={t('ana.period')} onSubmit={(e) => e.preventDefault()} data-testid="an-form">
        <div className="hr-full" data-testid="an-error-summary"><FormSummary title={summaryItems.length ? t('ana.fixFirst') : ''} items={summaryItems} testid="an-summary" /></div>
        <Field label={labels.from} name="from" error={problems.from ? { fields: { from: t(`ana.check.${problems.from}`) } } : null}><input id={IDS.from} type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} data-testid="an-from" /></Field>
        <Field label={labels.to} name="to" error={problems.to ? { fields: { to: t(`ana.check.${problems.to}`) } } : null}><input id={IDS.to} type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} data-testid="an-to" /></Field>
        <LookupField id="an-project" label={t('claim.project')} lookup="iam/projects" value={f.projectId} onChange={(x) => set({ projectId: x ? String(x) : '' })} onPick={(row) => setProject(row ? `${row.code} ${row.name}` : '')} hint={t('ana.projectHint')} />
      </form>
      {read && <p className="muted" data-testid="an-scope">{scope}</p>}
      {read && <AsOf query={q} t={t} testid="an-asof" />}
      {!read ? null : q.isPending ? <Skeleton label={t('ana.title')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : d.lines === 0 ? <EmptyState title={t('ana.noneTitle')} message={t('ana.noneHint')} /> : (
        <>
          <dl className="op-figures" data-testid="an-summary-figures"><div><dt><Truncate text={t('claim.total')} lines={2} /></dt><dd data-testid="an-total">{inr(d.total)}</dd></div><div><dt><Truncate text={tt('expenseAnalysis.gst')} lines={2} /></dt><dd data-testid="an-gst">{inr(d.gst)}</dd></div><div><dt><Truncate text={t('ana.lines')} lines={2} /></dt><dd data-testid="an-lines">{d.lines}</dd></div><div><dt><Truncate text={t('ana.flagged')} lines={2} /></dt><dd data-testid="an-flagged">{d.flagged}</dd></div></dl>
          <div className="actions-row no-print"><button type="button" className="btn" onClick={() => saveCsv(`expense-analysis-${read.from}-${read.to}.csv`, [[scope], heads, ...groups.flatMap(([k, label]) => d[k].map((g) => [t(label), g.name, g.amount, g.gst, g.lines, g.flagged])), [t('claim.total'), '', d.total, d.gst, d.lines, d.flagged]])} data-testid="an-export"><Truncate text={t('act.csv')} /></button><button type="button" className="btn" onClick={() => window.print()} data-testid="an-print"><Truncate text={t('act.print')} /></button></div>
          {groups.map(([k, label]) => block(k, label))}
        </>
      )}
      <p className="small hr-links" data-testid="an-links"><Link to="/expenses"><Truncate text={t('my.title')} /></Link>{perms.includes('hr.expense.configure') && <> · <Link to="/expenses/policies"><Truncate text={t('pol.title')} /></Link></>}{perms.includes('hr.claim.approve') && <> · <Link to="/expenses/approvals"><Truncate text={t('appr.title')} /></Link></>}</p>
    </section>
  );
}
