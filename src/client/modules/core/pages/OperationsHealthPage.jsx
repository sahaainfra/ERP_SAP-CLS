import { useRef, useState } from 'react';
import {
  useOpsAcknowledge, useOpsAlertRules, useOpsBaseline, useOpsChangeRequest, useOpsEvaluate, useOpsExportTrace, useOpsFollow, useOpsForceError, useOpsSlos, useOpsSummary, useOpsTrace, useOpsTraces,
} from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, QueryState, Tile, can, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';
import './OperationsHealthPage.css';

const SLO_STATUS = { ok: ['chip-pass', 'Within objective'], at_risk: ['chip-never', 'At risk'], breached: ['chip-fail', 'Breached'], no_data: ['chip-not_applicable', 'No data yet'] };
const tileStatus = (s) => (s === 'breached' ? 'error' : s === 'at_risk' ? 'warn' : s === 'ok' ? 'ok' : 'neutral');
const ms = (v) => (v === null || v === undefined ? '-' : `${v} ms`);
const pct = (v) => (v === null || v === undefined ? '-' : `${v}%`);

function Sloes({ summary, canManage, onChange }) {
  const t = useT('core');
  const slos = useOpsSlos();
  const defs = new Map((slos.data ?? []).map((s) => [s.journey, s]));
  return (
    <section aria-labelledby="slo-title">
      <h2 id="slo-title">{t('operationsHealth.serviceObjectivesForCritical')}</h2>
      <p className="muted small">{t('operationsHealth.availabilityCountsServerErrors')}</p>
      <QueryState query={slos} what="the objective definitions" permission="core.ops.view" />
      <div className="table-wrap">
        <table>
          <caption className="sr-only">{t('operationsHealth.serviceLevelObjectivesAnd')}</caption>
          <thead><tr><th>{t('operationsHealth.journey')}</th><th>{t('operationsHealth.status')}</th><th className="num">{t('operationsHealth.requests')}</th><th className="num">{t('operationsHealth.availability')}</th><th className="num">{t('operationsHealth.latency')}</th><th>{t('operationsHealth.errorBudgetUsed')}</th><th className="num">{t('operationsHealth.burn1H')}</th><th /></tr></thead>
          <tbody>
            {summary.slos.map((s) => {
              const [chip, label] = SLO_STATUS[s.status];
              return (
                <tr key={s.journey} data-testid={`slo-${s.journey}`}>
                  <td data-label="Journey"><strong>{s.label}</strong><div className="muted small">{t('operationsHealth.days', { windowDays: s.windowDays ?? '' })}</div></td>
                  <td data-label="Status"><span className={`chip ${chip}`}>{label}</span></td>
                  <td data-label="Requests" className="num">{s.requests}</td>
                  <td data-label="Availability" className="num">{pct(s.availabilityPct)}<div className="muted small">{t('operationsHealth.target', { targetAvailabilityPct: s.targetAvailabilityPct ?? '' })}%</div></td>
                  <td data-label="Latency" className="num">{ms(s.latencyMs)}<div className="muted small">p{s.latencyPercentile}{' '}{t('operationsHealth.targetMs', { targetLatencyMs: s.targetLatencyMs ?? '' })}</div></td>
                  <td data-label="Error budget used"><progress max="100" value={Math.min(100, s.errorBudget.usedPct)} aria-label={`${s.label} error budget used`} /> {s.errorBudget.usedPct}%</td>
                  <td data-label="Burn" className="num">{s.burnRate1h}x</td>
                  <td data-label="Change"><button type="button" className="btn btn-small" disabled={!canManage || !defs.get(s.journey)} title={canManage ? '' : t('operationsHealth.needsCoreOpsManage')} onClick={() => onChange('slo', defs.get(s.journey))}>{t('operationsHealth.requestChange')}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Alerts({ summary, canManage }) {
  const t = useT('core');
  const ack = useOpsAcknowledge();
  const rules = useOpsAlertRules();
  return (
    <section aria-labelledby="alert-title">
      <h2 id="alert-title">{t('operationsHealth.alertsAndRecentIncidents')}</h2>
      {ack.isError && <p role="alert" className="field-error">{ack.error.message}</p>}
      {summary.alerts.open.length === 0 && <p className="state state-warn" role="status" data-testid="no-open-alerts">{rules.data ? t('operationsHealth.noOpenAlertsRules', { nCount: rules.data.filter((r) => r.enabled).length }) : t('operationsHealth.noOpenAlerts')}</p>}
      {summary.alerts.recent.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('operationsHealth.recentAlertsNewestFirst')}</caption>
            <thead><tr><th>{t('operationsHealth.fired')}</th><th>{t('operationsHealth.rule')}</th><th>{t('operationsHealth.severity')}</th><th>{t('operationsHealth.whatHappened')}</th><th>{t('operationsHealth.told')}</th><th>{t('operationsHealth.state')}</th><th /></tr></thead>
            <tbody>
              {summary.alerts.recent.map((a) => (
                <tr key={a.id} data-testid={`alert-${a.id}`} className={a.status === 'OPEN' && a.severity === 'critical' ? 'row-bad' : ''}>
                  <td data-label="Fired">{formatDateTime(a.firedAt)}</td>
                  <td data-label="Rule"><code>{a.rule}</code></td>
                  <td data-label="Severity">{a.severity}</td>
                  <td data-label="What happened">{a.message}</td>
                  <td data-label="Told">{a.notified.length === 0 ? '-' : a.notified.map((n) => `${n.channel}: ${n.status.replace('_', ' ')}`).join(', ')}</td>
                  <td data-label="State">{a.status === 'OPEN' ? (a.acknowledgedBy ? `Open, seen by ${a.acknowledgedBy}` : t('operationsHealth.open')) : `Resolved ${formatDateTime(a.resolvedAt)}`}</td>
                  <td data-label="Acknowledge">{a.status === 'OPEN' && !a.acknowledgedBy && <button type="button" className="btn btn-small" aria-busy={ack.isPending && ack.variables === a.id} disabled={!canManage || ack.isPending} onClick={() => ack.mutate(a.id)}>{t('operationsHealth.acknowledge')}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function RuleList({ canManage, onChange }) {
  const t = useT('core');
  const rules = useOpsAlertRules();
  return (
    <details className="card">
      <summary><strong>{t('operationsHealth.alertRules')}</strong> {rules.data ? `(${rules.data.length})` : ''}</summary>
      <p className="muted small">{t('operationsHealth.alertsGoToThe')}</p>
      <QueryState query={rules} what="the alert rules" permission="core.ops.view" />
      {rules.data && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('operationsHealth.alertRules')}</caption>
            <thead><tr><th>{t('operationsHealth.rule')}</th><th className="num">{t('operationsHealth.threshold')}</th><th className="num">{t('operationsHealth.window')}</th><th>{t('operationsHealth.severity')}</th><th>{t('operationsHealth.channels')}</th><th>{t('operationsHealth.on')}</th><th /></tr></thead>
            <tbody>
              {rules.data.map((r) => (
                <tr key={r.code} data-testid={`rule-${r.code}`}>
                  <td data-label="Rule"><code>{r.code}</code><div className="muted small">{r.description}</div></td>
                  <td data-label="Threshold" className="num">{r.threshold} {r.unit}</td>
                  <td data-label="Window" className="num">{t('operationsHealth.min', { windowMinutes: r.windowMinutes ?? '' })}</td>
                  <td data-label="Severity">{r.severity}</td>
                  <td data-label="Channels">{r.channels.join(', ') || t('operationsHealth.none')}</td>
                  <td data-label="On">{r.enabled ? t('operationsHealth.yes') : t('operationsHealth.no')}</td>
                  <td data-label="Change"><button type="button" className="btn btn-small" disabled={!canManage} onClick={() => onChange('alert_rule', r)}>{t('operationsHealth.requestChange')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

function Waterfall({ traceId }) {
  const tt = useT('core');
  const trace = useOpsTrace(traceId);
  const download = useOpsExportTrace();
  if (trace.isPending) return <p className="muted">{tt('operationsHealth.loadingTrace')}</p>;
  if (trace.isError) return <QueryState query={trace} what="the trace" permission="core.ops.view" />;
  const t = trace.data;
  const total = Math.max(1, t.durationMs);
  return (
    <div data-testid="waterfall">
      <p className="muted small">{tt('operationsHealth.trace')}{' '}<code>{t.traceId}</code>, {t.spans.length}{' '}{tt('operationsHealth.spansMsExport', { durationMs: t.durationMs ?? '' })}{' '}<button type="button" className="btn" disabled={download.isPending} aria-busy={download.isPending} onClick={() => download.mutate(t.traceId)}>{tt('operationsHealth.otlpJson')}</button></p>
      {download.isError && <p role="alert" className="field-error">{download.error.message}</p>}
      <div className="table-wrap">
        <table>
          <caption className="sr-only">{tt('operationsHealth.waterfall')}</caption>
          <thead><tr><th>{tt('operationsHealth.span')}</th><th>{tt('operationsHealth.offset')}</th><th>{tt('operationsHealth.duration')}</th><th>{tt('operationsHealth.status')}</th><th>{tt('operationsHealth.timeline', { ms: t.durationMs })}</th></tr></thead>
          <tbody>{t.spans.map(span => (
            <tr key={span.spanId}>
              <td data-label={tt('operationsHealth.span')}>{span.name} ({span.kind})</td>
              <td data-label={tt('operationsHealth.offset')}>{ms(span.offsetMs)}</td>
              <td data-label={tt('operationsHealth.duration')}>{ms(span.durationMs)}</td>
              <td data-label={tt('operationsHealth.status')}>{span.status}</td>
              <td data-label={tt('operationsHealth.timeline', { ms: t.durationMs })}>
                <div className="health-track" aria-hidden="true">
                  <span className={span.status === 'error' ? 'health-span-error' : ''} style={{ left: `${100 * span.offsetMs / total}%`, width: `${100 * span.durationMs / total}%` }} />
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

function Traces() {
  const tt = useT('core');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState('');
  const traces = useOpsTraces({ status });
  return (
    <details className="card">
      <summary><strong>{tt('operationsHealth.recentTraces')}</strong></summary>
      <label className="field field-inline"><span>{tt('operationsHealth.show')}</span>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setOpen(''); }}><option value="">{tt('operationsHealth.allTraces')}</option><option value="error">{tt('operationsHealth.failedOnly')}</option></select>
      </label>
      <QueryState query={traces} what="traces" permission="core.ops.view" />
      {traces.data?.length === 0 && <p className="muted">{tt('operationsHealth.noTracesHeldThey')}</p>}
      {traces.data?.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{tt('operationsHealth.recentTraces')}</caption>
            <thead><tr><th>{tt('operationsHealth.root')}</th><th className="num">{tt('operationsHealth.duration')}</th><th>{tt('operationsHealth.status')}</th><th>{tt('operationsHealth.correlationId')}</th><th /></tr></thead>
            <tbody>
              {traces.data.map((t) => (
                <tr key={t.traceId}>
                  <td data-label="Root">{t.name}</td><td data-label="Duration" className="num">{tt('operationsHealth.ms2', { durationMs: t.durationMs ?? '' })}</td><td data-label="Status">{t.status}</td>
                  <td data-label="Correlation ID"><code>{t.correlationId}</code></td>
                  <td data-label="Open"><button type="button" className="btn btn-small" onClick={() => setOpen(t.traceId)}>{tt('operationsHealth.waterfall')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <Waterfall key={open} traceId={open} />}
    </details>
  );
}

function Follow({ initial }) {
  const t = useT('core');
  const [id, setId] = useState(initial ?? '');
  const [asked, setAsked] = useState(initial ?? '');
  const f = useOpsFollow(asked);
  return (
    <section aria-labelledby="follow-title" className="card">
      <h2 id="follow-title">{t('operationsHealth.followACorrelationId')}</h2>
      <p className="muted small">{t('operationsHealth.everyErrorShownTo')}</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); setAsked(id.trim()); }}>
        <label className="field"><span>{t('operationsHealth.correlationId')}</span><input value={id} onChange={(e) => setId(e.target.value)} placeholder={t('operationsHealth.forExampleForcedError')} /></label>
        <button type="submit" className="btn" disabled={id.trim().length < 8}>{t('operationsHealth.follow')}</button>
      </form>
      {asked && <QueryState query={f} what="that correlation ID" permission="core.ops.view" />}
      {f.data && (
        <div data-testid="follow-result">
          <p>{t('operationsHealth.logLinesTraceS', { logsCount: f.data.logs.length ?? '', tracesCount: f.data.traces.length ?? '', eventsCount: f.data.events.length ?? '', jobsCount: f.data.jobs.length ?? '', clientReportsCount: f.data.clientReports.length ?? '' })}</p>
          {f.data.events.length > 0 && <p className="small">{t('operationsHealth.events')}{' '}{f.data.events.map((e) => <code key={e.id}> {e.type}</code>)}</p>}
          {f.data.jobs.length > 0 && <p className="small">{t('operationsHealth.jobs')}{' '}{f.data.jobs.map((j) => <code key={j.id}> {j.type} ({j.status})</code>)}</p>}
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('operationsHealth.logLinesForThe')}</caption>
              <thead><tr><th>{t('operationsHealth.time')}</th><th>{t('operationsHealth.level')}</th><th>{t('operationsHealth.message')}</th></tr></thead>
              <tbody>{f.data.logs.map((l, i) => <tr key={i}><td data-label="Time">{l.time}</td><td data-label="Level">{l.level}</td><td data-label="Message">{l.msg}{l.error ? ` - ${l.error}` : ''}</td></tr>)}</tbody>
            </table>
          </div>
          {f.data.traces[0] && <Waterfall key={f.data.traces[0].traceId} traceId={f.data.traces[0].traceId} />}
        </div>
      )}
    </section>
  );
}

function Baseline() {
  const t = useT('core');
  const b = useOpsBaseline();
  return (
    <details className="card">
      <summary><strong>{t('operationsHealth.performanceBaseline')}</strong> {b.data?.available ? `(recorded ${formatDateTime(b.data.generatedAt)})` : ''}</summary>
      <QueryState query={b} what="the baseline" permission="core.ops.view" />
      {b.data && !b.data.available && <p className="muted">{t('operationsHealth.noBaselineIsStored')}{' '}<code>npm run erp:perf-baseline -- --save</code>.</p>}
      {b.data?.available && (
        <>
          <p className="muted small">{t('operationsHealth.recordedOnCpusNode', { cpus: b.data.environment.cpus ?? '' })}{' '}{b.data.environment.node}{t('operationsHealth.withEventsBillsDocuments', { events: b.data.dataset.events ?? '', bills: b.data.dataset.bills ?? '', documents: b.data.dataset.documents ?? '' })}</p>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('operationsHealth.baselineLatencyByJourney')}</caption>
              <thead><tr><th>{t('operationsHealth.journey')}</th><th className="num">{t('operationsHealth.reqS')}</th><th className="num">p50</th><th className="num">p95</th><th className="num">p99</th><th className="num">{t('operationsHealth.standard')}</th><th>{t('operationsHealth.result')}</th></tr></thead>
              <tbody>
                {b.data.journeys.map((j) => (
                  <tr key={j.id} data-testid={`baseline-${j.id}`}>
                    <td data-label="Journey">{j.label}</td><td data-label="Req/s" className="num">{j.requestsPerSecond}</td><td data-label="p50" className="num">{t('operationsHealth.ms3', { p50Ms: j.p50Ms ?? '' })}</td>
                    <td data-label="p95" className="num">{t('operationsHealth.ms4', { p95Ms: j.p95Ms ?? '' })}</td><td data-label="p99" className="num">{t('operationsHealth.ms5', { p99Ms: j.p99Ms ?? '' })}</td><td data-label="Standard" className="num">{t('operationsHealth.ms6', { standardMs: j.standardMs ?? '' })}</td>
                    <td data-label="Result"><span className={`chip ${j.meetsStandard ? 'chip-pass' : 'chip-fail'}`}>{j.meetsStandard ? t('operationsHealth.meets') : t('operationsHealth.misses')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </details>
  );
}

export default function OperationsHealthPage({ session }) {
  const t = useT('core');
  usePageTitle(t('operationsHealth.operationsHealth'));
  const summary = useOpsSummary();
  const evaluate = useOpsEvaluate();
  const forceError = useOpsForceError();
  const change = useOpsChangeRequest();
  const dialog = useRef(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [forced, setForced] = useState('');
  const canManage = can(session, 'core.ops.manage');
  const s = summary.data;

  const openChange = (kind, item) => {
    setError(null);
    setTarget({ kind, item });
    dialog.current?.showModal();
  };

  const submitChange = async (f) => {
    setError(null);
    const num = (n) => (String(f.get(n)) === '' ? undefined : Number(f.get(n)));
    const changes = target.kind === 'alert_rule'
      ? { threshold: num('threshold'), windowMinutes: num('windowMinutes'), channels: ['email', 'whatsapp'].filter((c) => f.get(`ch_${c}`) === 'on'), enabled: f.get('enabled') === 'on' }
      : { targetLatencyMs: num('targetLatencyMs'), targetAvailabilityBp: Math.round(Number(f.get('targetAvailabilityPct')) * 100), windowDays: num('windowDays'), enabled: f.get('enabled') === 'on' };
    try {
      const key = target.kind === 'alert_rule' ? target.item.code : target.item.journey;
      await change.mutateAsync({ kind: target.kind, key, changes: Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined && !Number.isNaN(v))), reason: String(f.get('reason')) });
      dialog.current?.close();
      setNotice('Change requested. The System Administrator approves it under Approvals; nothing changes until then.');
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  const runForce = async () => {
    setForced('');
    try {
      await forceError.mutateAsync();
    } catch (err) {
      if (err.status === 500 && err.correlationId) setForced(err.correlationId);
    }
  };

  const i = target?.item;
  return (
    <section className="ops-health" aria-labelledby="page-title">
      <nav aria-label={t('operationsHealth.breadcrumb')} className="breadcrumb">{t('operationsHealth.administrationOperationsOperationsHealth')}</nav>
      <PageHeader id="page-title" title={t('operationsHealth.operationsHealth')} actions={<><button type="button" className="btn" disabled={!canManage || evaluate.isPending} title={canManage ? '' : t('operationsHealth.needsCoreOpsManage')} onClick={() => evaluate.mutate()}>{t('operationsHealth.checkAlertsNow')}</button></>} subtitle={<>{t('operationsHealth.refreshesEvery10Seconds')}{' '}{can(session, 'core.events.view') && <Link to="/admin/operations">{t('operationsHealth.eventsJobsMonitor')}</Link>}</>} />
      {evaluate.isError && <p className="field-error" role="alert">{evaluate.error.message}</p>}
      <p role="status" className="notice">{evaluate.isPending ? t('operationsHealth.checking') : evaluate.isSuccess ? t('operationsHealth.checked') : ''}</p>
      <p role="status" className="notice">{notice}</p>
      <QueryState query={summary} what="operations health" permission="core.ops.view" />
      {s && (
        <>

          <KpiRow role="group" aria-label={t('operationsHealth.keyFigures')}>
            <Tile label={t('operationsHealth.requestsPerMinute5')} value={s.http.last5m.perMinute} testId="tile-rpm" />
            <Tile label={t('operationsHealth.serverErrors5Min')} value={s.http.last5m.requests ? pct(s.http.last5m.errorRatePct) : t('operationsHealth.noData')} status={!s.http.last5m.requests ? 'neutral' : s.http.last5m.serverErrors > 0 ? 'error' : 'ok'} hint={`${s.http.last5m.serverErrors} of ${s.http.last5m.requests}`} testId="tile-errors" />
            <Tile label={t('operationsHealth.latencyP955Min')} value={ms(s.http.last5m.p95)} hint={`p50 ${ms(s.http.last5m.p50)}`} testId="tile-p95" />
            <Tile label={t('operationsHealth.openAlerts')} value={s.alerts.open.length} status={s.alerts.open.length > 0 ? 'error' : 'ok'} testId="tile-alerts" />
            <Tile label={t('operationsHealth.eventsWaiting')} value={s.system.queues.outboxUnpublished} status={s.system.queues.outboxUnpublished > 100 ? 'warn' : 'ok'} testId="tile-outbox" />
            <Tile label={t('operationsHealth.deadLetters')} value={s.system.queues.deadLetters} status={s.system.queues.deadLetters > 0 ? 'error' : 'ok'} to={can(session, 'core.events.view') ? '/admin/operations/dead-letters' : undefined} testId="tile-dlq" />
            <Tile label={t('operationsHealth.jobsQueuedRunning')} value={`${s.system.queues.jobsQueued} / ${s.system.queues.jobsRunning}`} hint={t('operationsHealth.jobScope')} to={can(session, 'core.jobs.view') ? '/admin/operations/jobs' : undefined} testId="tile-jobs" />
            <Tile label={t('operationsHealth.database')} value={`${s.system.database.sizeMb} MB`} hint={`${s.system.database.queries} queries, ${s.system.database.slowQueries} slow`} testId="tile-db" />
            <Tile label={t('operationsHealth.diskFree')} value={s.system.disk ? `${s.system.disk.freePct}%` : '-'} status={!s.system.disk ? 'neutral' : s.system.disk.freePct < 15 ? 'error' : 'ok'} testId="tile-disk" />
            <Tile label={t('operationsHealth.browserErrors1H')} value={s.clientReports.lastHour.js_error ?? 0} status={(s.clientReports.lastHour.js_error ?? 0) > 0 ? 'warn' : 'ok'} hint={`${s.clientReports.lastHour.api_failure ?? 0} failed calls`} testId="tile-browser" />
          </KpiRow>
          <p className="muted small">{t('operationsHealth.generatedUptime', { generatedAt: formatDateTime(s.generatedAt) })}{' '}{Math.round(s.process.uptimeSeconds / 60)}{' '}{t('operationsHealth.minMemoryMbEvent', { rssMb: s.process.rssMb ?? '', eventLoopLagMs: s.process.eventLoopLagMs ?? '' })}</p>
          <KpiRow role="group" aria-label={t('operationsHealth.objectivesAtAGlance')}>
            {s.slos.filter((x) => x.enabled).map((x) => <Tile key={x.journey} label={x.label} value={SLO_STATUS[x.status][1]} status={tileStatus(x.status)} />)}
          </KpiRow>

          <Sloes summary={s} canManage={canManage} onChange={openChange} />
          <Alerts summary={s} canManage={canManage} />

          <h2>{t('operationsHealth.busiestAndSlowestRoutes')}</h2>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('operationsHealth.routesByVolumeWith')}</caption>
              <thead><tr><th>{t('operationsHealth.route')}</th><th className="num">{t('operationsHealth.requests')}</th><th className="num">p50</th><th className="num">p95</th><th className="num">{t('operationsHealth.serverErrors')}</th></tr></thead>
              <tbody>
                {s.http.topRoutes.map((r) => <tr key={r.route}><td data-label="Route"><code>{r.route}</code></td><td data-label="Requests" className="num">{r.requests}</td><td data-label="p50" className="num">{ms(r.p50)}</td><td data-label="p95" className="num">{ms(r.p95)}</td><td data-label="Server errors" className="num">{r.serverErrors}</td></tr>)}
              </tbody>
            </table>
          </div>

          <details className="card">
            <summary><strong>{t('operationsHealth.databaseAndBackgroundWork')}</strong></summary>
            <p className="muted small">{s.system.database.engine}. {s.system.database.connections.note}{t('operationsHealth.cacheHitRateParameters')}{' '}{pct(s.system.caches?.parameters?.hitRatePct)}{t('operationsHealth.socketConnectionsNotMeasured')}</p>
            {s.slowQueries.length === 0 ? <p className="muted">{t('operationsHealth.noSlowQueriesRecorded')}</p> : (
              <div className="table-wrap">
                <table>
                  <caption className="sr-only">{t('operationsHealth.slowQueries')}</caption>
                  <thead><tr><th>{t('operationsHealth.statementValuesRemoved')}</th><th className="num">{t('operationsHealth.took')}</th></tr></thead>
                  <tbody>{s.slowQueries.map((q, n) => <tr key={n}><td data-label="Statement"><code>{q.sql}</code></td><td data-label="Took" className="num">{t('operationsHealth.ms7', { ms: q.ms ?? '' })}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </details>

          <RuleList canManage={canManage} onChange={openChange} />
          <Traces />
          <Follow />
          <Baseline />

          <section aria-labelledby="diag-title" className="card">
            <h2 id="diag-title">{t('operationsHealth.testTheTrail')}</h2>
            <p className="muted small">{t('operationsHealth.failsOnPurposeWith')}</p>
            <button type="button" className="btn" aria-busy={forceError.isPending} disabled={!canManage || forceError.isPending} title={canManage ? '' : t('operationsHealth.needsCoreOpsManage')} onClick={runForce}>{t('operationsHealth.forceATestError')}</button>
            {forceError.isError && !forced && <p className="field-error" role="alert">{forceError.error.message}</p>}
            {forced && <p role="status" data-testid="forced-id">{t('operationsHealth.testErrorRaisedCorrelation')}{' '}<code>{forced}</code></p>}
          </section>

        </>
      )}

      <FormDialog dialogRef={dialog} title={target?.kind === 'alert_rule' ? `Request a change to ${i?.code}` : `Request a change to ${i?.label}`} error={error} busy={change.isPending} submitLabel="Request change" onSubmit={submitChange}>
        <div key={target?.item?.journey ?? target?.item?.code}>
          <p className="muted">{t('operationsHealth.theSystemAdministratorMust')}</p>
          {target?.kind === 'alert_rule' && i && (
            <>
              <Field label={`Threshold (${i.unit})`} name="threshold" error={error}><input name="threshold" type="number" min="0" defaultValue={i.threshold} /></Field>
              <Field label={t('operationsHealth.windowMinutes')} name="windowMinutes" error={error}><input name="windowMinutes" type="number" min="1" defaultValue={i.windowMinutes} /></Field>
              <fieldset><legend>{t('operationsHealth.tell')}</legend>
                <label className="check"><input name="ch_email" type="checkbox" defaultChecked={i.channels.includes('email')} />{' '}{t('operationsHealth.email')}</label>
                <label className="check"><input name="ch_whatsapp" type="checkbox" defaultChecked={i.channels.includes('whatsapp')} />{' '}{t('operationsHealth.whatsapp')}</label>
              </fieldset>
            </>
          )}
          {target?.kind === 'slo' && i && (
            <>
              <Field label={t('operationsHealth.targetLatencyMs')} name="targetLatencyMs" error={error}><input name="targetLatencyMs" type="number" min="10" defaultValue={i.targetLatencyMs} /></Field>
              <Field label={t('operationsHealth.targetAvailability')} name="targetAvailabilityPct" error={error}><input name="targetAvailabilityPct" type="number" min="50" max="100" step="0.01" defaultValue={i.targetAvailabilityBp / 100} /></Field>
              <Field label={t('operationsHealth.windowDays')} name="windowDays" error={error}><input name="windowDays" type="number" min="1" max="90" defaultValue={i.windowDays} /></Field>
            </>
          )}
          {i && <label className="check"><input name="enabled" type="checkbox" defaultChecked={i.enabled} />{' '}{t('operationsHealth.enabled')}</label>}
        </div>
      </FormDialog>
    </section>
  );
}
