import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { ACTION_TONE, MEET_TONE, MTYPES, fetchProjFile, tm } from './api.js';
import { checkMeetingEdit } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, eventWords, useAct, useAddressTab, whenIST } from '../bd/cls.js';
import { Tabs, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Meeting (part 10.05, FR-04, FR-05, BR-02): one meeting with its details, attendees (people of the company and external attendees), agenda, minutes, decisions and actions. The minute-taker sends the minutes and the chair approves them: they are then
// issued and locked, every action becomes a task of its owner, and the minutes can be printed as a PDF. A correction is a revision. Owners update their own actions here, and the task follows.
// P322: the tab in the address; read in India time with Refresh; one action at a time, each saying it is working; the minutes checked before saving (a title, the date, the chair and minute-taker, each
// agenda item, decision and external attendee named, each action with its owner and due date) in a summary linked to the field, opening the tab of the first problem, the values kept (a half-filled action
// was sent to be refused with the reply run together); sending to the chair and deleting asked first with what they touch; withdrawing, cancelling and revising ask why on the page (a dismissed prompt sent
// nothing and said nothing); print and PDF saying they are working and what went wrong (a failure was silent); the issue, approvals and changes in India time; the actions a labelled region; 44 px targets.
// Who may edit, send, approve or revise stays the server's (`can`); the save is sent with the version read.
const TABS = ['minutes', 'attendees', 'actions', 'approvals'];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const norm = (m) => ({ mtype: m.type, title: m.title, meetingDate: m.meetingDate, startTime: m.startTime ?? '', location: m.location ?? '', chairUser: m.chairUser, minuteTaker: m.minuteTaker, attendees: m.attendees, agenda: m.agenda, minutes: m.minutes ?? '', decisions: m.decisions, actions: m.actions.map((a) => ({ description: a.description, ownerUser: a.ownerUser, dueDate: a.dueDate, priority: a.priority ?? 'MEDIUM' })) });
/** The control of a field the server or the page names, and the tab it is on. */
const where = (k, form) => {
  const [list, i, f] = k.split('.');
  if (list === 'attendees') return ['attendees', form.attendees[Number(i)]?.kind === 'INTERNAL' ? `att-user-${i}` : `att-name-${i}`];
  if (list === 'agenda') return ['minutes', `agenda-${i}`];
  if (list === 'decisions') return ['minutes', `decision-${i}`];
  if (list === 'actions') return ['actions', { description: `act-desc-${i}`, ownerUser: `act-owner-${i}`, dueDate: `act-due-${i}`, priority: `act-priority-${i}` }[f] ?? `act-desc-${i}`];
  return ['minutes', { title: 'mtg-e-title', mtype: 'mtg-e-type', meetingDate: 'mtg-e-date', location: 'mtg-e-location', chairUser: 'mtg-e-chair', minuteTaker: 'mtg-e-taker', minutes: 'mtg-e-minutes' }[k] ?? 'mtg-e-title'];
};
export default function MeetingPage() {
  const t = useT('proj');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['proj', 'meeting', id], queryFn: () => tm.meeting(id), enabled: Boolean(id), retry: false });
  const [tab0, setTab] = useAddressTab('minutes'); const tab = TABS.includes(tab0) ? tab0 : 'minutes';
  const [f, setF] = useState(null); const act = useAct('proj'); const { error, note, busy } = act;
  usePageTitle(q.data ? `${q.data.ref} ${q.data.title}` : t('mtg.title'));
  if (!id) return <section aria-labelledby="mtg-h" data-testid="mtg-none" className="hr-cls bd-pages"><PageHeader id="mtg-h" title={t('mtg.title')} subtitle={<>{t('bq.noId')} <Link to="/proj/meetings">{t('mtg.listTitle')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('mtg.listTitle')} permission="proj.meeting.view" />;
  if (q.isPending) return <Skeleton label={t('mtg.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const m = q.data; const c = m.can; const form = f ?? norm(m); const editing = c.edit; const dirty = f !== null;
  const set = (k, v) => setF({ ...form, [k]: v });
  const upd = (list, i, k, v) => set(list, form[list].map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const run = (fn, done, key = 'work') => act.run(key, fn, done);
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const doc = (format) => run(() => fetchProjFile(format === 'html' ? `/meetings/${id}/print` : `/meetings/${id}/document?format=pdf`, { open: format === 'html', name: `minutes-${m.docNo ?? id}.${format}`, t }), format === 'html' ? null : t('bl.downloaded'), format);
  const labelOf = (k) => {
    const [list, i, fld] = k.split('.'); const n = Number(i) + 1;
    if (list === 'attendees') return `${t('bl.attendees')} ${n}`;
    if (list === 'agenda') return `${t('mtg.agenda')} ${n}`;
    if (list === 'decisions') return `D${n}`;
    if (list === 'actions') return `${t('mtg.action')} ${n} · ${{ description: t('mtg.action'), ownerUser: t('bl.owner'), dueDate: t('bl.due'), priority: t('bl.priority') }[fld] ?? fld}`;
    return { title: t('mtg.titleField'), mtype: t('f.type'), meetingDate: t('mtg.date'), location: t('mtg.location'), chairUser: t('mtg.chair'), minuteTaker: t('mtg.minuteTaker'), minutes: t('mtg.minutesText') }[k] ?? k;
  };
  const save = async () => {
    const bad = checkMeetingEdit(form);
    if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); setTab(where(Object.keys(bad)[0], form)[0]); return; }
    const body = { ...form, title: form.title.trim(), startTime: form.startTime || null, location: form.location.trim() || null, minutes: form.minutes || null,
      attendees: form.attendees.map((a) => ({ kind: a.kind, user: a.user || null, stakeholderId: a.stakeholderId || null, name: a.name.trim(), organisation: a.organisation?.trim() || null, present: a.present !== false })),
      agenda: form.agenda.map((a) => ({ title: a.title.trim(), notes: a.notes || null })), decisions: form.decisions.map((d) => ({ text: d.text.trim() })), actions: form.actions.map((a) => ({ ...a, description: a.description.trim() })), version: m.rowVersion };
    if (await run(() => tm.updateMeeting(id, body), t('wbs.saved'), 'save')) setF(null);
  };
  const asked = { withdraw: [t('act.withdraw'), (r) => tm.meetingAct(id, 'withdraw', { reason: r }), t('bq.withdrawn')], cancel: [t('bl.cancel'), (r) => tm.meetingAct(id, 'cancel', { reason: r }), t('bq.cancelled')],
    amend: [t('mtg.revise'), async (r) => { const n = await tm.meetingAct(id, 'amend', { reason: r }); navigateTo(`/proj/meeting?id=${n.id}`, { force: true }); return n; }, t('mtg.revising')] }[act.asking];
  const summaryItems = Object.entries(error?.fields ?? {}).map(([k, msg]) => [where(k, form)[1], labelOf(k), msg]);
  const actionRun = (a, status, key) => run(() => tm.updateAction(a.id, { status }), t('mtg.actionUpdated'), key);
  return (
    <section aria-labelledby="mtg-h" data-testid="meeting" data-status={m.status} data-rev={m.revNo} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="mtg-h" title={<>{m.ref} · {m.title} <StatusBadge status={MEET_TONE[m.status]} label={m.statusLabel} /></>} subtitle={<>{m.projectCode} {m.projectName} · {t(`mtg.type.${m.type}`)} · {m.meetingDate}{m.startTime ? ` ${m.startTime}` : ''}{m.location ? ` · ${m.location}` : ''} · {t('mtg.chair')}: {m.chairUser} · {t('mtg.minuteTaker')}: {m.minuteTaker}</>} />
        <AsOf query={q} t={t} testid="mtg-asof" />
        {m.revisionReason && <p className="mdm-banner" role="status">{t('mtg.revisionOf')}: {m.revisionReason}</p>}
        {m.status === 'APPROVED' && <p className="mdm-banner" role="status" data-testid="mtg-issued">{t('mtg.issuedIst', { by: m.issuedBy, at: whenIST(m.issuedAt) })}</p>}
        {m.openRevisionId && <p className="mdm-banner" role="status"><Link to={`/proj/meeting?id=${m.openRevisionId}`}>{t('mtg.openRevision')}</Link></p>}
        <FormSummary title={error?.form ?? ''} items={summaryItems} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="mtg-error" />
        {note && <p className="mdm-banner" role="status" data-testid="mtg-note">{note}</p>}
        {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
        <div className="actions-row no-print" data-testid="mtg-actions">
          {editing && <button type="button" className="btn btn-primary" disabled={!dirty || Boolean(busy)} aria-busy={busy === 'save'} onClick={save} data-testid="mtg-save">{w('save', t('bl.save'))}</button>}
          {editing && dirty && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { act.setError(null); setF(null); }} data-testid="mtg-undo">{t('mtg.undo')}</button>}
          {c.submit && <button type="button" className="btn btn-primary" disabled={dirty || Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('mtg.submitAsk', { ref: m.ref, chair: m.chairUser, actions: m.actions.length, attendees: m.attendees.length }))) run(() => tm.meetingAct(id, 'submit'), t('mtg.sent'), 'submit'); }} data-testid="mtg-submit">{w('submit', t('mtg.submit'))}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="mtg-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="mtg-cancel">{t('bl.cancel')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('mtg.deleteAsk', { ref: m.ref, title: m.title }))) { const r = await run(() => tm.removeMeeting(id), null, 'delete'); if (r) navigateTo('/proj/meetings', { force: true }); } }} data-testid="mtg-delete">{w('delete', t('act.delete'))}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="mtg-revise">{t('mtg.revise')}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'html'} onClick={() => doc('html')} data-testid="mtg-print">{w('html', t('act.print'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'pdf'} onClick={() => doc('pdf')} data-testid="mtg-pdf">{w('pdf', t('bl.pdf'))}</button>}
        </div>
        {c.submit && dirty && <p className="muted small" data-testid="mtg-save-first">{t('mtg.saveFirst')}</p>}
        {asked && <ReasonPanel title={`${asked[0]}: ${m.ref}`} label={t('obj.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (r) => Boolean(await act.run(act.asking, () => asked[1](r), asked[2], act.setAskError))} onClose={act.stop} testid="mtg-reason" />}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('mtg.title')} />
      {tab === 'minutes' && (
        <div data-testid="mtg-minutes" role="tabpanel" aria-labelledby="ptab-minutes">
          <div className="form-grid">
            <Field label={t('mtg.titleField')} name="title" error={error}><input value={form.title} onChange={(e) => set('title', e.target.value)} disabled={!editing} maxLength={200} id="mtg-e-title" data-testid="mtg-e-title" /></Field>
            <Field label={t('f.type')} name="mtype" error={error}><select value={form.mtype} onChange={(e) => set('mtype', e.target.value)} disabled={!editing} id="mtg-e-type">{MTYPES.map((k) => <option key={k} value={k}>{t(`mtg.type.${k}`)}</option>)}</select></Field>
            <Field label={t('mtg.date')} name="meetingDate" error={error}><input type="date" value={form.meetingDate} onChange={(e) => set('meetingDate', e.target.value)} disabled={!editing} id="mtg-e-date" data-testid="mtg-e-date" /></Field>
            <Field label={t('mtg.location')} name="location" error={error}><input value={form.location} onChange={(e) => set('location', e.target.value)} disabled={!editing} maxLength={200} id="mtg-e-location" /></Field>
            {editing && <LookupField id="mtg-e-chair" label={t('mtg.chair')} lookup="proj/people" valueKey="code" value={form.chairUser} onChange={(v) => set('chairUser', v)} />}
            {editing && <LookupField id="mtg-e-taker" label={t('mtg.minuteTaker')} lookup="proj/people" valueKey="code" value={form.minuteTaker} onChange={(v) => set('minuteTaker', v)} />}
          </div>
          <h2>{t('mtg.agenda')}</h2>
          {form.agenda.length === 0 && !editing && <p className="muted">—</p>}
          {form.agenda.map((a, i) => (<div key={i} className="form-grid"><Field label={`${t('mtg.agenda')} ${i + 1}`} name={`agenda.${i}.title`} error={error}><input value={a.title} onChange={(e) => upd('agenda', i, 'title', e.target.value)} disabled={!editing} maxLength={300} id={`agenda-${i}`} data-testid={`agenda-${i}`} /></Field>{editing && <button type="button" className="btn" onClick={() => set('agenda', form.agenda.filter((_, j) => j !== i))} aria-label={`${t('bl.removeRow')}: ${t('mtg.agenda')} ${i + 1}`}>{t('bl.removeRow')}</button>}</div>))}
          {editing && <button type="button" className="btn" onClick={() => set('agenda', [...form.agenda, { title: '', notes: '' }])} data-testid="agenda-add">{t('mtg.addAgenda')}</button>}
          <Field label={t('mtg.minutesText')} name="minutes" error={error}><textarea rows={8} value={form.minutes} onChange={(e) => set('minutes', e.target.value)} disabled={!editing} maxLength={20000} id="mtg-e-minutes" data-testid="mtg-e-minutes" /></Field>
          <h2>{t('mtg.decisions')}</h2>
          {form.decisions.length === 0 && !editing && <p className="muted">—</p>}
          {form.decisions.map((d, i) => (<div key={i} className="form-grid"><Field label={`D${i + 1}`} name={`decisions.${i}.text`} error={error}><input value={d.text} onChange={(e) => upd('decisions', i, 'text', e.target.value)} disabled={!editing} maxLength={1000} id={`decision-${i}`} data-testid={`decision-${i}`} /></Field>{editing && <button type="button" className="btn" onClick={() => set('decisions', form.decisions.filter((_, j) => j !== i))} aria-label={`${t('bl.removeRow')}: D${i + 1}`}>{t('bl.removeRow')}</button>}</div>))}
          {editing && <button type="button" className="btn" onClick={() => set('decisions', [...form.decisions, { text: '' }])} data-testid="decision-add">{t('mtg.addDecision')}</button>}
        </div>
      )}
      {tab === 'attendees' && (
        <div data-testid="mtg-attendees" role="tabpanel" aria-labelledby="ptab-attendees">
          <h2>{t('bl.attendees')}</h2>
          {form.attendees.length === 0 && <p className="muted" data-testid="att-empty">{t('mtg.noAttendees')}</p>}
          {form.attendees.map((a, i) => (
            <div key={i} className="form-grid" data-testid="att-row">
              <Field label={t('f.type')} name={`attendees.${i}.kind`} error={error}><select value={a.kind} onChange={(e) => upd('attendees', i, 'kind', e.target.value)} disabled={!editing} id={`att-kind-${i}`}><option value="INTERNAL">{t('mtg.internal')}</option><option value="EXTERNAL">{t('mtg.external')}</option></select></Field>
              {a.kind === 'INTERNAL' ? (editing ? <LookupField id={`att-user-${i}`} label={t('team.person')} lookup="proj/people" valueKey="code" value={a.user ?? ''} onChange={(v) => setF({ ...form, attendees: form.attendees.map((r, j) => (j === i ? { ...r, user: v, name: v } : r)) })} /> : <p><strong>{t('team.person')}</strong>: {a.name}</p>)
                : <><Field label={t('f.name')} name={`attendees.${i}.name`} error={error}><input value={a.name} onChange={(e) => upd('attendees', i, 'name', e.target.value)} disabled={!editing} maxLength={160} id={`att-name-${i}`} data-testid={`att-name-${i}`} /></Field><Field label={t('stk.organisation')} name={`attendees.${i}.organisation`} error={error}><input value={a.organisation ?? ''} onChange={(e) => upd('attendees', i, 'organisation', e.target.value)} disabled={!editing} maxLength={200} id={`att-org-${i}`} /></Field></>}
              <label className="check"><input type="checkbox" checked={a.present !== false} onChange={(e) => upd('attendees', i, 'present', e.target.checked)} disabled={!editing} /> {t('mtg.present')}</label>
              {editing && <button type="button" className="btn" onClick={() => set('attendees', form.attendees.filter((_, j) => j !== i))} aria-label={`${t('bl.removeRow')}: ${a.name || `${t('bl.attendees')} ${i + 1}`}`}>{t('bl.removeRow')}</button>}
            </div>
          ))}
          {editing && <div className="actions-row"><button type="button" className="btn" onClick={() => set('attendees', [...form.attendees, { kind: 'INTERNAL', user: '', name: '', present: true }])} data-testid="att-add-internal">{t('mtg.addInternal')}</button><button type="button" className="btn" onClick={() => set('attendees', [...form.attendees, { kind: 'EXTERNAL', name: '', organisation: '', present: true }])} data-testid="att-add-external">{t('mtg.addExternal')}</button></div>}
          {m.distribution && <><h2>{t('mtg.distribution')}</h2><p className="small" data-testid="mtg-distribution">{t('mtg.sentTo', { n: m.distribution.internal.length })}: {m.distribution.internal.join(', ')}{m.distribution.external.length ? ` · ${t('mtg.externalSend', { n: m.distribution.external.length })}: ${m.distribution.external.map((e) => `${e.name}${e.email ? ` <${e.email}>` : ''}`).join(', ')}` : ''}</p></>}
        </div>
      )}
      {tab === 'actions' && (
        <div data-testid="mtg-actions-tab" role="tabpanel" aria-labelledby="ptab-actions">
          <h2>{t('mtg.actions')}</h2>
          {editing ? (
            <>
              {form.actions.map((a, i) => (
                <div key={i} className="form-grid" data-testid="act-row">
                  <Field label={`${t('mtg.action')} ${i + 1}`} name={`actions.${i}.description`} error={error}><input value={a.description} onChange={(e) => upd('actions', i, 'description', e.target.value)} maxLength={1000} id={`act-desc-${i}`} data-testid={`act-desc-${i}`} /></Field>
                  <LookupField id={`act-owner-${i}`} label={t('bl.owner')} lookup="proj/people" valueKey="code" value={a.ownerUser} onChange={(v) => upd('actions', i, 'ownerUser', v)} />
                  <Field label={t('bl.due')} name={`actions.${i}.dueDate`} error={error}><input type="date" value={a.dueDate} onChange={(e) => upd('actions', i, 'dueDate', e.target.value)} id={`act-due-${i}`} data-testid={`act-due-${i}`} /></Field>
                  <Field label={t('bl.priority')} name={`actions.${i}.priority`} error={error}><select value={a.priority} onChange={(e) => upd('actions', i, 'priority', e.target.value)} id={`act-priority-${i}`}>{['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((k) => <option key={k} value={k}>{t(`mtg.prio.${k}`)}</option>)}</select></Field>
                  <button type="button" className="btn" onClick={() => set('actions', form.actions.filter((_, j) => j !== i))} aria-label={`${t('bl.removeRow')}: ${t('mtg.action')} ${i + 1}`}>{t('bl.removeRow')}</button>
                </div>))}
              <button type="button" className="btn" onClick={() => set('actions', [...form.actions, { description: '', ownerUser: '', dueDate: form.meetingDate, priority: 'MEDIUM' }])} data-testid="act-add">{t('bl.addAction')}</button>
              <p className="small muted">{t('mtg.actionsHelp')}</p>
            </>
          ) : m.actions.length === 0 ? <p className="muted" data-testid="act-none">{t('mtg.noActions')}</p> : (
            <div className="table-wrap" role="region" aria-label={t('mtg.actions')} tabIndex={0} data-testid="act-table"><table className="data-table"><caption>{t('mtg.actionsCaption', { ref: m.ref, n: m.actions.length })}</caption>
              <thead><tr><th scope="col">#</th><th scope="col">{t('mtg.action')}</th><th scope="col">{t('bl.owner')}</th><th scope="col">{t('bl.due')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('mtg.task')}</th><th scope="col" className="no-print">{t('wbs.actions')}</th></tr></thead>
              <tbody>{m.actions.map((a) => (
                <tr key={a.id} data-testid="act-view" data-status={a.status}>
                  <td>{a.no}</td><th scope="row">{a.description}</th><td>{a.ownerUser}</td><td>{a.dueDate}{a.overdue ? <strong> · {t('trk.overdue')}</strong> : ''}</td><td><StatusBadge status={ACTION_TONE[a.status]} label={a.statusLabel} /></td><td>{a.taskNo ?? '—'}</td>
                  <td className="no-print">{a.mine && m.status === 'APPROVED' && ['OPEN', 'IN_PROGRESS', 'BLOCKED'].includes(a.status) && <>{a.status !== 'IN_PROGRESS' && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `start-${a.id}`} onClick={() => actionRun(a, 'IN_PROGRESS', `start-${a.id}`)} data-testid={`act-start-${a.no}`}>{w(`start-${a.id}`, t('mtg.start'))}</button>}<button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === `done-${a.id}`} onClick={() => actionRun(a, 'DONE', `done-${a.id}`)} data-testid={`act-done-${a.no}`}>{w(`done-${a.id}`, t('mtg.markDone'))}</button></>}</td>
                </tr>))}</tbody></table></div>
          )}
        </div>
      )}
      {tab === 'approvals' && <Approvals id={id} rv={m.rowVersion} />}
      <p className="small hr-links"><Link to="/proj/meetings">{t('mtg.listTitle')}</Link> · <Link to="/proj/action-tracker">{t('trk.title')}</Link></p>
    </section>
  );
}
function Approvals({ id, rv }) {
  const t = useT('proj'); const q = useQuery({ queryKey: ['proj', 'mtg-history', id, rv], queryFn: () => tm.meetingHistory(id), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.approvals')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <div data-testid="mtg-approvals" role="tabpanel" aria-labelledby="ptab-approvals"><h2>{t('tab.approvals')}</h2>
      {q.data.approvals.length === 0 ? <p className="muted">{t('obj.noApprovals')}</p> : <ul className="mdm-list">{q.data.approvals.map((a, i) => <li key={i}><span className="muted small">{whenIST(a.at)}</span> <strong>{eventWords(a.event)}</strong> · {a.actor}{a.step_code ? ` · ${a.step_code}` : ''}{a.comment ? ` · ${a.comment}` : ''}</li>)}</ul>}
      <h2>{t('mtg.revisions')}</h2><ul className="mdm-list" data-testid="mtg-revisions">{q.data.revisions.map((r) => <li key={r.id}><Link to={`/proj/meeting?id=${r.id}`}>{t('mtg.rev', { n: r.revNo })}</Link> · {r.statusLabel}{r.reason ? ` · ${r.reason}` : ''}</li>)}</ul>
      <h2>{t('obj.changes')}</h2><ul className="mdm-list" data-testid="mtg-changes">{q.data.audit.map((a, i) => <li key={i}><span className="muted small">{whenIST(a.at)}</span> {eventWords(a.action)} · {a.actor}{a.reason ? ` · ${a.reason}` : ''}</li>)}</ul>
    </div>
  );
}
