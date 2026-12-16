import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { Fragment, useCallback, useState } from 'react';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Changes } from '../../../platform/audit/RecordHistory.jsx';
import { useAuditEntities, useAuditSegments, useAuditTrail, useAuditVerification, useVerifyAudit } from '../api/audit.js';
import { Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

import AuditListFilters from './AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from './useAuditListLocation.js';

/** The audit trail: every change anyone made, who, when, from where, with the field changes; and whether the chain is intact. */
export default function AuditExplorerPage({ session }) {
  const t = useT('core');
  usePageTitle(t('auditExplorer.auditExplorer'));
  const common = useT('common');
  const [open, setOpen] = useState(null);
  const closeDetails = useCallback(() => setOpen(null), []);
  const { page, value, setPage, set, update } = useAuditListLocation(closeDetails);
  const q = value('q'), from = value('from'), to = value('to');
  const filters = { entity: value('entity'), entityId: value('id'), user: value('user'), action: value('action') };
  const [notice, setNotice] = useState('');
  const list = useAuditTrail({ page, pageSize: 25, q, from, to, filters });
  useAuditPageBounds(list, page, update);
  const entities = useAuditEntities();
  const chain = useAuditVerification();
  const segments = useAuditSegments();
  const verify = useVerifyAudit();
  const rows = list.isPlaceholderData ? [] : list.data?.data ?? [];
  const v = chain.data;
  const timeline = filters.entity && filters.entityId;

  const filterFields = <>
        <label className="field field-inline"><span className="sr-only">{t('auditExplorer.kindOfRecord')}</span>
          <select aria-label={t('auditExplorer.kindOfRecord')} value={filters.entity} onChange={(e) => set('entity', e.target.value)}><option value="">{t('auditExplorer.recordAny')}</option>{(entities.data ?? []).map((e) => <option key={e.entity} value={e.entity}>{e.entity} ({e.entries})</option>)}</select>
        </label>
        <label className="field field-inline"><span className="sr-only">{t('auditExplorer.recordNumber')}</span><input aria-label={t('auditExplorer.recordNumber')} placeholder={t('auditExplorer.recordNumber')} value={filters.entityId} onChange={(e) => set('id', e.target.value)} /></label>
        <label className="field field-inline"><span className="sr-only">{t('auditExplorer.person')}</span><input aria-label={t('auditExplorer.person')} placeholder={t('auditExplorer.person')} value={filters.user} onChange={(e) => set('user', e.target.value)} /></label>
        <label className="field field-inline"><span className="sr-only">{t('auditExplorer.action')}</span><input aria-label={t('auditExplorer.action')} placeholder={t('auditExplorer.actionEGSubmit')} value={filters.action} onChange={(e) => set('action', e.target.value)} /></label>
        <label className="field field-inline"><span>{t('auditExplorer.from')}</span><input type="date" aria-label={t('auditExplorer.fromDate')} value={from} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="field field-inline"><span>{t('auditExplorer.to')}</span><input type="date" aria-label={t('auditExplorer.toDate')} value={to} onChange={(e) => set('to', e.target.value)} /></label>
  </>;

  return (
    <section data-setup-page="" className="audit-explorer audit-list" aria-labelledby="page-title">
      <nav aria-label={t('auditExplorer.breadcrumb')} className="breadcrumb">{t('auditExplorer.administrationAudit')}</nav>
      <PageHeader id="page-title" title={t('auditExplorer.auditExplorer')} subtitle={t('auditExplorer.everyChangeToA')} />
      <p role="status" className="notice" data-testid="audit-notice">{notice}</p>
      <KpiRow data-testid="chain-status">
        <div className={`tile ${v?.healthy === false ? 'tile-bad' : v?.healthy ? 'tile-ok' : ''}`}>
          <span>{t('auditExplorer.auditChain')}</span>
          <strong>{v?.healthy === false ? t('auditExplorer.broken') : v?.healthy ? t('auditExplorer.intact') : v ? t('auditExplorer.notCheckedYet') : '...'}</strong>
          <span className="muted small">{v ? `${v.entries} entries${v.last ? `, checked ${formatDateTime(v.last.finishedAt)}` : ''}` : ''}</span>
          {v?.last && !v.last.ok && <span className="field-error" role="alert">{v.last.problem}</span>}
        </div>
        <div className="tile"><span>{t('auditExplorer.sealedMonths')}</span><strong>{segments.data?.segments.length ?? 0}</strong><span className="muted small">{t('auditExplorer.keptFor')}{' '}{segments.data?.retentionMonths ?? 84}{' '}{t('auditExplorer.months')}</span></div>
        {can(session, 'core.audit.verify') && <button type="button" className="btn btn-primary" disabled={verify.isPending} onClick={async () => { setNotice(''); try { const r = await verify.mutateAsync(); setNotice(r.ok ? t('auditExplorer.intactNotice', { count: r.checked }) : t('auditExplorer.brokenNotice', { entry: r.brokenSeq, problem: r.problem })); } catch (err) { setNotice(errorInfo(err).form); } }}>{verify.isPending ? t('auditExplorer.checking') : t('auditExplorer.verifyNow')}</button>}
      </KpiRow>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('auditExplorer.searchTheAuditTrail')}</span><input type="search" placeholder={t('auditExplorer.searchPersonRecordAction')} value={q} onChange={(e) => set('q', e.target.value)} /></label>
        <AuditListFilters>{filterFields}</AuditListFilters>
        <button type="button" className="btn" disabled={rows.length === 0} onClick={() => downloadCsv('audit-trail.csv', toCsv(['Seq', 'When', 'Person', 'Record kind', 'Record', 'Action', 'Reason', 'Changes', 'Address', 'Correlation ID'], rows.map((e) => [e.seq, e.at, e.actor, e.entity, e.entityId, e.action, e.reason ?? '', JSON.stringify(e.changes), e.ip ?? '', e.correlationId ?? ''])))}><Truncate text={t('auditExplorer.exportCsv')} /></button>
      </div>
      {timeline && <p className="muted">{t('auditExplorer.timelineOf', { entity: filters.entity ?? '' })} {filters.entityId}{t('auditExplorer.newestFirst')}{' '}<button type="button" className="btn btn-small" onClick={() => update({ entity: '', id: '', page: 1 }, true)}><Truncate text={t('auditExplorer.showEverything')} /></button></p>}
      {list.isPlaceholderData && <p role="status">{common('loading')}</p>}
      <QueryState query={list} what={t('ui.theAuditTrail')} permission="core.audit.view" />
      {list.data && !list.isPlaceholderData && rows.length === 0 && <EmptyState title={t('auditExplorer.noEntries')} message={t('auditExplorer.nothingMatchesThoseFilters')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('auditExplorer.auditTrail')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('auditExplorer.auditTrail')}</caption>
              <thead><tr><th>{t('auditExplorer.when')}</th><th>{t('auditExplorer.person')}</th><th>{t('auditExplorer.record')}</th><th>{t('auditExplorer.action')}</th><th>{t('auditExplorer.changes')}</th><th><span className="sr-only">{t('auditExplorer.details')}</span></th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <Fragment key={e.id}>
                    <tr data-testid={`audit-${e.id}`}>
                      <td data-label={t('auditExplorer.when')}>{formatDateTime(e.at)}</td>
                      <td data-label={t('auditExplorer.person')}>{e.actor}</td>
                      <td data-label={t('auditExplorer.record')}><button type="button" className="btn btn-link" aria-label={`Show the timeline of ${e.entity} ${e.entityId}`} onClick={() => update({ entity: e.entity, id: e.entityId, page: 1 }, true)}>{e.entity} {e.entityId}</button></td>
                      <td data-label={t('auditExplorer.action')}><Truncate text={e.action} lines={2} /></td>
                      <td data-label={t('auditExplorer.changes')}><Changes changes={e.changes} /></td>
                      <td data-label={t('auditExplorer.details')}><button type="button" className="btn btn-small" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? t('auditExplorer.hide') : t('auditExplorer.details')}</button></td>
                    </tr>
                    {open === e.id && (
                      <tr><td colSpan={6} data-label={t('auditExplorer.details')}>
                        <dl className="kv" data-testid={`audit-detail-${e.id}`}>
                          <dt>{t('auditExplorer.entry')}</dt><dd>#{e.seq}</dd>
                          {e.reason && <><dt>{t('auditExplorer.reason')}</dt><dd>{e.reason}</dd></>}
                          <dt>{t('auditExplorer.from')}</dt><dd>{e.ip ?? t('auditExplorer.notRecorded')}{e.device ? `, ${e.device}` : ''}</dd>
                          <dt>{t('auditExplorer.correlationId')}</dt><dd><code>{e.correlationId ?? 'none'}</code></dd>
                          <dt>{t('auditExplorer.hash')}</dt><dd><code>{e.hash}</code></dd>
                          <dt>{t('auditExplorer.afterTheEntry')}</dt><dd><code>{e.prevHash}</code></dd>
                        </dl>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="entries" />
        </>
      )}
    </section>
  );
}
