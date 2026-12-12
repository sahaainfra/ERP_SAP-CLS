import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { useSession } from '../core/api/index.js';
import { useFlagOn } from '../../platform/shell/api.js';
import { bill, qs } from './api.js';
import './mb.css';
import { ErrorLine, big, holds, keepInAddress, useRunner } from './BillParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import OverviewSwitch from '../../platform/dashboard/OverviewSwitch.jsx';

// QS Management Dashboard (part 22.08): the chain from work done to money collected, the variations and claims in progress, the queues of work to do, the margin of the subcontract bills against the client's certification and the indicators of value leaking away. Every tile and queue opens the records behind it.
const mf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); const money = (v) => (v == null ? '—' : `₹ ${mf.format(v)}`);
const TONE = { green: 'APPROVED', amber: 'RETURNED', red: 'REJECTED', neutral: 'DRAFT' };
const QUEUES = ['mbPending', 'billsToPrepare', 'certAwaited', 'deviationDue'];

function DrillPanel({ kind, projectId, onClose }) {
  // P634: the panel takes the focus when it opens (a keyboard or screen reader user is told what opened) and gives it back on Close
  const head = useRef(null); useEffect(() => { head.current?.focus(); }, [kind]);
  const t = useT('bill'); const q = useQuery({ queryKey: ['bill', 'qs-drill', kind, projectId], queryFn: () => bill.get(`/qs-dashboard/drill${qs({ kind, projectId })}`), retry: false });
  return (
    <div className="mdm-panel" data-testid="bill-qd-drill" data-kind={kind} role="region" aria-labelledby="qd-drill-h"><h2 id="qd-drill-h" tabIndex={-1} ref={head}>{t(`qd.k.${kind}`)}</h2>
      {q.isPending ? <Skeleton label={t(`qd.k.${kind}`)} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.rows.length === 0 ? <p className="muted">{t('qd.drillEmpty')}</p> : (
        <div className="table-scroll" role="region" aria-label={t(`qd.k.${kind}`)} tabIndex={0}><table className="data-table"><thead><tr><th>{t('project')}</th><th>{t('rt.ref')}</th><th>{t('qd.what')}</th><th className="num">{t('qd.value')}</th><th className="num">{t('qd.age')}</th></tr></thead>
          <tbody>{q.data.rows.map((r, i) => <tr key={`${r.ref}-${i}`} data-testid="bill-qd-drill-row"><td>{r.project}</td><td><Link to={r.link}>{r.ref}</Link></td><td>{r.description ?? r.state ?? '—'}</td><td className="num">{r.value == null ? '—' : money(r.value)}</td><td className="num">{r.ageDays ?? '—'}</td></tr>)}</tbody></table></div>)}
      <div className="actions-row no-print"><button type="button" className="btn" onClick={onClose} data-testid="bill-qd-drill-close">{t('rc.close')}</button></div></div>
  );
}

// P634: the project and the open drill-down are kept in the address (reload, Back, a shared link); Export shows only with bill.qs_dashboard.export,
// shows progress and says when it fails; the links to other pages show only with their grants and flags; each Records and List button is named
// with its figure; Close gives the focus back to the button that opened the records.
const DRILLS = new Set(['workNotMeasured', 'measuredNotCertified', 'certifiedNotBilled', 'billedNotCollected', 'variationPipeline', 'claimsPending', 'overdueSubmission', 'unbilledWip', ...QUEUES]);
function QsDashboardPageClassic() {
  const t = useT('bill'); usePageTitle(t('qd.title')); const sp = useSearch(); const session = useSession(); const { run, busy, error } = useRunner();
  const [projectId, setProjectId] = useState(sp.get('projectId') ?? ''); const [drill, setDrill] = useState(() => (DRILLS.has(sp.get('drill')) ? sp.get('drill') : null));
  useEffect(() => { keepInAddress({ projectId, drill }); }, [projectId, drill]);
  const reconOn = useFlagOn('ff.bill.p2202', holds(session, 'bill.qty_recon.view')); const hubOn = useFlagOn('ff.bill.p2206', holds(session, 'bill.invoice_hub.view')); const retentionOn = useFlagOn('ff.bill.p2207', holds(session, 'bill.retention.view'));
  const close = () => { const from = drill; setDrill(null); requestAnimationFrame(() => document.querySelector(`[data-testid="bill-qd-open-${from}"]`)?.focus()); };
  const o = useQuery({ queryKey: ['bill', 'qs-options'], queryFn: () => bill.get('/qs-dashboard/options'), retry: false });
  const q = useQuery({ queryKey: ['bill', 'qs-dashboard', projectId], queryFn: () => bill.get(`/qs-dashboard${qs({ projectId })}`), retry: false, placeholderData: (p) => p });
  if (q.error?.status === 403) return <NoPermission what={t('qd.title')} permission="bill.qs_dashboard.view" />; if (q.isPending) return <Skeleton label={t('qd.title')} rows={6} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const b = d.backToBack;
  return (
    <section aria-labelledby="qd-h" data-testid="bill-qs-dashboard" className="bill-register bill-figures"><PageHeader id="qd-h" title={t('qd.title')} subtitle={t('qd.intro', { date: d.asOf })} />
      <div className="mdm-panel no-print"><div className="form-grid"><Field label={t('project')} name="projectId" error={null}><select value={projectId} onChange={(e) => { setProjectId(e.target.value); setDrill(null); }} style={big} data-testid="bill-qd-project"><option value="">{t('qd.portfolio')}</option>{(o.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field></div>
        <div className="actions-row">{holds(session, 'bill.qs_dashboard.export') && <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => run(() => bill.exportFile(`/qs-dashboard/export${qs({ projectId })}`, 'qs-dashboard.csv'))} data-testid="bill-qd-export">{busy ? t('rc.exporting') : t('rc.export')}</button>}{reconOn && <Link to="/bill/qty-recon">{t('qd.recon')}</Link>}{hubOn && <Link to="/bill/invoice-hub">{t('hub.title')}</Link>}{retentionOn && <Link to={`/bill/retention${qs({ projectId })}`}>{t('rt.title')}</Link>}</div>
        <ErrorLine error={error} id="bill-qd-error" /></div>
      {d.empty ? <div className="empty-state"><h2>{t('qd.emptyTitle')}</h2><p>{t('qd.emptyBody')}</p></div> : (<>
        <KpiRow data-testid="bill-qd-tiles">{d.kpis.map((k) => (
          <KpiTile label={t(`qd.k.${k.key}`)} value={k.unit === 'Rs' ? money(k.value) : k.value} amount={k.unit === 'Rs' ? k.value : undefined} kind={k.unit === 'Rs' ? 'money' : 'count'} tone={k.status} valueTestid={`bill-qd-kpi-${k.key}-value`} key={k.key} data-testid={`bill-qd-kpi-${k.key}`} data-status={k.status}><div><StatusBadge status={TONE[k.status]} label={t(`qd.s.${k.status}`)} /></div>{k.note && <div className="muted">{k.note}</div>}<div className="actions-row no-print"><button type="button" className="btn" aria-pressed={drill === k.key} aria-label={t('qd.recordsOf', { what: t(`qd.k.${k.key}`) })} onClick={() => setDrill(k.key)} data-testid={`bill-qd-open-${k.key}`}>{t('qd.records')}</button> <Link className="btn" to={k.drill} aria-label={t('qd.listOf', { what: t(`qd.k.${k.key}`) })}>{t('qd.list')}</Link></div></KpiTile>))}</KpiRow>
        {drill && <DrillPanel kind={drill} projectId={projectId} onClose={close} />}
        <h2>{t('qd.queues')}</h2>
        <CardGrid testid="bill-qd-queues">{QUEUES.map((k) => { const x = d.queues[k]; return (
          <Card title={<>{t(`qd.k.${k}`)} <span className="muted">({x.count})</span></>} count={x.count > 5 ? { shown: 5, total: x.count } : null} key={k} data-testid={`bill-qd-queue-${k}`} data-count={x.count}>{x.late > 0 && <div><StatusBadge status="REJECTED" label={t('qd.late', { n: x.late })} /></div>}{x.rows.length === 0 ? <p className="muted">{t('qd.queueEmpty')}</p> : <ul>{x.rows.slice(0, 5).map((r, i) => <li key={`${r.ref}-${i}`}><Link to={r.link} data-testid={`bill-qd-queue-${k}-row`}>{r.ref}</Link> {r.project}{r.amount != null ? ` · ${money(r.amount)}` : ''}{r.ageDays != null ? ` · ${t('qd.days', { n: r.ageDays })}` : ''}</li>)}</ul>}<div className="no-print"><button type="button" className="btn" aria-pressed={drill === k} aria-label={t('qd.recordsOf', { what: t(`qd.k.${k}`) })} onClick={() => setDrill(k)} data-testid={`bill-qd-open-${k}`}>{t('qd.records')}</button></div></Card>); })}</CardGrid>
        <h2 id="qd-b2b-h">{t('qd.b2b')}</h2>
        <div className="table-scroll" role="region" aria-labelledby="qd-b2b-h" tabIndex={0}><table className="data-table" data-testid="bill-qd-b2b"><thead><tr><th>{t('project')}</th><th className="num">{t('qd.certified')}</th><th className="num">{t('qd.subBilled')}</th><th className="num">{t('qd.margin')}</th></tr></thead>
          <tbody>{b.rows.length === 0 ? <tr><td colSpan={4} className="muted">{t('qd.noB2b')}</td></tr> : b.rows.map((r) => <tr key={r.projectId}><td>{r.project}</td><td className="num">{money(r.certified)}</td><td className="num">{money(r.subBilled)}</td><td className="num">{b.masked ? t('qd.masked') : money(r.margin)}</td></tr>)}
            <tr data-testid="bill-qd-b2b-total"><th>{t('qd.total')}</th><th className="num">{money(b.certified)}</th><th className="num">{money(b.subBilled)}</th><th className="num" data-testid="bill-qd-margin">{b.masked ? t('qd.masked') : `${money(b.margin)}${b.marginPct != null ? ` (${b.marginPct}%)` : ''}`}</th></tr></tbody></table></div>
        <h2>{t('qd.leakage')}</h2>
        <ul data-testid="bill-qd-leakage">{d.leakage.map((l) => <li key={l.key} data-status={l.status}><StatusBadge status={TONE[l.status]} label={t(`qd.s.${l.status}`)} /> <Link to={l.drill}>{t(`qd.l.${l.key}`)}</Link>: <strong>{money(l.value)}</strong></li>)}</ul>
        <p data-testid="bill-qd-pending">{t('qd.pending', { n: d.pending })} <Link to="/approvals">{t('dash.approvals')}</Link></p>
        {!projectId && d.portfolio.length > 0 && (<><h2 id="qd-pf-h">{t('qd.portfolio')}</h2>
          <div className="table-scroll" role="region" aria-labelledby="qd-pf-h" tabIndex={0}><table className="data-table" data-testid="bill-qd-portfolio"><thead><tr><th>{t('project')}</th><th className="num">{t('qd.k.workNotMeasured')}</th><th className="num">{t('qd.k.measuredNotCertified')}</th><th className="num">{t('qd.k.certifiedNotBilled')}</th><th className="num">{t('qd.k.billedNotCollected')}</th><th className="num">{t('qd.k.unbilledWip')}</th></tr></thead>
            <tbody>{d.portfolio.map((p) => <tr key={p.projectId} data-testid="bill-qd-portfolio-row"><td><button type="button" className="btn" aria-label={t('qd.showProject', { project: `${p.project} ${p.name}` })} onClick={() => { setProjectId(String(p.projectId)); setDrill(null); }}>{p.project}</button> {p.name}</td><td className="num">{money(p.workNotMeasured)}</td><td className="num">{money(p.measuredNotCertified)}</td><td className="num">{money(p.certifiedNotBilled)}</td><td className="num">{money(p.billedNotCollected)}</td><td className="num">{money(p.unbilledWip)}</td></tr>)}</tbody></table></div></>)}
      </>)}
    </section>
  );
}

/** With ff.ui.p16605 the overview page of cards (part 166.5), else the page as it was. */
export default function QsDashboardPage() {
  return <OverviewSwitch code="ov-qs" heading="QS Management Dashboard" intro="Unbilled work, certification and billing, margin and the queues of the QS. Each card reads the QS dashboard service; the View all link opens the list behind it with the same project." Classic={QsDashboardPageClassic} />;
}
