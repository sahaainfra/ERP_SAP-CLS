import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { alertsUrl, authHeaders, useAlertAct, useAlertBulk, useAlertSummary, useAlerts } from '../../platform/alerts/api.js';
import { Field, Link, Tile, errorInfo, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import { ALERT_STATUS, SEVERITY } from './alerts-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';

// Alert Centre (part 04.09, section 7.3): the alerts that concern you, and the alerts of the projects you manage, with the most serious and the oldest first. An alert is acknowledged ("I have seen it")
// and then resolved with a note saying what was done; several can be acknowledged together. A rule that raises the same alert again within its window does not make a second one.
const EMPTY = { status: 'open', severity: '', rule: '', q: '' };
const PAGE = 25;

export default function AlertCentrePage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <AlertCentre key={scope} scope={scope} />;
}

function AlertCentre({ scope }) {
  const t = useT('eng');
  const alertStatusLabels = useEngLabels(ALERT_STATUS);
  const severityLabels = useEngLabels(SEVERITY);
  usePageTitle(t('alertCentre.alertCentre'));
  const [view, setView] = useState('mine');
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState([]);
  const [resolving, setResolving] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const sum = useAlertSummary(scope);
  const list = useAlerts({ view, ...filters, limit: PAGE, offset: (page - 1) * PAGE }, scope);
  const act = useAlertAct();
  const bulk = useAlertBulk();
  const once = useOneAtATime();
  const exportOnce = useOneAtATime();
  const attempt = useRef(null);
  const noteInput = useRef(null);
  useEffect(() => { if (resolving) noteInput.current?.focus(); }, [resolving]);
  const [exporting, setExporting] = useState(false);
  const download = exportOnce(async (format) => {
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(alertsUrl(format, { view, status: filters.status }), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `alerts.${format}` }).click();
      URL.revokeObjectURL(url);
    } catch { setError({ form: t('alertCentre.exportFailed') }); }
    finally { setExporting(false); }
  });
  const d = list.isSuccess ? list.data : undefined;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  useEffect(() => {
    if (d && page > pages) { setPage(pages); setPicked([]); }
  }, [d, page, pages]);
  useEffect(() => {
    if (list.error?.status === 403 && view === 'project') {
      setView('mine'); setPage(1); setPicked([]); setResolving(null); setNote('');
    }
  }, [list.error, view]);
  if (list.error?.status === 403 && view !== 'project') return <NoPermission what={t('engWhat.theseAlerts')} permission="alr.alert.view" />;
  const set = (p) => { setFilters((f) => ({ ...f, ...p })); setPage(1); setPicked([]); };
  const write = once(async (body, multiple) => {
    setError(null);
    setNotice('');
    const signature = JSON.stringify(body);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    const payload = { ...body, key: attempt.current.key };
    try {
      if (multiple) {
        const r = await bulk.mutateAsync(payload);
        setNotice(t('engMessage.ack', { count: r.done.length, failed: r.failed.length ? t('engMessage.failedAck', { count: r.failed.length, error: r.failed[0].message }) : '' }));
        setPicked([]);
      } else {
        await act.mutateAsync(payload);
        setNotice(body.action === 'ack' ? 'Acknowledged.' : 'Resolved.');
        if (body.action === 'resolve') { setResolving(null); setNote(''); }
        setPicked((p) => p.filter((x) => x !== body.id));
      }
      attempt.current = null;
    } catch (err) { setError(errorInfo(err)); }
  });
  const busy = act.isPending || bulk.isPending;
  const s = sum.data;
  const rows = d?.rows ?? [];
  const actable = rows.filter((a) => a.canAct && a.status === 'OPEN');
  return (
    <section className="eng-workspace" aria-labelledby="ac-title" data-testid="alert-centre">
      <PageHeader id="ac-title" title={t('alertCentre.alertCentre')} subtitle={t('alertCentre.whatNeedsYourAttention')} />
      {notice && <p role="status" className="notice" data-testid="ac-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="ac-error">{error.form}</p>}
      {s && <KpiRow data-testid="alert-tiles">
        <Tile label={t('alertCentre.openForMe')} value={s.mine} status={s.mine ? 'warning' : 'success'} testId="tile-mine" />
        <Tile label={t('alertCentre.criticalForMe')} value={s.mineCritical} status={s.mineCritical ? 'danger' : 'success'} testId="tile-critical" />
        <Tile label={t('alertCentre.notYetSeen')} value={s.mineNew} testId="tile-new" />
      </KpiRow>}
      <div className="srch-tools">
        <div className="op-tabs" role="tablist" aria-label={t('alertCentre.whoseAlerts')}>
          <button type="button" role="tab" aria-selected={view === 'mine'} className={view === 'mine' ? 'op-tab is-active' : 'op-tab'} onClick={() => { setView('mine'); setPage(1); setPicked([]); }}><Truncate text={t('alertCentre.myAlerts')} /></button>
          {s?.canViewProject && <button type="button" role="tab" aria-selected={view === 'project'} className={view === 'project' ? 'op-tab is-active' : 'op-tab'} onClick={() => { setView('project'); setPage(1); setPicked([]); }}><Truncate text={t('alertCentre.projectAlerts')} /></button>}
        </div>
        <button type="button" className="btn" aria-busy={exporting} disabled={exporting} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{t('alertCentre.exportXlsx')}</button>
        <button type="button" className="btn" aria-busy={exporting} disabled={exporting} onClick={() => download('csv')}><Truncate text={t('alertCentre.exportCsv')} /></button>
        <button type="button" className="btn" aria-busy={exporting} disabled={exporting} onClick={() => download('pdf')}><Truncate text={t('alertCentre.exportPdf')} /></button>
      </div>
      <form className="srch-form" role="search" aria-label={t('alertCentre.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('alertCentre.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{t('alertCentre.any')}</option><option value="open">{t('alertCentre.notResolved')}</option>{Object.entries(alertStatusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('alertCentre.severity')}</span><select value={filters.severity} onChange={(e) => set({ severity: e.target.value })}><option value="">{t('alertCentre.any')}</option>{Object.entries(severityLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('alertCentre.rule')}</span><input value={filters.rule} onChange={(e) => set({ rule: e.target.value.trim() })} placeholder={t('alertCentre.taskOverdue')} /></label>
        <label className="field"><span>{t('alertCentre.words')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={t('alertCentre.clearFilters')} /></button>}
      </form>
      {picked.length > 0 && <div className="srch-tools" role="group" aria-label={t('alertCentre.forTheChosenAlerts')}><span>{t('alertCentre.chosen', { pickedCount: picked.length ?? '' })}</span><button type="button" className="btn" disabled={busy} onClick={() => write({ ids: picked, action: 'ack' }, true)}><Truncate text={t('alertCentre.acknowledgeThem')} /></button><button type="button" className="btn" onClick={() => setPicked([])}><Truncate text={t('alertCentre.clearTheChoice')} /></button></div>}
      {resolving && (
        <form className="card wf-inline" aria-label={t('alertCentre.resolveTheAlert')} onSubmit={(e) => { e.preventDefault(); if (note.trim().length >= 3) write({ id: resolving, action: 'resolve', note }, false); }}>
          <Field label={t('alertCentre.whatWasDoneAbout')} name="resolution" error={error}><input ref={noteInput} required minLength={3} disabled={busy} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></Field>
          <button type="submit" className="btn btn-primary" disabled={busy || note.trim().length < 3}><Truncate text={t('alertCentre.resolve')} /></button><button type="button" className="btn" disabled={busy} onClick={() => setResolving(null)}><Truncate text={t('alertCentre.cancel')} /></button>
        </form>)}
      {list.isPending && <Skeleton label={t('alertCentre.loadingTheAlerts')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('alertCentre.theAlertsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && (rows.length === 0 ? <EmptyState title={t('alertCentre.noAlertHere')} message={t('engMessage.nothingNeedsYourAttentionWithThese')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('alertCentre.alerts')}>
          <table className="grid">
            <thead><tr><th><span className="sr-only">{t('alertCentre.choose')}</span></th><th>{t('alertCentre.severity')}</th><th>{t('alertCentre.alert')}</th><th>{t('alertCentre.record')}</th><th>{t('alertCentre.since')}</th><th>{t('alertCentre.status')}</th><th><span className="sr-only">{t('alertCentre.actions')}</span></th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id} data-testid={`alert-${a.id}`}>
                <td data-label={t('alertCentre.choose')}>{a.canAct && a.status === 'OPEN' && <label className="alert-choice"><input type="checkbox" aria-label={t('engDetail.chooseAlert', { a: a.id })} checked={picked.includes(a.id)} onChange={() => setPicked(picked.includes(a.id) ? picked.filter((x) => x !== a.id) : [...picked, a.id])} /></label>}</td>
                <td data-label={t('alertCentre.severity')}><StatusBadge status={severityLabels[a.severity][0]} label={severityLabels[a.severity][1]} /></td>
                <th scope="row" data-label={t('alertCentre.alert')}>{a.message}<br /><span className="muted small">{a.ruleCode}{a.occurrences > 1 ? `, raised ${a.occurrences} times` : ''}{a.escalatedAt ? t('alertCentre.escalated') : ''}</span>{a.resolution && <><br /><span className="small">{t('alertCentre.resolved', { resolution: a.resolution ?? '' })}</span></>}</th>
                <td data-label={t('alertCentre.record')}>{a.route ? <Link to={a.route}><Truncate text={a.label ?? t('alertCentre.open')} /></Link> : a.label}</td>
                <td data-label={t('alertCentre.since')}>{formatDateTime(a.firstSeenAt)}</td>
                <td data-label={t('alertCentre.status')}><StatusBadge status={alertStatusLabels[a.status][0]} label={alertStatusLabels[a.status][1]} />{a.acknowledgedBy && a.status !== 'OPEN' ? <><br /><span className="muted small">{a.acknowledgedBy}</span></> : null}</td>
                <td data-label={t('alertCentre.actions')}>{a.canAct && a.status === 'OPEN' && <button type="button" className="btn btn-small" disabled={busy} onClick={() => write({ id: a.id, action: 'ack' }, false)} aria-label={t('engDetail.acknowledge', { a: a.id })}><Truncate text={t('alertCentre.acknowledge')} /></button>}
                  {a.canAct && a.status !== 'RESOLVED' && <button type="button" className="btn btn-small" disabled={busy} onClick={() => { if (resolving !== a.id) { setResolving(a.id); setNote(''); setError(null); } }} aria-label={t('engDetail.resolve', { a: a.id })}><Truncate text={t('alertCentre.resolve')} /></button>}</td>
              </tr>))}</tbody>
          </table>
        </div>))}
      {actable.length > 1 && picked.length === 0 && <p className="muted small">{t('alertCentre.chooseSeveralAlertsTo')}</p>}
      <div className="pager"><span>{d?.total ?? 0}{' '}{t('alertCentre.alertSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => { setPage(page - 1); setPicked([]); }}><Truncate text={t('alertCentre.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => { setPage(page + 1); setPicked([]); }}><Truncate text={t('alertCentre.next')} /></button></div>
    </section>
  );
}
