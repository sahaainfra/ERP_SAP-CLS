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
import { HIN_TONE, HIN_TYPES, PARTIES, fetchSiteFile, fmtDate, st, today } from './api.js';
import { checkClosing, checkDecision, checkHindrance } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, ReasonPanel, useAct, whenIST } from '../bd/cls.js';
import { HistoryTable, Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Hindrance Register and the hindrance with its evidence (part 14.03, FR-02, BR-01, FR-05): the register with the age of each open hindrance; one hindrance with the activities and locations it touches, the letter that
// notified it, the evidence files, the delay draft it raised and the reports that mention it; approval by the construction manager and the project manager; closing with an end date and evidence.
// P394: the form checked before it is sent (the site, a title of 3 to 200, the dates in order) in a summary linked to each field, what was typed kept when the server refuses; sending (with its
// description), deleting and approving asked first; withdraw, cancel and amend take their reason on the page (they were browser prompts); returning or rejecting says why; closing checked (the end
// date from the start to today, how it was resolved); the print and PDF say what went wrong; "Read on … at …", the approval and closing and the history in India time; the register's search,
// sort and page in the address. The approval chain, the evidence rule, the escalation and the delay draft stay the server's.
const blank = (siteId) => ({ siteId, title: '', description: '', type: 'SITE_NOT_HANDED_OVER', startDate: today(), endDate: '', responsibleParty: 'CLIENT', responsibleName: '', letterId: '', activityIds: [], locationIds: [], text: '' });
const fromRecord = (h) => ({ siteId: h.siteId, title: h.title, description: h.description ?? '', type: h.type, startDate: h.startDate, endDate: h.endDate ?? '', responsibleParty: h.responsibleParty, responsibleName: h.responsibleName ?? '', letterId: h.letterId ?? '', activityIds: (h.affected.activities ?? []).map((a) => a.id), locationIds: (h.affected.locations ?? []).map((a) => a.id), text: h.affected.text ?? '' });
const payload = (f, withSite) => ({ ...(withSite ? { siteId: f.siteId } : {}), title: f.title.trim(), description: f.description.trim() || null, type: f.type, startDate: f.startDate, endDate: f.endDate || null, responsibleParty: f.responsibleParty, responsibleName: f.responsibleName.trim() || null, letterId: f.letterId ? Number(f.letterId) : null, affected: { activityIds: f.activityIds, locationIds: f.locationIds, text: f.text.trim() || undefined } });
const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

function Form({ t, editing, onSaved, onCancel }) {
  const sitesQ = useQuery({ queryKey: ['site', 'hin-sites'], queryFn: st.hinSites, retry: false });
  const [f, setF] = useState(editing ? fromRecord(editing) : null); const act = useAct('site'); const { busy, error } = act;
  const sites = (sitesQ.data ?? []).filter((s) => s.canCreate || editing); const siteId = f?.siteId ?? (sites.length === 1 ? sites[0].id : null);
  const oq = useQuery({ queryKey: ['site', 'hin-options', siteId], queryFn: () => st.hinOptions(siteId), enabled: Boolean(siteId), retry: false });
  if (sitesQ.isPending) return <Skeleton label={t('cnd.hin.new')} rows={4} />;
  if (sitesQ.isError) return <ErrorState error={sitesQ.error} onRetry={sitesQ.refetch} />;
  const form = f ?? blank(siteId); const set = (k, v) => setF({ ...form, siteId, [k]: v }); const o = oq.data;
  const save = async (e) => {
    e.preventDefault();
    const found = checkHindrance({ ...form, siteId }, { editing: Boolean(editing) }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const h = await act.run('save', () => (editing ? st.updateHindrance(editing.id, { ...payload(form, false), rowVersion: editing.rowVersion }) : st.createHindrance(payload({ ...form, siteId }, true))), null);
    if (h) onSaved(h);
  };
  const fieldOf = { siteId: ['hin-site', t('f.site')], title: ['hin-title', t('cnd.hin.titleField')], type: ['hin-type', t('cnd.hin.type')], responsibleParty: ['hin-party', t('cnd.hin.party')], responsibleName: ['hin-party-name', t('cnd.hin.partyName')], startDate: ['hin-start', t('cnd.hin.start')], endDate: ['hin-start', t('cnd.hin.end')], letterId: ['hin-letter', t('cnd.hin.letter')], description: ['hin-desc', t('cnd.hin.description')], text: ['hin-other', t('cnd.hin.otherAffected')], affected: ['hin-other', t('cnd.hin.affected')] };
  return (
    <form className="mdm-panel st-params" onSubmit={save} aria-label={editing ? t('cnd.hin.edit') : t('cnd.hin.new')} data-testid="hin-form" noValidate>
      <h2>{editing ? t('cnd.hin.edit') : t('cnd.hin.new')}</h2>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="hin-title" testid="hin-error" />
      <div className="form-grid">
        <Field label={t('f.site')} name="siteId" error={error}><select id="hin-site" value={siteId ?? ''} disabled={Boolean(editing)} onChange={(e) => setF({ ...blank(e.target.value ? Number(e.target.value) : null), ...(f ?? {}), siteId: e.target.value ? Number(e.target.value) : null, activityIds: [], locationIds: [], letterId: '' })} data-testid="hin-site"><option value="">{t('f.chooseSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code} {s.name}</option>)}</select></Field>
        <Field label={t('cnd.hin.titleField')} name="title" error={error}><input id="hin-title" value={form.title} maxLength={200} onChange={(e) => set('title', e.target.value)} data-testid="hin-title" /></Field>
        <Field label={t('cnd.hin.type')} name="type" error={error}><select id="hin-type" value={form.type} onChange={(e) => set('type', e.target.value)} data-testid="hin-type">{HIN_TYPES.map((x) => <option key={x} value={x}>{t(`cnd.hin.t.${x}`)}</option>)}</select></Field>
        <Field label={t('cnd.hin.party')} name="responsibleParty" error={error}><select id="hin-party" value={form.responsibleParty} onChange={(e) => set('responsibleParty', e.target.value)} data-testid="hin-party">{PARTIES.map((x) => <option key={x} value={x}>{t(`cnd.hin.p.${x}`)}</option>)}</select></Field>
        <Field label={t('cnd.hin.partyName')} name="responsibleName" error={error}><input id="hin-party-name" value={form.responsibleName} maxLength={120} onChange={(e) => set('responsibleName', e.target.value)} /></Field>
        <Field label={t('cnd.hin.start')} name="startDate" error={error}><input id="hin-start" type="date" value={form.startDate} max={today()} onChange={(e) => e.target.value && set('startDate', e.target.value)} data-testid="hin-start" /></Field>
        <Field label={t('cnd.hin.letter')} name="letterId" error={error} hint={t('cnd.hin.letterHint')}><select id="hin-letter" value={form.letterId} onChange={(e) => set('letterId', e.target.value)} data-testid="hin-letter"><option value="">{t('cnd.hin.noLetter')}</option>{(o?.letters ?? []).map((l) => <option key={l.id} value={l.id}>{l.letterNo} · {l.subject}</option>)}</select></Field>
      </div>
      <Field label={t('cnd.hin.description')} name="description" error={error} hint={t('hin.descHint')}><textarea id="hin-desc" rows={3} value={form.description} maxLength={4000} onChange={(e) => set('description', e.target.value)} data-testid="hin-desc" /></Field>
      <fieldset className="st-pick"><legend>{t('cnd.hin.activities')}</legend>
        {oq.isPending && siteId && <Skeleton label={t('cnd.hin.activities')} rows={2} />}
        {o && (o.activities.length === 0 ? <p className="muted">{t('cnd.hin.noActivities')}</p> : <div className="st-checks" role="group" aria-label={t('cnd.hin.activities')}>{o.activities.map((a) => <label key={a.id}><input type="checkbox" checked={form.activityIds.includes(a.id)} onChange={() => set('activityIds', toggle(form.activityIds, a.id))} /> {a.code} {a.name}</label>)}</div>)}
      </fieldset>
      <fieldset className="st-pick"><legend>{t('cnd.hin.locations')}</legend>
        {o && (o.locations.length === 0 ? <p className="muted">{t('cnd.hin.noLocations')}</p> : <div className="st-checks" role="group" aria-label={t('cnd.hin.locations')}>{o.locations.map((a) => <label key={a.id}><input type="checkbox" checked={form.locationIds.includes(a.id)} onChange={() => set('locationIds', toggle(form.locationIds, a.id))} /> {a.code} {a.name}</label>)}</div>)}
      </fieldset>
      <Field label={t('cnd.hin.otherAffected')} name="text" error={error}><input id="hin-other" value={form.text} maxLength={500} onChange={(e) => set('text', e.target.value)} /></Field>
      <div className="actions-row st-row-actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="hin-save">{busy === 'save' ? t('cls.working') : t('act.save')}</button><button type="button" className="btn" onClick={onCancel} data-testid="hin-form-close">{t('cnd.close')}</button></div>
    </form>
  );
}

function Hindrance({ t, id, onGone }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['site', 'hindrance', id], queryFn: () => st.hindrance(id), retry: false });
  const hq = useQuery({ queryKey: ['site', 'hin-history', id], queryFn: () => st.hinHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('site'); const decideAct = useAct('site'); const { error, note, busy } = act;
  const [talk, setTalk] = useState(false); const [up, setUp] = useState(0); const [comment, setComment] = useState(''); const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false); const [cl, setCl] = useState({ endDate: today(), closureNotes: '' });
  usePageTitle(q.data ? `${q.data.docNo} · ${t('cnd.hin.title')}` : t('cnd.hin.title'));
  if (q.error?.status === 403) return <NoPermission what={t('cnd.hin.title')} permission="site.hindrance.view" />;
  if (q.isPending) return <Skeleton label={t('cnd.hin.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const h = q.data; const can = h.can; const slug = h.docNo.replace(/\W+/g, '-');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['site'] }); qc.invalidateQueries({ queryKey: ['list'] }); };
  const label = (k, text) => (busy === k ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('cnd.hin.amend'), t('dpr.amended')] }[act.asking];
  const askSend = async (reason) => {
    const k = act.asking; const r = await act.run(k, () => st.hinAct(h.id, k, { reason }), asked[1], act.setAskError);
    if (r && k === 'amend' && r.id) navigateTo(`/site/hindrances?id=${r.id}`);
    return Boolean(r);
  };
  const submit = () => {
    const found = checkHindrance(fromRecord(h), { editing: true, sending: true }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (act.ask(t('hin.sendAsk', { no: h.docNo }))) act.run('submit', () => st.hinAct(h.id, 'submit'), t('act.sent'));
  };
  const decide = async (action) => {
    if (Object.keys(checkDecision(action, comment)).length) { decideAct.setError({ form: t('cls.fixFirst'), fields: { comment: t('dpr.sayWhy') } }); return; }
    if (action === 'approve' && !decideAct.ask(t('hin.approveAsk', { no: h.docNo }))) return;
    if (await decideAct.run(action, () => st.decide(h.taskId, action, comment.trim() || null), t(`dpr.done.${action}`))) setComment('');
  };
  const close = async (e) => {
    e.preventDefault();
    const found = checkClosing({ endDate: cl.endDate, startDate: h.startDate, today: today(), notes: cl.closureNotes }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('close', () => st.hinAct(h.id, 'close', { endDate: cl.endDate, closureNotes: cl.closureNotes.trim() }), t('cnd.hin.closedNote'))) setClosing(false);
  };
  const aff = h.affected ?? {};
  if (editing) return <Form t={t} editing={h} onSaved={() => { setEditing(false); refresh(); }} onCancel={() => setEditing(false)} />;
  const fieldOf = { endDate: ['hin-close-end', t('cnd.hin.end')], closureNotes: ['hin-close-notes', t('cnd.hin.closure')], description: ['hin-edit', t('cnd.hin.description')], title: ['hin-edit', t('cnd.hin.titleField')], startDate: ['hin-edit', t('cnd.hin.start')] };
  return (
    <div data-testid="hin-object" data-status={h.status}>
      <PageHeader id="hin-h" title={<>{h.docNo} · {h.title} <StatusBadge status={HIN_TONE[h.status]} label={t(`cnd.hin.s.${h.status}`)} />{h.overdue && <> <StatusBadge status="OVERDUE" label={t('cnd.hin.overdue', { n: h.escalationLevel })} /></>}</>} meta={<><Link to="/site/hindrances">{t('cnd.hin.back')}</Link>{h.revisionNo > 1 && <> · {t('dpr.amendmentOf', { n: h.previous?.docNo ?? '' })}</>}</>} />
      <AsOf query={q} t={t} testid="hin-asof" />
      <dl className="kv" data-testid="hin-figures">
        <div><dt>{t('f.site')}</dt><dd>{h.projectCode} · {h.siteCode} {h.siteName}</dd></div><div><dt>{t('cnd.hin.type')}</dt><dd>{t(`cnd.hin.t.${h.type}`)}</dd></div>
        <div><dt>{t('cnd.hin.party')}</dt><dd>{t(`cnd.hin.p.${h.responsibleParty}`)}{h.responsibleName ? ` · ${h.responsibleName}` : ''}</dd></div>
        <div><dt>{t('cnd.hin.start')}</dt><dd>{fmtDate(h.startDate)}</dd></div><div><dt>{t('cnd.hin.end')}</dt><dd>{h.endDate ? fmtDate(h.endDate) : t('cnd.hin.stillOpen')}</dd></div><div><dt>{t('cnd.hin.days')}</dt><dd data-testid="hin-days">{h.ageDays}</dd></div>
        <div><dt>{t('wa.raisedBy')}</dt><dd>{h.requestedBy ?? '—'}</dd></div>{h.approvedAt && <div><dt>{t('wa.approvedBy')}</dt><dd>{h.approvedBy} · {whenIST(h.approvedAt)}</dd></div>}
        {h.closedAt && <div><dt>{t('cnd.hin.closedBy')}</dt><dd>{h.closedBy} · {whenIST(h.closedAt)}</dd></div>}
      </dl>
      {h.description && <p>{h.description}</p>}
      {h.closureNotes && <p data-testid="hin-closure"><strong>{t('cnd.hin.closure')}:</strong> {h.closureNotes}</p>}
      {h.status === 'APPROVED' && <p className="muted" data-testid="hin-locked">{t('cnd.hin.locked')}</p>}
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="hin-actions" testid="hin-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="hin-obj-note">{note}</p>}
      <div className="actions-row no-print st-row-actions" id="hin-actions" tabIndex={-1}>
        {can.edit && <button type="button" className="btn" id="hin-edit" onClick={() => setEditing(true)} data-testid="hin-edit">{t('act.edit')}</button>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={submit} data-testid="hin-submit">{label('submit', t('act.submit'))}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="hin-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="hin-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('cnd.hin.deleteAsk')) && await act.run('delete', () => st.removeHindrance(h.id), null)) onGone(); }} data-testid="hin-delete">{label('delete', t('act.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="hin-amend">{t('cnd.hin.amend')}</button>}
        {can.close && <button type="button" className="btn btn-primary" onClick={() => setClosing(!closing)} aria-expanded={closing} data-testid="hin-close-open">{t('cnd.hin.close')}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchSiteFile(`/hindrances/${h.id}/print`, { open: true, name: `${slug}.html`, t }), null)} data-testid="hin-print">{label('print', t('act.print'))}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'pdf'} onClick={() => act.run('pdf', () => fetchSiteFile(`/hindrances/${h.id}/pdf`, { name: `${slug}.pdf`, t }), t('dpr.downloaded'))} data-testid="hin-pdf">{label('pdf', t('hindrances.pdf'))}</button>}
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="hin-discuss">{t('act.discussion')}</button>
        {h.workflowInstanceId && <Link to={`/workflow/instance?id=${h.workflowInstanceId}`}>{t('act.approval')}</Link>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${h.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="hin-reason-panel" />}
      {closing && can.close && (
        <form className="mdm-panel no-print st-params" data-testid="hin-close-form" onSubmit={close} aria-labelledby="hin-close-h" noValidate>
          <h2 id="hin-close-h">{t('cnd.hin.close')}</h2><p className="muted">{t('cnd.hin.closeHelp')}</p>
          <div className="form-grid"><Field label={t('cnd.hin.end')} name="endDate" error={error}><input id="hin-close-end" type="date" value={cl.endDate} min={h.startDate} max={today()} onChange={(e) => setCl({ ...cl, endDate: e.target.value })} data-testid="hin-close-end" /></Field>
            <Field label={t('cnd.hin.closure')} name="closureNotes" error={error}><input id="hin-close-notes" value={cl.closureNotes} maxLength={2000} onChange={(e) => setCl({ ...cl, closureNotes: e.target.value })} data-testid="hin-close-notes" /></Field></div>
          <p>{t('cnd.hin.evidenceNow', { n: h.evidence.files })}{h.evidence.letter ? ` · ${h.evidence.letter.letterNo}` : ''}</p>
          <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'close'} data-testid="hin-close-go">{label('close', t('cnd.hin.close'))}</button>
        </form>
      )}
      {h.taskId && (
        <section className="mdm-panel no-print st-params" aria-labelledby="hin-decide-h" data-testid="hin-decide"><h2 id="hin-decide-h">{t('dpr.decide')}</h2>
          <Summary t={t} error={decideAct.error} fieldOf={{ comment: ['hin-comment', t('mb.comment')] }} fallback="hin-comment" testid="hin-decide-error" />
          {decideAct.note && <p className="mdm-banner" role="status" data-testid="hin-decide-note">{decideAct.note}</p>}
          <Field label={t('mb.comment')} name="comment" error={decideAct.error}><input id="hin-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="hin-comment" /></Field>
          <div className="actions-row st-big">
            {['approve', 'return', 'reject'].map((a) => <button key={a} type="button" className={`btn${a === 'approve' ? ' btn-primary' : ''}`} disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === a} onClick={() => decide(a)} data-testid={`hin-${a}`}>{decideAct.busy === a ? t('cls.working') : t(`mb.${a}`)}</button>)}
          </div>
        </section>
      )}
      {talk && <div className="mdm-panel"><DiscussionTab entity="site_hindrance" id={h.id} /></div>}
      <section className="mdm-panel" aria-labelledby="hin-aff-h" data-testid="hin-affected"><h2 id="hin-aff-h">{t('cnd.hin.affected')}</h2>
        {(aff.activities ?? []).length === 0 && (aff.locations ?? []).length === 0 && !aff.text ? <p className="muted">{t('cnd.hin.noneAffected')}</p> : <ul>{(aff.activities ?? []).map((a) => <li key={`a${a.id}`}>{t('cnd.hin.activity')}: {a.code} {a.name}</li>)}{(aff.locations ?? []).map((a) => <li key={`l${a.id}`}>{t('cnd.hin.location')}: {a.code} {a.name}</li>)}{aff.text && <li>{aff.text}</li>}</ul>}
      </section>
      <section className="mdm-panel" aria-labelledby="hin-ev-h" data-testid="hin-evidence"><h2 id="hin-ev-h">{t('cnd.hin.evidence')}</h2>
        <p data-testid="hin-letter-line">{t('cnd.hin.notifiedBy')}: {h.evidence.letter ? <Link to={`/engg/letters?id=${h.evidence.letter.id}`}>{h.evidence.letter.letterNo} {h.evidence.letter.subject}</Link> : <span className="muted">{t('cnd.hin.noLetter')}</span>}</p>
        <p>{t('cnd.hin.evidenceNow', { n: h.evidence.files })}</p>
        {['DRAFT', 'RETURNED', 'SUBMITTED', 'APPROVED'].includes(h.status) && (can.edit || can.close) && <FileUploader entity="site_hindrance" entityId={h.id} onDone={() => { setUp((n) => n + 1); refresh(); }} />}
        <AttachmentList key={up} entity="site_hindrance" entityId={h.id} canEdit={can.edit || can.close} />
      </section>
      <section className="mdm-panel" aria-labelledby="hin-links-h" data-testid="hin-links"><h2 id="hin-links-h">{t('cnd.hin.linked')}</h2>
        <ul>
          <li>{t('cnd.hin.delay')}: {h.delay ? <Link to={`/plan/delays?id=${h.delay.id}`}>{h.delay.docNo} · {h.delay.status} · {h.delay.days} {t('cnd.hin.daysShort')}</Link> : <span className="muted">{t('cnd.hin.noDelay')}</span>}</li>
          <li>{t('cnd.hin.reports')}: {h.dprs.length === 0 ? <span className="muted">{t('cnd.hin.noReports')}</span> : h.dprs.map((d) => <span key={d.id}><Link to={`/site/dprs?id=${d.id}`}>{d.docNo}</Link> ({fmtDate(d.date)}) </span>)}</li>
          {h.revisions.length > 0 && <li>{t('cnd.hin.revisions')}: {h.revisions.map((r) => <span key={r.id}><Link to={`/site/hindrances?id=${r.id}`}>{r.docNo}</Link> ({r.status}) </span>)}</li>}
        </ul>
      </section>
      <HistoryTable t={t} data={hq.data} testid="hin-history" />
    </div>
  );
}

export default function HindrancesPage() {
  const t = useT('site'); usePageTitle(t('cnd.hin.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const isNew = sp.get('new') === '1'; const session = useSession(); const perms = session.data?.permissions ?? []; const qc = useQueryClient();
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="hin-h" data-testid="site-hindrances"><Hindrance key={id} t={t} id={id} onGone={() => navigateTo('/site/hindrances')} /></section>;
  if (isNew) return <section className="hr-cls bd-pages" aria-labelledby="hin-new-h" data-testid="site-hindrances"><PageHeader id="hin-new-h" srOnly title={t('cnd.hin.new')} /><Form t={t} editing={null} onSaved={(h) => { qc.invalidateQueries({ queryKey: ['site'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/site/hindrances?id=${h.id}`); }} onCancel={() => navigateTo('/site/hindrances')} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="hin-h" data-testid="site-hindrances">
      <PageHeader id="hin-h" srOnly title={t('cnd.hin.title')} />
      <div className="actions-row no-print st-row-actions">{perms.includes('site.hindrance.create') && <Link className="btn btn-primary" to="/site/hindrances?new=1" data-testid="hin-new">{t('cnd.hin.new')}</Link>} <Link to="/site/weather">{t('cnd.wx.title')}</Link> <Link to="/site/diary">{t('cnd.diary.title')}</Link></div>
      <ListReport listCode="site.hindrances" endpoint="/site/hindrances" title={t('cnd.hin.title')} session={session.data} address rowHref={(r) => `/site/hindrances?id=${r.id}`} onOpen={(r) => navigateTo(`/site/hindrances?id=${r.id}`)}
        cardFields={['docNo', 'title', 'site', 'startDate', 'ageDays']} statusKey="status"
        empty={{ title: t('cnd.hin.emptyTitle'), text: t('cnd.hin.emptyBody') }} />
    </section>
  );
}
