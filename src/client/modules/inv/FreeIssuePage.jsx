import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtQty, fmtRs, is, saveCsv, today } from './api.js';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import { checkReconcile } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Subcontractor Free-Issue Reconciliation (part 16.04, FR-06): what each subcontractor was given free, less what came back, against what the norms entitle them to for the work certified; the excess is recovered from the bill. Every row opens the issue slips behind it.
// P462: the project and the month are kept in the address (a reload or Back shows the same reconciliation) and named with the time the figures were read. Reconciling is checked first (a project and a
// month, said and linked to the field) and goes once with a working label; the figures stay the server's: the table foot adds the rows up again and says when they differ from the server's totals.
// The slips behind a row open in a region named by the row; the CSV says when it is ready.
const sum = (rows, k) => rows.reduce((s, x) => s + Number(x[k] || 0), 0);
export default function FreeIssuePage() {
  const t = useT('inv'); usePageTitle(t('i.freeTitle')); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [p, setP] = useAddress({ project: '', period: today().slice(0, 7) }); const projectId = p.project; const period = p.period; const [drill, setDrill] = useState(null); const act = useInvAct();
  const pq = useQuery({ queryKey: ['inv', 'projects'], queryFn: is.freeProjects, retry: false });
  const bad = !/^\d{4}-(0[1-9]|1[0-2])$/.test(period);
  const rq = useQuery({ queryKey: ['inv', 'free-issue', projectId, period], queryFn: () => is.free({ ...(projectId ? { projectId } : {}), period }), retry: false, enabled: !bad });
  const dq = useQuery({ queryKey: ['inv', 'free-drill', drill?.projectId, drill?.subcontractorId, drill?.itemId], queryFn: () => is.drill({ projectId: drill.projectId, subcontractorId: drill.subcontractorId, itemId: drill.itemId }), enabled: Boolean(drill), retry: false });
  if (rq.error?.status === 403) return <NoPermission what={t('i.freeTitle')} permission="inv.free_issue.view" />;
  const go = () => { const found = checkReconcile({ projectId, period }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } act.run('reconcile', () => is.reconcile({ projectId: Number(projectId), period }), t('i.reconciled')); };
  const d = rq.data; const project = (pq.data ?? []).find((x) => String(x.id) === String(projectId));
  const scope = t('i.freeScope', { project: project ? `${project.code} · ${project.name}` : t('i.allProjects'), period });
  const rows = d?.rows ?? []; const same = (a, b) => Math.abs(Number(a || 0) - Number(b || 0)) < 0.0005;
  const off = d && rows.length > 0 && !(same(sum(rows, 'issuedQty'), d.totals.issuedQty) && same(sum(rows, 'entitledQty'), d.totals.entitledQty) && same(sum(rows, 'excessQty'), d.totals.excessQty) && same(sum(rows, 'recoveryAmount'), d.totals.recoveryAmount));
  const csv = () => act.run('csv', async () => saveCsv(`free-issue-${project?.code ?? 'all'}-${period}.csv`, [[t('i.subcontractor'), t('item'), t('i.issued'), t('i.returned'), t('i.entitled'), t('i.excess'), t('i.recoveryRate'), t('i.recoveryAmount')], ...rows.map((x) => [x.subcontractor, x.item, x.issuedQty, x.returnedQty, x.entitledQty, x.excessQty, x.recoveryRate / 100, x.recoveryAmount / 100])]), t('cls.fileReady'));
  const opened = drill ? rows.find((x) => x.id === drill.id) : null;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="fi-h" data-testid="free-issue"><PageHeader id="fi-h" title={t('i.freeTitle')} subtitle={t('i.freeIntro')} />
      <Related t={t} links={[{ to: '/inv/issues', text: t('i.issuesTitle'), testid: 'fi-issues', show: perms.includes('inv.issue.view') }]} />
      <form className="mdm-panel pr-form no-print" aria-label={t('i.freeParams')} onSubmit={(ev) => { ev.preventDefault(); go(); }} noValidate>
        <Said t={t} act={act} fieldOf={{ projectId: ['fi-project-i', t('i.project')], period: ['fi-period-i', t('i.period')] }} fallback="fi-h" testid="fi" />
        <div className="form-grid"><Field label={t('i.project')} name="projectId" error={act.error}><select id="fi-project-i" value={projectId} onChange={(ev) => { setP('project', ev.target.value); setDrill(null); }} data-testid="fi-project"><option value="">{t('i.allProjects')}</option>{(pq.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
          <Field label={t('i.period')} name="period" error={act.error} hint={bad ? t('check.month') : null}><input id="fi-period-i" type="month" value={period} onChange={(ev) => { setP('period', ev.target.value); setDrill(null); }} aria-invalid={bad} data-testid="fi-period" /></Field></div>
        <div className="pr-actions pr-big">{d?.canReconcile && <Act t={t} act={act} k="reconcile" primary label={t('i.reconcile')} onClick={go} testid="fi-run" />}{perms.includes('inv.free_issue.export') && rows.length > 0 && <Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="fi-export" />}</div></form>
      <p className="muted" data-testid="fi-scope">{scope}</p>
      <AsOf query={rq} t={t} testid="fi-asof" />
      {bad ? <p className="muted" data-testid="fi-bad-period">{t('check.month')}</p> : rq.isPending ? <Skeleton label={t('i.freeTitle')} rows={3} /> : rq.isError ? <ErrorState error={rq.error} onRetry={rq.refetch} /> : rows.length === 0 ? <div className="mdm-panel" data-testid="fi-empty"><h2>{t('i.freeEmptyTitle')}</h2><p>{t('i.freeEmptyBody')}</p></div> : (<>
        <ul className="kpi-row iv-rows-reset" aria-label={t('i.freeTotals')} data-testid="fi-totals"><li><div className="kpi-tile"><span className="kpi-value">{fmtQty(d.totals.issuedQty)}</span><span className="kpi-label">{t('i.issued')}</span></div></li><li><div className="kpi-tile"><span className="kpi-value">{fmtQty(d.totals.entitledQty)}</span><span className="kpi-label">{t('i.entitled')}</span></div></li><li><div className="kpi-tile"><span className="kpi-value" data-testid="fi-excess">{fmtQty(d.totals.excessQty)}</span><span className="kpi-label">{t('i.excess')}</span></div></li><li><div className="kpi-tile"><span className="kpi-value" data-testid="fi-recovery">{fmtRs(d.totals.recoveryAmount)}</span><span className="kpi-label">{t('i.recoveryAmountRs')}</span></div></li></ul>
        {off && <p className="mdm-banner" role="alert" data-testid="fi-off">{t('i.totalsDiffer')}</p>}
        <Region label={t('i.freeTitle')} testid="fi-table-region"><table className="data-table" data-testid="fi-table"><caption>{t('i.freeTitle')} <span className="muted">({rows.length})</span></caption><thead><tr><th scope="col">{t('i.subcontractor')}</th><th scope="col">{t('item')}</th><th scope="col" className="num">{t('i.issued')}</th><th scope="col" className="num">{t('i.returned')}</th><th scope="col" className="num">{t('i.entitled')}</th><th scope="col" className="num">{t('i.excess')}</th><th scope="col" className="num">{t('i.recoveryRateRs')}</th><th scope="col" className="num">{t('i.recoveryAmountRs')}</th></tr></thead>
          <tbody>{rows.map((x) => <tr key={x.id} data-testid={`fi-row-${x.id}`} className={x.excessQty > 0 ? 'is-warn' : ''}><th scope="row" data-label={t('i.subcontractor')}>{x.subcontractor}</th><td data-label={t('item')}><button type="button" className="btn" aria-expanded={drill?.id === x.id} aria-controls="fi-drilldown" onClick={() => setDrill(drill?.id === x.id ? null : { id: x.id, projectId: x.projectId, subcontractorId: x.subcontractorId, itemId: x.itemId })} data-testid={`fi-drill-${x.id}`}>{x.item}</button></td><td className="num" data-label={t('i.issued')}>{fmtQty(x.issuedQty)}</td><td className="num" data-label={t('i.returned')}>{fmtQty(x.returnedQty)}</td><td className="num" data-label={t('i.entitled')}>{fmtQty(x.entitledQty)}</td><td className="num" data-label={t('i.excess')}><strong>{fmtQty(x.excessQty)}</strong></td><td className="num" data-label={t('i.recoveryRateRs')}>{fmtRs(x.recoveryRate)}</td><td className="num" data-label={t('i.recoveryAmountRs')}>{fmtRs(x.recoveryAmount)}</td></tr>)}</tbody>
          {rows.length > 1 && <tfoot><tr data-testid="fi-total"><th scope="row" colSpan={2}>{t('total')}</th><td className="num">{fmtQty(sum(rows, 'issuedQty'))}</td><td className="num">{fmtQty(sum(rows, 'returnedQty'))}</td><td className="num">{fmtQty(sum(rows, 'entitledQty'))}</td><td className="num">{fmtQty(sum(rows, 'excessQty'))}</td><td /><td className="num">{fmtRs(sum(rows, 'recoveryAmount'))}</td></tr></tfoot>}</table></Region></>)}
      {drill && <section className="mdm-panel" id="fi-drilldown" aria-labelledby="fi-drill-h" data-testid="fi-drilldown"><h2 id="fi-drill-h">{t('i.behind')}{opened ? ` · ${opened.subcontractor} · ${opened.item}` : ''}</h2>
        {dq.isPending ? <Skeleton label={t('i.behind')} rows={2} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : (dq.data ?? []).length === 0 ? <p className="muted" data-testid="fi-drill-none">{t('i.behindNone')}</p> : <ul className="iv-rows">{dq.data.map((x) => <li key={x.id}><Link to={`/inv/issues?id=${x.id}`} className="st-tab">{x.docNo}</Link><span>{x.date} · {fmtQty(x.qty)} {x.uom}{x.returnedQty > 0 ? ` (${t('i.returned')} ${fmtQty(x.returnedQty)})` : ''}</span></li>)}</ul>}
        <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => setDrill(null)} data-testid="fi-drill-close">{t('i.close')}</button></div></section>}
    </section>
  );
}
