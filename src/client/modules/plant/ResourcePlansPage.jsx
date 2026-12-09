import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region } from '../site/records-parts.jsx';
import { RP_TONE, fmtDate, fmtQty, cp, pl } from './api.js';
import { ExportButton, useRunner } from './PlantParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Resource plan scenario (part 17.08, FR-04 to FR-06): actions that move resources between projects or hire them; the effect on the shortages is shown before the plan is sent; the plan is approved by the project controls manager, the project directors involved and the director, and then raises requests for the owning modules.
const monday = (iso) => { if (!iso) return ''; const d = new Date(`${iso}T00:00:00Z`); return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10); }; const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const plusDays = (n) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
function Effect({ e }) {
  const t = useT('plant'); if (!e) return null;
  return <div className="mdm-panel" data-testid="rp-effect"><h2>{t('r.effect')}</h2><dl className="kv"><div><dt>{t('r.shortageBefore')}</dt><dd data-testid="rp-before">{fmtQty(e.before.shortage)}</dd></div><div><dt>{t('r.shortageAfter')}</dt><dd data-testid="rp-after">{fmtQty(e.after.shortage)}</dd></div><div><dt>{t('r.relieved')}</dt><dd>{fmtQty(e.relieved)}</dd></div></dl>{e.warnings.length > 0 && <ul data-testid="rp-warnings">{e.warnings.map((w, i) => <li key={i} className="field-error">{w.message}</li>)}</ul>}</div>;
}
function Plan({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'rplan', id], queryFn: () => cp.plan(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'rplan-history', id, q.data?.status], queryFn: () => cp.history(id), enabled: q.isSuccess, retry: false }); const { error, setError, note, busy, run } = useRunner(); const [comment, setComment] = useState(''); usePageTitle(t('r.planTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('r.planTitle')} permission="plant.resource_plan.view" />; if (q.isPending) return <Skeleton label={t('r.planTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const why = (action, msg) => { const r = globalThis.prompt(t('why')); if (r) run(() => cp.act(x.id, action, { reason: r }), msg); }; const decide = (action) => { if (action !== 'approve' && comment.trim().length < 5) { setError({ form: t('sayWhy') }); return; } run(() => pl.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <div data-testid="rpl-object" data-status={x.status}><PageHeader id="rpl-h" title={<>{x.docNo} <StatusBadge status={RP_TONE[x.status]} label={t(`rs.${x.status}`)} /></>} meta={<><Link to="/plant/resource-plans">{t('r.plansTitle')}</Link> · {x.name} · {fmtDate(x.planDate)}</>} />
      {error?.form && <p className="field-error" role="alert" data-testid="rpl-error">{error.form}</p>}{note && <p className="mdm-banner" role="status" data-testid="rpl-note">{note}</p>}
      <div className="actions-row no-print">{can.submit && <button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy} onClick={() => run(() => cp.act(x.id, 'submit'), t('submitted'))} data-testid="rpl-submit">{t('sendForApproval')}</button>}{can.withdraw && <button type="button" className="btn" disabled={busy} onClick={() => why('withdraw', t('withdrawn'))}>{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={busy} onClick={() => why('cancel', t('r.cancelled'))}>{t('cancel')}</button>}{can.print && <ExportButton query={{}} name={`${x.docNo}.pdf`} label={t('print')} path={`/resource-plans/${x.id}/print`} testId="rpl-print" />}</div>
      {x.approve && x.taskId && <div className="mdm-panel no-print" data-testid="rpl-decide"><h2>{t('decision')}</h2><label>{t('comment')}<textarea value={comment} onChange={(ev) => setComment(ev.target.value)} rows={2} style={{ width: '100%' }} /></label><div className="actions-row"><button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy} onClick={() => decide('approve')} data-testid="rpl-approve">{t('approve')}</button><button type="button" className="btn" disabled={busy} onClick={() => decide('return')}>{t('return')}</button><button type="button" className="btn" disabled={busy} onClick={() => decide('reject')}>{t('reject')}</button></div></div>}
      <Region label={t('r.planActions')}><table className="data-table" data-testid="rpl-actions"><thead><tr><th>#</th><th>{t('r.kind')}</th><th>{t('r.resource')}</th><th className="num">{t('r.qty')}</th><th>{t('r.from')}</th><th>{t('r.to')}</th><th>{t('r.weeks')}</th></tr></thead><tbody>{x.actions.map((a, i) => <tr key={i}><td>{i + 1}</td><td>{a.kindLabel}</td><td>{a.key}</td><td className="num">{fmtQty(a.qty)}</td><td>{a.fromProject ?? '—'}</td><td>{a.toProject}</td><td>{fmtDate(a.weekFrom)} – {fmtDate(a.weekTo)}</td></tr>)}</tbody></table></Region>
      <Effect e={x.evaluation} />
      {x.requests && x.requests.length > 0 && <Region label={t('r.requests')} testid="rpl-requests"><table className="data-table"><caption>{t('r.requests')}</caption><thead><tr><th>#</th><th>{t('r.target')}</th><th>{t('r.resource')}</th><th className="num">{t('r.qty')}</th><th>{t('h.status')}</th></tr></thead><tbody>{x.requests.map((r) => <tr key={r.id}><td>{r.actionNo}</td><td>{r.targetLabel}</td><td>{r.key}</td><td className="num">{fmtQty(r.qty)}</td><td>{t(`r.rs.${r.status}`)}</td></tr>)}</tbody></table></Region>}
      {hq.data && <Region label={t('approvals')} testid="rpl-history"><table className="data-table"><caption>{t('approvals')}</caption><thead><tr><th>{t('when')}</th><th>{t('who')}</th><th>{t('event')}</th><th>{t('comment')}</th></tr></thead><tbody>{[...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, c: a.comment })), ...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, c: a.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((r, i) => <tr key={i}><td>{fmtDate(String(r.at).slice(0, 10))}</td><td>{r.who}</td><td>{r.what}</td><td>{r.c ?? ''}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}
function NewPlan() {
  const t = useT('plant'); usePageTitle(t('r.newPlan')); const oq = useQuery({ queryKey: ['plant', 'rplan-options'], queryFn: cp.options, retry: false }); const { error, run, busy } = useRunner(); const [name, setName] = useState(''); const [acts, setActs] = useState([]); const [ev, setEv] = useState(null);
  const [a, setA] = useState({ kind: 'MOVE', resourceType: 'LABOUR', key: '', qty: '', fromProjectId: '', toProjectId: '', weekFrom: monday(plusDays(14)), weekTo: monday(plusDays(28)), needsAccommodation: false }); const set = (k, v) => setA((s) => ({ ...s, [k]: v }));
  if (oq.error?.status === 403) return <NoPermission what={t('r.newPlan')} permission="plant.resource_plan.create" />; if (oq.isPending) return <Skeleton label={t('r.newPlan')} rows={4} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const keys = a.resourceType === 'LABOUR' ? o.labour : o.plant; const body = (list) => ({ name, actions: list.map((x) => ({ kind: x.kind, resourceType: x.resourceType, key: x.key, qty: Number(x.qty), fromProjectId: x.kind === 'MOVE' ? Number(x.fromProjectId) : null, toProjectId: Number(x.toProjectId), weekFrom: x.weekFrom, weekTo: x.weekTo, needsAccommodation: x.needsAccommodation })) });
  const add = () => { setActs((s) => [...s, a]); setEv(null); }; const evaluate = async () => { const d = await run(() => cp.evaluate({ actions: body(acts).actions }), null); if (d) setEv(d); };
  const kindOk = (k) => (a.resourceType === 'LABOUR' ? k !== 'HIRE_IN' : k !== 'HIRE');
  return (
    <section className="cp-report" aria-labelledby="rn-h" data-testid="plant-resource-plan-new"><PageHeader id="rn-h" title={t('r.newPlan')} subtitle={<><Link to="/plant/resource-plans">{t('r.plansTitle')}</Link> · {t('r.leadNote', { l: o.leadDays.labour, p: o.leadDays.plant })}</>} />
      {error?.form && <p className="field-error" role="alert" data-testid="rn-error">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
      <div className="mdm-panel"><Field label={t('r.name')} name="name" error={error}><input value={name} onChange={(ev2) => setName(ev2.target.value)} maxLength={120} style={{ minHeight: 'var(--erp-target-large)' }} data-testid="rn-name" /></Field></div>
      <div className="mdm-panel" data-testid="rn-action-form"><h2>{t('r.addAction')}</h2><div className="form-grid">
        <Field label={t('r.resourceType')} name="resourceType" error={error}><select value={a.resourceType} onChange={(ev2) => setA((s) => ({ ...s, resourceType: ev2.target.value, key: '', kind: ev2.target.value === 'LABOUR' ? 'MOVE' : 'HIRE_IN' }))} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-type"><option value="LABOUR">{t('r.rt.LABOUR')}</option><option value="PLANT">{t('r.rt.PLANT')}</option></select></Field>
        <Field label={t('r.kind')} name="kind" error={error}><select value={a.kind} onChange={(ev2) => set('kind', ev2.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-kind">{o.kinds.filter((k) => kindOk(k.id)).map((k) => <option key={k.id} value={k.id}>{t(`r.kd.${k.id}`)}</option>)}</select></Field>
        <Field label={t('r.resource')} name="key" error={error}><select value={a.key} onChange={(ev2) => set('key', ev2.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-key"><option value="">—</option>{keys.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></Field>
        <Field label={t('r.qty')} name="qty" error={error}><input type="number" step="any" min="0" value={a.qty} onChange={(ev2) => set('qty', ev2.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-qty" /></Field>
        {a.kind === 'MOVE' && <Field label={t('r.from')} name="fromProjectId" error={error}><select value={a.fromProjectId} onChange={(ev2) => set('fromProjectId', ev2.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-from"><option value="">—</option>{o.projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field>}
        <Field label={t('r.to')} name="toProjectId" error={error}><select value={a.toProjectId} onChange={(ev2) => set('toProjectId', ev2.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-to"><option value="">—</option>{o.projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field>
        <Field label={t('r.weekFrom')} name="weekFrom" error={error}><input type="date" value={a.weekFrom} onChange={(ev2) => set('weekFrom', monday(ev2.target.value))} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-wfrom" /></Field><Field label={t('r.weekTo')} name="weekTo" error={error}><input type="date" value={a.weekTo} onChange={(ev2) => set('weekTo', monday(ev2.target.value))} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="rn-wto" /></Field></div>
        {a.resourceType === 'LABOUR' && <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 'var(--erp-target-min)' }}><input type="checkbox" checked={a.needsAccommodation} onChange={(ev2) => set('needsAccommodation', ev2.target.checked)} style={{ minWidth: 24, minHeight: 24 }} />{t('r.accommodation')}</label>}
        <div className="actions-row"><button type="button" className="btn" style={{ minHeight: 'var(--erp-target-min)' }} disabled={busy || !a.key || !a.qty || !a.toProjectId || !a.weekFrom || !a.weekTo || (a.kind === 'MOVE' && !a.fromProjectId)} onClick={add} data-testid="rn-add">{t('r.add')}</button></div></div>
      {acts.length > 0 && <Region label={t('r.planActions')} testid="rn-actions"><table className="data-table"><thead><tr><th>#</th><th>{t('r.kind')}</th><th>{t('r.resource')}</th><th className="num">{t('r.qty')}</th><th>{t('r.to')}</th><th>{t('r.weeks')}</th><th /></tr></thead><tbody>{acts.map((x, i) => <tr key={i}><td>{i + 1}</td><td>{t(`r.kd.${x.kind}`)}</td><td>{x.key}</td><td className="num">{x.qty}</td><td>{o.projects.find((p) => String(p.id) === String(x.toProjectId))?.code}</td><td>{fmtDate(x.weekFrom)} – {fmtDate(x.weekTo)}</td><td><button type="button" className="btn" disabled={busy} onClick={() => { setActs((s) => s.filter((_, j) => j !== i)); setEv(null); }}>{t('cancel')}</button></td></tr>)}</tbody></table></Region>}
      <Effect e={ev} />
      <div className="actions-row"><button type="button" className="btn" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy || acts.length === 0} aria-busy={busy} onClick={evaluate} data-testid="rn-evaluate">{t('r.evaluate')}</button><button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy || acts.length === 0 || name.length < 3} aria-busy={busy} onClick={async () => { const d = await run(() => cp.create(body(acts)), t('r.saved')); if (d) navigateTo(`/plant/resource-plans?id=${d.id}`); }} data-testid="rn-save">{t('r.savePlan')}</button></div>
    </section>
  );
}
export default function ResourcePlansPage() {
  const t = useT('plant');
  usePageTitle(t('r.plansTitle'));
  const sp = useSearch();
  const id = Number(sp.get('id')) || null;
  const session = useSession();
  const permissions = session.data?.permissions ?? [];
  if (sp.get('new')) return <NewPlan />;
  if (id) return <section className="cp-report" aria-labelledby="rpl-h"><Plan key={id} id={id} /></section>;

  return (
    <section aria-labelledby="rl-h" data-testid="plant-resource-plans"><PageHeader id="rl-h" title={t('r.plansTitle')} subtitle={t('r.plansIntro')} />
      <div className="actions-row no-print pl-plan-links">
        {permissions.includes('plant.resource_plan.create') && <Link to="/plant/resource-plans?new=1">{t('r.newPlan')}</Link>}
        {permissions.includes('plant.capacity.view') && <>
          <Link to="/plant/capacity">{t('r.capacityTitle')}</Link>
          <Link to="/plant/shortage-surplus">{t('r.shortageTitle')}</Link>
        </>}
      </div>
      <ListReport address listCode="plant.resource_plans" endpoint="/plant/resource-plans" exportEndpoint="/ui/lists/plant.resource_plans/export" title={t('r.plansTitle')} session={session.data} rowHref={(r) => `/plant/resource-plans?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/resource-plans?id=${r.id}`)} cardFields={['docNo', 'name', 'status']} statusKey="status" dateKey="created" empty={{ title: t('r.plansEmptyTitle'), text: t('r.plansEmptyBody') }} />
    </section>
  );
}
