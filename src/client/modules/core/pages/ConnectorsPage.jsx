import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useRef, useState } from 'react';
import { useConnectorCatalog, useConnectors, useDisableConnector, useTestConnector } from '../api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { FormDialog, Link, Pager, QueryState, can, downloadCsv, errorInfo, navigateTo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';
import AuditListFilters from './AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from './useAuditListLocation.js';
import './ConnectorsPage.css';

const STATUS = { PENDING: ['chip-never', 'Waiting for approval'], DISABLED: ['chip-off', 'Off'], ENABLED: ['chip-on', 'On'] };
const BREAKER = { closed: 'Closed', open: 'Open (paused)', half_open: 'Testing' };

function Health({ c }) {
  const t = useT('core');
  if (!c.health.status) return <span className="chip chip-never">{t('connectors.notTested')}</span>;
  return (
    <>
      <span className={`chip ${c.health.status === 'ok' ? 'chip-pass' : 'chip-fail'}`}>{c.health.status === 'ok' ? t('connectors.healthy') : t('connectors.failing')}</span>
      <div className="muted small">{formatDateTime(c.health.checkedAt)}</div>
    </>
  );
}

export default function ConnectorsPage({ session }) {
  const tt = useT('core');
  usePageTitle(tt('connectors.integrations'));
  const { page, setPage, value, set, update } = useAuditListLocation();
  const q = value('q');
  const type = value('type');
  const status = value('status');
  const connectors = useConnectors({ page, q, type, status });
  useAuditPageBounds(connectors, page, update);
  const catalog = useConnectorCatalog();
  const test = useTestConnector();
  const disable = useDisableConnector();
  const dialog = useRef(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const canConfigure = can(session, 'core.connectors.configure');
  const loadingPage = connectors.isPlaceholderData || (connectors.isSuccess && page > Math.max(1, connectors.data.meta.totalPages));
  const result = connectors.isSuccess && !loadingPage ? connectors.data : undefined;
  const rows = result?.data ?? [];

  const runTest = async (c) => {
    setNotice(tt('connectors.testingConnection', { code: c.code }));
    try {
      const out = await test.mutateAsync(c.id);
      const result = { code: c.code, message: out.message, ms: out.durationMs };
      setNotice(out.status === 'ok' ? tt('connectors.worksNotice', result) : tt('connectors.failedNotice', result));
    } catch (err) {
      setNotice(`${c.code}: ${errorInfo(err).form}`);
    }
  };

  const submitDisable = async (f) => {
    setError(null);
    try {
      await disable.mutateAsync({ id: target.id, reason: String(f.get('reason')) });
      dialog.current?.close();
      setNotice(tt('connectors.switchedOff', { code: target.code }));
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  const exportCsv = () =>
    downloadCsv('connectors.csv', toCsv(
      ['Code', 'Name', 'Type', 'Provider', 'Environment', 'Status', 'Health', 'Last tested (IST)'],
      rows.map((c) => [c.code, c.name, c.type, c.provider, c.environment, c.status, c.health.status ?? 'not tested', c.health.checkedAt ? formatDateTime(c.health.checkedAt) : '']),
    ), undefined, rows.length);

  return (
    <section data-setup-page="" className="connectors-list audit-list" aria-labelledby="page-title">
      <nav aria-label={tt('connectors.breadcrumb')} className="breadcrumb">{tt('connectors.administrationIntegrationsConnectors')}</nav>
      <PageHeader id="page-title" title={tt('connectors.connectors')} actions={<><button type="button" className="btn btn-primary" disabled={!canConfigure} title={canConfigure ? '' : tt('connectors.needsCoreConnectorsConfigure')} onClick={() => navigateTo('/admin/integrations/connector?new=1')}><Truncate text={tt('connectors.newConnector')} /></button></>} subtitle={<>{tt('connectors.outsideServicesTheErp')}{' '}<Link to="/admin/integrations/log">{tt('connectors.integrationLog')}</Link> &middot; <Link to="/admin/approvals">{tt('connectors.approvals')}</Link></>} />
      <p role="status" className="notice">{notice}</p>

      <QueryState query={catalog} what={tt('ui.connectorTypes')} permission="core.connectors.view" />
      <div className="toolbar">
        <AuditListFilters>
          <label className="field field-inline"><span className="sr-only">{tt('connectors.searchConnectors')}</span>
            <input type="search" maxLength={100} placeholder={tt('connectors.searchCodeNameOr')} value={q} onChange={(e) => set('q', e.target.value)} />
          </label>
          <label className="field field-inline"><span className="sr-only">{tt('connectors.type')}</span>
            <select value={type} onChange={(e) => set('type', e.target.value)}>
              <option value="">{tt('connectors.allTypes')}</option>
              {(catalog.data ?? []).map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
            </select>
          </label>
          <label className="field field-inline"><span className="sr-only">{tt('connectors.status')}</span>
            <select value={status} onChange={(e) => set('status', e.target.value)}>
              <option value="">{tt('connectors.anyStatus')}</option>
              <option value="ENABLED">{tt('connectors.on')}</option><option value="DISABLED">{tt('connectors.off')}</option><option value="PENDING">{tt('connectors.waitingForApproval')}</option>
            </select>
          </label>
        </AuditListFilters>
        <button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}><Truncate text={tt('connectors.exportCsv')} /></button>
      </div>

      <QueryState query={loadingPage ? { isPending: true } : connectors} what={tt('ui.connectors')} permission="core.connectors.view" />
      {result && rows.length === 0 && (
        <div className="state">
          <h2>{tt('connectors.noConnectors')}{q || type || status ? " " + tt('connectors.match') : ''}</h2>
          <p>{q || type || status ? tt('connectors.nothingMatchesThoseFilters') : tt('connectors.noOutsideServiceIs')}</p>
          {canConfigure && !q && !type && !status && <button type="button" className="btn btn-primary" onClick={() => navigateTo('/admin/integrations/connector?new=1')}><Truncate text={tt('connectors.newConnector')} /></button>}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={tt('connectors.connectorsWithTheirStatus')} tabIndex={0}>
            <table>
              <caption className="sr-only">{tt('connectors.connectorsWithTheirStatus')}</caption>
              <thead><tr><th>{tt('connectors.connector')}</th><th>{tt('connectors.type')}</th><th>{tt('connectors.provider')}</th><th>{tt('connectors.environment')}</th><th>{tt('connectors.status')}</th><th>{tt('connectors.health')}</th><th>{tt('connectors.circuit')}</th><th>{tt('connectors.actions')}</th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const [chip, label] = STATUS[c.status];
                  return (
                    <tr key={c.id} data-testid={`connector-${c.code}`}>
                      <td data-label={tt('connectors.connector')}><a href={`/admin/integrations/connector?id=${c.id}`} onClick={(e) => { e.preventDefault(); navigateTo(`/admin/integrations/connector?id=${c.id}`); }}><strong>{c.code}</strong></a><div className="muted small">{c.name}</div></td>
                      <td data-label={tt('connectors.type')}>{c.type}</td>
                      <td data-label={tt('connectors.provider')}>{c.provider}</td>
                      <td data-label={tt('connectors.environment')}>{c.environment}</td>
                      <td data-label={tt('connectors.status')}><span className={`chip ${chip}`}>{label}</span></td>
                      <td data-label={tt('connectors.health')}><Health c={c} /></td>
                      <td data-label={tt('connectors.circuit')}>{c.breaker ? BREAKER[c.breaker.state] : '-'}</td>
                      <td data-label={tt('connectors.actions')}>
                        <div className="actions">
                          <button type="button" className="btn btn-small" disabled={!canConfigure || c.status === 'PENDING' || test.isPending} onClick={() => runTest(c)} aria-label={`Test connection ${c.code}`}><Truncate text={tt('connectors.testConnection')} /></button>
                          <button type="button" className="btn btn-small" disabled={!canConfigure || c.status !== 'ENABLED'} onClick={() => { setTarget(c); setError(null); dialog.current?.showModal(); }} aria-label={`Switch off ${c.code}`}><Truncate text={tt('connectors.switchOff')} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager meta={result.meta} page={page} setPage={setPage} noun="connectors" />
        </>
      )}

      <FormDialog dialogRef={dialog} title={`Switch off ${target?.code ?? ''}`} error={error} busy={disable.isPending} submitLabel={tt('connectors.switchOff')} onSubmit={submitDisable}>
        <p className="muted">{tt('connectors.modulesThatUseThis')}</p>
      </FormDialog>
    </section>
  );
}
