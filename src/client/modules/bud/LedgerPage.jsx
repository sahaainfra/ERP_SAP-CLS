import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import AvailabilityPanel from './AvailabilityPanel.jsx';
import CostControlPanel from './CostControlPanel.jsx';
import { bd, fetchBudFile, inr, lg } from './api.js';
import { ProjectSelect, ShareBar, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import OverviewSwitch from '../../platform/dashboard/OverviewSwitch.jsx';

// Budget vs Committed vs Actual (part 12.03, FR-06): by WBS, cost code, cost head or vendor, with what is left, a bar of the share used, the documents behind a row, and the availability panel for a WBS node, cost code and amount.
// P362: the project and the grouping in the address (a reload, a shared link and Back return to them; the budget, the list and the comparison lead here with the project); read in India time with Refresh;
// the ledger a labelled table with the row as its header and the drill-down saying which row it opens and that it is open; the documents behind a row labelled tables with a Close; the bars drawn from the
// design tokens; the export saying it is working and what went wrong (a refused download saved nothing and said nothing); the availability probe's fields labelled; 44 px targets. Budget, committed, actual,
// available, the share used and the check stay the server's: posted and committed reconcile there.
const BY = ['wbs', 'cost_code', 'cost_head', 'vendor'];
function LedgerPageClassic() {
  const t = useT('bud');
  usePageTitle(t('led.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const sp = useSearch();
  const [projectId, setP] = useState(Number(sp.get('projectId')) || ''); const [by, setB] = useState(BY.includes(sp.get('by')) ? sp.get('by') : 'wbs'); const [open, setOpen] = useState(null);
  const setProjectId = (v) => { setP(v); writeParam('projectId', v ? String(v) : '', ''); }; const setBy = (v) => { setB(v); writeParam('by', v, 'wbs'); };
  const act = useAct('bud'); const { error, busy } = act;
  const [probe, setProbe] = useState({ wbsId: '', costCodeId: '', amount: '', stage: 'PO' });
  const q = useQuery({ queryKey: ['bud', 'ledger', projectId, by], queryFn: () => lg.report(projectId, by), enabled: Boolean(projectId), retry: false });
  const dq = useQuery({ queryKey: ['bud', 'ledger-docs', projectId, open?.key], queryFn: () => lg.documents(new URLSearchParams({ projectId: String(projectId), ...(open?.by === 'wbs' && open.id ? { wbsId: String(open.id) } : {}), ...(open?.by === 'cost_code' && open.id ? { costCodeId: String(open.id) } : {}), ...(open?.by === 'cost_head' ? {} : {}), ...(open?.by === 'vendor' && open.id ? { vendorRef: String(open.id) } : {}) }).toString()), enabled: Boolean(projectId && open), retry: false });
  const sq = useQuery({ queryKey: ['bud', 'structure', projectId], queryFn: () => bd.wbs(projectId), enabled: Boolean(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('led.title')} permission="bud.ledger.view" />;
  const d = q.data;
  return (
    <section aria-labelledby="led-h" data-testid="bud-ledger" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="led-h" title={t('led.title')} />
      {d && <AsOf query={q} t={t} testid="led-asof" />}
      <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="led-error" />
      <form className="mdm-panel no-print bd-params" onSubmit={(e) => e.preventDefault()} aria-label={t('cmp.params')}>
        <div className="form-grid">
          <ProjectSelect value={projectId} onChange={(v) => { setProjectId(v ? Number(v) : ''); setOpen(null); }} testId="led-project" id="led-project" />
          <Field label={t('views.by')} name="by"><select id="led-by" value={by} onChange={(e) => { setBy(e.target.value); setOpen(null); }} data-testid="led-by">{BY.map((k) => <option key={k} value={k}>{t(`led.by.${k}`)}</option>)}</select></Field>
        </div>
        {d && perms.includes('bud.ledger.export') && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'export'} onClick={() => act.run('export', () => fetchBudFile(`/ledger/export?projectId=${projectId}&by=${by}`, { name: `budget-ledger-${d.projectCode}.csv`, t }), null)} data-testid="led-export">{busy === 'export' ? t('cls.working') : t('cmp.export')}</button></div>}
      </form>
      {!projectId && <p className="muted" data-testid="led-empty">{t('led.choose')}</p>}
      {projectId && q.isPending && <Skeleton label={t('led.title')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {d && (
        <>
          <p className="muted" data-testid="led-source">{d.budgetDocNo ? t('led.budget', { doc: d.budgetDocNo, v: d.versionNo }) : t('av.noBudget')}</p>
          {d.rows.length === 0 ? <p className="muted" data-testid="led-none">{t('led.none')}</p> : (
            <div className="table-scroll" role="region" aria-label={t('led.title')} tabIndex={0}><table className="data-table" data-testid="led-table"><caption className="sr-only">{t('led.title')}</caption>
              <thead><tr><th scope="col">{t(`led.by.${by}`)}</th><th scope="col" className="num">{t('av.budget')}</th><th scope="col" className="num">{t('av.committed')}</th><th scope="col" className="num">{t('av.actual')}</th><th scope="col" className="num">{t('av.available')}</th><th scope="col">{t('led.used')}</th></tr></thead>
              <tbody>{d.rows.map((r) => (
                <tr key={r.key} data-testid="led-row" data-over={r.over ? '1' : '0'}>
                  <th scope="row"><button type="button" className="btn" aria-expanded={open?.key === r.key} aria-controls="led-docs" aria-label={t('led.drill', { label: r.label })} onClick={() => setOpen(open?.key === r.key ? null : { key: r.key, id: r.id, by, label: r.label })} data-testid="led-drill">{r.label}</button></th>
                  <td className="num">{inr(r.budget)}</td><td className="num">{inr(r.committed)}</td><td className="num">{inr(r.actual)}</td><td className={`num${r.over ? ' field-error' : ''}`}>{by === 'vendor' ? '—' : inr(r.available)}</td>
                  <td className="bd-bar-cell">{r.usedPct == null ? '—' : <><ShareBar pct={r.usedPct} label={`${r.usedPct} %`} /> {r.usedPct} %</>}</td>
                </tr>))}
                <tr><th scope="row">{t('gen.t.total')}</th><td className="num" data-testid="led-t-budget">{inr(d.totals.budget)}</td><td className="num" data-testid="led-t-committed">{inr(d.totals.committed)}</td><td className="num" data-testid="led-t-actual">{inr(d.totals.actual)}</td><td className="num" data-testid="led-t-available">{by === 'vendor' ? '—' : inr(d.totals.available)}</td><td /></tr></tbody></table></div>
          )}
          {open && (
            <div className="mdm-panel" id="led-docs" data-testid="led-docs"><h2>{t('led.documents', { label: open.label })}</h2>
              {dq.isPending ? <Skeleton label={t('led.documents', { label: open.label })} rows={2} /> : (
                <>
                  <div className="table-scroll" role="region" aria-label={t('led.commitments')} tabIndex={0}><table className="data-table" data-testid="led-commitments"><caption>{t('led.commitments')}</caption><thead><tr><th scope="col">{t('led.doc')}</th><th scope="col">{t('led.vendor')}</th><th scope="col" className="num">{t('f.amount')}</th><th scope="col" className="num">{t('led.consumed')}</th><th scope="col" className="num">{t('led.open')}</th><th scope="col">{t('f.status')}</th></tr></thead>
                    <tbody>{dq.data.commitments.map((c) => <tr key={c.id} data-testid="led-commitment"><th scope="row">{c.docRef ?? `${c.sourceType} ${c.sourceId}`}</th><td>{c.vendor ?? '—'}</td><td className="num">{inr(c.amount)}</td><td className="num">{inr(c.consumed)}</td><td className="num">{inr(c.open)}</td><td>{t(`cs.${c.status}`)}</td></tr>)}</tbody></table></div>
                  <div className="table-scroll" role="region" aria-label={t('led.actuals')} tabIndex={0}><table className="data-table" data-testid="led-actuals"><caption>{t('led.actuals')}</caption><thead><tr><th scope="col">{t('led.doc')}</th><th scope="col">{t('led.vendor')}</th><th scope="col" className="num">{t('f.amount')}</th><th scope="col" className="num">{t('led.consumed')}</th><th scope="col">{t('led.date')}</th></tr></thead>
                    <tbody>{dq.data.actuals.map((a) => <tr key={a.id} data-testid="led-actual"><th scope="row">{a.docRef ?? `${a.sourceType} ${a.sourceId}`}</th><td>{a.vendor ?? '—'}</td><td className="num">{inr(a.amount)}</td><td className="num">{inr(a.consumedCommitment)}</td><td>{a.date}</td></tr>)}</tbody></table></div>
                </>
              )}
              <div className="actions"><button type="button" className="btn" onClick={() => setOpen(null)} data-testid="led-docs-close">{t('act.close')}</button></div>
            </div>
          )}
          <CostControlPanel projectId={projectId} />
          <h2>{t('led.probe')}</h2>
          <form className="mdm-panel bd-params" onSubmit={(e) => e.preventDefault()} aria-label={t('led.probe')} data-testid="led-probe">
            <div className="form-grid">
              <Field label={t('f.wbs')} name="wbsId"><select id="probe-wbs" value={probe.wbsId} onChange={(e) => setProbe({ ...probe, wbsId: e.target.value })} data-testid="probe-wbs"><option value="">—</option>{(sq.data?.wbs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} {w.name}</option>)}</select></Field>
              <Field label={t('f.costCode')} name="costCodeId"><select id="probe-code" value={probe.costCodeId} onChange={(e) => setProbe({ ...probe, costCodeId: e.target.value })} data-testid="probe-code"><option value="">—</option>{(sq.data?.costCodes ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} {w.name}</option>)}</select></Field>
              <Field label={t('led.stage')} name="stage"><select id="probe-stage" value={probe.stage} onChange={(e) => setProbe({ ...probe, stage: e.target.value })} data-testid="probe-stage">{['PR', 'PO', 'WO', 'OTHER'].map((k) => <option key={k} value={k}>{t(`stage.${k}`)}</option>)}</select></Field>
              <Field label={t('f.amount')} name="amount"><input id="probe-amount" type="number" inputMode="decimal" min="0" step="0.01" value={probe.amount} onChange={(e) => setProbe({ ...probe, amount: e.target.value })} data-testid="probe-amount" /></Field>
            </div>
            <AvailabilityPanel projectId={projectId} wbsId={probe.wbsId ? Number(probe.wbsId) : null} costCodeId={probe.costCodeId ? Number(probe.costCodeId) : null} stage={probe.stage} amount={probe.amount ? Number(probe.amount) : null} />
          </form>
        </>
      )}
    </section>
  );
}

/** With ff.ui.p16605 the overview page of cards (part 166.5), else the page as it was. */
export default function LedgerPage() {
  return <OverviewSwitch code="ov-budget" heading="Budget vs Committed vs Actual" intro="Budget, commitments and actual cost of a project, from the budget ledger service. Choose a project in the filters." Classic={LedgerPageClassic} />;
}
