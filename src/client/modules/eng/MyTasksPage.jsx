import './MyTasks.css';
import AuditListFilters from '../core/pages/AuditListFilters.jsx';
import { useEffect, useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { authHeaders, tasksUrl, useTaskCounts, useTasks } from '../../platform/tasks/api.js';
import { Link, can, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { BOARD, PRIORITY, STATUS, VIEWS, taskLink } from './tasks-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { todayIST } from '../../../shared/dates.js';

// My Tasks (part 04.08, section 7.1): the tasks given to you, the ones you watch or gave, and your team's, as a list, a board by status or a calendar by due date. A task opens as an Object Page;
// a new one starts from the button. The figures at the top are yours: open, overdue, due today, waiting for your acceptance, waiting for you to verify.
const LAYOUTS = [['list', 'List'], ['board', 'Board'], ['calendar', 'Calendar']];
const EMPTY = { status: 'open', priority: '', q: '', overdue: false };
const PAGE = 25;
const pad = (n) => String(n).padStart(2, '0');

function Row({ t }) {
  const tt = useT('eng');
  return (
    <tr data-testid={`task-row-${t.id}`}>
      <th scope="row" data-label="Task"><Link to={taskLink(t.id)}>{t.taskNo}</Link><br /><span className="muted small">{t.title}</span></th>
      <td data-label="Status"><StatusBadge status={STATUS[t.status][0]} label={STATUS[t.status][1]} /></td>
      <td data-label="Priority"><StatusBadge status={PRIORITY[t.priority][0]} label={PRIORITY[t.priority][1]} /></td>
      <td data-label="Due">{t.dueDate ? formatDate(t.dueDate) : '—'}{t.overdue ? <><br /><span className="error small">{tt('myTasks.daySLate', { daysLate: t.daysLate ?? '' })}{t.escalationLevel ? `, escalated (level ${t.escalationLevel})` : ''}</span></> : null}</td>
      <td data-label="Given to">{t.assignees.map((a) => a.user).join(', ') || '—'}</td>
      <td data-label="Record">{t.entityLabel ?? ''}</td>
      <td data-label="Checklist">{t.checklist.total ? `${t.checklist.done} of ${t.checklist.total}` : ''}</td>
    </tr>
  );
}

function Board({ rows }) {
  const tt = useT('eng');
  return (
    <div className="tsk-board" role="group" aria-label={tt('myTasks.tasksByStatus')} data-testid="task-board">
      {(rows.some(t => t.status === 'CANCELLED') ? [...BOARD, ['CANCELLED', STATUS.CANCELLED[1]]] : BOARD).map(([status, label]) => {
        const col = rows.filter((t) => (status === 'DONE' ? ['DONE', 'VERIFIED'].includes(t.status) : t.status === status));
        return (
          <section key={status} className="card tsk-col" aria-label={`${label}, ${col.length} task(s)`} data-testid={`board-${status}`}>
            <h3>{label} <span className="muted small">{col.length}</span></h3>
            {col.length === 0 && <p className="muted small">{tt('myTasks.nothingHere')}</p>}
            <ul>{col.map((t) => (
              <li key={t.id} className="tsk-card">
                <Link to={taskLink(t.id)}>{t.taskNo} {t.title}</Link>
                <span className="muted small">{t.dueDate ? ` due ${formatDate(t.dueDate)}` : ''}{t.overdue ? " " + tt('myTasks.late') : ''}</span>
                <StatusBadge status={PRIORITY[t.priority][0]} label={PRIORITY[t.priority][1]} />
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
      <div className="srch-tools"><button type="button" className="btn" onClick={() => move(-1)}>{tt('myTasks.previousMonth')}</button><strong aria-live="polite" data-testid="cal-month">{name}</strong><button type="button" className="btn" onClick={() => move(1)}>{tt('myTasks.nextMonth')}</button></div>
      <div className="tsk-cal" role="group" aria-label={name}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} aria-hidden="true" className="muted small">{d}</div>)}
        {cells.map((d, i) => (
          <div key={i} role={d ? 'group' : undefined} className={`tsk-day${d ? '' : ' tsk-day-empty'}`} aria-label={d ? `${d} ${name}` : undefined}>
            {d && <><span className="muted small">{d}</span>
              <ul>{rows.filter((t) => t.dueDate === key(d)).map((t) => <li key={t.id}><Link to={taskLink(t.id)}>{t.title}</Link></li>)}</ul></>}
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
  if (list.error?.status === 403) return <NoPermission what="those tasks" permission="tsk.team.view" />;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const c = counts.data;
  return (
    <section aria-labelledby="mt-title" data-testid="my-tasks">
      <PageHeader id="mt-title" title={tt('myTasks.myTasks')} subtitle={tt('myTasks.whatYouMustDo')} />
      {notice && <p role="status" className="notice">{notice}</p>}
      {counts.isError && <ErrorState title={tt('myTasks.countsError')} error={counts.error} onRetry={() => counts.refetch()} />}
      {c && <ul className="srch-meta" aria-label={tt('myTasks.yourTasks')} data-testid="task-counts">
        <li><strong data-testid="count-open">{c.open}</strong>{' '}{tt('myTasks.open')}</li><li><strong data-testid="count-overdue">{c.overdue}</strong>{' '}{tt('myTasks.overdue')}</li><li><strong>{c.dueToday}</strong>{' '}{tt('myTasks.dueToday')}</li>
        {c.toAccept > 0 && <li><strong>{c.toAccept}</strong>{' '}{tt('myTasks.toAccept')}</li>}{c.toVerify > 0 && <li><strong>{c.toVerify}</strong>{' '}{tt('myTasks.toVerify')}</li>}</ul>}
      <div className="srch-tools">
        <div role="tablist" aria-label={tt('myTasks.whoseTasks')}>{VIEWS.filter(([k]) => k !== 'team' || team).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={`btn${view === k ? ' btn-primary' : ''}`} onClick={() => { setView(k); setPage(1); }}>{l}</button>)}</div>
        <div role="group" aria-label={tt('myTasks.layout')}>{LAYOUTS.map(([k, l]) => <button key={k} type="button" aria-pressed={layout === k} className={`btn${layout === k ? ' btn-primary' : ''}`} onClick={() => { setLayout(k); setPage(1); }}>{l}</button>)}</div>
        <button type="button" className="btn btn-primary" onClick={() => navigateTo('/tasks/new')}><Icon name="erp.action.create" size={16} />{' '}{tt('myTasks.newTask')}</button>
      </div>
      <AuditListFilters><form className="srch-form" role="search" aria-label={tt('myTasks.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('myTasks.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('myTasks.anyStatus')}</option><option value="open">{tt('myTasks.notFinished')}</option><option value="finished">{tt('myTasks.finished')}</option>{Object.entries(STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('myTasks.priority')}</span><select value={filters.priority} onChange={(e) => set({ priority: e.target.value })}><option value="">{tt('myTasks.any')}</option>{Object.entries(PRIORITY).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('myTasks.words')}</span><input type="search" maxLength={80} value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        <label className="field"><span><input type="checkbox" checked={filters.overdue} onChange={(e) => set({ overdue: e.target.checked })} />{' '}{tt('myTasks.overdueOnly')}</span></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}>{tt('myTasks.clearFilters')}</button>}
      </form></AuditListFilters>
      <div className="srch-tools">
        <button type="button" className="btn" disabled={!d || exporting} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('myTasks.exportXlsx')}</button>
        <button type="button" className="btn" disabled={!d || exporting} onClick={() => download('csv')}>{tt('myTasks.exportCsv')}</button>
        <button type="button" className="btn" disabled={!d || exporting} onClick={() => download('pdf')}>{tt('myTasks.exportPdf')}</button>
      </div>
      {exporting && <p role="status">{tt('workflowMonitor.preparing')}</p>}
      {d?.total > 200 && <p className="muted small">{tt('myTasks.exportLimit')}</p>}
      {list.isPending && <Skeleton label={tt('myTasks.loadingTheTasks')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={tt('myTasks.theTasksCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && d.rows.length === 0 && layout !== 'calendar' && <EmptyState title={tt('myTasks.noTaskMatches')} message="Tasks given to you appear here. Change the filters, or make a task for yourself." action={{ label: 'New task', onClick: () => navigateTo('/tasks/new') }} />}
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
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tt('myTasks.previous')}</button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>{tt('myTasks.next')}</button></div>}
    </section>
  );
}
