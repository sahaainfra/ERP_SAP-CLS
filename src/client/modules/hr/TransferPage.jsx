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

// Transfer (HR, part 07.03): one transfer or secondment. Header: number and revision, status, the employee, from and to, the relieving and joining dates, travel and accommodation; actions for this status and person: send, correct,
// withdraw, cancel (undoes an approved transfer that has not taken effect), amend, print. Tabs: Details · Handover (the checklist the relieving manager ticks) · Revisions · Approvals · Timeline · Discussion.
// P195: the tab is in the address (`tab=`); the time the transfer was read is said; an action or a handover tick shows that it is working and cannot be pressed twice; a reason under five characters
// is said on the page before anything is sent, and a refusal of the server shows in the reason panel; the notes are in en, hi and te; 44 px targets.
const TABS = [['details', 'people.details'], ['handover', 'transfer.handover'], ['revisions', 'people.revisions'], ['approvals', 'offerBuilder.approvals'], ['timeline', 'policyEditor.tab.timeline'], ['discussion', 'policyEditor.tab.discussion']];
const place = (p, s) => [p, s].filter(Boolean).join(' / ') || '—';
export default function TransferPage() {
  const tt = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['hr', 'trf', id], queryFn: () => deploy.transfers.get(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.employee}` : tt('transfer.transfer'));
  const [tab0, setTab] = useAddressTab('details');
  const tab = shownTab(tab0, TABS);
  if (!id) return <ErrorState title={tt('transfer.noTransferChosen')} error={{ message: translate('hr', 'people.openATransferFromTransfers') }} />;
  if (q.error?.status === 403) return <NoPermission what="transfers" permission="hr.transfer.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={tt('transfer.loadingTheTransfer')} rows={6} />;
  const t = q.data;
  const [st, label] = REQ_STATUS[t.status] ?? ['DRAFT', t.statusLabel];
  return (
    <section aria-labelledby="tp-title" data-testid="transfer-page" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/hr/transfers"><Truncate text={tt('transfer.transfers')} /></Link></p>
      {sp.get('sent') === '1' && <p className="mdm-banner" role="status" data-testid="tp-sent">{tt('transfer.sentForApprovalThe')}{t.scope === 'CROSS_PROJECT' ? tt('transfer.theReceivingProjectManager') : ''}{' '}{tt('transfer.andTheHrManager')}</p>}
      <header className="op-header">
        <PageHeader id="tp-title" title={<>{t.docNo} · {t.employee}</>} status={<StatusBadge status={st} label={optionLabel(label)} />} actions={<><span className="muted">{t.kindLabel}</span>{t.revision > 1 && <span className="muted">{tt('transfer.revision', { revision: t.revision ?? '' })}</span>}</>} />
        <dl className="op-figures">
          <div><dt>{tt('transfer.from')}</dt><dd>{place(t.fromProject, t.fromSite)}</dd></div><div><dt>{tt('transfer.to')}</dt><dd data-testid="tp-to">{place(t.toProject, t.toSite)}</dd></div>
          <div><dt>{tt('transfer.relievingJoining')}</dt><dd data-testid="tp-dates">{formatDate(t.relieveDate)} – {formatDate(t.joinDate)}</dd></div>
          <div><dt>{tt('transfer.travelAccommodation')}</dt><dd>{t.travelRequired ? tt('transfer.travel') : tt('transfer.noTravel')} / {t.accommodationRequired ? tt('transfer.accommodation') : tt('transfer.noAccommodation')}</dd></div>
          <div><dt>{tt('transfer.handover')}</dt><dd data-testid="tp-handover-count">{tt('transfer.of', { handoverDone: t.handoverDone ?? '', handoverTotal: t.handoverTotal ?? '' })}</dd></div>
        </dl>
        <p className="muted small hr-asof" data-testid="tp-asof">{tt('requisition.readAt', readAt(q.dataUpdatedAt))}</p>
        <Actions t={t} />
      </header>
      <div role="tablist" aria-label={tt('transfer.transferSections')} className="op-tabs">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`tp-tab-${k}`} aria-selected={tab === k} aria-controls={`tp-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`tp-tab-${k}`}><Truncate text={translate('hr', l)} /></button>)}</div>
      <div role="tabpanel" id={`tp-panel-${tab}`} aria-labelledby={`tp-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'details' && <dl className="kv-list" data-testid="tp-details">{[[translate('hr', 'newTransfer.employee'), `${t.employee} (${t.employeeCode})`], [translate('hr', 'people.crewThere'), t.toCrew], [translate('hr', 'newTransfer.roleThere'), t.siteRole], [translate('hr', 'newTransfer.returnsOn'), t.returnDate ? formatDate(t.returnDate) : null], [translate('hr', 'newTransfer.reason'), t.reason], [translate('hr', 'people.crossesProjects'), t.scope === 'CROSS_PROJECT' ? translate('hr', 'people.yesTheReceivingProjectManagerApproves') : translate('hr', 'people.no')],
          [translate('hr', 'people.raisedBy'), t.requestedBy ?? t.createdBy], [translate('hr', 'people.closedBecause'), t.closedReason]].map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x || '—'}</dd></div>)}
          {t.deployments.length > 0 && <div><dt>{tt('transfer.deploymentGiven')}</dt><dd className="hr-links">{t.deployments.map((d) => <Link key={d.id} to={`/hr/deployments/deployment?id=${d.id}`}>{d.docNo}</Link>)}</dd></div>}</dl>}
        {tab === 'handover' && <Handover t={t} />}
        {tab === 'revisions' && <Revisions t={t} />}
        {tab === 'approvals' && <Approvals t={t} />}
        {tab === 'timeline' && <TimelineTab entity="hr_transfer" id={t.id} />}
        {tab === 'discussion' && <DiscussionTab entity="hr_transfer" id={t.id} />}
      </div>
    </section>
  );
}

function Handover({ t }) {
  const qc = useQueryClient();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const tick = async (i) => { if (busy) return; setError(null); setBusy(i.code); try { await deploy.transfers.handover(t.id, [{ code: i.code, done: !i.done }]); await qc.invalidateQueries({ queryKey: ['hr'] }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); } };
  return (
    <div data-testid="tp-handover">
      {!t.can.handover && <p className="muted">{translate('hr', 'transfer.theHandoverIsTicked')}</p>}
      <ul className="mdm-list">{t.handover.map((i) => <li key={i.code}><label className="check"><input type="checkbox" checked={i.done} disabled={!t.can.handover || Boolean(busy)} aria-busy={busy === i.code} onChange={() => tick(i)} data-testid={`tp-item-${i.code}`} /> {i.title}</label>{i.done && <span className="muted small"> · {i.doneBy}, {formatDateTime(i.doneAt)}</span>}</li>)}</ul>
      {error?.form && <p className="field-error" role="alert" data-testid="tp-handover-error">{error.form}</p>}
    </div>
  );
}

function Actions({ t }) {
  const tt = useT('hr');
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
  const confirmReason = (go) => { if (reason.trim().length < 5) { setError({ fields: { reason: tt('requisition.reasonTooShort') } }); return; } go(); };
  const c = t.can;
  return (
    <div data-testid="tp-actions">
      <div className="actions-row">
        {c.submit && <button type="button" className="btn btn-primary" onClick={() => run(() => deploy.transfers.submit(t.id), tt('requisition.noteSent'))} disabled={busy} aria-busy={busy} data-testid="tp-submit"><Truncate text={busy ? tt('requisition.working') : tt('transfer.sendForApproval')} /></button>}
        {c.edit && <button type="button" className="btn" onClick={() => navigateTo(`/hr/transfers/new?id=${t.id}`)} data-testid="tp-edit">{t.status === 'RETURNED' ? tt('transfer.correct') : tt('transfer.edit')}</button>}
        {c.withdraw && <button type="button" className="btn" onClick={() => { setMode('withdraw'); setError(null); }} data-testid="tp-withdraw"><Truncate text={tt('transfer.withdraw')} /></button>}
        {c.cancel && <button type="button" className="btn" onClick={() => { setMode('cancel'); setError(null); }} data-testid="tp-cancel">{t.status === 'APPROVED' ? tt('transfer.undoTheTransfer') : tt('transfer.cancel')}</button>}
        {c.delete && <button type="button" className="btn" onClick={() => { if (window.confirm(tt('deployment.deleteConfirm'))) run(() => deploy.transfers.remove(t.id), tt('requisition.noteDeleted')).then(() => navigateTo('/hr/transfers')); }} disabled={busy} data-testid="tp-delete"><Truncate text={tt('transfer.deleteDraft')} /></button>}
        {c.amend && <button type="button" className="btn" onClick={() => { setMode('amend'); setError(null); }} data-testid="tp-amend"><Truncate text={tt('transfer.amend')} /></button>}
        {c.print && <a className="btn" href={`/api/v1/hr/transfers/${t.id}/print`} target="_blank" rel="noreferrer" data-testid="tp-print"><Truncate text={tt('transfer.print')} /></a>}
      </div>
      {mode && <form className="mdm-panel hr-reason" noValidate data-testid="tp-reason-form" onSubmit={(e) => { e.preventDefault(); confirmReason(() => { if (mode === 'amend') run(() => deploy.transfers.amend(t.id, reason), tt('requisition.noteAmended')).then((o) => o && navigateTo(`/hr/transfers/new?id=${o.id}`, { force: true })); else run(() => (mode === 'withdraw' ? deploy.transfers.withdraw(t.id, reason) : deploy.transfers.cancel(t.id, reason)), mode === 'withdraw' ? tt('requisition.noteWithdrawn') : tt('requisition.noteDone')); }); }}>
        <Field label={tt('transfer.reasonRequired')} name="reason" error={error}><textarea rows="2" required minLength={5} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="tp-reason" /></Field>
        {error?.form && <p className="field-error" role="alert" data-testid="tp-reason-error">{error.form}</p>}
        <ActionBar><button type="button" className="btn" onClick={() => setMode(null)}><Truncate text={tt('transfer.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="tp-reason-go"><Truncate text={busy ? tt('requisition.working') : tt('transfer.confirm')} /></button></ActionBar></form>}
      {note && <p role="status" className="mdm-banner" data-testid="tp-note">{note}</p>}
      {error?.form && !mode && <p className="field-error" role="alert" data-testid="tp-error">{error.form}</p>}
    </div>
  );
}

function Revisions({ t }) {
  const tt = useT('hr');
  const q = useQuery({ queryKey: ['hr', 'trf', t.id, 'compare'], queryFn: () => deploy.transfers.compare(t.id), enabled: t.revision > 1, retry: false });
  if (t.revision <= 1) return <p className="muted">{tt('transfer.thisIsTheFirst')}</p>;
  if (q.isPending) return <Skeleton label={tt('transfer.comparing')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return <PlainTable title={tt('transfer.comparison')} rows={q.data.rows} testId="tp-compare" columns={[
           { key: 'label', label: tt('transfer.field') },
           { key: 'before', label: tt('transfer.revision2', { revision: q.data.from.revision ?? '' }) },
           { key: 'after', label: tt('transfer.revision2', { revision: q.data.to.revision ?? '' }) },
         ]}>
           {(x) => <tr key={x.field} className={x.changed ? 'is-changed' : ''}><td>{x.label}{x.changed && <span className="sr-only">{' '}{tt('transfer.changed')}</span>}</td><td>{String(x.before ?? '—')}</td><td>{String(x.after ?? '—')}</td></tr>}
         </PlainTable>;
}

function Approvals({ t }) {
  const tt = useT('hr');
  const h = useQuery({ queryKey: ['hr', 'trf', t.id, 'history'], queryFn: async () => (await api.get(`/hr/transfers/${t.id}/history`)).data, retry: false });
  if (h.isPending) return <Skeleton label={tt('transfer.loading')} rows={2} />;
  if (h.isError) return <ErrorState error={h.error} onRetry={h.refetch} />;
  if (!h.data.approvals.length) return <EmptyState compact title={tt('transfer.nothingSentForApproval')} />;
  return <ol className="mdm-list" data-testid="tp-approvals">{h.data.approvals.map((a, i) => <li key={i}>{formatDateTime(a.at)} · {a.event} · {a.actor}{a.comment ? `: ${a.comment}` : ''}</li>)}</ol>;
}
