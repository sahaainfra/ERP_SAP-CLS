import { DashboardFilters, MonthPresets } from '../../platform/dashboard/DashboardTools.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, money, pc } from './api.js';
import { AskPanel, DownloadButton, DownloadError, GlError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';
import { pct } from './finparts.jsx';
import { Decide, ID, MONTH, Rows, Tabs, can, guardOf, istToday, lastMonth, monthOk, summary, useKept, useOpened } from './pageParts.jsx';

// Part 23.14: the close of a month as a board (the tasks by state, one column at a time on a phone with a column switcher; a task moves by its menu, not by
// dragging), the module locks, the submission and the CFO's decision, the reopen; the financial statements (Schedule III) with comparatives and the accounts of
// each line; the finance dashboard; the year-end closing wizard.
// P676–P679: the sections carry fin-masters (44 px targets). A missing close, reopen or year says so with the way back (only a refusal is No permission).
// Starting a close, marking a task done and adding a task check themselves as the server does (a month that has ended; the evidence a task's check asks
// for; a task's name) with a summary that takes the focus and keeps what was typed; the evidence form takes the focus and Not now gives it back. Reopening a
// task or a month and closing the year are asked on the page with their reason (they were browser prompts). Each action is offered only to who may use it,
// says it is working, and a file that cannot be made is said on the page. The statements' month, period and tab, the dashboard's month and the year end's
// year are kept in the address; a month outside the financial years says so. On the dashboard the decision figures come first with their date, every
// figure has its exact value in a table, a drill-down is a link only for who may open it (the year-to-date revenue opens the year-to-date profit and
// loss, so the two agree), and a year with nothing posted is said, not shown as nils.
const COLS = ['OPEN', 'IN_PROGRESS', 'DONE'];
const colOf = (t) => (t.status === 'NOT_APPLICABLE' ? 'DONE' : t.status);
const OTHER_MODULES = ['inventory', 'payroll', 'procurement', 'plant', 'projects'];
const BASES = ['MONTH', 'QUARTER', 'YTD', 'YEAR'];
const STMTS = ['BS', 'PL', 'CF', 'TB'];
/** A month that has ended (a close is started only for one). */
const ended = (v) => MONTH.test(v ?? '') && v < istToday().slice(0, 7);
const when = (at) => String(at).slice(0, 16).replace('T', ' ');
/** A figure below nil: red and bold, and named for who cannot see the colour. */
const Neg = ({ v, t, children }) => (v < 0 ? <span className="num-neg">{children}<span className="sr-only"> ({t('px.negative')})</span></span> : children);
/** A screen too narrow for the three columns of the board. */
function useNarrow() {
  const query = '(max-width: 47.9375rem)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => { const m = window.matchMedia(query); const on = (e) => setNarrow(e.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  return narrow;
}

/** The evidence of a task done: as much as its check asks for (none when it passes, a reason when it fails or is checked by hand or does not apply). */
function DoneForm({ x, tk, t, onClose, onDone }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const { head, back } = useOpened(); const [note, setNote] = useState(''); const [na, setNa] = useState(false);
  const min = na || tk.check.ok === null ? 5 : tk.check.ok === false ? 10 : 0;
  const go = async (e) => {
    e.preventDefault();
    if (!check(setError, { note: note.trim().length < min && t(na ? 'px.v.naNote' : tk.check.ok === false ? 'px.v.failNote' : 'px.v.note', { n: min }) }, summary(tf))) return;
    const r = await run(() => pc.completeTask(x.id, tk.id, { note: note.trim() || null, notApplicable: na || undefined }));
    if (r) { onClose(); onDone(t('pc.done')); }
  };
  return (
    <form className="pc-done" onSubmit={go} noValidate aria-labelledby={`pc-done-h-${tk.code}`} data-testid={`pc-form-${tk.code}`}>
      <h3 id={`pc-done-h-${tk.code}`} tabIndex={-1} ref={head} className="small">{t('px.doneTitle')}</h3>
      <FormErrors error={error} labels={{ note: t('pc.evidenceNote') }} testid={`pc-errors-${tk.code}`} />
      <Field label={t('pc.evidenceNote')} name="note" error={error} hint={min ? t('px.u.atLeast', { n: min }) : t('px.u.optional')}><textarea name="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} data-testid={`pc-note-${tk.code}`} /></Field>
      {!tk.mandatory && <label className="check"><input type="checkbox" checked={na} onChange={(e) => setNa(e.target.checked)} data-testid={`pc-na-${tk.code}`} />{t('pc.notApplicable')}</label>}
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid={`pc-save-${tk.code}`}>{t('pc.save')}</button><button type="button" className="btn" onClick={() => { onClose(); back(); }} data-testid={`pc-cancel-${tk.code}`}>{tf('masters.notNow')}</button></div>
    </form>
  );
}

function TaskCard({ x, t, tk, run, busy, error, onNote }) {
  const [open, setOpen] = useState(false); const [asking, setAsking] = useState(false);
  const mark = tk.check.ok === true ? 'ok' : tk.check.ok === false ? 'fail' : 'manual';
  return (<li className="mdm-panel pc-task" data-testid={`pc-task-${tk.code}`} data-status={tk.status}>
    <div className="gst-card-head"><strong>{tk.name}{tk.mandatory ? '' : ` · ${t('pc.optional')}`}</strong><span className="muted small">{tk.owner ?? '—'} · {t('pc.due')} {tk.dueDate}{tk.overdue && <> · <span className="num-neg">{t('pc.overdue')}</span></>}</span></div>
    <p className={`small${mark === 'fail' ? ' num-neg' : ''}`} data-testid={`pc-check-${tk.code}`}><span aria-hidden="true">{mark === 'ok' ? '✓' : mark === 'fail' ? '✗' : '•'} </span><span className="sr-only">{t(`px.check.${mark}`)}: </span>{tk.check.detail}</p>
    {tk.waitingFor.length > 0 && <p className="muted small">{t('pc.waitingFor', { list: tk.waitingFor.join(', ') })}</p>}
    {tk.evidence && <p className="muted small">{t('pc.evidence')}: {tk.evidence} · {tk.doneBy}</p>}
    {(tk.can.complete || tk.can.reopen) && <div className="actions-row">
      {tk.can.complete && tk.status === 'OPEN' && <button type="button" className="btn" disabled={busy} onClick={() => run(() => pc.updateTask(x.id, tk.id, { started: true }), t('pc.started'))} data-testid={`pc-start-${tk.code}`}>{t('pc.start')}</button>}
      {tk.can.complete && <button type="button" className="btn btn-primary" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`pc-done-${tk.code}`}>{t('pc.markDone')}</button>}
      {tk.can.reopen && <button type="button" className="btn" disabled={busy} aria-expanded={asking} onClick={() => setAsking(true)} data-testid={`pc-reopen-task-${tk.code}`}>{t('pc.reopenTask')}</button>}
    </div>}
    {open && <DoneForm x={x} tk={tk} t={t} onClose={() => setOpen(false)} onDone={onNote} />}
    {asking && <AskPanel title={t('px.reopenTaskTitle', { task: tk.name })} question={t('pc.whyReopen')} needReason confirm={t('pc.reopenTask')} busy={busy} serverError={error} onConfirm={({ reason }) => run(() => pc.reopenTask(x.id, tk.id, reason), t('pc.taskReopened')).then((r) => r && setAsking(false))} onClose={() => setAsking(false)} testid={`pc-ask-${tk.code}`} />}
  </li>);
}

/** An extra (optional) task of this close: its name, said at the field when it is too short. */
function AddTask({ x, t, onNote }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [name, setName] = useState('');
  const go = async (e) => {
    e.preventDefault();
    if (!check(setError, { name: name.trim().length < 3 && t('px.v.taskName') }, summary(tf))) return;
    const r = await run(() => pc.addTask(x.id, { name: name.trim(), mandatory: false }));
    if (r) { setName(''); onNote(t('pc.taskAdded')); }
  };
  return (<form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="pc-add-h" data-testid="pc-add"><h2 id="pc-add-h">{t('pc.addTask')}</h2>
    <FormErrors error={error} labels={{ name: t('pc.taskName') }} testid="pc-add-errors" />
    <div className="form-grid"><Field label={t('pc.taskName')} name="name" error={error} hint={t('px.u.addTask')}><input name="name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} data-testid="pc-task-name" /></Field></div>
    <div className="actions-row"><button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined} data-testid="pc-add-save">{t('pc.add')}</button></div>
  </form>);
}

function Reopen({ id }) {
  const t = useT('pc'); const q = useQuery({ queryKey: ['gl', 'pc-ro', id], queryFn: () => pc.reopenGet(id), retry: false }); const { error, note, busy, run } = useGlRunner(); usePageTitle(t('pc.reopen'));
  const g = guardOf(q, t('pc.reopen'), 'fin.period_reopen.view', { testid: 'pc-missing', title: t('px.reopenMissing'), body: t('px.reopenMissingBody'), to: '/finance/close', back: t('pc.allCloses') });
  if (g) return <section aria-label={t('pc.reopen')} className="fin-masters">{g}</section>;
  const x = q.data;
  return (<section aria-labelledby="ro-h" data-testid="pc-reopen" data-status={x.status} className="fin-masters"><PageHeader id="ro-h" title={`${x.docNo} · ${t('pc.reopenOf', { period: x.period })}`} subtitle={x.reason} meta={<StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`pc.st.${x.status}`)} />} />
    <p><Link to={`/finance/close?id=${x.closeId}`}>{t('pc.backClose')}</Link></p><GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
    <div className="mdm-panel"><Rows rows={[[t('pc.modules'), x.modules.map((m) => t(`pc.mod.${m}`)).join(', ')], [t('pc.reopenAs'), x.targetStatus], [t('pc.requestedBy'), x.requestedBy]]} /></div>
    <Decide x={x} run={run} busy={busy} t={t} p="pc" testid="ro-decide" />
    <div className="mdm-panel"><h2>{t('pc.history')}</h2><ul className="lp-list gst-log">{(x.history?.approvals ?? []).map((h, i) => <li key={i}>{when(h.at)} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}</li>)}</ul></div></section>);
}

function Close({ id }) {
  const t = useT('pc'); const session = useSession(); const narrow = useNarrow(); const q = useQuery({ queryKey: ['gl', 'pc', id], queryFn: () => pc.get(id), retry: false });
  const { error, note, setNote, busy, run } = useGlRunner(); const dl = useDownload(); const [col, setCol] = useState('OPEN'); const [asking, setAsking] = useState(false); usePageTitle(t('pc.title'));
  const g = guardOf(q, t('pc.title'), 'fin.period.view', { testid: 'pc-missing', title: t('px.missing'), body: t('px.missingBody'), to: '/finance/close', back: t('pc.allCloses') });
  if (g) return <section aria-label={t('pc.title')} className="fin-masters">{g}</section>;
  const x = q.data; const c = x.can; const f = x.figures ?? {};
  const column = (k) => { const list = x.tasks.filter((tk) => colOf(tk) === k); return (
    <div key={k} data-testid={`pc-col-${k}`} {...(narrow ? { role: 'tabpanel', id: 'pc-pill-panel', 'aria-labelledby': `pc-pill-${k}` } : {})}><h2 className="small">{t(`pc.col.${k}`)} ({list.length})</h2>
      {list.length ? <ul className="lp-list">{list.map((tk) => <TaskCard key={tk.id} x={x} t={t} tk={tk} run={run} busy={busy} error={error} onNote={setNote} />)}</ul> : <p className="muted small">{t('px.colEmpty')}</p>}</div>); };
  return (<section aria-labelledby="pc-h" data-testid="pc-close" data-status={x.status} data-state={x.closeState} className="fin-masters">
    <PageHeader id="pc-h" title={`${x.docNo} · ${t('pc.closeOf', { period: x.period })}`} subtitle={t('pc.progress', { done: x.progress.done, total: x.progress.total, open: x.progress.mandatoryOpen })} meta={<StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`pc.state.${x.closeState}`)} />} />
    <p className="actions-row"><Link to="/finance/close">{t('pc.allCloses')}</Link>{can(session.data, 'fin.statements.view') && <Link to={`/finance/statements?period=${x.period}`}>{t('st.title')}</Link>}</p>
    <GlError error={asking ? null : error} />{note && <p className="mdm-banner" role="status">{note}</p>}
    <KpiRow label={t('pc.figures')}><KpiTile label={t('pc.tb')} value={f.balanced ? t('pc.balanced') : t('pc.notBalanced')} valueTestid="pc-tb" /><KpiTile label={t('pc.revenue')} value={money(f.revenue ?? 0)} amount={f.revenue ?? 0} kind="money" /><KpiTile label={t('pc.pat')} value={money(f.pat ?? 0)} amount={f.pat ?? 0} kind="money" /><KpiTile label={t('pc.cash')} value={money(f.cash ?? 0)} amount={f.cash ?? 0} kind="money" /></KpiRow>
    <div className="mdm-panel" data-testid="pc-modules"><h2>{t('pc.locks')}</h2><ul className="lp-list pc-locks">{Object.entries(x.modules).map(([m, s]) => <li key={m} className="small">{t(`pc.mod.${m}`)}: <strong>{s}</strong></li>)}</ul>
      {c.lock && OTHER_MODULES.some((m) => x.modules[m] === 'Open') && <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pc.lock(x.id, OTHER_MODULES.filter((m) => x.modules[m] === 'Open')), t('pc.locked'))} data-testid="pc-lock">{t('pc.lockOthers')}</button>}</div>
    <h2 className="sr-only">{t('pc.board')}</h2>
    {narrow && <Tabs tabs={COLS.map((k) => [k, `${t(`pc.col.${k}`)} (${x.tasks.filter((tk) => colOf(tk) === k).length})`])} tab={col} setTab={setCol} label={t('pc.board')} prefix="pc-pill" />}
    <div data-testid="pc-board" className="pc-board">{narrow ? column(col) : COLS.map(column)}</div>
    {c.addTask && <AddTask x={x} t={t} onNote={setNote} />}
    <Decide x={x} run={run} busy={busy} t={t} p="pc" testid="pc-decide" />
    {x.reopens.length > 0 && <div className="mdm-panel"><h2>{t('pc.reopens')}</h2><ul className="lp-list gst-log">{x.reopens.map((r) => <li key={r.id}><Link to={`/finance/close?reopen=${r.id}`}>{r.docNo}</Link> · {t(`pc.st.${r.status}`)} · {r.reason}</li>)}</ul></div>}
    {asking && <AskPanel title={t('px.reopenTitle', { period: x.period })} question={t('px.reopenQ')} needReason reasonMin={10} reasonMax={500} reasonError={t('px.v.reopenReason')} confirm={t('pc.askReopen')} busy={busy} serverError={error} onConfirm={({ reason }) => run(() => pc.reopen(x.id, { reason, modules: ['finance'] }), t('pc.reopenSent')).then((r) => r && setAsking(false))} onClose={() => setAsking(false)} testid="pc-ask" />}
    <div className="actions-row ff-actionbar fin-unpin-phone">
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pc.act(x.id, 'submit'), t('pc.sent'))} data-testid="pc-submit">{t('pc.submit')}</button>}
      {c.reopen && <button type="button" className="btn" disabled={busy || asking} aria-expanded={asking} onClick={() => setAsking(true)} data-testid="pc-reopen-btn">{t('pc.askReopen')}</button>}
      {can(session.data, 'fin.period.print') && <DownloadButton dl={dl} path={`/periods/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('pc.print')} testid="pc-print" />}
    </div>
    <DownloadError dl={dl} testid="pc-file-error" />
  </section>);
}

function CloseList() {
  const t = useT('pc'); const tf = useT('fin'); const session = useSession(); const [period, setPeriod] = useState(lastMonth()); const { error, setError, note, busy, run } = useGlRunner();
  const q = useQuery({ queryKey: ['gl', 'pc-list'], queryFn: () => pc.list({ pageSize: 25 }), retry: false });
  const g = guardOf(q, t('pc.title'), 'fin.period.view'); if (g) return <section aria-label={t('pc.title')} className="fin-masters">{g}</section>;
  const starts = can(session.data, 'fin.period.create');
  // a month that has ended, as the server checks it; a month already in progress or closed is said by the server in the same summary
  const start = async (e) => {
    e.preventDefault();
    if (!check(setError, { period: !MONTH.test(period) ? t('px.v.month') : !ended(period) && t('px.v.ended') }, summary(tf))) return;
    const r = await run(() => pc.create({ period }), t('pc.created')); if (r) navigateTo(`/finance/close?id=${r.id}`);
  };
  return (<section aria-labelledby="pcl-h" data-testid="pc-page" className="fin-masters"><PageHeader id="pcl-h" title={t('pc.title')} subtitle={t('pc.intro')} meta={<Link to="/finance/year-end">{t('ye.title')}</Link>} />
    {note && <p className="mdm-banner" role="status">{note}</p>}
    {starts && <form className="mdm-panel" onSubmit={start} noValidate aria-labelledby="pc-start-h" data-testid="pc-start"><h2 id="pc-start-h">{t('px.startTitle')}</h2>
      <FormErrors error={error} labels={{ period: t('pc.month') }} testid="pc-start-errors" />
      <div className="form-grid"><Field label={t('pc.month')} name="period" error={error} hint={t('px.u.ended')}><input type="month" name="period" value={period} max={lastMonth()} onChange={(e) => setPeriod(e.target.value)} data-testid="pc-period" /></Field></div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="pc-create">{busy ? t('px.starting') : t('pc.start')}</button></div></form>}
    <h2>{t('px.closes')}</h2>
    {q.data.length === 0 ? <EmptyState compact title={t('pc.none')} message={starts ? t('pc.noneBody') : t('px.noneBodyRead')} /> : <ul className="lp-list" data-testid="pc-list">{q.data.map((x) => <li key={x.id} className="mdm-panel gst-card"><Link to={`/finance/close?id=${x.id}`} className="fin-row pf-link" data-testid={`pc-open-${x.id}`}><span className="gst-card-head"><strong>{x.docNo} · {x.period}</strong><StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`pc.st.${x.status}`)} /></span><span className="small">{t(`pc.state.${x.closeState}`)}</span></Link></li>)}</ul>}
  </section>);
}

export function ClosePage() {
  const t = useT('pc'); usePageTitle(t('pc.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const ro = Number(sp.get('reopen')) || null;
  if (ro) return <Reopen id={ro} />; if (id) return <Close id={id} />;
  return <CloseList />;
}

// ---- the statements ----
function Lines({ rows, stmt, from, to, t, ledger }) {
  const [open, setOpen] = useState(null); let section = null;
  return (<ul className="lp-list" data-testid={`st-${stmt}`}>{rows.map((r) => { const head = r.section !== section ? (section = r.section) : null; const has = r.accounts.length > 0; return (<li key={r.code}>{head && <h3 className="small">{head}</h3>}
    <button type="button" className="st-line" onClick={() => setOpen(open === r.code ? null : r.code)} disabled={!has} aria-expanded={has ? open === r.code : undefined} aria-controls={has ? `st-note-${r.code}` : undefined}>
      <span>{r.label}</span><span className="num"><Neg v={r.amount} t={t}>{money(r.amount)}</Neg> <span className="muted small">· {t('px.previous')} {money(r.previous)} · {t('px.lastYear')} {money(r.lastYear)}</span></span></button>
    {open === r.code && <ul className="lp-list small st-notes" id={`st-note-${r.code}`} data-testid={`st-note-${r.code}`}>{r.accounts.map((a) => <li key={a.accountId} className="gst-card-head">{ledger ? <Link to={`/finance/ledger?accountId=${a.accountId}&from=${from}&to=${to}`}>{a.code} {a.name}</Link> : <span>{a.code} {a.name}</span>}<span className="num">{money(a.amount)}</span></li>)}</ul>}</li>); })}</ul>);
}
export function StatementsPage() {
  const t = useT('pc'); usePageTitle(t('st.title')); const sp = useSearch(); const session = useSession(); const dl = useDownload();
  const { typed, setTyped, valid, value: period } = useKept(sp, 'period', lastMonth, monthOk);
  const [basis, setBasisRaw] = useState(BASES.includes(sp.get('basis')) ? sp.get('basis') : 'MONTH'); const setBasis = (b) => { setBasisRaw(b); keepInAddress({ basis: b === 'MONTH' ? '' : b }); };
  const [tab, setTabRaw] = useState(STMTS.includes(sp.get('tab')) ? sp.get('tab') : 'BS'); const setTab = (k) => { setTabRaw(k); keepInAddress({ tab: k === 'BS' ? '' : k }); };
  const q = useQuery({ queryKey: ['gl', 'st', period, basis], queryFn: () => pc.statements({ period, basis }), retry: false }); const x = q.data;
  const ledger = can(session.data, 'fin.ledger.view');
  const body = q.error?.status === 422 ? <div data-testid="st-no-year"><EmptyState compact title={t('px.noYear', { period })} message={t('px.noYearBody')} /></div> : guardOf(q, t('st.title'), 'fin.statements.view');
  return (<section aria-labelledby="st-h" data-testid="st-page" className="fin-masters"><PageHeader id="st-h" title={t('st.title')} subtitle={t('st.intro')} meta={can(session.data, 'fin.dashboard.view') ? <Link to="/finance/dashboard">{t('db.title')}</Link> : null} />
    <div className="form-grid"><Field label={t('pc.month')} name="period" error={valid ? null : { fields: { period: t('px.v.monthAny') } }} hint={t('px.u.month')}><input type="month" name="period" value={typed} max={istToday().slice(0, 7)} onChange={(e) => setTyped(e.target.value)} data-testid="st-period" /></Field>
      <Field label={t('st.basis')} name="basis" error={null}><select name="basis" value={basis} onChange={(e) => setBasis(e.target.value)} data-testid="st-basis">{BASES.map((b) => <option key={b} value={b}>{t(`st.b.${b}`)}</option>)}</select></Field></div>
    {body ?? <>
      <p className="muted small" role="status" data-testid="st-scope">{x.from} – {x.to} · {t('st.columns', { prev: `${x.previous.from} – ${x.previous.to}`, ly: `${x.lastYear.from} – ${x.lastYear.to}` })}</p>
      <KpiRow label={t('st.tieOut')}><KpiTile label={t('st.assets')} value={money(x.tieOut.assets)} amount={x.tieOut.assets} kind="money" valueTestid="st-assets" /><KpiTile label={t('st.eqLiab')} value={money(x.tieOut.equityLiabilities)} amount={x.tieOut.equityLiabilities} kind="money" /><KpiTile label={t('pc.tb')} value={x.tieOut.balanced && x.tieOut.balanceSheetBalances ? t('pc.balanced') : t('pc.notBalanced')} valueTestid="st-balanced" /><KpiTile label={t('pc.pat')} value={money(x.profitAndLoss.totals.pat)} amount={x.profitAndLoss.totals.pat} kind="money" /></KpiRow>
      <Tabs tabs={STMTS.map((k) => [k, t(`st.${k.toLowerCase()}`)])} tab={tab} setTab={setTab} label={t('st.title')} prefix="st-tab" />
      <div className="mdm-panel" role="tabpanel" id="st-tab-panel" aria-labelledby={`st-tab-${tab}`}>
        {tab === 'BS' && <Lines rows={x.balanceSheet.rows} stmt="BS" from={x.from} to={x.to} t={t} ledger={ledger} />}
        {tab === 'PL' && <><Lines rows={x.profitAndLoss.rows} stmt="PL" from={x.from} to={x.to} t={t} ledger={ledger} /><Rows rows={[[t('st.pbt'), money(x.profitAndLoss.totals.pbt)], [t('st.ebitda'), money(x.profitAndLoss.totals.ebitda)], [t('pc.pat'), money(x.profitAndLoss.totals.pat)]]} /></>}
        {tab === 'CF' && <div data-testid="st-CF">{[['operating', x.cashFlow.operating], ['investing', x.cashFlow.investing], ['financing', x.cashFlow.financing]].map(([k, list]) => <div key={k}><h3 className="small">{t(`st.cf.${k}`)} · {money(x.cashFlow.totals[k])}</h3><ul className="lp-list">{list.map((r) => <li key={r.label} className="gst-card-head"><span>{r.label}</span><span className="num"><Neg v={r.amount} t={t}>{money(r.amount)}</Neg></span></li>)}</ul></div>)}
          <Rows rows={[[t('st.netChange'), money(x.cashFlow.net)], [t('st.openingCash'), money(x.cashFlow.openingCash)], [t('st.closingCash'), money(x.cashFlow.closingCash)], [t('st.reconciled'), x.cashFlow.reconciled ? t('pc.balanced') : t('pc.notBalanced')]]} /></div>}
        {tab === 'TB' && <ul className="lp-list" data-testid="st-TB">{x.trialBalance.rows.map((r) => <li key={r.accountId} className="gst-card-head">{ledger ? <Link to={`/finance/ledger?accountId=${r.accountId}&to=${x.to}`}>{r.code} {r.name}</Link> : <span>{r.code} {r.name}</span>}<span className="num">{r.debit ? `Dr ${money(r.debit)}` : `Cr ${money(r.credit)}`}</span></li>)}<li className="gst-card-head pl-subtotal"><span>{t('st.total')}</span><span className="num">{money(x.trialBalance.totals.debit)} / {money(x.trialBalance.totals.credit)}</span></li></ul>}
      </div>
      <div className="actions-row ff-actionbar fin-unpin-phone"><DownloadButton dl={dl} path={`/statements/print?period=${period}&basis=${basis}`} name={`statements-${period}.pdf`} label={t('pc.print')} testid="st-print" />{can(session.data, 'fin.statements.export') && <DownloadButton dl={dl} path={`/statements/export?period=${period}&basis=${basis}`} name={`statements-${period}.csv`} label={t('st.export')} testid="st-export" />}</div>
      <DownloadError dl={dl} testid="st-file-error" />
    </>}</section>);
}

// ---- the dashboard ----
export function FinanceDashboardPage() {
  const tt = useT('fin'); const t = useT('pc'); usePageTitle(t('db.title')); const sp = useSearch(); const session = useSession(); const may = (p) => can(session.data, p);
  const { typed, setTyped, valid, value: period } = useKept(sp, 'period', lastMonth, monthOk);
  const q = useQuery({ queryKey: ['gl', 'fdb', period], queryFn: () => pc.dashboard({ period }), retry: false, placeholderData: (prev) => prev }); const x = q.data; const k = x?.kpis;
  // nothing posted in the year up to the month: said as such, not as a page of nils
  const empty = Boolean(x) && x.reconciled.tbDebit === 0 && x.reconciled.tbCredit === 0;
  const body = q.error?.status === 422 ? <div data-testid="db-no-year"><EmptyState compact title={t('px.noYear', { period })} message={t('px.noYearBody')} /></div>
    : guardOf(q, t('db.title'), 'fin.dashboard.view') ?? (empty ? <div data-testid="db-empty"><EmptyState compact title={t('px.noData', { date: x.asOf })} message={t('px.noDataBody', { fy: x.fy })} /></div> : null);
  const days = (n) => (n == null ? '—' : t('db.days', { n }));
  const exact = x && !empty ? [[t('pc.cash'), money(k.cash)], [t('db.revenueYtd'), money(k.revenueYtd)], [t('db.grossMarginPct'), pct(k.grossMarginPct)], [t('db.ebitda'), money(k.ebitdaYtd)], [t('db.receivables'), money(k.receivables)], [tt('closePages.dso'), days(k.dso)], [t('db.payables'), money(k.payables)], [tt('closePages.dpo'), days(k.dpo)], [t('db.workingCapital'), money(k.workingCapital)], [t('db.grossMargin'), money(k.grossMargin)], [t('db.debt'), money(k.debt)], [t('db.debtEquity'), k.debtEquity == null ? '—' : String(k.debtEquity)]] : [];
  return (<section aria-labelledby="db-h" data-testid="db-page" className="fin-masters db-detail"><PageHeader id="db-h" title={t('db.title')} subtitle={t('db.intro')} meta={may('fin.statements.view') ? <Link to="/finance/statements">{t('st.title')}</Link> : null} />
    {body ?? <>
      <p className="muted small" role="status" data-testid="db-asof">{t('px.asOf', { date: x.asOf, fy: x.fy })}</p>
      <h2 className="small">{t('px.decision')}</h2>
      <KpiRow label={t('px.decision')} testid="db-decision"><KpiTile label={t('pc.cash')} value={money(k.cash)} amount={k.cash} kind="money" valueTestid="db-cash" to={may('fin.cash_forecast.view') ? '/finance/treasury' : undefined} /><KpiTile label={t('db.revenueYtd')} value={money(k.revenueYtd)} amount={k.revenueYtd} kind="money" valueTestid="db-revenue" to={may('fin.statements.view') ? `/finance/statements?period=${period}&basis=YTD&tab=PL` : undefined} /><KpiTile label={t('db.grossMarginPct')} value={pct(k.grossMarginPct)} valueTestid="db-gm" /><KpiTile label={t('db.ebitda')} value={money(k.ebitdaYtd)} amount={k.ebitdaYtd} kind="money" /></KpiRow>
      <h2 className="small">{t('px.working')}</h2>
      <KpiRow label={t('px.working')} testid="db-working"><KpiTile label={t('db.receivables')} value={money(k.receivables)} amount={k.receivables} kind="money" to={may('fin.invoice.view') ? '/finance/receivables' : undefined} /><KpiTile label={tt('closePages.dso')} value={days(k.dso)} /><KpiTile label={t('db.payables')} value={money(k.payables)} amount={k.payables} kind="money" /><KpiTile label={tt('closePages.dpo')} value={days(k.dpo)} /><KpiTile label={t('db.workingCapital')} value={money(k.workingCapital)} amount={k.workingCapital} kind="money" /></KpiRow>
      <h2 className="small">{t('px.marginDebt')}</h2>
      <KpiRow label={t('px.marginDebt')} testid="db-margin"><KpiTile label={t('db.grossMargin')} value={money(k.grossMargin)} amount={k.grossMargin} kind="money" /><KpiTile label={t('db.debt')} value={money(k.debt)} amount={k.debt} kind="money" /><KpiTile label={t('db.debtEquity')} value={k.debtEquity == null ? '—' : String(k.debtEquity)} /></KpiRow>
    </>}
    <DashboardFilters>
      <div className="form-grid"><MonthPresets month={typed} onChange={setTyped} /><Field label={t('pc.month')} name="period" error={valid ? null : { fields: { period: t('px.v.monthAny') } }} hint={t('px.u.month')}><input type="month" name="period" value={typed} max={istToday().slice(0, 7)} onChange={(e) => setTyped(e.target.value)} data-testid="db-period" /></Field></div>
    </DashboardFilters>
    {!body && <>
      {x.trend.length > 0 && <div className="mdm-panel"><Chart type="bar" data={{ categories: x.trend.map((r) => r.month), series: [{ name: t('pc.revenue'), values: x.trend.map((r) => r.revenue) }, { name: t('db.ebitda'), values: x.trend.map((r) => r.ebitda) }], unit: '₹' }} title={t('db.trend')} exportName={`finance-trend-${period}`} tableSwitch /></div>}
      <div className="mdm-panel"><Chart type="bar" data={{ categories: x.receivablesAgeing.buckets.map((b) => t(`db.age.${b.bucket}`)), series: [{ name: t('db.receivables'), values: x.receivablesAgeing.buckets.map((b) => b.amount) }, { name: t('db.payables'), values: x.payablesAgeing.buckets.map((b) => b.amount) }], unit: '₹' }} title={t('db.ageing')} exportName={`ageing-${period}`} tableSwitch /></div>
      <div className="mdm-panel" data-testid="db-exceptions"><h2>{t('db.exceptions')}</h2>{x.exceptions.length === 0 ? <p className="muted">{t('db.noExceptions')}</p> : <ul className="lp-list gst-log">{x.exceptions.map((e, i) => <li key={i}>{e.link ? <Link to={e.link}>{e.text}</Link> : e.text}</li>)}</ul>}<p><Link to="/finance/close">{t('db.viewAll')} ›</Link></p></div>
      <p className="small" data-testid="db-reconciled">{x.reconciled.tbBalanced && x.reconciled.balanceSheetBalances ? t('db.reconciled', { dr: money(x.reconciled.tbDebit), cr: money(x.reconciled.tbCredit) }) : t('db.notReconciled')}</p>
      <details className="mdm-panel" data-testid="db-exact"><summary>{t('px.exact')}</summary><div className="table-scroll"><table className="data-table gl-figures"><caption className="sr-only">{t('px.exactCaption', { date: x.asOf })}</caption><thead><tr><th scope="col">{t('px.figure')}</th><th scope="col" className="num">{t('px.value')}</th></tr></thead><tbody>{exact.map(([label, v]) => <tr key={label}><th scope="row">{label}</th><td className="num">{v}</td></tr>)}</tbody></table></div></details>
      <div className="mdm-panel"><h2>{t('db.pending')}</h2>{x.pending.length === 0 ? <p className="muted">{t('db.noPending')}</p> : <ul className="lp-list gst-log">{x.pending.map((e, i) => <li key={i}><Link to={e.link}>{e.text}</Link> · {e.due}</li>)}</ul>}</div>
    </>}</section>);
}

// ---- the year end ----
export function YearEndPage() {
  const t = useT('pc'); usePageTitle(t('ye.title')); const sp = useSearch(); const session = useSession();
  const [fyId, setFyRaw] = useState(ID.test(sp.get('fy') ?? '') ? sp.get('fy') : ''); const setFy = (v) => { setFyRaw(v); keepInAddress({ fy: v }); };
  const { error, note, busy, run } = useGlRunner(); const [asking, setAsking] = useState(false);
  const q = useQuery({ queryKey: ['gl', 'ye', fyId], queryFn: () => pc.yearEnd(fyId ? { fyId } : {}), retry: false }); const x = q.data;
  // no financial year of the company covers today (a company not yet set up for accounts): say so, not "no access" (the server answers 404)
  const g = !fyId && q.error?.status === 404 && q.error?.code !== 'FORBIDDEN' ? <EmptyState title={t('ye.noYear')} message={t('ye.noYearBody')} />
    : guardOf(q, t('ye.title'), 'fin.period.view', { testid: 'ye-missing', title: t('px.yearMissing'), body: t('px.yearMissingBody'), action: <button type="button" className="btn" onClick={() => setFy('')}>{t('px.thisYear')}</button> });
  return (<section aria-labelledby="ye-h" data-testid="ye-page" className="fin-masters"><PageHeader id="ye-h" title={t('ye.title')} subtitle={t('ye.intro')} meta={<Link to="/finance/close">{t('pc.title')}</Link>} />
    <GlError error={asking ? null : error} />{note && <p className="mdm-banner" role="status">{note}</p>}
    {g ?? <>
      <div className="form-grid"><Field label={t('ye.year')} name="fy" error={null}><select name="fy" value={fyId || x.fy.id} onChange={(e) => setFy(e.target.value)} data-testid="ye-fy">{x.years.map((y) => <option key={y.id} value={y.id}>{y.code} · {y.status}</option>)}</select></Field></div>
      <ol className="lp-list" data-testid="ye-steps">{x.steps.map((s, i) => <li key={s.code} className="mdm-panel gst-card" data-done={s.done}><div className="gst-card-head"><strong>{i + 1}. {t(`ye.step.${s.code}`)}</strong><span><span aria-hidden="true">{s.done ? '✓' : '…'}</span><span className="sr-only">{s.done ? t('px.step.done') : t('px.step.todo')}</span></span></div><span className="muted small">{s.detail}</span></li>)}</ol>
      <KpiRow label={x.fy.code}><KpiTile label={t('st.pbt')} value={money(x.profit.pbt)} amount={x.profit.pbt} kind="money" /><KpiTile label={t('pc.pat')} value={money(x.profit.pat)} amount={x.profit.pat} kind="money" /><KpiTile label={t('ye.monthsClosed')} value={`${x.periods.filter((p) => p.closed).length} / ${x.periods.length}`} valueTestid="ye-closed" /></KpiRow>
      <h2 className="small">{t('px.months')}</h2>
      <ul className="lp-list gst-log" data-testid="ye-periods">{x.periods.map((p) => <li key={p.id} className="gst-card-head"><span>{p.name}</span>{p.close ? <Link to={`/finance/close?id=${p.close.id}`}>{p.close.docNo} · {t(`pc.state.${p.close.state}`)}</Link> : <span className="muted">{p.closed ? t('px.closedBefore') : t('ye.notStarted')}</span>}</li>)}</ul>
      {asking && <AskPanel title={t('px.closeYearTitle', { code: x.fy.code })} question={t('px.closeYearQ')} needReason reasonLabel={t('ye.whyClose')} reasonError={t('px.v.closeNote')} reasonMax={500} confirm={t('ye.closeYear')} busy={busy} serverError={error} onConfirm={({ reason }) => run(() => pc.closeYear(x.fy.id, reason), t('ye.closed')).then((r) => r && setAsking(false))} onClose={() => setAsking(false)} testid="ye-ask" />}
      {(x.can.carryForward || x.carryForward || x.can.close) && <div className="actions-row ff-actionbar fin-unpin-phone">
        {x.can.carryForward && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pc.carryForward(x.fy.id), t('ye.carried'))} data-testid="ye-carry">{busy ? t('px.carrying') : t('ye.carryForward')}</button>}
        {x.carryForward && (can(session.data, 'fin.journal.view') ? <Link to={`/finance/journals?id=${x.carryForward.id}`} className="btn" data-testid="ye-journal">{x.carryForward.ref}</Link> : <span data-testid="ye-journal">{x.carryForward.ref}</span>)}
        {x.can.close && <button type="button" className="btn btn-primary" disabled={busy || asking} aria-expanded={asking} onClick={() => setAsking(true)} data-testid="ye-close">{t('ye.closeYear')}</button>}
      </div>}
    </>}</section>);
}
