import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { REQ_STATUS, STAGES, recruit, rupees } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, shownTab, useAddressTab } from './hrAddress.js';
import './hr-pages.css';

// Requisition (HR, part 07.02): one manpower requisition. Header: number and revision, status, positions and how many joined, the CTC range, against the plan; actions for this status and person: send, correct, withdraw,
// cancel or close, amend (a new revision, approved again), print. Tabs: Details · Plan check · Candidates (counts by stage, opens the pipeline) · Revisions (comparison) · Approvals · Timeline · Discussion.
// P181: the tab is in the address (`tab=`); the time the requisition was read is said; an action shows that it is working and cannot be pressed twice; a reason under five characters is said on the page
// before anything is sent; the notes are in en, hi and te; 44 px targets.
const TABS = [['details', 'people.details'], ['candidates', 'people.candidates'], ['revisions', 'people.revisions'], ['approvals', 'offerBuilder.approvals'], ['timeline', 'policyEditor.tab.timeline'], ['discussion', 'policyEditor.tab.discussion']];
export default function RequisitionPage() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['hr', 'req', id], queryFn: () => recruit.req(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.designation ?? ''}` : t('requisition.requisition'));
  const [tab0, setTab] = useAddressTab('details');
  const tab = shownTab(tab0, TABS);
  if (!id) return <ErrorState title={t('requisition.noRequisitionChosen')} error={{ message: translate('hr', 'people.openARequisitionFromManpowerRequisitions') }} />;
  if (q.error?.status === 403) return <NoPermission what="requisitions" permission="hr.requisition.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('requisition.loadingTheRequisition')} rows={6} />;
  const r = q.data;
  const [st, label] = REQ_STATUS[r.status];
  return (
    <section aria-labelledby="rp-title" data-testid="requisition-page" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/hr/requisitions"><Truncate text={t('requisition.manpowerRequisitions')} /></Link></p>
      {sp.get('sent') === '1' && <p className="mdm-banner" role="status" data-testid="rp-sent">{t('requisition.sentForApprovalThe')}{r.band === 'BEYOND_PLAN' ? t('requisition.thenTheDirectorBeyond') : ''}.</p>}
      <header className="op-header">
        <PageHeader id="rp-title" title={<>{r.docNo} · {r.designation}</>} status={<StatusBadge status={st} label={optionLabel(label)} />} actions={<>{r.revision > 1 && <span className="muted">{t('requisition.revision', { revision: r.revision ?? '' })}</span>}</>} />
        <dl className="op-figures">
          <div><dt>{t('requisition.department')}</dt><dd>{r.department}</dd></div><div><dt>{t('requisition.positions')}</dt><dd data-testid="rp-positions">{r.positions} ({r.joined}{' '}{t('requisition.joinedOpen', { open: r.open ?? '' })}</dd></div><div><dt>{t('requisition.reason')}</dt><dd>{r.reason === 'NEW' ? t('requisition.newPosition') : t('requisition.replacement')}</dd></div>
          {r.ctcMin && <div><dt>{t('requisition.ctcAYear')}</dt><dd>{rupees(r.ctcMin)}{' '}{t('requisition.to')}{' '}{rupees(r.ctcMax)}</dd></div>}<div><dt>{t('requisition.requiredBy')}</dt><dd>{formatDate(r.requiredBy)}</dd></div>
          <div><dt>{t('requisition.againstThePlan')}</dt><dd data-testid="rp-band">{r.band === 'BEYOND_PLAN' ? t('requisition.beyondThePlan') : t('requisition.withinThePlan')}</dd></div>
        </dl>
        <p className="muted small hr-asof" data-testid="rp-asof">{t('requisition.readAt', readAt(q.dataUpdatedAt))}</p>
        <Actions r={r} />
      </header>
      <div role="tablist" aria-label={t('requisition.requisitionSections')} className="op-tabs">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`rp-tab-${k}`} aria-selected={tab === k} aria-controls={`rp-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`rp-tab-${k}`}><Truncate text={translate('hr', l)} /></button>)}</div>
      <div role="tabpanel" id={`rp-panel-${tab}`} aria-labelledby={`rp-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'details' && <dl className="kv-list" data-testid="rp-details">{[[translate('hr', 'requisition.department'), r.department], [translate('hr', 'offerBuilder.designation'), r.designation], [translate('hr', 'newDeployment.project'), r.project], [translate('hr', 'offerBuilder.employmentType'), r.employmentType], [translate('hr', 'hrOverview.workLocation'), r.locationType === 'SITE' ? translate('hr', 'newDeployment.site') : translate('hr', 'hrOverview.headOffice')], [translate('hr', 'hrForms.reportsTo'), r.manager ? `${r.manager.emp_code} ${r.manager.full_name}` : null], [translate('hr', 'people.raisedBy'), r.requestedBy], [translate('hr', 'policyAssignment.why'), r.justification],
          [translate('hr', 'people.planAtSubmission'), r.plan?.planned != null || r.plan?.hasPlan === false ? t('requisition.planSummary', { planned: r.plan.hasPlan ? r.plan.planned : t('people.none'), filled: r.plan.filled, open: r.plan.open }) : null]].map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x || '—'}</dd></div>)}</dl>}
        {tab === 'candidates' && <div data-testid="rp-candidates"><ul className="mdm-list">{STAGES.map(([k, l]) => <li key={k}>{optionLabel(l)}: <strong>{r.candidates[k] ?? 0}</strong></li>)}</ul><p className="hr-links"><Link to={`/hr/recruitment?requisitionId=${r.id}`}><Truncate text={t('requisition.openThePipelineOf')} /></Link></p></div>}
        {tab === 'revisions' && <Revisions r={r} />}
        {tab === 'approvals' && <Approvals r={r} />}
        {tab === 'timeline' && <TimelineTab entity="hr_requisition" id={r.id} />}
        {tab === 'discussion' && <DiscussionTab entity="hr_requisition" id={r.id} />}
      </div>
    </section>
  );
}

function Actions({ r }) {
  const t = useT('hr');
  const qc = useQueryClient();
  const [mode, setMode] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn, done) => {
    if (busy) return null;
    setError(null); setNote(null); setBusy(true);
    try { const out = await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['hr'] }); setMode(null); setReason(''); return out; } catch (e) { setError(errorInfo(e)); return null; } finally { setBusy(false); }
  };
  const confirmReason = (go) => { if (reason.trim().length < 5) { setError({ form: t('requisition.reasonTooShort'), fields: { reason: t('requisition.reasonTooShort') } }); return; } go(); };
  return (
    <div data-testid="rp-actions">
      <div className="actions-row">
        {r.canSubmit && <button type="button" className="btn btn-primary" onClick={() => run(() => recruit.reqSubmit(r.id), t('requisition.noteSent'))} disabled={busy} aria-busy={busy} data-testid="rp-submit"><Truncate text={busy ? t('requisition.working') : t('requisition.sendForApproval')} /></button>}
        {r.canEdit && <button type="button" className="btn" onClick={() => navigateTo(`/hr/requisitions/new?id=${r.id}`)} data-testid="rp-edit">{r.status === 'RETURNED' ? t('requisition.correct') : t('requisition.edit')}</button>}
        {r.canWithdraw && <button type="button" className="btn" onClick={() => setMode('withdraw')} data-testid="rp-withdraw"><Truncate text={t('requisition.withdraw')} /></button>}
        {r.canCancel && <button type="button" className="btn" onClick={() => setMode('cancel')} data-testid="rp-cancel">{r.status === 'APPROVED' ? t('requisition.close') : t('requisition.cancel')}</button>}
        {r.canDelete && <button type="button" className="btn" onClick={() => { if (window.confirm(translate('hr', 'deployment.deleteConfirm'))) run(() => recruit.reqRemove(r.id), t('requisition.noteDeleted')).then(() => navigateTo('/hr/requisitions')); }} data-testid="rp-delete"><Truncate text={t('requisition.deleteDraft')} /></button>}
        {r.canAmend && <button type="button" className="btn" onClick={() => setMode('amend')} data-testid="rp-amend"><Truncate text={t('requisition.amend')} /></button>}
        {r.status === 'APPROVED' && <a className="btn" href={`/hr/recruitment?requisitionId=${r.id}`} data-testid="rp-pipeline"><Truncate text={t('requisition.pipeline')} /></a>}
        {r.canPrint && <a className="btn" href={`/api/v1/hr/requisitions/${r.id}/print`} target="_blank" rel="noreferrer" data-testid="rp-print"><Truncate text={t('requisition.print')} /></a>}
      </div>
      {mode && <form className="mdm-panel hr-reason" data-testid="rp-reason-form" noValidate onSubmit={(e) => { e.preventDefault(); confirmReason(() => { if (mode === 'amend') run(() => recruit.reqAmend(r.id, reason.trim()), t('requisition.noteAmended')).then((o) => o && navigateTo(`/hr/requisitions/new?id=${o.id}`, { force: true })); else run(() => (mode === 'withdraw' ? recruit.reqWithdraw(r.id, reason.trim()) : recruit.reqCancel(r.id, reason.trim())), mode === 'withdraw' ? t('requisition.noteWithdrawn') : t('requisition.noteDone')); }); }}>
        <Field label={t('requisition.reasonRequired')} name="reason" error={error}><textarea rows="2" required minLength={5} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="rp-reason" /></Field>
        <ActionBar><button type="button" className="btn" onClick={() => setMode(null)}><Truncate text={t('requisition.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="rp-reason-go"><Truncate text={busy ? t('requisition.working') : t('requisition.confirm')} /></button></ActionBar></form>}
      {note && <p role="status" className="mdm-banner" data-testid="rp-note">{note}</p>}
      {error?.form && !mode && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function Revisions({ r }) {
  const q = useQuery({ queryKey: ['hr', 'req', r.id, 'compare'], queryFn: () => recruit.reqCompare(r.id), enabled: r.revision > 1, retry: false });
  if (r.revision <= 1) return <p className="muted">{translate('hr', 'requisition.thisIsTheFirst')}</p>;
  if (q.isPending) return <Skeleton label={translate('hr', 'requisition.comparing')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return <PlainTable title={translate('hr', 'requisition.comparison')} rows={q.data.rows} testId="rp-compare" columns={[
           { key: 'field', label: translate('hr', 'requisition.field') },
           { key: 'from', label: translate('hr', 'requisition.revision2', { revision: q.data.from.revision ?? '' }) },
           { key: 'to', label: translate('hr', 'requisition.revision2', { revision: q.data.to.revision ?? '' }) },
         ]}>
           {(x) => <tr key={x.field} className={x.changed ? 'is-soon' : ''}><th scope="row">{x.field}</th><td>{String(x.from ?? '—')}</td><td>{String(x.to ?? '—')}</td></tr>}
         </PlainTable>;
}

function Approvals({ r }) {
  const t = useT('hr');
  const h = useQuery({ queryKey: ['hr', 'req', r.id, 'history'], queryFn: async () => (await api.get(`/hr/requisitions/${r.id}/history`)).data, retry: false });
  if (h.isPending) return <Skeleton label={t('requisition.loading')} rows={2} />;
  if (h.isError) return <ErrorState error={h.error} onRetry={h.refetch} />;
  if (!h.data.approvals.length) return <EmptyState compact title={t('requisition.nothingSentForApproval')} />;
  return <ol className="mdm-list" data-testid="rp-approvals">{h.data.approvals.map((a, i) => <li key={i}>{formatDateTime(a.at)} · {a.event} · {a.actor}{a.comment ? `: ${a.comment}` : ''}</li>)}</ol>;
}
