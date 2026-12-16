import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { useEffect, useRef, useMemo, useState } from 'react';
import { useActOnRequest, useChangeRequests, useCronPreview, useRequestScheduleChange, useSchedules } from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, QueryState, can, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { cronProblem } from '../../../../shared/cron.js';
import './SchedulesPage.css';
import { useT } from '../../../platform/i18n/index.js';

function Pending({ session }) {
  const t = useT('core');
  const requests = useChangeRequests({ status: 'SUBMITTED', type: 'schedule_change' });
  const act = useActOnRequest();
  const [message, setMessage] = useState('');
  const rows = requests.data?.data ?? [];
  const roles = [session?.roles ?? []].flat().join(',').split(',');
  const decide = async (r, action) => {
    setMessage('');
    try {
      await act.mutateAsync({ id: r.id, action, comment: action === 'reject' ? 'Not approved' : 'Approved', version: r.version });
      setMessage(action === 'approve' ? t('approvals.appliedNotice', { id: r.id }) : t('approvals.rejectedNotice', { id: r.id }));
    } catch (err) {
      setMessage(errorInfo(err).form);
    }
  };
  if (requests.isError) return <QueryState query={requests} what={t('ui.pendingScheduleChanges')} permission="core.requests.view" />;
  if (rows.length === 0 && !message) return null;
  return (
    <section aria-labelledby="pending-title" className="card">
      <h2 id="pending-title">{t('schedules.scheduleChangesWaitingFor')}</h2>
      <ul className="plain">
        {rows.map((r) => {
          const step = r.chain[r.currentStep - 1];
          const mine = roles.includes(step) && r.requestedBy !== session?.user;
          return (
            <li key={r.id} data-testid={`schedule-request-${r.id}`}>
              <strong>{r.title}</strong>: <code>{r.payload.from.cron}</code> {r.payload.from.enabled ? t('schedules.on') : t('schedules.off')} &rarr; <code>{r.payload.changes.cron ?? r.payload.from.cron}</code> {(r.payload.changes.enabled ?? r.payload.from.enabled) ? t('schedules.on') : t('schedules.off')}
              <div className="muted small">{t('schedules.requestedByWaitingFor', { reason: r.reason ?? '', requestedBy: r.requestedBy ?? '', step: step ?? '' })}</div>
              {mine && (
                <div className="actions">
                  <button type="button" className="btn btn-primary" disabled={act.isPending} onClick={() => decide(r, 'approve')}><Truncate text={t('schedules.approve')} /></button>
                  <button type="button" className="btn" disabled={act.isPending} onClick={() => decide(r, 'reject')}><Truncate text={t('schedules.reject')} /></button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p role="status" className="notice">{message}</p>
    </section>
  );
}

export default function SchedulesPage({ session }) {
  const tt = useT('core');
  const columns = useMemo(() => [
    { key: 'code', label: tt('schedules.schedule'), value: s => [s.code, s.description].join(' ') },
    { key: 'cron', label: tt('schedules.cron') },
    { key: 'jobType', label: tt('schedules.job') },
    { key: 'enabled', label: tt('schedules.status'), type: 'status', order: ['true', 'false'], labels: { true: tt('schedules.enabled'), false: tt('schedules.disabled') } },
    { key: 'lastRunAt', label: tt('schedules.lastRunIst'), type: 'date' },
    { key: 'nextRunAt', label: tt('schedules.nextRunIst'), type: 'date', value: s => s.enabled ? s.nextRunAt : null },
  ], [tt]);
  usePageTitle(tt('schedules.scheduledJobs2'));
  const schedules = useSchedules();
  const requestChange = useRequestScheduleChange();
  const canManage = can(session, 'core.schedule.manage');
  const [target, setTarget] = useState(null);
  const [cron, setCron] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const cronInput = useRef(null);

  // The preview asks the server (same cron code as the scheduler) once typing pauses.
  useEffect(() => {
    const t = setTimeout(() => setTyped(cron), 300);
    return () => clearTimeout(t);
  }, [cron]);
  const preview = useCronPreview(typed);

  const open = (s) => {
    setTarget(s);
    setCron(s.cron);
    setTyped(s.cron);
    setError(null);
    dialog.current?.showModal();
  };
  const submit = async (f) => {
    setError(null);
    const problem = cronProblem(cron.trim());
    if (problem) {
      setError({ form: problem, fields: { 'changes.cron': problem } });
      cronInput.current?.focus();
      return;
    }
    const changes = {};
    if (cron.trim() !== target.cron) changes.cron = cron.trim();
    const enabled = f.get('enabled') === 'on';
    if (enabled !== target.enabled) changes.enabled = enabled;
    if (!Object.keys(changes).length) {
      setError({ form: tt('schedules.changeRequired') });
      cronInput.current?.focus();
      return;
    }
    try {
      await requestChange.mutateAsync({ id: target.id, changes, reason: String(f.get('reason')) });
      dialog.current?.close();
      setNotice(tt('schedules.submitted', { code: target.code }));
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  return (
    <section data-setup-page="" className="schedule-page" aria-labelledby="page-title">
      <nav aria-label={tt('schedules.breadcrumb')} className="breadcrumb">{tt('schedules.administrationOperationsScheduledJobs')}</nav>
      <PageHeader id="page-title" title={tt('schedules.scheduledJobs2')} subtitle={<>{tt('schedules.timesAreIndianStandard')}{' '}<Link to="/admin/operations/jobs">{tt('schedules.seeTheJobsThey')}</Link></>} />
      <p role="status" className="notice">{notice}</p>
      <QueryState query={schedules} what={tt('ui.schedules')} permission="core.schedule.view" />
      {schedules.data?.length === 0 && <EmptyState title={tt('schedules.noSchedules')} message={tt('schedules.noModuleHasRegistered')} />}
      {schedules.data?.length > 0 && (
        <PlainTable title={tt('schedules.scheduledJobs')} rows={schedules.data} columns={columns} actions={tt('schedules.requestChange')}>
          {(s) => (
            <tr key={s.id} data-testid={`schedule-${s.code}`}>
              <td data-label={tt('schedules.schedule')}><code>{s.code}</code><div className="muted small">{s.description}</div></td>
              <td data-label={tt('schedules.cron')}><code>{s.cron}</code></td>
              <td data-label={tt('schedules.job')}><code>{s.jobType}</code></td>
              <td data-label={tt('schedules.status')}><span className={`chip ${s.enabled ? 'chip-on' : 'chip-off'}`}>{s.enabled ? tt('schedules.enabled') : tt('schedules.disabled')}</span></td>
              <td data-label={tt('schedules.lastRunIst')}>{s.lastRunAt ? formatDateTime(s.lastRunAt) : tt('schedules.never')}</td>
              <td data-label={tt('schedules.nextRunIst')}>{s.enabled && s.nextRunAt ? formatDateTime(s.nextRunAt) : '-'}</td>
              <td>{canManage && <button type="button" className="link" aria-label={tt('schedules.requestFor', { code: s.code })} onClick={() => open(s)}><Truncate text={tt('schedules.requestChange')} /></button>}</td>
            </tr>
          )}
        </PlainTable>
      )}

      {can(session, 'core.requests.view') && <Pending session={session} />}

      <FormDialog dialogRef={dialog} title={target ? tt('schedules.changeTitle', { code: target.code }) : ''} error={error} busy={requestChange.isPending} submitLabel={tt('securitySettings.sendForApproval')} onSubmit={submit}>
        {target && (
          <>
            <Field label={tt('schedules.cronExpression')} name="changes.cron" error={error} hint={tt('ui.minuteHourDayOfMonthMonth')}>
              <input ref={cronInput} key={target.id} name="changes.cron" defaultValue={target.cron} onChange={(e) => { setCron(e.target.value); setError(null); }} required />
            </Field>
            <div id="cron-preview" className="preview" aria-live="polite" data-testid="cron-preview">
              {typed === cron && preview.isError && <span className="field-error">{preview.error.message}</span>}
              {typed === cron && preview.data && <>{tt('schedules.nextRunsIst')}{' '}<ul className="plain">{preview.data.nextRuns.map((t) => <li key={t}>{formatDateTime(t)}</li>)}</ul></>}
              {(typed !== cron || preview.isPending) && cron.trim() && <span className="muted">{tt('schedules.checking')}</span>}
            </div>
            <label className="check"><input name="enabled" type="checkbox" defaultChecked={target.enabled} />{' '}{tt('schedules.enabled')}</label>
          </>
        )}
      </FormDialog>
    </section>
  );
}
