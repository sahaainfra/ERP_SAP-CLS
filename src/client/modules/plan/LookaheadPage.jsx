import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { CONSTRAINT_TYPES, fmtDate, pl } from './api.js';
import { checkConstraint } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Look-ahead Board (part 13.04, FR-01, FR-03): the activities of the next weeks, a column for each week, each card with its open constraints and whether it is ready. A card is moved to another week by
// dragging it (or with its "Move to week" choice): the move is the Gantt edit of 13.02, tried on the server first (the changed dates and the conflicts are shown) and undone from the same bar.
// Ready cards are ticked and taken into a weekly plan.
// P378: the schedule and the filters (weeks, site, front, search, only blocked) in the address (a reload, a shared link and Back give the same board); read in India time with Refresh; the board's
// weeks side by side on a wide screen and one under the other on a phone (the weeks were cut off at 360 px), each a labelled section; finding constraints and saving the look-ahead asked first, with
// what they do; a constraint added from a card checked before sending (a description of 3 to 500, an owner up to 60 who is a person of the company, a due date) in a summary linked to the field with
// the values kept; the weekly plan of the ticked cards a link; one action at a time with a working label; the cards' look in tokens; 44 px targets. Readiness, the constraints found by the system, the
// move as a Gantt edit tried on the server first and its undo stay the server's.
const WEEKS = [2, 3, 4, 6, 8, 12];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const CON_FIELD = { type: 'la-ctype', owner: 'la-cowner', dueDate: 'la-cdue', description: 'la-cdesc', activityId: 'la-cdesc' };

function Card({ t, a, canMove, columns, picked, onPick, onMove, onAdd, canAdd, onDrag }) {
  return (
    <li className={`la-card pl-card${a.ready ? '' : ' la-blocked pl-card-blocked'}`} draggable={canMove} onDragStart={(e) => { onDrag(a.id); e.dataTransfer.setData('text/plain', String(a.id)); e.dataTransfer.effectAllowed = 'move'; }} data-testid="la-card" data-code={a.code} data-ready={a.ready ? '1' : '0'}>
      <div className="pl-card-head">
        {a.ready && <input type="checkbox" checked={picked} onChange={() => onPick(a.id)} aria-label={t('la.pick', { c: a.code })} data-testid="la-pick" />}
        <strong>{a.code}</strong> <span>{a.name}</span>
      </div>
      <div className="muted small">{fmtDate(a.es)} – {fmtDate(a.ef)} · {t('f.dur')} {a.duration}{a.totalFloat != null ? ` · TF ${a.totalFloat}` : ''}{a.critical ? ` · ${t('f.critical')}` : ''}{a.location ? ` · ${a.location}` : ''}{a.started ? ` · ${Math.round(a.pctComplete)} %` : ''}</div>
      <div data-testid="la-status" className="pl-card-status">
        {a.ready ? <span className="pl-ok">✓ {t('la.ready')}</span> : <span className="pl-bad">⚠ {t('la.blocked', { n: a.constraints.length })}</span>}
      </div>
      {a.constraints.length > 0 && <ul className="pl-card-list small">{a.constraints.map((c) => <li key={c.id} data-testid="la-constraint"><strong>{t(`ct.${c.type}`)}</strong>{c.overdue ? ` · ${t('la.overdue')}` : ''}: {c.description}{c.owner ? ` · ${c.owner}` : ''}{c.dueDate ? ` · ${fmtDate(c.dueDate)}` : ''}</li>)}</ul>}
      <div className="no-print pl-card-actions">
        {canMove && <label className="sr-only" htmlFor={`mv-${a.id}`}>{t('la.moveTo')}</label>}
        {canMove && <select id={`mv-${a.id}`} aria-label={`${t('la.moveTo')} ${a.code}`} value="" onChange={(e) => e.target.value && onMove(a, e.target.value)} data-testid="la-move"><option value="">{t('la.moveTo')}</option>{columns.filter((c) => c.weekStart !== a.week).map((c) => <option key={c.weekStart} value={c.weekStart}>{fmtDate(c.weekStart)}</option>)}</select>}
        {canAdd && <button type="button" className="btn" onClick={() => onAdd(a)} aria-label={`${t('la.addConstraint')} ${a.code}`} data-testid="la-add-constraint">{t('la.addConstraint')}</button>}
      </div>
    </li>
  );
}

export default function LookaheadPage() {
  const t = useT('plan');
  usePageTitle(t('la.title'));
  const sp = useSearch();
  const [projectId, setProjectId] = useState(null); const [scheduleId, setSchedule0] = useState(Number(sp.get('scheduleId')) || null);
  const [weeks, setWeeks0] = useState(WEEKS.includes(Number(sp.get('weeks'))) ? Number(sp.get('weeks')) : 6); const [siteId, setSite0] = useState(sp.get('siteId') ?? ''); const [locationId, setLocation0] = useState(sp.get('locationId') ?? ''); const [onlyBlocked, setOnly0] = useState(sp.get('onlyBlocked') === 'true'); const [q, setQ0] = useState(sp.get('q') ?? '');
  const setScheduleId = (v) => { setSchedule0(v); writeParam('scheduleId', v ? String(v) : '', ''); };
  const setWeeks = (v) => { setWeeks0(v); writeParam('weeks', String(v), '6'); }; const setSiteId = (v) => { setSite0(v); writeParam('siteId', v, ''); }; const setLocationId = (v) => { setLocation0(v); writeParam('locationId', v, ''); };
  const setOnlyBlocked = (v) => { setOnly0(v); writeParam('onlyBlocked', v ? 'true' : '', ''); }; const setQ = (v) => { setQ0(v); writeParam('q', v, ''); };
  const [picked, setPicked] = useState([]); const [move, setMove] = useState(null); const [adding, setAdding] = useState(null); const [lastEdit, setLastEdit] = useState(false);
  const act = useAct('plan'); const { error, note, busy } = act; const [at, setAt] = useState(null);
  const dragged = useRef(null); // the card being dragged: some browsers do not hand the drag data to the drop target
  const sq = useQuery({ queryKey: ['plan', 'schedule', scheduleId], queryFn: () => pl.schedule(scheduleId), enabled: Boolean(scheduleId), retry: false });
  const pid = projectId ?? sq.data?.projectId ?? null;
  const oq = useQuery({ queryKey: ['plan', 'la-options', pid], queryFn: () => pl.lookaheadOptions(pid), enabled: Boolean(pid), retry: false });
  const qs = new URLSearchParams({ weeks: String(weeks), ...(siteId ? { siteId } : {}), ...(locationId ? { locationId } : {}), ...(onlyBlocked ? { onlyBlocked: 'true' } : {}), ...(q.trim() ? { q: q.trim() } : {}) }).toString();
  const bq = useQuery({ queryKey: ['plan', 'lookahead', scheduleId, qs], queryFn: () => pl.lookahead(scheduleId, qs), enabled: Boolean(scheduleId), retry: false, placeholderData: (x) => x });
  if (bq.error?.status === 403 || oq.error?.status === 403) return <NoPermission what={t('la.title')} permission="plan.lookahead.view" />;
  const d = bq.data; const can = d?.can ?? {};
  const run = async (key, fn, done, where = null) => { setAt(where); const x = await act.run(key, fn, null); if (x && done) act.setNote(typeof done === 'function' ? done(x) : done); return x; };
  const tryMove = async (a, weekStart) => { const check = await run('check', () => pl.ganttCheck(scheduleId, { op: 'MOVE', activityId: a.id, start: weekStart }), null); if (check && check !== true) setMove({ a, weekStart, check }); };
  const doMove = async () => { const ok = await run('move', () => pl.ganttEdit(scheduleId, { op: 'MOVE', activityId: move.a.id, start: move.weekStart, confirm: move.check.conflicts.length > 0 }), t('la.moved', { c: move.a.code })); if (ok) { setMove(null); setLastEdit(true); } };
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const conLabel = { type: t('f.type'), owner: t('con.owner'), dueDate: t('con.due'), description: t('con.description'), activityId: t('f.activity') };
  const saveConstraint = async (e) => {
    e.preventDefault(); setAt('con');
    const bad = checkConstraint({ ...adding, activityId: adding.a.id }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('con', () => pl.createConstraint({ activityId: adding.a.id, type: adding.type, description: adding.description.trim(), owner: adding.owner.trim() || null, dueDate: adding.dueDate || null }), t('la.constraintAdded'), 'con')) setAdding(null);
  };
  const planHref = d ? `/plan/weekly?scheduleId=${scheduleId}&week=${d.from}&add=${picked.join(',')}${siteId ? `&siteId=${siteId}` : ''}` : '';
  const cols = d?.columns ?? []; const toggle = (id) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const onDrop = (e, weekStart) => { e.preventDefault(); const a = d.activities.find((x) => x.id === (Number(e.dataTransfer.getData('text/plain')) || dragged.current)); dragged.current = null; if (a && a.week !== weekStart && can.move) tryMove(a, weekStart); };
  return (
    <section aria-labelledby="la-h" data-testid="plan-lookahead" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="la-h" title={t('la.title')} subtitle={t('la.intro')} />
      <form className="mdm-panel no-print pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('act.filters')}>
        <SchedulePicker projectId={pid} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); setPicked([]); }} onSchedule={(v) => { setScheduleId(v); setPicked([]); }} testId="la" />
        {oq.data && !scheduleId && oq.data.scheduleId && <p><button type="button" className="btn" onClick={() => setScheduleId(oq.data.scheduleId)} data-testid="la-use-current">{t('la.useCurrent', { s: oq.data.schedule.docNo })}</button></p>}
        <div className="form-grid">
          <Field label={t('la.weeks')} name="weeks"><select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} id="la-weeks" data-testid="la-weeks">{WEEKS.map((n) => <option key={n} value={n}>{t('la.nWeeks', { n })}</option>)}</select></Field>
          <Field label={t('la.site')} name="siteId"><select value={siteId} onChange={(e) => setSiteId(e.target.value)} id="la-site" data-testid="la-site"><option value="">{t('la.allSites')}</option>{(oq.data?.sites ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
          <Field label={t('la.front')} name="locationId"><select value={locationId} onChange={(e) => setLocationId(e.target.value)} id="la-front" data-testid="la-front"><option value="">{t('la.allFronts')}</option>{(oq.data?.locations ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
          <Field label={t('act.search')} name="q"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} id="la-search" data-testid="la-search" /></Field>
          <label className="pl-check"><input type="checkbox" checked={onlyBlocked} onChange={(e) => setOnlyBlocked(e.target.checked)} data-testid="la-only-blocked" /> {t('la.onlyBlocked')}</label>
        </div>
        {d && (
          <div className="actions">
            {can.detect && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'detect'} onClick={() => { if (act.ask(t('la.detectAsk', { s: d.schedule.docNo }))) run('detect', () => pl.detect(scheduleId), (x) => t('la.detected', { r: x.raised, c: x.cleared })); }} data-testid="la-detect">{w('detect', t('la.detect'))}</button>}
            {can.save && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={() => { if (act.ask(t('la.saveAsk', { a: fmtDate(d.from), b: fmtDate(d.to), n: d.summary.activities }))) run('save', () => pl.saveLookahead(scheduleId, { weeks, siteId: siteId ? Number(siteId) : null, locationId: locationId ? Number(locationId) : null, from: d.from }), t('la.saved')); }} data-testid="la-save">{w('save', t('la.save'))}</button>}
            {can.plan && (picked.length === 0 ? <button type="button" className="btn btn-primary" onClick={() => act.setNote(t('la.pickFirst'))} data-testid="la-plan">{t('la.plan', { n: 0 })}</button> : <Link to={planHref} className="btn btn-primary" data-testid="la-plan">{t('la.plan', { n: picked.length })}</Link>)}
            {lastEdit && can.move && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'undo'} onClick={() => run('undo', () => pl.ganttUndo(scheduleId), t('la.undone')).then((x) => x && setLastEdit(false))} data-testid="la-undo">{w('undo', t('g.undo'))}</button>}
            <span className="hr-links"><Link to={`/plan/constraints?scheduleId=${scheduleId}`} data-testid="la-constraints">{t('con.title')}</Link></span>
          </div>
        )}
      </form>
      {!scheduleId && <p className="muted hr-links" data-testid="la-choose">{t('la.choose')} <Link to="/plan/schedules">{t('sch.title')}</Link></p>}
      {scheduleId && bq.isPending && <Skeleton label={t('la.title')} rows={5} />}
      {bq.isError && bq.error?.status !== 403 && <ErrorState error={bq.error} onRetry={bq.refetch} />}
      {at !== 'con' && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="la-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="la-note">{note}</p>}
      {move && (
        <div className="mdm-panel" role="region" aria-label={t('la.moveCheck')} data-testid="la-move-panel">
          <h2>{t('la.moveTitle', { c: move.a.code, d: fmtDate(move.weekStart) })}</h2>
          {move.check.conflicts.map((c, i) => <p key={i} className="field-error" role="alert" data-testid="la-conflict">{c.message}</p>)}
          {move.check.warnings.map((c, i) => <p key={i} className="muted">{c.message}</p>)}
          <p>{t('la.moveFinish', { a: fmtDate(move.check.finishBefore), b: fmtDate(move.check.finishAfter) })}</p>
          {move.check.changed.length > 0 && <ul>{move.check.changed.slice(0, 8).map((x) => <li key={x.code}>{x.code}: {fmtDate(x.es)} – {fmtDate(x.ef)}</li>)}</ul>}
          <div className="actions"><button type="button" className="btn" onClick={() => setMove(null)} data-testid="la-move-cancel">{t('act.cancel')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'move'} onClick={doMove} data-testid="la-move-apply">{w('move', move.check.conflicts.length ? t('la.moveAnyway') : t('la.moveApply'))}</button></div>
        </div>
      )}
      {adding && (
        <form className="mdm-panel pl-params" onSubmit={saveConstraint} data-testid="la-constraint-form" aria-label={t('la.addFor', { c: adding.a.code })} noValidate>
          <h2>{t('la.addFor', { c: adding.a.code })}</h2>
          {at === 'con' && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [CON_FIELD[k] ?? 'la-cdesc', conLabel[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="la-cerror" />}
          <div className="form-grid">
            <Field label={t('f.type')} name="type"><select id="la-ctype" value={adding.type} onChange={(e) => setAdding({ ...adding, type: e.target.value })} data-testid="la-ctype">{CONSTRAINT_TYPES.map((k) => <option key={k} value={k}>{t(`ct.${k}`)}</option>)}</select></Field>
            <Field label={t('con.owner')} name="owner" hint={t('con.ownerHint')}><input id="la-cowner" autoComplete="off" value={adding.owner} onChange={(e) => setAdding({ ...adding, owner: e.target.value })} maxLength={60} data-testid="la-cowner" /></Field>
            <Field label={t('con.due')} name="dueDate"><input id="la-cdue" type="date" value={adding.dueDate} onChange={(e) => setAdding({ ...adding, dueDate: e.target.value })} data-testid="la-cdue" /></Field>
          </div>
          <Field label={t('con.description')} name="description"><textarea id="la-cdesc" rows={2} value={adding.description} onChange={(e) => setAdding({ ...adding, description: e.target.value })} required maxLength={500} data-testid="la-cdesc" /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => { setAdding(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'con'} data-testid="la-csave">{w('con', t('act.save'))}</button></div>
        </form>
      )}
      {d && (
        <>
          <AsOf query={bq} t={t} testid="la-asof" />
          {d.schedule.needsCalc && <p className="mdm-banner" role="status">{t('act.needsCalc')}</p>}
          <dl className="kv" data-testid="la-summary">
            <div><dt>{t('f.schedule')}</dt><dd>{d.schedule.docNo} v{d.schedule.versionNo}</dd></div><div><dt>{t('la.window')}</dt><dd>{fmtDate(d.from)} – {fmtDate(d.to)}</dd></div><div><dt>{t('f.activities')}</dt><dd data-testid="la-n">{d.summary.activities}</dd></div>
            <div><dt>{t('la.ready')}</dt><dd data-testid="la-n-ready">{d.summary.ready}{d.summary.readyPct != null ? ` (${d.summary.readyPct} %)` : ''}</dd></div><div><dt>{t('la.blockedLabel')}</dt><dd data-testid="la-n-blocked">{d.summary.blocked}</dd></div><div><dt>{t('la.openConstraints')}</dt><dd>{d.summary.constraints}{d.summary.overdue ? ` · ${t('la.nOverdue', { n: d.summary.overdue })}` : ''}</dd></div>
          </dl>
          <p className="muted"><span aria-hidden="true">✓</span> {t('la.ready')} · <span aria-hidden="true">⚠</span> {t('la.blockedLabel')} · {can.move ? t('la.dragHint') : t('la.readOnly')}</p>
          {d.activities.length === 0 && <p className="muted" data-testid="la-empty">{t('la.empty')}</p>}
          <div className="table-scroll pl-board-scroll" role="region" aria-label={t('la.board')} tabIndex={0}><div className="pl-board" data-testid="la-board">
            {cols.map((c) => (
              <section key={c.weekStart} aria-label={t('la.weekOf', { d: fmtDate(c.weekStart) })} onDragOver={(e) => can.move && e.preventDefault()} onDrop={(e) => onDrop(e, c.weekStart)} data-testid="la-col" data-week={c.weekStart} className="pl-board-col">
                <h2 className="pl-board-h">{fmtDate(c.weekStart)} <span className="muted">· {t('la.colLine', { n: c.activities, r: c.ready, b: c.blocked })}</span></h2>
                <ul className="pl-board-list">{d.activities.filter((a) => a.week === c.weekStart).map((a) => <Card key={a.id} t={t} a={a} canMove={can.move} columns={cols} picked={picked.includes(a.id)} onPick={toggle} onMove={tryMove} onAdd={(x) => setAdding({ a: x, type: 'ACCESS', description: '', owner: '', dueDate: '' })} canAdd={can.addConstraint} onDrag={(id) => { dragged.current = id; }} />)}</ul>
              </section>
            ))}
          </div></div>
        </>
      )}
    </section>
  );
}
