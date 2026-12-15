import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useState } from 'react';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { LookupField, useLookupLabel } from '../../platform/forms/LookupField.jsx';
import { useTeamDashboard } from '../../platform/tasks/api.js';
import { Link, Tile, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { taskLink, teamListState } from './tasks-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';
import { todayIST } from '../../../shared/dates.js';
import './TeamTasks.css';

// Team Tasks (part 04.08, section 7.4): the workload of the people in your projects, who is late, and whether the team is closing as many tasks as it opens.
// P100: the Open, Overdue and Blocked tiles open the team's list in My Tasks with the same filter, so the list holds the number on the tile. My Tasks has no
// project filter, so with a project chosen the tiles are figures only rather than links to a list that would not match.
export default function TeamTasksPage({ session }) {
  const tt = useT('eng');
  usePageTitle(tt('teamTasks.teamTasks'));
  const [project, setProject] = useState('');
  const q = useTeamDashboard({ projectId: project });
  const projectRow = useLookupLabel('iam/projects', project);
  if (q.error?.status === 403) return <NoPermission what={tt('engWhat.theTasksOfYourTeam')} permission="tsk.team.view" />;
  const d = q.data;
  const asOf = todayIST();
  // week labels short enough not to run together; the full dates are in the chart's title and in the table view
  const trend = d && { categories: d.trend.map((w) => formatDate(w.week).slice(0, 6)), series: [{ name: 'Made', values: d.trend.map((w) => w.created) }, { name: 'Closed', values: d.trend.map((w) => w.closed) }] };
  // the bars stack the open tasks that are not late under the late ones; the names say so, also in the CSV, where "Open" would read as the table's total
  const load = d && d.people.length > 0 && { categories: d.people.map((p) => p.name), series: [{ name: tt('teamTasks.openNotOverdue'), values: d.people.map((p) => p.open - p.overdue) }, { name: tt('teamTasks.overdue'), values: d.people.map((p) => p.overdue) }] };
  const scopeName = project ? (projectRow.data?.name ?? projectRow.data?.label ?? projectRow.data?.code ?? project) : null;
  const drill = !project && session;
  const drillTile = (key, label, value, tone, filters, hint) => (
    <KpiTile label={label} value={value} tone={tone} valueTestid={`tile-${key}`}>
      {hint && <span className="muted small">{hint}</span>}
      {drill && value > 0 && <a className="tt-drill" href="/tasks" data-testid={`drill-${key}`} onClick={(e) => { e.preventDefault(); navigateTo('/tasks', { state: teamListState(session, filters) }); }}>{tt('teamTasks.seeTheseTasks')}<span className="sr-only">{`: ${label}`}</span></a>}
    </KpiTile>
  );
  return (
    <section className="eng-workspace" aria-labelledby="tt-title" data-testid="team-tasks">
      <PageHeader id="tt-title" title={tt('teamTasks.teamTasks')} subtitle={tt('teamTasks.theTasksOfThe')} />
      <form className="srch-form" role="search" aria-label={tt('teamTasks.filters')} onSubmit={(e) => e.preventDefault()}>
        <LookupField id="tt-project" label={tt('teamTasks.project')} lookup="iam/projects" value={project} onChange={setProject} />
        {project && <button type="button" className="btn" onClick={() => setProject('')}><Truncate text={tt('teamTasks.allMyProjects')} /></button>}
      </form>
      <p className="muted" data-testid="tt-scope" aria-live="polite">{tt('teamTasks.scopeLine', { date: formatDate(asOf), scope: scopeName ? tt('teamTasks.projectScope', { name: scopeName }) : tt('teamTasks.allYourProjects') })}</p>
      {q.isPending && <Skeleton label={tt('teamTasks.loadingTheTeamS')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState title={tt('teamTasks.theFiguresCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
      {d && <>
        <KpiRow data-testid="team-tiles">
          {drillTile('open', tt('teamTasks.open'), d.tiles.open, 'neutral', { status: 'open' })}
          {drillTile('overdue', tt('teamTasks.overdue'), d.tiles.overdue, d.tiles.overdue ? 'danger' : 'success', { status: 'open', overdue: true }, 'past their due date')}
          {drillTile('blocked', tt('teamTasks.blocked'), d.tiles.blocked, d.tiles.blocked ? 'warning' : 'success', { status: 'BLOCKED' })}
          <Tile label={tt('teamTasks.escalated')} value={d.tiles.escalated} status={d.tiles.escalated ? 'warning' : 'success'} testId="tile-escalated" />
          <Tile label={tt('teamTasks.waitingToBeVerified')} value={d.tiles.toVerify} testId="tile-verify" />
          <Tile label={tt('teamTasks.closedIn30Days')} value={d.tiles.closed30} status="success" testId="tile-closed" />
        </KpiRow>
        {d.people.length === 0 ? <EmptyState title={tt('teamTasks.noOpenTasksIn')} message={tt('engMessage.whenTasksAreGivenToPeople')} action={{ label: tt('myTasks.newTask'), onClick: () => navigateTo('/tasks/new') }} /> : <>
          <Chart type="stacked" data={load} title={tt('teamTasks.openTasksByPerson')} exportName="team-workload" />
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('teamTasks.workloadByPerson')}>
            <table className="grid">
              <caption className="sr-only">{tt('teamTasks.workloadByPerson')}</caption>
              <thead><tr><th scope="col">{tt('teamTasks.person')}</th><th scope="col" className="num">{tt('teamTasks.open')}</th><th scope="col" className="num">{tt('teamTasks.overdue')}</th><th scope="col" className="num">{tt('teamTasks.highOrUrgent')}</th></tr></thead>
              <tbody>{d.people.map((p) => <tr key={p.user} data-testid={`person-${p.user}`}><th scope="row" data-label={tt('teamTasks.person')}><Truncate text={p.name} /><br /><span className="muted small">{p.user}</span></th><td className="num" data-label={tt('teamTasks.open')}>{p.open}</td><td className="num" data-label={tt('teamTasks.overdue')}>{p.overdue}</td><td className="num" data-label={tt('teamTasks.highOrUrgent')}>{p.high}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="muted small" data-testid="tt-count-note">{tt('teamTasks.countNote')}{d.people.length >= 50 ? ` ${tt('teamTasks.first50')}` : ''}</p></>}
        <Chart type="line" data={trend} title={tt('teamTasks.trendTitle', { from: formatDate(d.trend[0]?.week), to: formatDate(asOf) })} exportName="task-trend" />
        <section aria-labelledby="tt-late" data-testid="overdue-list">
          <h2 id="tt-late"><Truncate text={tt('teamTasks.theMostOverdue')} lines={2} /></h2>
          {d.overdueList.length === 0 ? <EmptyState compact title={tt('teamTasks.nothingIsOverdue')} /> : <ul>{d.overdueList.map((t) => <li key={t.id}><Link to={taskLink(t.id)}>{t.taskNo} {t.title}</Link> <span className="muted small">{t.assignees.map((a) => a.user).join(', ')}, {t.daysLate}{' '}{tt('teamTasks.daySLate')}{t.escalationLevel ? `, level ${t.escalationLevel}` : ''}</span></li>)}</ul>}
        </section>
      </>}
    </section>
  );
}
