import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { NORM_TONE, fmtDate, fmtQty, st, today } from './api.js';
import { checkDecision, checkNorm } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, ReasonPanel, useAct, whenIST } from '../bd/cls.js';
import { HistoryTable, Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Productivity Norms (part 14.06, FR-01, AC-04): the planned output per man-day and per machine-hour of each activity, from the BOQ resource norms or entered; an entered norm is maker-checker (planning or project
// controls enter it, the project manager approves it) and every change is audited.
// P405: a norm checked before it is saved (the project, the activity, an output above zero, the date) in a summary linked to the field, what was typed kept when the server refuses; sending, deleting,
// approving and loading from the BOQ asked first, withdrawing and cancelling say why in a panel, each with a working label; "Read on … at …" and the history in India time with row headers; the list's
// search, sort and page in the address. Who may configure and approve stays the server's.
function NormForm({ t, editing, onSaved, onCancel }) {
  const pq = useQuery({ queryKey: ['site', 'prod-projects'], queryFn: st.prodProjects, retry: false });
  const [f, setF] = useState(editing ? { projectId: editing.projectId, activityCode: editing.activityCode, resourceType: editing.resourceType, outputPerUnit: String(editing.outputPerUnit), effectiveFrom: editing.effectiveFrom, note: editing.note ?? '' } : { projectId: '', activityCode: '', resourceType: 'LABOUR', outputPerUnit: '', effectiveFrom: today(), note: '' });
  const act = useAct('site'); const { busy, error } = act; const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const oq = useQuery({ queryKey: ['site', 'prod-options', f.projectId], queryFn: () => st.prodOptions(f.projectId), enabled: Boolean(f.projectId), retry: false });
  if (pq.isPending) return <Skeleton label={t('cnd.prn.new')} rows={3} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const save = async (e) => {
    e.preventDefault();
    const found = checkNorm(f, { editing: Boolean(editing) }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const d = await act.run('save', () => (editing ? st.updateNorm(editing.id, { outputPerUnit: Number(f.outputPerUnit), effectiveFrom: f.effectiveFrom, note: f.note.trim() || null, rowVersion: editing.rowVersion }) : st.createNorm({ projectId: Number(f.projectId), activityCode: f.activityCode, resourceType: f.resourceType, outputPerUnit: Number(f.outputPerUnit), effectiveFrom: f.effectiveFrom, note: f.note.trim() || null })), null);
    if (d) onSaved(d);
  };
  const acts = oq.data?.activities ?? []; const uom = acts.find((a) => a.code === f.activityCode)?.uom;
  const outLabel = t('cnd.prn.output', { u: uom ?? editing?.uom ?? '', p: f.resourceType === 'LABOUR' ? t('cnd.prd.manDay') : t('cnd.prd.machineHour') });
  const fieldOf = { projectId: ['norm-project', t('cnd.prg.project')], activityCode: ['norm-activity', t('cnd.prg.activity')], resourceType: ['norm-resource', t('cnd.prn.resource')], outputPerUnit: ['norm-output', outLabel], effectiveFrom: ['norm-from', t('cnd.prn.from')], note: ['norm-note', t('cnd.notes')] };
  return (
    <form className="mdm-panel st-params" onSubmit={save} aria-labelledby="norm-form-h" noValidate data-testid="norm-form"><h2 id="norm-form-h">{editing ? t('cnd.prn.edit') : t('cnd.prn.new')}</h2>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="norm-save" testid="norm-error" />
      <div className="form-grid">
        <Field label={t('cnd.prg.project')} name="projectId" error={error}><select id="norm-project" value={f.projectId} disabled={Boolean(editing)} onChange={(e) => setF((x) => ({ ...x, projectId: e.target.value, activityCode: '' }))} data-testid="norm-project"><option value="">{t('cnd.prg.chooseProject')}</option>{(pq.data ?? []).filter((p) => p.canConfigure || editing).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('cnd.prg.activity')} name="activityCode" error={error}><select id="norm-activity" value={f.activityCode} disabled={Boolean(editing)} onChange={(e) => set('activityCode', e.target.value)} data-testid="norm-activity"><option value="">—</option>{acts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name} ({a.uom})</option>)}{editing && <option value={editing.activityCode}>{editing.activityCode}</option>}</select></Field>
        <Field label={t('cnd.prn.resource')} name="resourceType" error={error}><select id="norm-resource" value={f.resourceType} disabled={Boolean(editing)} onChange={(e) => set('resourceType', e.target.value)} data-testid="norm-resource"><option value="LABOUR">{t('cnd.prn.r.LABOUR')}</option><option value="EQUIPMENT">{t('cnd.prn.r.EQUIPMENT')}</option></select></Field>
        <Field label={outLabel} name="outputPerUnit" error={error}><input id="norm-output" type="number" min="0" step="0.001" inputMode="decimal" value={f.outputPerUnit} onChange={(e) => set('outputPerUnit', e.target.value)} data-testid="norm-output" /></Field>
        <Field label={t('cnd.prn.from')} name="effectiveFrom" error={error}><input id="norm-from" type="date" value={f.effectiveFrom} onChange={(e) => set('effectiveFrom', e.target.value)} data-testid="norm-from" /></Field>
        <Field label={t('cnd.notes')} name="note" error={error}><input id="norm-note" value={f.note} maxLength={500} onChange={(e) => set('note', e.target.value)} data-testid="norm-note" /></Field>
      </div>
      <div className="actions-row st-row-actions"><button type="submit" id="norm-save" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="norm-save">{busy === 'save' ? t('cls.working') : t('act.save')}</button><button type="button" className="btn" onClick={onCancel} data-testid="norm-form-close">{t('cnd.close')}</button></div>
    </form>
  );
}

function Norm({ t, id, onGone }) {
  const q = useQuery({ queryKey: ['site', 'norm', id], queryFn: () => st.norm(id), retry: false });
  const hq = useQuery({ queryKey: ['site', 'norm-history', id], queryFn: () => st.normHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('site'); const decideAct = useAct('site'); const { busy, error, note } = act;
  const [comment, setComment] = useState(''); const [editing, setEditing] = useState(false);
  usePageTitle(q.data ? `${q.data.activityCode} · ${t('cnd.prn.title')}` : t('cnd.prn.title'));
  if (q.error?.status === 403) return <NoPermission what={t('cnd.prn.title')} permission="site.productivity.view" />;
  if (q.isPending) return <Skeleton label={t('cnd.prn.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const n = q.data; const can = n.can; const name = `${n.projectCode} · ${n.activityCode}`;
  const label = (k, text) => (busy === k ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')] }[act.asking];
  const askSend = async (reason) => { const k = act.asking; return Boolean(await act.run(k, () => st.normAct(n.id, k, { reason }), asked[1], act.setAskError)); };
  const submit = () => { if (act.ask(t('prn.sendAsk', { n: name }))) act.run('submit', () => st.normAct(n.id, 'submit'), t('act.sent')); };
  const decide = async (action) => {
    if (Object.keys(checkDecision(action, comment)).length) { decideAct.setError({ form: t('cls.fixFirst'), fields: { comment: t('dpr.sayWhy') } }); return; }
    if (action === 'approve' && !decideAct.ask(t('prn.approveAsk', { n: name }))) return;
    if (await decideAct.run(action, () => st.decide(n.taskId, action, comment.trim() || null), t(`dpr.done.${action}`))) setComment('');
  };
  if (editing) return <NormForm t={t} editing={n} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />;
  return (
    <div data-testid="norm-object" data-status={n.status}>
      <PageHeader id="norm-h" title={<>{name} · {t(`cnd.prn.r.${n.resourceType}`)} <StatusBadge status={NORM_TONE[n.status]} label={t(`cnd.prn.s.${n.status}`)} /></>} meta={<Link className="st-tab" to="/site/productivity-norms">{t('cnd.prn.back')}</Link>} />
      <AsOf query={q} t={t} testid="norm-asof" />
      <dl className="kv" data-testid="norm-figures"><div><dt>{t('cnd.prn.outputShort')}</dt><dd data-testid="norm-value">{fmtQty(n.outputPerUnit)} {n.uom ?? ''} / {n.perLabel}</dd></div><div><dt>{t('cnd.prn.from')}</dt><dd>{fmtDate(n.effectiveFrom)}</dd></div><div><dt>{t('cnd.prn.source')}</dt><dd>{n.source === 'BOQ' ? t('cnd.prn.boq') : t('cnd.prn.entered')}</dd></div><div><dt>{t('cnd.prd.workType')}</dt><dd>{n.workType.replace('UOM:', '')}</dd></div><div><dt>{t('wa.raisedBy')}</dt><dd>{n.requestedBy ?? '—'}</dd></div>{n.approvedAt && <div><dt>{t('wa.approvedBy')}</dt><dd>{n.approvedBy} · {whenIST(n.approvedAt)}</dd></div>}</dl>
      {n.note && <p className="st-pre">{n.note}</p>}{n.status === 'APPROVED' && <p className="muted" data-testid="norm-locked">{t('cnd.prn.locked')}</p>}
      <Summary t={t} error={error} fieldOf={{}} fallback="norm-actions" testid="norm-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="norm-obj-note">{note}</p>}
      <div className="actions-row no-print st-row-actions" id="norm-actions" tabIndex={-1}>
        {can.edit && <button type="button" className="btn" onClick={() => setEditing(true)} data-testid="norm-edit">{t('act.edit')}</button>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={submit} data-testid="norm-submit">{label('submit', t('act.submit'))}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="norm-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="norm-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('cnd.prn.deleteAsk')) && await act.run('delete', () => st.removeNorm(n.id), null)) onGone(); }} data-testid="norm-delete">{label('delete', t('act.delete'))}</button>}
        {n.workflowInstanceId && <Link className="st-tab" to={`/workflow/instance?id=${n.workflowInstanceId}`}>{t('act.approval')}</Link>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${name}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="norm-reason-panel" />}
      {n.taskId && (
        <section className="mdm-panel no-print st-params" aria-labelledby="norm-decide-h" data-testid="norm-decide"><h2 id="norm-decide-h">{t('dpr.decide')}</h2>
          <Summary t={t} error={decideAct.error} fieldOf={{ comment: ['norm-comment', t('mb.comment')] }} fallback="norm-comment" testid="norm-decide-error" />
          {decideAct.note && <p className="mdm-banner" role="status" data-testid="norm-decide-note">{decideAct.note}</p>}
          <Field label={t('mb.comment')} name="comment" error={decideAct.error}><input id="norm-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="norm-comment" /></Field>
          <div className="actions-row st-big">
            {['approve', 'return', 'reject'].map((a) => <button key={a} type="button" className={`btn${a === 'approve' ? ' btn-primary' : ''}`} disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === a} onClick={() => decide(a)} data-testid={`norm-${a}`}>{decideAct.busy === a ? t('cls.working') : t(`mb.${a}`)}</button>)}
          </div>
        </section>
      )}
      <HistoryTable t={t} data={hq.data} testid="norm-history" />
    </div>
  );
}

function BoqLoad({ t, projects }) {
  const [projectId, setProjectId] = useState(''); const act = useAct('site'); const { busy, error, note } = act;
  const go = async () => {
    if (!projectId) { act.setError(mineOf(t, { boqProject: 'project' })); return; }
    const p = projects.find((x) => String(x.id) === projectId);
    if (!act.ask(t('prn.boqAsk', { p: p ? p.code : projectId }))) return;
    const r = await act.run('boq', () => st.refreshBoq(Number(projectId)), null);
    if (r) act.setNote(t('cnd.prn.boqDone', { m: r.made, k: r.kept }));
  };
  return (
    <section className="mdm-panel no-print st-params" aria-labelledby="norm-boq-h" data-testid="norm-boq"><h2 id="norm-boq-h">{t('cnd.prn.fromBoq')}</h2><p className="muted">{t('cnd.prn.fromBoqHelp')}</p>
      <Summary t={t} error={error} fieldOf={{ boqProject: ['norm-boq-project', t('cnd.prg.project')] }} fallback="norm-boq-project" testid="norm-boq-error" />
      {note && <p className="mdm-banner" role="status" data-testid="norm-boq-note">{note}</p>}
      <div className="form-grid"><Field label={t('cnd.prg.project')} name="boqProject" error={error}><select id="norm-boq-project" value={projectId} onChange={(e) => setProjectId(e.target.value)} data-testid="norm-boq-project"><option value="">{t('cnd.prg.chooseProject')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field></div>
      <div className="actions-row st-row-actions"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'boq'} onClick={go} data-testid="norm-boq-go">{busy === 'boq' ? t('cls.working') : t('cnd.prn.load')}</button></div>
    </section>
  );
}

export default function ProductivityNormsPage() {
  const t = useT('site'); usePageTitle(t('cnd.prn.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const isNew = sp.get('new') === '1'; const session = useSession(); const perms = session.data?.permissions ?? []; const qc = useQueryClient();
  const configure = perms.includes('site.productivity.configure');
  const pq = useQuery({ queryKey: ['site', 'prod-projects'], queryFn: st.prodProjects, retry: false, enabled: configure });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="norm-h" data-testid="site-productivity-norms"><Norm key={id} t={t} id={id} onGone={() => navigateTo('/site/productivity-norms')} /></section>;
  if (isNew) return <section className="hr-cls bd-pages" aria-labelledby="norm-form-h" data-testid="site-productivity-norms"><PageHeader srOnly title={t('cnd.prn.new')} /><NormForm t={t} editing={null} onSaved={(d) => { qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/site/productivity-norms?id=${d.id}`); }} onCancel={() => navigateTo('/site/productivity-norms')} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="norm-h" data-testid="site-productivity-norms">
      <PageHeader id="norm-h" title={t('cnd.prn.title')} subtitle={t('cnd.prn.intro')} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('per.related')}>{configure && <Link className="btn btn-primary" to="/site/productivity-norms?new=1" data-testid="norm-new">{t('cnd.prn.new')}</Link>} <Link className="st-tab" to="/site/productivity">{t('cnd.prd.title')}</Link></nav>
      {configure && <BoqLoad t={t} projects={(pq.data ?? []).filter((p) => p.canConfigure)} />}
      <ListReport listCode="site.prod_norms" endpoint="/site/productivity/norms" exportEndpoint="/ui/lists/site.prod_norms/export" title={t('cnd.prn.title')} session={session.data} address rowHref={(r) => `/site/productivity-norms?id=${r.id}`} onOpen={(r) => navigateTo(`/site/productivity-norms?id=${r.id}`)}
        cardFields={['project', 'activity', 'resource', 'output', 'effectiveFrom']} statusKey="status" empty={{ title: t('cnd.prn.emptyTitle'), text: t('cnd.prn.emptyBody') }} />
    </section>
  );
}
