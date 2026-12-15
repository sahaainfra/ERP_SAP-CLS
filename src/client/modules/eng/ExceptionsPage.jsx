import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useRef, useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { authHeaders, exportUrl, useCancelException, useException, useExceptions, useSubmitException } from '../../platform/protocol/api.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from './common.js';
import Variants from './Variants.jsx';
import './ProtocolPages.css';
import { useLayout, useOnline } from '../../platform/device/layout.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Exceptions Register (part 04.04, section 7.3): every request to go ahead although a control point said no, with its reason, justification, evidence, value at risk and
// where it is in approval. A person sees what they raised; those who watch the business (permission eng.pcs.view) see the company's, inside their project scope. An
// exception is raised from the action a control stopped, not here, because the server only accepts one for an action that really was stopped.
export const STATUS = { DRAFT: ['draft', 'engChoice.Draft'], PENDING: ['submitted', 'controlsDashboard.waitingForApproval'], APPROVED: ['approved', 'engChoice.ApprovedNotYetUsed'], USED: ['approved', 'engChoice.Used'], REJECTED: ['rejected', 'approveLink.titleRejected'], RETURNED: ['returned', 'accountabilityReport.returned'], CANCELLED: ['cancelled', 'verify.cancelled'] };
const PAGE = 25;
const EMPTY = { status: '', control: '', projectId: '', minValue: '', emergency: '', q: '', sort: 'newest' };

function Detail({ id, session, onClose, setNotice }) {
  const t = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  const query = useException(id);
  const submit = useSubmitException();
  const cancel = useCancelException();
  const [error, setError] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [uploaded, setUploaded] = useState(0);
  const e = query.data;
  if (query.isPending) return <Skeleton label={t('exceptions.loadingTheException')} rows={3} />;
  if (query.isError) return <ErrorState title={t('exceptions.theExceptionCouldNot')} error={query.error} onRetry={() => query.refetch()} />;
  const mine = e.raisedBy === session?.user;
  const editable = mine && ['DRAFT', 'RETURNED'].includes(e.status);
  return (
    <article className="card" aria-label={t('engDetail.exception', { a: e.no })} data-testid="ex-detail">
      <h2>{e.no}: {e.control}</h2>
      <p><StatusBadge status={statusLabels[e.status][0]} label={statusLabels[e.status][1]} />{e.emergency && <> · <strong>{t('exceptions.emergency')}</strong>{e.regularisedAt ? " " + t('exceptions.regularised') : e.overdue ? " " + t('exceptions.overdueForApprovalEscalated') : t('engDetail.toApprove', { a: formatDateTime(e.regulariseBy) })}</>}</p>
      <p>{e.controlDescription}</p>
      <ul className="srch-meta"><li>{t('exceptions.for')}{' '}<strong>{e.entityRef ?? `${e.entity} ${e.entityId}`}</strong></li><li>{t('exceptions.valueAtRisk')}{' '}<strong>{e.valueText}</strong></li><li>{t('exceptions.raisedBy')}{' '}<strong>{e.raisedBy}</strong></li><li>{t('exceptions.level')}{' '}<strong>{e.level}</strong></li>{e.usedAt && <li>{t('exceptions.used', { usedAt: formatDateTime(e.usedAt) })}</li>}</ul>
      <p><strong>{t('exceptions.reason')}</strong> {e.reason?.label ?? e.reasonCode}</p>
      <p><strong>{t('exceptions.justification')}</strong> {e.justification}</p>
      <h3><Truncate text={t('exceptions.evidence')} lines={2} /></h3>
      {editable && <FileUploader entity="pcs_exception" entityId={e.id} onDone={() => { setUploaded((n) => n + 1); query.refetch(); }} />}
      <AttachmentList key={uploaded} entity="pcs_exception" entityId={e.id} canEdit={editable} onReplace={() => {}} />
      <h3><Truncate text={t('exceptions.whatTheControlFound')} lines={2} /></h3>
      <ul className="lp-list">{e.checks.map((c) => <li key={c.id}>{formatDateTime(c.at)}: {c.result.replaceAll('_', ' ').toLowerCase()} ({c.mode.toLowerCase()}, {c.user})</li>)}</ul>
      <h3><Truncate text={t('exceptions.approval')} lines={2} /></h3>
      {e.workflow ? <p data-testid="ex-approval">{t('exceptions.theApprovalIs')}{' '}<strong>{e.workflow.status.toLowerCase()}</strong>. <Link to={`/workflow/instance?id=${e.workflow.id}`}><Truncate text={t('exceptions.openTheApproval')} /></Link></p> : <p className="muted">{t('exceptions.itHasNotBeen')}</p>}
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      <ActionBar>
        {editable && <button type="button" className="btn btn-primary" disabled={submit.isPending} onClick={() => submit.mutate({ id: e.id }, { onSuccess: () => { setNotice(t('engMessage.sent', { value: e.no })); setError(null); }, onError: (er) => setError(errorInfo(er)) })}><Truncate text={t('exceptions.sendForApproval')} /></button>}
        {mine && ['DRAFT', 'PENDING', 'RETURNED', 'APPROVED'].includes(e.status) && !e.usedAt && <button type="button" className="btn" onClick={() => setCancelling(true)}><Truncate text={t('exceptions.cancelTheException')} /></button>}
        <button type="button" className="btn" onClick={onClose}><Truncate text={t('exceptions.close')} /></button>
      </ActionBar>
      <ConfirmDialog open={cancelling} title={t('engDetail.cancelQuestion', { a: e.no })} text={t('engText.theActionItWasForStays')} confirmLabel={t('engConfirmLabel.cancelTheException')} danger reasonFor="cancel"
        onConfirm={async ({ reason }) => { await cancel.mutateAsync({ id: e.id, reason }); setCancelling(false); setNotice(t('engMessage.stopped', { value: e.no })); }} onCancel={() => setCancelling(false)} />
    </article>
  );
}

export default function ExceptionsPage({ session }) {
  const t = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  usePageTitle(t('exceptions.exceptionsRegister'));
  const sp = useSearch();
  const open = Number(sp.get('open')) || null;
  const filters = Object.fromEntries(Object.entries(EMPTY).map(([key, fallback]) => [key, sp.get(key) ?? fallback]));
  const requestedPage = Number(sp.get('page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const online = useOnline();
  const phone = useLayout() === 'phone';
  const filterDialog = useRef(null);
  const [exporting, setExporting] = useState('');
  const [exportError, setExportError] = useState('');
  const [notice, setNotice] = useState('');
  const list = useExceptions({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const listUrl = (values, number, record) => {
    const params = new URLSearchParams();
    for (const key of Object.keys(EMPTY)) {
      if (values[key] && values[key] !== EMPTY[key]) params.set(key, values[key]);
    }
    if (number > 1) params.set('page', String(number));
    if (record) params.set('open', String(record));
    return '/controls/exceptions' + (params.size ? '?' + params : '');
  };
  const replaceList = (values, number) => {
    window.history.replaceState(window.history.state, '', listUrl(values, number, open));
    window.dispatchEvent(new PopStateEvent('popstate'));
  };
  const set = patch => replaceList({ ...filters, ...patch }, 1);
  const download = async (format) => {
    if (!online || exporting) return;
    setExporting(format);
    setExportError('');
    try {
      const res = await fetch(exportUrl(format, filters), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      try {
        Object.assign(document.createElement('a'), { href: url, download: `exceptions.${format}` }).click();
      } finally { URL.revokeObjectURL(url); }
    } catch {
      setExportError(t('exceptions.exportFailed'));
    } finally { setExporting(''); }
  };
  if (list.error?.status === 403) return <NoPermission what={t('engWhat.theExceptions')} permission="eng.pcs.raise" />;
  const filtered = Object.keys(EMPTY).some(key => filters[key] !== EMPTY[key]);
  const filterForm = (
    <form className="srch-form" role="search" aria-label={t('exceptions.filterTheExceptions')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('exceptions.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{t('exceptions.anyStatus')}</option><option value="OPEN">{t('exceptions.openNotDecidedOr')}</option>{['DASHBOARD_OPEN','OVERDUE_EMERGENCY'].includes(filters.status) && <option value={filters.status}>{t(filters.status === 'DASHBOARD_OPEN' ? 'controlsDashboard.openExceptions' : 'controlsDashboard.emergencyPastTheTime')}</option>}{Object.entries(statusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('exceptions.control')}</span><select value={filters.control} onChange={(e) => set({ control: e.target.value })}><option value="">{t('exceptions.allControls')}</option>{(data?.controls ?? []).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        <label className="field"><span>{t('exceptions.project')}</span><select value={filters.projectId} onChange={(e) => set({ projectId: e.target.value })}><option value="">{t('exceptions.allProjects')}</option>{(data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <label className="field"><span>{t('exceptions.valueAtRiskOf')}</span><input inputMode="decimal" value={filters.minValue} onChange={(e) => set({ minValue: e.target.value.replace(/[^\d.]/g, '') })} /></label>
        <label className="field"><span>{t('exceptions.emergency')}</span><select value={filters.emergency} onChange={(e) => set({ emergency: e.target.value })}><option value="">{t('exceptions.any')}</option><option value="true">{t('exceptions.emergencyOnly')}</option><option value="false">{t('exceptions.notEmergency')}</option></select></label>
        <label className="field"><span>{t('exceptions.order')}</span><select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">{t('exceptions.newestFirst')}</option><option value="oldest">{t('exceptions.oldestFirst')}</option><option value="value">{t('exceptions.largestValueFirst')}</option><option value="status">{t('exceptions.byStatus')}</option></select></label>
        <label className="field"><span>{t('exceptions.words')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {filtered && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={t('exceptions.clearFilters')} /></button>}
      </form>
  );
  return (
    <section className="protocol-page eng-workspace" aria-labelledby="ex-title" data-testid="exceptions">
      <PageHeader id="ex-title" title={t('exceptions.exceptionsRegister')} subtitle={t('exceptions.requestsToGoAhead')} />
      {notice && <p role="status" className="notice" data-testid="ex-notice">{notice}</p>}
      {open && <Detail key={open} id={open} session={session} setNotice={setNotice} onClose={() => navigateTo(listUrl(filters, page), { force: true })} />}
      {data && <ul className="srch-meta" aria-label={t('exceptions.totals')} data-testid="ex-totals"><li><strong>{data.total}</strong>{' '}{t('exceptions.exceptionS')}</li><li>{t('exceptions.valueAtRisk')}{' '}<strong>₹{Number(data.valueAtRisk).toLocaleString('en-IN')}</strong></li></ul>}
      {phone ? <>
        <button type="button" className="btn" aria-haspopup="dialog" onClick={() => filterDialog.current.showModal()}><Truncate text={t('exceptions.filterTheExceptions')} /></button>
        <dialog ref={filterDialog} className="protocol-filters" aria-label={t('exceptions.filterTheExceptions')}>
          {filterForm}
          <button type="button" className="btn" onClick={() => filterDialog.current.close()}><Truncate text={t('exceptions.close')} /></button>
        </dialog>
      </> : filterForm}
      <Variants list="pcs.exceptions" filters={filters} empty={EMPTY} apply={f => replaceList(f, 1)} />
      <p className="muted" role="status">{exporting ? t('exceptions.exporting') : t('exceptions.exportLimit')}</p>
      {exportError && <p role="alert" className="error">{exportError}</p>}
      <div className="srch-tools">
        <button type="button" className="btn" disabled={!online || Boolean(exporting)} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{t('exceptions.exportXlsx')}</button>
        <button type="button" className="btn" disabled={!online || Boolean(exporting)} onClick={() => download('csv')}><Truncate text={t('exceptions.exportCsv')} /></button>
        <button type="button" className="btn" disabled={!online || Boolean(exporting)} onClick={() => download('pdf')}><Truncate text={t('exceptions.exportPdf')} /></button>
        <Link to="/controls/dashboard"><Truncate text={t('exceptions.controlsDashboard')} /></Link>
      </div>
      {list.isPending && <Skeleton label={t('exceptions.loadingTheExceptions')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('exceptions.theExceptionsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {data && (data.rows.length === 0 ? (
        <EmptyState title={filtered ? t('exceptions.noExceptionMatches') : t('exceptions.noExceptionYet')} message={filtered ? t('exceptions.changeTheFiltersAbove') : t('exceptions.whenAControlPoint')} action={filtered ? undefined : { label: t('engDetail.trySamples'), onClick: () => navigateTo('/engine/sample-docs') }} />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('exceptions.exceptions')}>
          <table className="grid">
            <thead><tr><th>{t('exceptions.exception')}</th><th>{t('exceptions.control')}</th><th>{t('exceptions.for')}</th><th className="num">{t('exceptions.valueAtRisk')}</th><th>{t('exceptions.status')}</th><th>{t('exceptions.raisedBy')}</th><th className="num">{t('exceptions.ageDays')}</th></tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id} data-testid={`ex-row-${r.id}`}>
                <th scope="row" data-label={t('exceptions.exception')}><Link to={listUrl(filters, page, r.id)}>{r.no}</Link>{r.emergency && <><br /><span className="small">{t('exceptions.emergency')}{r.overdue ? t('exceptions.overdue') : ''}</span></>}</th>
                <td data-label={t('exceptions.control')}><code>{r.control}</code></td><td data-label={t('exceptions.for')}>{r.entityRef ?? `${r.entity} ${r.entityId}`}</td><td className="num" data-label={t('exceptions.valueAtRisk')}>{r.valueText}</td>
                <td data-label={t('exceptions.status')}><StatusBadge status={statusLabels[r.status][0]} label={statusLabels[r.status][1]} /></td><td data-label={t('exceptions.raisedBy')}>{r.raisedBy}</td><td className="num" data-label={t('exceptions.ageDays')}>{r.ageDays}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      <div className="pager"><span>{data?.total ?? 0}{' '}{t('exceptions.exceptionSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => replaceList(filters, page - 1)}><Truncate text={t('exceptions.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => replaceList(filters, page + 1)}><Truncate text={t('exceptions.next')} /></button></div>
    </section>
  );
}
