import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import './MyTasks.css';
import AuditListFilters from '../core/pages/AuditListFilters.jsx';
import { useEffect, useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { authHeaders, tasksUrl, useTaskCounts, useTasks } from '../../platform/tasks/api.js';
import { Link, can, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { BOARD, PRIORITY, STATUS, TASK_FILTERS, VIEWS, taskLink } from './tasks-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { todayIST } from '../../../shared/dates.js';

// My Tasks (part 04.08, section 7.1): the tasks given to you, the ones you watch or gave, and your team's, as a list, a board by status or a calendar by due date. A task opens as an Object Page;
// a new one starts from the button. The figures at the top are yours: open, overdue, due today, waiting for your acceptance, waiting for you to verify.
const LAYOUTS = [['list', 'engChoice.List'], ['board', 'engChoice.Board'], ['calendar', 'engChoice.Calendar']];
const EMPTY = TASK_FILTERS;
const PAGE = 25;
const pad = (n) => String(n).padStart(2, '0');

function Row({ t }) {
  const tt = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  const priorityLabels = useEngLabels(PRIORITY);
  return (
    <tr data-testid={`task-row-${t.id}`}>
      <th scope="row" data-label={tt('myTasks.task')}><Link to={taskLink(t.id)}>{t.taskNo}</Link><br /><span className="muted small"><Truncate text={t.title} lines={2} /></span></th>
      <td data-label={tt('myTasks.status')}><StatusBadge status={statusLabels[t.status][0]} label={statusLabels[t.status][1]} /></td>
      <td data-label={tt('myTasks.priority')}><StatusBadge status={priorityLabels[t.priority][0]} label={priorityLabels[t.priority][1]} /></td>
      <td data-label={tt('myTasks.due')}>{t.dueDate ? formatDate(t.dueDate) : '—'}{t.overdue ? <><br /><span className="error small">{tt('myTasks.daySLate', { daysLate: t.daysLate ?? '' })}{t.escalationLevel ? tt('engDetail.escalated', { a: t.escalationLevel }) : ''}</span></> : null}</td>
      <td data-label={tt('myTasks.givenTo')}>{t.assignees.map((a) => a.user).join(', ') || '—'}</td>
      <td data-label={tt('myTasks.record')}>{t.entityLabel ?? ''}</td>
      <td data-label={tt('myTasks.checklist')}>{t.checklist.total ? `${t.checklist.done} of ${t.checklist.total}` : ''}</td>
    </tr>
  );
}

function Board({ rows }) {
  const tt = useT('eng');
  const boardLabels = useEngLabels(BOARD);
  const statusLabels = useEngLabels(STATUS);
  const priorityLabels = useEngLabels(PRIORITY);
  return (
    <div className="tsk-board" role="group" aria-label={tt('myTasks.tasksByStatus')} data-testid="task-board">
      {(rows.some(t => t.status === 'CANCELLED') ? [...boardLabels, ['CANCELLED', statusLabels.CANCELLED[1]]] : boardLabels).map(([status, label]) => {
        const col = rows.filter((t) => (status === 'DONE' ? ['DONE', 'VERIFIED'].includes(t.status) : t.status === status));
        return (
          <section key={status} className="card tsk-col" aria-label={tt('engDetail.tasks', { a: label, b: col.length })} data-testid={`board-${status}`}>
            <h3>{label} <span className="muted small">{col.length}</span></h3>
            {col.length === 0 && <p className="muted small">{tt('myTasks.nothingHere')}</p>}
            <ul>{col.map((t) => (
              <li key={t.id} className="tsk-card">
                <Link to={taskLink(t.id)}>{t.taskNo} {t.title}</Link>
                <span className="muted small">{t.dueDate ? ` due ${formatDate(t.dueDate)}` : ''}{t.overdue ? " " + tt('myTasks.late') : ''}</span>
                <StatusBadge status={priorityLabels[t.priority][0]} label={priorityLabels[t.priority][1]} />
              </li>))}</ul>
          </section>
        );
      })}
    </div>
  );
}

function Calendar({ month, setMonth, rows }) {
  const tt = useT('eng');
  const [y, m] = month;
  const first = new Date(Date.UTC(y, m, 1));
  const lead = (first.getUTCDay() + 6) % 7; // weeks start on Monday
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const key = (d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const move = (n) => { const d = new Date(Date.UTC(y, m + n, 1)); setMonth([d.getUTCFullYear(), d.getUTCMonth()]); };
  const name = first.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div data-testid="task-calendar">
      <div className="srch-tools"><button type="button" className="btn" onClick={() => move(-1)}><Truncate text={tt('myTasks.previousMonth')} /></button><strong aria-live="polite" data-testid="cal-month">{name}</strong><button type="button" className="btn" onClick={() => move(1)}><Truncate text={tt('myTasks.nextMonth')} /></button></div>
      <div className="tsk-cal" role="group" aria-label={name}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} aria-hidden="true" className="muted small">{d}</div>)}
        {cells.map((d, i) => (
          <div key={i} role={d ? 'group' : undefined} className={`tsk-day${d ? '' : ' tsk-day-empty'}`} aria-label={d ? `${d} ${name}` : undefined}>
            {d && <><span className="muted small">{d}</span>
              <ul>{rows.filter((t) => t.dueDate === key(d)).map((t) => <li key={t.id}><Link to={taskLink(t.id)}><Truncate text={t.title} /></Link></li>)}</ul></>}
          </div>))}
      </div>
    </div>
  );
}

export default function MyTasksPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <MyTasks key={scope} scope={scope} session={session} />;
}

function MyTasks({ scope, session }) {
  const saved = window.history.state?.myTasks;
  const restored = saved?.scope === scope ? saved : {};
  const tt = useT('eng');
  const layoutsLabels = useEngLabels(LAYOUTS);
  const statusLabels = useEngLabels(STATUS);
  const priorityLabels = useEngLabels(PRIORITY);
  usePageTitle(tt('myTasks.myTasks'));
  const [view, setView] = useState(restored.view ?? 'assigned');
  const [layout, setLayout] = useState(restored.layout ?? 'list');
  const [filters, setFilters] = useState(restored.filters ?? EMPTY);
  const [page, setPage] = useState(restored.page ?? 1);
  // D-900: the calendar opens on today's month in India (due dates are India dates); the UTC month was the previous one from 18:30 UTC on a month's last day
  const [month, setMonth] = useState(() => { const [y, m] = todayIST().split('-').map(Number); return restored.month ?? [y, m - 1]; });
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    window.history.replaceState({ ...window.history.state, myTasks: { scope, view, layout, filters, page, month } }, '');
  }, [scope, view, layout, filters, page, month]);
  const team = can(session, 'tsk.team.view');
  const calendar = layout === 'calendar';
  const range = calendar ? { from: `${month[0]}-${pad(month[1] + 1)}-01`, to: `${month[0]}-${pad(month[1] + 1)}-${pad(new Date(Date.UTC(month[0], month[1] + 1, 0)).getUTCDate())}` } : {};
  const filterScope = { view, ...filters, ...range };
  const pageSize = layout === 'list' ? PAGE : 200;
  const list = useTasks({ ...filterScope, sort: 'due', limit: pageSize, offset: (page - 1) * pageSize }, scope);
  const counts = useTaskCounts(scope);
  const d = list.isSuccess ? list.data : undefined;
  const pages = d ? Math.max(1, Math.ceil(d.total / pageSize)) : 1;
  useEffect(() => {
    if (d && page > pages) setPage(pages);
  }, [d, page, pages]);
  const download = async (format) => {
    setNotice('');
    setExporting(true);
    try {
      const res = await fetch(tasksUrl(format, filterScope), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      try {
        Object.assign(document.createElement('a'), { href: url, download: `tasks.${format}` }).click();
      } finally { URL.revokeObjectURL(url); }
    } catch {
      setNotice(tt('workflowMonitor.exportFailed'));
    } finally {
      setExporting(false);
    }
  };
  if (list.error?.status === 403) return <NoPermission what={tt('engWhat.thoseTasks')} permission="tsk.team.view" />;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const c = counts.data;
  return (
    <section className="eng-workspace" aria-labelledby="mt-title" data-testid="my-tasks">
      <PageHeader id="mt-title" title={tt('myTasks.myTasks')} subtitle={tt('myTasks.whatYouMustDo')} />
      {notice && <p role="status" className="notice">{notice}</p>}
      {counts.isError && <ErrorState title={tt('myTasks.countsError')} error={counts.error} onRetry={() => counts.refetch()} />}
      {/* Reserve the three permanent tiles so the tabs stay under the pointer when counts arrive. */}
      {(c || counts.isPending) && <KpiRow aria-label={tt('myTasks.yourTasks')} aria-busy={counts.isPending} data-testid="task-counts">
        <KpiTile kind="count" label={tt('myTasks.open')} value={c?.open ?? '—'} valueTestid="count-open" />
        <KpiTile kind="risk" label={tt('myTasks.overdue')} value={c?.overdue ?? '—'} valueTestid="count-overdue" />
        <KpiTile kind="time" label={tt('myTasks.dueToday')} value={c?.dueToday ?? '—'} />
        {c?.toAccept > 0 && <KpiTile kind="people" label={tt('myTasks.toAccept')} value={c.toAccept} />}
        {c?.toVerify > 0 && <KpiTile kind="count" label={tt('myTasks.toVerify')} value={c.toVerify} />}
      </KpiRow>}
      <div className="srch-tools">
        <div className="op-tabs" role="tablist" aria-label={tt('myTasks.whoseTasks')}>{VIEWS.filter(([k]) => k !== 'team' || team).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'op-tab is-active' : 'op-tab'} onClick={() => { setView(k); setPage(1); }}><Truncate text={tt(l)} /></button>)}</div>
        <div role="group" aria-label={tt('myTasks.layout')}>{layoutsLabels.map(([k, l]) => <button key={k} type="button" aria-pressed={layout === k} className={`btn${layout === k ? ' btn-primary' : ''}`} onClick={() => { setLayout(k); setPage(1); }}><Truncate text={l} /></button>)}</div>
        <button type="button" className="btn btn-primary" onClick={() => navigateTo('/tasks/new')}><Icon name="erp.action.create" size={16} />{' '}{tt('myTasks.newTask')}</button>
      </div>
      <AuditListFilters><form className="srch-form" role="search" aria-label={tt('myTasks.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('myTasks.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('myTasks.anyStatus')}</option><option value="open">{tt('myTasks.notFinished')}</option><option value="finished">{tt('myTasks.finished')}</option>{Object.entries(statusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('myTasks.priority')}</span><select value={filters.priority} onChange={(e) => set({ priority: e.target.value })}><option value="">{tt('myTasks.any')}</option>{Object.entries(priorityLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('myTasks.words')}</span><input type="search" maxLength={80} value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        <label className="field"><span><input type="checkbox" checked={filters.overdue} onChange={(e) => set({ overdue: e.target.checked })} />{' '}{tt('myTasks.overdueOnly')}</span></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={tt('myTasks.clearFilters')} /></button>}
      </form></AuditListFilters>
      <div className="srch-tools">
        <button type="button" className="btn" disabled={!d || exporting} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('myTasks.exportXlsx')}</button>
        <button type="button" className="btn" disabled={!d || exporting} onClick={() => download('csv')}><Truncate text={tt('myTasks.exportCsv')} /></button>
        <button type="button" className="btn" disabled={!d || exporting} onClick={() => download('pdf')}><Truncate text={tt('myTasks.exportPdf')} /></button>
      </div>
      {exporting && <p role="status">{tt('workflowMonitor.preparing')}</p>}
      {d?.total > 200 && <p className="muted small">{tt('myTasks.exportLimit')}</p>}
      {list.isPending && <Skeleton label={tt('myTasks.loadingTheTasks')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={tt('myTasks.theTasksCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && d.rows.length === 0 && layout !== 'calendar' && <EmptyState title={tt('myTasks.noTaskMatches')} message={tt('engMessage.tasksGivenToYouAppearHere')} action={{ label: tt('myTasks.newTask'), onClick: () => navigateTo('/tasks/new') }} />}
      {d && layout === 'list' && d.rows.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('myTasks.tasks')}>
          <table className="grid">
            <thead><tr><th>{tt('myTasks.task')}</th><th>{tt('myTasks.status')}</th><th>{tt('myTasks.priority')}</th><th>{tt('myTasks.due')}</th><th>{tt('myTasks.givenTo')}</th><th>{tt('myTasks.record')}</th><th>{tt('myTasks.checklist')}</th></tr></thead>
            <tbody>{d.rows.map((t) => <Row key={t.id} t={t} />)}</tbody>
          </table>
        </div>
      )}
      {d && layout === 'board' && d.rows.length > 0 && <Board rows={d.rows} />}
      {d && calendar && <Calendar month={month} setMonth={value => { setMonth(value); setPage(1); }} rows={d.rows} />}
      {d && page <= pages && (layout === 'list' || pages > 1) && <div className="pager"><span>{d.total}{' '}{tt('myTasks.taskSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('myTasks.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('myTasks.next')} /></button></div>}
    </section>
  );
}
