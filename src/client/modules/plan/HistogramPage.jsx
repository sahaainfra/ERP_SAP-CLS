import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CAL_TONE, RES_TYPES, fetchPlanFile, fmtDate, pl } from './api.js';
import { checkCapacity, checkWindow } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Resource Histogram (part 13.02, FR-03): the labour, plant and material the schedule needs by day, week or month, on the early or the late dates, against what is available (approved deployments of the
// project by crew trade, and availability put in force by a second person); a bucket where a day needs more than is available is over-allocated and shown red. A bar opens the activities behind it.
// P373: the schedule, the type, the bucket, the dates, the window and the resource in the address (a reload, a shared link and Back give the same histogram); read in India time with Refresh; a window
// whose end is before its start said in a summary linked to the field; the exports saying they are working and what went wrong (they failed silently); the resources, buckets and activities tables
// labelled regions with row headers, the chart's bars still keys to the same rows; availability checked before sending (an item or a trade, a quantity a day above zero to three decimals, from and to,
// a reason of 5 to 1000) in a summary linked to the field with the values kept; putting availability in force asked first and cancelling it asking why on the page (a dismissed browser prompt sent
// nothing and said nothing); one action at a time; the legend's keys in tokens; 44 px targets. Resource loading, over-allocation and who may put availability in force stay the server's.
const P0 = { type: '', bucket: 'week', dates: 'early', from: '', to: '' };
const ALLOWED = { type: ['', ...RES_TYPES], bucket: ['day', 'week', 'month'], dates: ['early', 'late'] };
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const CAP_FIELD = { type: 'ph-cap-type', itemId: 'ph-cap-item', trade: 'ph-cap-trade', qtyPerDay: 'ph-cap-qty', uom: 'ph-cap-uom', from: 'ph-cap-from', to: 'ph-cap-to', reason: 'ph-cap-reason', projectId: 'ph-cap-type' };
const fmtN = (n) => (n == null ? '—' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }));

function Bars({ t, r, buckets, onPick, picked }) {
  const W = Math.max(320, buckets.length * 26); const H = 200; const pad = { l: 44, b: 26, t: 10 };
  const max = Math.max(1, ...r.buckets.map((b) => Math.max(b.demand, b.available ?? 0))); const y = (v) => H - pad.b - ((H - pad.b - pad.t) * v) / max; const bw = (W - pad.l) / buckets.length;
  const ticks = [0, max / 2, max];
  return (
    <div className="table-scroll" role="region" aria-label={t('h.chartLabel', { r: r.label })} tabIndex={-1} data-testid="ph-chart">
      <svg width={W} height={H} role="img" aria-label={t('h.chartLabel', { r: r.label })}>
        {ticks.map((v) => <g key={v}><line x1={pad.l} x2={W} y1={y(v)} y2={y(v)} stroke="var(--erp-color-border-subtle)" /><text x={pad.l - 4} y={y(v) + 4} fontSize="10" textAnchor="end" fill="var(--erp-color-text-muted)">{fmtN(v)}</text></g>)}
        {r.buckets.map((b, i) => {
          const x = pad.l + i * bw; const label = `${buckets[i].key}: ${t('h.demand')} ${fmtN(b.demand)} ${r.uom}${b.available != null ? `, ${t('h.available')} ${fmtN(b.available)}` : ''}${b.over ? `, ${t('h.overDays', { n: b.overDays })}` : ''}`;
          return (
            <g key={buckets[i].key} role="link" tabIndex={b.demand > 0 ? 0 : -1} aria-label={label} onClick={() => b.demand > 0 && onPick(i)} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && b.demand > 0) { e.preventDefault(); onPick(i); } }} className={b.demand > 0 ? 'pl-pickable' : undefined} data-testid="ph-bar" data-over={b.over ? '1' : '0'}>
              <title>{label}</title>
              <rect x={x + 2} y={y(b.demand)} width={Math.max(2, bw - 4)} height={H - pad.b - y(b.demand)} fill={b.over ? 'var(--erp-color-status-error-solid)' : 'var(--erp-chart-1)'} stroke={picked === i ? 'var(--erp-color-border-focus)' : 'none'} strokeWidth="2" />
              {i % Math.max(1, Math.ceil(buckets.length / 12)) === 0 && <text x={x + 2} y={H - 8} fontSize="9" fill="var(--erp-color-text-muted)">{buckets[i].key.slice(5) || buckets[i].key}</text>}
            </g>
          );
        })}
        {r.tracked && <path d={r.buckets.map((b, i) => `${i ? 'L' : 'M'}${pad.l + i * bw},${y(b.available ?? 0)} H${pad.l + (i + 1) * bw}`).join(' ')} fill="none" stroke="var(--erp-color-status-success-solid)" strokeWidth="2" data-testid="ph-avail-line" />}
      </svg>
    </div>
  );
}

function Capacity({ t, projectId, perms }) {
  const q = useQuery({ queryKey: ['plan', 'capacity', projectId], queryFn: () => pl.capacity(projectId), enabled: Boolean(projectId), retry: false });
  const [f, setF] = useState({ type: 'PLANT', itemId: '', trade: '', uom: '', qtyPerDay: '', from: '', to: '', reason: '' }); const act = useAct('plan'); const { error, note, busy } = act; const [at, setAt] = useState(null); const [cancelling, setCancelling] = useState(null);
  const oq = useQuery({ queryKey: ['plan', 'resource-options', projectId, f.type, ''], queryFn: () => pl.resourceOptions(projectId, f.type, ''), enabled: Boolean(projectId), retry: false });
  if (!projectId) return null;
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const label = { type: t('f.type'), itemId: t('r.item'), trade: f.type === 'LABOUR' ? t('r.trade') : t('r.class'), qtyPerDay: t('r.perDay'), uom: t('f.uom'), from: t('h.from'), to: t('h.to'), reason: t('f.reason'), projectId: t('f.project') };
  const submit = async (e) => {
    e.preventDefault(); setAt('form');
    const bad = checkCapacity(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('create', () => pl.createCapacity({ projectId, type: f.type, itemId: f.itemId ? Number(f.itemId) : null, trade: f.trade.trim() || null, uom: f.uom.trim() || null, qtyPerDay: Number(f.qtyPerDay), from: f.from, to: f.to, reason: f.reason.trim() }), t('h.capDrafted'), 'form')) setF({ ...f, qtyPerDay: '', reason: '' });
  };
  const c0 = cancelling && q.data?.rows.find((x) => x.id === cancelling);
  return (
    <div className="mdm-panel" data-testid="ph-capacity" role="region" aria-label={t('h.capacity')} aria-busy={Boolean(busy)}>
      <h2>{t('h.capacity')}</h2>
      <p className="muted">{t('h.capIntro')}</p>
      {note && <p className="mdm-banner" role="status" data-testid="ph-cap-note">{note}</p>}
      {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ph-cap-error" />}
      {q.isPending ? <Skeleton label={t('h.capacity')} rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.rows.length === 0 ? <p className="muted" data-testid="ph-cap-empty">{t('h.capEmpty')}</p> : (
        <div className="table-scroll" role="region" aria-label={t('h.capacity')} tabIndex={0}><table className="data-table" data-testid="ph-cap-table"><caption className="sr-only">{t('h.capacity')}</caption>
          <thead><tr><th scope="col">{t('f.resource')}</th><th scope="col">{t('f.type')}</th><th scope="col" className="num">{t('r.perDay')}</th><th scope="col">{t('f.uom')}</th><th scope="col">{t('h.from')}</th><th scope="col">{t('h.to')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('cal.by')}</th><th scope="col"><span className="sr-only">{t('h.capActions')}</span></th></tr></thead>
          <tbody>{q.data.rows.map((c) => (
            <tr key={c.id} data-testid="ph-cap-row" data-status={c.status}><th scope="row">{c.label}</th><td>{t(`r.type.${c.type}`)}</td><td className="num">{fmtN(c.qtyPerDay)}</td><td>{c.uom}</td><td>{fmtDate(c.from)}</td><td>{fmtDate(c.to)}</td><td><StatusBadge status={CAL_TONE[c.status]} label={t(`cst.${c.status}`)} /></td><td>{c.requestedBy}{c.approvedBy ? ` → ${c.approvedBy}` : ''}</td>
              <td className="pl-chips">{c.can.activate && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === `activate-${c.id}`} onClick={() => { if (act.ask(t('h.capActivateAsk', { r: c.label, q: fmtN(c.qtyPerDay), u: c.uom ?? '', a: fmtDate(c.from), b: fmtDate(c.to) }))) run(`activate-${c.id}`, () => pl.capacityAct(c.id, 'activate'), t('h.capActivated')); }} aria-label={`${t('cal.activate')} ${c.label}`} data-testid="ph-cap-activate">{busy === `activate-${c.id}` ? t('cls.working') : t('cal.activate')}</button>}{c.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); setCancelling(c.id); act.reason('cancel'); }} aria-label={`${t('act.cancel')} ${c.label}`} data-testid="ph-cap-cancel">{t('act.cancel')}</button>}</td></tr>))}</tbody></table></div>
      )}
      {act.asking === 'cancel' && c0 && (
        <ReasonPanel title={`${t('act.cancel')}: ${c0.label}`} label={t('f.reason')} short={t('check.reason5')} go={t('act.cancel')} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (reason) => Boolean(await act.run('cancel', () => pl.capacityAct(c0.id, 'cancel', { reason }), t('h.capCancelled'), act.setAskError))} onClose={() => { act.stop(); setCancelling(null); }} testid="ph-cap-reason" />
      )}
      {perms.includes('plan.capacity.manage') && (
        <form className="pl-params" onSubmit={submit} aria-label={t('h.capDraft')} data-testid="ph-cap-form" noValidate>
          <h3>{t('h.capDraft')}</h3>
          {at === 'form' && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [CAP_FIELD[k] ?? (k === 'itemId' && !(f.type === 'LABOUR' || !f.itemId) ? 'ph-cap-item' : 'ph-cap-trade'), label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ph-cap-form-error" />}
          <div className="form-grid">
            <Field label={t('f.type')} name="type"><select id="ph-cap-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, itemId: '' })} data-testid="ph-cap-type">{RES_TYPES.map((k) => <option key={k} value={k}>{t(`r.type.${k}`)}</option>)}</select></Field>
            <Field label={t('r.item')} name="itemId"><select id="ph-cap-item" value={f.itemId} onChange={(e) => { const it = oq.data?.items.find((x) => x.id === Number(e.target.value)); setF({ ...f, itemId: e.target.value, uom: it?.uom ?? f.uom }); }} data-testid="ph-cap-item"><option value="">{f.type === 'LABOUR' ? t('r.byTrade') : '—'}</option>{(oq.data?.items ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
            {(f.type === 'LABOUR' || !f.itemId) && <Field label={f.type === 'LABOUR' ? t('r.trade') : t('r.class')} name="trade"><input id="ph-cap-trade" value={f.trade} onChange={(e) => setF({ ...f, trade: e.target.value })} list="ph-trades" maxLength={80} data-testid="ph-cap-trade" /><datalist id="ph-trades">{(oq.data?.trades ?? []).map((x) => <option key={x} value={x} />)}</datalist></Field>}
            <Field label={t('r.perDay')} name="qtyPerDay"><input id="ph-cap-qty" type="number" inputMode="decimal" min="0" step="0.001" value={f.qtyPerDay} onChange={(e) => setF({ ...f, qtyPerDay: e.target.value })} required data-testid="ph-cap-qty" /></Field>
            <Field label={t('f.uom')} name="uom"><input id="ph-cap-uom" value={f.uom} onChange={(e) => setF({ ...f, uom: e.target.value })} maxLength={20} data-testid="ph-cap-uom" /></Field>
            <Field label={t('h.from')} name="from"><input id="ph-cap-from" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} required data-testid="ph-cap-from" /></Field>
            <Field label={t('h.to')} name="to"><input id="ph-cap-to" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} required data-testid="ph-cap-to" /></Field>
            <Field label={t('f.reason')} name="reason"><input id="ph-cap-reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required maxLength={1000} data-testid="ph-cap-reason" /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="ph-cap-save">{busy === 'create' ? t('cls.working') : t('cal.saveDraft')}</button></div>
        </form>
      )}
    </div>
  );
}

export default function HistogramPage() {
  const t = useT('plan');
  usePageTitle(t('h.title'));
  const session = useSession(); const perms = session.data?.permissions ?? []; const sp = useSearch();
  const [projectId, setProjectId] = useState(null); const [scheduleId, setSchedule0] = useState(Number(sp.get('scheduleId')) || null);
  const setScheduleId = (v) => { setSchedule0(v); writeParam('scheduleId', v ? String(v) : '', ''); };
  const [p, setP0] = useState(() => Object.fromEntries(Object.entries(P0).map(([k, v]) => { const x = sp.get(k) ?? v; return [k, ALLOWED[k] && !ALLOWED[k].includes(x) ? v : x]; })));
  const [key, setKey0] = useState(sp.get('res')); const [pick, setPick] = useState(null);
  const setKey = (v) => { setKey0(v); writeParam('res', v ?? '', ''); };
  const act = useAct('plan'); const { error, busy, note } = act;
  const bad = checkWindow(p.from, p.to); const ok = Object.keys(bad).length === 0;
  const setP = (x) => { setP0(x); for (const k of Object.keys(P0)) writeParam(k, x[k], P0[k]); const b = checkWindow(x.from, x.to); act.setError(Object.keys(b).length ? mineOf(t, b) : null); };
  const sq = useQuery({ queryKey: ['plan', 'schedule', scheduleId], queryFn: () => pl.schedule(scheduleId), enabled: Boolean(scheduleId), retry: false });
  const qs = new URLSearchParams(Object.entries(ok ? p : { ...p, from: '', to: '' }).filter(([, v]) => v)).toString();
  const hq = useQuery({ queryKey: ['plan', 'histogram', scheduleId, qs], queryFn: () => pl.histogram(scheduleId, qs), enabled: Boolean(scheduleId), retry: false, placeholderData: (x) => x });
  const h = hq.data; const r = h ? (h.resources.find((x) => x.key === key && (!p.type || x.type === p.type)) ?? h.resources[0]) : null;
  const dq = useQuery({ queryKey: ['plan', 'drill', scheduleId, r?.type, r?.key, pick, p.dates, qs], queryFn: () => pl.drill(scheduleId, new URLSearchParams({ type: r.type, key: r.key, from: h.buckets[pick].from, to: h.buckets[pick].to, dates: p.dates }).toString()), enabled: Boolean(r && pick != null && h?.buckets[pick]), retry: false });
  if (hq.error?.status === 403) return <NoPermission what={t('h.title')} permission="plan.resource.view" />;
  const pid = projectId ?? sq.data?.projectId ?? null;
  return (
    <section aria-labelledby="ph-h" data-testid="plan-histogram" className="hr-cls bd-pages">
      <PageHeader id="ph-h" title={t('h.title')} />
      <form className="mdm-panel no-print pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('h.params')} noValidate>
        <SchedulePicker projectId={pid} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); setPick(null); }} onSchedule={(v) => { setScheduleId(v); setPick(null); setKey(null); }} testId="ph" />
        <div className="form-grid">
          <Field label={t('f.type')} name="type"><select value={p.type} onChange={(e) => { setP({ ...p, type: e.target.value }); setPick(null); setKey(null); }} id="ph-type" data-testid="ph-type"><option value="">{t('h.allTypes')}</option>{RES_TYPES.map((k) => <option key={k} value={k}>{t(`r.type.${k}`)}</option>)}</select></Field>
          <Field label={t('h.bucket')} name="bucket"><select value={p.bucket} onChange={(e) => { setP({ ...p, bucket: e.target.value }); setPick(null); }} id="ph-bucket" data-testid="ph-bucket">{['day', 'week', 'month'].map((k) => <option key={k} value={k}>{t(`h.bucket.${k}`)}</option>)}</select></Field>
          <Field label={t('h.dates')} name="dates"><select value={p.dates} onChange={(e) => { setP({ ...p, dates: e.target.value }); setPick(null); }} id="ph-dates" data-testid="ph-dates"><option value="early">{t('h.early')}</option><option value="late">{t('h.late')}</option></select></Field>
          <Field label={t('h.from')} name="from"><input type="date" value={p.from} onChange={(e) => { setP({ ...p, from: e.target.value }); setPick(null); }} id="ph-from" data-testid="ph-from" /></Field>
          <Field label={t('h.to')} name="to"><input type="date" value={p.to} onChange={(e) => { setP({ ...p, to: e.target.value }); setPick(null); }} id="ph-to" data-testid="ph-to" /></Field>
        </div>
        <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'to' ? 'ph-to' : 'ph-from', k === 'to' ? t('h.to') : t('h.from'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ph-error" />
        {h && perms.includes('plan.schedule.export') && <div className="actions">{['xlsx', 'pdf', 'csv'].map((f) => <button key={f} type="button" className="btn" disabled={Boolean(busy) || !ok} aria-busy={busy === f} onClick={() => act.run(f, () => fetchPlanFile(`/schedules/${scheduleId}/histogram/export?${qs}${qs ? '&' : ''}format=${f}`, { name: `resource-histogram-${h.docNo.replace(/[^A-Za-z0-9_-]+/g, '-')}.${f}`, t }), t('bl.fileSaved'))} data-testid={f === 'csv' ? 'ph-export' : `ph-export-${f}`}>{busy === f ? t('cls.working') : t(`h.export.${f}`)}</button>)}</div>}
        {note && <p className="mdm-banner" role="status" data-testid="ph-note">{note}</p>}
      </form>
      {!scheduleId && <p className="muted hr-links" data-testid="ph-choose">{t('h.choose')} <Link to="/plan/schedules">{t('sch.title')}</Link></p>}
      {scheduleId && hq.isPending && <Skeleton label={t('h.title')} rows={4} />}
      {hq.isError && hq.error?.status !== 403 && <ErrorState error={hq.error} onRetry={hq.refetch} />}
      {h && (
        <>
          <AsOf query={hq} t={t} testid="ph-asof" />
          {h.needsCalc && <p className="mdm-banner" role="status" data-testid="ph-stale">{t('act.needsCalc')}</p>}
          <dl className="kv" data-testid="ph-totals">{h.totals.map((x) => <div key={x.type}><dt>{t(`r.type.${x.type}`)}</dt><dd>{t('h.totalLine', { n: x.resources, o: x.over })}</dd></div>)}<div><dt>{t('h.window')}</dt><dd>{fmtDate(h.from)} – {fmtDate(h.to)}</dd></div></dl>
          {h.resources.length === 0 ? <p className="muted" data-testid="ph-empty">{t('h.empty')} <Link to={`/plan/gantt?scheduleId=${scheduleId}`}>{t('g.title')}</Link></p> : (
            <>
              <div className="table-scroll" role="region" aria-label={t('h.resources')} tabIndex={0}><table className="data-table" data-testid="ph-resources"><caption className="sr-only">{t('h.resources')}</caption>
                <thead><tr><th scope="col">{t('f.resource')}</th><th scope="col">{t('f.type')}</th><th scope="col">{t('f.uom')}</th><th scope="col" className="num">{t('h.total')}</th><th scope="col" className="num">{t('h.peak')}</th><th scope="col">{t('h.peakDate')}</th><th scope="col" className="num">{t('h.overDaysCol')}</th><th scope="col">{t('h.availability')}</th><th scope="col" className="num">{t('f.activities')}</th></tr></thead>
                <tbody>{h.resources.map((x) => (
                  <tr key={`${x.type}${x.key}`} aria-current={r === x ? 'true' : undefined} data-testid="ph-res-row" data-over={x.overDays ? '1' : '0'} className={r === x ? 'is-selected' : ''}>
                    <th scope="row"><button type="button" className="btn btn-link" aria-pressed={r === x} onClick={() => { setKey(x.key); setPick(null); }} data-testid="ph-res-pick">{x.label}</button></th><td>{t(`r.type.${x.type}`)}</td><td>{x.uom}</td><td className="num">{fmtN(x.total)}</td><td className="num">{fmtN(x.peak)}</td><td>{fmtDate(x.peakDate)}</td>
                    <td className={`num${x.overDays ? ' field-error' : ''}`}>{x.overDays}</td><td>{x.tracked ? t('h.tracked') : t('h.untracked')}</td><td className="num">{x.activities}</td>
                  </tr>))}</tbody>
                <tfoot><tr><th scope="row" colSpan={3}>{t('h.totalRow', { n: h.resources.length })}</th><td /><td /><td /><td className="num">{h.resources.reduce((a, x) => a + x.overDays, 0)}</td><td /><td /></tr></tfoot>
              </table></div>
              {r && (
                <div className="mdm-panel" data-testid="ph-detail">
                  <h2>{r.label} <span className="muted">({r.uom})</span></h2>
                  <p className="muted pl-legend"><span><span aria-hidden="true" className="pl-key pl-key-demand" /> {t('h.demand')}</span><span><span aria-hidden="true" className="pl-key pl-key-over" /> {t('h.over')}</span>{r.tracked && <span><span aria-hidden="true" className="pl-key pl-key-line" /> {t('h.available')}</span>}</p>
                  <Bars t={t} r={r} buckets={h.buckets} onPick={setPick} picked={pick} />
                  <div className="table-scroll" role="region" aria-label={t('h.bucketsOf', { r: r.label })} tabIndex={0}><table className="data-table" data-testid="ph-buckets"><caption className="sr-only">{t('h.bucketsOf', { r: r.label })}</caption>
                    <thead><tr><th scope="col">{t(`h.bucket.${h.bucket}`)}</th><th scope="col" className="num">{t('h.demand')}</th><th scope="col" className="num">{t('h.available')}</th><th scope="col" className="num">{t('h.peak')}</th><th scope="col" className="num">{t('h.overDaysCol')}</th><th scope="col"><span className="sr-only">{t('h.activities')}</span></th></tr></thead>
                    <tbody>{r.buckets.map((b, i) => (b.demand || b.available ? <tr key={h.buckets[i].key} className={b.over ? 'field-error' : ''}><th scope="row">{h.buckets[i].key}{b.over ? <span className="sr-only"> · {t('h.over')}</span> : null}</th><td className="num">{fmtN(b.demand)}</td><td className="num">{fmtN(b.available)}</td><td className="num">{fmtN(b.peak)}</td><td className="num">{b.overDays}</td><td>{b.demand > 0 && <button type="button" className="btn btn-link" aria-pressed={pick === i} onClick={() => setPick(i)} aria-label={`${t('h.activities')} ${h.buckets[i].key}`} data-testid="ph-drill">{t('h.activities')}</button>}</td></tr> : null))}</tbody>
                    <tfoot><tr><th scope="row">{t('f.total')}</th><td className="num">{fmtN(r.total)}</td><td className="num">{r.tracked ? fmtN(r.buckets.reduce((a, b) => a + (b.available ?? 0), 0)) : '—'}</td><td className="num">{fmtN(r.peak)}</td><td className="num">{r.overDays}</td><td /></tr></tfoot>
                  </table></div>
                  {pick != null && (dq.isPending ? <Skeleton label={t('h.activities')} rows={2} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : (
                    <div data-testid="ph-drill-result">
                      <h3>{t('h.drillTitle', { r: r.label, a: fmtDate(h.buckets[pick].from), b: fmtDate(h.buckets[pick].to) })}</h3>
                      <div className="table-scroll" role="region" aria-label={t('h.activities')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('h.activities')}</caption><thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('f.activity')}</th><th scope="col">{t('f.start')}</th><th scope="col">{t('f.finish')}</th><th scope="col" className="num">{t('r.perDay')}</th><th scope="col" className="num">{t('h.inBucket')}</th></tr></thead>
                        <tbody>{dq.data.rows.map((x) => <tr key={x.activityId} data-testid="ph-drill-row"><th scope="row"><Link to={`/plan/gantt?scheduleId=${scheduleId}&activityId=${x.activityId}`}>{x.code}</Link></th><td>{x.name}</td><td>{fmtDate(x.start)}</td><td>{fmtDate(x.finish)}</td><td className="num">{fmtN(x.perDay)}</td><td className="num">{fmtN(x.qty)}</td></tr>)}</tbody>
                        <tfoot><tr><th scope="row" colSpan={5}>{t('f.total')}</th><td className="num">{fmtN(dq.data.total)}</td></tr></tfoot></table></div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <Capacity t={t} projectId={h.projectId} perms={perms} />
        </>
      )}
    </section>
  );
}
