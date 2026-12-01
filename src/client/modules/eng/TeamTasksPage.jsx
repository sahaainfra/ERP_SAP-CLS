import { useState } from 'react';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { useTeamDashboard } from '../../platform/tasks/api.js';
import { Link, Tile, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { taskLink } from './tasks-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';

// Team Tasks (part 04.08, section 7.4): the workload of the people in your projects, who is late, and whether the team is closing as many tasks as it opens. Every tile and bar opens the list of the tasks
// behind it.
export default function TeamTasksPage() {
  const tt = useT('eng');
  usePageTitle(tt('teamTasks.teamTasks'));
  const [project, setProject] = useState('');
  const q = useTeamDashboard({ projectId: project });
  if (q.error?.status === 403) return <NoPermission what="the tasks of your team" permission="tsk.team.view" />;
  const d = q.data;
  const trend = d && { categories: d.trend.map((w) => formatDate(w.week)), series: [{ name: 'Made', values: d.trend.map((w) => w.created) }, { name: 'Closed', values: d.trend.map((w) => w.closed) }] };
  const load = d && d.people.length > 0 && { categories: d.people.map((p) => p.name), series: [{ name: 'Open', values: d.people.map((p) => p.open - p.overdue) }, { name: 'Overdue', values: d.people.map((p) => p.overdue) }] };
  return (
    <section aria-labelledby="tt-title" data-testid="team-tasks">
      <PageHeader id="tt-title" title={tt('teamTasks.teamTasks')} subtitle={tt('teamTasks.theTasksOfThe')} />
      <form className="srch-form" role="search" aria-label={tt('teamTasks.filters')} onSubmit={(e) => e.preventDefault()}>
        <LookupField id="tt-project" label={tt('teamTasks.project')} lookup="iam/projects" value={project} onChange={setProject} />
        {project && <button type="button" className="btn" onClick={() => setProject('')}>{tt('teamTasks.allMyProjects')}</button>}
      </form>
      {q.isPending && <Skeleton label={tt('teamTasks.loadingTheTeamS')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState title={tt('teamTasks.theFiguresCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
      {d && <>
        <KpiRow data-testid="team-tiles">
          <Tile label={tt('teamTasks.open')} value={d.tiles.open} to="/tasks" testId="tile-open" />
          <Tile label={tt('teamTasks.overdue')} value={d.tiles.overdue} status={d.tiles.overdue ? 'danger' : 'success'} to="/tasks" hint="past their due date" testId="tile-overdue" />
          <Tile label={tt('teamTasks.blocked')} value={d.tiles.blocked} status={d.tiles.blocked ? 'warning' : 'success'} testId="tile-blocked" />
          <Tile label={tt('teamTasks.escalated')} value={d.tiles.escalated} status={d.tiles.escalated ? 'warning' : 'success'} testId="tile-escalated" />
          <Tile label={tt('teamTasks.waitingToBeVerified')} value={d.tiles.toVerify} testId="tile-verify" />
          <Tile label={tt('teamTasks.closedIn30Days')} value={d.tiles.closed30} status="success" testId="tile-closed" />
        </KpiRow>
        {d.people.length === 0 ? <EmptyState title={tt('teamTasks.noOpenTasksIn')} message="When tasks are given to people in your projects, their workload appears here." action={{ label: 'New task', onClick: () => navigateTo('/tasks/new') }} /> : <>
          <Chart type="stacked" data={load} title={tt('teamTasks.openTasksByPerson')} exportName="team-workload" />
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('teamTasks.workloadByPerson')}>
            <table className="grid">
              <thead><tr><th>{tt('teamTasks.person')}</th><th className="num">{tt('teamTasks.open')}</th><th className="num">{tt('teamTasks.overdue')}</th><th className="num">{tt('teamTasks.highOrUrgent')}</th></tr></thead>
              <tbody>{d.people.map((p) => <tr key={p.user} data-testid={`person-${p.user}`}><th scope="row" data-label="Person">{p.name}<br /><span className="muted small">{p.user}</span></th><td className="num" data-label="Open">{p.open}</td><td className="num" data-label="Overdue">{p.overdue}</td><td className="num" data-label="High or urgent">{p.high}</td></tr>)}</tbody>
            </table>
          </div></>}
        <Chart type="line" data={trend} title={tt('teamTasks.tasksMadeAndClosed')} exportName="task-trend" />
        <section aria-label={tt('teamTasks.theMostOverdue')} data-testid="overdue-list">
          <h2>{tt('teamTasks.theMostOverdue')}</h2>
          {d.overdueList.length === 0 ? <p className="muted">{tt('teamTasks.nothingIsOverdue')}</p> : <ul>{d.overdueList.map((t) => <li key={t.id}><Link to={taskLink(t.id)}>{t.taskNo} {t.title}</Link> <span className="muted small">{t.assignees.map((a) => a.user).join(', ')}, {t.daysLate}{' '}{tt('teamTasks.daySLate')}{t.escalationLevel ? `, level ${t.escalationLevel}` : ''}</span></li>)}</ul>}
        </section>
      </>}
    </section>
  );
}
