import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useRef, useState } from 'react';
import {
  useActOnRequest, useChangeRequests, useCloseFinancialYear, useCreateFinancialYear, useFinancialYear, useFinancialYears,
  useRequestReopen, useSetPeriodStatus,
} from '../api/index.js';
import { formatDate } from '../../../platform/format.js';
import { Field, FormDialog, QueryState, can, errorInfo, useOneAtATime, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './FinancialYearsPage.css';

const MODULES = ['finance', 'payroll', 'procurement', 'inventory', 'plant', 'projects'];
const STATUSES = ['Open', 'Soft-closed', 'Closed'];

function RequestsPanel({ session }) {
  const t = useT('core');
  const pending = useChangeRequests({ status: 'SUBMITTED' });
  const act = useActOnRequest();
  const [message, setMessage] = useState('');
  const once = useOneAtATime();
  if (!pending.data) return null;
  const rows = pending.data.data.filter((r) => r.type === 'period_reopen');
  if (rows.length === 0 && !message) return null;
  const decide = once(async (r, decision) => {
    setMessage('');
    try {
      await act.mutateAsync({ id: r.id, action: decision, comment: decision === 'reject' ? 'Not approved' : 'Approved', version: r.version });
      setMessage(decision === 'approve' ? t('notice.approved', { id: r.id }) : t('notice.rejected', { id: r.id }));
    } catch (err) {
      setMessage(errorInfo(err).form);
    }
  });
  return (
    <section aria-labelledby="reopen-title" className="card">
      <h2 id="reopen-title">{t('financialYears.reopenRequestsWaitingFor')}</h2>
      <ul className="plain">
        {rows.map((r) => {
          const step = r.chain[r.currentStep - 1];
          const mine = step && [session?.roles ?? []].flat().join(',').split(',').includes(step);
          return (
            <li key={r.id} data-testid={`reopen-${r.id}`}>
              <strong>{r.title}</strong> - {r.reason}
              <div className="muted small">{t('financialYears.requestedByWaitingFor', { requestedBy: r.requestedBy ?? '' })}{' '}{step ?? t('financialYears.nobody')}{' '}{t('financialYears.stepOf', { currentStep: r.currentStep ?? '', chainCount: r.chain.length ?? '' })})</div>
              {mine && (
                <div className="actions">
                  <button type="button" className="btn btn-primary" onClick={() => decide(r, 'approve')} disabled={act.isPending}><Truncate text={t('financialYears.approve')} /></button>
                  <button type="button" className="btn" onClick={() => decide(r, 'reject')} disabled={act.isPending}><Truncate text={t('financialYears.reject')} /></button>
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

export default function FinancialYearsPage({ session }) {
  const tt = useT('core');
  usePageTitle(tt('financialYears.financialYearsPeriods'));
  const list = useFinancialYears();
  const [selected, setSelected] = useState(null);
  const years = list.data?.data ?? [];
  const current = selected ?? years[0]?.id ?? null;
  const detail = useFinancialYear(current);
  const create = useCreateFinancialYear();
  const setStatus = useSetPeriodStatus();
  const closeFy = useCloseFinancialYear();
  const reopen = useRequestReopen();
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState(null);
  const createDialog = useRef(null);
  const statusDialog = useRef(null);
  const closeDialog = useRef(null);
  const reopenDialog = useRef(null);
  const canManage = can(session, 'core.period.manage');
  const canConfigure = can(session, 'core.fy.configure');
  const canReopen = can(session, 'core.period.request_reopen');

  const once = useOneAtATime();
  const run = once(async (fn, dialog, done) => {
    setError(null);
    try {
      await fn();
      dialog.current?.close();
      setNotice(done);
    } catch (err) {
      setError(errorInfo(err));
    }
  });

  const open = (dialog, t = null) => {
    setTarget(t);
    setError(null);
    dialog.current?.showModal();
  };

  const fy = detail.data;
  const fyClosed = fy?.status === 'Closed';

  return (
    <section data-setup-page="" className="financial-years-page" aria-labelledby="page-title">
      <nav aria-label={tt('financialYears.breadcrumb')} className="breadcrumb">{tt('financialYears.administrationConfigurationFinancialYears')}</nav>
      <PageHeader id="page-title" title={tt('financialYears.financialYearsPeriods')} actions={<><button type="button" className="btn btn-primary" disabled={!canConfigure} title={canConfigure ? '' : tt('financialYears.needsCoreFyConfigure')} onClick={() => open(createDialog)}><Truncate text={tt('financialYears.createFinancialYear')} /></button></>} subtitle={tt('financialYears.eachMonthHasA')} />
      <p role="status" className="notice">{notice}</p>
      <QueryState query={list} what={tt('ui.financialYears')} permission="core.fy.view" />

      {list.data && years.length === 0 && (
        <EmptyState title={tt('financialYears.noFinancialYearYet')} message={tt('financialYears.createTheFirstOne')} />
      )}

      {years.length > 0 && (
        <>
          <div className="toolbar">
            <label className="field field-inline">
              <span>{tt('financialYears.financialYear')}</span>
              <select value={current ?? ''} onChange={(e) => setSelected(Number(e.target.value))} data-testid="fy-select">
                {years.map((y) => <option key={y.id} value={y.id}>{y.code} ({y.status})</option>)}
              </select>
            </label>
            {fy && <span className="muted">{tt('financialYears.to', { startDate: formatDate(fy.startDate), endDate: formatDate(fy.endDate) })}</span>}
            <button type="button" className="btn" disabled={!canManage || !fy || fyClosed} onClick={() => open(closeDialog)}><Truncate text={tt('financialYears.closeFinancialYear')} /></button>
          </div>
          <QueryState query={detail} what={tt('ui.financialYearPeriods')} permission="core.fy.view" />
          {fy && (
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{tt('financialYears.periodsOfAndTheir', { code: fy.code ?? '' })}</caption>
                <thead><tr><th>{tt('financialYears.period')}</th>{MODULES.map((m) => <th key={m}>{m}</th>)}</tr></thead>
                <tbody>
                  {fy.periods.map((p) => (
                    <tr key={p.id} data-testid={`period-${p.periodNo}`}>
                      <td data-label={tt('financialYears.period')}><Truncate text={p.name} /></td>
                      {MODULES.map((m) => {
                        const status = p.statuses[m];
                        return (
                          <td key={m} data-label={m}>
                            <span className={`chip chip-status-${status.toLowerCase()}`}>{status}</span>
                            {canManage && !fyClosed && status !== 'Closed' && (
                              <button type="button" className="link" aria-label={`Change ${m} status for ${p.name}`} onClick={() => open(statusDialog, { period: p, module: m, status })}><Truncate text={tt('financialYears.change')} /></button>
                            )}
                            {canReopen && status === 'Closed' && (
                              <button type="button" className="link" aria-label={`Request reopening of ${m} for ${p.name}`} onClick={() => open(reopenDialog, { period: p, module: m, status })}><Truncate text={tt('financialYears.requestReopen')} /></button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <RequestsPanel session={session} />

      <FormDialog dialogRef={createDialog} title={tt('financialYears.createFinancialYear')} error={error} busy={create.isPending} submitLabel={tt('ui.create')}
        onSubmit={(f) => run(() => create.mutateAsync({ startDate: String(f.get('startDate')), reason: String(f.get('reason')) }), createDialog, 'Financial year created with twelve open periods.')}>
        <Field label={tt('financialYears.startDate')} name="startDate" error={error} hint={tt('ui.chooseTheFirstDayOfThe')}><input name="startDate" type="date" required /></Field>
      </FormDialog>

      <FormDialog dialogRef={statusDialog} title={target ? `${target.module}: ${target.period.name}` : ''} error={error} busy={setStatus.isPending} submitLabel={tt('ui.changeStatus')}
        onSubmit={(f) => run(() => setStatus.mutateAsync({ id: target.period.id, module: target.module, status: String(f.get('status')), reason: String(f.get('reason')), version: target.period.version }), statusDialog, 'Period status changed.')}>
        <Field label={tt('financialYears.newStatus')} name="status" error={error}>
          <select key={target ? `${target.period.id}-${target.module}-${target.status}` : "none"} name="status" defaultValue={target?.status}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </Field>
      </FormDialog>

      <FormDialog dialogRef={closeDialog} title={fy ? tt('financialYears.closeYear', { code: fy.code }) : ''} error={error} busy={closeFy.isPending} submitLabel={tt('ui.closeYear')}
        onSubmit={(f) => run(() => closeFy.mutateAsync({ id: fy.id, reason: String(f.get('reason')), version: fy.version }), closeDialog, 'Financial year closed.')}>
        <p>{tt('financialYears.everyModuleMustBe')}</p>
      </FormDialog>

      <FormDialog dialogRef={reopenDialog} title={target ? tt('financialYears.reopenModule', { module: target.module, period: target.period.name }) : ''} error={error} busy={reopen.isPending} submitLabel={tt('ui.sendRequest')}
        onSubmit={(f) => run(() => reopen.mutateAsync({ periodId: target.period.id, module: target.module, targetStatus: String(f.get('targetStatus')), reason: String(f.get('reason')) }), reopenDialog, 'Reopen request sent for approval by the Accounts Manager, then the CFO.')}>
        <Field label={tt('financialYears.reopenTo')} name="targetStatus" error={error}>
          <select name="targetStatus" defaultValue="Soft-closed"><option value="Soft-closed">{tt('financialYears.softClosed')}</option><option value="Open">{tt('financialYears.open')}</option></select>
        </Field>
      </FormDialog>
    </section>
  );
}
