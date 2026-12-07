import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { MAP_TONE, NORM_TYPES, bq, st } from './api.js';
import { checkNorms, checkSplits } from './checks.js';
import { AsOf, FormSummary, useAct } from '../bd/cls.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// WBS and Location Mapping (part 10.04, FR-04, FR-05, BR-01): map each BOQ item to WBS nodes and locations with a split of its quantity (the splits sum to the item quantity), assign the whole quantity of many items to one node at once, and keep the
// resource norms of each item (typed, or taken from its rate analysis). In a frozen version a change is raised as a request approved by QS and the project manager.
// P317: read in India time with Refresh; one action at a time, each saying it is working; mapping several items at once asked first with the items and the node, and said when nothing is chosen (the button
// was greyed out without saying why); splits and norms checked before sending (a node and a number on each split, the splits adding up to the quantity, each norm with its resource, unit and quantity per
// unit, why in five characters when the version is frozen) in a summary linked to the field, the values kept (Save is no longer greyed out); the grid a labelled scroll region; 44 px targets. The server
// checks the sum again and raises a change request on a frozen version.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const rowId = (k, pre) => { const m = /^(splits|norms)\.(\d+)\.(\w+)$/.exec(k); if (!m) return k === 'reason' ? `${pre}-reason` : `${pre}-add`; return { wbsId: `split-wbs-${m[2]}`, locationId: `split-loc-${m[2]}`, qty: `split-qty-${m[2]}`, type: `norm-type-${m[2]}`, description: `norm-desc-${m[2]}`, uom: `norm-uom-${m[2]}`, qtyPerUnit: `norm-qty-${m[2]}`, wastagePct: `norm-waste-${m[2]}` }[m[3]] ?? `${pre}-add`; };
export default function BoqMappingPage() {
  const t = useT('proj');
  const versionId = Number(useSearch().get('versionId')) || null;
  usePageTitle(t('map.title'));
  const q = useQuery({ queryKey: ['proj', 'boq', versionId], queryFn: () => bq.lines(versionId), enabled: Boolean(versionId), retry: false });
  const pid = q.data?.version.projectId;
  const wq = useQuery({ queryKey: ['proj', 'wbs', pid], queryFn: () => st.tree(pid), enabled: Boolean(pid), retry: false });
  const lq = useQuery({ queryKey: ['proj', 'locations', pid], queryFn: () => st.locations(pid), enabled: Boolean(pid), retry: false });
  const [sel, setSel] = useState([]); const [open, setOpen] = useState(null); const [bulk, setBulk] = useState({ wbsId: '', locationId: '' }); const [only, setOnly] = useState(false); const act = useAct('proj'); const { error, note, busy } = act;
  if (!versionId) return <section aria-labelledby="map-h" data-testid="map-none" className="hr-cls bd-pages"><PageHeader id="map-h" title={t('map.title')} subtitle={<>{t('bq.noId')} <Link to="/proj/versions">{t('bq.listTitle')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('map.title')} permission="proj.version.view" />;
  if (q.isPending || wq.isPending || lq.isPending) return <Skeleton label={t('map.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const v = q.data.version; const leaves = q.data.lines.filter((l) => l.leaf && (!only || ['UNMAPPED', 'PARTIAL'].includes(l.mapped)));
  const wbsLeaf = (wq.data?.nodes ?? []).filter((n) => n.status === 'ACTIVE' && n.children === 0); const locLeaf = (lq.data?.nodes ?? []).filter((n) => n.status === 'ACTIVE' && n.children === 0);
  const run = (fn, done, key = 'save') => act.run(key, fn, done);
  const applyBulk = async () => {
    const bad = {}; if (!sel.length) bad.lines = t('map.pickItems'); if (!bulk.wbsId) bad.wbsId = t('check.node');
    if (Object.keys(bad).length) { act.setError({ form: t('cls.fixFirst'), fields: bad }); return; }
    const node = wbsLeaf.find((n) => String(n.id) === String(bulk.wbsId));
    if (!act.ask(t('map.bulkAsk', { n: sel.length, node: `${node?.code ?? ''} ${node?.name ?? ''}`.trim() }))) return;
    if (await run(() => bq.bulkMap(versionId, { lineIds: sel, wbsId: Number(bulk.wbsId), ...(bulk.locationId ? { locationId: Number(bulk.locationId) } : {}) }), t('map.bulkDone', { n: sel.length }), 'bulk')) setSel([]);
  };
  const frozen = v.status === 'APPROVED'; const can = v.can.map || v.can.amend;
  return (
    <section aria-labelledby="map-h" data-testid="boq-mapping" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="map-h" title={t('map.title')} subtitle={<>{v.docNo} · {v.name} · {v.statusLabel}. {frozen ? t('map.frozenHelp') : t('map.help')}</>} />
      <AsOf query={q} t={t} testid="map-asof" />
      {!open && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'wbsId' ? 'map-bulk-wbs' : k === 'locationId' ? 'map-bulk-loc' : 'map-grid', k === 'wbsId' ? t('map.wbsNode') : k === 'locationId' ? t('map.location') : t('bq.items'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="map-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="map-note">{note}</p>}
      {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
      {wbsLeaf.length === 0 && <div className="mdm-banner" data-testid="map-no-wbs"><strong>{t('map.noWbsTitle')}</strong> {t('map.noWbsText')} <Link to={`/proj/wbs?projectId=${pid}`}>{t('wbs.title')}</Link></div>}
      {v.can.map && wbsLeaf.length > 0 && (
        <div className="mdm-panel no-print" data-testid="map-bulk">
          <h2>{t('map.bulk', { n: sel.length })}</h2>
          <div className="form-grid">
            <Field label={t('map.wbsNode')} name="wbsId"><select value={bulk.wbsId} onChange={(e) => setBulk((b) => ({ ...b, wbsId: e.target.value }))} id="map-bulk-wbs" data-testid="map-bulk-wbs"><option value="">—</option>{wbsLeaf.map((n) => <option key={n.id} value={n.id}>{n.code} {n.name}</option>)}</select></Field>
            <Field label={t('map.location')} name="locationId"><select value={bulk.locationId} onChange={(e) => setBulk((b) => ({ ...b, locationId: e.target.value }))} id="map-bulk-loc" data-testid="map-bulk-loc"><option value="">—</option>{locLeaf.map((n) => <option key={n.id} value={n.id}>{n.code} {n.name}</option>)}</select></Field>
          </div>
          <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'bulk'} onClick={applyBulk} data-testid="map-bulk-apply">{busy === 'bulk' ? t('cls.working') : t('wbs.apply')}</button>
        </div>
      )}
      <label className="small"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} data-testid="map-only" /> {t('bq.unmappedOnly')}</label>
      {leaves.length === 0 ? <div className="mdm-banner" data-testid="map-empty"><strong>{t('map.emptyTitle')}</strong> {t('map.emptyText')}</div> : (
        <div className="table-wrap" role="region" aria-label={t('map.title')} tabIndex={0} id="map-grid" data-testid="map-grid"><table className="data-table"><caption>{t('map.gridCaption', { doc: v.docNo, n: leaves.length })}</caption>
          <thead><tr><th scope="col" /><th scope="col">{t('bq.code')}</th><th scope="col">{t('bl.description')}</th><th scope="col" className="num">{t('bl.qty')}</th><th scope="col">{t('bq.mapping')}</th><th scope="col">{t('bq.norms')}</th><th scope="col" className="no-print">{t('wbs.actions')}</th></tr></thead>
          <tbody>{leaves.map((l) => (
            <tr key={l.id} data-testid="map-row" data-code={l.code} data-mapped={l.mapped}>
              <td>{v.can.map && <input type="checkbox" checked={sel.includes(l.id)} onChange={() => setSel((s) => (s.includes(l.id) ? s.filter((i) => i !== l.id) : [...s, l.id]))} aria-label={t('wbs.select', { code: l.code })} />}</td>
              <th scope="row">{l.code}</th><td>{l.description}</td><td className="num">{l.qty} {l.uom}</td><td><StatusBadge status={MAP_TONE[l.mapped]} label={t(`bq.map.${l.mapped}`)} />{l.splits ? ` · ${l.splits}` : ''}</td><td>{l.norms || '—'}</td>
              <td className="no-print"><button type="button" className="btn" onClick={() => { act.setError(null); setOpen({ id: l.id, what: 'splits' }); }} aria-expanded={open?.id === l.id && open?.what === 'splits'} data-testid={`map-splits-${l.code}`}>{t('map.splits')}</button><button type="button" className="btn" onClick={() => { act.setError(null); setOpen({ id: l.id, what: 'norms' }); }} aria-expanded={open?.id === l.id && open?.what === 'norms'} data-testid={`map-norms-${l.code}`}>{t('bq.norms')}</button></td>
            </tr>))}</tbody></table></div>
      )}
      {open?.what === 'splits' && <Splits key={`s-${open.id}`} lineId={open.id} frozen={frozen} can={can} wbsLeaf={wbsLeaf} locLeaf={locLeaf} versionId={versionId} act={act} done={() => { act.setError(null); setOpen(null); }} error={error} />}
      {open?.what === 'norms' && <Norms key={`n-${open.id}`} lineId={open.id} frozen={frozen} can={can} versionId={versionId} act={act} done={() => { act.setError(null); setOpen(null); }} error={error} />}
      <p className="small hr-links"><Link to={`/proj/version?id=${versionId}`}>{v.docNo}</Link> · <Link to={`/proj/boq-reports?versionId=${versionId}`}>{t('bq.reports')}</Link></p>
    </section>
  );
}
function Splits({ lineId, frozen, can, wbsLeaf, locLeaf, versionId, act, done, error }) {
  const t = useT('proj'); const q = useQuery({ queryKey: ['proj', 'boq-map', lineId], queryFn: () => bq.mapping(lineId), retry: false }); const [rows, setRows] = useState(null); const [reason, setReason] = useState('');
  if (q.isPending) return <Skeleton label={t('map.splits')} rows={2} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const cur = rows ?? d.splits.map((s) => ({ wbsId: String(s.wbsId), locationId: s.locationId ? String(s.locationId) : '', qty: s.qty }));
  const total = cur.reduce((s, r) => s + (Number(r.qty) || 0), 0); const want = Number(d.line.qty); const ok = Math.abs(total - want) < 0.0005 || cur.length === 0;
  const body = () => cur.map((r) => ({ wbsId: Number(r.wbsId), ...(r.locationId ? { locationId: Number(r.locationId) } : {}), qty: String(r.qty) }));
  const upd = (i, k, v) => setRows(cur.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const splitLabel = (k) => { const m = /^splits\.(\d+)\.(\w+)$/.exec(k); if (!m) return k === 'sum' ? t('map.splits') : k === 'reason' ? t('wbs.reason') : k; return `${t('map.split', { n: Number(m[1]) + 1 })}: ${{ wbsId: t('map.wbsNode'), locationId: t('map.location'), qty: t('bl.qty') }[m[2]] ?? m[2]}`; };
  return (
    <form className="mdm-panel" noValidate aria-label={t('map.splits')} data-testid="map-splits-form" onSubmit={async (e) => {
      e.preventDefault();
      const bad = checkSplits(cur, { qty: d.line.qty, frozen, reason }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
      const r = frozen ? await act.run('splits', () => bq.amend(versionId, { reason: reason.trim(), ops: [{ lineId, splits: body() }] }), t('map.changeSent')) : await act.run('splits', () => bq.setMapping(lineId, body()), t('map.saved')); if (r) done();
    }}>
      <h2>{t('map.splitsOf', { code: d.line.code })} · {d.line.qty} {d.line.uom}</h2>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'sum' ? 'split-sum' : rowId(k, 'split'), splitLabel(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="split-error" />
      {cur.map((r, i) => (
        <div key={i} className="form-grid">
          <Field label={t('map.wbsNode')} name={`splits.${i}.wbsId`} error={error}><select value={r.wbsId} onChange={(e) => upd(i, 'wbsId', e.target.value)} disabled={!can} id={`split-wbs-${i}`} data-testid={`split-wbs-${i}`}><option value="">—</option>{wbsLeaf.map((n) => <option key={n.id} value={n.id}>{n.code} {n.name}</option>)}</select></Field>
          <Field label={t('map.location')} name={`splits.${i}.locationId`} error={error}><select value={r.locationId} onChange={(e) => upd(i, 'locationId', e.target.value)} disabled={!can} id={`split-loc-${i}`}><option value="">—</option>{locLeaf.map((n) => <option key={n.id} value={n.id}>{n.code} {n.name}</option>)}</select></Field>
          <Field label={t('bl.qty')} name={`splits.${i}.qty`} error={error}><input inputMode="decimal" value={r.qty} onChange={(e) => upd(i, 'qty', e.target.value)} disabled={!can} id={`split-qty-${i}`} data-testid={`split-qty-${i}`} /></Field>
          {can && <button type="button" className="btn" onClick={() => setRows(cur.filter((_, j) => j !== i))}>{t('bl.removeRow')}</button>}
        </div>
      ))}
      <p className={ok ? 'muted' : 'field-error'} role="status" id="split-sum" tabIndex={-1} data-testid="split-sum">{t('map.sum', { sum: String(total), qty: d.line.qty })}</p>
      {can && <button type="button" className="btn" onClick={() => setRows([...cur, { wbsId: '', locationId: '', qty: '' }])} id="split-add" data-testid="split-add">{t('map.addSplit')}</button>}
      {frozen && can && <Field label={t('wbs.reason')} name="reason" error={error}><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} id="split-reason" data-testid="split-reason" /></Field>}
      <div className="actions"><button type="button" className="btn" onClick={done}>{t('act.close')}</button>{can && <button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'splits'} data-testid="split-save">{act.busy === 'splits' ? t('cls.working') : frozen ? t('map.raise') : t('bl.save')}</button>}</div>
    </form>
  );
}
function Norms({ lineId, frozen, can, versionId, act, done, error }) {
  const t = useT('proj'); const q = useQuery({ queryKey: ['proj', 'boq-norms', lineId], queryFn: () => bq.norms(lineId), retry: false }); const [rows, setRows] = useState(null); const [reason, setReason] = useState('');
  if (q.isPending) return <Skeleton label={t('bq.norms')} rows={2} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const cur = rows ?? d.norms.map((n) => ({ type: n.type, resourceItemId: n.resourceItemId, description: n.description, uom: n.uom, qtyPerUnit: n.qtyPerUnit, wastagePct: n.wastagePct }));
  const upd = (i, k, v) => setRows(cur.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const body = () => cur.map((r) => ({ type: r.type, ...(r.resourceItemId ? { resourceItemId: r.resourceItemId } : {}), description: r.description.trim(), uom: String(r.uom ?? '').trim(), qtyPerUnit: String(r.qtyPerUnit).trim(), wastagePct: String(r.wastagePct || '0').trim() }));
  const normLabel = (k) => { const m = /^norms\.(\d+)\.(\w+)$/.exec(k); if (!m) return k === 'reason' ? t('wbs.reason') : k; return `${t('map.norm', { n: Number(m[1]) + 1 })}: ${{ type: t('f.type'), description: t('bq.resource'), uom: t('bl.uom'), qtyPerUnit: t('bq.qtyPerUnit'), wastagePct: t('bq.wastage') }[m[2]] ?? m[2]}`; };
  return (
    <form className="mdm-panel" noValidate aria-label={t('bq.norms')} data-testid="map-norms-form" onSubmit={async (e) => {
      e.preventDefault();
      const bad = checkNorms(cur, { frozen, reason }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
      const r = frozen ? await act.run('norms', () => bq.amend(versionId, { reason: reason.trim(), ops: [{ lineId, norms: body() }] }), t('map.changeSent')) : await act.run('norms', () => bq.setNorms(lineId, body()), t('map.saved')); if (r) done();
    }}>
      <h2>{t('map.normsOf', { code: d.line.code })} · {t('map.perUnit', { uom: d.line.uom })}</h2>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [rowId(k, 'norm'), normLabel(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="norm-error" />
      {cur.map((r, i) => (
        <div key={i} className="form-grid">
          <Field label={t('f.type')} name={`norms.${i}.type`} error={error}><select value={r.type} onChange={(e) => upd(i, 'type', e.target.value)} disabled={!can} id={`norm-type-${i}`}>{NORM_TYPES.map((k) => <option key={k} value={k}>{t(`bq.norm.${k}`)}</option>)}</select></Field>
          <Field label={t('bq.resource')} name={`norms.${i}.description`} error={error}><input value={r.description} onChange={(e) => upd(i, 'description', e.target.value)} disabled={!can} id={`norm-desc-${i}`} data-testid={`norm-desc-${i}`} /></Field>
          <Field label={t('bl.uom')} name={`norms.${i}.uom`} error={error}><input value={r.uom} onChange={(e) => upd(i, 'uom', e.target.value)} disabled={!can} id={`norm-uom-${i}`} data-testid={`norm-uom-${i}`} /></Field>
          <Field label={t('bq.qtyPerUnit')} name={`norms.${i}.qtyPerUnit`} error={error}><input inputMode="decimal" value={r.qtyPerUnit} onChange={(e) => upd(i, 'qtyPerUnit', e.target.value)} disabled={!can} id={`norm-qty-${i}`} data-testid={`norm-qty-${i}`} /></Field>
          <Field label={t('bq.wastage')} name={`norms.${i}.wastagePct`} error={error}><input inputMode="decimal" value={r.wastagePct} onChange={(e) => upd(i, 'wastagePct', e.target.value)} disabled={!can} id={`norm-waste-${i}`} /></Field>
          {can && <button type="button" className="btn" onClick={() => setRows(cur.filter((_, j) => j !== i))}>{t('bl.removeRow')}</button>}
        </div>
      ))}
      {can && <div className="actions-row"><button type="button" className="btn" onClick={() => setRows([...cur, { type: 'MATERIAL', description: '', uom: '', qtyPerUnit: '', wastagePct: '' }])} id="norm-add" data-testid="norm-add">{t('bq.addNorm')}</button>{!frozen && d.line.analysisId && <button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'analysis'} onClick={async () => { if (await act.run('analysis', () => bq.normsFromAnalysis(lineId), t('map.fromAnalysisDone'))) { setRows(null); done(); } }} data-testid="norm-from-analysis">{t('bq.fromAnalysis')}</button>}</div>}
      {frozen && can && <Field label={t('wbs.reason')} name="reason" error={error}><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} id="norm-reason" data-testid="norm-reason" /></Field>}
      <div className="actions"><button type="button" className="btn" onClick={done}>{t('act.close')}</button>{can && <button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'norms'} data-testid="norm-save">{act.busy === 'norms' ? t('cls.working') : frozen ? t('map.raise') : t('bl.save')}</button>}</div>
    </form>
  );
}
