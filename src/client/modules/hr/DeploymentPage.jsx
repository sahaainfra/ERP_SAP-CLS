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
import { REQ_STATUS, deploy } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, shownTab, useAddressTab } from './hrAddress.js';
import './hr-pages.css';

// Deployment (HR, part 07.03): one deployment. Header: number and revision, status, the person, project and site, the dates, primary or secondary, against the plan; actions for this status and person: send, correct, withdraw,
// cancel (an approved deployment is closed today and its access ends), amend (a new revision, approved again), print. Tabs: Details · Revisions (comparison) · Approvals · Timeline · Discussion.
// P190: the tab is in the address (`tab=`); the time the deployment was read is said; an action shows that it is working and cannot be pressed twice; a reason under five characters is said on the page
// before anything is sent; the notes are in en, hi and te; 44 px targets.
const TABS = [['details', 'people.details'], ['revisions', 'people.revisions'], ['approvals', 'offerBuilder.approvals'], ['timeline', 'policyEditor.tab.timeline'], ['discussion', 'policyEditor.tab.discussion']];
const WHEN = { CURRENT: 'people.inForceToday', UPCOMING: 'people.startsLater', ENDED: 'people.ended', OPEN: 'people.notApprovedYet' };
export default function DeploymentPage() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['hr', 'dep', id], queryFn: () => deploy.get(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.person}` : t('deployment.deployment'));
  const [tab0, setTab] = useAddressTab('details');
  const tab = shownTab(tab0, TABS);
  if (!id) return <ErrorState title={t('deployment.noDeploymentChosen')} error={{ message: translate('hr', 'people.openADeploymentFromDeployments') }} />;
  if (q.error?.status === 403) return <NoPermission what="deployments" permission="hr.deployment.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('deployment.loadingTheDeployment')} rows={6} />;
  const r = q.data;
  const [st, label] = REQ_STATUS[r.status] ?? ['DRAFT', r.statusLabel];
  return (
    <section aria-labelledby="dp-title" data-testid="deployment-page" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/hr/deployments"><Truncate text={t('deployment.deployments')} /></Link></p>
      {sp.get('sent') === '1' && <p className="mdm-banner" role="status" data-testid="dp-sent">{t('deployment.sentForApprovalThe')}{r.band === 'OUTSIDE_PLAN' ? t('deployment.thenTheProjectDirector') : ''}.</p>}
      <header className="op-header">
        <PageHeader id="dp-title" title={<>{r.docNo} · {r.person}</>} status={<StatusBadge status={st} label={optionLabel(label)} />} actions={<>{r.revision > 1 && <span className="muted">{t('deployment.revision', { revision: r.revision ?? '' })}</span>}</>} />
        <dl className="op-figures">
          <div><dt>{t('deployment.project')}</dt><dd>{r.project}</dd></div><div><dt>{t('deployment.site')}</dt><dd>{r.site ?? '—'}</dd></div><div><dt>{t('deployment.crew')}</dt><dd>{r.crew ?? '—'}</dd></div>
          <div><dt>{t('deployment.fromTo')}</dt><dd data-testid="dp-dates">{formatDate(r.fromDate)} – {r.toDate ? formatDate(r.toDate) : t('deployment.open')}</dd></div><div><dt>{t('deployment.posting')}</dt><dd>{r.isPrimary ? t('deployment.primary') : t('deployment.secondary')}</dd></div>
          <div><dt>{t('deployment.now')}</dt><dd data-testid="dp-when">{t(WHEN[r.when])}</dd></div><div><dt>{t('deployment.againstThePlan')}</dt><dd data-testid="dp-band">{r.band === 'OUTSIDE_PLAN' ? t('deployment.outsideThePlan') : t('deployment.withinThePlan')}</dd></div>
        </dl>
        <p className="muted small hr-asof" data-testid="dp-asof">{t('requisition.readAt', readAt(q.dataUpdatedAt))}</p>
        <Actions r={r} />
      </header>
      <div role="tablist" aria-label={t('deployment.deploymentSections')} className="op-tabs">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`dp-tab-${k}`} aria-selected={tab === k} aria-controls={`dp-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`dp-tab-${k}`}><Truncate text={translate('hr', l)} /></button>)}</div>
      <div role="tabpanel" id={`dp-panel-${tab}`} aria-labelledby={`dp-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'details' && <dl className="kv-list" data-testid="dp-details">{[[translate('hr', 'anomalies.person'), `${r.person}${r.personCode ? ` (${r.personCode})` : ''}`], [translate('hr', 'offerBuilder.designation'), r.designation], [translate('hr', 'newDeployment.roleOnSite'), r.siteRole], [translate('hr', 'newDeployment.siteAccessRole'), r.accessRole ? t(r.siteId ? 'deployment.siteRoleWhileActive' : 'deployment.projectRoleWhileActive', { role: r.accessRole }) : translate('hr', 'employee360.none')],
          [translate('hr', 'newDeployment.defaultCostCode'), r.defaultCostCode ? `${r.defaultCostCode.code} ${r.defaultCostCode.name}` : null], [translate('hr', 'people.plannedPostsDeployed'), r.plan?.planned != null ? `${r.plan.planned} / ${r.plan.deployed}` : null], [translate('hr', 'people.raisedBy'), r.requestedBy ?? r.createdBy], [translate('hr', 'people.closedBecause'), r.closedReason],
          [translate('hr', 'people.fromATransfer'), r.transferId ? <span className="hr-links"><Link to={`/hr/transfers/transfer?id=${r.transferId}`}><Truncate text={t('deployment.openTheTransfer')} /></Link></span> : null]].map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x || '—'}</dd></div>)}</dl>}
        {tab === 'revisions' && <Revisions r={r} />}
        {tab === 'approvals' && <Approvals r={r} />}
        {tab === 'timeline' && <TimelineTab entity="hr_deployment" id={r.id} />}
        {tab === 'discussion' && <DiscussionTab entity="hr_deployment" id={r.id} />}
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
  const confirmReason = (go) => { if (reason.trim().length < 5) { setError({ fields: { reason: t('requisition.reasonTooShort') } }); return; } go(); };
  const c = r.can;
  return (
    <div data-testid="dp-actions">
      <div className="actions-row">
        {c.submit && <button type="button" className="btn btn-primary" onClick={() => run(() => deploy.submit(r.id), t('requisition.noteSent'))} disabled={busy} aria-busy={busy} data-testid="dp-submit"><Truncate text={busy ? t('requisition.working') : t('deployment.sendForApproval')} /></button>}
        {c.edit && <button type="button" className="btn" onClick={() => navigateTo(`/hr/deployments/new?id=${r.id}`)} data-testid="dp-edit">{r.status === 'RETURNED' ? t('deployment.correct') : t('deployment.edit')}</button>}
        {c.withdraw && <button type="button" className="btn" onClick={() => { setMode('withdraw'); setError(null); }} data-testid="dp-withdraw"><Truncate text={t('deployment.withdraw')} /></button>}
        {c.cancel && <button type="button" className="btn" onClick={() => { setMode('cancel'); setError(null); }} data-testid="dp-cancel">{r.status === 'APPROVED' ? t('deployment.endNow') : t('deployment.cancel')}</button>}
        {c.delete && <button type="button" className="btn" onClick={() => { if (window.confirm(t('deployment.deleteConfirm'))) run(() => deploy.remove(r.id), t('requisition.noteDeleted')).then(() => navigateTo('/hr/deployments')); }} disabled={busy} data-testid="dp-delete"><Truncate text={t('deployment.deleteDraft')} /></button>}
        {c.amend && <button type="button" className="btn" onClick={() => { setMode('amend'); setError(null); }} data-testid="dp-amend"><Truncate text={t('deployment.amend')} /></button>}
        {c.print && <a className="btn" href={`/api/v1/hr/deployments/${r.id}/print`} target="_blank" rel="noreferrer" data-testid="dp-print"><Truncate text={t('deployment.print')} /></a>}
      </div>
      {mode && <form className="mdm-panel hr-reason" noValidate data-testid="dp-reason-form" onSubmit={(e) => { e.preventDefault(); confirmReason(() => { if (mode === 'amend') run(() => deploy.amend(r.id, reason), t('requisition.noteAmended')).then((o) => o && navigateTo(`/hr/deployments/new?id=${o.id}`, { force: true })); else run(() => (mode === 'withdraw' ? deploy.withdraw(r.id, reason) : deploy.cancel(r.id, reason)), mode === 'withdraw' ? t('requisition.noteWithdrawn') : t('requisition.noteDone')); }); }}>
        <Field label={t('deployment.reasonRequired')} name="reason" error={error}><textarea rows="2" required minLength={5} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="dp-reason" /></Field>
        {error?.form && <p className="field-error" role="alert" data-testid="dp-reason-error">{error.form}</p>}
        <ActionBar><button type="button" className="btn" onClick={() => setMode(null)}><Truncate text={t('deployment.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="dp-reason-go"><Truncate text={busy ? t('requisition.working') : t('deployment.confirm')} /></button></ActionBar></form>}
      {note && <p role="status" className="mdm-banner" data-testid="dp-note">{note}</p>}
      {error?.form && !mode && <p className="field-error" role="alert" data-testid="dp-error">{error.form}</p>}
    </div>
  );
}

function Revisions({ r }) {
  const q = useQuery({ queryKey: ['hr', 'dep', r.id, 'compare'], queryFn: () => deploy.compare(r.id), enabled: r.revision > 1, retry: false });
  if (r.revision <= 1) return <p className="muted">{translate('hr', 'deployment.thisIsTheFirst')}</p>;
  if (q.isPending) return <Skeleton label={translate('hr', 'deployment.comparing')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return <PlainTable title={translate('hr', 'deployment.comparison')} rows={q.data.rows} testId="dp-compare" columns={[
           { key: 'label', label: translate('hr', 'deployment.field') },
           { key: 'before', label: translate('hr', 'deployment.revision2', { revision: q.data.from.revision ?? '' }) },
           { key: 'after', label: translate('hr', 'deployment.revision2', { revision: q.data.to.revision ?? '' }) },
         ]}>
           {(x) => <tr key={x.field} className={x.changed ? 'is-changed' : ''}><td>{x.label}{x.changed && <span className="sr-only">{' '}{translate('hr', 'deployment.changed')}</span>}</td><td>{String(x.before ?? '—')}</td><td>{String(x.after ?? '—')}</td></tr>}
         </PlainTable>;
}

function Approvals({ r }) {
  const t = useT('hr');
  const h = useQuery({ queryKey: ['hr', 'dep', r.id, 'history'], queryFn: async () => (await api.get(`/hr/deployments/${r.id}/history`)).data, retry: false });
  if (h.isPending) return <Skeleton label={t('deployment.loading')} rows={2} />;
  if (h.isError) return <ErrorState error={h.error} onRetry={h.refetch} />;
  if (!h.data.approvals.length) return <EmptyState compact title={t('deployment.nothingSentForApproval')} />;
  return <ol className="mdm-list" data-testid="dp-approvals">{h.data.approvals.map((a, i) => <li key={i}>{formatDateTime(a.at)} · {a.event} · {a.actor}{a.comment ? `: ${a.comment}` : ''}</li>)}</ol>;
}
