import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useAdoptRule, useDryRun, useEnableRule, useRules, useRuns, useRunRule } from '../../platform/alerts/api.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { OUTCOME, SEVERITY, scheduleText } from './alerts-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Alert Rules (part 04.09, section 7.1): the rules of the company with their state, the switch on and off, a dry-run that shows what a rule would do now, a run by hand, and the log of the runs;
// below them the standard library, from which a company takes a rule when its module is live. A rule that sends something outside waits for approval before it is in force.
const triggerText = (r, t) => r.triggerType === 'EVENT'
  ? t('engTime.onEvent', { event: r.eventType })
  : t('engTime.dataset', { when: scheduleText(r.schedule, t), data: r.dataset });

function DryRunResult({ out, onClose }) {
  const t = useT('eng');
  const outcomeLabels = useEngLabels(OUTCOME);
  return (
    <section className="card" aria-label={t('alertRules.dryRun')} data-testid="dry-run">
      <div className="wf-inline"><h3><Truncate text={t('alertRules.whatItWouldDo')} lines={2} /></h3><button type="button" className="btn btn-small" onClick={onClose}><Truncate text={t('alertRules.close')} /></button></div>
      {out.error && <p role="alert" className="error">{out.error}</p>}
      <p data-testid="dry-summary">{t('alertRules.lookedAtRecordS', { looked: out.looked ?? '' })}{' '}<strong>{out.matched}</strong>{' '}{t('alertRules.match')}{' '}<strong>{out.wouldCreate}</strong>{' '}{t('alertRules.newAlertS')}{' '}<strong>{out.wouldRepeat}</strong>{' '}{t('alertRules.repeatS')}{' '}<strong>{out.throttled}</strong>{' '}{t('alertRules.heldBackByThe')}</p>
      {out.items.length > 0 && <div className="table-wrap" tabIndex={0} role="region" aria-label={t('alertRules.whatWouldHappen')}>
        <table className="grid"><thead><tr><th>{t('alertRules.record')}</th><th>{t('alertRules.message')}</th><th>{t('alertRules.outcome')}</th><th>{t('alertRules.actions')}</th></tr></thead>
          <tbody>{out.items.map((i) => <tr key={`${i.entity}-${i.entityId}`}><th scope="row" data-label={t('alertRules.record')}><Truncate text={i.label} /></th><td data-label={t('alertRules.message')}>{i.message}</td><td data-label={t('alertRules.outcome')}>{outcomeLabels[i.outcome]}</td><td data-label={t('alertRules.actions')} className="small">{i.actions.join('; ') || t('alertRules.none')}</td></tr>)}</tbody></table>
      </div>}
    </section>
  );
}

export default function AlertRulesPage() {
  const t = useT('eng');
  const severityLabels = useEngLabels(SEVERITY);
  const columns = useMemo(() => [
    { key: 'name', label: t('alertRules.rule'), value: r => [r.name, r.description, r.code].join(' ') },
    { key: 'ownerModule', label: t('alertRules.module') },
    { key: 'trigger', label: t('alertRules.looksAt'), value: r => triggerText(r, t) },
    { key: 'severity', label: t('alertRules.severity'), type: 'status', order: Object.keys(severityLabels), labels: Object.fromEntries(Object.entries(severityLabels).map(([k, v]) => [k, v[1]])) },
  ], [t, severityLabels]);
  usePageTitle(t('alertRules.alertRules'));
  const q = useRules();
  const [logCode, setLogCode] = useState('');
  const runs = useRuns({ code: logCode, limit: 10 });
  const enable = useEnableRule();
  const run = useRunRule();
  const dry = useDryRun();
  const adopt = useAdoptRule();
  const [dryOut, setDryOut] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [adopting, setAdopting] = useState(null);
  const [reason, setReason] = useState('');
  const [filter, setFilter] = useState('');
  const match = useMemo(() => r => !filter || `${r.code} ${r.name} ${r.ownerModule}`.toLowerCase().includes(filter.toLowerCase()), [filter]);
  const filteredRules = useMemo(() => q.data?.rows.filter(match) ?? [], [q.data, match]);
  const ruleColumns = useMemo(() => [
    { key: 'name', label: t('alertRules.rule') },
    { key: 'trigger', label: t('alertRules.looksAt'), value: r => triggerText(r, t) },
    { key: 'severity', label: t('alertRules.severity'), type: 'status', order: Object.keys(severityLabels), labels: Object.fromEntries(Object.entries(severityLabels).map(([k, v]) => [k, v[1]])) },
    { key: 'status', label: t('alertRules.state'), type: 'status' },
    { key: 'openAlerts', label: t('alertRules.openAlerts'), type: 'number' },
    { key: 'lastRun', label: t('alertRules.lastRun'), type: 'date', value: r => r.lastRun?.started_at },
  ], [t, severityLabels]);
  const library = useMemo(() => q.data?.library.filter(match) ?? [], [q.data, match]);
  if (q.error?.status === 403) return <NoPermission what={t('engWhat.theAlertRules')} permission="alr.rule.view" />;
  if (q.isPending) return <section className="eng-workspace" aria-labelledby="ar-title"><PageHeader id="ar-title" title={t('alertRules.alertRules')} /><Skeleton label={t('alertRules.loadingTheRules')} rows={4} /></section>;
  if (q.isError) return <ErrorState title={t('alertRules.theRulesCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const doEnable = (r, on) => { setError(null); setNotice(''); enable.mutate({ code: r.code, enabled: on, reason: on ? undefined : 'Switched off from the rules list' }, { onSuccess: () => setNotice(t(on ? 'engMessage.isOn' : 'engMessage.isOff', { code: r.code })), onError: (e) => setError(errorInfo(e)) }); };
  const doRun = (r) => { setError(null); run.mutate(r.code, { onSuccess: (o) => setNotice(t('engMessage.ran', { code: r.code, matched: o.matched, created: o.created, held: o.throttled, errors: o.errors ? t('engMessage.errors', { count: o.errors }) : '' })), onError: (e) => setError(errorInfo(e)) }); };
  const doDry = (r) => { setError(null); setDryOut(null); dry.mutate({ code: r.code }, { onSuccess: setDryOut, onError: (e) => setError(errorInfo(e)) }); };
  const doAdopt = (e) => { e.preventDefault(); setError(null); adopt.mutate({ code: adopting, reason }, { onSuccess: (o) => { setNotice(o.status === 'PENDING' ? t('engMessage.approval') : t('engMessage.adopted', { value: adopting })); setAdopting(null); setReason(''); }, onError: (er) => setError(errorInfo(er)) }); };
  return (
    <section className="eng-workspace" aria-labelledby="ar-title" data-testid="alert-rules">
      <PageHeader id="ar-title" title={t('alertRules.alertRules')} subtitle={t('alertRules.rulesWatchEventsAnd')} />
      {notice && <p role="status" className="notice" data-testid="ar-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="ar-error">{error.form}</p>}
      <div className="srch-tools">
        <label className="field"><span>{t('alertRules.findARule')}</span><input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
        {d.canEdit && <button type="button" className="btn btn-primary" onClick={() => navigateTo('/admin/alert-rules/editor')}><Truncate text={t('alertRules.newRule')} /></button>}
      </div>
      {dryOut && <DryRunResult out={dryOut} onClose={() => setDryOut(null)} />}
      <h2><Truncate text={t('alertRules.yourRules')} lines={2} /></h2>
      {filteredRules.length === 0 ? <EmptyState title={t('alertRules.noRuleYet')} message={t('engMessage.takeAStandardRuleFromThe')} action={d.canEdit ? { label: t('alertRules.newRule'), onClick: () => navigateTo('/admin/alert-rules/editor') } : undefined} /> : (
        <PlainTable title={t('alertRules.rules')} rows={filteredRules} columns={ruleColumns} actions={t('alertRules.actions')}>
          {(r) => (
          <tr key={r.code} data-testid={`rule-${r.code}`}>
            <th scope="row" data-label={t('alertRules.rule')}><Truncate text={r.name} /><br /><span className="muted small">{r.code} v{r.version}</span></th>
            <td data-label={t('alertRules.looksAt')} className="small">{triggerText(r, t)}</td>
            <td data-label={t('alertRules.severity')}><StatusBadge status={severityLabels[r.severity][0]} label={severityLabels[r.severity][1]} /></td>
            <td data-label={t('alertRules.state')}>{r.status === 'PENDING' ? <StatusBadge status="submitted" label={t('alertRules.waitingForApproval')} /> : r.enabled ? <StatusBadge status="approved" label={t('alertRules.on')} /> : <StatusBadge status="cancelled" label={r.awaiting ? t('engDetail.waiting', { a: r.awaiting }) : t('alertRules.off')} />}{r.external && <><br /><span className="muted small">{t('alertRules.sendsMessagesOutside')}</span></>}</td>
            <td className="num" data-label={t('alertRules.openAlerts')}>{r.openAlerts}</td>
            <td data-label={t('alertRules.lastRun')} className="small">{r.lastRun ? t('engDetail.matched', { a: formatDateTime(r.lastRun.started_at), b: r.lastRun.matched, c: r.lastRun.errors ? `, ${r.lastRun.errors} error(s)` : '' }) : t('alertRules.notYet')}</td>
            <td data-label={t('alertRules.actions')}>
              <button type="button" className="btn btn-small" disabled={dry.isPending} onClick={() => doDry(r)} aria-label={t('engDetail.dryRun', { a: r.code })}><Truncate text={t('alertRules.dryRun')} /></button>
              {d.canEdit && r.status === 'ACTIVE' && <>
                <button type="button" className="btn btn-small" disabled={enable.isPending} onClick={() => doEnable(r, !r.enabled)} aria-label={`${r.enabled ? t('engDetail.off') : t('engDetail.on')} ${r.code}`}><Truncate text={r.enabled ? t('alertRules.switchOff') : t('alertRules.switchOn')} /></button>
                {r.enabled && <button type="button" className="btn btn-small" disabled={run.isPending} onClick={() => doRun(r)} aria-label={t('engDetail.run', { a: r.code })}><Truncate text={t('alertRules.runNow')} /></button>}
              </>}
              {d.canEdit && <button type="button" className="btn btn-small" onClick={() => navigateTo(`/admin/alert-rules/editor?code=${r.code}`)} aria-label={t('engDetail.change', { a: r.code })}><Truncate text={t('alertRules.change')} /></button>}
              <button type="button" className="btn btn-small" onClick={() => setLogCode(logCode === r.code ? '' : r.code)} aria-expanded={logCode === r.code}><Truncate text={t('alertRules.log')} /></button>
            </td>
          </tr>)}
        </PlainTable>)}
      <section aria-label={t('alertRules.runLog')} data-testid="run-log">
        <h2>{t('alertRules.runLog')}{logCode ? `: ${logCode}` : ''}</h2>
        {runs.isPending || runs.isPlaceholderData ? <Skeleton label={t('alertRules.loadingTheLog')} rows={2} /> : runs.isError ? <ErrorState title={t('alertRules.runLog')} error={runs.error} onRetry={() => runs.refetch()} /> : runs.data?.rows.length === 0 ? <EmptyState compact title={t('alertRules.nothingHasRunYet')} /> : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('alertRules.runs')}>
            <table className="grid"><thead><tr><th>{t('alertRules.when')}</th><th>{t('alertRules.rule')}</th><th>{t('alertRules.how')}</th><th className="num">{t('alertRules.matched')}</th><th className="num">{t('alertRules.new')}</th><th className="num">{t('alertRules.heldBack')}</th><th className="num">{t('alertRules.actions')}</th><th>{t('alertRules.errors')}</th></tr></thead>
              <tbody>{runs.data?.rows.map((r) => <tr key={r.id}><td data-label={t('alertRules.when')}>{formatDateTime(r.startedAt)}</td><th scope="row" data-label={t('alertRules.rule')}>{r.code}</th><td data-label={t('alertRules.how')}>{r.trigger}</td><td className="num" data-label={t('alertRules.matched')}>{r.matched}</td><td className="num" data-label={t('alertRules.new')}>{r.created}</td><td className="num" data-label={t('alertRules.heldBack')}>{r.throttled}</td><td className="num" data-label={t('alertRules.actions')}>{r.actions}</td><td data-label={t('alertRules.errors')} className={r.errors ? 'error small' : 'small'}>{r.errors ? r.error ?? r.errors : ''}</td></tr>)}</tbody></table>
          </div>)}
      </section>
      <h2 className="sr-only"><Truncate text={t('alertRules.theStandardLibrary')} lines={2} /></h2>
      {adopting && (
        <form className="card wf-inline" onSubmit={doAdopt} aria-label={t('engDetail.take', { a: adopting })}>
          <Field label={t('engDetail.reason', { a: adopting })} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          <button type="submit" className="btn btn-primary" disabled={adopt.isPending || reason.trim().length < 5}><Truncate text={t('alertRules.takeThisRule')} /></button>
          <button type="button" className="btn" onClick={() => setAdopting(null)}><Truncate text={t('alertRules.cancel')} /></button>
        </form>)}
      <PlainTable title={t('alertRules.theStandardLibrary')} rows={library} columns={columns} actions={t('alertRules.actions')}>
        {(r) => (
          <tr key={r.code} data-testid={`lib-${r.code}`}>
            <th scope="row" data-label={t('alertRules.rule')}><Truncate text={r.name} /><br /><span className="muted small"><Truncate text={r.description} lines={2} /></span></th><td data-label={t('alertRules.module')}>{r.ownerModule}</td><td data-label={t('alertRules.looksAt')} className="small">{triggerText(r, t)}</td>
            <td data-label={t('alertRules.severity')}><StatusBadge status={severityLabels[r.severity][0]} label={severityLabels[r.severity][1]} /></td>
            <td data-label={t('alertRules.actions')}>{r.adopted ? <span className="muted small">{t('alertRules.taken')}</span> : d.canEdit ? <button type="button" className="btn btn-small" onClick={() => { setAdopting(r.code); setReason(''); }} aria-label={t('engDetail.take', { a: r.code })}><Truncate text={r.ready ? t('alertRules.takeThisRule') : t('engDetail.takeWaiting', { a: r.awaiting })} /></button> : null}</td>
          </tr>)}
      </PlainTable>
      <p className="muted small"><Link to="/alerts"><Truncate text={t('alertRules.openTheAlertCentre')} /></Link></p>
    </section>
  );
}
