import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CONSTRAINT_TYPES, fmtDate, pl } from './api.js';
import { checkConstraint } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Constraint Log (part 13.04, FR-02, BR-02): what stops an activity, with its owner and due date. Those found by the system (an open RFI, a drawing with no IFC revision, a late predecessor, labour no crew
// covers) clear by themselves when their source is resolved, or are waived with a reason; the others are logged here and cleared by their owner.
// P379: the list's filters, sort and page in the address and the open constraint as `id=` (a reload, a shared link and Back return to the same rows and the same constraint); the phone cards name their
// fields; read in India time with Refresh; a new constraint and an edit checked before sending (the activity, a description of 3 to 500, an owner up to 60 who is a person of the company, a due date) in
// a summary linked to the field with the values kept; clearing (an optional note) and waiving (a reason of at least 5) asked on the page (a dismissed browser prompt sent nothing and said nothing);
// one action at a time with a working label; 44 px targets. What the system finds and clears, who may clear or waive, and the look-ahead's readiness stay the server's.
const TONE = { OPEN: 'IN_REVIEW', CLEARED: 'APPROVED', WAIVED: 'CANCELLED' };
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const NEW_FIELD = { projectId: 'con-project', scheduleId: 'con-schedule', activityId: 'con-activity', type: 'con-type', owner: 'con-owner', dueDate: 'con-due', description: 'con-desc' };
const EDIT_FIELD = { owner: 'con-edit-owner', dueDate: 'con-edit-due', description: 'con-edit-owner', type: 'con-edit-owner' };

function NewConstraint({ t, scheduleId: initial, onDone, onClose }) {
  const [projectId, setProjectId] = useState(null); const [scheduleId, setScheduleId] = useState(initial); const [f, setF] = useState({ activityId: '', type: 'PERMIT', description: '', owner: '', dueDate: '' });
  const act = useAct('plan'); const { error, busy } = act;
  const aq = useQuery({ queryKey: ['plan', 'activities-all', scheduleId, 'open'], queryFn: () => pl.activities(scheduleId, 'filter=open&pageSize=1000'), enabled: Boolean(scheduleId), retry: false });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('f.project'), scheduleId: t('f.schedule'), activityId: t('f.activity'), type: t('f.type'), owner: t('con.owner'), dueDate: t('con.due'), description: t('con.description') };
  const save = async (e) => {
    e.preventDefault();
    const bad = { ...(scheduleId ? {} : { scheduleId: 'schedule' }), ...checkConstraint(f) }; if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const c = await act.run('create', () => pl.createConstraint({ activityId: Number(f.activityId), type: f.type, description: f.description.trim(), owner: f.owner.trim() || null, dueDate: f.dueDate || null }), null);
    if (c && c !== true) onDone(c);
  };
  return (
    <form className="mdm-panel pl-params" onSubmit={save} data-testid="con-form" aria-label={t('con.new')} noValidate>
      <h2>{t('con.new')}</h2>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [NEW_FIELD[k] ?? 'con-activity', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="con-error" />
      <SchedulePicker projectId={projectId} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); set('activityId', ''); }} onSchedule={(v) => { setScheduleId(v); set('activityId', ''); }} testId="con" />
      <div className="form-grid">
        <Field label={t('f.activity')} name="activityId"><select id="con-activity" value={f.activityId} onChange={(e) => set('activityId', e.target.value)} required aria-invalid={Boolean(error?.fields?.activityId)} data-testid="con-activity"><option value="">—</option>{(aq.data?.rows ?? []).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
        <Field label={t('f.type')} name="type"><select id="con-type" value={f.type} onChange={(e) => set('type', e.target.value)} data-testid="con-type">{CONSTRAINT_TYPES.map((k) => <option key={k} value={k}>{t(`ct.${k}`)}</option>)}</select></Field>
        <Field label={t('con.owner')} name="owner" hint={t('con.ownerHint')}><input id="con-owner" value={f.owner} onChange={(e) => set('owner', e.target.value)} maxLength={60} autoComplete="off" aria-invalid={Boolean(error?.fields?.owner)} data-testid="con-owner" /></Field>
        <Field label={t('con.due')} name="dueDate"><input id="con-due" type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} data-testid="con-due" /></Field>
      </div>
      <Field label={t('con.description')} name="description"><textarea id="con-desc" rows={2} value={f.description} onChange={(e) => set('description', e.target.value)} required maxLength={500} aria-invalid={Boolean(error?.fields?.description)} data-testid="con-desc" /></Field>
      <div className="actions"><button type="button" className="btn" onClick={onClose} data-testid="con-form-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="con-save">{busy === 'create' ? t('cls.working') : t('act.save')}</button></div>
    </form>
  );
}

function Detail({ t, id, onClose }) {
  const q = useQuery({ queryKey: ['plan', 'constraint', id], queryFn: () => pl.constraint(id), retry: false }); const [edit, setEdit] = useState(null);
  const act = useAct('plan'); const { error, busy, note } = act;
  if (q.isPending) return null;
  if (q.isError) return <p className="field-error" role="alert" data-testid="con-detail-missing">{q.error?.message ?? t('con.missing')}</p>;
  const c = q.data;
  const saveEdit = async (e) => {
    e.preventDefault();
    const bad = checkConstraint({ ...edit, type: c.type, description: c.description, activityId: c.activityId }, { edit: true }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await act.run('edit', () => pl.updateConstraint(c.id, { owner: edit.owner.trim() || null, dueDate: edit.dueDate || null, rowVersion: c.rowVersion }), t('con.saved'))) setEdit(null);
  };
  const asked = { clear: [t('con.clear'), t('con.clearNote'), 0, t('con.cleared')], waive: [t('con.waive'), t('f.reason'), 5, t('con.waived')] }[act.asking];
  const send = async (text) => Boolean(await act.run(act.asking, () => pl.constraintAct(c.id, act.asking, act.asking === 'clear' ? { note: text || null } : { reason: text }), asked[3], act.setAskError));
  const label = { owner: t('con.owner'), dueDate: t('con.due') };
  return (
    <div className="mdm-panel" role="region" aria-label={t('con.detail')} data-testid="con-detail" data-status={c.status} aria-busy={Boolean(busy)}>
      <h2>{t(`ct.${c.type}`)} · {c.activity} {c.activityName} <StatusBadge status={TONE[c.status]} label={t(`con.st.${c.status}`)} /></h2>
      <AsOf query={q} t={t} testid="con-asof" />
      <p>{c.description}</p>
      <dl className="kv"><div><dt>{t('con.owner')}</dt><dd>{c.owner ?? '—'}</dd></div><div><dt>{t('con.due')}</dt><dd>{fmtDate(c.dueDate)}{c.overdue ? ` · ${t('la.overdue')}` : ''}</dd></div><div><dt>{t('con.found')}</dt><dd>{c.origin === 'AUTO' ? t('con.byWho.AUTO') : t('con.byWho.MANUAL')}</dd></div>
        {c.clearedOn && <div><dt>{t('con.clearedOn')}</dt><dd>{fmtDate(c.clearedOn)} · {c.clearedBy}{c.clearNote ? ` · ${c.clearNote}` : ''}</dd></div>}</dl>
      {!edit && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="con-detail-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="con-note">{note}</p>}
      <div className="actions no-print">
        {c.can.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(edit)} onClick={() => { act.setError(null); setEdit(edit ? null : { owner: c.owner ?? '', dueDate: c.dueDate ?? '' }); }} data-testid="con-edit">{t('bl.edit')}</button>}
        {c.can.clear && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => act.reason('clear')} data-testid="con-clear">{t('con.clear')}</button>}
        {c.can.waive && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('waive')} data-testid="con-waive">{t('con.waive')}</button>}
        <span className="hr-links"><Link to={`/plan/lookahead?scheduleId=${c.scheduleId ?? ''}`} data-testid="con-to-lookahead">{t('la.title')}</Link></span>
        <button type="button" className="btn" onClick={onClose} data-testid="con-close">{t('con.close')}</button>
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${c.activity}`} label={asked[1]} min={asked[2]} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={send} onClose={act.stop} testid={`con-${act.asking}-reason`} />}
      {edit && (
        <form className="pl-params" onSubmit={saveEdit} data-testid="con-edit-form" aria-label={t('bl.edit')} noValidate>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [EDIT_FIELD[k] ?? 'con-edit-owner', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="con-edit-error" />
          <div className="form-grid"><Field label={t('con.owner')} name="owner" hint={t('con.ownerHint')}><input id="con-edit-owner" value={edit.owner} onChange={(e) => setEdit({ ...edit, owner: e.target.value })} maxLength={60} autoComplete="off" data-testid="con-edit-owner" /></Field><Field label={t('con.due')} name="dueDate"><input id="con-edit-due" type="date" value={edit.dueDate} onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })} data-testid="con-edit-due" /></Field></div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setEdit(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'edit'} data-testid="con-edit-save">{busy === 'edit' ? t('cls.working') : t('act.save')}</button></div>
        </form>
      )}
    </div>
  );
}

export default function ConstraintsPage() {
  const t = useT('plan');
  usePageTitle(t('con.title'));
  const sp = useSearch(); const qc = useQueryClient(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [adding, setAdding] = useState(false); const [openId, setOpen0] = useState(Number(sp.get('id')) || null);
  const setOpenId = (v) => { setOpen0(v); writeParam('id', v ? String(v) : '', ''); };
  return (
    <section aria-labelledby="con-h" data-testid="plan-constraints" className="hr-cls bd-pages">
      <PageHeader id="con-h" srOnly title={t('con.title')} />
      <div className="actions-row no-print">
        {perms.includes('plan.constraint.manage') && <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)} aria-expanded={adding} data-testid="con-new">{t('con.new')}</button>}
        <span className="hr-links"><Link to="/plan/lookahead" data-testid="con-lookahead">{t('la.title')}</Link></span>
      </div>
      {adding && <NewConstraint t={t} scheduleId={Number(sp.get('scheduleId')) || null} onClose={() => setAdding(false)} onDone={(c) => { qc.invalidateQueries({ queryKey: ['plan'] }); setAdding(false); setOpenId(c.id); }} />}
      {openId && <Detail key={openId} t={t} id={openId} onClose={() => setOpenId(null)} />}
      <ListReport listCode="plan.constraints" endpoint="/plan/constraints" title={t('con.title')} session={session.data} address rowHref={(r) => `/plan/constraints?id=${r.id}`} onOpen={(r) => setOpenId(r.id)}
        cardFields={['activity', 'ctype', 'owner', 'dueDate', 'status']} statusKey="status"
        empty={{ title: t('con.emptyTitle'), text: t('con.emptyBody') }} />
    </section>
  );
}
