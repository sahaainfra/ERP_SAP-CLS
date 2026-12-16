import { Skeleton } from '../../../platform/feedback/states.jsx';
import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../../platform/api/index.js';
import { fetchAllFlags, useFeatureFlag, useFlagChangeAction, useFlagChanges, useGoLiveMatrix, useFlagKeys, useFlagList, useSetFlag } from '../api/index.js';
import { formatDateTime, levelLabel, toCsv } from '../../../platform/format.js';
import './FlagsPage.css';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const gapsFields = [
  { key: 'key', label: 'flags.flag', value: row => [row.key, row.description].join(' ') },
  { key: 'part', label: 'flags.golive.part' },
  { key: 'goLive', label: 'flags.golive.target', type: 'status' },
  { key: 'enabled', label: 'flags.golive.now', type: 'boolean' },
  { key: 'gap', label: 'flags.golive.gap', type: 'status' },
];

const ENVIRONMENTS = ['development', 'test', 'staging', 'production'];

function exportScope(row) {
  if (row.level === 'project') return `Company ${row.companyId} / Project ${row.projectId}`;
  if (row.level === 'company') return `Company ${row.companyId}`;
  if (row.level === 'environment') return row.environment;
  return 'All environments';
}

function scopeText(row, t) {
  if (row.level === 'project') return t('notice.project', { company: row.companyId, project: row.projectId });
  if (row.level === 'company') return t('notice.company', { company: row.companyId });
  if (row.level === 'environment') return row.environment;
  return t('notice.allEnvironments');
}

function ErrorBox({ error, onRetry }) {
  const t = useT('core');
  return (
    <div className="state state-error" role="alert">
      <h2>{t('flags.couldNotLoadThe')}</h2>
      <p>{error.message}</p>
      {error.correlationId && <p className="muted">{t('flags.correlationId')}{' '}<code>{error.correlationId}</code></p>}
      <button type="button" className="btn" onClick={onRetry}><Truncate text={t('flags.tryAgain')} /></button>
    </div>
  );
}

function ReasonDialog({ dialogRef, title, children, onSubmit, error, busy, submitLabel }) {
  const t = useT('core');
  const titleId = useId();
  const reasonErrorId = useId();
  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby={titleId} onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onSubmit(new FormData(e.currentTarget));
        }}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
        <label className="field">
          <span>{t('flags.reasonRequiredMin5')}</span>
          <textarea name="reason" rows="3" required minLength={5} maxLength={500} aria-describedby={error?.reason ? reasonErrorId : undefined} aria-invalid={Boolean(error?.reason)} />
          {error?.reason && <span id={reasonErrorId} className="field-error" role="alert">{error.reason}</span>}
        </label>
        {error?.form && (
          <p className="field-error" role="alert">
            {error.form}
            {error.correlationId && <>{' '}{t('flags.correlationId2')}{' '}<code>{error.correlationId}</code>)</>}
          </p>
        )}
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={() => dialogRef.current?.close()}><Truncate text={t('flags.cancel')} /></button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t('flags.saving') : submitLabel}</button>
        </div>
      </form>
    </dialog>
  );
}

function dialogError(err) {
  if (!(err instanceof ApiError)) return { form: 'Something went wrong. Try again.' };
  const fieldMsg = (name) => err.details.find((d) => d.field === name)?.message;
  return {
    reason: fieldMsg('reason'),
    form: err.details.length && fieldMsg('reason') && err.details.length === 1 ? null : err.message,
    correlationId: err.correlationId,
  };
}

/** Audit AUD-DEF-009: in staging and production a flag change waits for a second person (an IT administrator; for a financial or security flag
 * the CFO or a director too). Shown only when there are changes; an approver approves or rejects, the requester may cancel. */
function PendingChanges({ session }) {
  const t = useT('core');
  const me = String(session?.user ?? session?.username ?? '').toLowerCase();
  const canApprove = session?.permissions?.includes('core.flag.approve');
  const changes = useFlagChanges();
  const act = useFlagChangeAction();
  const [error, setError] = useState(null);
  const rows = changes.data ?? [];
  if (!rows.length) return null;
  const run = async (row, action, decision) => {
    setError(null);
    let note; let reason;
    if (decision === 'REJECT') { note = window.prompt(`Why is ${row.docNo} rejected?`) ?? ''; if (note.trim().length < 5) { setError('Say in a few words why the change is rejected.'); return; } }
    if (action === 'cancel') { reason = window.prompt(`Why is ${row.docNo} cancelled?`) ?? ''; if (reason.trim().length < 5) { setError('Say in a few words why the request is cancelled.'); return; } }
    try { await act.mutateAsync({ id: row.id, action, decision, note, reason }); } catch (err) { setError(err?.message ?? 'The change could not be saved.'); }
  };
  return (
    <section aria-labelledby="flag-changes-title" className="card" data-testid="flag-changes">
      <h2 id="flag-changes-title">{t('flags.changesWaitingForApproval')}</h2>
      <p className="muted">{t('flags.inStagingAndProduction')}</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>{t('flags.request')}</th><th>{t('flags.flag')}</th><th>{t('flags.scope')}</th><th>{t('flags.newValue')}</th><th>{t('flags.area')}</th><th>{t('flags.reason')}</th><th>{t('flags.askedBy')}</th><th>{t('flags.status')}</th><th><span className="sr-only">{t('flags.actions')}</span></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} data-testid="flag-change" data-status={r.status}>
            <td data-label={t('flags.request')}>{r.docNo}</td><td data-label={t('flags.flag')}><code>{r.key}</code></td><td data-label={t('flags.scope')}>{levelLabel[r.level] ?? r.level}{r.projectId ? ` ${r.projectId}` : ''}</td>
            <td data-label={t('flags.newValue')}>{r.enabled ? t('flags.on') : t('flags.off')}</td><td data-label={t('flags.area')}>{r.area.toLowerCase()}</td><td data-label={t('flags.reason')}><Truncate text={r.reason} lines={2} /></td><td data-label={t('flags.askedBy')}>{r.requestedBy}</td>
            <td data-label={t('flags.status')}>{r.status === 'PENDING' && r.firstApprovedBy ? `PENDING (approved by ${r.firstApprovedBy})` : r.status}</td>
            <td data-label={t('flags.actions')}>{r.status === 'PENDING' && (<span className="actions-row">
              {canApprove && String(r.requestedBy).toLowerCase() !== me && <><button type="button" className="btn btn-primary btn-small" disabled={act.isPending} onClick={() => run(r, 'decide', 'APPROVE')} data-testid="flag-change-approve"><Truncate text={t('flags.approve')} /></button>
                <button type="button" className="btn btn-small" disabled={act.isPending} onClick={() => run(r, 'decide', 'REJECT')} data-testid="flag-change-reject"><Truncate text={t('flags.reject')} /></button></>}
              {String(r.requestedBy).toLowerCase() === me && <button type="button" className="btn btn-small" disabled={act.isPending} onClick={() => run(r, 'cancel')} data-testid="flag-change-cancel"><Truncate text={t('flags.cancel')} /></button>}
            </span>)}</td>
          </tr>))}
        </tbody>
      </table></div>
    </section>
  );
}

/** PACK-70 (ff.core.pack70): what the company still has to switch on or off before go-live, the flags on whose dependencies are off,
 * and the flags that have been on everywhere long enough to become code. Hidden while the flag is off (the server answers 404). */
const GAP_ORDER = { DEPENDENCY: 0, ENABLE: 1, DISABLE: 2 };
function GoLiveMatrix() {
  const t = useT('core');
  const q = useGoLiveMatrix();
  if (q.error?.status === 404 || q.isPending) return null;
  if (q.isError) return <ErrorBox error={q.error} onRetry={q.refetch} />;
  const m = q.data; const gaps = m.rows.filter((r) => r.gap).sort((a, b) => GAP_ORDER[a.gap] - GAP_ORDER[b.gap] || a.key.localeCompare(b.key));
  return (
    <section aria-labelledby="golive-title" className="card" data-testid="flag-golive" data-ready={m.summary.ready ? '1' : '0'}>
      <h2 id="golive-title">{t('flags.golive.title')}</h2>
      <p className="muted">{t('flags.golive.body', { env: m.environment })}</p>
      <ul className="inline-list" data-testid="golive-summary">
        <li>{t('flags.golive.flags', { n: m.summary.flags })}</li><li>{t('flags.golive.toEnable', { n: m.summary.toEnable })}</li>
        <li>{t('flags.golive.toDisable', { n: m.summary.toDisable })}</li><li>{t('flags.golive.dependency', { n: m.summary.dependencyGaps })}</li>
        <li>{t('flags.golive.approved', { n: m.summary.approved, total: m.summary.flags })}</li>
      </ul>
      {gaps.length === 0 ? <p data-testid="golive-ready">{t('flags.golive.ready')}</p> : (
        <CollectionTable t={t} title={t('flags.golive.title')} rows={gaps}
          fields={gapsFields} className="data-table" testId="golive-gaps">
          {(r) => (
              <tr key={r.key} data-testid="golive-gap" data-gap={r.gap}>
                <td data-label={t('flags.flag')}><code>{r.key}</code>{r.description ? <div className="muted small">{r.description}</div> : null}</td>
                <td data-label={t('flags.golive.part')}>{r.part ?? '—'}</td>
                <td data-label={t('flags.golive.target')}>{t(`flags.golive.level.${r.goLive}`)}{r.decision === 'PROPOSED' ? ` (${t('flags.golive.proposed')})` : ''}</td>
                <td data-label={t('flags.golive.now')}>{r.enabled ? t('flags.on') : t('flags.off')}</td>
                <td data-label={t('flags.golive.gap')}>{t(`flags.golive.gap.${r.gap}`)}{r.dependenciesOff.length ? <div className="small">{r.dependenciesOff.join(', ')}</div> : null}</td>
              </tr>)}
        </CollectionTable>)}
      {m.retireCandidates.length > 0 && <>
        <h3>{t('flags.golive.retireTitle')}</h3>
        <p className="muted small">{t('flags.golive.retireBody', { days: m.retireAfterDays })}</p>
        <ul data-testid="golive-retire">{m.retireCandidates.map((r) => <li key={r.key}><code>{r.key}</code> — {t('flags.golive.onSince', { d: r.onSince })}</li>)}</ul>
      </>}
    </section>
  );
}

export default function FlagsPage({ session }) {
  const t = useT('core');
  const canConfigure = session?.permissions?.includes('core.flag.configure');
  const pageFlag = useFeatureFlag('ff.prog.p0002');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = useFlagList({ page, q });
  const setFlag = useSetFlag();
  const [target, setTarget] = useState(null);
  const [formError, setFormError] = useState(null);
  const [notice, setNotice] = useState('');
  const toggleDialog = useRef(null);
  const addDialog = useRef(null);
  const [level, setLevel] = useState('company');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  // The shape the template below renders: loading, forbidden, error or ready.
  const state = query.isError
    ? { status: query.error.status === 403 ? 'forbidden' : 'error', rows: [], meta: null, error: query.error }
    : query.data
      ? { status: 'ready', rows: query.data.data, meta: query.data.meta, error: null }
      : { status: 'loading', rows: [], meta: null, error: null };
  const load = () => query.refetch();
  const saving = setFlag.isPending;

  useEffect(() => {
    document.title = t('flags.pageTitle');
  }, [t]);

  const save = async (key, scope, enabled, form, version, dialog) => {
    setFormError(null);
    try {
      const out = await setFlag.mutateAsync({ key, scope, enabled, reason: String(form.get('reason') ?? ''), version });
      dialog.current?.close();
      // staging and production: a second person approves the change first (audit AUD-DEF-009); it waits in their approvals
      const values = { key, state: enabled ? t('flags.on') : t('flags.off'), scope: scopeText(scope, t) };
      if (out?.data?.pending) setNotice(t('notice.flagRequest', { ...values, number: out.data.request.docNo }));
      else setNotice(t('notice.flagSaved', values));
    } catch (err) {
      setFormError(dialogError(err));
    }
  };

  const openToggle = (row) => {
    toggleDialog.current.querySelector('form').reset();
    setTarget(row);
    setFormError(null);
    toggleDialog.current?.showModal();
  };

  const submitToggle = (form) => {
    const row = target;
    const scope = { level: row.level, environment: row.environment ?? undefined, companyId: row.companyId ?? undefined, projectId: row.projectId ?? undefined };
    return save(row.key, scope, !row.enabled, form, row.version, toggleDialog);
  };

  const submitAdd = (form) => {
    const scope = { level };
    if (level === 'environment') scope.environment = String(form.get('environment'));
    if (level === 'company' || level === 'project') scope.companyId = Number(form.get('companyId'));
    if (level === 'project') scope.projectId = Number(form.get('projectId'));
    return save(String(form.get('key')), scope, form.get('enabled') === 'on', form, undefined, addDialog);
  };

  const exportCsv = async () => {
    setExporting(true);
    setExportError('');
    try {
      const all = await fetchAllFlags(q);
      const csv = toCsv(
        ['Key', 'Level', 'Scope', 'Value', 'Default', 'Changed by', 'Changed at (IST)', 'Version', 'Last reason'],
        all.map((r) => [r.key, levelLabel[r.level], exportScope(r), r.enabled ? 'ON' : 'OFF', r.defaultEnabled ? 'ON' : 'OFF', r.changedBy, formatDateTime(r.changedAt), r.version, r.remarks]),
      );
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'feature-flags.csv' });
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err.message || t('flags.exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  const allKeys = useFlagKeys();
  const keys = allKeys.data ?? [...new Set(state.rows.map((r) => r.key))];

  return (
    <section data-setup-page="" className="feature-flags-page" aria-labelledby="page-title">
      <nav aria-label={t('flags.breadcrumb')} className="breadcrumb">{t('flags.administrationSystemFeatureFlags')}</nav>
      <PageHeader id="page-title" title={t('flags.featureFlags')} actions={<><span className={`chip ${pageFlag ? 'chip-on' : 'chip-off'}`} data-testid="page-flag-chip">{t('flags.ffProgP0002Is')}{' '}{pageFlag ? t('flags.on') : t('flags.off')}{' '}{t('flags.forYourCompany')}</span></>} subtitle={t('flags.aFlagResolvesProject')} />

      <div className="toolbar">
        <label className="field field-inline">
          <span className="sr-only">{t('flags.searchFlags')}</span>
          <input type="search" placeholder={t('flags.searchKeyOrDescription')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </label>
        <button type="button" className="btn" onClick={exportCsv} disabled={exporting || state.status !== 'ready'}>{t(exporting ? 'flags.exporting' : 'flags.exportCsv')}</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canConfigure}
          title={canConfigure ? '' : t('flags.yourRoleDoesNot')}
          onClick={() => { setFormError(null); setLevel('company'); addDialog.current.querySelector('form').reset(); addDialog.current.showModal(); }}
        ><Truncate text={t('flags.addOverride')} /></button>
      </div>
      {exportError && <p role="alert">{t('flags.exportFailed')} {exportError}</p>}
      <p role="status" className="notice">{notice}</p>
      <PendingChanges session={session} />
      <GoLiveMatrix />

      {state.status === 'loading' && (
        <Skeleton rows={5} label={t('flags.loadingFeatureFlags')} />
      )}
      {state.status === 'forbidden' && (
        <div className="state" role="alert">
          <h2>{t('flags.youDoNotHave')}</h2>
          <p>{t('flags.viewingFlagsNeedsThe')}</p>
        </div>
      )}
      {state.status === 'error' && <ErrorBox error={state.error} onRetry={load} />}
      {state.status === 'ready' && state.rows.length === 0 && (
        <div className="state">
          <h2>{t('flags.noFlagsMatch')}</h2>
          <p>{q ? t('flags.nothingMatchesThatSearch') : t('flags.noFlagsHaveBeen')}</p>
          {q && <button type="button" className="btn" onClick={() => setQ('')}><Truncate text={t('flags.clearSearch')} /></button>}
        </div>
      )}
      {state.status === 'ready' && state.rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>{t('flags.flag')}</th><th>{t('flags.level')}</th><th>{t('flags.scope')}</th><th>{t('flags.value')}</th><th>{t('flags.lastChange')}</th><th className="num">{t('flags.ver')}</th></tr>
              </thead>
              <tbody>
                {state.rows.map((r) => (
                  <tr key={r.id} data-testid={`row-${r.key}-${r.level}-${r.environment ?? r.companyId ?? 'all'}-${r.projectId ?? ''}`}>
                    <td data-label={t('flags.flag')}><code>{r.key}</code><div className="muted small">{r.description}</div></td>
                    <td data-label={t('flags.level')}>{levelLabel[r.level]}</td>
                    <td data-label={t('flags.scope')}>{scopeText(r, t)}</td>
                    <td data-label={t('flags.value')}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={r.enabled}
                        aria-label={`${r.key} ${scopeText(r, t)}: ${r.enabled ? 'ON' : 'OFF'}`}
                        className={`switch ${r.enabled ? 'switch-on' : ''}`}
                        disabled={!canConfigure}
                        title={canConfigure ? t('flags.toggleWithAReason') : t('flags.yourRoleDoesNot')}
                        onClick={() => openToggle(r)}
                      >
                        <span className="switch-label">{r.enabled ? t('flags.on') : t('flags.off')}</span>
                      </button>
                    </td>
                    <td data-label={t('flags.lastChange')}>
                      {r.changedBy ? <>{r.changedBy}<div className="muted small">{formatDateTime(r.changedAt)}{r.remarks ? ` - ${r.remarks}` : ''}</div></> : <span className="muted">{t('flags.neverChanged')}</span>}
                    </td>
                    <td data-label={t('flags.ver')} className="num">{r.version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <span>{t('flags.flagRowsPageOf', { total: state.meta.total ?? '', page: state.meta.page ?? '', totalPages: state.meta.totalPages ?? '' })}</span>
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={t('flags.previous')} /></button>
            <button type="button" className="btn" disabled={page >= state.meta.totalPages} onClick={() => setPage(page + 1)}><Truncate text={t('flags.next')} /></button>
          </div>
        </>
      )}

      <ReasonDialog dialogRef={toggleDialog} title={target ? `Turn ${target.enabled ? 'OFF' : 'ON'} ${target.key}` : ''} onSubmit={submitToggle} error={formError} busy={saving} submitLabel={t('ui.confirmChange')}>
        {target && <p>{t('flags.scope2')}{' '}<strong>{levelLabel[target.level]} - {scopeText(target, t)}</strong>{t('flags.thisIsWrittenTo')}</p>}
      </ReasonDialog>

      <ReasonDialog dialogRef={addDialog} title={t('flags.addAFlagOverride')} onSubmit={submitAdd} error={formError} busy={saving} submitLabel={t('ui.saveOverride')}>
        <label className="field">
          <span>{t('flags.flag')}</span>
          <select name="key" required>{keys.map((k) => <option key={k}>{k}</option>)}</select>
        </label>
        <label className="field">
          <span>{t('flags.level')}</span>
          <select name="level" value={level} onChange={(event) => setLevel(event.target.value)}>
            <option value="environment">{t('flags.environmentDefault')}</option>
            <option value="company">{t('flags.companyOverride')}</option>
            <option value="project">{t('flags.projectOverride')}</option>
          </select>
        </label>
        <label className="field" hidden={level !== 'environment'}><span>{t('flags.environmentEnvironmentLevel')}</span>
          <select name="environment" disabled={level !== 'environment'}>{ENVIRONMENTS.map((e) => <option key={e}>{e}</option>)}</select>
        </label>
        <label className="field" hidden={level === 'environment'}><span>{t('flags.companyIdCompanyAnd')}</span>
          <input name="companyId" disabled={level === 'environment'} required type="number" min="1" defaultValue={session?.companyId ?? ''} />
        </label>
        <label className="field" hidden={level !== 'project'}><span>{t('flags.projectIdProjectLevel')}</span>
          <input name="projectId" disabled={level !== 'project'} required type="number" min="1" />
        </label>
        <label className="check"><input name="enabled" type="checkbox" />{' '}{t('flags.enabled')}</label>
      </ReasonDialog>
    </section>
  );
}
