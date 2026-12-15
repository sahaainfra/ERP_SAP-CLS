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
import { authHeaders, messagesUrl, useMessage, useMessages, useMessageSummary, useRetryMessage } from '../../platform/comm/api.js';
import { can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Communication Log (part 04.07, section 7.1): every message the gateway sent, received or refused, with its channel, status, route (which connector was tried) and the reason it did not leave.
// Numbers and addresses are partly hidden; a one-time code never appears. A conversation shows what was sent and what came back for one record.
export const STATUS = { QUEUED: ['submitted', 'engChoice.Queued'], SENDING: ['submitted', 'engChoice.Sending'], SENT: ['approved', 'document.sent'], DELIVERED: ['approved', 'engChoice.Delivered'], READ: ['approved', 'engChoice.Read'], FAILED: ['rejected', 'engChoice.Failed'], BLOCKED: ['returned', 'controlPoints.blocked'], RECEIVED: ['approved', 'communicationLog.received'], CANCELLED: ['cancelled', 'verify.cancelled'] };
export const CHANNEL = { EMAIL: 'templateEditor.eMail', SMS: 'engChoice.TextMessage', WHATSAPP: 'ruleBuilder.whatsapp', PUSH: 'engChoice.Push' };
const EMPTY = { channel: '', status: '', direction: '', from: '', to: '', q: '' };
const PAGE = 25;

function Detail({ id, onClose, session }) {
  const tt = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  const channelLabels = useEngLabels(CHANNEL);
  const q = useMessage(id);
  const retry = useRetryMessage();
  const [error, setError] = useState(null);
  if (q.isPending) return <Skeleton label={tt('communicationLog.loadingTheMessage')} rows={3} />;
  if (q.isError) return <ErrorState title={tt('communicationLog.theMessageCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const m = q.data;
  return (
    <section className="card" aria-label={tt('engDetail.message', { a: m.id })} data-testid="cl-detail">
      <div className="wf-inline"><h2>{tt('communicationLog.message', { id: m.id ?? '' })}</h2><button type="button" className="btn btn-small" onClick={onClose}><Truncate text={tt('communicationLog.close')} /></button></div>
      <p><StatusBadge status={statusLabels[m.status][0]} label={statusLabels[m.status][1]} /> {channelLabels[m.channel]} {m.direction === 'IN' ? tt('communicationLog.receivedFrom') : tt('communicationLog.to2')} {m.to}</p>
      {m.blockReason && <p role="status" className="notice" data-testid="cl-block">{tt('communicationLog.refused')}{' '}{m.error ?? m.blockReason}</p>}
      {m.error && !m.blockReason && <p className="error small">{m.error}</p>}
      {m.subject && <p><strong><Truncate text={m.subject} /></strong></p>}
      <p className="muted">{m.body}</p>
      {m.route.length > 0 && <>
        <h3><Truncate text={tt('communicationLog.route')} lines={2} /></h3>
        <ol aria-label={tt('communicationLog.connectorsTried')} data-testid="cl-route">{m.route.map((r, i) => <li key={i}><code>{r.connector}</code>: {r.ok ? tt('communicationLog.delivered') : `failed${r.error ? `: ${r.error}` : ''}`}</li>)}</ol>
      </>}
      {m.thread?.length > 1 && <>
        <h3><Truncate text={tt('communicationLog.conversation')} lines={2} /></h3>
        <ul aria-label={tt('communicationLog.conversation')} data-testid="cl-thread">{m.thread.map((t) => <li key={t.id}><span className="muted small">{formatDateTime(t.at)}</span> {t.direction === 'IN' ? tt('communicationLog.theyWrote') : tt('communicationLog.weSent')}: {t.body}</li>)}</ul>
      </>}
      {error && <p role="alert" className="error">{error.form}</p>}
      {m.status === 'FAILED' && can(session, 'comm.channel.edit') && <button type="button" className="btn" disabled={retry.isPending} onClick={() => { setError(null); retry.mutate(m.id, { onError: (er) => setError(errorInfo(er)) }); }}><Truncate text={tt('communicationLog.sendAgain')} /></button>}
    </section>
  );
}

export default function CommunicationLogPage({ session }) {
  const tt = useT('eng');
  const channelLabels = useEngLabels(CHANNEL);
  const statusLabels = useEngLabels(STATUS);
  usePageTitle(tt('communicationLog.communicationLog'));
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState('');
  const invalidDates = Boolean(filters.from && filters.to && filters.from > filters.to);
  const list = useMessages({ ...filters, limit: PAGE, offset: (page - 1) * PAGE }, !invalidDates);
  const sum = useMessageSummary(filters, !invalidDates);
  const chart = useMemo(() => sum.data && ({ categories: Object.keys(sum.data.grid).filter((c) => sum.data.grid[c].total).map((c) => channelLabels[c]), series: ['SENT', 'DELIVERED', 'READ', 'QUEUED', 'SENDING', 'BLOCKED', 'FAILED', 'RECEIVED', 'CANCELLED'].map((s) => ({ name: statusLabels[s][1], values: Object.keys(sum.data.grid).filter((c) => sum.data.grid[c].total).map((c) => sum.data.grid[c][s]) })) }), [sum.data, channelLabels, statusLabels]);
  const download = async (format) => {
    setExporting(format);
    setNotice('');
    try {
      const res = await fetch(messagesUrl(format, filters), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `communication-log.${format}` }).click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice(tt('workflowMonitor.exportFailed'));
    } finally {
      setExporting('');
    }
  };
  if (list.error?.status === 403) return <NoPermission what={tt('engWhat.theCommunicationLog')} permission="comm.log.view" />;
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setOpen(null); setNotice(''); setPage(1); };
  const period = [
    filters.from && tt('accountabilityReport.periodFrom', { date: filters.from }),
    filters.to && tt('accountabilityReport.periodTo', { date: filters.to }),
  ].filter(Boolean).join(' · ') || tt('workflowMonitor.allDates');
  const scope = [period, channelLabels[filters.channel] || tt('communicationLog.allChannels'),
    statusLabels[filters.status]?.[1] || tt('communicationLog.anyStatus'), ({ IN: tt('communicationLog.received'), OUT: tt('communicationLog.sent') })[filters.direction], filters.q].filter(Boolean).join(' · ');
  const t = sum.data?.totals;
  return (
    <section className="eng-notification-admin eng-workspace" aria-labelledby="cl-title" data-testid="comm-log">
      <PageHeader id="cl-title" title={tt('communicationLog.communicationLog')} subtitle={tt('communicationLog.everyEMailText')} />
      {notice && <p role="status" className="notice">{notice}</p>}
      <form className="srch-form" role="search" aria-label={tt('communicationLog.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('communicationLog.channel')}</span><select value={filters.channel} onChange={(e) => set({ channel: e.target.value })}><option value="">{tt('communicationLog.allChannels')}</option>{Object.entries(channelLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('communicationLog.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('communicationLog.anyStatus')}</option>{Object.entries(statusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('communicationLog.direction')}</span><select value={filters.direction} onChange={(e) => set({ direction: e.target.value })}><option value="">{tt('communicationLog.both')}</option><option value="OUT">{tt('communicationLog.sent')}</option><option value="IN">{tt('communicationLog.received')}</option></select></label>
        <label className="field"><span>{tt('communicationLog.from')}</span><input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="field"><span>{tt('communicationLog.to')}</span><input type="date" aria-invalid={invalidDates} value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="field"><span>{tt('communicationLog.words')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={tt('communicationLog.clearFilters')} /></button>}
      </form>
      {invalidDates && <p role="alert" className="error">{tt('accountabilityReport.dateOrder')}</p>}
      {sum.isError && <ErrorState title={tt('communicationLog.theLogCouldNot')} error={sum.error} onRetry={() => sum.refetch()} />}
      {!invalidDates && <p className="muted small">{scope}</p>}
      {exporting && <p role="status">{tt('workflowMonitor.preparing')}</p>}
      {d?.total > 100 && <p className="muted">{tt('notificationReport.exportLimit')}</p>}
      {t && <KpiRow aria-label={tt('communicationLog.totals')} data-testid="cl-totals">
        <KpiTile kind="count" label={tt('communicationLog.messageS')} value={t.total} />
        <KpiTile kind="risk" label={tt('communicationLog.failed')} value={t.failed} valueTestid="cl-failed" />
        <KpiTile kind="risk" label={tt('communicationLog.blocked')} value={t.blocked} valueTestid="cl-blocked" />
        <KpiTile kind="time" label={tt('communicationLog.waiting')} value={t.waiting} />
      </KpiRow>}
      {chart && chart.categories.length > 0 && <Chart type="stacked" data={chart} title={tt('communicationLog.messagesByChannelAnd')} exportName="communication-by-channel" />}
      <div className="srch-tools">
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('communicationLog.exportXlsx')}</button>
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('csv')}><Truncate text={tt('communicationLog.exportCsv')} /></button>
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('pdf')}><Truncate text={tt('communicationLog.exportPdf')} /></button>
      </div>
      {open && <Detail key={open} id={open} session={session} onClose={() => setOpen(null)} />}
      {list.isPending && !invalidDates && <Skeleton label={tt('communicationLog.loadingTheLog')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={tt('communicationLog.theLogCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={tt('communicationLog.noMessageMatches')} message={tt('engMessage.messagesAppearHereAsTheSystem')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('communicationLog.messages')}>
          <table className="grid">
            <thead><tr><th>{tt('communicationLog.when')}</th><th>{tt('communicationLog.channel')}</th><th>{tt('communicationLog.address')}</th><th>{tt('communicationLog.message2')}</th><th>{tt('communicationLog.status')}</th><th>{tt('communicationLog.connector')}</th><th><span className="sr-only">{tt('communicationLog.actions')}</span></th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} data-testid={`cl-row-${r.id}`}>
                <td data-label={tt('communicationLog.when')}>{formatDateTime(r.at)}</td><td data-label={tt('communicationLog.channel')}>{channelLabels[r.channel]}<br /><span className="muted small">{r.direction === 'IN' ? tt('communicationLog.received2') : r.purpose.toLowerCase()}</span></td>
                <td data-label={tt('communicationLog.address')}>{r.to}</td>
                <th scope="row" data-label={tt('communicationLog.message2')}>{r.subject ?? r.template ?? tt('communicationLog.text')}<br /><span className="muted small">{r.relatedEntity ? `${r.relatedEntity} ${r.relatedId}` : ''}</span></th>
                <td data-label={tt('communicationLog.status')}><StatusBadge status={statusLabels[r.status][0]} label={statusLabels[r.status][1]} />{r.error ? <><br /><span className="muted small">{r.error}</span></> : null}</td>
                <td data-label={tt('communicationLog.connector')}>{r.connector ?? ''}{r.route.length > 1 ? <><br /><span className="muted small">{tt('communicationLog.afterFailed', { v: r.route.length - 1 })}</span></> : null}</td>
                <td data-label={tt('communicationLog.actions')}><button type="button" className="btn btn-small" onClick={() => setOpen(r.id)} aria-label={tt('engDetail.openMessage', { a: r.id })}><Truncate text={tt('communicationLog.open')} /></button></td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      {d && <div className="pager"><span>{d.total}{' '}{tt('communicationLog.messageSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('communicationLog.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('communicationLog.next')} /></button></div>}
    </section>
  );
}
