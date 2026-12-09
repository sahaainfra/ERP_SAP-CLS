import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, fmtQty, mm, today } from './api.js';
import { Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import { checkMmdPeriod } from './inv-checks.js';
import { ExportButton, FilterPanel, RecordTable } from './MmdParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Material lifecycle funnel (part 16.11, FR-02): for each material the quantity required (MRP, or the approved material requests where there is no MRP run), requisitioned, ordered, delivered, accepted, issued and consumed in the period,
// with the share that reaches each stage; every figure opens the documents behind it.
// P485: the filters and the figure opened are kept in the address (a reload, a shared link or Back shows the same funnel) and the period is checked before it is asked for. The page says its project
// and period and when it was read; the materials name their row; the items-reaching bars are checked against the rows; the records behind a figure say how many there are and close with their total;
// an export says it is ready or why it failed on the page. Figures stay the server's.
const KEYS = { projectId: '', from: '', to: '', categoryId: '', q: '', itemId: '', stage: '' };

export default function MaterialFunnelPage() {
  const t = useT('inv'); usePageTitle(t('md.funnelTitle')); const act = useInvAct();
  const [a, set] = useAddress(KEYS); const f = { projectId: a.projectId, from: a.from, to: a.to, categoryId: a.categoryId, q: a.q }; const pick = a.itemId && a.stage ? { itemId: Number(a.itemId), stage: a.stage } : null;
  const found = checkMmdPeriod(f, { today: today() }); const ok = Object.keys(found).length === 0; const err = ok ? null : mineOf(t, found);
  const cq = useQuery({ queryKey: ['inv', 'mm-cats'], queryFn: mm.categories, retry: false });
  const q = useQuery({ queryKey: ['inv', 'mm-funnel', f], queryFn: () => mm.funnel(f), retry: false, enabled: ok, placeholderData: (x) => x });
  const sq = useQuery({ queryKey: ['inv', 'mm-stage', f, pick], queryFn: () => mm.stage({ projectId: f.projectId, from: f.from, to: f.to, itemId: pick.itemId, stage: pick.stage }), enabled: Boolean(pick) && ok, retry: false });
  const unpick = () => { set('itemId', ''); set('stage', ''); };
  const setF = (v) => { Object.entries(v).forEach(([k, x]) => set(k, x)); unpick(); };
  if (q.error?.status === 403) return <NoPermission what={t('md.funnelTitle')} permission="inv.dashboard.view" />;
  const head = <PageHeader id="mf-h" title={t('md.funnelTitle')} subtitle={t('md.funnelIntro')} />;
  const filters = <FilterPanel value={{ projectId: f.projectId, from: f.from, to: f.to }} onChange={(v) => setF(v)} error={err} testId="mf-filters">
    <Field label={t('md.category')} name="categoryId" error={null}><select id="mf-category-i" value={f.categoryId} onChange={(ev) => { set('categoryId', ev.target.value); unpick(); }} data-testid="mf-category"><option value="">{t('md.allCategories')}</option>{(cq.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    <Field label={t('md.search')} name="q" error={null}><input id="mf-search-i" type="search" value={f.q} onChange={(ev) => { set('q', ev.target.value); unpick(); }} data-testid="mf-search" /></Field></FilterPanel>;
  if (!ok) return <section className="hr-cls bd-pages" aria-labelledby="mf-h" data-testid="inv-mf">{head}{filters}<p className="field-error" role="alert" data-testid="mf-period-error">{Object.values(err.fields).join(' ')}</p></section>;
  if (q.isPending) return <Skeleton label={t('md.funnelTitle')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const one = d.rows.length === 1 ? d.rows[0] : (pick ? d.rows.find((r) => r.itemId === pick.itemId) : null);
  const reaching = d.stages.map((s) => d.rows.filter((r) => (r.stages.find((x) => x.key === s.key)?.qty ?? 0) > 0).length);
  const off = d.total === d.rows.length && d.itemsReaching.some((s, i) => d.stages[i]?.key === s.key && s.items !== reaching[i]);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="mf-h" data-testid="inv-mf">{head}
      <p data-testid="mf-scope">{t('md.funnelScope', { project: d.project ? d.project.code : t('md.allProjects'), from: fmtDate(d.period.from), to: fmtDate(d.period.to) })}</p>
      <AsOf query={q} t={t} testid="mf-asof" />
      {filters}
      <Related t={t} links={[{ to: '/inv/materials-dashboard', text: t('md.title'), testid: 'mf-md' }, { to: '/inv/wastage-trend', text: t('mc.trendTitle'), testid: 'mf-wastage' }]} testid="mf-related" />
      <div className="pr-actions pr-big no-print"><ExportButton act={act} query={{ projectId: f.projectId, from: f.from, to: f.to, categoryId: f.categoryId, q: f.q, kind: 'funnel' }} name="material-lifecycle-funnel.csv" testId="mf-export" /></div>
      <Said t={t} act={act} fallback="mf-h" testid="mf" />
      {d.rows.length === 0 ? <div className="mdm-panel" data-testid="mf-empty"><h2>{t('md.funnelEmptyTitle')}</h2><p className="muted">{t('md.funnelEmptyBody')}</p><Link to="/proc/material-requests/new" className="btn">{t('md.newMr')}</Link></div> : <>
        <section className="mdm-panel" aria-labelledby="mf-reach-h"><h2 id="mf-reach-h">{t('md.itemsReaching')}</h2><Bars rows={d.itemsReaching.map((s) => ({ key: s.key, label: s.label, value: s.items }))} format={(n) => t('md.itemsN', { n })} testId="mf-bars" label={t('md.itemsReaching')} />
          {off && <p className="field-error" role="alert" data-testid="mf-bars-off">{t('i.totalsDiffer')}</p>}</section>
        <Region label={t('md.funnelCaption', { n: d.total })} testid="mf-region"><table className="data-table" data-testid="mf-table"><caption>{t('md.funnelCaption', { n: d.total })}{d.total > d.rows.length ? ` · ${t('md.shown', { n: d.rows.length, total: d.total })}` : ''}</caption><thead><tr><th scope="col">{t('md.item')}</th>{d.stages.map((s) => <th key={s.key} scope="col" className="num">{s.label}</th>)}<th scope="col">{t('md.widestGap')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.itemId} data-testid="mf-row"><th scope="row" data-label={t('md.item')}><Link to={`/inv/ledger?itemId=${r.itemId}`}>{r.code}</Link> {r.name}<span className="muted small"> · {r.uom}{r.requiredSource === 'MR' ? ` · ${t('md.fromMr')}` : ''}</span></th>
            {r.stages.map((s) => <td key={s.key} className="num" data-label={s.label}>{s.qty > 0 ? <button type="button" className="btn" aria-pressed={pick?.itemId === r.itemId && pick?.stage === s.key} aria-label={`${r.name}: ${s.label} ${fmtQty(s.qty)} ${r.uom}`} onClick={() => { set('itemId', String(r.itemId)); set('stage', s.key); }} data-testid={`mf-cell-${s.key}`}>{fmtQty(s.qty)}</button> : '0'}{s.pctOfPrevious != null ? <span className="muted small"> {s.pctOfPrevious}%</span> : null}</td>)}
            <td data-label={t('md.widestGap')}>{r.widestGap ? `${r.widestGap.label} ${r.widestGap.pctOfPrevious}%` : '—'}</td></tr>)}</tbody></table></Region>
        {one && <section className="mdm-panel" aria-labelledby="mf-item-h" data-testid="mf-item"><h2 id="mf-item-h">{one.code} {one.name}</h2><Bars rows={one.stages.map((s) => ({ key: s.key, label: s.label, value: s.qty }))} format={(n) => `${fmtQty(n)} ${one.uom}`} testId="mf-item-bars" label={one.name} /></section>}
        {pick && <section className="mdm-panel" aria-labelledby="mf-rec-h" data-testid="mf-records"><div className="pr-actions"><h2 id="mf-rec-h">{sq.data ? `${sq.data.item.code} · ${sq.data.label}` : t('md.records')}</h2><button type="button" className="btn" onClick={unpick} data-testid="mf-records-close">{t('cls.close')}</button></div>{sq.isPending ? <Skeleton label={t('md.records')} rows={3} /> : sq.isError ? <ErrorState error={sq.error} onRetry={sq.refetch} /> : <><p className="muted small" data-testid="mf-shown">{t('md.recordsN', { n: sq.data.rows.length })}</p><RecordTable rows={sq.data.rows} testId="mf-records-table" caption={`${sq.data.item.code} · ${sq.data.label}`} /></>}</section>}</>}
    </section>
  );
}
