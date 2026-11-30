import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { bi } from './api.js';
import { LifecycleFilter } from './Pages.jsx';

const frequencies = { DAILY: 'Daily', WEEKLY: 'Weekly on Monday', MONTHLY: 'Monthly on the first day' };
const channels = { IN_APP: 'In-app notification', EMAIL: 'Email', WHATSAPP: 'WhatsApp' };
const runStatuses = { QUEUED: 'Queued', READY: 'Ready', FAILED: 'Failed', SKIPPED: 'Skipped' };
const deliveryStatuses = { SENT: 'Sent', DELIVERED: 'Delivered', PENDING: 'Pending', DEFERRED: 'Deferred', SKIPPED: 'Skipped', FAILED: 'Failed', PREFERENCE_DISABLED: 'Disabled in notification preferences' };
const initial = { name: '', savedReportId: '', state: '', frequency: 'WEEKLY', format: 'csv', channel: 'IN_APP' };

export function ReportSubscriptions() {
  const t = useT('bi');
  usePageTitle(t('subscriptions.reportSubscriptions'));
  const { dateTime, number } = useFormat();
  const cache = useQueryClient();
  const [form, setForm] = useState(initial);
  const update = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));
  const key = ['bi', 'subscriptions'];
  const result = useQuery({ queryKey: key, queryFn: bi.subscriptions, retry: false });
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  const subscribe = useMutation({ mutationFn: bi.saveSubscription, onSuccess: () => { setForm(initial); return refresh(); } });
  const change = useMutation({ mutationFn: bi.changeSubscription, onSuccess: refresh });
  const remove = useMutation({ mutationFn: bi.removeSubscription, onSuccess: refresh });
  const busy = subscribe.isPending || change.isPending || remove.isPending;
  const error = subscribe.error ?? change.error ?? remove.error;

  return <section>
    <PageHeader title={t('subscriptions.reportSubscriptions')} />
    {result.isPending && <Skeleton label={t('subscriptions.reportSubscriptions2')} />}
    {result.error && <ErrorState error={result.error} onRetry={result.refetch} />}
    {result.data && <>
      <Section title={form.id ? t('subscriptions.editSubscription') : t('subscriptions.newSubscription')}>
        <form onSubmit={(event) => {
          event.preventDefault();
          const { savedReportId, state, ...rest } = form;
          subscribe.mutate({ ...rest, ...(savedReportId ? { savedReportId: Number(savedReportId) } : state ? { state } : {}) });
        }}>
          <Field name="subscription-name" label={t('subscriptions.subscriptionName')}>
            <input required maxLength={80} value={form.name} onChange={(event) => update('name', event.target.value)} />
          </Field>
          <Field name="subscription-report" label={t('subscriptions.report')}>
            <select value={form.savedReportId} onChange={(event) => update('savedReportId', event.target.value)}>
              <option value="">{t('subscriptions.projectStatus')}</option>
              {result.data.savedReports.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              {form.savedReportId && !result.data.savedReports.some(({ id }) => String(id) === form.savedReportId)
                && <option value={form.savedReportId} disabled>{t('subscriptions.unavailableSavedReport')}</option>}
            </select>
          </Field>
          {!form.savedReportId && <LifecycleFilter state={form.state} onChange={(value) => update('state', value)} />}
          <Field name="subscription-frequency" label={t('subscriptions.frequency')} hint="Runs at 08:00 IST.">
            <select value={form.frequency} onChange={(event) => update('frequency', event.target.value)}>
              {Object.entries(frequencies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field name="subscription-format" label={t('subscriptions.fileFormat')}>
            <select value={form.format} onChange={(event) => update('format', event.target.value)}>
              {['csv', 'xlsx', 'pdf'].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}
            </select>
          </Field>
          <Field name="subscription-channel" label={t('subscriptions.notifyMeBy')} hint="Delivery follows your notification preferences. Files are available in My Exports.">
            <select value={form.channel} onChange={(event) => update('channel', event.target.value)}>
              {Object.entries(channels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <div className="actions-row">
            <button type="submit" className="btn btn-primary" disabled={busy}>{form.id ? t('subscriptions.saveSubscription') : t('subscriptions.createSubscription')}</button>
            {form.id && <button type="button" className="btn" disabled={busy} onClick={() => { setForm(initial); subscribe.reset(); }}>{t('subscriptions.cancelEdit')}</button>}
          </div>
        </form>
        {subscribe.isSuccess && <p role="status">{t('subscriptions.subscriptionSaved')}</p>}
        {error && <ErrorState error={error} />}
      </Section>
      <Section title={t('subscriptions.mySubscriptions')}>
        {!result.data.subscriptions.length && <EmptyState title={t('subscriptions.noSubscriptions')} />}
        <CardGrid>
          {result.data.subscriptions.map((item) => <Card key={item.id} title={item.name}>
            <p>{frequencies[item.frequency]} · {item.format.toUpperCase()} · {channels[item.channel]}</p>
            <p>{item.nextRunAt ? `Next run ${dateTime(item.nextRunAt)}` : t('subscriptions.paused')}</p>
            <div className="actions-row">
              <button type="button" className="btn" disabled={busy} onClick={() => {
                const { id, version, name, savedReportId, state, frequency, format, channel } = item;
                subscribe.reset();
                setForm({ id, version, name, savedReportId: savedReportId ? String(savedReportId) : '', state: state ?? '', frequency, format, channel });
              }}>{t('subscriptions.edit')}</button>
              <button type="button" className="btn" disabled={busy || form.id === item.id} onClick={() => change.mutate({ ...item, status: item.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' })}>
                {item.status === 'ACTIVE' ? t('subscriptions.pause') : t('subscriptions.resume')}
              </button>
              <button type="button" className="btn" disabled={busy || form.id === item.id} onClick={() => {
                if (window.confirm(`Remove ${item.name}?`)) remove.mutate(item);
              }}>{t('subscriptions.remove')}</button>
            </div>
          </Card>)}
        </CardGrid>
      </Section>
      <Section title={t('subscriptions.runAndDeliveryHistory')}>
        {result.data.usage.length > 0 && <p>{t('subscriptions.last30Days', { v: result.data.usage.map(({ status, total }) => `${runStatuses[status]} ${number(total, { decimals: 0 })}`).join(' · ') })}</p>}
        {!result.data.runs.length && <EmptyState title={t('subscriptions.noRunsYet')} />}
        <CardGrid>
          {result.data.runs.map((item) => <Card key={item.id} title={item.name} subtitle={dateTime(item.scheduledAt)}>
            <p>{runStatuses[item.status]}</p>
            {item.detail && <p>{item.detail}</p>}
            {item.deliveryStatus && <p>{t('subscriptions.notification')}{' '}{deliveryStatuses[item.deliveryStatus] ?? item.deliveryStatus}</p>}
            {item.status === 'READY' && <Link to="/account/exports">{t('subscriptions.openMyExports')}</Link>}
          </Card>)}
        </CardGrid>
      </Section>
    </>}
  </section>;
}

export function ReportUsage() {
  const t = useT('bi');
  usePageTitle(t('subscriptions.reportUsage'));
  const [days, setDays] = useState('30');
  const { number } = useFormat();
  const result = useQuery({ queryKey: ['bi', 'usage', days], queryFn: () => bi.usage(days), retry: false });
  return <section>
    <PageHeader title={t('subscriptions.reportUsage')} />
    <Field name="report-usage-period" label={t('subscriptions.period')}>
      <select value={days} onChange={(event) => setDays(event.target.value)}>
        {['7', '30', '90'].map((value) => <option key={value} value={value}>{t('subscriptions.lastDays', { value: value ?? '' })}</option>)}
      </select>
    </Field>
    {result.isPending && <Skeleton label={t('subscriptions.reportUsage2')} />}
    {result.error && <ErrorState error={result.error} onRetry={result.refetch} />}
    {result.data && <>
      <Section title={t('subscriptions.completedExports')}>
        {result.data.exports.length ? <ul>{result.data.exports.map(({ report, format, total }) => (
          <li key={`${report}:${format}`}>{report === 'bi.project_status' ? t('subscriptions.projectStatus') : t('subscriptions.projectStatusBuilder')} · {format.toUpperCase()} · {number(total, { decimals: 0 })}</li>
        ))}</ul> : <EmptyState title={t('subscriptions.noExportsInThis')} />}
      </Section>
      <Section title={t('subscriptions.scheduledRuns')}>
        {result.data.scheduledRuns.length ? <ul>{result.data.scheduledRuns.map(({ status, total }) => (
          <li key={status}>{runStatuses[status]} · {number(total, { decimals: 0 })}</li>
        ))}</ul> : <EmptyState title={t('subscriptions.noScheduledRunsIn')} />}
      </Section>
    </>}
  </section>;
}
