import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, px } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf } from '../bd/cls.js';
import { Region, useAddressParams } from '../site/records-parts.jsx';
import { Related } from './proc-parts.jsx';

// Expediting dashboard (part 15.07, FR-05): long-lead items, milestones past their date, orders expected after the date required on site (with the activities that wait for them), inspections called, shipments on their way and dispatches blocked for want of a release note.
// P429: the project is kept in the address; the dashboard says when it was read and for which project; each tile is the server's count, and each table below it counts its rows in its foot so the
// tile and the drill-down can be compared; a section with nothing in it says so in words (no data) instead of disappearing, while a tile of 0 stays a count; every row has its document as the row
// header and lateness is said in words as well as colour; the tables scroll on a phone. What is at risk, late, due or blocked stays the server's.
function Section({ t, id, caption, head, rows, empty }) {
  return (
    <section aria-labelledby={`${id}-h`} data-testid={`${id}-section`}><h2 id={`${id}-h`}>{caption}</h2>
      {rows.length === 0 ? <p className="muted" data-testid={`${id}-empty`}>{empty}</p> : (
        <Region label={caption} testid={`${id}-region`}><table className="data-table" data-testid={id}><caption className="sr-only">{caption}</caption><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows}</tbody>
          <tfoot><tr><th scope="row">{t('cls.shown')}</th><td colSpan={head.length - 1} data-testid={`${id}-count`}>{rows.length}</td></tr></tfoot></table></Region>)}
    </section>
  );
}

export default function ExpeditingDashboardPage() {
  const t = useT('proc'); usePageTitle(t('x.dashTitle'));
  const [a, setA] = useAddressParams({ projectId: '' }); const projectId = a.projectId;
  const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: px.projects, retry: false }); const q = useQuery({ queryKey: ['proc', 'xpd-dash', projectId], queryFn: () => px.dashboard(projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('x.dashTitle')} permission="proc.expediting_plan.view" />;
  if (q.isPending) return <Skeleton label={t('x.dashTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const k = d.tiles; const tone = (n) => (n === 0 ? 'neutral' : 'error');
  const project = (pq.data ?? []).find((p) => String(p.id) === projectId);
  const none = t('cls.none');
  return (
    <section className="hr-cls bd-pages" aria-labelledby="xd-h" data-testid="proc-xd"><PageHeader id="xd-h" title={t('x.dashTitle')} subtitle={t('x.dashIntro')} />
      <Related t={t} links={[{ to: '/proc/expediting-plans', text: t('x.plansTitle'), testid: 'xd-to-plans' }, { to: '/proc/inspections', text: t('x.inspTitle'), testid: 'xd-to-insp' }, { to: '/proc/shipments', text: t('x.shipTitle'), testid: 'xd-to-ship' }, { to: '/proc/po-tracker', text: t('o.trackerTitle'), testid: 'xd-to-tracker' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('x.dashTitle')}><div className="form-grid">
        <Field label={t('x.project')} name="projectId"><select id="xd-project-i" value={projectId} onChange={(ev) => setA({ projectId: ev.target.value })} data-testid="xd-project"><option value="">{t('x.allProjects')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field></div></form>
      <AsOf query={q} t={t} testid="xd-asof" />
      <p className="muted" data-testid="xd-scope">{project ? `${project.code} · ${project.name}` : t('x.allProjects')}</p>
      <KpiRow label={t('x.dashTitle')} testid="xd-tiles">
        <KpiTile kind="count" label={t('x.tilePlans')} value={k.activePlans} testid="xd-plans-tile" valueTestid="xd-plans" />
        <KpiTile kind="count" label={t('x.tileLongLead')} value={k.longLead} testid="xd-longlead-tile" valueTestid="xd-longlead" />
        <KpiTile kind="count" tone={tone(k.atRisk)} label={t('x.tileAtRisk')} value={k.atRisk} testid="xd-atrisk-tile" valueTestid="xd-atrisk" />
        <KpiTile kind="count" tone={tone(k.delayedMilestones)} label={t('x.tileDelayed')} value={k.delayedMilestones} testid="xd-delayed-tile" valueTestid="xd-delayed" />
        <KpiTile kind="count" label={t('x.tileInsp')} value={k.inspectionsDue} testid="xd-insp-tile" valueTestid="xd-insp" />
        <KpiTile kind="count" label={t('x.tileTransit')} value={k.inTransit} testid="xd-transit-tile" valueTestid="xd-transit" />
        <KpiTile kind="count" tone={tone(k.blocked)} label={t('x.tileBlocked')} value={k.blocked} testid="xd-blocked-tile" valueTestid="xd-blocked" />
      </KpiRow>
      <Section t={t} id="xd-risk-table" caption={t('x.atRiskTitle')} empty={none} head={[t('x.plan'), t('x.order'), t('x.vendor'), t('x.requiredOnSite'), t('x.eta'), t('x.daysLate'), t('x.activities')]}
        rows={d.atRisk.map((x) => <tr key={x.planId} data-testid="xd-risk-row"><th scope="row"><Link to={`/proc/expediting-plans?id=${x.planId}`}>{x.docNo}</Link></th><td>{x.poNo}</td><td>{x.vendor}</td><td>{fmtDate(x.requiredOnSite)}</td><td>{fmtDate(x.eta)}</td><td className="num"><StatusBadge status="REJECTED" label={t('o.lateBy', { n: x.daysLate })} /></td><td>{x.activities.map((v) => v.code).join(', ') || '—'}</td></tr>)} />
      <Section t={t} id="xd-delayed-table" caption={t('x.delayedTitle')} empty={none} head={[t('x.plan'), t('x.order'), t('x.milestone'), t('x.planned'), t('x.daysLate')]}
        rows={d.delayed.map((x) => <tr key={x.milestoneId} data-testid="xd-delayed-row"><th scope="row"><Link to={`/proc/expediting-plans?id=${x.planId}`}>{x.docNo}</Link></th><td>{x.poNo}</td><td>{x.name}</td><td>{fmtDate(x.plannedDate)}</td><td className="num"><StatusBadge status="REJECTED" label={t('o.lateBy', { n: x.daysLate })} /></td></tr>)} />
      <Section t={t} id="xd-insp-table" caption={t('x.inspDueTitle')} empty={none} head={[t('x.inspection'), t('x.order'), t('x.type'), t('x.callDate')]}
        rows={d.inspections.map((x) => <tr key={x.id} data-testid="xd-insp-row"><th scope="row"><Link to={`/proc/inspections?id=${x.id}`}>{x.docNo}</Link></th><td>{x.poNo}</td><td>{t(`x.t.${x.itype}`)}</td><td>{fmtDate(x.callDate)}{x.overdue && <> <StatusBadge status="REJECTED" label={t('x.overdue')} /></>}</td></tr>)} />
      <Section t={t} id="xd-transit-table" caption={t('x.transitTitle')} empty={none} head={[t('x.shipment'), t('x.order'), t('x.vendor'), t('x.eta')]}
        rows={d.shipments.map((x) => <tr key={x.id} data-testid="xd-transit-row"><th scope="row"><Link to={`/proc/shipments?id=${x.id}`}>{x.docNo}</Link>{x.isOdc ? ` · ${t('x.odc')}` : ''}</th><td>{x.poNo}</td><td>{x.vendor}</td><td>{fmtDate(x.eta)}</td></tr>)} />
      <Section t={t} id="xd-blocked-table" caption={t('x.blockedTitle')} empty={none} head={[t('x.shipment'), t('x.order')]}
        rows={d.blocked.map((x) => <tr key={x.id} data-testid="xd-blocked-row"><th scope="row"><Link to={`/proc/shipments?id=${x.id}`}>{x.docNo}</Link></th><td>{x.poNo}</td></tr>)} />
    </section>
  );
}
