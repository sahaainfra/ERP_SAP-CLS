import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { DEPS, STATUS_TONE, TYPES, fetchPlanFile, fmtDate, pl } from './api.js';
import { checkActivity, checkBulk, checkLink, checkProgress } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Activities (part 13.01, FR-02, FR-04, FR-06, FR-07): the activities of a schedule grouped by WBS node, with the dates, floats and critical flag the server's CPM pass worked out (BR-01); filters for critical, delayed (negative float)
// and open work; a selection edited in bulk; links with their type and lag (a loop is refused with its path, BR-02); progress at a data date; and the approval of the schedule.
// P369: the schedule, the filter, the WBS node, the search, the page and its size in the address (a reload, a shared link and Back return to the same rows; the schedules list and Generate lead here);
// read in India time with Refresh; the grid a labelled table with the activity code as the row header, the phone reading the same table (no chart is needed to read the dates, floats and the critical
// flag); adding an activity, a predecessor, progress and a bulk edit checked before sending (a name of 2 to 200, whole days, a lag of -3650 to 3650, a percentage 0 to 100 with two decimals, a finish not
// before its start nor after the data date, at least one field) in a summary linked to the field with the values kept; removing a link and sending for approval asked first; withdrawing, cancelling and a
// new version ask why on the page (a dismissed browser prompt sent nothing and said nothing), the new version opened; print saying it is working and what went wrong (it failed silently); one action at a
// time; 44 px targets. The CPM dates, floats, the critical path, the calendar and its holidays, lags and a loop refused with its path stay the server's; no Primavera or MS Project exchange is claimed.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'row').map(([k, v]) => [k, t(`check.${v}`)])) });
const FILTERS = ['all', 'critical', 'delayed', 'open'];
const SIZES = [25, 50, 100];
const FIELD = { name: 'pa-add-name', type: 'pa-add-type', duration: 'pa-add-duration', wbsId: 'pa-add-wbs', predId: 'pa-pred-pick', succId: 'pa-pred-pick', lag: 'pa-pred-lag', dataDate: 'pa-prog-date', rows: 'pa-prog-date', set: 'pa-bulk-duration', calendarId: 'pa-bulk-calendar', responsible: 'pa-bulk-resp', ids: 'pa-bulk-duration' };
const lagOf = (p) => (p.lag ? (p.lag > 0 ? `+${p.lag}` : p.lag) : '');
function LinkEditor({ s, a, all, t, act, at, setAt }) {
  const [f, setF] = useState({ predId: '', type: 'FS', lag: '0' });
  const { error, busy } = act;
  const label = { predId: t('act.pred'), succId: t('act.pred'), type: t('act.linkType'), lag: t('act.lag') };
  const add = (e) => {
    e.preventDefault(); setAt('link');
    const bad = checkLink(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    act.run('link', () => pl.link(s.id, { predId: Number(f.predId), succId: a.id, type: f.type, lag: Number(f.lag || 0) }), t('act.linked'));
  };
  const unlink = (p) => { setAt('link'); if (act.ask(t('act.unlinkAsk', { pred: p.code, succ: a.code }))) act.run(`unlink-${p.id}`, () => pl.unlink(p.id), t('act.unlinked')); };
  return (
    <div className="mdm-panel" data-testid="pa-links">
      <p className="pl-chips"><strong>{a.code}</strong> · {t('act.preds')}: {a.predecessors.length === 0 ? '—' : a.predecessors.map((p) => <span key={p.id} className="chip" data-testid="pa-pred">{p.code} {p.type}{lagOf(p)}{s.can.edit && <button type="button" className="btn btn-link" disabled={Boolean(busy)} onClick={() => unlink(p)} aria-label={`${t('act.unlink')} ${p.code}`} data-testid="pa-unlink">×</button>}</span>)}</p>
      <p className="muted">{t('act.succs')}: {a.successors.map((x) => `${x.code} ${x.type}${lagOf(x)}`).join(', ') || '—'}</p>
      {s.can.edit && (
        <form className="pl-params" onSubmit={add} aria-label={`${t('act.addPred')}: ${a.code}`} noValidate>
          {at === 'link' && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'pa-pred-pick', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pa-error" />}
          <div className="form-grid">
            <Field label={t('act.pred')} name="predId"><select id="pa-pred-pick" value={f.predId} onChange={(e) => setF({ ...f, predId: e.target.value })} required data-testid="pa-pred-pick"><option value="">—</option>{all.filter((x) => x.id !== a.id).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
            <Field label={t('act.linkType')} name="type"><select id="pa-pred-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} data-testid="pa-pred-type">{DEPS.map((d) => <option key={d} value={d}>{t(`dep.${d}`)}</option>)}</select></Field>
            <Field label={t('act.lag')} name="lag"><input id="pa-pred-lag" type="number" inputMode="numeric" step="1" min="-3650" max="3650" value={f.lag} onChange={(e) => setF({ ...f, lag: e.target.value })} data-testid="pa-pred-lag" /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'link'} data-testid="pa-pred-add">{busy === 'link' ? t('cls.working') : t('act.addPred')}</button></div>
        </form>
      )}
    </div>
  );
}
export default function ActivitiesPage() {
  const t = useT('plan');
  const sp = useSearch();
  const [projectId, setProjectId] = useState(null); const [scheduleId, setSchedule0] = useState(Number(sp.get('scheduleId')) || null);
  const [filter, setFilter0] = useState(FILTERS.includes(sp.get('filter')) ? sp.get('filter') : 'all'); const [wbsId, setWbs0] = useState(sp.get('wbsId') ?? ''); const [q, setQ0] = useState(sp.get('q') ?? '');
  const [page, setPage0] = useState(Math.max(1, Number(sp.get('page')) || 1)); const [pageSize, setSize0] = useState(SIZES.includes(Number(sp.get('size'))) ? Number(sp.get('size')) : 100);
  const setScheduleId = (v) => { setSchedule0(v); writeParam('scheduleId', v ? String(v) : '', ''); };
  const setFilter = (v) => { setFilter0(v); writeParam('filter', v, 'all'); }; const setWbsId = (v) => { setWbs0(v); writeParam('wbsId', v, ''); };
  const setQ = (v) => { setQ0(v); writeParam('q', v, ''); }; const setPage = (v) => { setPage0(v); writeParam('page', String(v), '1'); }; const setPageSize = (v) => { setSize0(v); writeParam('size', String(v), '100'); };
  const [sel, setSel] = useState([]); const [bulk, setBulk] = useState(null); const [open, setOpen] = useState(null); const [adding, setAdding] = useState(null); const [prog, setProg] = useState(null); const [talk, setTalk] = useState(false);
  const act = useAct('plan'); const { error, note, busy } = act; const [at, setAt] = useState(null);
  const sq = useQuery({ queryKey: ['plan', 'schedule', scheduleId], queryFn: () => pl.schedule(scheduleId), enabled: Boolean(scheduleId), retry: false });
  const pid = projectId ?? sq.data?.projectId ?? null;
  const oq = useQuery({ queryKey: ['plan', 'options', pid], queryFn: () => pl.options(pid), enabled: Boolean(pid), retry: false });
  const qs = new URLSearchParams({ filter, page: String(page), pageSize: String(pageSize), ...(wbsId ? { wbsId } : {}), ...(q.trim() ? { q: q.trim() } : {}) }).toString();
  const aq = useQuery({ queryKey: ['plan', 'activities', scheduleId, qs], queryFn: () => pl.activities(scheduleId, qs), enabled: Boolean(scheduleId) && sq.isSuccess, retry: false, placeholderData: (x) => x });
  const all = useQuery({ queryKey: ['plan', 'activities-all', scheduleId], queryFn: () => pl.activities(scheduleId, 'pageSize=1000'), enabled: Boolean(scheduleId) && sq.isSuccess && Boolean(open || prog), retry: false });
  usePageTitle(sq.data ? `${sq.data.docNo} · ${t('act.title')}` : t('act.title'));
  if (sq.error?.status === 403 || aq.error?.status === 403) return <NoPermission what={t('act.title')} permission="plan.schedule.view" />;
  const s = sq.data; const d = aq.data; const can = s?.can ?? {};
  const toggle = (id) => setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const label = { name: t('f.name'), type: t('f.type'), duration: t('f.duration'), wbsId: t('f.wbs'), dataDate: t('f.dataDate'), rows: t('prog.title'), set: t('bulk.fields'), calendarId: t('f.calendar'), responsible: t('f.responsible'), ids: t('bulk.fields'), predId: t('act.pred'), succId: t('act.pred'), lag: t('act.lag') };
  const items = (first) => Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? first, label[k.split('.')[0]] ?? k, m]);
  const summary = (where, first, testid) => at === where && <FormSummary title={error?.form ?? ''} items={items(first)} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const saveAdd = async (e) => {
    e.preventDefault(); setAt('add');
    const bad = checkActivity(adding); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('add', () => pl.addActivity(s.id, { name: adding.name.trim(), type: adding.type, duration: adding.type === 'MILESTONE' ? 0 : Number(adding.duration || 0), wbsId: adding.wbsId ? Number(adding.wbsId) : null }), t('act.added'), 'add')) setAdding(null);
  };
  const saveProg = async (e) => {
    e.preventDefault(); setAt('prog');
    const bad = checkProgress(prog.dataDate, prog.rows);
    if (Object.keys(bad).length) { const m = mineOf(t, bad); if (bad.row) { const a = (all.data?.rows ?? []).find((x) => String(x.id) === String(bad.row)); if (a) m.fields.rows = `${a.code}: ${m.fields.rows}`; } act.setError(m); return; }
    const rows = Object.entries(prog.rows).map(([id, r]) => ({ activityId: Number(id), ...(r.actualStart !== undefined ? { actualStart: r.actualStart || null } : {}), ...(r.actualFinish !== undefined ? { actualFinish: r.actualFinish || null } : {}), ...(r.pct !== undefined && r.pct !== '' ? { pctComplete: Number(r.pct) } : {}), ...(r.rem !== undefined && r.rem !== '' ? { remainingDays: Number(r.rem) } : {}) }));
    if (await run('prog', () => pl.progress(s.id, { dataDate: prog.dataDate, rows }), t('prog.done'), 'prog')) setProg(null);
  };
  const saveBulk = async (e) => {
    e.preventDefault(); setAt('bulk');
    const bad = checkBulk(bulk); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const set = Object.fromEntries(Object.entries(bulk ?? {}).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, k === 'duration' || k === 'calendarId' ? Number(v) : v]));
    if (await run('bulk', () => pl.bulk(s.id, { ids: sel, set }), t('bulk.done', { n: sel.length }), 'bulk')) { setSel([]); setBulk(null); }
  };
  const asked = s && { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('act.newVersion'), null] }[act.asking];
  const askSend = async (reason) => {
    const x = await act.run(act.asking, () => pl.act(s.id, act.asking, { reason }), asked[1], act.setAskError);
    if (x && act.asking === 'amend' && x.id && x.id !== s.id) navigateTo(`/plan/activities?scheduleId=${x.id}`, { force: true });
    return Boolean(x);
  };
  const why = (k) => { setAt(null); act.reason(k); };
  const cols = can.edit ? 12 : 11;
  return (
    <section aria-labelledby="pa-h" data-testid="plan-activities" data-status={s?.status} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="pa-h" title={<>{s ? `${s.docNo} · ${s.name}` : t('act.title')} {s && <StatusBadge status={STATUS_TONE[s.status]} label={t(`st.${s.status}`)} />}</>} />
      <form className="mdm-panel no-print pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('f.schedule')}>
        <SchedulePicker projectId={pid} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); setSel([]); }} onSchedule={(v) => { setScheduleId(v); setSel([]); setPage(1); }} testId="pa" />
      </form>
      {!scheduleId && <p className="muted hr-links" data-testid="pa-choose">{t('act.choose')} <Link to="/plan/schedules">{t('sch.title')}</Link></p>}
      {scheduleId && sq.isPending && <Skeleton label={t('act.title')} rows={5} />}
      {sq.isError && sq.error?.status !== 403 && <ErrorState error={sq.error} onRetry={sq.refetch} />}
      {s && (
        <>
          <AsOf query={sq} t={t} testid="pa-asof" />
          <dl className="kv" data-testid="pa-figures">
            <div><dt>{t('f.version')}</dt><dd>{s.versionNo}</dd></div><div><dt>{t('f.start')}</dt><dd>{fmtDate(s.startDate)}</dd></div><div><dt>{t('f.finish')}</dt><dd data-testid="pa-finish">{fmtDate(s.finishDate)}</dd></div>
            <div><dt>{t('f.dataDate')}</dt><dd data-testid="pa-datadate">{fmtDate(s.dataDate)}</dd></div><div><dt>{t('f.activities')}</dt><dd>{s.activities}</dd></div><div><dt>{t('f.critical')}</dt><dd data-testid="pa-critical">{s.critical}</dd></div>
            <div><dt>{t('f.calendar')}</dt><dd>{s.calendar}</dd></div>
          </dl>
          {s.needsCalc && s.activities > 0 && <p className="mdm-banner" role="status" data-testid="pa-needscalc">{t('act.needsCalc')}</p>}
          {s.status === 'APPROVED' && <p className="muted" data-testid="pa-locked">{t('act.locked')}</p>}
          {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pa-error" />}
          {note && <p className="mdm-banner" role="status" data-testid="pa-note">{note}</p>}
          <div className="actions-row no-print">
            {can.calculate && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'calc'} onClick={() => run('calc', () => pl.calculate(s.id), t('act.calculated'))} data-testid="pa-calc">{w('calc', t('act.calculate'))}</button>}
            {can.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(adding)} onClick={() => { setAt('add'); act.setError(null); setAdding(adding ? null : { name: '', type: 'TASK', duration: '1', wbsId: '' }); }} data-testid="pa-add">{t('act.add')}</button>}
            {can.progress && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(prog)} onClick={() => { setAt('prog'); act.setError(null); setProg(prog ? null : { dataDate: s.dataDate ?? '', rows: {} }); }} data-testid="pa-progress">{t('prog.title')}</button>}
            {can.submit && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('act.sendAsk', { no: s.docNo, n: s.activities, finish: fmtDate(s.finishDate) }))) run('submit', () => pl.act(s.id, 'submit'), t('act.sent')); }} data-testid="pa-submit">{w('submit', t('act.submit'))}</button>}
            {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="pa-withdraw">{t('act.withdraw')}</button>}
            {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="pa-cancel">{t('act.cancel')}</button>}
            {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('amend')} data-testid="pa-amend">{t('act.newVersion')}</button>}
            {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchPlanFile(`/schedules/${s.id}/print`, { open: true, name: `${s.docNo}.html`, t }), null)} data-testid="pa-print">{w('print', t('act.print'))}</button>}
            <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="pa-discuss">{t('act.discussion')}</button>
            <span className="hr-links" data-testid="pa-links-row">
              {can.edit && <><Link to={`/plan/generate?scheduleId=${s.id}`} data-testid="pa-generate">{t('gen.title')}</Link> · </>}
              <Link to={`/plan/critical?scheduleId=${s.id}`} data-testid="pa-report">{t('crit.title')}</Link>
              {s.workflowInstanceId && <> · <Link to={`/workflow/instance?id=${s.workflowInstanceId}`}>{t('act.approval')}</Link></>}
            </span>
          </div>
          {asked && <ReasonPanel title={`${asked[0]}: ${s.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
            onSend={askSend} onClose={act.stop} testid="pa-reason" />}
          {talk && <div className="mdm-panel" data-testid="pa-discussion"><DiscussionTab entity="plan_schedule" id={s.id} /></div>}
          {adding && (
            <form className="mdm-panel pl-params" onSubmit={saveAdd} data-testid="pa-add-form" aria-label={t('act.add')} noValidate>
              {summary('add', 'pa-add-name', 'pa-add-error')}
              <div className="form-grid">
                <Field label={t('f.name')} name="name"><input id="pa-add-name" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} required maxLength={200} data-testid="pa-add-name" /></Field>
                <Field label={t('f.type')} name="type"><select id="pa-add-type" value={adding.type} onChange={(e) => setAdding({ ...adding, type: e.target.value })} data-testid="pa-add-type">{TYPES.map((x) => <option key={x} value={x}>{t(`type.${x}`)}</option>)}</select></Field>
                <Field label={t('f.duration')} name="duration"><input id="pa-add-duration" type="number" inputMode="numeric" min="0" max="36500" step="1" value={adding.type === 'MILESTONE' ? '0' : adding.duration} disabled={adding.type === 'MILESTONE'} onChange={(e) => setAdding({ ...adding, duration: e.target.value })} data-testid="pa-add-duration" /></Field>
                <Field label={t('f.wbs')} name="wbsId"><select id="pa-add-wbs" value={adding.wbsId} onChange={(e) => setAdding({ ...adding, wbsId: e.target.value })} data-testid="pa-add-wbs"><option value="">—</option>{(oq.data?.wbs ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
              </div>
              <div className="actions"><button type="button" className="btn" onClick={() => { setAdding(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'add'} data-testid="pa-add-save">{w('add', t('act.save'))}</button></div>
            </form>
          )}
          {prog && (
            <form className="mdm-panel pl-params" onSubmit={saveProg} data-testid="pa-prog-form" aria-label={t('prog.title')} noValidate>
              <h2>{t('prog.title')}</h2>
              {summary('prog', 'pa-prog-date', 'pa-prog-error')}
              <Field label={t('f.dataDate')} name="dataDate"><input id="pa-prog-date" type="date" value={prog.dataDate} onChange={(e) => setProg({ ...prog, dataDate: e.target.value })} required data-testid="pa-prog-date" /></Field>
              <div className="table-scroll" role="region" aria-label={t('prog.title')} tabIndex={0}><table className="data-table" data-testid="pa-prog-table"><caption className="sr-only">{t('prog.title')}</caption><thead><tr><th scope="col">{t('f.activity')}</th><th scope="col">{t('prog.actualStart')}</th><th scope="col">{t('prog.actualFinish')}</th><th scope="col" className="num">{t('prog.pct')}</th><th scope="col" className="num">{t('prog.remaining')}</th></tr></thead>
                <tbody>{(all.data?.rows ?? []).filter((a) => ['TASK', 'MILESTONE'].includes(a.type) && !a.actualFinish).slice(0, 200).map((a) => { const r = prog.rows[a.id] ?? {}; const set = (k, v) => setProg({ ...prog, rows: { ...prog.rows, [a.id]: { ...r, [k]: v } } }); return (
                  <tr key={a.id} data-testid="pa-prog-row"><th scope="row">{a.code} {a.name}</th><td><input type="date" value={r.actualStart ?? a.actualStart ?? ''} onChange={(e) => set('actualStart', e.target.value)} aria-label={`${t('prog.actualStart')} ${a.code}`} data-testid="pa-prog-start" /></td><td><input type="date" value={r.actualFinish ?? ''} onChange={(e) => set('actualFinish', e.target.value)} aria-label={`${t('prog.actualFinish')} ${a.code}`} data-testid="pa-prog-finish" /></td>
                    <td className="num"><input type="number" inputMode="decimal" min="0" max="100" step="0.01" value={r.pct ?? (a.actualStart ? a.pctComplete : '')} onChange={(e) => set('pct', e.target.value)} aria-label={`${t('prog.pct')} ${a.code}`} className="pl-num" data-testid="pa-prog-pct" /></td><td className="num"><input type="number" inputMode="numeric" min="0" step="1" value={r.rem ?? ''} placeholder={a.remainingDays ?? ''} onChange={(e) => set('rem', e.target.value)} aria-label={`${t('prog.remaining')} ${a.code}`} className="pl-num" data-testid="pa-prog-rem" /></td></tr>); })}</tbody></table></div>
              <p className="muted">{t('prog.help')}</p>
              <div className="actions"><button type="button" className="btn" onClick={() => { setProg(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'prog'} data-testid="pa-prog-save">{w('prog', t('prog.save'))}</button></div>
            </form>
          )}
          <form className="mdm-panel no-print pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('act.filters')}>
            <div className="form-grid">
              <Field label={t('act.show')} name="filter"><select id="pa-filter" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} data-testid="pa-filter">{FILTERS.map((x) => <option key={x} value={x}>{t(`flt.${x}`)}{d?.counts && x !== 'all' ? ` (${d.counts[x] ?? 0})` : ''}</option>)}</select></Field>
              <Field label={t('f.wbs')} name="wbsId"><select id="pa-wbs" value={wbsId} onChange={(e) => { setWbsId(e.target.value); setPage(1); }} data-testid="pa-wbs"><option value="">{t('act.allWbs')}</option>{(oq.data?.wbs ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
              <Field label={t('act.search')} name="q"><input id="pa-q" type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} data-testid="pa-q" /></Field>
              <Field label={t('act.perPage')} name="pageSize"><select id="pa-pagesize" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} data-testid="pa-pagesize">{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
            </div>
          </form>
          {can.edit && sel.length > 0 && (
            <form className="mdm-panel pl-params" onSubmit={saveBulk} data-testid="pa-bulk" aria-label={t('bulk.title', { n: sel.length })} noValidate>
              <h2>{t('bulk.title', { n: sel.length })}</h2>
              {summary('bulk', 'pa-bulk-duration', 'pa-bulk-error')}
              <div className="form-grid">
                <Field label={t('f.duration')} name="bduration"><input id="pa-bulk-duration" type="number" inputMode="numeric" min="0" max="36500" step="1" value={bulk?.duration ?? ''} onChange={(e) => setBulk({ ...bulk, duration: e.target.value })} data-testid="pa-bulk-duration" /></Field>
                <Field label={t('f.calendar')} name="bcalendar"><select id="pa-bulk-calendar" value={bulk?.calendarId ?? ''} onChange={(e) => setBulk({ ...bulk, calendarId: e.target.value })} data-testid="pa-bulk-calendar"><option value="">—</option>{(oq.data?.calendars ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></Field>
                <Field label={t('f.responsible')} name="bresp"><input id="pa-bulk-resp" value={bulk?.responsible ?? ''} onChange={(e) => setBulk({ ...bulk, responsible: e.target.value })} maxLength={60} data-testid="pa-bulk-resp" /></Field>
              </div>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'bulk'} data-testid="pa-bulk-apply">{w('bulk', t('bulk.apply'))}</button><button type="button" className="btn" onClick={() => { setSel([]); act.setError(null); }}>{t('bulk.clear')}</button></div>
            </form>
          )}
          {aq.isPending ? <Skeleton label={t('act.title')} rows={6} /> : aq.isError ? <ErrorState error={aq.error} onRetry={aq.refetch} /> : d.rows.length === 0 ? (
            <div className="mdm-panel" data-testid="pa-empty"><p>{filter === 'all' && !q && !wbsId ? t('act.empty') : t('act.noneMatch')}</p>{can.edit && filter === 'all' && <span className="hr-links"><Link to={`/plan/generate?scheduleId=${s.id}`}>{t('gen.title')}</Link></span>}</div>
          ) : (
            <>
              <div className="table-scroll" role="region" aria-label={t('act.title')} tabIndex={0}><table className="data-table pl-grid" data-testid="pa-grid"><caption className="sr-only">{t('act.title')}</caption>
                <thead><tr>{can.edit && <th scope="col"><input type="checkbox" aria-label={t('bulk.all')} checked={d.rows.every((r) => sel.includes(r.id))} onChange={(e) => setSel(e.target.checked ? [...new Set([...sel, ...d.rows.map((r) => r.id)])] : sel.filter((x) => !d.rows.some((r) => r.id === x)))} data-testid="pa-select-all" /></th>}<th scope="col">{t('f.code')}</th><th scope="col">{t('f.activity')}</th><th scope="col" className="num">{t('f.dur')}</th><th scope="col">{t('f.es')}</th><th scope="col">{t('f.ef')}</th><th scope="col">{t('f.ls')}</th><th scope="col">{t('f.lf')}</th><th scope="col" className="num">{t('f.tf')}</th><th scope="col" className="num">{t('f.ff')}</th><th scope="col" className="num">%</th><th scope="col">{t('act.preds')}</th></tr></thead>
                <tbody>{d.rows.map((a, i) => (
                  <Fragment key={a.id}>
                    {(i === 0 || d.rows[i - 1].wbsCode !== a.wbsCode) && <tr className="group-row" data-testid="pa-group"><th colSpan={cols} scope="colgroup">{a.wbs ?? t('act.noWbs')}</th></tr>}
                    <tr data-testid="pa-row" data-code={a.code} data-critical={a.critical ? '1' : '0'}>
                      {can.edit && <td><input type="checkbox" checked={sel.includes(a.id)} onChange={() => toggle(a.id)} aria-label={`${t('bulk.pick')} ${a.code}`} data-testid="pa-select" /></td>}
                      <th scope="row"><button type="button" className="btn btn-link" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id} aria-label={t('act.openLinks', { code: a.code })} data-testid="pa-open">{a.code}</button></th>
                      <td>{a.name}{a.type !== 'TASK' ? <span className="muted"> · {t(`type.${a.type}`)}</span> : null}{a.critical ? <span className="field-error"> · {t('f.critical')}</span> : null}</td>
                      <td className="num">{a.duration}</td><td>{fmtDate(a.es)}</td><td>{fmtDate(a.ef)}</td><td>{fmtDate(a.ls)}</td><td>{fmtDate(a.lf)}</td>
                      <td className={`num${a.totalFloat != null && a.totalFloat < 0 ? ' field-error' : ''}`}>{a.totalFloat ?? '—'}</td><td className="num">{a.freeFloat ?? '—'}</td><td className="num">{a.pctComplete}</td>
                      <td>{a.predecessors.map((p) => `${p.code}${p.type !== 'FS' ? p.type : ''}${lagOf(p)}`).join(', ')}</td>
                    </tr>
                    {open === a.id && <tr><td colSpan={cols}><LinkEditor s={s} a={a} all={all.data?.rows ?? d.rows} t={t} act={act} at={at} setAt={setAt} /></td></tr>}
                  </Fragment>))}</tbody></table></div>
              <nav className="pl-pager" aria-label={t('act.pages')}><span data-testid="pa-total">{t('act.total', { n: d.total })}</span><button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)} data-testid="pa-prev">{t('act.prev')}</button><span data-testid="pa-page">{t('act.pageOf', { p: page, n: Math.max(1, Math.ceil(d.total / pageSize)) })}</span><button type="button" className="btn" disabled={page * pageSize >= d.total} onClick={() => setPage(page + 1)} data-testid="pa-next">{t('act.next')}</button></nav>
            </>
          )}
        </>
      )}
    </section>
  );
}
