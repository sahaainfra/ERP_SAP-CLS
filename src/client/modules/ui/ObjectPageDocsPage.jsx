import { useEffect, useRef, useState } from 'react';
import { navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import './ReferenceDocs.css';
import { ApiError } from '../../platform/api/index.js';
import { ConfirmDialog, ProgressDialog } from '../../platform/feedback/Dialogs.jsx';
import { Banner, OfflineNotice, useToast } from '../../platform/feedback/Feedback.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// The Object Page and feedback components, documented (part 03.04, section 7): how a record page is built, what the server gives it, and
// every feedback component working. The reference record is the sample material request.

const PROPS = [
  ['type, id', 'The record type the server registered (sample_request) and the record\'s id. The tabs fetch their own data with them.'],
  ['query', 'The query of GET /:id. The record carries allowedActions[], counts and (for approved records) the open approval.'],
  ['heading(r), subtitle(r), chips(r), figures(r), meta(r)', 'The header: number, a one-line title, status chips, key figures and the owner and dates line.'],
  ['renderDetails(r), renderLines(r)', 'The Details tab and the optional Lines tab. Attachments, Approvals, Timeline, Discussion and Related (and Amendments once a version exists) come from the component.'],
  ['attachmentEntity', 'The file service record type, so the Attachments tab can upload and list files.'],
  ['onAction(action, { reasonCode, reason })', 'Does the action once confirmed. The page decides what it calls; the component asks first and shows the result.'],
  ['onEdit(), onBack(), navigate(path)', 'Navigation the page owns.'],
];
const CONTRACT = [
  ['GET /api/v1/<module>/<records>/:id', '{ ...record, allowedActions: [{ id, label, kind, allowed, reason, confirm }], counts, approval }. Every action that applies to the status, each with whether this viewer may do it now and, if not, why (BR-01).'],
  ['GET /api/v1/ui/objects/:type/:id/approvals | timeline | comments | documents | related | versions | compare | print', 'The shared parts of a record, for any record type a module registers with platform/objects.'],
  ['POST /api/v1/ui/objects/:type/:id/comments', '{ body } with @username mentions; the people mentioned are named in the answer and in the event.'],
  ['GET /api/v1/ui/reason-codes?for=cancel|reject|return', 'The reason codes of an action; the confirmation dialog shows them and the server requires one (BR-02).'],
];

export default function ObjectPageDocsPage({ session }) {
  const t = useT('uix');
  usePageTitle(t('objectPageDocs.objectPage'));
  const referenceEnabled = useFlagOn('ff.ui.p0302');
  const canOpen = referenceEnabled && session.permissions.includes('core.sample.use');
  const toast = useToast();
  const [confirm, setConfirm] = useState(null);
  const [progress, setProgress] = useState(null);
  const [banner, setBanner] = useState(true);
  const [offline, setOffline] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []);
  const runProgress = () => {
    let v = 0;
    setProgress(0);
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      v += 0.1;
      if (v >= 1) { clearInterval(timer.current); setProgress(null); toast.success('The sample job finished.'); } else setProgress(v);
    }, 300);
  };
  const fakeError = new ApiError({ status: 500, code: 'INTERNAL', message: 'The server could not finish that request.', correlationId: '3f2c1a9e-7b44-4d51-9b58-0c2a6f1d9e10' });
  return (
    <section aria-labelledby="page-title" className="gallery reference-docs">
      <nav aria-label={t('objectPageDocs.breadcrumb')} className="breadcrumb">{t('objectPageDocs.administrationDesignSystemObject')}</nav>
      <PageHeader id="page-title" title={t('objectPageDocs.objectPage')} actions={canOpen && <a className="btn btn-primary" href="/admin/sample-requests">{t('listReportDocs.openTheReferenceRegister')}</a>} subtitle={t('objectPageDocs.everyRecordLooksAnd')} />

      <h2>{t('objectPageDocs.usingItInA')}</h2>
      <pre className="doc-code" tabIndex={0}><code>{`import ObjectPage from '../../platform/object/ObjectPage.jsx';

<ObjectPage type="sample_request" id={id} query={useSampleRequest(id)} title="Request"
  heading={(r) => r.docNo} subtitle={(r) => r.title}
  chips={(r) => [{ status: r.status, label: 'Submitted' }]}
  figures={(r) => [{ label: 'Total (₹)', value: r.total }]} meta={(r) => [{ label: 'Requested by', value: r.requestedBy }]}
  renderDetails={(r) => <Details record={r} />} attachmentEntity="sample_request"
  onAction={(action, { reasonCode, reason }) => act(action.id, reasonCode, reason)} onEdit={edit} onBack={back} />`}</code></pre>
      <div className="table-wrap" role="region" tabIndex={0} aria-label={t('objectPageDocs.properties')}><table><caption>{t('objectPageDocs.properties')}</caption><thead><tr><th scope="col">{t('objectPageDocs.property')}</th><th scope="col">{t('objectPageDocs.whatItDoes')}</th></tr></thead>
        <tbody>{PROPS.map(([p, w]) => <tr key={p}><td data-label={t('objectPageDocs.property')}><code>{p}</code></td><td data-label={t('objectPageDocs.whatItDoes')}>{w}</td></tr>)}</tbody></table></div>
      <h2>{t('objectPageDocs.whatTheServerProvides')}</h2>
      <div className="table-wrap" role="region" tabIndex={0} aria-label={t('objectPageDocs.contract')}><table><caption>{t('objectPageDocs.contract')}</caption><thead><tr><th scope="col">{t('objectPageDocs.request')}</th><th scope="col">{t('objectPageDocs.rules')}</th></tr></thead>
        <tbody>{CONTRACT.map(([r, w]) => <tr key={r}><td data-label={t('objectPageDocs.request')}><code>{r}</code></td><td data-label={t('objectPageDocs.rules')}>{w}</td></tr>)}</tbody></table></div>

      <h2>{t('objectPageDocs.feedbackComponents')}</h2>
      <h3>{t('objectPageDocs.toasts')}</h3>
      <div className="toolbar" role="group" aria-label={t('objectPageDocs.toasts')}>
        <button type="button" className="btn" onClick={() => toast.success('Saved. The request is a draft.')}>{t('objectPageDocs.successToast')}</button>
        <button type="button" className="btn" onClick={() => toast.info('Your export is being prepared.')}>{t('objectPageDocs.infoToast')}</button>
        <button type="button" className="btn" onClick={() => toast.warning('This record changed while you were reading it.', { action: { label: 'Reload', onClick: () => toast.info('Reloaded.') } })}>{t('objectPageDocs.warningToastWithAn')}</button>
        <button type="button" className="btn" onClick={() => toast.error('The request could not be saved (Correlation ID 3f2c1a9e).')}>{t('objectPageDocs.errorToastStaysUntil')}</button>
      </div>
      <h3>{t('objectPageDocs.banners')}</h3>
      {banner && <Banner tone="info" title={t('objectPageDocs.information')} onClose={() => setBanner(false)} testId="demo-banner">{t('objectPageDocs.aBannerSitsInside')}</Banner>}
      <Banner tone="success" title={t('objectPageDocs.done')}>{t('objectPageDocs.thePeriodWasClosed')}</Banner>
      <Banner tone="warning" title={t('objectPageDocs.careful')} action={{ label: 'Review', onClick: () => toast.info('Reviewing.') }}>{t('objectPageDocs.threeRequestsAreOverdue')}</Banner>
      <Banner tone="error" title={t('objectPageDocs.failed')}>{t('objectPageDocs.theConnectorDidNot')}</Banner>
      <h3>{t('objectPageDocs.dialogs')}</h3>
      <div className="toolbar" role="group" aria-label={t('objectPageDocs.dialogs')}>
        <button type="button" className="btn" onClick={() => setConfirm('plain')}>{t('objectPageDocs.confirmation')}</button>
        <button type="button" className="btn btn-danger" onClick={() => setConfirm('reason')}>{t('objectPageDocs.confirmationWithAReason')}</button>
        <button type="button" className="btn" onClick={runProgress}>{t('objectPageDocs.progressDialog')}</button>
        <button type="button" className="btn" onClick={() => setOffline(shown => !shown)} aria-pressed={offline}>{offline ? t('objectPageDocs.backOnline') : t('objectPageDocs.showTheOfflineBanner')}</button>
      </div>
      {offline && <OfflineNotice testId="demo-offline-banner" />}
      <ConfirmDialog open={confirm === 'plain'} title={t('objectPageDocs.closeThisPeriod')} text="No more postings can be made to it. A reopen needs an approved request." confirmLabel="Close the period" onCancel={() => setConfirm(null)} onConfirm={async () => { setConfirm(null); toast.success('The period is closed.'); }} />
      <ConfirmDialog open={confirm === 'reason'} title={t('objectPageDocs.cancelThisRequest')} text="A cancelled request cannot be changed. If it has a number, it keeps it." confirmLabel="Cancel request" danger reasonFor="cancel" onCancel={() => setConfirm(null)} onConfirm={async (p) => { setConfirm(null); toast.success(`Cancelled with the reason ${p.reasonCode}.`); }} />
      <ProgressDialog open={progress !== null} title={t('objectPageDocs.preparingTheReport')} message="Collecting the figures of the month." value={progress} />

      <h3>{t('objectPageDocs.standardStates')}</h3>
      <div className="gallery-states">
        <figure><figcaption>{t('objectPageDocs.loading')}</figcaption><Skeleton illustration label={t('objectPageDocs.loadingTheSample')} rows={2} /></figure>
        <figure><figcaption>{t('objectPageDocs.empty')}</figcaption><EmptyState title={t('objectPageDocs.noRequestsYet')} message="Start one to see the whole flow." action={canOpen && { label: 'New request', onClick: () => navigateTo('/admin/sample-requests?new=1') }} /></figure>
        <figure><figcaption>{t('objectPageDocs.errorWithItsCorrelation')}</figcaption><ErrorState title={t('objectPageDocs.couldNotLoadThe')} error={fakeError} onRetry={() => toast.info('Trying again...')} /></figure>
        <figure><figcaption>{t('objectPageDocs.noPermission')}</figcaption><NoPermission what="the audit trail" permission="core.audit.view" /></figure>
      </div>
    </section>
  );
}
