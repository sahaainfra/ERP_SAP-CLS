import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import AuditListFilters from './AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from './useAuditListLocation.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { useSecurityEvents } from '../api/audit.js';
import { Pager, QueryState, downloadCsv, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

const SEVERITY = { CRITICAL: ['chip-bad', 'Critical'], HIGH: ['chip-fail', 'High'], WARNING: ['chip-not_applicable', 'Warning'], INFO: ['chip-never', 'Info'] };
const detailText = (d) => Object.entries(d ?? {}).filter(([k]) => !['event', 'entity', 'entityId'].includes(k)).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ');

/** Sign-in failures, permission changes, elevations, refused requests, sensitive exports and anything that touched the audit trail. */
export default function SecurityEventsPage() {
  const tt = useT('core');
  usePageTitle(tt('securityEvents.securityEvents2'));
  const common = useT('common');
  const { page, value, setPage, set, update } = useAuditListLocation();
  const filters = { severity: value('severity'), type: value('type'), user: value('user') };
  const q = value('q'), from = value('from'), to = value('to');
  const list = useSecurityEvents({ page, pageSize: 25, q, from, to, filters });
  useAuditPageBounds(list, page, update);
  const rows = list.isPlaceholderData ? [] : list.data?.data ?? [];
  const s = list.data?.summary;
  const exportPage = () => {
    const headers = ['When', 'Severity', 'Type', 'Person', 'Address', 'Details', 'Correlation ID'];
    const values = rows.map((e) => [e.at, e.severity, e.type, e.username ?? '', e.ip ?? '', detailText(e.details), e.correlationId ?? '']);
    downloadCsv('security-events.csv', toCsv(headers, values), undefined, values.length);
  };
  return (
    <section data-setup-page="" className="audit-list" aria-labelledby="page-title">
      <nav aria-label={tt('securityEvents.breadcrumb')} className="breadcrumb">{tt('securityEvents.administrationSecurityEvents')}</nav>
      <PageHeader id="page-title" title={tt('securityEvents.securityEvents2')} subtitle={tt('securityEvents.whatHappenedThatMatters')} />
      {s && (
        <KpiRow data-testid="security-summary" role="status">
          <div className={`tile ${s.critical ? 'tile-bad' : 'tile-ok'}`}><span>{tt('securityEvents.criticalLast24Hours')}</span><strong>{s.critical}</strong></div>
          <div className={`tile ${s.high ? 'tile-bad' : ''}`}><span>{tt('securityEvents.high')}</span><strong>{s.high}</strong></div>
          <div className="tile"><span>{tt('securityEvents.warnings')}</span><strong>{s.warning}</strong></div>
          <div className="tile"><span>{tt('securityEvents.allEvents')}</span><strong>{s.last24h}</strong></div>
        </KpiRow>
      )}
      {s?.critical > 0 && <p className="field-error" role="alert">{tt('securityEvents.there')}{' '}{s.critical === 1 ? tt('securityEvents.is1CriticalEvent') : `are ${s.critical} critical events`}{' '}{tt('securityEvents.inTheLast24')}</p>}
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{tt('securityEvents.searchEvents')}</span><input type="search" placeholder={tt('securityEvents.searchPersonTypeOr')} value={q} onChange={(e) => set('q', e.target.value)} /></label>
        <AuditListFilters>
          <label className="field field-inline"><span className="sr-only">{tt('securityEvents.severity')}</span>
            <select aria-label={tt('securityEvents.severity')} value={filters.severity} onChange={(e) => set('severity', e.target.value)}><option value="">{tt('securityEvents.severityAny')}</option><option value="CRITICAL">{tt('securityEvents.critical')}</option><option value="HIGH">{tt('securityEvents.high')}</option><option value="WARNING">{tt('securityEvents.warning')}</option><option value="INFO">{tt('securityEvents.info')}</option></select>
          </label>
          <label className="field field-inline"><span className="sr-only">{tt('securityEvents.type')}</span>
            <select aria-label={tt('securityEvents.type')} value={filters.type} onChange={(e) => set('type', e.target.value)}><option value="">{tt('securityEvents.typeAny')}</option>{(list.data?.types ?? []).map((t) => <option key={t} value={t}>{t}</option>)}</select>
          </label>
          <label className="field field-inline"><span className="sr-only">{tt('securityEvents.person')}</span><input aria-label={tt('securityEvents.person')} placeholder={tt('securityEvents.person')} value={filters.user} onChange={(e) => set('user', e.target.value)} /></label>
          <label className="field field-inline"><span>{tt('securityEvents.from')}</span><input type="date" aria-label={tt('securityEvents.fromDate')} value={from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="field field-inline"><span>{tt('securityEvents.to')}</span><input type="date" aria-label={tt('securityEvents.toDate')} value={to} onChange={(e) => set('to', e.target.value)} /></label>
        </AuditListFilters>
        <button type="button" className="btn" disabled={rows.length === 0} onClick={exportPage}><Truncate text={tt('securityEvents.exportCsv')} /></button>
      </div>
      {list.isPlaceholderData && <p role="status">{common('loading')}</p>}
      <QueryState query={list} what={tt('ui.theSecurityEvents')} permission="core.security.view" />
      {list.data && !list.isPlaceholderData && rows.length === 0 && <EmptyState title={tt('securityEvents.noEvents')} message={tt('securityEvents.nothingMatchesThoseFilters')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={tt('securityEvents.securityEvents')} tabIndex={0}>
            <table>
              <caption className="sr-only">{tt('securityEvents.securityEvents')}</caption>
              <thead><tr><th>{tt('securityEvents.when')}</th><th>{tt('securityEvents.severity')}</th><th>{tt('securityEvents.type')}</th><th>{tt('securityEvents.person')}</th><th>{tt('securityEvents.address')}</th><th>{tt('securityEvents.details')}</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} data-testid={`security-${e.id}`}>
                    <td data-label={tt('securityEvents.when')}>{formatDateTime(e.at)}</td>
                    <td data-label={tt('securityEvents.severity')}><span className={`chip ${SEVERITY[e.severity][0]}`}>{SEVERITY[e.severity][1]}</span></td>
                    <td data-label={tt('securityEvents.type')}><code>{e.type}</code></td>
                    <td data-label={tt('securityEvents.person')}>{e.username ?? ''}</td>
                    <td data-label={tt('securityEvents.address')}>{e.ip ?? ''}</td>
                    <td data-label={tt('securityEvents.details')}>{detailText(e.details)}{e.correlationId ? <> <span className="muted small">({e.correlationId.slice(0, 8)})</span></> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="events" />
        </>
      )}
    </section>
  );
}
