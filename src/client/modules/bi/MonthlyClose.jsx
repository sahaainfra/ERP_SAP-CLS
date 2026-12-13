import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from './api.js';
import { FormErrors, Scroll, check, summary, useAct } from './biParts.jsx';

// Part 27.07: the monthly close status board (Board, UI v3 §3.6), the project monthly close (object page) with its checklist, the Project MIS and
// the Budget Master. On a desktop a card is dragged to the next column (start the close, send it for approval) and the server checks every move;
// on a phone one column is shown at a time (pill switcher) and a card moves through its menu. Every figure comes from GET /bi/monthly-closes.
// P723: the scope line of the board and of a close; a month or a move the server refuses is said in a summary at its field; a close that does
// not exist is said with the way back; the reason is checked before it is sent and kept; a close changed meanwhile offers Reload; a project
// without an approved cost forecast shows no cost figures (no data), not ₹0; the Budget Master's total row is the tiles.

const COLUMNS = ['NOT_STARTED', 'PREPARING', 'IN_APPROVAL', 'LOCKED'];
const STATE_STATUS = { PASS: 'APPROVED', OPEN: 'RETURNED', WAITING: 'SUBMITTED' };
const read = async (path) => (await api.get(path)).data;
const post = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const lastMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };

function Board({ period }) {
  const t = useT('mc'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ['bi', 'mc-board', period], queryFn: () => read(`/bi/monthly-closes/board?period=${period}`), retry: false });
  const [column, setColumn] = useState('PREPARING');
  const [message, setMessage] = useState(null);
  const refresh = () => cache.invalidateQueries({ queryKey: ['bi', 'mc-board'] });
  const act = useAct();
  const move = async ({ card, to }) => {
    setMessage(null);
    // the board offers only these two moves; any other drop is said in the summary, and nothing is sent
    if (!((card.column === 'NOT_STARTED' && to === 'PREPARING') || (card.column === 'PREPARING' && to === 'IN_APPROVAL'))) { check(act.setError, { board: t('v.move', { from: t(`col.${card.column}`), to: t(`col.${to}`) }) }, summary(tf)); return; }
    const r = await act.go(async () => {
      if (to === 'PREPARING') { const x = await post('/bi/monthly-closes', { projectId: card.projectId, period }); return { card, what: t('act.create'), undo: () => api.delete(`/bi/monthly-closes/${x.data.id}`) }; }
      await post(`/bi/monthly-closes/${card.closeId}/submit`, { rowVersion: card.rowVersion }); return { card, what: t('act.submit'), undo: () => post(`/bi/monthly-closes/${card.closeId}/withdraw`, { reason: 'Moved back on the board' }) };
    });
    if (r) setMessage(r);
  };
  const undo = useAct(); const [undone, setUndone] = useState(false);
  const back = async () => { setUndone(false); if (await undo.go(() => message.undo().then(() => true))) { setMessage(null); setUndone(true); await refresh(); } };
  if (q.error?.status === 403) return <NoPermission what={t('noPermission')} permission="bi.monthly_close.view" />;
  if (q.isPending) return <Skeleton label={t('title')} rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  if (!d.cards.length) return <EmptyState title={t('empty')} message={t('emptyBody')} />;
  const next = { NOT_STARTED: 'PREPARING', PREPARING: 'IN_APPROVAL' };
  const count = (k) => d.columns.find((c) => c.key === k).count;
  const cardView = (c) => <li key={c.projectId} className="mdm-panel ui-card" draggable={Boolean(next[c.column])} data-testid="mc-card" data-project={c.code} data-column={c.column}
    onDragStart={(e) => e.dataTransfer.setData('text/plain', String(c.projectId))}>
    <strong>{c.project}</strong>
    <p className="muted small">{c.docNo ? `${c.docNo} · ${c.statusLabel}` : t('notStarted')}</p>
    <p className="small" data-testid="mc-card-steps">{t('steps', { passed: c.passed, total: c.steps })}</p>
    <div className="actions-row" aria-hidden="true">{c.steps2.map((s) => <StatusBadge key={s.code} status={STATE_STATUS[s.state]} label={s.code.slice(0, 3)} variant="dot" size="sm" />)}</div>
    {c.blocking.length > 0 && c.column !== 'LOCKED' && <p className="small" data-testid="mc-card-blocking">{t('blocking', { list: c.blocking.join(', ') })}</p>}
    {c.can.submit && c.passed < c.steps && <p className="muted small" data-testid="mc-card-why">{t('whyNotSend')}</p>}
    <div className="actions-row">
      {c.closeId && <Link to={`/bi/monthly-close?id=${c.closeId}`} aria-label={t('act.openOf', { project: c.code })}>{t('act.open')}</Link>}
      {c.can.create && <button type="button" className="btn" onClick={() => move({ card: c, to: 'PREPARING' })} disabled={act.busy} aria-busy={act.busy || undefined} aria-label={t('act.createOf', { project: c.code })}>{t('act.create')}</button>}
      {c.can.submit && <button type="button" className="btn btn-primary" onClick={() => move({ card: c, to: 'IN_APPROVAL' })} disabled={act.busy || c.passed < c.steps} aria-busy={act.busy || undefined} aria-label={t('act.submitOf', { project: c.code })}>{t('act.submit')}</button>}
    </div>
  </li>;
  const drop = (to) => (e) => { e.preventDefault(); const id = Number(e.dataTransfer.getData('text/plain')); const card = d.cards.find((c) => c.projectId === id); if (card && card.column !== to) move({ card, to }); };
  return <>
    <p className="muted" data-testid="mc-scope">{t('scope', { n: d.cards.length, month: d.period, not: count('NOT_STARTED'), prep: count('PREPARING'), appr: count('IN_APPROVAL'), locked: count('LOCKED'), at: dateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
    <p className="muted">{t('legend')}</p>
    <div className="actions-row" aria-label={t('legendStates')} role="group">{Object.entries(STATE_STATUS).map(([k, v]) => <StatusBadge key={k} status={v} label={t(`state.${k}`)} variant="dot" size="sm" />)}</div>
    <FormErrors error={act.error} labels={{ period: t('period'), projectId: t('project'), board: t('board') }} testid="mc-move-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="mc-board-reload">{t('reload')}</button> : null} />
    {message && <p role="status" data-testid="mc-moved">{t('moved', { project: message.card.code, what: message.what })} <button type="button" className="btn" onClick={back} disabled={undo.busy} aria-busy={undo.busy || undefined} data-testid="mc-undo">{t('act.undo')}</button></p>}
    <FormErrors error={undo.error} testid="mc-undo-errors" />
    {undone && <p role="status" data-testid="mc-undone">{t('undone')}</p>}
    <div role="tablist" aria-label={t('title')} className="tabs ui-phone-only" data-testid="mc-column-switcher">
      {d.columns.map((c) => <button key={c.key} type="button" role="tab" aria-selected={column === c.key} aria-controls={`mc-col-${c.key}`} className={`btn${column === c.key ? ' btn-primary' : ''}`} onClick={() => setColumn(c.key)}>{t(`col.${c.key}`)} ({c.count})</button>)}
    </div>
    <CardGrid testid="mc-board" className="ui-board">
      {COLUMNS.map((key) => <Card key={key} id={`mc-col-${key}`} title={`${t(`col.${key}`)} (${count(key)})`} testid={`mc-col-${key}`} data-column={key}
        className={key === column ? 'ui-board-col is-current' : 'ui-board-col'} onDragOver={(e) => e.preventDefault()} onDrop={drop(key)}>
        {count(key) ? <ul className="wd-todo">{d.cards.filter((c) => c.column === key).map(cardView)}</ul> : <p className="muted small">{t('colEmpty')}</p>}
      </Card>)}
    </CardGrid>
  </>;
}

function Mis({ mis }) {
  const t = useT('mc');
  const { money, number } = useFormat();
  const inr = (v) => (v == null ? '—' : money(String(v)));
  const n = (v, d = 0) => (v == null ? '—' : number(String(v), { decimals: d }));
  const pc = (v, d = 1) => (v == null ? '—' : `${n(v, d)}%`);
  // no approved cost forecast for the month: the cost figures are not measured (no data), not ₹0
  const noCost = !mis.cost?.route;
  const sec = (title, route, tiles) => <Card title={title} viewAll={route ?? undefined} viewAllLabel={t('viewAllOf', { what: title })} testid={`mc-mis-${title}`}>{tiles}</Card>;
  return <CardGrid testid="mc-mis">
    {sec(t('mis.progress'), mis.progress?.route, mis.progress ? <KpiRow><KpiTile label={t('mis.physical')} kind="percent" value={pc(mis.progress.physicalPct)} /><KpiTile label={t('mis.planned')} kind="percent" value={pc(mis.progress.plannedPct)} /><KpiTile label={t('mis.spi')} kind="time" value={n(mis.progress.spi, 2)} /><KpiTile label={t('mis.cpi')} kind="money" value={n(mis.progress.cpi, 2)} /></KpiRow> : <EmptyState compact title={t('mis.none')} />)}
    {sec(t('mis.cost'), mis.cost?.route, noCost ? <EmptyState compact title={t('b.none')} /> : <KpiRow><KpiTile label={t('mis.budget')} kind="money" amount={mis.cost.budget} value={inr(mis.cost.budget)} /><KpiTile label={t('mis.actual')} kind="money" amount={mis.cost.actual} value={inr(mis.cost.actual)} /><KpiTile label={t('mis.eac')} kind="money" amount={mis.cost.eac} value={inr(mis.cost.eac)} /><KpiTile label={t('mis.variance')} kind="money" amount={mis.cost.variance} value={inr(mis.cost.variance)} tone={mis.cost.variance < 0 ? 'error' : 'success'} /></KpiRow>)}
    {sec(t('mis.cvr'), mis.cvr?.route, mis.cvr ? <KpiRow><KpiTile label={t('mis.margin')} kind="money" amount={mis.cvr.margin} value={inr(mis.cvr.margin)} tone={mis.cvr.margin < 0 ? 'error' : 'success'} /><KpiTile label={t('mis.marginPct')} kind="percent" value={pc(mis.cvr.marginPct, 2)} /></KpiRow> : <EmptyState compact title={t('mis.none')} />)}
    {mis.billing && sec(t('mis.billing'), mis.billing.route, <KpiRow><KpiTile label={t('mis.billed')} kind="money" amount={mis.billing.billed} value={inr(mis.billing.billed)} /><KpiTile label={t('mis.collected')} kind="money" amount={mis.billing.collected} value={inr(mis.billing.collected)} /></KpiRow>)}
    {mis.cash && sec(t('mis.cash'), mis.cash.route, <KpiRow><KpiTile label={t('mis.payables')} kind="money" amount={mis.cash.payablesOpen} value={inr(mis.cash.payablesOpen)} /><KpiTile label={t('mis.receivables')} kind="money" amount={mis.cash.receivablesOpen ?? undefined} value={inr(mis.cash.receivablesOpen)} /></KpiRow>)}
    {mis.resources && sec(t('mis.resources'), mis.resources.route, <KpiRow><KpiTile label={t('mis.manDays')} kind="people" value={n(mis.resources.manDays, 1)} /><KpiTile label={t('mis.plantHours')} kind="time" value={n(mis.resources.plantHours, 1)} /></KpiRow>)}
    {sec(t('mis.quality'), mis.qualityHse?.route, <KpiRow><KpiTile label={t('mis.ncrs')} kind="quality" value={n(mis.qualityHse?.ncrsOpen)} /><KpiTile label={t('mis.incidents')} kind="safety" value={n(mis.qualityHse?.incidents)} /><KpiTile label={t('mis.lostTime')} kind="safety" value={n(mis.qualityHse?.lostTime)} tone={mis.qualityHse?.lostTime ? 'error' : 'success'} /></KpiRow>)}
    {mis.risks && sec(t('mis.risks'), mis.risks.route, <KpiRow><KpiTile label={t('mis.risks')} kind="risk" value={n(mis.risks.high)} tone={mis.risks.high ? 'warning' : 'success'} /></KpiRow>)}
    {mis.lookAhead && sec(t('mis.lookAhead', { month: mis.lookAhead.month }), mis.lookAhead.route, <KpiRow><KpiTile label={t('mis.lookAhead', { month: mis.lookAhead.month })} kind="count" value={n(mis.lookAhead.activitiesStarting)} /></KpiRow>)}
  </CardGrid>;
}

function BudgetMaster({ bm }) {
  const t = useT('mc');
  const { money } = useFormat();
  const inr = (v) => (v == null ? '—' : money(String(v)));
  if (!bm.rows.length) return <EmptyState title={t('b.none')} action={<Link to="/finance/cost-forecasts">{t('mis.eac')}</Link>} />;
  return <>
    <p className="muted">{bm.route ? <Link to={bm.route}>{t('b.source', { ref: bm.forecastRef })}</Link> : null}</p>
    <KpiRow testid="mc-budget-tiles"><KpiTile testid="mc-b-budget" label={t('mis.budget')} kind="money" amount={bm.totals.budget} value={inr(bm.totals.budget)} /><KpiTile testid="mc-b-eac" label={t('mis.eac')} kind="money" amount={bm.totals.eac} value={inr(bm.totals.eac)} /><KpiTile testid="mc-b-variance" label={t('mis.variance')} kind="money" amount={bm.totals.variance} value={inr(bm.totals.variance)} tone={bm.totals.variance < 0 ? 'error' : 'success'} /></KpiRow>
    <Scroll label={t('tab.budget')}><table className="data-table" data-testid="mc-budget">
      <thead><tr><th scope="col">{t('b.head')}</th><th scope="col">{t('b.name')}</th><th scope="col" className="num">{t('mis.budget')}</th><th scope="col" className="num">{t('mis.committed')}</th><th scope="col" className="num">{t('mis.actual')}</th><th scope="col" className="num">{t('mis.eac')}</th><th scope="col" className="num">{t('mis.variance')}</th></tr></thead>
      <tbody>{bm.rows.map((r) => <tr key={r.head} data-testid="mc-budget-row" data-head={r.head}><td data-label={t('b.head')}>{r.head}</td><td data-label={t('b.name')}>{r.name}</td><td data-label={t('mis.budget')} className="num">{inr(r.budget)}</td><td data-label={t('mis.committed')} className="num">{inr(r.committed)}</td><td data-label={t('mis.actual')} className="num">{inr(r.actual)}</td><td data-label={t('mis.eac')} className="num">{inr(r.eac)}</td><td data-label={t('mis.variance')} className="num">{inr(r.variance)}{r.variancePct != null ? ` (${r.variancePct}%)` : ''}</td></tr>)}</tbody>
      <tfoot><tr data-testid="mc-budget-total"><th scope="row" colSpan={2}>{t('b.totalOf', { n: bm.rows.length })}</th><td data-label={t('mis.budget')} className="num">{inr(bm.totals.budget)}</td><td data-label={t('mis.committed')} className="num">{inr(bm.totals.committed)}</td><td data-label={t('mis.actual')} className="num">{inr(bm.totals.actual)}</td><td data-label={t('mis.eac')} className="num">{inr(bm.totals.eac)}</td><td data-label={t('mis.variance')} className="num">{inr(bm.totals.variance)}</td></tr></tfoot>
    </table></Scroll>
  </>;
}

const REASON = ['withdraw', 'cancel', 'amend'];

/** The withdrawal, cancellation or amendment of a close: the reason is checked as the server checks it (5 to 500 characters) and kept. */
function ReasonForm({ c, onDone }) {
  const t = useT('mc'); const tf = useT('fin'); const act = useAct(); const [reason, setReason] = useState('');
  const go = async (path) => {
    const text = reason.trim();
    if (!check(act.setError, { reason: (text.length < 5 || text.length > 500) && t('v.reason') }, summary(tf))) return;
    const r = await act.go(() => post(`/bi/monthly-closes/${c.id}/${path}`, { reason: text }));
    if (r) { setReason(''); onDone(path, r); }
  };
  return <Section title={t('reasonTitle')} testid="mc-reason">
    <form className="form-grid" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('reasonTitle')}>
      <FormErrors error={act.error} labels={{ reason: t('reason') }} testid="mc-reason-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="mc-reason-reload">{t('reload')}</button> : null} />
      <Field name="reason" label={t('reason')} hint={t('reasonHint')} error={act.error}><textarea id="mc-reason" name="reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="mc-reason-text" /></Field>
      <div className="actions-row">
        {REASON.filter((k) => c.can[k]).map((k) => <button key={k} type="button" className="btn" data-testid={`mc-${k}`} disabled={act.busy} aria-busy={act.busy || undefined} onClick={() => go(k)}>{act.busy ? t('saving') : t(`r.${k}`)}</button>)}
      </div>
    </form>
  </Section>;
}

const CLOSE_TABS = ['checklist', 'mis', 'budget', 'history'];

function Close({ id, session }) {
  const t = useT('mc');
  const { dateTime } = useFormat();
  const [tab, setTab] = useState('checklist');
  const [done, setDone] = useState(null);
  const q = useQuery({ queryKey: ['bi', 'mc', id], queryFn: () => read(`/bi/monthly-closes/${id}`), retry: false });
  const hist = useQuery({ queryKey: ['bi', 'mc-history', id], queryFn: () => read(`/bi/monthly-closes/${id}/history`), enabled: tab === 'history', retry: false });
  const send = useAct(); const dl = useAct(); const [file, setFile] = useState(null);
  void session;
  if (q.error?.status === 403) return <NoPermission what={t('noPermission')} permission="bi.monthly_close.view" />;
  if (q.isPending) return <Skeleton label={t('closeTitle')} rows={6} />;
  // a close that does not exist, or is outside the person's projects (404), says so with the way back to the board
  if (q.error?.status === 404) return <><PageHeader id="mc-h" title={t('closeTitle')} /><div data-testid="bi-missing"><EmptyState title={t('missing')} message={t('missingBody')} action={<Link className="btn" to="/bi/monthly-close">{t('toBoard')}</Link>} /></div></>;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const c = q.data;
  const stepNames = Object.fromEntries(c.checklist.map((s) => [s.code, s.name]));
  const submit = async () => { setDone(null); if (await send.go(() => post(`/bi/monthly-closes/${c.id}/submit`, { rowVersion: c.rowVersion }))) setDone(t('done.submit', { no: c.docNo })); };
  const download = async (path, name, what) => { setFile(null); if (await dl.go(() => downloadReport(`/api/v1/bi/monthly-closes/${c.id}/${path}`, name).then(() => true))) setFile(t('downloaded', { what, name })); };
  const reasoned = (path, data) => {
    setDone(t(`done.${path}`, { no: c.docNo }));
    if (data?.data?.id && data.data.id !== Number(id)) navigateTo(`/bi/monthly-close?id=${data.data.id}`);
  };
  return <>
    <PageHeader id="mc-h" title={`${t('closeTitle')} · ${c.projectCode} · ${c.period}`} status={<StatusBadge status={c.status} label={c.statusLabel} variant="solid" />}
      subtitle={`${c.docNo} · v${c.versionNo} · ${c.lockState === 'LOCKED' ? t('lock.LOCKED', { time: dateTime(c.lockedAt) }) : t('lock.OPEN')}`}
      actions={<>
        {c.can.submit && <button type="button" className="btn btn-primary" data-testid="mc-submit" disabled={send.busy} aria-busy={send.busy || undefined} onClick={submit}>{send.busy ? t('saving') : t('act.submit')}</button>}
        {c.approval?.taskId && <Link to={`/approvals/task?id=${c.approval.taskId}`}>{t('approveTask')}</Link>}
        {c.can.print && <button type="button" className="btn" data-testid="mc-print" disabled={dl.busy} aria-busy={dl.busy || undefined} onClick={() => download('print?part=mis', `project-mis-${c.projectCode}-${c.period}.pdf`, t('tab.mis'))}>{t('print')}</button>}
      </>} />
    <p className="muted" data-testid="mc-scope">{t('closeScope', { project: c.project, month: c.period, passed: c.passed, steps: c.steps, status: c.statusLabel })}</p>
    <FormErrors error={send.error} labels={stepNames} testid="mc-submit-errors" action={send.error?.status === 409 ? <button type="button" className="btn" onClick={() => send.reload()} data-testid="mc-reload">{t('reload')}</button> : null} />
    <FormErrors error={dl.error} testid="mc-download-errors" />
    {done && <p role="status" data-testid="mc-done">{done}</p>}
    {file && <p role="status" data-testid="mc-downloaded">{file}</p>}
    <p className="muted" data-testid="mc-frozen">{c.frozen ? t('frozen', { time: dateTime(c.snapshotAt) }) : t('live')}</p>
    {c.can.submit && c.passed < c.steps && <p className="fin-note" role="note" data-testid="mc-open-steps">{t('openSteps', { n: c.steps - c.passed })}</p>}
    <div role="tablist" aria-label={t('closeTitle')} className="tabs" data-testid="mc-tabs">
      {CLOSE_TABS.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} aria-controls="mc-panel" className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)}>{t(`tab.${k}`)}</button>)}
    </div>
    <div id="mc-panel" role="tabpanel" aria-label={t(`tab.${tab}`)}>
      {tab === 'checklist' && <>
        <KpiRow><KpiTile testid="mc-steps-tile" label={t('tab.checklist')} kind="count" value={t('steps', { passed: c.passed, total: c.steps })} tone={c.passed === c.steps ? 'success' : 'warning'} /></KpiRow>
        <Scroll label={t('tab.checklist')}><table className="data-table" data-testid="mc-checklist">
          <thead><tr><th scope="col">{t('c.step')}</th><th scope="col">{t('c.state')}</th><th scope="col">{t('c.owner')}</th><th scope="col">{t('c.dependsOn')}</th><th scope="col">{t('c.detail')}</th></tr></thead>
          <tbody>{c.checklist.map((s) => <tr key={s.code} data-testid="mc-step" data-code={s.code} data-state={s.state}>
            <td data-label={t('c.step')}>{s.route ? <Link to={s.route}>{s.name}</Link> : s.name}</td>
            <td data-label={t('c.state')}><StatusBadge status={STATE_STATUS[s.state]} label={t(`state.${s.state}`)} size="sm" /></td>
            <td data-label={t('c.owner')}>{s.ownerRole}</td><td data-label={t('c.dependsOn')}>{s.dependsOn.join(', ') || '—'}</td><td data-label={t('c.detail')}>{s.detail}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row" colSpan={2}>{t('steps', { passed: c.passed, total: c.steps })}</th><td colSpan={3} /></tr></tfoot>
        </table></Scroll>
      </>}
      {tab === 'mis' && <Mis mis={c.mis} />}
      {tab === 'budget' && <>
        {c.can.export && <div className="actions-row"><button type="button" className="btn" data-testid="mc-export" disabled={dl.busy || !c.budgetMaster.rows.length} aria-busy={dl.busy || undefined} onClick={() => download('export?part=budget&format=xlsx', `budget-master-${c.projectCode}-${c.period}.xlsx`, t('tab.budget'))}>{dl.busy ? t('exporting') : t('export')}</button>
          {c.can.print && <button type="button" className="btn" data-testid="mc-print-budget" disabled={dl.busy || !c.budgetMaster.rows.length} aria-busy={dl.busy || undefined} onClick={() => download('print?part=budget', `budget-master-${c.projectCode}-${c.period}.pdf`, t('tab.budget'))}>{t('print')}</button>}</div>}
        <BudgetMaster bm={c.budgetMaster} />
      </>}
      {tab === 'history' && (hist.isPending ? <Skeleton label={t('tab.history')} /> : hist.error ? <ErrorState error={hist.error} onRetry={hist.refetch} /> : !hist.data.approvals.length ? <EmptyState compact title={t('h.none')} /> : <Scroll label={t('tab.history')}><table className="data-table">
        <thead><tr><th scope="col">{t('h.event')}</th><th scope="col">{t('h.actor')}</th><th scope="col">{t('h.at')}</th><th scope="col">{t('h.comment')}</th></tr></thead>
        <tbody>{hist.data.approvals.map((h, i) => <tr key={i}><td data-label={t('h.event')}>{h.event} {h.step_code ?? ''}</td><td data-label={t('h.actor')}>{h.actor}</td><td data-label={t('h.at')}>{dateTime(h.at)}</td><td data-label={t('h.comment')}>{h.comment ?? ''}</td></tr>)}</tbody>
      </table></Scroll>)}
    </div>
    {REASON.some((k) => c.can[k]) && <ReasonForm key={`${c.id}:${c.rowVersion}`} c={c} onDone={reasoned} />}
  </>;
}

export function MonthlyClose({ session }) {
  const t = useT('mc');
  const search = useSearch();
  const id = search.get('id');
  const period = search.get('period') ?? lastMonth();
  usePageTitle(id ? t('closeTitle') : t('title'));
  if (id) return <section aria-labelledby="mc-h" data-testid="bi-monthly-close" className="fin-page fin-masters bi-mc"><Close key={id} id={id} session={session} /></section>;
  // a month the server refuses (?period=2026-13 in the address) is said at the month field, which keeps what was given
  const bad = PERIOD.test(period) ? null : { form: t('v.periodSummary'), fields: { period: t('v.period') }, status: 400 };
  return <section aria-labelledby="mc-h" data-testid="bi-monthly-close-board" className="fin-page fin-masters bi-mc">
    <PageHeader id="mc-h" title={t('title')} />
    <div className="actions-row"><Field name="period" label={t('period')} error={bad}><input id="mc-period" name="period" type="month" value={period} onChange={(e) => e.target.value && navigateTo(`/bi/monthly-close?period=${e.target.value}`)} data-testid="mc-f-period" /></Field></div>
    {bad ? <FormErrors error={bad} labels={{ period: t('period') }} testid="mc-period-errors" action={<Link className="btn" to={`/bi/monthly-close?period=${lastMonth()}`}>{t('lastMonth')}</Link>} /> : <Board period={period} />}
  </section>;
}
