import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { VARIANCE_CODES, WEEKLY_TONE, fetchPlanFile, fmtDate, mondayOf, pl } from './api.js';
import { checkRecord, checkWeekly, checkWindow } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab, whenIST, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';

// Weekly Work Plan (part 13.04, FR-04, FR-05, BR-01): the commitments of a week by activity and crew, sent to the construction manager and the project manager, then what was done and why not, and PPC.
// The page is the list, one plan (draft, approval, record, daily breakdown) and the report of PPC by week with the reasons for what was not done.
// P380: the tab, the list's filters, sort and page, the open plan and the report's project and dates in the address (a reload, a shared link and Back return to the same view), with named phone cards;
// one plan read in India time with Refresh and its history in India time; a new plan, an edit and a record checked before sending (the schedule, a Monday, at least one activity each with a quantity above
// zero to three decimals, a note up to 1000, completed quantities to three decimals) in a summary linked to the row with the values kept; sending, closing, deleting and saving the record asked first;
// withdrawing, cancelling and a revision ask why on the page (a dismissed browser prompt sent nothing and said nothing); print and the PPC files saying they are working and what went wrong; one action
// at a time; tables with row headers in labelled regions; 44 px targets. The approval (construction manager, then project manager), PPC, its reasons and the daily breakdown stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'row').map(([k, v]) => [k, t(`check.${v}`)])) });
const todayIso = () => todayIst();
const num = (v) => (v === '' || v == null ? 0 : Number(v));
const fmtN = (n) => Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });

function NewPlan({ t, initial, onDone, onClose }) {
  const [projectId, setProjectId] = useState(null); const [scheduleId, setScheduleId] = useState(initial.scheduleId); const [week, setWeek] = useState(initial.week ? mondayOf(initial.week) : mondayOf(todayIso())); const [siteId, setSiteId] = useState(initial.siteId ?? '');
  const [rows, setRows] = useState([]); const act = useAct('plan'); const { error, busy } = act; const [note, setNote] = useState('');
  const sq = useQuery({ queryKey: ['plan', 'schedule', scheduleId], queryFn: () => pl.schedule(scheduleId), enabled: Boolean(scheduleId), retry: false });
  const pid = projectId ?? sq.data?.projectId ?? null;
  const oq = useQuery({ queryKey: ['plan', 'la-options', pid], queryFn: () => pl.lookaheadOptions(pid), enabled: Boolean(pid), retry: false });
  const bq = useQuery({ queryKey: ['plan', 'lookahead', scheduleId, `week-${week}`], queryFn: () => pl.lookahead(scheduleId, `weeks=1&from=${week}`), enabled: Boolean(scheduleId) && week === mondayOf(week), retry: false });
  useEffect(() => { if (bq.data && initial.add?.length && rows.length === 0) setRows(bq.data.activities.filter((a) => initial.add.includes(a.id)).map((a) => ({ activityId: a.id, code: a.code, name: a.name, crewId: '', qty: '', uom: '' }))); }, [bq.data]);
  const set = (i, p) => setRows((x) => x.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const crews = (oq.data?.crews ?? []).filter((c) => !siteId || c.siteId === Number(siteId));
  const label = { scheduleId: t('f.schedule'), projectId: t('f.project'), weekStart: t('wp.weekFrom'), siteId: t('la.site'), note: t('wp.note'), items: t('wp.commitments') };
  const save = async (e) => {
    e.preventDefault();
    const bad = checkWeekly({ scheduleId, weekStart: week, note, items: rows.map((r) => ({ activityId: r.activityId, committedQty: r.qty })) });
    if (!bad.weekStart && week !== mondayOf(week)) bad.weekStart = 'monday';
    if (Object.keys(bad).length) { const m = mineOf(t, bad); if (bad.row) m.fields.items = `${rows[Number(bad.row)].code}: ${m.fields.items}`; act.setError({ ...m, row: bad.row }); return; }
    const p = await act.run('create', () => pl.createWeekly({ scheduleId, siteId: siteId ? Number(siteId) : null, weekStart: week, note: note.trim() || null, items: rows.map((r) => ({ activityId: r.activityId, crewId: r.crewId ? Number(r.crewId) : null, committedQty: Number(r.qty), uom: r.uom.trim() || null })) }), null);
    if (p && p !== true) onDone(p);
  };
  const FIELD = { scheduleId: 'wp-schedule', projectId: 'wp-project', weekStart: 'wp-week', siteId: 'wp-site', note: 'wp-note-input', items: error?.row != null ? `wp-new-qty-${error.row}` : (rows.length ? 'wp-new-qty-0' : 'wp-add') };
  const addable = (bq.data?.activities ?? []).filter((a) => !rows.some((r) => r.activityId === a.id));
  return (
    <form className="mdm-panel pl-params" onSubmit={save} data-testid="wp-form" aria-label={t('wp.new')} noValidate>
      <h2>{t('wp.new')}</h2>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'wp-week', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wp-error" />
      <SchedulePicker projectId={pid} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); setRows([]); }} onSchedule={(v) => { setScheduleId(v); setRows([]); }} testId="wp" />
      <div className="form-grid">
        <Field label={t('wp.weekFrom')} name="weekStart" hint={t('wp.mondayOnly')}><input id="wp-week" type="date" value={week} onChange={(e) => setWeek(e.target.value)} required data-testid="wp-week" /></Field>
        <Field label={t('la.site')} name="siteId"><select id="wp-site" value={siteId} onChange={(e) => setSiteId(e.target.value)} data-testid="wp-site"><option value="">{t('wp.wholeProject')}</option>{(oq.data?.sites ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
      </div>
      <Field label={t('wp.note')} name="note"><input id="wp-note-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} data-testid="wp-note-input" /></Field>
      {rows.length > 0 && (
        <div className="table-scroll" role="region" aria-label={t('wp.commitments')} tabIndex={0}><table className="data-table" data-testid="wp-new-lines"><caption>{t('wp.commitments')}</caption>
          <thead><tr><th scope="col">{t('f.activity')}</th><th scope="col">{t('wp.crew')}</th><th scope="col" className="num">{t('wp.committed')}</th><th scope="col">{t('f.uom')}</th><th scope="col"><span className="sr-only">{t('act.remove')}</span></th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={`${r.activityId}-${i}`} data-testid="wp-new-line"><th scope="row">{r.code} {r.name}</th>
              <td><select aria-label={`${t('wp.crew')} ${r.code}`} value={r.crewId} onChange={(e) => set(i, { crewId: e.target.value })} data-testid="wp-new-crew"><option value="">—</option>{crews.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></td>
              <td className="num"><input id={`wp-new-qty-${i}`} type="number" inputMode="decimal" min="0" step="0.001" aria-label={`${t('wp.committed')} ${r.code}`} aria-invalid={error?.row === String(i)} value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} required className="pl-num" data-testid="wp-new-qty" /></td>
              <td><input aria-label={`${t('f.uom')} ${r.code}`} value={r.uom} onChange={(e) => set(i, { uom: e.target.value })} maxLength={20} className="pl-num" /></td>
              <td><button type="button" className="btn" onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label={`${t('act.remove')} ${r.code}`}>{t('act.remove')}</button></td></tr>
          ))}</tbody></table></div>
      )}
      {addable.length > 0 && <Field label={t('wp.addActivity')} name="add"><select id="wp-add" value="" onChange={(e) => { const a = addable.find((x) => x.id === Number(e.target.value)); if (a) setRows([...rows, { activityId: a.id, code: a.code, name: a.name, crewId: '', qty: '', uom: '' }]); }} data-testid="wp-add"><option value="">—</option>{addable.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}{a.ready ? '' : ` ⚠ ${a.constraints.length}`}</option>)}</select></Field>}
      <div className="actions"><button type="button" className="btn" onClick={onClose} data-testid="wp-form-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="wp-create">{busy === 'create' ? t('cls.working') : t('wp.create')}</button></div>
    </form>
  );
}

function Plan({ t, id, onGone }) {
  const q = useQuery({ queryKey: ['plan', 'weekly', id], queryFn: () => pl.weekly(id), retry: false });
  const dq = useQuery({ queryKey: ['plan', 'weekly-daily', id], queryFn: () => pl.weeklyDaily(id), enabled: q.isSuccess, retry: false });
  const hq = useQuery({ queryKey: ['plan', 'weekly-history', id], queryFn: () => pl.weeklyHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('plan'); const { error, note, busy } = act; const [at, setAt] = useState(null); const [edit, setEdit] = useState(null); const [rec, setRec] = useState(null); const [talk, setTalk] = useState(false);
  usePageTitle(q.data ? `${q.data.docNo} · ${t('wp.title')}` : t('wp.title'));
  if (q.error?.status === 403) return <NoPermission what={t('wp.title')} permission="plan.weekly_plan.view" />;
  if (q.isPending) return <Skeleton label={t('wp.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const p = q.data; const can = p.can;
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const why = (k) => { setAt(null); act.reason(k); };
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('bl.revise'), null] }[act.asking];
  const askSend = async (reason) => {
    const x = await act.run(act.asking, () => pl.weeklyAct(p.id, act.asking, { reason }), asked[1], act.setAskError);
    if (x && act.asking === 'amend' && x.id && x.id !== p.id) navigateTo(`/plan/weekly?id=${x.id}`, { force: true });
    return Boolean(x);
  };
  const rowLabel = { note: t('wp.note'), items: t('wp.commitments') };
  const summary = (where, field, testid) => at === where && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'note' ? 'wp-edit-note' : field(error?.row), rowLabel[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const saveEdit = async (e) => {
    e.preventDefault(); setAt('edit');
    const bad = checkWeekly({ scheduleId: p.scheduleId, weekStart: p.weekStart, note: edit.note, items: edit.lines.map((l) => ({ activityId: l.activityId, committedQty: l.qty })) });
    if (Object.keys(bad).length) { const m = mineOf(t, bad); if (bad.row) m.fields.items = `${edit.lines[Number(bad.row)].label}: ${m.fields.items}`; act.setError({ ...m, row: bad.row }); return; }
    if (await run('edit', () => pl.updateWeekly(p.id, { note: edit.note.trim() || null, items: edit.lines.map((l) => ({ activityId: l.activityId, crewId: l.crewId ? Number(l.crewId) : null, committedQty: Number(l.qty), uom: l.uom.trim() || null })), rowVersion: p.rowVersion }), t('bl.saved'), 'edit')) setEdit(null);
  };
  const saveRecord = async () => {
    setAt('rec');
    const bad = checkRecord(Object.fromEntries(Object.entries(rec).map(([k, r]) => [k, { completedQty: r.qty }])));
    if (Object.keys(bad).length) { const m = mineOf(t, bad); const l = p.lines.find((x) => String(x.id) === bad.row); if (l) m.fields.items = `${l.activity}: ${m.fields.items}`; act.setError({ ...m, row: bad.row }); return; }
    const done = p.lines.filter((l) => num(rec[l.id].qty) >= l.committedQty).length;
    if (!act.ask(t('wp.recordAsk', { no: p.docNo, done, n: p.lines.length }))) return;
    if (await run('rec', () => pl.weeklyAct(p.id, 'record', { items: p.lines.map((l) => ({ itemId: l.id, completedQty: num(rec[l.id].qty), varianceCode: num(rec[l.id].qty) >= l.committedQty ? null : (rec[l.id].code || null) })) }), t('wp.recorded'), 'rec')) setRec(null);
  };
  const startEdit = () => setEdit({ note: p.note ?? '', lines: p.lines.map((l) => ({ activityId: l.activityId, label: `${l.activity} ${l.activityName}`, crewId: l.crewId ? String(l.crewId) : '', qty: String(l.committedQty), uom: l.uom ?? '' })) });
  const startRecord = () => setRec(Object.fromEntries(p.lines.map((l) => [l.id, { qty: String(l.completedQty), code: l.varianceCode ?? '' }])));
  const done = p.status === 'CLOSED';
  return (
    <div data-testid="wp-object" data-status={p.status} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="wp-h" title={<>{p.docNo} · {t('wp.weekOf', { d: fmtDate(p.weekStart) })} <StatusBadge status={WEEKLY_TONE[p.status]} label={t(`wp.st.${p.status}`)} /></>} meta={<Link to="/plan/weekly">{t('wp.back')}</Link>} />
      <AsOf query={q} t={t} testid="wp-asof" />
      <dl className="kv" data-testid="wp-figures">
        <div><dt>{t('f.project')}</dt><dd>{p.projectCode} · {p.projectName}</dd></div><div><dt>{t('la.site')}</dt><dd>{p.site ?? t('wp.wholeProject')}</dd></div><div><dt>{t('f.schedule')}</dt><dd><Link to={`/plan/lookahead?scheduleId=${p.scheduleId}`}>{p.scheduleDocNo}</Link></dd></div>
        <div><dt>{t('bl.revision')}</dt><dd>{p.revisionNo}</dd></div><div><dt>{t('wp.commitments')}</dt><dd>{p.items}</dd></div><div><dt>{t('wp.completedCount')}</dt><dd data-testid="wp-completed">{p.completedCount}</dd></div>
        <div><dt>{t('wp.ppc')}</dt><dd data-testid="wp-ppc">{p.ppc != null ? `${p.ppc} %${p.ppcFinal ? '' : ` (${t('wp.live')})`}` : '—'}</dd></div><div><dt>{t('bl.preparedBy')}</dt><dd>{p.requestedBy ?? '—'}</dd></div>{p.approvedAt && <div><dt>{t('bl.approvedBy')}</dt><dd>{p.approvedBy} · {whenIST(p.approvedAt)}</dd></div>}
      </dl>
      {p.note && <p>{p.note}</p>}{p.reason && <p><strong>{t('f.reason')}:</strong> {p.reason}</p>}
      {p.status === 'APPROVED' && <p className="muted" data-testid="wp-locked">{t('wp.locked')}</p>}
      {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wp-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="wp-note">{note}</p>}
      <div className="actions-row no-print">
        {can.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(edit)} onClick={() => { setAt('edit'); act.setError(null); if (edit) setEdit(null); else startEdit(); }} data-testid="wp-edit">{t('bl.edit')}</button>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('wp.sendAsk', { no: p.docNo, n: p.items, week: fmtDate(p.weekStart) }))) run('submit', () => pl.weeklyAct(p.id, 'submit'), t('act.sent')); }} data-testid="wp-submit">{w('submit', t('act.submit'))}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="wp-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="wp-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('wp.deleteAsk', { no: p.docNo })) && await run('delete', () => pl.removeWeekly(p.id), null)) onGone(); }} data-testid="wp-delete">{w('delete', t('bl.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('amend')} data-testid="wp-amend">{t('bl.revise')}</button>}
        {can.record && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(rec)} onClick={() => { setAt('rec'); act.setError(null); if (rec) setRec(null); else startRecord(); }} data-testid="wp-record">{t('wp.record')}</button>}
        {can.close && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'close'} onClick={() => { if (act.ask(t('wp.closeAsk', { no: p.docNo, done: p.completedCount, n: p.items }))) run('close', () => pl.weeklyAct(p.id, 'close'), t('wp.closedNote')); }} data-testid="wp-close">{w('close', t('wp.close'))}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchPlanFile(`/weekly-plans/${p.id}/print`, { open: true, name: `${p.docNo}.html`, t }), null)} data-testid="wp-print">{w('print', t('act.print'))}</button>}
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="wp-discuss">{t('act.discussion')}</button>
        {p.workflowInstanceId && <span className="hr-links"><Link to={`/workflow/instance?id=${p.workflowInstanceId}`}>{t('act.approval')}</Link></span>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${p.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={askSend} onClose={act.stop} testid="wp-reason" />}
      {talk && <div className="mdm-panel" data-testid="wp-discussion"><DiscussionTab entity="plan_weekly_plan" id={p.id} /></div>}
      {edit && (
        <form className="mdm-panel pl-params" onSubmit={saveEdit} data-testid="wp-edit-form" aria-label={t('bl.edit')} noValidate>
          {summary('edit', (row) => (row != null ? `wp-edit-qty-${row}` : 'wp-edit-note'), 'wp-edit-error')}
          <Field label={t('wp.note')} name="note"><input id="wp-edit-note" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} maxLength={1000} data-testid="wp-edit-note" /></Field>
          <div className="table-scroll" role="region" aria-label={t('wp.commitments')} tabIndex={0}><table className="data-table"><caption>{t('wp.commitments')}</caption><thead><tr><th scope="col">{t('f.activity')}</th><th scope="col" className="num">{t('wp.committed')}</th><th scope="col">{t('f.uom')}</th><th scope="col"><span className="sr-only">{t('act.remove')}</span></th></tr></thead>
            <tbody>{edit.lines.map((l, i) => <tr key={`${l.activityId}-${i}`}><th scope="row">{l.label}</th><td className="num"><input id={`wp-edit-qty-${i}`} type="number" inputMode="decimal" min="0" step="0.001" aria-label={`${t('wp.committed')} ${l.label}`} value={l.qty} onChange={(e) => setEdit({ ...edit, lines: edit.lines.map((x, k) => (k === i ? { ...x, qty: e.target.value } : x)) })} className="pl-num" data-testid="wp-edit-qty" /></td><td>{l.uom}</td><td><button type="button" className="btn" onClick={() => setEdit({ ...edit, lines: edit.lines.filter((_, k) => k !== i) })} aria-label={`${t('act.remove')} ${l.label}`}>{t('act.remove')}</button></td></tr>)}</tbody></table></div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setEdit(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'edit'} data-testid="wp-edit-save">{w('edit', t('act.save'))}</button></div>
        </form>
      )}
      {rec && summary('rec', (row) => (row != null ? `wp-rec-qty-${row}` : `wp-rec-qty-${p.lines[0]?.id}`), 'wp-rec-error')}
      <div className="table-scroll" role="region" aria-label={t('wp.commitments')} tabIndex={0}><table className="data-table" data-testid="wp-lines"><caption>{t('wp.commitments')}</caption>
        <thead><tr><th scope="col">{t('f.activity')}</th><th scope="col">{t('wp.crew')}</th><th scope="col" className="num">{t('wp.committed')}</th><th scope="col" className="num">{t('wp.completed')}</th><th scope="col">{t('f.uom')}</th><th scope="col">{t('wp.result')}</th><th scope="col">{t('wp.ready')}</th></tr></thead>
        <tbody>{p.lines.map((l) => (
          <tr key={l.id} data-testid="wp-line" data-code={l.activity}>
            <th scope="row">{l.activity} {l.activityName}</th><td>{l.crew ?? '—'}</td><td className="num">{fmtN(l.committedQty)}</td>
            <td className="num">{rec ? <input id={`wp-rec-qty-${l.id}`} type="number" inputMode="decimal" min="0" step="0.001" aria-label={`${t('wp.completed')} ${l.activity}`} className="pl-num" value={rec[l.id].qty} onChange={(e) => setRec({ ...rec, [l.id]: { ...rec[l.id], qty: e.target.value } })} data-testid="wp-rec-qty" /> : fmtN(l.completedQty)}</td><td>{l.uom ?? ''}</td>
            <td>{rec ? (num(rec[l.id].qty) >= l.committedQty ? <span>✓ {t('wp.done')}</span> : <select aria-label={`${t('wp.variance')} ${l.activity}`} value={rec[l.id].code} onChange={(e) => setRec({ ...rec, [l.id]: { ...rec[l.id], code: e.target.value } })} data-testid="wp-rec-code"><option value="">{t('wp.whyNot')}</option>{VARIANCE_CODES.map((k) => <option key={k} value={k}>{t(`vc.${k}`)}</option>)}</select>) : l.completed ? <span>✓ {t('wp.done')}</span> : <span>{['APPROVED', 'CLOSED'].includes(p.status) ? `✗ ${l.varianceLabel ? t(`vc.${l.varianceCode}`) : t('wp.notDone')}` : '—'}</span>}</td>
            <td>{l.ready ? '✓' : <span data-testid="wp-notready">⚠ {l.openConstraints}</span>}</td>
          </tr>
        ))}</tbody></table></div>
      {rec && <div className="actions no-print"><button type="button" className="btn" onClick={() => { setRec(null); act.setError(null); }}>{t('act.close')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'rec'} onClick={saveRecord} data-testid="wp-rec-save">{w('rec', t('wp.saveRecord'))}</button></div>}
      {done && p.variance.length > 0 && <p className="muted" data-testid="wp-variance">{t('wp.varianceLine')}: {p.variance.map((v) => `${t(`vc.${v.code}`)} ${v.n}`).join(' · ')}</p>}
      {dq.data && (
        <div className="table-scroll" role="region" aria-label={t('wp.daily')} tabIndex={0}><table className="data-table" data-testid="wp-daily"><caption>{t('wp.daily')}</caption>
          <thead><tr><th scope="col">{t('f.activity')}</th><th scope="col">{t('wp.crew')}</th>{dq.data.days.map((d) => <th scope="col" key={d.date} className="num" title={d.working ? '' : t('wp.dayOff')}>{fmtDate(d.date).slice(0, 6)}{d.working ? '' : <> · <span className="sr-only">{t('wp.dayOff')}</span></>}</th>)}<th scope="col" className="num">{t('f.total')}</th></tr></thead>
          <tbody>{dq.data.lines.map((l) => <tr key={l.itemId}><th scope="row">{l.activity}</th><td>{l.crew ?? '—'}</td>{dq.data.days.map((d) => <td key={d.date} className="num">{l.byDay[d.date] ? fmtN(l.byDay[d.date]) : ''}</td>)}<td className="num">{fmtN(l.total)}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row" colSpan={2}>{t('f.total')}</th>{dq.data.days.map((d) => <td key={d.date} className="num">{d.total ? fmtN(d.total) : ''}</td>)}<td className="num">{fmtN(dq.data.lines.reduce((n, l) => n + l.total, 0))}</td></tr></tfoot></table></div>
      )}
      {hq.data && (hq.data.approvals.length > 0 || hq.data.audit.length > 0) && (
        <div className="table-scroll" role="region" aria-label={t('bl.history')} tabIndex={0}><table className="data-table" data-testid="wp-history"><caption>{t('bl.history')}</caption><thead><tr><th scope="col">{t('bl.when')}</th><th scope="col">{t('bl.who')}</th><th scope="col">{t('bl.what')}</th><th scope="col">{t('bl.note')}</th></tr></thead>
          <tbody>{[...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, note: a.reason })), ...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, note: a.comment }))].sort((x, y) => String(x.at).localeCompare(String(y.at))).map((h, i) => <tr key={i}><th scope="row">{whenIST(h.at)}</th><td>{h.who}</td><td>{h.what}</td><td>{h.note ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

/** PPC by week as bars with the figure on each (one series), and the reasons for what was not done in order of size with the running share. */
function Report({ t, initialProject }) {
  const sp = useSearch();
  const [projectId, setProject0] = useState(initialProject); const [from, setFrom0] = useState(sp.get('from') ?? ''); const [to, setTo0] = useState(sp.get('to') ?? '');
  const act = useAct('plan'); const { error, busy, note } = act;
  const bad = checkWindow(from, to); const ok = Object.keys(bad).length === 0;
  const say = (f, x) => { const b = checkWindow(f, x); act.setError(Object.keys(b).length ? mineOf(t, b) : null); };
  const setProjectId = (v) => { setProject0(v); writeParam('projectId', v ? String(v) : '', ''); };
  const setFrom = (v) => { setFrom0(v); writeParam('from', v, ''); say(v, to); }; const setTo = (v) => { setTo0(v); writeParam('to', v, ''); say(from, v); };
  const pq = useQuery({ queryKey: ['plan', 'projects'], queryFn: pl.projects, retry: false });
  const qs = new URLSearchParams({ projectId: String(projectId ?? ''), ...(from && ok ? { from } : {}), ...(to && ok ? { to } : {}) }).toString();
  const rq = useQuery({ queryKey: ['plan', 'ppc', qs], queryFn: () => pl.ppc(qs), enabled: Boolean(projectId), retry: false });
  const r = rq.data; const W = 560; const H = 180; const left = 36; const bw = r ? Math.max(8, Math.min(40, (W - left) / Math.max(1, r.weeks.length) - 6)) : 0; const step = r ? (W - left) / Math.max(1, r.weeks.length) : 0; const y = (v) => H - 24 - ((H - 40) * v) / 100;
  return (
    <div data-testid="ppc-report">
      <form className="mdm-panel no-print pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('pr.params')} noValidate>
        <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'to' ? 'ppc-to' : k === 'from' ? 'ppc-from' : 'ppc-project', k === 'to' ? t('h.to') : k === 'from' ? t('h.from') : k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ppc-error" />
        <div className="form-grid">
          <Field label={t('f.project')} name="projectId"><select id="ppc-project" value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : null)} data-testid="ppc-project"><option value="">{t('f.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('h.from')} name="from"><input id="ppc-from" type="date" value={from} aria-invalid={Boolean(bad.from)} onChange={(e) => setFrom(e.target.value)} data-testid="ppc-from" /></Field>
          <Field label={t('h.to')} name="to"><input id="ppc-to" type="date" value={to} aria-invalid={Boolean(bad.to)} onChange={(e) => setTo(e.target.value)} data-testid="ppc-to" /></Field>
        </div>
        {r?.can.export && <div className="actions">{['xlsx', 'pdf', 'csv'].map((f) => <button key={f} type="button" className="btn" disabled={Boolean(busy) || !ok} aria-busy={busy === f} onClick={() => act.run(f, () => fetchPlanFile(`/ppc/export?${qs}&format=${f}`, { name: `ppc-${r.projectCode}.${f}`, t }), t('bl.fileSaved'))} data-testid={`ppc-export-${f}`}>{busy === f ? t('cls.working') : t('var.export', { f: f.toUpperCase() })}</button>)}</div>}
        {note && <p className="mdm-banner" role="status" data-testid="ppc-note">{note}</p>}
      </form>
      {!projectId && <p className="muted" data-testid="ppc-choose">{t('wp.chooseProject')}</p>}
      {rq.isPending && projectId && <Skeleton label={t('wp.report')} rows={4} />}
      {rq.isError && <ErrorState error={rq.error} onRetry={rq.refetch} />}
      {r && (
        <>
          <AsOf query={rq} t={t} testid="ppc-asof" />
          <dl className="kv" data-testid="ppc-summary"><div><dt>{t('wp.weeksClosed')}</dt><dd>{r.totals.weeks}</dd></div><div><dt>{t('wp.commitments')}</dt><dd>{r.totals.items}</dd></div><div><dt>{t('wp.completedCount')}</dt><dd>{r.totals.completed}</dd></div><div><dt>{t('wp.ppc')}</dt><dd data-testid="ppc-total">{r.totals.ppc != null ? `${r.totals.ppc} %` : '—'}</dd></div><div><dt>{t('wp.lastWeek')}</dt><dd>{r.totals.last != null ? `${r.totals.last} %` : '—'}</dd></div></dl>
          {r.weeks.length === 0 ? <p className="muted" data-testid="ppc-none">{t('wp.noWeeks')}</p> : (
            <>
              <h2>{t('wp.trend')}</h2>
              <div className="table-scroll" role="region" aria-label={t('wp.trend')} tabIndex={0}><svg width={Math.max(W, left + r.weeks.length * 46)} height={H} role="img" aria-label={t('wp.trendLabel')} data-testid="ppc-chart">
                {[0, 50, 100].map((v) => <g key={v}><line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--erp-color-border-subtle)" /><text x={left - 4} y={y(v) + 4} fontSize="10" textAnchor="end" fill="var(--erp-color-text-muted)">{v}</text></g>)}
                {r.weeks.map((w, i) => { const x = left + i * step + (step - bw) / 2; return (
                  <g key={w.weekStart} data-testid="ppc-bar"><title>{`${fmtDate(w.weekStart)}: ${w.ppc ?? '—'} % (${w.completed}/${w.items})`}</title>
                    <rect x={x} y={y(w.ppc ?? 0)} width={bw} height={H - 24 - y(w.ppc ?? 0)} rx="3" fill="var(--erp-chart-1)" />
                    <text x={x + bw / 2} y={y(w.ppc ?? 0) - 4} fontSize="10" textAnchor="middle" fill="var(--erp-color-text-primary)">{w.ppc ?? ''}</text>
                    <text x={x + bw / 2} y={H - 8} fontSize="9" textAnchor="middle" fill="var(--erp-color-text-muted)">{w.weekStart.slice(5)}</text></g>
                ); })}
              </svg></div>
              <div className="table-scroll" role="region" aria-label={t('wp.trendTable')} tabIndex={0}><table className="data-table" data-testid="ppc-table"><caption>{t('wp.trend')}</caption><thead><tr><th scope="col">{t('wp.weekFrom')}</th><th scope="col" className="num">{t('wp.plans')}</th><th scope="col" className="num">{t('wp.commitments')}</th><th scope="col" className="num">{t('wp.completedCount')}</th><th scope="col" className="num">{t('wp.ppc')} %</th><th scope="col" className="num">{t('wp.cumulative')} %</th></tr></thead>
                <tbody>{r.weeks.map((w) => <tr key={w.weekStart} data-testid="ppc-row"><th scope="row">{fmtDate(w.weekStart)}</th><td className="num">{w.plans}</td><td className="num">{w.items}</td><td className="num">{w.completed}</td><td className="num">{w.ppc ?? '—'}</td><td className="num">{w.cumulativePpc ?? '—'}</td></tr>)}</tbody>
                <tfoot><tr><th scope="row">{t('f.total')}</th><td className="num">{r.totals.plans}</td><td className="num">{r.totals.items}</td><td className="num">{r.totals.completed}</td><td className="num">{r.totals.ppc ?? '—'}</td><td /></tr></tfoot></table></div>
              <h2>{t('wp.reasons')}</h2>
              {r.variance.length === 0 ? <p className="muted">{t('wp.noReasons')}</p> : (
                <div className="table-scroll" role="region" aria-label={t('wp.reasons')} tabIndex={0}><table className="data-table" data-testid="ppc-reasons"><caption>{t('wp.reasons')}</caption><thead><tr><th scope="col">{t('wp.variance')}</th><th scope="col" className="num">{t('wp.notCompleted')}</th><th scope="col" className="num">{t('wp.share')} %</th><th scope="col" className="num">{t('wp.cumulative')} %</th><th scope="col"><span className="sr-only">{t('wp.share')}</span></th></tr></thead>
                  <tbody>{r.variance.map((v) => <tr key={v.code} data-testid="ppc-reason"><th scope="row">{t(`vc.${v.code}`)}</th><td className="num">{v.n}</td><td className="num">{v.pct}</td><td className="num">{v.cumulativePct}</td><td className="pl-bar-cell"><span className="pl-bar" aria-hidden="true"><span className="pl-bar-fill" style={{ '--pl-share': `${Math.max(1, Math.min(100, v.pct))}%` }} /></span></td></tr>)}</tbody></table></div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function WeeklyPage() {
  const t = useT('plan');
  usePageTitle(t('wp.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const qc = useQueryClient(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [adding, setAdding] = useState(Boolean(sp.get('add'))); const [tab0, setTab] = useAddressTab('plans'); const tab = tab0 === 'report' ? 'report' : 'plans';
  if (id) return <section aria-labelledby="wp-h" data-testid="plan-weekly" className="hr-cls bd-pages"><Plan key={id} t={t} id={id} onGone={() => navigateTo('/plan/weekly')} /></section>;
  const initial = { scheduleId: Number(sp.get('scheduleId')) || null, week: sp.get('week'), siteId: sp.get('siteId') ?? '', add: (sp.get('add') ?? '').split(',').map(Number).filter(Boolean) };
  return (
    <section aria-labelledby="wp-h" data-testid="plan-weekly" className="hr-cls bd-pages">
      <PageHeader id="wp-h" srOnly title={t('wp.title')} />
      <div className="actions-row no-print">
        <div role="tablist" aria-label={t('wp.title')} className="tab-set">{['plans', 'report'].map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'btn btn-primary' : 'btn'} onClick={() => setTab(k)} data-testid={`wp-tab-${k}`}>{t(k === 'plans' ? 'wp.title' : 'wp.report')}</button>)}</div>
        {tab === 'plans' && perms.includes('plan.weekly_plan.create') && <button type="button" className="btn" onClick={() => setAdding(!adding)} aria-expanded={adding} data-testid="wp-new">{t('wp.new')}</button>}
        <span className="hr-links"><Link to="/plan/lookahead" data-testid="wp-lookahead">{t('la.title')}</Link></span>
      </div>
      {tab === 'plans' && adding && <NewPlan t={t} initial={initial} onClose={() => setAdding(false)} onDone={(p) => { qc.invalidateQueries({ queryKey: ['plan'] }); navigateTo(`/plan/weekly?id=${p.id}`); }} />}
      {tab === 'plans' && <ListReport listCode="plan.weekly_plans" endpoint="/plan/weekly-plans" title={t('wp.title')} session={session.data} address rowHref={(r) => `/plan/weekly?id=${r.id}`} onOpen={(r) => navigateTo(`/plan/weekly?id=${r.id}`)}
        cardFields={['docNo', 'project', 'weekStart', 'status', 'ppc']} statusKey="status" empty={{ title: t('wp.emptyTitle'), text: t('wp.emptyBody') }} />}
      {tab === 'report' && <Report t={t} initialProject={Number(sp.get('projectId')) || null} />}
    </section>
  );
}
