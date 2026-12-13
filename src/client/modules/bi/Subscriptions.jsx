import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { keepInAddress } from '../fin/masterParts.jsx';
import { bi } from './api.js';
import { FormErrors, check, summary, useAct } from './biParts.jsx';
import { LifecycleFilter } from './Pages.jsx';

// Part 27.01 (P731–P732): personal report subscriptions and the company's report usage. Every word comes from the bi catalogue; the server
// decides what a run exports (the subscriber's access at the time it runs) and refuses a duplicate name (409) or a stale version (409).
const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY'];
const CHANNELS = ['IN_APP', 'EMAIL', 'WHATSAPP'];
const FORMATS = ['csv', 'xlsx', 'pdf'];
const RUN_TONE = { QUEUED: 'IN_REVIEW', READY: 'APPROVED', FAILED: 'REJECTED', SKIPPED: 'CANCELLED' };
const initial = { name: '', savedReportId: '', state: '', frequency: 'WEEKLY', format: 'csv', channel: 'IN_APP' };
const say = (t, k, fallback) => { const v = t(k); return v === k ? fallback : v; };
const word = (t, prefix, code) => say(t, `subscriptions.${prefix}.${code}`, code);

/** What a subscription sends: the frequency, the file and the channel, in words (the cards and the summary of the form use the same line). */
const line = (t, s) => `${word(t, 'freq', s.frequency)} · ${s.format.toUpperCase()} · ${word(t, 'channel', s.channel)}`;

export function ReportSubscriptions() {
  const t = useT('bi'); const tf = useT('fin');
  usePageTitle(t('subscriptions.reportSubscriptions'));
  const { dateTime, number } = useFormat();
  const [form, setForm] = useState(initial);
  const [notice, setNotice] = useState(null);
  const [asking, setAsking] = useState(null);
  const act = useAct();
  const update = (field, value) => { setForm((previous) => ({ ...previous, [field]: value })); setNotice(null); };
  const result = useQuery({ queryKey: ['bi', 'subscriptions'], queryFn: bi.subscriptions, retry: false });
  const reports = result.data?.savedReports ?? [];
  const reportName = (s) => (s.savedReportId ? reports.find(({ id }) => String(id) === String(s.savedReportId))?.name ?? t('subscriptions.unavailableSavedReport') : t('subscriptions.projectStatus'));
  const stateName = (s) => (s.state ? say(t, `pages.state.${s.state}`, s.state) : null);
  const labels = { 'sub-name': t('subscriptions.subscriptionName'), 'sub-report': t('subscriptions.report') };

  const save = async (event) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!check(act.setError, { 'sub-name': !name ? t('subscriptions.v.name') : name.length > 80 ? t('subscriptions.v.nameLong') : null }, summary(tf))) return;
    const { savedReportId, state, ...rest } = form;
    const body = { ...rest, name, ...(savedReportId ? { savedReportId: Number(savedReportId) } : state ? { state } : {}) };
    const saved = await act.go(async () => (await bi.saveSubscription(body)).data);
    if (saved) {
      setForm(initial);
      setNotice(t('subscriptions.savedNotice', { name: saved.name, next: saved.nextRunAt ? dateTime(saved.nextRunAt) : t('subscriptions.paused') }));
    }
  };
  // the server's refusals put on the field they are about: a duplicate name (409 without a version clash) and an unavailable saved report (404)
  // one object per error, so the summary takes the focus once (not on every keystroke)
  const error = useMemo(() => (act.error && act.error.status === 409 && !/changed/i.test(act.error.form ?? '')
    ? { ...act.error, form: summary(tf)(1), fields: { 'sub-name': t('subscriptions.v.duplicate') } }
    : act.error && act.error.status === 404 && !act.error.fields ? { ...act.error, form: summary(tf)(1), fields: { 'sub-report': act.error.form } } : act.error), [act.error, t, tf]);
  const stale = act.error?.status === 409 && /changed/i.test(act.error.form ?? '');
  const flip = (item) => act.go(async () => (await bi.changeSubscription({ ...item, status: item.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' })).data)
    .then((x) => x && setNotice(t(x.status === 'ACTIVE' ? 'subscriptions.resumedNotice' : 'subscriptions.pausedNotice', { name: item.name })));
  const remove = (item) => act.go(async () => { await bi.removeSubscription(item); return true; })
    .then((x) => { setAsking(null); if (x) { setNotice(t('subscriptions.removedNotice', { name: item.name })); if (form.id === item.id) setForm(initial); } });

  return <section aria-labelledby="sub-h" className="fin-page fin-masters bi-sub" data-testid="bi-subscriptions">
    <PageHeader id="sub-h" title={t('subscriptions.reportSubscriptions')} />
    <p className="muted" data-testid="sub-scope">{t('subscriptions.scope')}</p>
    {result.isPending && <Skeleton label={t('subscriptions.reportSubscriptions2')} />}
    {result.error && <ErrorState error={result.error} onRetry={result.refetch} />}
    {result.data && <>
      <Section title={form.id ? t('subscriptions.editSubscription') : t('subscriptions.newSubscription')}>
        <form noValidate onSubmit={save} data-testid="sub-form" aria-busy={act.busy}>
          <FormErrors error={error} labels={labels} testid="sub-errors"
            action={stale ? <button type="button" className="btn" onClick={() => { act.reload(); setForm(initial); }} data-testid="sub-reload">{t('subscriptions.reload')}</button> : null} />
          <Field name="sub-name" label={t('subscriptions.subscriptionName')} error={error}>
            <input name="sub-name" required maxLength={80} value={form.name} onChange={(event) => update('name', event.target.value)} />
          </Field>
          <Field name="sub-report" label={t('subscriptions.report')} error={error}>
            <select name="sub-report" value={form.savedReportId} onChange={(event) => update('savedReportId', event.target.value)}>
              <option value="">{t('subscriptions.projectStatus')}</option>
              {reports.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              {form.savedReportId && !reports.some(({ id }) => String(id) === form.savedReportId)
                && <option value={form.savedReportId} disabled>{t('subscriptions.unavailableSavedReport')}</option>}
            </select>
          </Field>
          {!form.savedReportId && <LifecycleFilter state={form.state} onChange={(value) => update('state', value)} />}
          <Field name="sub-frequency" label={t('subscriptions.frequency')} hint={t('subscriptions.frequencyHint')}>
            <select name="sub-frequency" value={form.frequency} onChange={(event) => update('frequency', event.target.value)}>
              {FREQUENCIES.map((value) => <option key={value} value={value}>{word(t, 'freq', value)}</option>)}
            </select>
          </Field>
          <Field name="sub-format" label={t('subscriptions.fileFormat')}>
            <select name="sub-format" value={form.format} onChange={(event) => update('format', event.target.value)}>
              {FORMATS.map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}
            </select>
          </Field>
          <Field name="sub-channel" label={t('subscriptions.notifyMeBy')} hint={t('subscriptions.channelHint')}>
            <select name="sub-channel" value={form.channel} onChange={(event) => update('channel', event.target.value)}>
              {CHANNELS.map((value) => <option key={value} value={value}>{word(t, 'channel', value)}</option>)}
            </select>
          </Field>
          <p className="muted small" data-testid="sub-summary">{t('subscriptions.summary', { report: [reportName(form), stateName(form)].filter(Boolean).join(' · '), line: line(t, form) })}</p>
          <div className="actions-row">
            <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="sub-save">{act.busy ? t('subscriptions.saving') : form.id ? t('subscriptions.saveSubscription') : t('subscriptions.createSubscription')}</button>
            {form.id && <button type="button" className="btn" disabled={act.busy} onClick={() => { setForm(initial); act.setError(null); }}>{t('subscriptions.cancelEdit')}</button>}
          </div>
        </form>
        {notice && <p role="status" data-testid="sub-notice">{notice}</p>}
      </Section>
      <Section title={t('subscriptions.mySubscriptions')}>
        {!result.data.subscriptions.length && <EmptyState title={t('subscriptions.noSubscriptions')} message={t('subscriptions.noSubscriptionsBody')} />}
        <CardGrid testid="sub-list">
          {result.data.subscriptions.map((item) => <Card key={item.id} title={<span id={`sub-t-${item.id}`}>{item.name}</span>} testid={`sub-card-${item.id}`}>
            <p>{line(t, item)}</p>
            <p className="muted small">{[reportName(item), stateName(item)].filter(Boolean).join(' · ')}</p>
            <p>{item.nextRunAt ? t('subscriptions.nextRun', { at: dateTime(item.nextRunAt) }) : <StatusBadge status="CANCELLED" label={t('subscriptions.paused')} size="sm" />}</p>
            {asking === item.id ? <div className="actions-row" role="group" aria-labelledby={`sub-t-${item.id}`}>
              <span>{t('subscriptions.removeAsk', { name: item.name })}</span>
              <button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => remove(item)} data-testid={`sub-remove-yes-${item.id}`}>{t('subscriptions.removeYes')}</button>
              <button type="button" className="btn" disabled={act.busy} onClick={() => setAsking(null)} data-testid={`sub-remove-no-${item.id}`}>{t('subscriptions.keep')}</button>
            </div> : <div className="actions-row">
              <button type="button" className="btn" aria-describedby={`sub-t-${item.id}`} disabled={act.busy} onClick={() => {
                const { id, version, name, savedReportId, state, frequency, format, channel } = item;
                act.setError(null); setNotice(null);
                setForm({ id, version, name, savedReportId: savedReportId ? String(savedReportId) : '', state: state ?? '', frequency, format, channel });
              }} data-testid={`sub-edit-${item.id}`}>{t('subscriptions.edit')}</button>
              <button type="button" className="btn" aria-describedby={`sub-t-${item.id}`} disabled={act.busy || form.id === item.id} onClick={() => flip(item)} data-testid={`sub-flip-${item.id}`}>
                {item.status === 'ACTIVE' ? t('subscriptions.pause') : t('subscriptions.resume')}
              </button>
              <button type="button" className="btn" aria-describedby={`sub-t-${item.id}`} disabled={act.busy || form.id === item.id} onClick={() => { setAsking(item.id); setNotice(null); }} data-testid={`sub-remove-${item.id}`}>{t('subscriptions.remove')}</button>
            </div>}
          </Card>)}
        </CardGrid>
      </Section>
      <Section title={t('subscriptions.runAndDeliveryHistory')}>
        <p className="muted small">{t('subscriptions.historyScope')}</p>
        {result.data.usage.length > 0 && <p data-testid="sub-usage">{t('subscriptions.last30Days', {
          v: result.data.usage.map(({ status, total }) => `${word(t, 'run', status)} ${number(total, { decimals: 0 })}`).join(' · '),
          total: number(result.data.usage.reduce((sum, { total }) => sum + total, 0), { decimals: 0 }),
        })}</p>}
        {!result.data.runs.length && <EmptyState title={t('subscriptions.noRunsYet')} message={t('subscriptions.noRunsBody')} />}
        {result.data.runs.length > 0 && <CardGrid testid="sub-runs">
          {result.data.runs.map((item) => <Card key={item.id} title={item.name} subtitle={dateTime(item.scheduledAt)}>
            <p><StatusBadge status={RUN_TONE[item.status]} label={word(t, 'run', item.status)} size="sm" /></p>
            {item.detail && <p>{item.detail}</p>}
            {item.deliveryStatus && <p>{t('subscriptions.notification')}{' '}{word(t, 'delivery', item.deliveryStatus)}</p>}
            {item.status === 'READY' && <Link to="/account/exports">{t('subscriptions.openMyExports')}</Link>}
          </Card>)}
        </CardGrid>}
      </Section>
    </>}
  </section>;
}

const PERIODS = ['7', '30', '90'];

export function ReportUsage() {
  const t = useT('bi');
  usePageTitle(t('subscriptions.reportUsage'));
  const asked = useSearch().get('days');
  const [days, setDays] = useState(PERIODS.includes(asked) ? asked : '30');
  const { number, dateTime } = useFormat();
  const result = useQuery({ queryKey: ['bi', 'usage', days], queryFn: () => bi.usage(days), retry: false });
  const n = (v) => number(v, { decimals: 0 });
  const since = new Date(Date.now() - Number(days) * 86_400_000).toISOString();
  const exportsTotal = (result.data?.exports ?? []).reduce((sum, { total }) => sum + total, 0);
  const runsTotal = (result.data?.scheduledRuns ?? []).reduce((sum, { total }) => sum + total, 0);
  const choose = (value) => { setDays(value); keepInAddress({ days: value === '30' ? '' : value }); };
  return <section aria-labelledby="usage-h" className="fin-page fin-masters bi-sub" data-testid="bi-usage">
    <PageHeader id="usage-h" title={t('subscriptions.reportUsage')} />
    <Field name="report-usage-period" label={t('subscriptions.period')}>
      <select value={days} onChange={(event) => choose(event.target.value)}>
        {PERIODS.map((value) => <option key={value} value={value}>{t('subscriptions.lastDays', { value })}</option>)}
      </select>
    </Field>
    <p className="muted" data-testid="usage-scope">{t('subscriptions.usageScope', { from: dateTime(since), days })}</p>
    {result.isPending && <Skeleton label={t('subscriptions.reportUsage2')} />}
    {result.isFetching && !result.isPending && <p role="status" className="muted small">{t('subscriptions.updating')}</p>}
    {result.error && <ErrorState error={result.error} onRetry={result.refetch} />}
    {result.data && <>
      <Section title={t('subscriptions.completedExports')}>
        {result.data.exports.length ? <>
          <ul data-testid="usage-exports">{result.data.exports.map(({ report, format, total }) => (
            <li key={`${report}:${format}`}>{report === 'bi.project_status' ? t('subscriptions.projectStatus') : t('subscriptions.projectStatusBuilder')} · {format.toUpperCase()} · {n(total)}</li>
          ))}</ul>
          <p data-testid="usage-exports-total"><strong>{t('subscriptions.exportsTotal', { n: n(exportsTotal) })}</strong></p>
        </> : <EmptyState title={t('subscriptions.noExportsInThis')} message={t('subscriptions.noDataBody')} />}
      </Section>
      <Section title={t('subscriptions.scheduledRuns')}>
        {result.data.scheduledRuns.length ? <>
          <ul data-testid="usage-runs">{result.data.scheduledRuns.map(({ status, total }) => (
            <li key={status}>{word(t, 'run', status)} · {n(total)}</li>
          ))}</ul>
          <p data-testid="usage-runs-total"><strong>{t('subscriptions.runsTotal', { n: n(runsTotal) })}</strong></p>
        </> : <EmptyState title={t('subscriptions.noScheduledRunsIn')} message={t('subscriptions.noDataBody')} />}
      </Section>
    </>}
  </section>;
}
