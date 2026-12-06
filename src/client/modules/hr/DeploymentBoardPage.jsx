import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, deploy } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Deployment Board (HR, part 07.03): per site, the people in force on the chosen day grouped by crew, and the count of each designation against the plan (a gap is a post to fill, a surplus is shown too).
// A person moves to another crew of the site by drag and drop, or by their "Move to crew" list (keyboard): that is an amendment of the deployment sent for approval at once, and the person stays in the old crew until it is
// approved; Undo withdraws it. The server decides whether the move is allowed and says why not. Legend, zoom, filters, Print (PDF through the browser) and Export are on the page.
// P188: the day, project and site are in the address (a reload, a shared link or Back opens the same board); the totals of what is shown (sites, people deployed against the posts planned, changes waiting)
// are said with the time the board was read; a move or an Undo shows that it is working and cannot be started twice; 44 px targets; the texts in en, hi and te.
/** The filters of the board in the address: the day (today when absent), the project and the site. */
export function boardFiltersOf(search, today) {
  const sp = new URLSearchParams(search);
  const d = sp.get('date');
  return { date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today, projectId: sp.get('projectId') ?? '', siteId: sp.get('siteId') ?? '' };
}
export default function DeploymentBoardPage() {
  const t = useT('hr');
  usePageTitle(t('deploymentBoard.deploymentBoard'));
  const qc = useQueryClient();
  const [f, setF] = useState(() => boardFiltersOf(window.location.search, dayIST(0)));
  useEffect(() => { const back = () => setF(boardFiltersOf(window.location.search, dayIST(0))); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const { date, projectId, siteId } = f;
  const put = (p) => { setF((x) => ({ ...x, ...p })); for (const [k, v] of Object.entries(p)) writeParam(k, v, k === 'date' ? dayIST(0) : ''); };
  const setDate = (v) => put({ date: v || dayIST(0) });
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState(null);
  const [undo, setUndo] = useState(null);
  const [drag, setDrag] = useState(null);
  const filters = { date, projectId: projectId || undefined, siteId: siteId || undefined };
  const q = useQuery({ queryKey: ['hr', 'board', 'deploy', date, projectId, siteId], queryFn: () => deploy.board(filters), retry: false });
  if (q.error?.status === 403) return <NoPermission what="the deployment board" permission="hr.deployment.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const b = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr'] });
  const move = async (p, crewId, crewName) => {
    if (busy) return;
    setError(null); setBusy(true);
    try {
      const out = await deploy.move(p.deploymentId, crewId, `Reassigned to ${crewName} on the deployment board`);
      setUndo({ id: out.id, name: p.name, crew: crewName });
      await refresh();
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const undoIt = async () => { if (busy) return; setBusy(true); try { await deploy.cancel(undo.id, 'Undone from the deployment board'); setUndo(null); await refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); } };
  const total = b ? b.sites.reduce((a, s) => ({ deployed: a.deployed + s.deployed, planned: a.planned + s.planned, waiting: a.waiting + (s.waiting ?? 0) }), { deployed: 0, planned: 0, waiting: 0 }) : null;
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  return (
    <section aria-labelledby="db-title" data-testid="deployment-board" className="hr-cls">
      <PageHeader id="db-title" title={t('deploymentBoard.deploymentBoard')} />
      <form className="srch-form" aria-label={t('deploymentBoard.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('deploymentBoard.asOn')} name="date" error={null}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="db-date" /></Field>
        <LookupField id="db-project" label={t('deploymentBoard.project')} lookup="iam/projects" value={projectId} onChange={(x) => put({ projectId: x, siteId: '' })} />
        <LookupField id="db-site" label={t('deploymentBoard.site')} lookup="iam/sites" parent={projectId || undefined} parentLabel="project" value={siteId} onChange={(x) => put({ siteId: x })} />
        <label className="field"><span>{t('deploymentBoard.zoom', { zoom: zoom ?? '' })}%</span><input type="range" min="80" max="140" step="10" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label={t('deploymentBoard.zoom2')} data-testid="db-zoom" /></label>
        <a className="btn" href={`/api/v1/hr/deployment-board/print?${qs}`} target="_blank" rel="noreferrer" data-testid="db-print">{t('deploymentBoard.print')}</a>
        <a className="btn" href="/api/v1/hr/deployments/export?format=csv" data-testid="db-export">{t('deploymentBoard.export')}</a>
      </form>
      <p className="muted small" data-testid="db-legend"><span className="hr-chip is-primary">{t('deploymentBoard.primary')}</span>{' '}{t('deploymentBoard.primaryPosting')}{' '}<span className="hr-chip">{t('deploymentBoard.secondary')}</span>{' '}{t('deploymentBoard.secondaryPosting')}{' '}<span className="hr-chip is-pending">{t('deploymentBoard.changeWaiting')}</span>{' '}{t('deploymentBoard.anAmendmentIsWaiting')}</p>
      {total && <p className="muted small hr-asof" data-testid="db-asof">{t('deploymentBoard.totals', { sites: b.sites.length, deployed: total.deployed, planned: total.planned, waiting: total.waiting, ...readAt(q.dataUpdatedAt) })}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="db-error">{error.form}</p>}
      {undo && <p className="mdm-banner" role="status" data-testid="db-undo">{t('deploymentBoard.sentToForApproval', { name: undo.name ?? '', crew: undo.crew ?? '' })}{' '}<button type="button" className="btn btn-small" onClick={undoIt} disabled={busy} aria-busy={busy} data-testid="db-undo-go">{t('deploymentBoard.undo')}</button></p>}
      {q.isPending ? <Skeleton label={t('deploymentBoard.loadingTheBoard')} rows={4} /> : b.sites.length === 0 ? <EmptyState title={t('deploymentBoard.noSiteToShow')} message={t('deploymentBoard.emptyHelp')} /> : (
        <div style={{ fontSize: `${zoom}%` }} data-testid="db-sites">
          {b.sites.map((s) => (
            <section key={s.id} className="hr-site" aria-label={`${s.name}, ${s.deployed} deployed of ${s.planned} planned`} data-testid="db-site">
              <h2>{s.project} / {s.name} <span className="num" data-testid="db-site-count">{s.deployed}</span>{' '}{t('deploymentBoard.of')}{' '}<span className="num">{s.planned}</span>{' '}{t('deploymentBoard.planned')}{s.waiting > 0 && <span className="hr-chip is-pending"> {s.waiting}{' '}{t('deploymentBoard.waiting')}</span>}</h2>
              {s.counts.length > 0 && (
                <div className="table-wrap" tabIndex={0} role="region" aria-label={`${s.name} against the plan`}>
                  <table className="grid" data-testid="db-counts"><thead><tr><th>{t('deploymentBoard.designation')}</th><th className="num">{t('deploymentBoard.planned2')}</th><th className="num">{t('deploymentBoard.deployed')}</th><th className="num">{t('deploymentBoard.gap')}</th></tr></thead>
                    <tbody>{s.counts.map((c) => <tr key={c.designationId ?? 'none'}><td data-label="Designation">{c.designation}</td><td className="num" data-label="Planned">{c.planned}</td><td className="num" data-label="Deployed">{c.deployed}</td><td className={`num${c.gap < 0 ? ' is-over' : c.gap > 0 ? ' is-short' : ''}`} data-label="Gap">{c.gap}</td></tr>)}</tbody></table>
                </div>
              )}
              <div className="hr-board" role="list" aria-label={`Crews of ${s.name}`}>
                {s.groups.length === 0 && <p className="muted">{t('deploymentBoard.nobodyIsDeployedHere')}</p>}
                {(s.groups.some((g) => g.crewId == null) ? s.groups : [...s.groups]).map((g) => (
                  <section key={g.crewId ?? 'none'} role="listitem" className="hr-col" aria-label={`${g.crew}, ${g.people.length}`} data-testid="db-crew"
                    onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && b.canMove && drag.siteId === s.id && (drag.crewId ?? null) !== (g.crewId ?? null)) move(drag, g.crewId, g.crew); setDrag(null); }}>
                    <h3>{g.crew} <span className="num">{g.people.length}</span></h3>
                    {g.supervisor && <p className="muted small">{t('deploymentBoard.supervisor', { supervisor: g.supervisor ?? '' })}{g.trade ? ` · ${g.trade}` : ''}</p>}
                    {g.people.map((p) => (
                      <article key={p.deploymentId} className="hr-card" draggable={b.canMove && !p.pendingChange} onDragStart={() => setDrag({ ...p, siteId: s.id, crewId: g.crewId })} data-testid="db-person">
                        <h4><Link to={`/hr/deployments/deployment?id=${p.deploymentId}`}>{p.name}</Link></h4>
                        <p className="muted small">{p.designation ?? '—'}{p.siteRole ? ` · ${p.siteRole}` : ''}</p>
                        <p className="small"><span className={`hr-chip${p.isPrimary ? ' is-primary' : ''}`}>{p.isPrimary ? t('deploymentBoard.primary') : t('deploymentBoard.secondary')}</span>{p.pendingChange && <span className="hr-chip is-pending">{' '}{t('deploymentBoard.changeWaiting')}</span>}</p>
                        {b.canMove && !p.pendingChange && s.crews.length > 0 && (
                          <label className="small">{t('deploymentBoard.moveToCrew')}{' '}<select aria-label={t('deploymentBoard.moveLabel', { name: p.name })} value="" disabled={busy} onChange={(e) => { const v = e.target.value; if (v === '') return; if (v === 'none') move({ ...p }, null, t('deploymentBoard.noCrew')); else { const cr = s.crews.find((x) => String(x.id) === v); move({ ...p }, cr.id, cr.name); } }} data-testid="db-move">
                            <option value="">…</option>{g.crewId != null && <option value="none">{t('deploymentBoard.noCrew')}</option>}{s.crews.filter((x) => x.id !== g.crewId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
                        )}
                      </article>
                    ))}
                  </section>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <p className="small hr-links"><Link to="/hr/deployments">{t('deploymentBoard.deployments')}</Link> · <Link to="/hr/crews">{t('deploymentBoard.crewsGangs')}</Link> · <Link to="/hr/transfers">{t('deploymentBoard.transfers')}</Link></p>
    </section>
  );
}
