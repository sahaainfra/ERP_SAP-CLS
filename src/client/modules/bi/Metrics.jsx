import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import { KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { downloadReport } from './api.js';
import { FormErrors, check, summary, useAct } from './biParts.jsx';

// Part 27.03: the metric catalogue (the certified project count, its monthly capture and history, and the project metrics of the source modules).
// P727: the page says whose projects it counts and as of when; a value the source does not hold is a dash and is said as no data, not zero; a
// certification request or a decision is checked as the server checks it (a reason of 5 to 500 characters; a comment to reject or return), in a
// summary that takes the focus and keeps what was typed; a request already waiting or a decision taken by someone else (409) offers Reload; the
// capture and the exports show that they run and say what was queued or downloaded. Every action is the shared runner of biParts.
const read = async (path) => (await api.get(path)).data;
const write = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const catalogueKey = ['bi', 'metrics'];
const requestKey = ['bi', 'metric-certifications'];
const ACTIONS = ['approve', 'reject', 'return'];

function Certification({ certified, session, code = 'project-count' }) {
  const t = useT('bi'); const tf = useT('fin');
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [done, setDone] = useState(null);
  const requests = useQuery({ queryKey: [...requestKey, code], queryFn: () => read(`/bi/metrics/certifications?code=${code}`), retry: false });
  const send = useAct(); const act = useAct();
  const pending = requests.data?.find((request) => request.status === 'SUBMITTED');
  const reviewRole = pending?.chain[pending.currentStep - 1];
  const canDecide = pending && session?.user !== pending.requestedBy
    && reviewRole?.split('|').some((role) => session?.roles?.includes(role));
  const reload = (r) => (r.error?.status === 409 ? <button type="button" className="btn" onClick={() => r.reload()} data-testid={`mt-reload-${code}`}>{t('metrics.reload')}</button> : null);
  const submit = async (event) => {
    event.preventDefault(); setDone(null);
    const text = reason.trim();
    if (!check(send.setError, { reason: (text.length < 5 || text.length > 500) && t('metrics.v.reason') }, summary(tf))) return;
    if (await send.go(() => write('/bi/metrics/certifications', { code, certify: !certified, reason: text }))) {
      setReason(''); setDone(certified ? t('metrics.revocationSent') : t('metrics.certificationSent'));
    }
  };
  const decide = async (action) => {
    setDone(null);
    const text = comment.trim();
    if (!check(act.setError, { comment: ((action !== 'approve' && text.length < 5) || text.length > 500) && t('metrics.v.comment') }, summary(tf))) return;
    if (await act.go(() => write(`/bi/metrics/certifications/${pending.id}/act`, { action, version: pending.version, comment: text }))) {
      setComment(''); setDone(t(`metrics.done.${action}`, { title: pending.title }));
    }
  };
  return <Section title={t('metrics.certification')}>
    {requests.isPending && <Skeleton label={t('metrics.certificationRequests')} />}
    {requests.error && <ErrorState error={requests.error} onRetry={requests.refetch} />}
    {done && <p role="status" data-testid={`mt-done-${code}`}>{done}</p>}
    {requests.isSuccess && !pending && <p className="muted small">{t('metrics.reasonHint')}</p>}
    {requests.isSuccess && !pending && <form className="form-grid" noValidate onSubmit={submit} aria-label={t('metrics.certification')}>
      <FormErrors error={send.error} labels={{ reason: t('metrics.reason') }} testid={`mt-request-errors-${code}`} action={reload(send)} />
      <Field name="reason" label={t('metrics.reason')} error={send.error}>
        <textarea name="reason" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} data-testid={`mt-reason-${code}`} />
      </Field>
      <div className="actions-row"><button className="btn btn-primary" disabled={send.busy} aria-busy={send.busy || undefined} type="submit" data-testid={`mt-request-${code}`}>
        {send.busy ? t('metrics.sending') : certified ? t('metrics.requestRevocation') : t('metrics.requestCertification')}</button></div>
    </form>}
    {pending && <Card title={pending.title}>
      <p>{pending.reason}</p>
      <p data-testid={`mt-waiting-${code}`}>{t('metrics.awaitingReview', { requestedBy: pending.requestedBy ?? '' })}{canDecide ? '' : ` · ${session?.user === pending.requestedBy ? t('metrics.yours') : t('metrics.notYours')}`}</p>
      {canDecide && <form className="form-grid" noValidate onSubmit={(event) => event.preventDefault()} aria-label={t('metrics.decideOf', { title: pending.title })}>
        <p className="muted small">{t('metrics.commentHint')}</p>
        <FormErrors error={act.error} labels={{ comment: t('metrics.reviewComment') }} testid={`mt-decide-errors-${code}`} action={reload(act)} />
        <Field name="comment" label={t('metrics.reviewComment')} error={act.error}>
          <textarea name="comment" maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} data-testid={`mt-comment-${code}`} />
        </Field>
        <div className="actions-row">
          {ACTIONS.map((action) => <button key={action} className={`btn${action === 'approve' ? ' btn-primary' : ''}`} type="button" disabled={act.busy} aria-busy={act.busy || undefined}
            onClick={() => decide(action)} data-testid={`mt-${action}-${code}`}>{t(`metrics.act.${action}`)}</button>)}
        </div>
      </form>}
    </Card>}
    {requests.data?.some((request) => request.status !== 'SUBMITTED') && <details>
      <summary>{t('metrics.decisionHistory')}</summary>
      <ul>{requests.data.filter((request) => request.status !== 'SUBMITTED').map((request) =>
        <li key={request.id}>
          {request.title} · {request.status} · {request.requestedBy}
          {request.steps.map((step) => <p key={step.stepNo}>{step.decision} · {step.decidedBy}{step.comment ? ` · ${step.comment}` : ''}</p>)}
        </li>)}</ul>
    </details>}
  </Section>;
}

/** Downloads a file, or queues it when the server makes it in the background (202); says which, or what refused it. */
function useExport() {
  const run = useAct(); const [said, setSaid] = useState(null);
  const go = async (path, name, what) => { setSaid(null); const queued = await run.go(() => downloadReport(path, name)); if (queued != null) setSaid({ queued, what }); };
  return { ...run, go, said };
}

function Exported({ x, testid }) {
  const t = useT('bi');
  return <>
    <FormErrors error={x.error} testid={`${testid}-errors`} />
    {x.said && <p role="status" data-testid={testid}>{x.said.queued ? <>{t('metrics.exportQueued')}{' '}<Link to="/account/exports">{t('metrics.openMyExports')}</Link></> : x.said.what}</p>}
  </>;
}

function DomainMetrics({ session }) {
  const t = useT('bi');
  const { dateTime, money, number } = useFormat();
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState('');
  const [format, setFormat] = useState('csv');
  const base = ['bi', 'domain-metrics'];
  const list = useQuery({ queryKey: base, queryFn: () => read('/bi/metrics/domains'), retry: false });
  const params = new URLSearchParams(search ? { search } : {});
  const options = useQuery({ queryKey: [...base, code, 'projects', search],
    queryFn: () => read(`/bi/metrics/domains/${code}?${params}`), enabled: Boolean(code), retry: false });
  const observation = useQuery({ queryKey: [...base, code, projectId],
    queryFn: () => read(`/bi/metrics/domains/${code}?projectId=${projectId}`), enabled: Boolean(code && projectId), retry: false });
  const exp = useExport();
  // a value the source does not hold is a dash (said as no data), never 0
  const describe = (metric, value) => {
    if (value == null) return t('metrics.noValue');
    if (metric.unit === 'INR') return money(String(value));
    const formatted = number(String(value), { decimals: Math.log10(metric.scale) });
    return metric.lineage.aggregate ? `${formatted} ${metric.unit}` : metric.unit === '%' ? `${formatted}%` : formatted;
  };
  if (list.isPending) return <Skeleton label={t('metrics.approvedSourceMetrics')} />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.refetch} />;
  if (!list.data?.length) return null;
  const info = options.data;
  const data = observation.data;
  const project = info?.projects?.find((p) => String(p.id) === String(projectId));
  const download = () => exp.go(`/api/v1/bi/metrics/domains/${code}/export?${new URLSearchParams({ 'filter[projectId]': projectId, format })}`, `${code}-history.${format}`,
    t('metrics.domainExported', { metric: data.name, n: data.periods.length, format: format.toUpperCase() }));
  return <Section title={t('metrics.projectMetrics')}>
    <Field name="domain-metric-code" label={t('metrics.metric')}>
      <select value={code} onChange={(event) => { setCode(event.target.value); setSearch(''); setProjectId(''); exp.setError(null); }} data-testid="mt-metric">
        <option value="">{t('metrics.selectAMetric')}</option>
        {list.data.map((metric) => <option key={metric.code} value={metric.code}>{metric.name}</option>)}
      </select>
    </Field>
    {code && options.isPending && <Skeleton label={t('metrics.metricProjects')} />}
    {options.error && <ErrorState error={options.error} onRetry={options.refetch} />}
    {info && <>
      <Card title={info.name} subtitle={info.definition}>
        <p><strong>{info.certified ? t('metrics.certified') : t('metrics.uncertified')}</strong></p>
        <details>
          <summary>{t('metrics.metricLineage')}</summary>
          <dl>
            <dt>{t('metrics.calculation')}</dt><dd>{info.formula}</dd>
            <dt>{t('metrics.owner')}</dt><dd>{info.owner}</dd>
            <dt>{t('metrics.refresh')}</dt><dd>{t('metrics.liveOnDemandMonthly')}</dd>
            <dt>{t('metrics.dataset')}</dt><dd>{t('metrics.version', { dataset: info.lineage.dataset ?? '', datasetVersion: info.lineage.datasetVersion ?? '' })}</dd>
            <dt>{t('metrics.register')}</dt><dd>{info.lineage.source}</dd>
          </dl>
        </details>
      </Card>
      {info.canRead && <>
        <Field name="domain-project-search" label={t('metrics.findAProject')}>
          <input type="search" maxLength={80} value={search} onChange={(event) => { setSearch(event.target.value); setProjectId(''); }} data-testid="mt-search" />
        </Field>
        <Field name="domain-project-id" label={t('metrics.metricProject')}>
          <select value={projectId} onChange={(event) => setProjectId(event.target.value)} data-testid="mt-project">
            <option value="">{t('metrics.selectAProject')}</option>
            {info.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
        </Field>
        {!info.projects.length && <EmptyState title={t('metrics.noProjectsMatch')} message={t('metrics.noProjectsMatchBody')} />}
      </>}
      {projectId && observation.isPending && <Skeleton label={t('metrics.metricObservations')} />}
      {observation.error && <ErrorState error={observation.error} onRetry={observation.refetch} />}
      {data && <>
        <p className="muted" data-testid="mt-domain-scope">{t('metrics.domainScope', { metric: data.name, project: project ? `${project.code} ${project.name}` : projectId, n: data.periods.length })}</p>
        {data.live ? <Card title={data.lineage.aggregate ? t('metrics.latestSourceValue') : t('metrics.latestApprovedValue')} subtitle={data.live.sourcePeriod}>
          <p data-testid="mt-live">{describe(data, data.live.value)}{!data.lineage.aggregate && ` · ${t('metrics.sourceRevision', { v: data.live.sourceVersion })}`}</p>
          {data.live.value == null && <p className="muted" role="note">{t('metrics.noValueNote')}</p>}
          <div className="actions-row"><Link to={data.live.sourceRoute}>{data.lineage.aggregate ? t('metrics.openSourceReport') : t('metrics.openSourceRecord')}</Link></div>
        </Card> : <div data-testid="mt-nodata"><EmptyState title={t('metrics.noEligibleSourceData')} message={t('metrics.noEligibleSourceDataBody')} /></div>}
        <Section title={t('metrics.monthlyObservations')}>
          {data.canExport && data.periods.length > 0 && <div className="actions-row">
            <Field name="domain-export-format" label={t('metrics.metricFileFormat')}>
              <select value={format} onChange={(event) => setFormat(event.target.value)}>
                {['csv', 'xlsx', 'pdf'].map((item) => <option value={item} key={item}>{item.toUpperCase()}</option>)}
              </select>
            </Field>
            <button type="button" className="btn" disabled={exp.busy} aria-busy={exp.busy || undefined} onClick={download} data-testid="mt-domain-export">{exp.busy ? t('metrics.exporting') : t('metrics.exportMetricHistory')}</button>
          </div>}
          <Exported x={exp} testid="mt-domain-exported" />
          {!data.periods.length && <EmptyState title={t('metrics.noMonthlyObservationsYet')} message={t('metrics.noMonthlyObservationsBody')} />}
          <CardGrid>{data.periods.map((row) => <Card key={row.period} title={row.period} subtitle={dateTime(row.capturedAt)}>
            <p>{describe(data, row.value)}{' '}{t('metrics.sourcePeriod', { sourcePeriod: row.sourcePeriod ?? '' })}{!data.lineage.aggregate && ` · ${t('metrics.revision', { v: row.sourceVersion })}`}</p>
            <div className="actions-row"><Link to={row.sourceRoute}>{data.lineage.aggregate ? t('metrics.openSourceReport') : t('metrics.openCapturedSource')}</Link></div>
          </Card>)}</CardGrid>
        </Section>
      </>}
      {info.canCertify && <Certification key={code} code={code} certified={info.certified} session={session} />}
    </>}
  </Section>;
}

function DomainQuality() {
  const t = useT('bi');
  const result = useQuery({ queryKey: ['bi', 'domain-quality'], queryFn: () => read('/bi/metrics/domain-quality'), retry: false });
  if (result.isPending) return <Skeleton label={t('metrics.sourceCaptureQuality')} />;
  if (result.error) return <ErrorState error={result.error} onRetry={result.refetch} />;
  if (!result.data?.length) return null;
  return <CardGrid>{result.data.map((item) => <Card key={item.code} title={item.name}>
    <p>{t(`metrics.fresh.${item.freshness}`)}</p>
    {item.completeness && <p>{t(`metrics.quality.${item.completeness}`)} · {item.rows}{' '}{t('metrics.sourceRowsMissingValues', { missing: item.missing ?? '' })}</p>}
  </Card>)}</CardGrid>;
}

export function MetricCatalogue({ session }) {
  const t = useT('bi');
  usePageTitle(t('metrics.metricCatalogue'));
  const { dateTime, number } = useFormat();
  const cache = useQueryClient();
  const result = useQuery({ queryKey: catalogueKey, queryFn: () => read('/bi/metrics'), retry: false });
  const capture = useAct(); const [queued, setQueued] = useState(false);
  const exp = useExport();
  const [format, setFormat] = useState('csv');
  const data = result.data;
  const metric = data?.metric;
  const count = (value) => number(value, { decimals: 0 });
  const projects = (n) => (n === 1 ? t('metrics.oneProject', { n: count(n) }) : t('metrics.manyProjects', { n: count(n) }));
  const queue = async () => { setQueued(false); if (await capture.go(() => write('/bi/metrics/snapshots', {}))) setQueued(true); };
  const download = () => exp.go(`/api/v1/bi/metrics/history/export?format=${format}`, `project-history.${format}`, t('metrics.historyExported', { n: data.periods.length, format: format.toUpperCase() }));
  return <section aria-labelledby="mt-h" className="fin-page fin-masters bi-mt" data-testid="bi-metrics">
    <PageHeader id="mt-h" title={t('metrics.metricCatalogue')} />
    {result.isPending && <Skeleton label={t('metrics.metricCatalogue2')} />}
    {result.error?.status === 403 && <NoPermission what={t('metrics.metricCatalogue')} permission="bi.metric.catalogue.view" />}
    {result.error && result.error.status !== 403 && <ErrorState error={result.error} onRetry={result.refetch} />}
    {data && <>
      <p className="muted" data-testid="mt-scope">{metric?.evaluatedAt ? t('metrics.scope', { at: dateTime(metric.evaluatedAt) }) : t('metrics.scopeNoCount')}</p>
      {metric && (
      <Section title={metric.name} description={metric.definition}>
        <p><strong data-testid="mt-certified">{metric.certified ? t('metrics.certified') : t('metrics.uncertified')}</strong></p>
        {metric.evaluatedAt && <KpiTile testid="mt-count" valueTestid="mt-count-value" label={t('metrics.visibleProjects')} value={count(metric.value)} unit={t('metrics.projectsUnit')} to="/bi/reports" />}
        <details>
          <summary>{t('metrics.sourceLineage')}</summary>
          <dl>
            <dt>{t('metrics.dataset')}</dt><dd>{t('metrics.version', { dataset: metric.lineage.dataset ?? '', datasetVersion: metric.lineage.datasetVersion ?? '' })}</dd>
            <dt>{t('metrics.sourceRegister')}</dt><dd>{metric.lineage.source}</dd>
            <dt>{t('metrics.grouping')}</dt><dd>{metric.lineage.groupedBy}</dd>
            <dt>{t('metrics.calculation')}</dt><dd>{t('metrics.countOfVisibleProject')}</dd>
          </dl>
          {metric.evaluatedAt && <div className="actions-row"><Link to="/bi/reports">{t('metrics.openSourceReport')}</Link></div>}
        </details>
      </Section>
      )}
      {(data.freshness || data.canCapture) && <Section title={t('metrics.dataFreshnessQuality')}>
        {data.freshness && <p data-testid="mt-freshness">{t(`metrics.fresh.${data.freshness}`)}</p>}
        {data.canCapture && <div className="actions-row">
          <button type="button" className="btn" disabled={capture.busy} aria-busy={capture.busy || undefined} onClick={queue} data-testid="mt-capture">{capture.busy ? t('metrics.queuing') : t('metrics.queueMonthlyCapture')}</button>
          <button type="button" className="btn" disabled={result.isFetching} aria-busy={result.isFetching || undefined} onClick={() => {
            result.refetch();
            cache.invalidateQueries({ queryKey: ['bi', 'domain-quality'] });
            cache.invalidateQueries({ queryKey: ['bi', 'domain-metrics'] });
          }}>{t('metrics.refreshStatus')}</button>
        </div>}
        <FormErrors error={capture.error} testid="mt-capture-errors" />
        {queued && <p role="status" data-testid="mt-queued">{t('metrics.captureQueued')}{' '}<Link to="/admin/operations/jobs">{t('metrics.openJobs')}</Link></p>}
        {data.canExport && data.periods.length > 0 && <div className="actions-row">
          <Field name="metric-export-format" label={t('metrics.fileFormat')}>
            <select value={format} onChange={(event) => setFormat(event.target.value)}>
              {['csv', 'xlsx', 'pdf'].map((item) => <option value={item} key={item}>{item.toUpperCase()}</option>)}
            </select>
          </Field>
          <button type="button" className="btn" disabled={exp.busy} aria-busy={exp.busy || undefined} onClick={download} data-testid="mt-export">{exp.busy ? t('metrics.exporting') : t('metrics.exportHistory')}</button>
        </div>}
        <Exported x={exp} testid="mt-exported" />
        {data.freshness && !data.periods.length && <EmptyState title={t('metrics.noMonthlyCapturesYet')} message={t('metrics.noMonthlyCapturesBody')} />}
        <CardGrid>{data.periods.map(({ period, value, capturedAt, completeness }) =>
          <Card key={period} title={period} subtitle={dateTime(capturedAt)}>
            <p>{value !== undefined && `${projects(value)} · `}{completeness === 'COMPLETE' ? t('metrics.captureComplete') : t('metrics.captureIncomplete')}</p>
          </Card>)}</CardGrid>
        {data.canCapture && <DomainQuality />}
      </Section>}
      {metric && data.canCertify && <Certification certified={metric.certified} session={session} />}
      <DomainMetrics session={session} />
    </>}
  </section>;
}
