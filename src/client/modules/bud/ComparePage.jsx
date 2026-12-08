import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CHANGE_TONE, STATUS_TONE, bc, fetchBudFile, inr } from './api.js';
import { ProjectSelect, ShareBar, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Budget Version Comparison and History (part 12.02, FR-05): two approved versions of a budget compared by line, cost head or WBS with the change of each and a bar of the largest moves; the versions in order with the change that made each, and every change request of the project.
// P361: the project, the two versions, the grouping and "changed only" in the address (a reload, a shared link and Back from a version or a change return to them); read in India time with Refresh; the
// change bars drawn from the design tokens with the direction said in words; the comparison, versions and history labelled tables with the row as the header and the versions and changes links (they were
// buttons); the export saying it is working and what went wrong (a refused download saved nothing and said nothing); 44 px targets. The figures, the versions and the changes stay the server's.
const BYS = ['line', 'cost_head', 'wbs'];
export default function ComparePage() {
  const t = useT('bud');
  usePageTitle(t('cmp.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const params = useSearch();
  const [projectId, setP] = useState(Number(params.get('projectId')) || ''); const [from, setF] = useState(params.get('from') ?? ''); const [to, setT] = useState(params.get('to') ?? '');
  const [by, setB] = useState(BYS.includes(params.get('by')) ? params.get('by') : 'line'); const [changedOnly, setC] = useState(params.get('all') !== '1');
  const setProjectId = (v) => { setP(v); writeParam('projectId', v ? String(v) : '', ''); };
  const setFrom = (v) => { setF(v); writeParam('from', v, ''); }; const setTo = (v) => { setT(v); writeParam('to', v, ''); };
  const setBy = (v) => { setB(v); writeParam('by', v, 'line'); }; const setChangedOnly = (v) => { setC(v); writeParam('all', v ? '' : '1', ''); };
  const act = useAct('bud'); const { error, busy } = act;
  const qs = new URLSearchParams({ projectId: String(projectId), by, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const q = useQuery({ queryKey: ['bud', 'compare', qs], queryFn: () => bc.compare(qs), enabled: Boolean(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('cmp.title')} permission="bud.budget.view" />;
  const d = q.data; const rows = (d?.rows ?? []).filter((r) => !changedOnly || r.changed); const max = Math.max(1, ...rows.map((r) => Math.abs(Number(r.delta))));
  const download = () => act.run('export', () => fetchBudFile(`/compare/export?${qs}`, { name: `budget-compare-${d?.projectCode ?? ''}.csv`, t }), null);
  return (
    <section aria-labelledby="cmp-h" data-testid="bc-compare-page" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="cmp-h" title={t('cmp.title')} />
      {d && <AsOf query={q} t={t} testid="cmp-asof" />}
      <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="cmp-error" />
      <form className="mdm-panel no-print bd-params" onSubmit={(e) => e.preventDefault()} aria-label={t('cmp.params')}>
        <div className="form-grid">
          <ProjectSelect value={projectId} onChange={(v) => { setProjectId(v ? Number(v) : ''); setFrom(''); setTo(''); }} testId="cmp-project" id="cmp-project" />
          <Field label={t('cmp.from')} name="from"><select id="cmp-from" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="cmp-from"><option value="">{t('cmp.previous')}</option>{(d?.versions ?? []).map((v) => <option key={v.id} value={v.id}>{v.docNo} v{v.versionNo}</option>)}</select></Field>
          <Field label={t('cmp.to')} name="to"><select id="cmp-to" value={to} onChange={(e) => setTo(e.target.value)} data-testid="cmp-to"><option value="">{t('cmp.current')}</option>{(d?.versions ?? []).map((v) => <option key={v.id} value={v.id}>{v.docNo} v{v.versionNo}</option>)}</select></Field>
          <Field label={t('views.by')} name="by"><select id="cmp-by" value={by} onChange={(e) => setBy(e.target.value)} data-testid="cmp-by">{BYS.map((k) => <option key={k} value={k}>{t(`cmp.by.${k}`)}</option>)}</select></Field>
        </div>
        <label className="bd-check"><input type="checkbox" checked={changedOnly} onChange={(e) => setChangedOnly(e.target.checked)} data-testid="cmp-changed" /> {t('cmp.changedOnly')}</label>
        {d && perms.includes('bud.budget.export') && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'export'} onClick={download} data-testid="cmp-export">{busy === 'export' ? t('cls.working') : t('cmp.export')}</button></div>}
      </form>
      {!projectId && <p className="muted" data-testid="cmp-empty">{t('cmp.choose')}</p>}
      {projectId && q.isPending && <Skeleton label={t('cmp.title')} rows={4} />}
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {d && (
        <>
          <p data-testid="cmp-summary">{d.from ? `${d.from.docNo} v${d.from.versionNo}` : '—'} → {d.to ? `${d.to.docNo} v${d.to.versionNo}` : '—'} · ₹ {inr(d.totalBefore)} → ₹ {inr(d.totalAfter)} · <strong>₹ {inr(d.totalDelta)}</strong> · {t('cmp.changed', { n: d.changedRows })}</p>
          {!d.from && <p className="muted" data-testid="cmp-first">{t('cmp.first')}</p>}
          <div className="table-scroll" role="region" aria-label={t('cmp.title')} tabIndex={0}><table className="data-table" data-testid="cmp-table"><caption className="sr-only">{t('cmp.title')}</caption>
            <thead><tr><th scope="col">{t(`cmp.by.${by}`)}</th><th scope="col" className="num">{t('chg.before')}</th><th scope="col" className="num">{t('chg.after')}</th><th scope="col" className="num">{t('cmp.delta')}</th><th scope="col">{t('views.bar')}</th></tr></thead>
            <tbody>{rows.map((r) => { const v = Number(r.delta); return <tr key={r.key} data-testid="cmp-row" data-changed={r.changed ? '1' : '0'}><th scope="row">{r.label}</th><td className="num">{inr(r.before)}</td><td className="num">{inr(r.after)}</td><td className="num">{inr(r.delta)}</td><td className="bd-bar-cell"><ShareBar pct={(Math.abs(v) / max) * 100} tone={v < 0 ? 'down' : 'up'} label={t(v < 0 ? 'cmp.down' : v > 0 ? 'cmp.up' : 'cmp.same', { a: inr(Math.abs(v)) })} /></td></tr>; })}
              <tr><th scope="row">{t('gen.t.total')}</th><td className="num">{inr(d.totalBefore)}</td><td className="num">{inr(d.totalAfter)}</td><td className="num" data-testid="cmp-total-delta">{inr(d.totalDelta)}</td><td /></tr></tbody></table></div>
          <h2>{t('cmp.versions')}</h2>
          <div className="table-scroll" role="region" aria-label={t('cmp.versions')} tabIndex={0}><table className="data-table" data-testid="cmp-versions"><caption className="sr-only">{t('cmp.versions')}</caption><thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('f.version')}</th><th scope="col">{t('f.status')}</th><th scope="col" className="num">{t('f.total')}</th><th scope="col">{t('cmp.madeBy')}</th></tr></thead>
            <tbody>{d.versions.map((v) => <tr key={v.id} data-testid="cmp-version"><th scope="row"><Link to={`/bud/budget?id=${v.id}`}>{v.docNo}</Link></th><td>{v.versionNo}</td><td><StatusBadge status={STATUS_TONE[v.status]} label={t(`st.${v.status}`)} /></td><td className="num">{inr(v.total)}</td><td>{v.change ? <Link to={`/bud/change?id=${v.change.id}`}>{v.change.docNo} {t(`ctype.${v.change.changeType}`)}</Link> : (v.reason ?? t(`vtype.${v.vtype}`))}</td></tr>)}</tbody></table></div>
          <h2>{t('cmp.history')}</h2>
          {d.history.length === 0 ? <p className="muted">{t('chg.emptyBody')}</p> : <div className="table-scroll" role="region" aria-label={t('cmp.history')} tabIndex={0}><table className="data-table" data-testid="cmp-history"><caption className="sr-only">{t('cmp.history')}</caption><thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('chg.type')}</th><th scope="col">{t('chg.title')}</th><th scope="col">{t('f.status')}</th><th scope="col" className="num">{t('chg.totalDelta')}</th><th scope="col" className="num">{t('chg.pct')}</th></tr></thead>
            <tbody>{d.history.map((h) => <tr key={h.id}><th scope="row"><Link to={`/bud/change?id=${h.id}`}>{h.docNo}</Link></th><td>{t(`ctype.${h.changeType}`)}</td><td>{h.title}</td><td><StatusBadge status={CHANGE_TONE[h.status]} label={t(`cst.${h.status}`)} /></td><td className="num">{inr(h.totalDelta)}</td><td className="num">{h.pct} %</td></tr>)}</tbody></table></div>}
        </>
      )}
    </section>
  );
}
