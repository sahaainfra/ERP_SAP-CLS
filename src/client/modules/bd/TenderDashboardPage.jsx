import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { inr, inrShort, tdr } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf } from './cls.js';

// Tender Dashboard (business development, part 08.02): the live tenders and their value, the submissions this week, the bid / no-bid ratio, the tenders by stage, the deadlines of the next fourteen days, and the person's own approvals, tasks, addenda to read and
// queries without an answer; what needs attention. Every figure links to the records behind it.
// P273: "Read on …" (India time) with Refresh; each amount with its exact value on hover and in the stage list's words; no tender at all said as such (not as a row of zeros), a ratio without a
// decision as "—"; the approvals link only when something waits, the drill-downs and the links under the page only to pages the person may open; 44 px targets.
const TONE = { RED: 'OVERDUE', AMBER: 'AT_RISK', GREEN: 'ACTIVE' };
export default function TenderDashboardPage() {
  const t = useT('bd');
  usePageTitle(t('tdash.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const q = useQuery({ queryKey: ['bd', 'tender-dashboard'], queryFn: tdr.dashboard, retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('tdash.title')} permission="bd.tender.view" />;
  const d = q.data;
  const total = d ? d.byStage.reduce((n, s) => n + s.count, 0) : 0;
  const max = d ? Math.max(1, ...d.byStage.map((x) => x.count)) : 1;
  const links = [['bd.tender.view', '/bd/tenders', t('tenders.title')], ['bd.tender.view', '/bd/tender-calendar', t('cal.title')], ['bd.bid_decision.view', '/bd/bid-decisions', t('bids.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="tdash-title" data-testid="tender-dashboard" className="hr-cls bd-pages">
      <PageHeader id="tdash-title" title={t('tdash.title')} />
      {q.isPending ? <Skeleton label={t('tdash.title')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <AsOf query={q} t={t} testid="tdash-asof" />
          <dl className="op-figures" data-testid="tdash-tiles">
            <div><dt>{t('tdash.live')}</dt><dd><Link to="/bd/tenders?filter[stage][in]=OPEN,BID,READY" aria-label={`${t('tdash.live')}: ${d.tiles.live}`}><span data-testid="tile-live">{d.tiles.live}</span></Link> <span className="muted small" data-testid="tile-live-value" title={inr(d.tiles.liveValue)}>{inrShort(d.tiles.liveValue)}</span></dd></div>
            <div><dt>{t('tdash.dueWeek')}</dt><dd data-testid="tile-due">{d.tiles.dueThisWeek}</dd></div>
            <div><dt>{t('tdash.ready')}</dt><dd data-testid="tile-ready">{d.tiles.ready}</dd></div>
            <div><dt>{t('tdash.awaiting')}</dt><dd data-testid="tile-awaiting">{d.tiles.awaitingDecision}</dd></div>
            <div><dt>{t('tdash.bidRatio')}</dt><dd data-testid="tile-ratio">{d.tiles.bidRatio == null ? '—' : `${d.tiles.bidRatio}%`} <span className="muted small">{t('tdash.bidNoBid', { bid: d.tiles.bid, noBid: d.tiles.noBid })}</span></dd></div>
          </dl>
          <h2>{t('tdash.byStage')}</h2>
          {total === 0 ? <EmptyState title={t('tdash.noTenders')} message={t('tdash.noTendersHint')} /> : (
            <ul className="trn-bars" aria-label={t('tdash.byStage')} data-testid="tdash-stages">{d.byStage.map((s) => <li key={s.stage} data-stage={s.stage} data-count={s.count}><Link to={`/bd/tenders?filter[stage]=${s.stage}`}>{t(`tstage.${s.stage}`)}</Link><span className="trn-bar" role="img" aria-label={t('tdash.stageBar', { n: s.count, value: inr(s.value) })}><span style={{ inlineSize: `${Math.round((s.count / max) * 100)}%` }} /></span><span title={inr(s.value)}>{s.count} · {inrShort(s.value)}</span></li>)}</ul>)}
          <h2>{t('tdash.upcoming')}</h2>
          {d.upcoming.length === 0 ? <EmptyState title={t('tdash.noUpcoming')} message={t('tdash.noUpcomingHint')} /> : (
            <ul className="mdm-list" data-testid="tdash-upcoming">{d.upcoming.map((e, i) => <li key={i} data-kind={e.kind}><StatusBadge status={TONE[e.tone]} label={e.daysLeft === 0 ? t('cal.today') : t('td.daysLeft', { n: e.daysLeft })} /> <strong>{t(`ekind.${e.kind}`)}</strong> · {e.date}{e.time ? ` ${e.time}` : ''} · <Link to={`/bd/tender?id=${e.tenderId}`}>{e.docNo}</Link> {e.name}</li>)}</ul>)}
          <h2>{t('dash.mine')}</h2>
          <ul className="mdm-list" data-testid="tdash-mine">
            <li>{t('tdash.approvals')}: <span className="bd-count" data-testid="tdash-approvals">{d.myActions.approvals > 0 ? <Link to="/inbox">{d.myActions.approvals}</Link> : d.myActions.approvals}</span></li>
            <li>{t('tdash.toAck')}: <span data-testid="tdash-ack">{d.myActions.addendaToAcknowledge}</span></li>
            <li>{t('tdash.queries')}: <span data-testid="tdash-queries">{d.myActions.queriesWaiting}</span></li>
            {d.myActions.tasks.map((x) => <li key={x.id} data-testid="tdash-task"><Link to={`/bd/tender?id=${x.tenderId}`}>{x.docNo}</Link> · {x.title} · <span className={x.overdue ? 'field-error' : 'muted'}>{x.dueDate}</span></li>)}
          </ul>
          <h2>{t('dash.alerts')}</h2>
          {d.alerts.length === 0 ? <p className="muted">{t('dash.noAlerts')}</p> : <ul className="mdm-list" data-testid="tdash-alerts">{d.alerts.map((a, i) => <li key={i}><StatusBadge status="AT_RISK" label={t(`talert.${a.kind}`)} /> <Link to={a.route}>{a.text}</Link></li>)}</ul>}
        </>)}
      {links.length > 0 && <p className="small hr-links" data-testid="tdash-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
