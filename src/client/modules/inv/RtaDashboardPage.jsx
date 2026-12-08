import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, fmtRs, ra } from './api.js';
import { Related, Said, useInvAct } from './inv-cls.jsx';
import { checkRtaAsset } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Formwork and Scaffolding dashboard (part 16.08, FR-02, FR-06): quantities by location, idle and overdue, hired-in cost, the reconciliation of what is out against what was issued, and the catalogue with its rates.
// P475: the tab is kept in the address as a 44 px link that says which is open; the figures are named with the time they were read. Adding an asset to the catalogue is checked before it is sent (the item,
// a weight of zero or more, the rate and replacement value in rupees, the life 0 to 600 months), said in one summary linked to the field, and what was typed stays when the server refuses or the connection
// drops; it goes once however often it is pressed. The location table adds every column up and checks each line's total against its parts (conservation of quantity), a difference said.
const LOCS = ['store', 'workFront', 'withParty', 'repair', 'transit', 'idle', 'hired']; const PARTS = ['store', 'workFront', 'withParty', 'repair', 'transit'];
const sum = (rows, k) => rows.reduce((s, x) => s + Number(x[k] || 0), 0);
const fresh = { itemId: '', group: 'FORMWORK', unitWeight: '', internalRate: '', rateBasis: 'DAY', replacementValue: '', lifeMonths: '' };
function Catalogue({ t, perms }) {
  const q = useQuery({ queryKey: ['inv', 'rta-catalogue'], queryFn: ra.catalogue, retry: false }); const cq = useQuery({ queryKey: ['inv', 'rta-candidates'], queryFn: ra.candidates, retry: false, enabled: perms.includes('inv.rta_asset.edit') });
  const act = useInvAct(); const [f, setF] = useState(fresh); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const add = async () => {
    const found = checkRtaAsset(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const r = await act.run('add', () => ra.assetCreate({ itemId: Number(f.itemId), group: f.group, unitWeight: Number(f.unitWeight) || 0, internalRate: Number(f.internalRate), rateBasis: f.rateBasis, replacementValue: Number(f.replacementValue), lifeMonths: Number(f.lifeMonths) || 0 }), t('ra.assetAdded')); if (r) setF(fresh);
  };
  if (q.isPending) return <Skeleton label={t('ra.catalogue')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const fieldOf = { itemId: ['rta-asset-item-i', t('item')], unitWeight: ['rta-asset-weight-i', t('ra.unitWeight')], internalRate: ['rta-asset-rate-i', t('ra.internalRate')], replacementValue: ['rta-asset-repl-i', t('ra.replacement')], lifeMonths: ['rta-asset-life-i', t('ra.life')] };
  const num = (k, id, step) => <input id={`rta-asset-${id}-i`} type="number" inputMode="decimal" min="0" step={step} value={f[k]} onChange={(ev) => set(k, ev.target.value)} data-testid={`rta-asset-${id}`} />;
  return (
    <div data-testid="rta-catalogue"><h2 id="ra-cat-h">{t('ra.catalogue')}</h2>
      <AsOf query={q} t={t} testid="rta-catalogue-asof" />
      {perms.includes('inv.rta_asset.edit') && <form className="mdm-panel pr-form no-print" aria-labelledby="ra-add-h" onSubmit={(ev) => { ev.preventDefault(); add(); }} noValidate data-testid="rta-asset-new"><h3 id="ra-add-h">{t('ra.addAsset')}</h3>
        <Said t={t} act={act} fieldOf={fieldOf} fallback="ra-add-h" testid="rta-asset" />
        <div className="form-grid">
          <Field label={t('item')} name="itemId" error={act.error}><select id="rta-asset-item-i" required value={f.itemId} onChange={(ev) => set('itemId', ev.target.value)} data-testid="rta-asset-item"><option value="">{t('choose')}</option>{(cq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name}</option>)}</select></Field>
          <Field label={t('ra.group')} name="group" error={act.error}><select id="rta-asset-group-i" value={f.group} onChange={(ev) => set('group', ev.target.value)} data-testid="rta-asset-group">{['FORMWORK', 'SCAFFOLDING', 'OTHER'].map((g) => <option key={g} value={g}>{t(`ra.g.${g}`)}</option>)}</select></Field>
          <Field label={t('ra.unitWeight')} name="unitWeight" error={act.error}>{num('unitWeight', 'weight', '0.001')}</Field>
          <Field label={t('ra.internalRate')} name="internalRate" error={act.error}>{num('internalRate', 'rate', '0.01')}</Field>
          <Field label={t('ra.basis')} name="rateBasis" error={act.error}><select id="rta-asset-basis-i" value={f.rateBasis} onChange={(ev) => set('rateBasis', ev.target.value)} data-testid="rta-asset-basis"><option value="DAY">{t('ra.b.DAY')}</option><option value="MONTH">{t('ra.b.MONTH')}</option></select></Field>
          <Field label={t('ra.replacement')} name="replacementValue" error={act.error}>{num('replacementValue', 'repl', '0.01')}</Field>
          <Field label={t('ra.life')} name="lifeMonths" error={act.error}>{num('lifeMonths', 'life', '1')}</Field></div>
        <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'add'} data-testid="rta-asset-add">{act.busy === 'add' ? t('cls.working') : t('ra.addAsset')}</button></div></form>}
      {q.data.length === 0 ? <div className="mdm-panel" data-testid="rta-catalogue-empty"><h2>{t('ra.catEmptyTitle')}</h2><p>{t('ra.catEmptyBody')}</p></div> : (
        <Region label={t('ra.catalogue')} testid="rta-catalogue-region"><table className="data-table" data-testid="rta-catalogue-table"><caption>{t('ra.catalogue')} <span className="muted">({q.data.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col">{t('ra.group')}</th><th scope="col" className="num">{t('ra.unitWeight')}</th><th scope="col" className="num">{t('ra.internalRate')}</th><th scope="col">{t('ra.basis')}</th><th scope="col" className="num">{t('ra.replacement')}</th><th scope="col" className="num">{t('ra.life')}</th></tr></thead>
          <tbody>{q.data.map((a) => <tr key={a.id} data-testid={`rta-asset-${a.itemId}`}><th scope="row" data-label={t('item')}>{a.item}</th><td data-label={t('ra.group')}>{t(`ra.g.${a.group}`)}</td><td className="num" data-label={t('ra.unitWeight')}>{fmtQty(a.unitWeight)}</td><td className="num" data-label={t('ra.internalRate')}>{a.internalRate == null ? '—' : fmtRs(a.internalRate)}</td><td data-label={t('ra.basis')}>{t(`ra.b.${a.rateBasis}`)}</td><td className="num" data-label={t('ra.replacement')}>{a.replacementValue == null ? '—' : fmtRs(a.replacementValue)}</td><td className="num" data-label={t('ra.life')}>{a.lifeMonths}</td></tr>)}</tbody></table></Region>)}
    </div>
  );
}
export default function RtaDashboardPage() {
  const t = useT('inv'); usePageTitle(t('ra.title')); const sp = useSearch(); const tab = sp.get('tab') === 'catalogue' ? 'catalogue' : 'overview'; const session = useSession(); const perms = session.data?.permissions ?? [];
  const dq = useQuery({ queryKey: ['inv', 'rta-dashboard'], queryFn: ra.dashboard, retry: false }); const rq = useQuery({ queryKey: ['inv', 'rta-recon'], queryFn: ra.reconciliation, retry: false, enabled: dq.isSuccess });
  if (dq.error?.status === 403) return <NoPermission what={t('ra.title')} permission="inv.movement.view" />;
  const d = dq.data; const items = d?.items ?? []; const units = new Set(items.map((r) => r.uom));
  const broken = items.filter((r) => Math.abs(PARTS.reduce((s, k) => s + Number(r[k] || 0), 0) - Number(r.total || 0)) > 0.001);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ra-h" data-testid="rta-dashboard"><PageHeader id="ra-h" title={t('ra.title')} subtitle={t('ra.intro')} />
      <nav className="pr-actions pr-big no-print" aria-label={t('ra.title')}>{[['overview', 'ra.tabOverview'], ['catalogue', 'ra.catalogue']].map(([k, l]) => <Link key={k} to={`/inv/rta?tab=${k}`} className={`st-tab${tab === k ? ' is-current' : ''}`} aria-current={tab === k ? 'page' : undefined} data-testid={`rta-tab-${k}`}>{t(l)}</Link>)}</nav>
      <Related t={t} links={[{ to: '/inv/rta-issue', text: t('ra.issueTitle'), testid: 'rta-issue-link', show: perms.includes('inv.movement.create') }, { to: '/inv/rta-movements', text: t('ra.movementsTitle'), testid: 'rta-movements-link' }, { to: '/inv/rta-hire', text: t('ra.hireTitle'), testid: 'rta-hire-link', show: perms.includes('inv.rta_hire.view') }]} />
      {tab === 'catalogue' ? <Catalogue t={t} perms={perms} /> : (<><AsOf query={dq} t={t} testid="rta-asof" />{dq.isPending ? <Skeleton label={t('ra.title')} rows={4} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : (<>
        <ul className="kpi-row iv-rows-reset" aria-label={t('ra.title')} data-testid="rta-kpis">{[['store', d.totals.store], ['field', d.totals.field], ['repair', d.totals.repair], ['idle', d.totals.idle], ['hired', d.totals.hired], ['overdue', d.totals.overdue]].map(([k, v]) => <li key={k}><div className="kpi-tile" data-testid={`rta-kpi-${k}`}><span className="kpi-value">{fmtQty(v)}</span><span className="kpi-label">{t(`ra.kpi.${k}`)}</span></div></li>)}
          {d.hiredInCost != null && <li><div className="kpi-tile" data-testid="rta-kpi-cost"><span className="kpi-value">{fmtRs(d.hiredInCost)}</span><span className="kpi-label">{t('ra.kpi.cost')}</span></div></li>}<li><div className="kpi-tile" data-testid="rta-kpi-recoveries"><span className="kpi-value">{d.openRecoveries}</span><span className="kpi-label">{t('ra.kpi.recoveries')}</span></div></li></ul>
        {broken.length > 0 && <p className="mdm-banner" role="alert" data-testid="rta-off">{t('i.totalsDiffer')}</p>}
        {items.length === 0 ? <div className="mdm-panel" data-testid="rta-empty"><h2>{t('ra.emptyTitle')}</h2><p>{t('ra.emptyBody')}</p></div> : (
          <Region label={t('ra.byLocation')} testid="rta-table-region"><table className="data-table" data-testid="rta-table"><caption>{t('ra.byLocation')} <span className="muted">({items.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('ra.kpi.store')}</th><th scope="col" className="num">{t('ra.loc.WORK_FRONT')}</th><th scope="col" className="num">{t('ra.loc.WITH_PARTY')}</th><th scope="col" className="num">{t('ra.kpi.repair')}</th><th scope="col" className="num">{t('ra.loc.IN_TRANSIT')}</th><th scope="col" className="num">{t('ra.kpi.idle')}</th><th scope="col" className="num">{t('ra.kpi.hired')}</th><th scope="col" className="num">{t('ra.total')}</th><th scope="col" className="num">{t('ra.utilisation')}</th></tr></thead>
            <tbody>{items.map((r) => <tr key={r.itemId} data-testid={`rta-row-${r.itemId}`}><th scope="row" data-label={t('item')}>{r.item}</th>{LOCS.map((k) => <td key={k} className="num" data-label={t({ workFront: 'ra.loc.WORK_FRONT', withParty: 'ra.loc.WITH_PARTY', transit: 'ra.loc.IN_TRANSIT' }[k] ?? `ra.kpi.${k}`)}>{fmtQty(r[k])}</td>)}<td className="num" data-label={t('ra.total')}>{fmtQty(r.total)} {r.uom}</td><td className="num" data-label={t('ra.utilisation')}>{r.utilisationPct}%</td></tr>)}</tbody>
            {items.length > 1 && units.size === 1 && <tfoot><tr data-testid="rta-total"><th scope="row">{t('total')}</th>{LOCS.map((k) => <td key={k} className="num">{fmtQty(sum(items, k))}</td>)}<td className="num">{fmtQty(sum(items, 'total'))} {[...units][0]}</td><td /></tr></tfoot>}</table></Region>)}
        {d.overdue.length > 0 && <Region label={t('ra.overdueTitle')} testid="rta-overdue-region"><table className="data-table" data-testid="rta-overdue"><caption>{t('ra.overdueTitle')} <span className="muted">({d.overdue.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col">{t('ra.heldBy')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col">{t('ra.expected')}</th></tr></thead><tbody>{d.overdue.map((h) => <tr key={h.id} className="is-warn"><th scope="row" data-label={t('item')}>{h.item}</th><td data-label={t('ra.heldBy')}>{h.party ?? h.workFront}</td><td className="num" data-label={t('i.qty')}>{fmtQty(h.qty)}</td><td data-label={t('ra.expected')}>{fmtDate(h.expectedReturn)} · {t('ra.overdueWord')}</td></tr>)}</tbody></table></Region>}
        {rq.data && <div className="mdm-panel" data-testid="rta-recon"><h2>{t('ra.reconTitle')}</h2><p data-testid="rta-recon-status" role={rq.data.ok ? 'status' : 'alert'}>{rq.data.ok ? t('ra.reconOk') : t('ra.reconBad')}</p>{rq.data.rows.length > 0 && <Region label={t('ra.reconTitle')} testid="rta-recon-region"><table className="data-table"><caption className="sr-only">{t('ra.reconTitle')}</caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('ra.issued')}</th><th scope="col" className="num">{t('ra.returned')}</th><th scope="col" className="num">{t('ra.expectedOnSite')}</th><th scope="col" className="num">{t('ra.heldOnSite')}</th><th scope="col" className="num">{t('ra.difference')}</th></tr></thead><tbody>{rq.data.rows.map((r) => <tr key={r.itemId} className={r.difference ? 'is-warn' : ''}><th scope="row" data-label={t('item')}>{r.item}</th><td className="num" data-label={t('ra.issued')}>{fmtQty(r.issued)}</td><td className="num" data-label={t('ra.returned')}>{fmtQty(r.returned)}</td><td className="num" data-label={t('ra.expectedOnSite')}>{fmtQty(r.expectedOnSite)}</td><td className="num" data-label={t('ra.heldOnSite')}>{fmtQty(r.heldOnSite)}</td><td className="num" data-label={t('ra.difference')}>{fmtQty(r.difference)}</td></tr>)}</tbody></table></Region>}</div>}</>)}</>)}
    </section>
  );
}
