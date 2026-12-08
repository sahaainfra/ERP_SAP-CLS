import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { RUN_TONE, fmtDate, fmtQty, pc, procFile } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { checkRun } from './proc-checks.js';
import { Act, Related, Said, Why } from './proc-parts.jsx';

// Run MRP (part 15.02, FR-01 to FR-03): the parameters of a run (project, weeks ahead, buffer before the start of an activity, whether released take-offs count), the earlier runs of the project, and the result of a run: for each item and week the gross
// requirement, free stock, orders, in transit, requisitions, safety stock, net requirement, the quantity proposed and its dates; a row opens the activities behind it. Proposals wait for the planner (BR-01).
// P414: the parameters and the "only with demand" choice are kept in the address; the parameters are checked first (1 to 52 weeks, a buffer of 0 to 60 days); the result says when it was read and its
// totals (gross, net, proposed) are summed from the rows the server sent; running again and cancelling ask the reason on the page; the exports and the print say why they failed and have a working
// label; the activities behind a row take the focus and give it back to the row's button; the result has row headers. The netting, the dates and who may run stay the server's.
function Run({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'run', id], queryFn: () => pc.run(id), retry: false });
  const [p, setP] = useAddressParams({ only: '1' }); const only = p.only !== '0';
  const [pick, setPick] = useState(null); const act = useAct('proc'); const back = useRef(null); const head = useRef(null);
  useEffect(() => { if (pick) head.current?.focus(); }, [pick]);
  usePageTitle(t('p.mrpResult'));
  if (q.error?.status === 403) return <NoPermission what={t('p.mrpResult')} permission="proc.run.view" />;
  if (q.isPending) return <Skeleton label={t('p.mrpResult')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const all = r.lines ?? [];
  const lines = all.filter((l) => !only || l.grossReq > 0 || l.netReq > 0 || l.proposedQty > 0);
  const send = async (action, reason) => { const d = await pc.runAct(r.id, action, { reason }); if (action === 'amend' && d?.id) navigateTo(`/proc/mrp?id=${d.id}`); else act.setNote(t('p.cancelled')); return d ?? true; };
  const weeks = [...new Set(all.map((l) => l.weekStart))].sort(); const short = weeks.map((w) => all.filter((l) => l.weekStart === w).reduce((n, l) => n + l.netReq, 0));
  const sum = (k) => lines.reduce((n, l) => n + Number(l[k] ?? 0), 0);
  const file = (path, name) => act.run(name, () => procFile(path, { name: `${r.docNo.replaceAll('/', '-')}.${name}`, t }), t('cls.fileReady'));
  const close = () => { setPick(null); back.current?.focus(); };
  return (
    <div data-testid="run-object" data-status={r.status}>
      <PageHeader id="mrp-h" title={<>{r.docNo} <StatusBadge status={RUN_TONE[r.status]} label={t(`p.run.${r.status}`)} /></>} />
      <Related t={t} links={[{ to: '/proc/mrp', text: t('p.back'), testid: 'run-back' }, { to: `/proc/mrp-proposals?runId=${r.id}`, text: t('p.proposals'), testid: 'run-to-proposals' }, { to: `/proc/mrp-heatmap?runId=${r.id}`, text: t('p.heatmap'), testid: 'run-to-heatmap' }]} />
      <AsOf query={q} t={t} testid="run-asof" />
      <dl className="kv" data-testid="run-figures"><div><dt>{t('p.project')}</dt><dd>{r.projectCode}</dd></div><div><dt>{t('p.horizon')}</dt><dd>{t('p.weeksN', { n: r.horizonWeeks })}</dd></div><div><dt>{t('p.buffer')}</dt><dd>{t('p.daysN', { n: r.bufferDays })}</dd></div><div><dt>{t('p.runAt')}</dt><dd>{r.runAt ? `${fmtDate(r.runAt.slice(0, 10))} · ${r.runBy}` : '—'}</dd></div><div><dt>{t('p.itemsN')}</dt><dd data-testid="run-items">{r.itemCount}</dd></div><div><dt>{t('p.shortWeeks')}</dt><dd data-testid="run-short">{r.shortageCount}</dd></div><div><dt>{t('p.proposals')}</dt><dd data-testid="run-proposals">{r.proposalCount} ({t('p.openN', { n: r.openProposals })})</dd></div></dl>
      {r.warnings.length > 0 && <ul className="mdm-banner" role="status" data-testid="run-warnings">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <Said t={t} act={act} fallback="mrp-h" testid="run" />
      <div className="pr-actions pr-big no-print">
        {can.run && <Act t={t} act={act} k="make" primary label={t('p.runMrp')} onClick={() => act.run('make', () => pc.runMake(r.id), t('p.runDone'))} testid="run-make" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('p.runAgain')} onClick={() => act.reason('amend')} testid="run-amend" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('p.cancel')} onClick={() => act.reason('cancel')} testid="run-cancel" />}
        {can.print && <Act t={t} act={act} k="pdf" label={t('p.print')} onClick={() => file(`/runs/${r.id}/print`, 'pdf')} testid="run-print" />}
        {can.export && ['xlsx', 'csv'].map((f) => <Act key={f} t={t} act={act} k={f} label={f.toUpperCase()} onClick={() => file(`/runs/${r.id}/export?kind=RESULT&format=${f}`, f)} testid={`run-export-${f}`} />)}
      </div>
      <Why t={t} act={act} send={send} testid="run-reason-panel" titles={{ amend: t('p.runAgain'), cancel: t('p.cancel') }} />
      {r.status !== 'DRAFT' && (
        <>
          <section className="mdm-panel" aria-labelledby="run-chart-h" data-testid="run-chart"><h2 id="run-chart-h">{t('p.shortByWeek')}</h2>{weeks.length === 0 ? <p className="muted">{t('p.noData')}</p> : <Chart type="bar" data={{ categories: weeks.map((w) => w.slice(5)), series: [{ name: t('p.net'), values: short }] }} title={t('p.shortByWeek')} />}</section>
          <label className="no-print pr-check"><input type="checkbox" checked={only} onChange={(e) => setP({ only: e.target.checked ? '1' : '0' })} data-testid="run-only" /> {t('p.onlyWithDemand')}</label>
          {lines.length === 0 ? <div className="mdm-panel" data-testid="run-empty"><h2>{t('p.nothingNeeded')}</h2><p className="muted">{t('p.nothingNeededBody')}</p></div> : (
            <Region label={t('p.mrpResult')} testid="run-grid-region"><table className="data-table" data-testid="run-grid"><caption>{t('p.mrpResult')} <span className="muted small">{t('mrp.rowsN', { n: lines.length, of: all.length })}</span></caption>
              <thead><tr><th scope="col">{t('p.item')}</th><th scope="col">{t('p.week')}</th><th scope="col" className="num">{t('p.gross')}</th><th scope="col" className="num">{t('p.freeStock')}</th><th scope="col" className="num">{t('p.openPo')}</th><th scope="col" className="num">{t('p.inTransit')}</th><th scope="col" className="num">{t('p.openPr')}</th><th scope="col" className="num">{t('p.safety')}</th><th scope="col" className="num">{t('p.net')}</th><th scope="col" className="num">{t('p.proposedQty')}</th><th scope="col">{t('p.requiredBy')}</th><th scope="col">{t('p.orderBy')}</th></tr></thead>
              <tbody>{lines.map((l) => <tr key={l.id} data-testid="run-line" data-late={l.late ? '1' : '0'}><th scope="row">{l.itemCode} · {l.itemName}</th><td>{fmtDate(l.weekStart)}</td><td className="num"><button type="button" className="btn-link" onClick={(e) => { back.current = e.currentTarget; setPick(l); }} aria-label={`${l.itemCode} ${l.weekStart}: ${t('p.activities')}`} data-testid="run-drill">{fmtQty(l.grossReq)}</button></td><td className="num">{fmtQty(l.freeStock)}</td><td className="num">{fmtQty(l.openPo)}</td><td className="num">{fmtQty(l.inTransit)}</td><td className="num">{fmtQty(l.openPr)}</td><td className="num">{fmtQty(l.safetyStock)}</td><td className="num"><strong>{fmtQty(l.netReq)}</strong></td><td className="num">{fmtQty(l.proposedQty)}</td><td>{l.requiredBy ? fmtDate(l.requiredBy) : '—'}</td><td>{l.orderBy ? fmtDate(l.orderBy) : '—'} {l.late && <StatusBadge status="REJECTED" label={t('p.late')} />}</td></tr>)}</tbody>
              <tfoot><tr data-testid="run-totals"><th scope="row" colSpan={2}>{t('mrp.totals')}</th><td className="num" data-testid="run-total-gross">{fmtQty(sum('grossReq'))}</td><td colSpan={5} /><td className="num" data-testid="run-total-net"><strong>{fmtQty(sum('netReq'))}</strong></td><td className="num" data-testid="run-total-proposed">{fmtQty(sum('proposedQty'))}</td><td colSpan={2} /></tr></tfoot></table></Region>
          )}
          {pick && (
            <section className="mdm-panel" data-testid="run-activities" aria-labelledby="run-act-h"><h2 id="run-act-h" tabIndex={-1} ref={head}>{t('p.activitiesOf', { i: pick.itemCode, w: fmtDate(pick.weekStart) })}</h2>
              {pick.activities.length === 0 ? <p className="muted">{t('p.noActivities')}</p> : <ul>{pick.activities.map((a) => <li key={`${a.activityId}-${a.code}`} data-testid="run-activity">{a.scheduleId ? <Link to={`/plan/schedules?id=${a.scheduleId}`} className="st-tab">{a.code}</Link> : a.code} · {a.name}{a.start ? ` (${fmtDate(a.start)} – ${fmtDate(a.finish)})` : ''}</li>)}</ul>}
              <button type="button" className="btn" onClick={close} data-testid="run-activities-close">{t('p.close')}</button></section>
          )}
        </>
      )}
    </div>
  );
}

export default function MrpPage() {
  const t = useT('proc'); usePageTitle(t('p.mrpTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const [p, setP] = useAddressParams({ projectId: '', horizonWeeks: '12', bufferDays: '3', mto: '1' });
  const pq = useQuery({ queryKey: ['proc', 'mrp-projects'], queryFn: pc.mrpProjects, retry: false, enabled: !id }); const act = useAct('proc');
  const projects = (pq.data ?? []).filter((x) => x.canRun); const projectId = p.projectId || (projects[0] ? String(projects[0].id) : '');
  const rq = useQuery({ queryKey: ['proc', 'runs', projectId], queryFn: () => pc.runs(projectId), enabled: Boolean(projectId) && !id, retry: false });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="mrp-h" data-testid="proc-mrp"><Run key={id} t={t} id={id} /></section>;
  if (pq.error?.status === 403) return <NoPermission what={t('p.mrpTitle')} permission="proc.run.view" />;
  if (pq.isPending) return <Skeleton label={t('p.mrpTitle')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const sel = projects.find((x) => String(x.id) === projectId);
  const go = async () => {
    const found = checkRun({ ...p, projectId });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const c = await act.run('go', async () => { const x = await pc.runCreate({ projectId: Number(projectId), horizonWeeks: Number(p.horizonWeeks), bufferDays: Number(p.bufferDays), includeMto: p.mto !== '0' }); await pc.runMake(x.id); return x; }, null);
    if (c?.id) navigateTo(`/proc/mrp?id=${c.id}`);
  };
  const fieldOf = { projectId: ['mrp-project-i', t('p.project')], horizonWeeks: ['mrp-horizon-i', t('p.horizon')], bufferDays: ['mrp-buffer-i', t('p.buffer')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="mrp-h" data-testid="proc-mrp">
      <PageHeader id="mrp-h" title={t('p.mrpTitle')} subtitle={t('p.mrpIntro')} />
      <Related t={t} links={[{ to: '/proc/mrp-proposals', text: t('p.proposals'), testid: 'mrp-to-proposals' }, { to: '/proc/mrp-heatmap', text: t('p.heatmap'), testid: 'mrp-to-heatmap' }, { to: '/proc/item-params', text: t('p.paramsTitle'), testid: 'mrp-to-params' }]} />
      {projects.length === 0 ? <div className="mdm-panel" data-testid="mrp-none"><h2>{t('p.noProject')}</h2><p className="muted">{t('p.noProjectBody')}</p></div> : (
        <form className="mdm-panel pr-form" onSubmit={(e) => { e.preventDefault(); go(); }} noValidate aria-label={t('p.params')}>
          <Summary t={t} error={act.error} fieldOf={fieldOf} fallback="mrp-go" testid="mrp-error" />
          <div className="form-grid">
            <Field label={t('p.project')} name="projectId" error={act.error}><select id="mrp-project-i" value={projectId} onChange={(e) => setP({ projectId: e.target.value })} data-testid="mrp-project">{projects.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
            <Field label={t('p.horizon')} name="horizonWeeks" error={act.error}><input id="mrp-horizon-i" type="number" inputMode="numeric" min="1" max="52" value={p.horizonWeeks} onChange={(e) => setP({ horizonWeeks: e.target.value })} data-testid="mrp-horizon" /></Field>
            <Field label={t('p.buffer')} name="bufferDays" error={act.error}><input id="mrp-buffer-i" type="number" inputMode="numeric" min="0" max="60" value={p.bufferDays} onChange={(e) => setP({ bufferDays: e.target.value })} data-testid="mrp-buffer" /></Field>
            <label className="pr-check"><input type="checkbox" checked={p.mto !== '0'} onChange={(e) => setP({ mto: e.target.checked ? '1' : '0' })} data-testid="mrp-mto" /> {t('p.includeMto')}</label>
          </div>
          {sel && !sel.hasSchedule && <p className="mdm-banner" role="status" data-testid="mrp-no-schedule">{t('p.noSchedule')}</p>}
          <div className="pr-actions pr-big"><button type="submit" id="mrp-go" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'go'} data-testid="mrp-go">{act.busy === 'go' ? t('cls.working') : t('p.runMrp')}</button></div>
        </form>
      )}
      <section className="mdm-panel" aria-labelledby="mrp-runs-h" data-testid="mrp-runs"><h2 id="mrp-runs-h">{t('p.earlierRuns')}</h2>
        {rq.data && <AsOf query={rq} t={t} testid="mrp-asof" />}
        {rq.isError ? <ErrorState error={rq.error} onRetry={rq.refetch} /> : rq.isPending && projectId ? <Skeleton label={t('p.earlierRuns')} rows={2} /> : (rq.data ?? []).length === 0 ? <p className="muted" data-testid="mrp-runs-empty">{t('p.noRuns')}</p> : (
          <Region label={t('p.earlierRuns')} testid="mrp-runs-region"><table className="data-table"><caption className="sr-only">{t('p.earlierRuns')}</caption><thead><tr><th scope="col">{t('p.docNo')}</th><th scope="col">{t('p.date')}</th><th scope="col" className="num">{t('p.itemsN')}</th><th scope="col" className="num">{t('p.shortWeeks')}</th><th scope="col" className="num">{t('p.proposals')}</th><th scope="col">{t('p.status')}</th></tr></thead>
            <tbody>{rq.data.map((x) => <tr key={x.id} data-testid="mrp-run-row"><th scope="row"><Link to={`/proc/mrp?id=${x.id}`}>{x.docNo}</Link></th><td>{fmtDate(x.date)}</td><td className="num">{x.items}</td><td className="num">{x.shortages}</td><td className="num">{x.proposals}</td><td><StatusBadge status={RUN_TONE[x.status]} label={t(`p.run.${x.status}`)} /></td></tr>)}</tbody></table></Region>
        )}
      </section>
    </section>
  );
}
