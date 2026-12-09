import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { FLEET_TONE, fmtDate, fmtRs, fl, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { usePlantAct, Decide, Why } from './plant-cls.jsx';
import { useSession } from '../core/api/index.js';
import { Summary, mineOf } from '../site/records-parts.jsx';
import { checkRecommendation } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Replacement candidates (part 17.07, FR-04): machines that are old, whose repairs are a large share of what they cost, or that are used little; a disposal recommendation is raised by the project manager and approved by the plant manager, the CFO and the director.
function Recommendation({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'disposal', id], queryFn: () => fl.disposal(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'disposal-history', id, q.data?.status], queryFn: () => fl.disposalHistory(id), enabled: q.isSuccess, retry: false }); const act = usePlantAct(); const { error, note, busy, run } = act; usePageTitle(t('t.recTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('t.recTitle')} permission="plant.disposal_rec.view" />; if (q.isPending) return <Skeleton label={t('t.recTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const kv = (k, v) => <div><dt>{t(k)}</dt><dd>{v ?? '—'}</dd></div>; const rs = (v) => (v == null ? null : fmtRs(v));
  return (
    <div data-testid="dr-object" data-status={x.status}><PageHeader id="dr-h" title={<>{x.docNo} <StatusBadge status={FLEET_TONE[x.status]} label={t(`rs.${x.status}`)} /></>} meta={<><Link to="/plant/replacement">{t('t.replacementTitle')}</Link> · <Link to={`/plant/equipment?id=${x.equipmentId}`}>{x.assetCode}</Link></>} />
      {error?.form && <p className="field-error" role="alert" data-testid="dr-error">{error.form}</p>}{note && <p className="mdm-banner" role="status" data-testid="dr-note">{note}</p>}
      <div className="actions-row no-print">{can.submit && <button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={Boolean(busy)} onClick={() => run('submit', () => fl.disposalAct(x.id, 'submit'), t('submitted'))} data-testid="dr-submit">{t('sendForApproval')}</button>}{can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')}>{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')}>{t('cancel')}</button>}{can.print && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => run('print', () => pl.exportFile({}, `${x.docNo}.pdf`, `/disposal-recs/${x.id}/print`), t('cls.fileReady'))}>{t('print')}</button>}</div>
      <Why maxLength={1000} done={{ withdraw: t('withdrawn'), cancel: t('t.cancelled') }} t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => fl.disposalAct(x.id, action, { reason })} testid="dr-why" />
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="dr" />}
      <dl className="kv" data-testid="dr-details">{kv('t.reason', x.reason)}{kv('t.flags', x.flags.map((k) => t(`t.fl.${k}`)).join(', '))}{kv('t.age', x.ageYears)}{kv('t.purchaseValue', rs(x.purchaseValue))}{kv('t.repairCost', rs(x.repairCost))}{kv('t.utilisation', x.utilisationPct == null ? null : `${x.utilisationPct}%`)}{kv('t.estValue', rs(x.estValue))}</dl>
      {hq.isError && <ErrorState error={hq.error} onRetry={hq.refetch} />}{hq.data && <div className="table-scroll" data-testid="dr-history"><table className="data-table"><caption>{t('approvals')}</caption><thead><tr><th>{t('when')}</th><th>{t('who')}</th><th>{t('event')}</th><th>{t('comment')}</th></tr></thead><tbody>{[...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, c: a.comment })), ...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, c: a.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((r, i) => <tr key={i}><td>{fmtDate(String(r.at).slice(0, 10))}</td><td>{r.who}</td><td>{r.what}</td><td>{r.c ?? ''}</td></tr>)}</tbody></table></div>}
    </div>
  );
}
export default function ReplacementPage() {
  const t = useT('plant'); usePageTitle(t('t.replacementTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const q = useQuery({ queryKey: ['plant', 'replacement'], queryFn: () => fl.replacement({}), retry: false, enabled: !id }); const rq = useQuery({ queryKey: ['plant', 'disposals'], queryFn: () => fl.disposals({ pageSize: 50 }), retry: false, enabled: !id }); const { data: session } = useSession(); const { error, setError, setNote, run, busy, note } = usePlantAct(); const [form, setForm] = useState(null); const [f, setF] = useState({ reason: '', estValue: '' });
  if (id) return <section className="pl-fleet-form" aria-labelledby="dr-h"><Recommendation key={id} id={id} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('t.replacementTitle')} permission="plant.fleet.view" />; if (q.isPending) return <Skeleton label={t('t.replacementTitle')} rows={5} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const create = async (event) => {
    event.preventDefault();
    const invalid = checkRecommendation(f);
    if (Object.keys(invalid).length) return setError(mineOf(t, invalid));
    const r = await run('create', () => fl.disposalCreate({ equipmentId: form.equipmentId, reason: f.reason, estValue: Number(f.estValue || 0) }), t('t.recSaved')); if (r) { setForm(null); setF({ reason: '', estValue: '' }); } };
  return (
    <section className="pl-fleet-form" aria-labelledby="rp-h" data-testid="plant-replacement"><PageHeader id="rp-h" title={t('t.replacementTitle')} subtitle={<>{t('t.replacementIntro', { age: d.limits.ageYears, repair: d.limits.repairRatioPct, util: d.limits.minUtilisationPct })} <Link to="/plant/fleet-tower">{t('t.towerTitle')}</Link></>} />
      {note && <p className="mdm-banner" role="status" data-testid="rp-note">{note}</p>}<div className="actions-row no-print">{session?.permissions?.includes('plant.fleet.export') && <ExportButton query={{ kind: 'candidates' }} name="replacement-candidates.csv" path="/fleet/export" testId="rp-export" />}</div>
      {d.rows.length === 0 ? <div className="mdm-panel" data-testid="rp-empty"><h2>{t('t.noCandidatesTitle')}</h2><p className="muted">{t('t.noCandidatesBody')}</p></div> : <div className="table-scroll"><table className="data-table" data-testid="rp-table"><thead><tr><th>{t('assetCode')}</th><th>{t('h.class')}</th><th className="num">{t('t.age')}</th><th className="num">{t('t.repairShare')}</th><th className="num">{t('t.utilisation')}</th><th>{t('t.flags')}</th><th /></tr></thead>
        <tbody>{d.rows.map((r) => <tr key={r.equipmentId} data-testid="rp-row"><td><Link to={`/plant/equipment?id=${r.equipmentId}`}>{r.assetCode}</Link></td><td>{r.class}</td><td className="num">{r.ageYears ?? '—'}</td><td className="num">{r.repairRatioPct == null ? '—' : `${r.repairRatioPct}%`}</td><td className="num">{r.utilisationPct == null ? '—' : `${r.utilisationPct}%`}</td><td>{r.flags.map((k) => t(`t.fl.${k}`)).join(', ')}</td><td>{r.recommendation ? <Link to={`/plant/replacement?id=${r.recommendation.id}`}>{r.recommendation.docNo}</Link> : r.can.recommend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { if (form?.equipmentId !== r.equipmentId) { setF({ reason: '', estValue: '' }); setError(null); setNote(null); setForm(r); } }} data-testid="rp-recommend">{t('t.recommend')}</button>}</td></tr>)}</tbody></table></div>}
      {form && <form noValidate onSubmit={create} className="mdm-panel" data-testid="rp-form"><h2>{t('t.recommendFor', { a: form.assetCode })}</h2><Summary t={t} error={error} testid="rp-error" fallback="rp-reason-i" fieldOf={{ reason: ['rp-reason-i', t('t.reason')], estValue: ['rp-value-i', t('t.estValue')] }} /><Field label={t('t.reason')} name="reason" error={error}><textarea value={f.reason} onChange={(ev) => setF({ ...f, reason: ev.target.value })} rows={2} maxLength={500} style={{ width: '100%' }} id="rp-reason-i" required data-testid="rp-reason" /></Field><Field label={t('t.estValue')} name="estValue" error={error}><input type="number" step="any" min="0" value={f.estValue} onChange={(ev) => setF({ ...f, estValue: ev.target.value })} style={{ minHeight: 'var(--erp-target-min)' }} id="rp-value-i" data-testid="rp-value" /></Field><div className="actions-row"><button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !f.reason} data-testid="rp-save">{t('t.saveRec')}</button><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => setForm(null)}>{t('cancel')}</button></div></form>}
      {rq.isError && rq.error?.status !== 403 && <ErrorState error={rq.error} onRetry={rq.refetch} />}{rq.data && (rq.data.data ?? []).length > 0 && <div className="table-scroll" data-testid="rp-recs"><table className="data-table"><caption>{t('t.recsTitle')}</caption><thead><tr><th>{t('t.recTitle')}</th><th>{t('assetCode')}</th><th>{t('h.status')}</th></tr></thead><tbody>{rq.data.data.map((r) => <tr key={r.id}><td><Link to={`/plant/replacement?id=${r.id}`}>{r.docNo}</Link></td><td>{r.assetCode}</td><td>{t(`rs.${r.status}`)}</td></tr>)}</tbody></table></div>}
    </section>
  );
}
