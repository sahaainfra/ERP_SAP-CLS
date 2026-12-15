import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { REQ_STATUS, recruit, rupees } from './api.js';
import PrejoiningForm from './PrejoiningForm.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, shownTab, useAddressTab } from './hrAddress.js';
import './hr-pages.css';

// Candidate (HR, part 07.02): one candidate. Header: name, stage, requisition, source, days in the stage, what they ask; actions for the stage: reject (with a reason), make an offer, join. Tabs: Details · Interviews
// (schedule, the panel's feedback with scores and recommendation, the result) · Offer (the offers and their answer) · Pre-joining (background verification, medical fitness, the details of the candidate, whose
// sensitive part is masked) · Joining (the checklist after joining and the employee record) · Documents (the resume and joining documents) · Timeline · Discussion. A panel member sees the basic data and gives feedback; pay is not shown to them.
// P184: the tab is in the address (`tab=`; a tab the person may not see opens the first); the time the candidate was read is said; an action shows that it is working and cannot be pressed twice;
// a reason under five characters is said on the page before anything is sent; cancelling an interview asks for its reason on the page instead of a browser prompt; 44 px targets.
const TABS = [['details', 'people.details'], ['interviews', 'people.interviews'], ['offer', 'people.offer'], ['prejoining', 'people.preJoining'], ['joining', 'offerBuilder.f.joining'], ['documents', 'newEmployee.documents'], ['timeline', 'policyEditor.tab.timeline'], ['discussion', 'policyEditor.tab.discussion']];
export default function CandidatePage() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['hr', 'candidate', id], queryFn: () => recruit.candidate(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? q.data.name : t('candidate.candidate'));
  const [tab0, setTab] = useAddressTab('details');
  if (!id) return <ErrorState title={t('candidate.noCandidateChosen')} error={{ message: translate('hr', 'people.openACandidateFromTheCandidate') }} />;
  if (q.error?.status === 403) return <NoPermission what="candidates" permission="hr.candidate.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('candidate.loadingTheCandidate')} rows={6} />;
  const c = q.data;
  const hr = c.accessLevel === 'full';
  const tabs = TABS.filter(([k]) => hr || ['details', 'interviews', 'timeline', 'discussion'].includes(k));
  const tab = shownTab(tab0, tabs);
  return (
    <section aria-labelledby="cd-title" data-testid="candidate-page" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/hr/recruitment"><Truncate text={t('candidate.candidatePipeline')} /></Link></p>
      <header className="op-header">
        <PageHeader id="cd-title" title={c.name} status={<StatusBadge status={c.stage === 'REJECTED' ? 'REJECTED' : c.stage === 'JOINED' ? 'COMPLETED' : 'ACTIVE'} label={c.stageLabel} />} />
        <dl className="op-figures">
          <div><dt>{t('candidate.requisition')}</dt><dd>{c.requisition} · {c.designation}</dd></div><div><dt>{t('candidate.department')}</dt><dd>{c.department}</dd></div><div><dt>{t('candidate.source')}</dt><dd>{c.sourceLabel}{c.sourceDetail ? `: ${c.sourceDetail}` : ''}</dd></div>
          <div><dt>{t('candidate.inThisStage')}</dt><dd>{t('candidate.dayS', { daysInStage: c.daysInStage ?? '' })}</dd></div>{c.expectedCtc && <div><dt>{t('candidate.expectsHas')}</dt><dd>{rupees(c.expectedCtc)} / {rupees(c.currentCtc)}</dd></div>}{c.noticeDays != null && <div><dt>{t('candidate.notice')}</dt><dd>{t('candidate.days', { noticeDays: c.noticeDays ?? '' })}</dd></div>}
        </dl>
        <p className="muted small hr-asof" data-testid="cd-asof">{t('candidate.readAt', readAt(q.dataUpdatedAt))}</p>
        {hr && <Actions c={c} />}
      </header>
      <div role="tablist" aria-label={t('candidate.candidateSections')} className="op-tabs">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" id={`cd-tab-${k}`} aria-selected={tab === k} aria-controls={`cd-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`cd-tab-${k}`}><Truncate text={translate('hr', l)} /></button>)}</div>
      <div role="tabpanel" id={`cd-panel-${tab}`} aria-labelledby={`cd-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'details' && <dl className="kv-list" data-testid="cd-details">{[[translate('hr', 'people.mobile'), c.mobile], [translate('hr', 'candidatePipeline.eMail'), c.email], [translate('hr', 'requisition.requisition'), c.requisition], [translate('hr', 'people.rejectedBecause'), c.rejectReason], [translate('hr', 'people.personalDataKeptUntil'), c.retentionUntil ? formatDate(c.retentionUntil) : null], [translate('hr', 'people.removed'), c.anonymised ? translate('hr', 'people.thePersonalDataWasRemovedAfter') : null]].filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x || '—'}</dd></div>)}</dl>}
        {tab === 'interviews' && <Interviews c={c} />}
        {tab === 'offer' && <OfferTab c={c} />}
        {tab === 'prejoining' && <Prejoining c={c} />}
        {tab === 'joining' && <Joining c={c} />}
        {tab === 'documents' && <div><AttachmentList entity="hr_candidate" entityId={c.id} canEdit={c.canEdit} />{c.canEdit && <FileUploader entity="hr_candidate" entityId={c.id} />}</div>}
        {tab === 'timeline' && <TimelineTab entity="hr_candidate" id={c.id} />}
        {tab === 'discussion' && <DiscussionTab entity="hr_candidate" id={c.id} />}
      </div>
    </section>
  );
}

function useRun() {
  const qc = useQueryClient();
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  // `once`: an action that must not be sent twice (join, reject, cancel an interview) waits for the one in flight; independent saves (the pre-joining checks) are never dropped
  const run = async (fn, done, { once = false } = {}) => {
    if (once && busy) return null;
    setError(null); setNote(null); setBusy(true);
    try { const out = await fn(); if (done) setNote(typeof done === 'function' ? done(out) : done); qc.invalidateQueries({ queryKey: ['hr'] }); return out; } catch (e) { setError(errorInfo(e)); return null; } finally { setBusy(false); }
  };
  /** A reason of at least five characters, said on the page before anything is sent. */
  const needReason = (text, name = 'reason') => { if ((text ?? '').trim().length >= 5) return true; setNote(null); setError({ form: translate('hr', 'candidate.reasonTooShort'), fields: { [name]: translate('hr', 'candidate.reasonTooShort') } }); return false; };
  return { run, error, note, busy, needReason };
}

function Actions({ c }) {
  const t = useT('hr');
  const { run, error, note, busy, needReason } = useRun();
  const [rej, setRej] = useState(null);
  return (
    <div data-testid="cd-actions">
      <div className="actions-row">
        {c.stage === 'SELECTED' && c.canEdit && <button type="button" className="btn btn-primary" onClick={() => navigateTo(`/hr/offers/offer?candidateId=${c.id}`)} data-testid="cd-make-offer"><Truncate text={t('candidate.makeAnOffer')} /></button>}
        {c.stage === 'ACCEPTED' && c.canEdit && <button type="button" className="btn btn-primary" onClick={() => run(() => recruit.join(c.id), (o) => t('candidate.noteJoined', { code: o.employee.code, n: o.tasks.length }), { once: true })} disabled={busy} aria-busy={busy} data-testid="cd-join"><Truncate text={busy ? t('candidate.working') : t('candidate.convertToEmployee')} /></button>}
        {c.employeeId && <Link to={`/hr/employees/employee?id=${c.employeeId}`}><Truncate text={t('candidate.employeeRecord')} /></Link>}
        {!['JOINED', 'REJECTED'].includes(c.stage) && c.canEdit && <button type="button" className="btn" onClick={() => setRej('')} data-testid="cd-reject"><Truncate text={t('candidate.reject')} /></button>}
      </div>
      {rej !== null && <form className="mdm-panel hr-reason" noValidate data-testid="cd-reject-form" onSubmit={(e) => { e.preventDefault(); if (needReason(rej)) run(() => recruit.stage(c.id, { stage: 'REJECTED', reason: rej.trim(), version: c.rowVersion }), t('candidate.noteRejected'), { once: true }).then((o) => o && setRej(null)); }}><Field label={t('candidate.whyRequired')} name="reason" error={error}><textarea rows="2" required minLength={5} value={rej} onChange={(e) => setRej(e.target.value)} data-testid="cd-reject-reason" /></Field><ActionBar><button type="button" className="btn" onClick={() => setRej(null)}><Truncate text={t('candidate.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cd-reject-go"><Truncate text={t('candidate.reject')} /></button></ActionBar></form>}
      {note && <p role="status" className="mdm-banner" data-testid="cd-note">{note}</p>}{error?.form && rej === null && <p className="field-error" role="alert" data-testid="cd-error">{error.form}</p>}
    </div>
  );
}

function Interviews({ c }) {
  const t = useT('hr');
  const { run, error, note, busy, needReason } = useRun();
  const [s, setS] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [fb, setFb] = useState(null);
  return (
    <div data-testid="cd-interviews">
      {c.interviews.length === 0 ? <EmptyState compact title={t('candidate.noInterviewYet')} /> : c.interviews.map((i) => (
        <article key={i.id} className="mdm-card" data-testid="cd-interview">
          <h3>{t('candidate.round', { round: i.round ?? '' })} · {String(i.scheduledAt).replace('T', ' ')} · {i.mode.replace('_', ' ').toLowerCase()}</h3>
          <p>{t('candidate.panelResult', { v: i.panel.join(', ') })}{' '}<strong data-testid="cd-result">{i.result.toLowerCase()}</strong>{i.score != null ? t('candidate.score', { n: i.score }) : ''}</p>
          {i.feedback.length > 0 && <ul className="mdm-list">{i.feedback.map((f) => <li key={f.by}>{f.by}: {f.recommendation.toLowerCase()}{' '}{t('candidate.average', { average: f.average ?? '' })}{f.comments ? ` · ${f.comments}` : ''}</li>)}</ul>}
          {i.canGive && <button type="button" className="btn btn-small" onClick={() => setFb({ id: i.id, technical: 3, communication: 3, comments: '', recommendation: 'PASS' })} data-testid="cd-feedback-open"><Truncate text={t('candidate.giveFeedback')} /></button>}
          {i.result === 'PENDING' && c.canEdit && cancelling?.id !== i.id && <button type="button" className="btn btn-small" onClick={() => setCancelling({ id: i.id, reason: '' })} data-testid="cd-iv-cancel"><Truncate text={t('candidate.cancel')} /></button>}
          {cancelling?.id === i.id && <form className="mdm-panel hr-reason" noValidate data-testid="cd-iv-cancel-form" onSubmit={(e) => { e.preventDefault(); if (needReason(cancelling.reason, 'cancelReason')) run(() => recruit.cancelInterview(i.id, cancelling.reason.trim()), t('candidate.noteCancelled'), { once: true }).then((o) => o !== null && setCancelling(null)); }}>
            <Field label={t('candidate.whyCancelled')} name="cancelReason" error={error}><textarea rows="2" required value={cancelling.reason} onChange={(e) => setCancelling({ ...cancelling, reason: e.target.value })} data-testid="cd-iv-cancel-reason" /></Field>
            <ActionBar><button type="button" className="btn" onClick={() => setCancelling(null)}><Truncate text={t('candidate.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cd-iv-cancel-go"><Truncate text={t('candidate.cancelInterview')} /></button></ActionBar></form>}
        </article>
      ))}
      {fb && <form className="mdm-panel mdm-fields" onSubmit={(e) => { e.preventDefault(); run(() => recruit.feedback(fb.id, { scores: { technical: Number(fb.technical), communication: Number(fb.communication) }, comments: fb.comments || undefined, recommendation: fb.recommendation }), t('candidate.noteFeedback')).then((o) => o && setFb(null)); }} data-testid="cd-feedback-form">
        <Field label={t('candidate.technical1To5')} name="scores" error={error}><input type="number" min="1" max="5" value={fb.technical} onChange={(e) => setFb({ ...fb, technical: e.target.value })} data-testid="cd-fb-technical" /></Field>
        <Field label={t('candidate.communication1To5')} name="scores" error={error}><input type="number" min="1" max="5" value={fb.communication} onChange={(e) => setFb({ ...fb, communication: e.target.value })} data-testid="cd-fb-communication" /></Field>
        <Field label={t('candidate.recommendation')} name="recommendation" error={error}><select value={fb.recommendation} onChange={(e) => setFb({ ...fb, recommendation: e.target.value })} data-testid="cd-fb-reco"><option value="PASS">{t('candidate.pass')}</option><option value="HOLD">{t('candidate.hold')}</option><option value="FAIL">{t('candidate.fail')}</option></select></Field>
        <Field label={t('candidate.comments')} name="comments" error={error}><textarea rows="2" value={fb.comments} onChange={(e) => setFb({ ...fb, comments: e.target.value })} /></Field>
        <ActionBar><button type="button" className="btn" onClick={() => setFb(null)}><Truncate text={t('candidate.close')} /></button><button type="submit" className="btn btn-primary" data-testid="cd-fb-save"><Truncate text={t('candidate.saveFeedback')} /></button></ActionBar></form>}
      {c.canEdit && !['REJECTED', 'JOINED', 'OFFERED', 'ACCEPTED'].includes(c.stage) && (s ? <form className="mdm-panel mdm-fields" onSubmit={(e) => { e.preventDefault(); run(() => recruit.schedule(c.id, { scheduledAt: s.at, mode: s.mode, panel: s.panel.split(',').map((x) => x.trim()).filter(Boolean) }), t('candidate.noteScheduled')).then((o) => o && setS(null)); }} data-testid="cd-schedule-form">
        <Field label={t('candidate.dateAndTime')} name="scheduledAt" error={error}><input type="datetime-local" value={s.at} onChange={(e) => setS({ ...s, at: e.target.value })} required data-testid="cd-sch-at" /></Field>
        <Field label={t('candidate.mode')} name="mode" error={error}><select value={s.mode} onChange={(e) => setS({ ...s, mode: e.target.value })}><option value="IN_PERSON">{t('candidate.inPerson')}</option><option value="PHONE">{t('candidate.phone')}</option><option value="VIDEO">{t('candidate.video')}</option></select></Field>
        <Field label={t('candidate.panelUserNamesComma')} name="panel" error={error}><input value={s.panel} onChange={(e) => setS({ ...s, panel: e.target.value })} required data-testid="cd-sch-panel" /></Field>
        <ActionBar><button type="button" className="btn" onClick={() => setS(null)}><Truncate text={t('candidate.close')} /></button><button type="submit" className="btn btn-primary" data-testid="cd-sch-go"><Truncate text={t('candidate.schedule')} /></button></ActionBar></form>
        : <button type="button" className="btn" onClick={() => setS({ at: '', mode: 'IN_PERSON', panel: '' })} data-testid="cd-schedule"><Truncate text={t('candidate.scheduleAnInterview')} /></button>)}
      {note && <p role="status" className="mdm-banner" data-testid="cd-iv-note">{note}</p>}{error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function OfferTab({ c }) {
  const t = useT('hr');
  return (
    <div data-testid="cd-offers">
      {c.offers.length === 0 ? <EmptyState compact title={t('candidate.noOfferYet')} message={c.stage === 'SELECTED' && c.canEdit ? " " + t('candidate.makeOneWithMake') : ''} /> : <ul className="mdm-list">{c.offers.map((o) => <li key={o.id}><Link to={`/hr/offers/offer?id=${o.id}`}>{o.docNo}{o.revision > 1 ? ` r${o.revision}` : ''}</Link> · {rupees(o.ctcAnnual)}{' '}{t('candidate.aYear')}{' '}{optionLabel(REQ_STATUS[o.status]?.[1]) ?? o.status}{o.response !== 'NONE' ? t('candidate.reply', { answer: o.response.toLowerCase() }) : ''}{o.status === 'APPROVED' && o.sentAt ? t('candidate.sentUntil', { date: o.validUntil }) : ''}</li>)}</ul>}
    </div>
  );
}

function Prejoining({ c }) {
  const t = useT('hr');
  const { run, error, note } = useRun();
  return (
    <div data-testid="cd-prejoining">
      <div className="mdm-fields">
        <Field label={t('candidate.backgroundVerification')} name="bgvStatus" error={error}><select value={c.bgvStatus} onChange={(e) => run(() => recruit.checks(c.id, { bgvStatus: e.target.value }), t('candidate.noteSaved'))} disabled={!c.canEdit} data-testid="cd-bgv">{[['NOT_STARTED', translate('hr', 'people.notStarted')], ['IN_PROGRESS', translate('hr', 'people.inProgress')], ['CLEAR', translate('hr', 'leaveApprovals.clear')], ['ADVERSE', translate('hr', 'people.adverse')]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('candidate.medicalFitness')} name="medicalStatus" error={error}><select value={c.medicalStatus} onChange={(e) => run(() => recruit.checks(c.id, { medicalStatus: e.target.value }), t('candidate.noteSaved'))} disabled={!c.canEdit} data-testid="cd-medical">{[['PENDING', translate('hr', 'people.pending')], ['FIT', translate('hr', 'people.fit')], ['UNFIT', translate('hr', 'people.unfit')]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </div>
      <p data-testid="cd-pj-state">{c.prejoiningDone ? (c.sensitive ? t('candidate.receivedDetails', { pan: c.sensitive.pan ?? '—', aadhaar: c.sensitive.aadhaar ?? '—', bank: c.sensitive.bank ?? '—' }) : t('candidate.received')) : t('candidate.theDetailsAreNot')}</p>
      {c.canEdit && ['SELECTED', 'OFFERED', 'ACCEPTED'].includes(c.stage) && <details><summary><Truncate text={t('candidate.enterTheDetailsHere')} /></summary><PrejoiningForm initialName={c.name} onSave={async (b) => { await recruit.prejoining(c.id, b); run(async () => null); }} /></details>}
      {note && <p role="status" className="mdm-banner">{note}</p>}{error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function Joining({ c }) {
  return (
    <div data-testid="cd-joining">
      {c.employeeId ? <p>{translate('hr', 'candidate.employeeRecord2')}{' '}<Link to={`/hr/employees/employee?id=${c.employeeId}`}><Truncate text={translate('hr', 'candidate.openIt')} /></Link>{' '}{translate('hr', 'candidate.joined')}{' '}{c.joinedOn ? formatDate(c.joinedOn) : ''}).</p> : <p className="muted">{translate('hr', 'candidate.theEmployeeRecordIs')}</p>}
      {c.tasks.length > 0 && <ul className="mdm-list">{c.tasks.map((t) => <li key={t.id}>{t.title} · {t.role}{' '}{translate('hr', 'candidate.due', { dueDate: formatDate(t.dueDate) })} · {t.status.toLowerCase()}</li>)}</ul>}
      {c.tasks.length > 0 && <p className="hr-links"><Link to="/hr/onboarding"><Truncate text={translate('hr', 'candidate.onboardingChecklist')} /></Link></p>}
    </div>
  );
}
