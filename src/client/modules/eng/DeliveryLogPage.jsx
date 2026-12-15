import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useMemo, useState } from 'react';
import Chart from '../../platform/charts/Chart.jsx';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { authHeaders, deliveriesUrl, useDeliveries, useDeliverySummary, useRetryDelivery } from '../../platform/notifications/api.js';
import { can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Delivery Log (part 04.06, section 7.4): what each channel did with each notification: sent, held for a digest, waiting to be tried again, failed or skipped, and why. A failed or
// skipped message can be sent again. Addresses are partly hidden; the text of a message is not shown here.
const STATUS = { PENDING: ['submitted', 'syncStatus.group.waiting'], DEFERRED: ['returned', 'engChoice.HeldForADigest'], SENT: ['approved', 'document.sent'], DELIVERED: ['approved', 'engChoice.Delivered'], FAILED: ['rejected', 'engChoice.Failed'], SKIPPED: ['cancelled', 'engChoice.Skipped'] };
const CHANNEL = { IN_APP: 'engChoice.InTheCentre', EMAIL: 'templateEditor.eMail', SMS: 'engChoice.TextMessage', WHATSAPP: 'ruleBuilder.whatsapp', PUSH: 'engChoice.Push' };
const EMPTY = { channel: '', status: '', user: '', from: '', to: '', q: '' };
const PAGE = 25;

export default function DeliveryLogPage({ session }) {
  const tt = useT('eng');
  const channelLabels = useEngLabels(CHANNEL);
  const statusLabels = useEngLabels(STATUS);
  usePageTitle(tt('deliveryLog.deliveryLog'));
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState('');
  const invalidDates = Boolean(filters.from && filters.to && filters.from > filters.to);
  const list = useDeliveries({ ...filters, limit: PAGE, offset: (page - 1) * PAGE }, !invalidDates);
  const sum = useDeliverySummary(filters, !invalidDates);
  const retry = useRetryDelivery();
  const chart = useMemo(() => sum.data && ({ categories: Object.keys(sum.data.grid).filter((c) => sum.data.grid[c].total).map((c) => channelLabels[c]), series: ['SENT', 'DELIVERED', 'DEFERRED', 'PENDING', 'SKIPPED', 'FAILED'].map((s) => ({ name: statusLabels[s][1], values: Object.keys(sum.data.grid).filter((c) => sum.data.grid[c].total).map((c) => sum.data.grid[c][s]) })), unit: 'messages' }), [sum.data, channelLabels, statusLabels]);
  const download = async (format) => {
    setExporting(format);
    setNotice('');
    try {
      const res = await fetch(deliveriesUrl(format, filters), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `deliveries.${format}` }).click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice(tt('workflowMonitor.exportFailed'));
    } finally {
      setExporting('');
    }
  };
  if (list.error?.status === 403) return <NoPermission what={tt('engWhat.theDeliveryLog')} permission="ntf.delivery.view" />;
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setError(null); setNotice(''); setPage(1); };
  const period = [
    filters.from && tt('accountabilityReport.periodFrom', { date: filters.from }),
    filters.to && tt('accountabilityReport.periodTo', { date: filters.to }),
  ].filter(Boolean).join(' · ') || tt('workflowMonitor.allDates');
  const scope = [period, channelLabels[filters.channel] || tt('deliveryLog.allChannels'),
    statusLabels[filters.status]?.[1] || tt('deliveryLog.anyStatus'), filters.user, filters.q].filter(Boolean).join(' · ');
  const t = sum.data?.totals;
  return (
    <section className="eng-notification-admin eng-workspace" aria-labelledby="dl-title" data-testid="delivery-log">
      <PageHeader id="dl-title" title={tt('deliveryLog.deliveryLog')} subtitle={tt('deliveryLog.whatEachChannelDid')} />
      {notice && <p role="status" className="notice" data-testid="dl-notice">{notice}</p>}
      {error && <p role="alert" className="error">{error.form}</p>}
      <form className="srch-form" role="search" aria-label={tt('deliveryLog.reportParameters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('deliveryLog.channel')}</span><select value={filters.channel} onChange={(e) => set({ channel: e.target.value })}><option value="">{tt('deliveryLog.allChannels')}</option>{Object.entries(channelLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('deliveryLog.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('deliveryLog.anyStatus')}</option>{Object.entries(statusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('deliveryLog.from')}</span><input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="field"><span>{tt('deliveryLog.to')}</span><input type="date" aria-invalid={invalidDates} value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="field"><span>{tt('deliveryLog.person')}</span><input value={filters.user} onChange={(e) => set({ user: e.target.value })} /></label>
        <label className="field"><span>{tt('deliveryLog.words')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={tt('deliveryLog.clearFilters')} /></button>}
      </form>
      {invalidDates && <p role="alert" className="error">{tt('accountabilityReport.dateOrder')}</p>}
      {sum.isError && <ErrorState title={tt('deliveryLog.theLogCouldNot')} error={sum.error} onRetry={() => sum.refetch()} />}
      {!invalidDates && <p className="muted small">{scope}</p>}
      {exporting && <p role="status">{tt('workflowMonitor.preparing')}</p>}
      {d?.total > 100 && <p className="muted">{tt('notificationReport.exportLimit')}</p>}
      {t && <KpiRow aria-label={tt('deliveryLog.totals')} data-testid="dl-totals">
        <KpiTile kind="count" label={tt('deliveryLog.messageS')} value={t.total} />
        <KpiTile kind="risk" label={tt('deliveryLog.failed')} value={t.failed} valueTestid="dl-failed" />
        <KpiTile kind="count" label={tt('deliveryLog.waitingOrHeld')} value={t.pending} />
      </KpiRow>}
      {chart && chart.categories.length > 0 && <Chart type="stacked" data={chart} title={tt('deliveryLog.messagesByChannelAnd')} exportName="deliveries-by-channel" />}
      <div className="srch-tools">
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('deliveryLog.exportXlsx')}</button>
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('csv')}><Truncate text={tt('deliveryLog.exportCsv')} /></button>
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('pdf')}><Truncate text={tt('deliveryLog.exportPdf')} /></button>
      </div>
      {list.isPending && !invalidDates && <Skeleton label={tt('deliveryLog.loadingTheLog')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={tt('deliveryLog.theLogCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={tt('deliveryLog.noDeliveryMatches')} message={tt('engMessage.notificationsReachThisLogAsThey')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('deliveryLog.deliveries')}>
          <table className="grid">
            <thead><tr><th>{tt('deliveryLog.when')}</th><th>{tt('deliveryLog.person')}</th><th>{tt('deliveryLog.channel')}</th><th>{tt('deliveryLog.notification')}</th><th>{tt('deliveryLog.status')}</th><th className="num">{tt('deliveryLog.attempts')}</th><th>{tt('deliveryLog.reason')}</th><th><span className="sr-only">{tt('deliveryLog.actions')}</span></th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} data-testid={`dl-row-${r.id}`}>
                <td data-label={tt('deliveryLog.when')}>{formatDateTime(r.at)}</td><td data-label={tt('deliveryLog.person')}>{r.user}<br /><span className="muted small">{r.address ?? ''}</span></td><td data-label={tt('deliveryLog.channel')}>{channelLabels[r.channel]}</td>
                <th scope="row" data-label={tt('deliveryLog.notification')}><Truncate text={r.title} /><br /><span className="muted small">{r.template}</span></th>
                <td data-label={tt('deliveryLog.status')}><StatusBadge status={statusLabels[r.status][0]} label={statusLabels[r.status][1]} />{r.deliverAfter && r.status === 'DEFERRED' ? <><br /><span className="muted small">{tt('deliveryLog.until', { deliverAfter: formatDateTime(r.deliverAfter) })}</span></> : null}</td>
                <td className="num" data-label={tt('deliveryLog.attempts')}>{r.attempts}</td><td data-label={tt('deliveryLog.reason')} className="small">{r.lastError ?? ''}</td>
                <td data-label={tt('deliveryLog.actions')}>{['FAILED', 'SKIPPED'].includes(r.status) && can(session, 'ntf.delivery.retry') && <button type="button" className="btn btn-small" disabled={retry.isPending} onClick={() => { setError(null); retry.mutate(r.id, { onSuccess: () => setNotice(tt('engMessage.resend')), onError: (e) => setError(errorInfo(e)) }); }}>{tt('deliveryLog.sendAgain')}<span className="sr-only"> {r.title}</span></button>}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      {d && <div className="pager"><span>{d.total}{' '}{tt('deliveryLog.deliveryIesPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('deliveryLog.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('deliveryLog.next')} /></button></div>}
    </section>
  );
}
