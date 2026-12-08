import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { useSession } from '../core/api/index.js';
import { CAUSES, DELAY_TONE, EVIDENCE_KINDS, RESPONSIBILITIES, fetchPlanFile, fmtDate, pl } from './api.js';
import { checkDelay } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, whenIST } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Delay Register (part 13.05, FR-01, FR-02, FR-04): the delays of the projects; one delay with its cause, responsibility, activities, evidence and time-impact analyses, sent for the approval of its
// classification (the project manager, then the commercial manager) and locked once approved; a change is a revision.
// P381: the list's filters, sort and page in the address with named phone cards; a new delay and an edit checked before sending (the project, an event of 3 to 200, both dates with the end on or after
// the start, a description up to 4000, mitigation and concurrency up to 2000) in a summary linked to each field with the values kept; one delay read in India time with Refresh, its analyses and history
// in India time; sending for approval, deleting and removing evidence asked first; withdrawing, cancelling and revising ask why on the page (a dismissed browser prompt sent nothing and said nothing);
// print saying it is working and what went wrong (it failed silently); the time-impact analysis a link; one action at a time; tables with row headers in labelled regions; 44 px targets. The
// classification, its approval chain, the delay days and the impact on completion stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const slug = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, '-');
const FIELD = { projectId: 'dl-project', title: 'dl-title', cause: 'dl-cause', responsibility: 'dl-resp', startDate: 'dl-from', endDate: 'dl-to', description: 'dl-desc', mitigation: 'dl-mitigation', concurrency: 'dl-concurrency', activityIds: 'dl-act-0' };

const ActivityPicker = ({ t, acts, value, onChange }) => (
  <fieldset className="pl-pick pl-scroll" data-testid="dl-activities"><legend>{t('dl.activities')}</legend>
    {acts.map((a, i) => <label key={a.id}><input id={`dl-act-${i}`} type="checkbox" checked={value.includes(a.id)} onChange={(e) => onChange(e.target.checked ? [...value, a.id] : value.filter((x) => x !== a.id))} data-testid="dl-act" data-code={a.code} /> {a.code} {a.name}{a.critical ? ` · ${t('f.critical')}` : ''}</label>)}
  </fieldset>
);

function DelayForm({ t, initial, projectId: fixed, onSave, saveLabel, act, testid = 'dl-form' }) {
  const [projectId, setProjectId] = useState(fixed ?? null); const [f, setF] = useState(initial); const { error, busy } = act;
  const pq = useQuery({ queryKey: ['plan', 'projects'], queryFn: pl.projects, retry: false, enabled: !fixed });
  const oq = useQuery({ queryKey: ['plan', 'delay-options', projectId], queryFn: () => pl.delayOptions(projectId), enabled: Boolean(projectId), retry: false });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const days = f.startDate && f.endDate && f.endDate >= f.startDate ? Math.round((Date.parse(f.endDate) - Date.parse(f.startDate)) / 86_400_000) + 1 : null;
  const label = { projectId: t('f.project'), title: t('dl.event'), cause: t('dl.cause'), responsibility: t('dl.responsibility'), startDate: t('h.from'), endDate: t('h.to'), description: t('dl.description'), mitigation: t('dl.mitigation'), concurrency: t('dl.concurrency'), activityIds: t('dl.activities') };
  const bad = (k) => Boolean(error?.fields?.[k]);
  const submit = (e) => {
    e.preventDefault();
    const b = checkDelay({ ...f, projectId }, { edit: Boolean(fixed) }); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    onSave({ ...(fixed ? {} : { projectId }), title: f.title.trim(), description: f.description.trim() || null, cause: f.cause, responsibility: f.responsibility, startDate: f.startDate, endDate: f.endDate, activityIds: f.activityIds, mitigation: f.mitigation.trim() || null, concurrency: f.concurrency.trim() || null });
  };
  return (
    <form className="pl-params" onSubmit={submit} data-testid={testid} aria-label={saveLabel} noValidate>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'dl-title', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dl-error" />
      {!fixed && <Field label={t('f.project')} name="projectId"><select id="dl-project" value={projectId ?? ''} aria-invalid={bad('projectId')} onChange={(e) => { setProjectId(e.target.value ? Number(e.target.value) : null); set('activityIds', []); }} data-testid="dl-project"><option value="">{t('f.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>}
      <div className="form-grid">
        <Field label={t('dl.event')} name="title"><input id="dl-title" value={f.title} aria-invalid={bad('title')} onChange={(e) => set('title', e.target.value)} maxLength={200} data-testid="dl-title" /></Field>
        <Field label={t('dl.cause')} name="cause"><select id="dl-cause" value={f.cause} onChange={(e) => set('cause', e.target.value)} data-testid="dl-cause">{CAUSES.map((k) => <option key={k} value={k}>{t(`dc.${k}`)}</option>)}</select></Field>
        <Field label={t('dl.responsibility')} name="responsibility"><select id="dl-resp" value={f.responsibility} onChange={(e) => set('responsibility', e.target.value)} data-testid="dl-resp">{RESPONSIBILITIES.map((k) => <option key={k} value={k}>{t(`dr.${k}`)}</option>)}</select></Field>
        <Field label={t('h.from')} name="startDate"><input id="dl-from" type="date" value={f.startDate} aria-invalid={bad('startDate')} onChange={(e) => set('startDate', e.target.value)} data-testid="dl-from" /></Field>
        <Field label={t('h.to')} name="endDate"><input id="dl-to" type="date" value={f.endDate} aria-invalid={bad('endDate')} min={f.startDate || undefined} onChange={(e) => set('endDate', e.target.value)} data-testid="dl-to" /></Field>
      </div>
      {days != null && <p className="muted" role="status" data-testid="dl-days">{t('dl.daysLive', { n: days })} · {t(`dl.class.${f.responsibility}`)}</p>}
      <Field label={t('dl.description')} name="description"><textarea id="dl-desc" value={f.description} aria-invalid={bad('description')} onChange={(e) => set('description', e.target.value)} maxLength={4000} rows={2} data-testid="dl-desc" /></Field>
      {oq.data && (oq.data.activities.length ? <ActivityPicker t={t} acts={oq.data.activities} value={f.activityIds} onChange={(v) => set('activityIds', v)} /> : <p className="muted">{t('dl.noSchedule')}</p>)}
      <Field label={t('dl.mitigation')} name="mitigation"><textarea id="dl-mitigation" value={f.mitigation} aria-invalid={bad('mitigation')} onChange={(e) => set('mitigation', e.target.value)} maxLength={2000} rows={2} data-testid="dl-mitigation" /></Field>
      <Field label={t('dl.concurrency')} name="concurrency"><textarea id="dl-concurrency" value={f.concurrency} aria-invalid={bad('concurrency')} onChange={(e) => set('concurrency', e.target.value)} maxLength={2000} rows={2} data-testid="dl-concurrency" /></Field>
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="dl-save">{busy === 'save' ? t('cls.working') : saveLabel}</button></div>
    </form>
  );
}

function Evidence({ t, d }) {
  const [kind, setKind] = useState('engg_rfi'); const [q, setQ] = useState(''); const [pick, setPick] = useState(''); const [note, setNote] = useState(''); const [up, setUp] = useState(0);
  const act = useAct('plan'); const { error, busy } = act;
  const cq = useQuery({ queryKey: ['plan', 'evidence-candidates', d.id, kind, q, up], queryFn: () => pl.evidenceCandidates(d.id, kind, q), enabled: d.can.evidence, retry: false });
  const add = async (e) => {
    e.preventDefault();
    if (!pick) { act.setError({ form: t('cls.fixFirst'), fields: { entityId: t('check.evidencePick') } }); return; }
    if (note.trim().length > 500) { act.setError({ form: t('cls.fixFirst'), fields: { note: t('check.text500') } }); return; }
    if (await act.run('add', () => pl.addEvidence(d.id, { entity: kind, entityId: Number(pick), note: note.trim() || null }), t('dl.linked'))) { setPick(''); setNote(''); }
  };
  return (
    <section className="mdm-panel" aria-labelledby="dl-ev-h" data-testid="dl-evidence">
      <h2 id="dl-ev-h">{t('dl.evidence', { n: d.evidence.length })}</h2>
      {d.evidence.length === 0 ? <p className="muted">{t('dl.noEvidence')}</p> : (
        <ul className="pl-list">{d.evidence.map((e) => <li key={e.id} data-testid="dl-evidence-row"><span><strong>{t(`ev.${e.entity}`)}</strong>: {e.link ? <Link to={e.link}>{e.label}</Link> : e.label}{e.note ? ` · ${e.note}` : ''}</span> {d.can.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `rm-${e.id}`} onClick={() => { if (act.ask(t('dl.unlinkAsk', { l: e.label }))) act.run(`rm-${e.id}`, () => pl.removeEvidence(d.id, e.id), t('dl.unlinked')); }} aria-label={t('dl.unlink', { l: e.label })} data-testid="dl-ev-remove">{busy === `rm-${e.id}` ? t('cls.working') : t('act.remove')}</button>}</li>)}</ul>
      )}
      {act.note && <p className="mdm-banner" role="status" data-testid="dl-ev-note">{act.note}</p>}
      {d.can.evidence && (
        <form className="no-print pl-params" onSubmit={add} aria-label={t('dl.link')} noValidate>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'note' ? 'dl-ev-note-input' : 'dl-ev-pick', k === 'note' ? t('wp.note') : t('dl.record'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dl-ev-error" />
          <div className="form-grid">
            <Field label={t('dl.kind')} name="entity"><select id="dl-ev-kind" value={kind} onChange={(e) => { setKind(e.target.value); setPick(''); }} data-testid="dl-ev-kind">{EVIDENCE_KINDS.map((k) => <option key={k} value={k}>{t(`ev.${k}`)}</option>)}</select></Field>
            <Field label={t('act.search')} name="q"><input id="dl-ev-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} data-testid="dl-ev-q" /></Field>
            <Field label={t('dl.record')} name="entityId"><select id="dl-ev-pick" value={pick} aria-invalid={Boolean(error?.fields?.entityId)} onChange={(e) => setPick(e.target.value)} data-testid="dl-ev-pick"><option value="">—</option>{(cq.data?.rows ?? []).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></Field>
            <Field label={t('wp.note')} name="note"><input id="dl-ev-note-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'add'} data-testid="dl-ev-add">{busy === 'add' ? t('cls.working') : t('dl.link')}</button></div>
        </form>
      )}
      <h3>{t('dl.files')}</h3>
      {d.can.evidence && <FileUploader entity="plan_delay" entityId={d.id} onDone={() => setUp((n) => n + 1)} />}
      <AttachmentList key={up} entity="plan_delay" entityId={d.id} canEdit={d.can.edit} />
    </section>
  );
}

function Delay({ t, id, onGone }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['plan', 'delay', id], queryFn: () => pl.delay(id), retry: false });
  const hq = useQuery({ queryKey: ['plan', 'delay-history', id], queryFn: () => pl.delayHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('plan'); const editAct = useAct('plan'); const { error, note, busy } = act; const [edit, setEdit] = useState(false); const [talk, setTalk] = useState(false);
  usePageTitle(q.data ? `${q.data.docNo} · ${t('dl.title')}` : t('dl.title'));
  if (q.error?.status === 403) return <NoPermission what={t('dl.title')} permission="plan.delay.view" />;
  if (q.isPending) return <Skeleton label={t('dl.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const can = d.can; const tia = d.tias.find((x) => x.id === d.tiaId);
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('bl.revise'), t('dl.revised')] }[act.asking];
  const askSend = async (reason) => {
    const k = act.asking; const r = await act.run(k, () => pl.delayAct(d.id, k, { reason }), asked[1], act.setAskError);
    if (r && k === 'amend' && r.id) navigateTo(`/plan/delays?id=${r.id}`);
    return Boolean(r);
  };
  const history = hq.data ? [...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, note: a.reason })), ...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, note: a.comment }))].sort((x, y) => String(x.at).localeCompare(String(y.at))) : [];
  return (
    <div data-testid="dl-object" data-status={d.status}>
      <PageHeader id="dl-h" title={<>{d.docNo} · {d.title} <StatusBadge status={DELAY_TONE[d.status]} label={t(`dst.${d.status}`)} /></>} meta={<Link to="/plan/delays">{t('dl.back')}</Link>} />
      <AsOf query={q} t={t} testid="dl-asof" />
      <dl className="kv" data-testid="dl-figures">
        <div><dt>{t('f.project')}</dt><dd>{d.projectCode} · {d.projectName}</dd></div><div><dt>{t('dl.cause')}</dt><dd data-testid="dl-cause-v">{t(`dc.${d.cause}`)}</dd></div><div><dt>{t('dl.responsibility')}</dt><dd>{t(`dr.${d.responsibility}`)} · {t(`dl.class.${d.responsibility}`)}</dd></div>
        <div><dt>{t('h.from')}</dt><dd>{fmtDate(d.startDate)}</dd></div><div><dt>{t('h.to')}</dt><dd>{fmtDate(d.endDate)}</dd></div><div><dt>{t('dl.delayDays')}</dt><dd data-testid="dl-days-v">{d.delayDays}</dd></div>
        <div><dt>{t('dl.impact')}</dt><dd data-testid="dl-impact">{d.impactDays == null ? t('dl.notAnalysed') : t('var.days', { n: d.impactDays })}</dd></div><div><dt>{t('f.schedule')}</dt><dd>{d.scheduleDocNo ?? '—'}</dd></div><div><dt>{t('bl.revision')}</dt><dd>{d.revisionNo}</dd></div>
        {d.source && <div><dt>{t('dl.source')}</dt><dd>{d.source.link ? <Link to={d.source.link}>{t(`ev.${d.source.entity}`)}</Link> : d.source.label}</dd></div>}
        <div><dt>{t('bl.preparedBy')}</dt><dd>{d.requestedBy ?? t('dl.bySystem')}</dd></div>{d.approvedAt && <div><dt>{t('bl.approvedBy')}</dt><dd>{d.approvedBy} · {whenIST(d.approvedAt)}</dd></div>}
      </dl>
      {d.description && <p>{d.description}</p>}
      <p><strong>{t('dl.activities')}:</strong> <span data-testid="dl-affected">{d.affected.map((a) => `${a.code} ${a.name}`).join('; ') || '—'}</span></p>
      {d.mitigation && <p><strong>{t('dl.mitigation')}:</strong> {d.mitigation}</p>}{d.concurrency && <p><strong>{t('dl.concurrency')}:</strong> {d.concurrency}</p>}
      {d.previous && <p className="muted" data-testid="dl-previous">{t('dl.revises', { d: d.previous.docNo })}: {t(`dr.${d.previous.responsibility}`)} · {t(`dc.${d.previous.cause}`)} · {d.previous.delayDays} · {d.previous.impactDays ?? '—'}</p>}
      {d.status === 'APPROVED' && <p className="muted" data-testid="dl-locked">{t('dl.locked')}</p>}
      <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dl-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="dl-note">{note}</p>}
      <div className="actions-row no-print">
        {can.edit && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setEdit(!edit); editAct.setError(null); }} aria-expanded={edit} data-testid="dl-edit">{t('bl.edit')}</button>}
        {can.analyse && <Link className="btn" to={`/plan/tia?delayId=${d.id}`} data-testid="dl-analyse">{t('tia.title')}</Link>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('dl.sendAsk', { no: d.docNo, n: d.evidence.length }))) act.run('submit', () => pl.delayAct(d.id, 'submit'), t('act.sent')); }} data-testid="dl-submit">{w('submit', t('act.submit'))}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="dl-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="dl-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('bl.deleteAsk')) && await act.run('delete', () => pl.removeDelay(d.id), null)) onGone(); }} data-testid="dl-delete">{w('delete', t('bl.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="dl-amend">{t('bl.revise')}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchPlanFile(`/delays/${d.id}/print`, { open: true, name: `${slug(d.docNo)}.html`, t }), null)} data-testid="dl-print">{w('print', t('act.print'))}</button>}
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="dl-discuss">{t('act.discussion')}</button>
        {d.workflowInstanceId && <Link to={`/workflow/instance?id=${d.workflowInstanceId}`}>{t('act.approval')}</Link>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${d.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="dl-reason" />}
      {talk && <div className="mdm-panel" data-testid="dl-discussion"><DiscussionTab entity="plan_delay" id={d.id} /></div>}
      {edit && (
        <div className="mdm-panel"><h2>{t('bl.edit')}</h2>
          <DelayForm t={t} projectId={d.projectId} act={editAct} saveLabel={t('act.save')} testid="dl-edit-form" initial={{ title: d.title, description: d.description ?? '', cause: d.cause, responsibility: d.responsibility, startDate: d.startDate, endDate: d.endDate, activityIds: d.affected.map((a) => a.activityId), mitigation: d.mitigation ?? '', concurrency: d.concurrency ?? '' }}
            onSave={async (b) => { if (await editAct.run('save', () => pl.updateDelay(d.id, { ...b, rowVersion: d.rowVersion }), null)) { setEdit(false); act.setNote(t('bl.saved')); qc.invalidateQueries({ queryKey: ['plan'] }); } }} />
        </div>
      )}
      <Evidence t={t} d={d} />
      <section className="mdm-panel" aria-labelledby="dl-tias-h" data-testid="dl-tias">
        <h2 id="dl-tias-h">{t('dl.analyses')}</h2>
        {d.tias.length === 0 ? <p className="muted">{t('dl.noAnalysis')}{can.analyse ? <> <Link to={`/plan/tia?delayId=${d.id}`}>{t('tia.title')}</Link></> : null}</p> : (
          <div className="table-scroll" role="region" aria-label={t('dl.analyses')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('dl.analyses')}</caption><thead><tr><th scope="col">{t('bl.when')}</th><th scope="col">{t('f.schedule')}</th><th scope="col">{t('f.dataDate')}</th><th scope="col">{t('tia.before')}</th><th scope="col">{t('tia.after')}</th><th scope="col" className="num">{t('dl.impact')}</th><th scope="col">{t('tia.fragnet')}</th></tr></thead>
            <tbody>{d.tias.map((x) => <tr key={x.id} data-testid="dl-tia-row" aria-current={x.id === d.tiaId ? 'true' : undefined}><th scope="row">{whenIST(x.analysedAt)}{x.id === d.tiaId ? ` · ${t('dl.inUse')}` : ''}</th><td>{x.scheduleRef}</td><td>{fmtDate(x.dataDate)}</td><td>{fmtDate(x.completionBefore)}</td><td>{fmtDate(x.completionAfter)}</td><td className="num">{x.impactDays} ({x.impactWorkingDays})</td><td>{(x.fragnet.activities ?? []).map((a) => `${a.code} ${a.name} (${a.duration})`).join('; ')}</td></tr>)}</tbody></table></div>
        )}
        {tia && <p className="muted">{t('tia.result', { b: fmtDate(tia.completionBefore), a: fmtDate(tia.completionAfter), n: tia.impactDays, w: tia.impactWorkingDays })}</p>}
      </section>
      {history.length > 0 && (
        <div className="table-scroll" role="region" aria-label={t('bl.history')} tabIndex={0}><table className="data-table" data-testid="dl-history"><caption>{t('bl.history')}</caption><thead><tr><th scope="col">{t('bl.when')}</th><th scope="col">{t('bl.who')}</th><th scope="col">{t('bl.what')}</th><th scope="col">{t('bl.note')}</th></tr></thead>
          <tbody>{history.map((h, i) => <tr key={i}><th scope="row">{whenIST(h.at)}</th><td>{h.who}</td><td>{h.what}</td><td>{h.note ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

export default function DelaysPage() {
  const t = useT('plan');
  usePageTitle(t('dl.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const qc = useQueryClient(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [adding, setAdding] = useState(false); const act = useAct('plan');
  if (id) return <section aria-labelledby="dl-h" data-testid="plan-delays" className="hr-cls bd-pages"><Delay key={id} t={t} id={id} onGone={() => navigateTo('/plan/delays')} /></section>;
  return (
    <section aria-labelledby="dl-h" data-testid="plan-delays" className="hr-cls bd-pages">
      <PageHeader id="dl-h" srOnly title={t('dl.title')} />
      <div className="actions-row no-print">
        {perms.includes('plan.delay.create') && <button type="button" className="btn btn-primary" onClick={() => { setAdding(!adding); act.setError(null); }} aria-expanded={adding} data-testid="dl-new">{t('dl.new')}</button>}
        <span className="hr-links"><Link to="/plan/delay-summary" data-testid="dl-to-summary">{t('ds.title')}</Link></span>
      </div>
      {adding && (
        <div className="mdm-panel"><h2>{t('dl.new')}</h2>
          <DelayForm t={t} act={act} saveLabel={t('dl.create')} initial={{ title: '', description: '', cause: 'LATE_DRAWINGS', responsibility: 'EMPLOYER', startDate: '', endDate: '', activityIds: [], mitigation: '', concurrency: '' }}
            onSave={async (b) => { const d = await act.run('save', () => pl.createDelay(b), null); if (d?.id) { qc.invalidateQueries({ queryKey: ['plan'] }); navigateTo(`/plan/delays?id=${d.id}`); } }} />
          <div className="actions"><button type="button" className="btn" onClick={() => { setAdding(false); act.setError(null); }} data-testid="dl-form-close">{t('act.close')}</button></div>
        </div>
      )}
      <ListReport listCode="plan.delays" endpoint="/plan/delays" title={t('dl.title')} session={session.data} address rowHref={(r) => `/plan/delays?id=${r.id}`} onOpen={(r) => navigateTo(`/plan/delays?id=${r.id}`)}
        cardFields={['docNo', 'title', 'project', 'responsibility', 'delayDays', 'impactDays']} statusKey="status"
        empty={{ title: t('dl.emptyTitle'), text: t('dl.emptyBody') }} />
    </section>
  );
}
