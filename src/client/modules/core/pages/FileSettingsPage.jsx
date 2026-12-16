import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useRef, useState } from 'react';
import {
  useActOnRequest, useChangeRequests, useFileOverview, useFileSettings, useRequestFileSettingsChange, useRescanFile,
} from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FieldError, FormDialog, QueryState, Tile, can, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './FileSettingsPage.css';

const byCategoryFields = [
  { key: 'category', label: 'fileSettings.category' },
  { key: 'files', label: 'fileSettings.files', type: 'number' },
  { key: 'bytes', label: 'fileSettings.size', type: 'number' },
];

const CATEGORIES = ['image', 'document', 'drawing', 'video'];
const RETENTION = ['permanent', 'statutory', 'standard', 'short'];
const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

function Requests({ session }) {
  const t = useT('core');
  const requests = useChangeRequests({ type: 'file_settings_change' });
  const act = useActOnRequest();
  const [message, setMessage] = useState('');
  const rows = requests.data?.data ?? [];
  const roles = [session?.roles ?? []].flat().join(',').split(',');
  const decide = async (r, action) => {
    setMessage('');
    try {
      await act.mutateAsync({ id: r.id, action, comment: action === 'reject' ? 'Not approved' : 'Approved', version: r.version });
      setMessage(`Request ${r.id} ${action === 'approve' ? 'approved and applied' : 'rejected'}.`);
    } catch (err) {
      setMessage(errorInfo(err).form);
    }
  };
  if (rows.length === 0 && !message) return <QueryState query={requests} what={t('fileSettings.changeRequestsAndHistory')} />;
  return (
    <section aria-labelledby="hist-title" className="card">
      <h2 id="hist-title">{t('fileSettings.changeRequestsAndHistory')}</h2>
      <div className="table-wrap">
        <table>
          <caption className="sr-only">{t('fileSettings.requestsToChangeThe')}</caption>
          <thead><tr><th className="num">{t('fileSettings.request')}</th><th>{t('fileSettings.status')}</th><th>{t('fileSettings.what')}</th><th>{t('fileSettings.reason')}</th><th>{t('fileSettings.by')}</th><th>{t('fileSettings.whenIst')}</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const step = r.chain[r.currentStep - 1];
              const mine = r.status === 'SUBMITTED' && roles.includes(step) && r.requestedBy !== session?.user;
              return (
                <tr key={r.id} data-testid={`file-request-${r.id}`}>
                  <td data-label={t('fileSettings.request')} className="num">{r.id}</td>
                  <td data-label={t('fileSettings.status')}><span className={`chip ${r.status === 'APPROVED' ? 'chip-on' : r.status === 'SUBMITTED' ? 'chip-status-soft-closed' : 'chip-off'}`}>{r.status === 'SUBMITTED' ? `Waiting for ${step}` : r.status.charAt(0) + r.status.slice(1).toLowerCase()}</span></td>
                  <td data-label={t('fileSettings.what')}><code>{Object.keys(r.payload.changes).join(', ')}</code></td>
                  <td data-label={t('fileSettings.reason')}><Truncate text={r.reason} lines={2} /></td>
                  <td data-label={t('fileSettings.by')}>{r.requestedBy}</td>
                  <td data-label={t('auditExplorer.when')}>{formatDateTime(r.requestedAt)}</td>
                  <td>
                    {mine && (
                      <>
                        <button type="button" className="link" disabled={act.isPending} onClick={() => decide(r, 'approve')} aria-label={`Approve request ${r.id}`}><Truncate text={t('fileSettings.approve')} /></button>
                        <button type="button" className="link" disabled={act.isPending} onClick={() => decide(r, 'reject')} aria-label={`Reject request ${r.id}`}><Truncate text={t('fileSettings.reject')} /></button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p role="status" className="notice">{message}</p>
    </section>
  );
}

export default function FileSettingsPage({ session }) {
  const tt = useT('core');
  usePageTitle(tt('fileSettings.fileStorageSettings'));
  const overview = useFileOverview();
  const settings = useFileSettings();
  const rescan = useRescanFile();
  const request = useRequestFileSettingsChange();
  const canConfigure = can(session, 'core.files.configure');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const s = settings.data?.settings;

  const submit = async (f) => {
    setError(null);
    const allowed = settings.data.types.map((t) => t.extension).filter((e) => f.get(`ext-${e}`) === 'on');
    const changes = {
      allowedExtensions: allowed,
      maxSizeMb: Object.fromEntries(CATEGORIES.map((c) => [c, Number(f.get(`size-${c}`))])),
      retention: Object.fromEntries(CATEGORIES.map((c) => [c, String(f.get(`ret-${c}`))])),
      urlTtlSeconds: Number(f.get('ttl')),
    };
    const firstType = dialog.current?.querySelector('input[type="checkbox"]');
    if (!allowed.length) {
      setError({ form: tt('fileSettings.typeRequired'), fields: { extensions: tt('fileSettings.typeRequired') } });
      firstType?.focus();
      return;
    }
    const sameTypes = allowed.length === s.allowedExtensions.length && allowed.every((ext) => s.allowedExtensions.includes(ext));
    const sameCategories = CATEGORIES.every((category) =>
      changes.maxSizeMb[category] === s.maxSizeMb[category] && changes.retention[category] === s.retention[category]);
    if (sameTypes && sameCategories && changes.urlTtlSeconds === s.urlTtlSeconds) {
      setError({ form: tt('fileSettings.changeRequired'), fields: {} });
      firstType?.focus();
      return;
    }
    try {
      await request.mutateAsync({ changes, reason: String(f.get('reason')) });
      dialog.current?.close();
      setNotice('Change sent for approval by the IT Administrator. The settings stay as they are until it is approved.');
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  const exportSettings = () => downloadCsv('file-settings.json', JSON.stringify(s, null, 2), 'application/json;charset=utf-8');
  const doRescan = async (id) => {
    setNotice(tt('fileSettings.queueingScan'));
    try {
      await rescan.mutateAsync(id);
      setNotice('The file was queued for another scan.');
    } catch (err) {
      setNotice(err.message);
    }
  };

  return (
    <section data-setup-page="" className="file-settings-page" aria-labelledby="page-title" onInput={() => { if (error) setError(null); }}>
      <nav aria-label={tt('fileSettings.breadcrumb')} className="breadcrumb">{tt('fileSettings.administrationConfigurationFileStorage')}</nav>
      <PageHeader id="page-title" title={tt('fileSettings.fileStorageSettings')} actions={<><button type="button" className="btn" onClick={exportSettings} disabled={!s}><Truncate text={tt('fileSettings.exportSettings')} /></button><button type="button" className="btn btn-primary" disabled={!canConfigure || !s} title={canConfigure ? '' : tt('fileSettings.needsCoreFilesConfigure')} onClick={() => { setError(null); dialog.current?.showModal(); }}><Truncate text={tt('fileSettings.requestAChange')} /></button></>} subtitle={tt('fileSettings.whichFilesMayBe')} />
      <p role="status" className="notice">{notice}</p>

      <QueryState query={overview} what={tt('ui.theFileOverview')} permission="core.files.admin" />
      {overview.data && (
        <>
          <KpiRow role="group" aria-label={tt('fileSettings.scanStatus')}>
            <Tile label={tt('fileSettings.cleanFiles')} value={overview.data.statuses.CLEAN.files} status="ok" hint={mb(overview.data.statuses.CLEAN.bytes)} testId="tile-clean" />
            <Tile label={tt('fileSettings.waitingForScan')} value={overview.data.statuses.PENDING.files} status={overview.data.statuses.PENDING.files > 0 ? 'warn' : 'ok'} testId="tile-pending" />
            <Tile label={tt('fileSettings.quarantined')} value={overview.data.statuses.INFECTED.files} status={overview.data.statuses.INFECTED.files > 0 ? 'error' : 'ok'} testId="tile-infected" />
            <Tile label={tt('fileSettings.scanFailed')} value={overview.data.statuses.ERROR.files} status={overview.data.statuses.ERROR.files > 0 ? 'error' : 'ok'} testId="tile-error" />
            <Tile label={tt('fileSettings.uploadsInProgress')} value={overview.data.openUploads} />
          </KpiRow>
          <p className={overview.data.clamAvConnected ? 'muted' : 'state state-warn'} data-testid="scanner-note">{tt('fileSettings.storage')}{' '}<strong>{overview.data.storage}</strong>{tt('fileSettings.scanners')}{' '}<strong>{overview.data.scanners.join(', ')}</strong>.{' '}
            {overview.data.clamAvConnected ? tt('fileSettings.clamavIsConnected') : tt('fileSettings.onlyTheBuiltIn')}
          </p>
          {overview.data.byCategory.length > 0 && (
            <CollectionTable t={tt} title={tt('fileSettings.storedFilesByCategory')} rows={overview.data.byCategory}
              fields={byCategoryFields}>
              {(c) => <tr key={c.category}><td data-label={tt('fileSettings.category')}>{c.category}</td><td data-label={tt('fileSettings.files')} className="num">{c.files}</td><td data-label={tt('fileSettings.size')} className="num">{mb(c.bytes)}</td></tr>}
            </CollectionTable>
          )}
          <h2>{tt('fileSettings.filesNeedingAttention')}</h2>
          {overview.data.attention.length === 0 ? <p className="muted">{tt('fileSettings.noQuarantinedFilesFailed')}</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('fileSettings.quarantinedFailedOrStuck')}>
              <table>
                <caption className="sr-only">{tt('fileSettings.quarantinedFailedOrStuck')}</caption>
                <thead><tr><th>{tt('fileSettings.file')}</th><th>{tt('fileSettings.record')}</th><th>{tt('fileSettings.result')}</th><th>{tt('fileSettings.uploadedBy')}</th><th>{tt('fileSettings.whenIst')}</th><th /></tr></thead>
                <tbody>
                  {overview.data.attention.map((f) => (
                    <tr key={f.id} data-testid={`attention-${f.name}`}>
                      <td data-label={tt('fileSettings.file')}><Truncate text={f.name} /></td><td data-label={tt('fileSettings.record')}>{f.linkedEntity} {f.linkedId}</td>
                      <td data-label={tt('fileSettings.result')}><span className="chip chip-status-closed">{f.scanStatus === 'INFECTED' ? tt('fileSettings.quarantined') : f.scanStatus === 'ERROR' ? tt('fileSettings.scanFailed') : tt('fileSettings.waiting')}</span><div className="muted small">{f.scanDetail}</div></td>
                      <td data-label={tt('fileSettings.uploadedBy')}>{f.uploadedBy}</td><td data-label={tt('auditExplorer.when')}>{formatDateTime(f.uploadedAt)}</td>
                      <td>{f.canRescan && <button type="button" className="link" disabled={rescan.isPending} onClick={() => doRescan(f.id)} aria-label={`Scan ${f.name} again`}><Truncate text={tt('fileSettings.scanAgain')} /></button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <h2>{tt('fileSettings.currentSettings')}</h2>
      <QueryState query={settings} what={tt('ui.theFileSettings')} permission="core.files.admin" />
      {s && (
        <div data-testid="current-settings">
          <p className="muted small">{settings.data.custom ? `Customised (version ${settings.data.version}).` : tt('fileSettings.defaultsNoChangeHas')}{' '}{tt('fileSettings.downloadLinksLast')}{' '}<strong>{tt('fileSettings.seconds', { urlTtlSeconds: s.urlTtlSeconds ?? '' })}</strong>.</p>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('fileSettings.sizeLimitAndRetention')}>
            <table>
              <caption className="sr-only">{tt('fileSettings.sizeLimitAndRetention')}</caption>
              <thead><tr><th>{tt('fileSettings.category')}</th><th className="num">{tt('fileSettings.sizeLimitMb')}</th><th>{tt('fileSettings.retentionClass')}</th><th>{tt('fileSettings.allowedTypes')}</th></tr></thead>
              <tbody>
                {CATEGORIES.map((c) => (
                  <tr key={c} data-testid={`setting-${c}`}>
                    <td data-label={tt('fileSettings.category')}>{c}</td><td data-label={tt('fileSettings.sizeLimitMb')} className="num">{s.maxSizeMb[c]}</td><td data-label={tt('numbering.retention')}>{s.retention[c]}</td>
                    <td data-label={tt('fileSettings.allowedTypes')}><span className="file-type-list">{settings.data.types.filter((t) => t.category === c).map((t) => <span key={t.extension} className={`chip ${s.allowedExtensions.includes(t.extension) ? 'chip-on' : 'chip-off'}`} title={s.allowedExtensions.includes(t.extension) ? tt('fileSettings.allowed') : tt('fileSettings.notAllowed')}>.{t.extension}</span>)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Requests session={session} />

      <FormDialog dialogRef={dialog} title={tt('fileSettings.requestAChangeTo')} error={error} busy={request.isPending} submitLabel={tt('securitySettings.sendForApproval')} onSubmit={submit}>
        {s && (
          <>
            <fieldset aria-invalid={error?.fields?.extensions ? true : undefined} aria-describedby={error?.fields?.extensions ? 'file-extensions-error' : undefined}>
              <legend>{tt('fileSettings.allowedFileTypes')}</legend>
              <div className="checks">
                {settings.data.types.map((t) => <label key={t.extension} className="check"><input type="checkbox" name={`ext-${t.extension}`} defaultChecked={s.allowedExtensions.includes(t.extension)} /> .{t.extension}</label>)}
              </div>
              <FieldError error={error} name="extensions" id="file-extensions-error" />
              <FieldError error={error} name="changes" />
            </fieldset>
            {CATEGORIES.map((c) => (
              <div className="row" key={c}>
                <Field label={`${c} size limit (MB)`} name="changes" error={null}><input name={`size-${c}`} type="number" min="1" max={settings.data.hardCeilingMb} defaultValue={s.maxSizeMb[c]} required /></Field>
                <Field label={`${c} retention class`} name="changes" error={null}>
                  <select name={`ret-${c}`} defaultValue={s.retention[c]}>{RETENTION.map((r) => <option key={r}>{r}</option>)}</select>
                </Field>
              </div>
            ))}
            <Field label={tt('fileSettings.downloadLinkLifeSeconds')} name="changes" error={null} hint={tt('ui.30To3600')}><input name="ttl" type="number" min="30" max="3600" defaultValue={s.urlTtlSeconds} required /></Field>
          </>
        )}
      </FormDialog>
    </section>
  );
}
