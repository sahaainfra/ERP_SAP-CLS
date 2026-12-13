import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, can, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { ExportOutcome, FormErrors, Missing, Scroll, Tabs, check, onFields, summary, useAiAct, useExport } from './aiParts.jsx';

// Part 28.03: Forecasts & Anomalies (overview page, UI v3 §3.4) with the Model Back-testing report. Forecasts come from /api/v1/ai/forecasts
// with their range, drivers and the label of every point (actual, calculated, forecast — BR-01); an official forecast needs a model version
// approved by the CFO or the project controls manager; anomalies are statistical outliers for a person to confirm or dismiss.
// P734: each view says its scope (subject, history dates, as-of date, unit) and what is shown of how many; the review note, a new model and a
// reason are checked with a summary; a missing model is said; the back-test export shows its progress and outcome; 44 px targets.

const read = async (path) => (await api.get(path)).data;
const write = (method, path, body) => api[method](path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); const s = p.toString(); return s ? `?${s}` : ''; };
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/ai/forecasts${p.toString() ? `?${p}` : ''}`);
};
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', RETURNED: 'RETURNED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED', BASELINE: 'DRAFT' };
const KIND_TONE = { ACTUAL: 'APPROVED', CALCULATED: 'IN_REVIEW', FORECAST: 'AT_RISK' };
const USE_CASES = ['RATE', 'COLLECTIONS', 'PRODUCTIVITY', 'COMPLETION'];
/** The formatter takes decimals as text (exact); forecasts and metrics are computed numbers, so they go through as strings. */
function useNum() {
  const f = useFormat();
  return { ...f, number: (v, o) => f.number(typeof v === 'number' && !Number.isInteger(v) ? String(v) : v, o) };
}

/** The subject pickers of a use case (item and region, project, project and activity), shared by the forecast and the back-test. */
function SubjectPicker({ useCase, value, onChange, prefix }) {
  const t = useT('af');
  const opts = useQuery({ queryKey: ['af', 'options', value.projectId ?? ''], queryFn: () => read(`/ai/forecasts/options${qs({ projectId: value.projectId })}`), retry: false });
  const o = opts.data;
  if (!o) return opts.error ? <ErrorState error={opts.error} /> : null;
  const set = (patch) => onChange({ ...value, ...patch });
  if (useCase === 'RATE') return <>
    <Field name={`${prefix}-item`} label={`${t('f.item')} *`}><select value={value.itemId ?? ''} onChange={(e) => set({ itemId: e.target.value })}><option value="">{t('f.choose')}</option>{o.items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</select></Field>
    <Field name={`${prefix}-region`} label={t('f.region')}><select value={value.region ?? ''} onChange={(e) => set({ region: e.target.value })}><option value="">{t('f.allRegions')}</option>{o.regions.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
  </>;
  const projects = o.projects[useCase] ?? [];
  return <>
    <Field name={`${prefix}-project`} label={`${t('f.project')}${useCase === 'COLLECTIONS' ? '' : ' *'}`}><select value={value.projectId ?? ''} onChange={(e) => set({ projectId: e.target.value, activityId: '' })}>
      <option value="">{useCase === 'COLLECTIONS' ? t('f.allProjects') : t('f.choose')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>
    {useCase === 'PRODUCTIVITY' && <Field name={`${prefix}-activity`} label={`${t('f.activity')} *`}><select value={value.activityId ?? ''} onChange={(e) => set({ activityId: e.target.value })} disabled={!value.projectId}>
      <option value="">{t('f.choose')}</option>{o.activities.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Field>}
  </>;
}
const ready = (useCase, s) => (useCase === 'RATE' ? Boolean(s.itemId) : useCase === 'PRODUCTIVITY' ? Boolean(s.projectId && s.activityId) : useCase === 'COMPLETION' ? Boolean(s.projectId) : true);

function ForecastView({ search }) {
  const t = useT('af');
  const { number, date } = useNum();
  const [all, setAll] = useState(false);
  const useCase = USE_CASES.includes(search.get('useCase')) ? search.get('useCase') : 'RATE';
  const subject = { itemId: search.get('itemId') ?? '', region: search.get('region') ?? '', projectId: search.get('projectId') ?? '', activityId: search.get('activityId') ?? '' };
  const params = { useCase, ...subject };
  const on = ready(useCase, subject);
  const q = useQuery({ queryKey: ['af', 'forecast', params], queryFn: () => read(`/ai/forecasts${qs(params)}`), enabled: on, retry: false });
  const val = (v) => (v == null ? '—' : number(v, { decimals: useCase === 'COMPLETION' ? 1 : 2 }));
  const picker = <div className="toolbar" data-testid="af-filters">
    <div role="group" aria-label={t('f.useCase')} className="tabs" data-testid="af-use-cases">
      {USE_CASES.map((u) => <button key={u} type="button" aria-pressed={useCase === u} className={`btn${useCase === u ? ' btn-primary' : ''}`} onClick={() => go({ useCase: u === 'RATE' ? '' : u, itemId: '', region: '', activityId: '' })}>{t(`uc.${u}`)}</button>)}
    </div>
    <div className="form-grid"><SubjectPicker useCase={useCase} value={subject} prefix="af" onChange={(v) => go({ itemId: v.itemId, region: v.region, projectId: v.projectId, activityId: v.activityId })} /></div>
  </div>;
  if (!on) return <>{picker}<p className="muted small" role="status" data-testid="af-scope">{t('scope.pick', { uc: t(`uc.${useCase}`) })}</p><EmptyState title={t('pick')} message={t(`pickBody.${useCase}`)} /></>;
  if (q.isPending) return <>{picker}<Skeleton label={t('title')} rows={6} /></>;
  if (q.error?.status === 403) return <>{picker}<EmptyState title={t('hidden')} message={q.error.message} /></>;
  if (q.error?.status === 404) return <>{picker}<EmptyState title={t('gone')} message={q.error.message} /></>;
  if (q.error) return <>{picker}<ErrorState error={q.error} onRetry={q.refetch} /></>;
  const f = q.data;
  const hist = f.history; const fc = f.points.filter((p) => p.kind === 'FORECAST');
  const cats = f.points.map((p) => p.period);
  const lastI = hist.length - 1;
  const per = t(`per.${f.period}`);
  // the scope of what is shown: the subject, the recorded periods and their dates, how far ahead, the as-of date and the unit (BR-01)
  const scope = hist.length ? t('scope.on', { subject: f.subject.label, n: hist.length, per, from: hist[0].period, to: hist.at(-1).period, ahead: fc.length, asOf: date(f.asOf), unit: f.unit })
    : t('scope.none', { subject: f.subject.label, asOf: date(f.asOf), unit: f.unit });
  const rows = all ? f.points : [...hist.slice(-6), ...fc];
  const recShown = rows.filter((p) => p.kind !== 'FORECAST').length;
  const chart = { categories: cats, unit: f.unit, series: [
    { name: t('k.history'), values: f.points.map((p, i) => (i <= lastI ? p.value : null)) },
    { name: t('k.FORECAST'), values: f.points.map((p, i) => (i === lastI ? p.value : i > lastI ? p.value : null)) },
    { name: t('low'), values: f.points.map((p, i) => (i > lastI ? p.low : null)) },
    { name: t('high'), values: f.points.map((p, i) => (i > lastI ? p.high : null)) },
  ] };
  return <>
    {picker}
    <div className="actions-row" data-testid="af-label">
      <StatusBadge status="AT_RISK" label={f.label} />
      {f.official ? <StatusBadge status="APPROVED" label={t('official', { model: `${f.model.code} v${f.model.version}` })} /> : <StatusBadge status="DRAFT" label={t('preview', { method: f.model.methodLabel })} />}
    </div>
    <p className="muted small" role="status" data-testid="af-scope">{scope}</p>
    {f.empty ? <EmptyState title={t('notEnough')} message={f.empty} /> : <>
      <KpiRow testid="af-tiles" label={f.subject.label}>
        <KpiTile testid="af-next" label={t('t.next', { period: f.next?.period ?? '—' })} value={val(f.next?.value)}>{f.next ? t('t.range', { low: val(f.next.low), high: val(f.next.high) }) : null}</KpiTile>
        <KpiTile label={t('t.last', { period: hist.at(-1)?.period ?? '—' })} value={val(hist.at(-1)?.value)}>{t(`k.${hist.at(-1)?.kind ?? 'ACTUAL'}`)}</KpiTile>
        <KpiTile testid="af-mape" label={t('t.mape')} value={f.backtest?.mape != null ? `${number(f.backtest.mape, { decimals: 1 })}%` : '—'} tone={f.backtest?.mape == null ? 'neutral' : f.backtest.mape <= 10 ? 'success' : 'warning'}>{f.backtest ? t('t.backtestNote', { n: f.backtest.n, cover: f.backtest.coverage ?? '—' }) : t('t.noBacktest')}</KpiTile>
        {f.completion?.date !== undefined && <KpiTile testid="af-completion" label={useCase === 'COMPLETION' ? t('t.completion') : t('t.finishRemaining', { qty: val(f.completion.remainingQty) })} value={f.completion.date ? date(f.completion.date) : '—'}>
          {useCase === 'COMPLETION' ? (f.completion.beyond ?? t('t.completionRange', { early: f.completion.early ? date(f.completion.early) : '—', late: f.completion.late ? date(f.completion.late) : t('t.beyond'), sched: f.completion.scheduled ? date(f.completion.scheduled) : '—' })) : t('t.weeksLeft', { n: f.completion.weeksLeft ?? '—' })}</KpiTile>}
      </KpiRow>
      <Card title={t('c.chart', { unit: f.unit })} subtitle={f.subject.label} testid="af-card-chart"><Chart type="line" title={t('c.chart', { unit: f.unit })} data={chart} exportName={`forecast-${useCase.toLowerCase()}`} tableSwitch /></Card>
      <Card title={t('c.drivers')} subtitle={`${f.model.methodLabel} · ${f.useCaseLabel}`} testid="af-card-drivers">
        <ul className="af-drivers" data-testid="af-drivers">{f.drivers.map((d) => <li key={d.name}><span>{d.name}</span>{d.value != null && <strong>{number(d.value, { decimals: 2 })}</strong>}</li>)}</ul>
        <p className="muted small">{t('sources')}: {f.sources.map((s, i) => <span key={s.label}>{i ? ' · ' : ''}<Link to={s.route}>{s.label}</Link></span>)}</p>
      </Card>
      <Card title={t('c.points')} count={{ shown: rows.length, total: f.points.length }} testid="af-card-points"
        menu={f.points.length > rows.length || all ? <button type="button" className="btn" aria-pressed={all} onClick={() => setAll(!all)} data-testid="af-all">{all ? t('c.recent') : t('c.all', { n: f.points.length })}</button> : null}>
        <p className="muted small" data-testid="af-points-count">{t('c.shown', { rec: recShown, recTotal: hist.length, fc: fc.length, per })}</p>
        <Scroll label={t('c.points')}><table className="data-table" data-testid="af-points">
          <caption className="sr-only">{t('c.caption', { subject: f.subject.label, unit: f.unit })}</caption>
          <thead><tr><th>{t('c.period')}</th><th>{t('c.kind')}</th><th className="num">{t('c.valueIn', { unit: f.unit })}</th><th className="num">{t('low')}</th><th className="num">{t('high')}</th></tr></thead>
          <tbody>{rows.map((p) => <tr key={`${p.kind}-${p.period}`} data-kind={p.kind}>
            <td data-label={t('c.period')}>{p.period}</td><td data-label={t('c.kind')}><StatusBadge status={KIND_TONE[p.kind]} label={t(`k.${p.kind}`)} size="sm" /></td>
            <td data-label={t('c.value')} className="num">{val(p.value)}</td><td data-label={t('low')} className="num">{p.low == null ? '—' : val(p.low)}</td><td data-label={t('high')} className="num">{p.high == null ? '—' : val(p.high)}</td>
          </tr>)}</tbody>
        </table></Scroll>
        <p className="muted small">{t('neverActual')}</p>
      </Card>
    </>}
  </>;
}

function Anomalies({ search }) {
  const t = useT('af'); const tf = useT('fin');
  const { number } = useNum();
  const status = search.get('status') ?? 'OPEN'; const kind = search.get('kind') ?? ''; const projectId = search.get('projectId') ?? '';
  const q = useQuery({ queryKey: ['af', 'anomalies', status, kind, projectId], queryFn: () => read(`/ai/anomalies${qs({ status, kind, projectId })}`), retry: false });
  const [review, setReview] = useState(null);
  const [notice, setNotice] = useState(null);
  const act = useAiAct('af');
  const run = useAiAct('af');
  if (q.isPending) return <Skeleton label={t('tab.anomalies')} rows={6} />;
  if (q.error?.status === 403) return <NoPermission what={t('tab.anomalies')} permission="ai.anomaly.view" />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const openAll = Object.values(d.open).reduce((a, b) => a + b, 0);
  const look = async () => { setNotice(null); const r = await run.go(async () => (await write('post', '/ai/anomalies/run')).data); if (r) setNotice(t('ran', { n: r.flagged, c: r.candidates })); };
  const decide = async (e, a) => {
    e.preventDefault(); setNotice(null);
    if (!check(act.setError, { [`af-note-${a.id}`]: review.note.trim().length < 5 ? t('v.note') : null }, summary(tf))) return;
    const r = await act.go(async () => (await write('post', `/ai/anomalies/${a.id}/review`, { outcome: review.outcome, note: review.note.trim() })).data);
    if (r) { setReview(null); setNotice(t(review.outcome === 'CONFIRMED' ? 'a.confirmed' : 'a.dismissed', { subject: a.subject })); }
  };
  const open = (a, outcome) => { act.setError(null); setNotice(null); setReview({ id: a.id, outcome, note: '' }); };
  return <>
    <p className="muted small" role="status" data-testid="af-scope">{t('a.scope', { shown: d.rows.length, total: d.total, status: t(`as.${status}`), kind: kind ? t(`ak.${kind}`) : t('f.allKinds') })} {t('a.visible')}</p>
    <KpiRow testid="af-anomaly-tiles" label={t('tab.anomalies')}>
      <KpiTile testid="af-open-all" label={t('a.openAll')} value={number(openAll, { decimals: 0 })} tone={openAll ? 'warning' : 'success'} to="/ai/forecasts?tab=anomalies">{t('a.openAllNote')}</KpiTile>
      {d.kinds.map((k) => <KpiTile key={k.code} label={t(`ak.${k.code}`)} value={number(d.open[k.code] ?? 0, { decimals: 0 })} tone={d.open[k.code] ? 'warning' : 'success'} to={`/ai/forecasts?tab=anomalies&kind=${k.code}`}>{t('open')}</KpiTile>)}
    </KpiRow>
    <div className="toolbar">
      <Field name="af-status" label={t('f.status')}><select value={status} onChange={(e) => go({ status: e.target.value === 'OPEN' ? '' : e.target.value })}>{['OPEN', 'CONFIRMED', 'DISMISSED', 'ALL'].map((x) => <option key={x} value={x}>{t(`as.${x}`)}</option>)}</select></Field>
      <Field name="af-kind" label={t('f.kind')}><select value={kind} onChange={(e) => go({ kind: e.target.value })}><option value="">{t('f.allKinds')}</option>{d.kinds.map((k) => <option key={k.code} value={k.code}>{t(`ak.${k.code}`)}</option>)}</select></Field>
      {d.canRun && <button type="button" className="btn" onClick={look} disabled={run.busy} aria-busy={run.busy || undefined} data-testid="af-run">{run.busy ? t('running') : t('run')}</button>}
    </div>
    {run.error && <p role="alert" className="field-error" data-testid="af-run-error">{t('runFailed', { why: run.error.form })}</p>}
    {notice && <p role="status" data-testid="af-notice">{notice}</p>}
    <p className="muted small">{t('threshold', { z: d.threshold })}</p>
    {!d.rows.length ? <EmptyState title={t('noAnomalies')} message={t('noAnomaliesBody')} action={d.canRun ? <button type="button" className="btn" onClick={look} disabled={run.busy}>{t('run')}</button> : null} /> :
      <Card title={t('tab.anomalies')} count={{ shown: d.rows.length, total: d.total }} testid="af-card-anomalies">
        <Scroll label={t('tab.anomalies')}><table className="data-table" data-testid="af-anomalies">
          <thead><tr><th>{t('c.kind')}</th><th>{t('c.subject')}</th><th>{t('c.detail')}</th><th className="num">{t('c.score')}</th><th>{t('f.status')}</th><th>{t('c.action')}</th></tr></thead>
          <tbody>{d.rows.map((a) => <tr key={a.id} data-testid="af-anomaly" data-kind={a.kind}>
            <td data-label={t('c.kind')}>{t(`ak.${a.kind}`)}</td><td data-label={t('c.subject')}>{a.route ? <Link to={a.route}>{a.subject}</Link> : a.subject}</td><td data-label={t('c.detail')} className="small">{a.detail}</td>
            <td data-label={t('c.score')} className="num">{a.score == null ? '—' : number(a.score, { decimals: 1 })}</td>
            <td data-label={t('f.status')}><StatusBadge status={a.status === 'OPEN' ? 'AT_RISK' : a.status === 'CONFIRMED' ? 'REJECTED' : 'CANCELLED'} label={t(`as.${a.status}`)} size="sm" />{a.reviewedBy && <div className="muted small">{a.reviewedBy}: {a.note}</div>}</td>
            <td data-label={t('c.action')}>{a.status === 'OPEN' && d.canReview && (review?.id === a.id ? <form className="af-review" noValidate onSubmit={(e) => decide(e, a)} aria-busy={act.busy} data-testid="af-review">
              <FormErrors error={act.error} labels={{ [`af-note-${a.id}`]: t('note') }} testid="af-review-errors" />
              <Field name={`af-note-${a.id}`} label={`${t('note')} *`} hint={t('noteHint')} error={act.error}><input name={`af-note-${a.id}`} required minLength={5} maxLength={500} value={review.note} onChange={(e) => setReview({ ...review, note: e.target.value })} /></Field>
              <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy}>{act.busy ? t('saving') : t(review.outcome === 'CONFIRMED' ? 'confirm' : 'dismiss')}</button><button type="button" className="btn" onClick={() => { setReview(null); act.setError(null); }}>{t('cancel')}</button></div>
            </form> : <div className="actions-row">
              <button type="button" className="btn" onClick={() => open(a, 'CONFIRMED')} aria-describedby={`af-subj-${a.id}`} data-testid="af-confirm">{t('confirm')}</button>
              <button type="button" className="btn" onClick={() => open(a, 'DISMISSED')} aria-describedby={`af-subj-${a.id}`}>{t('dismiss')}</button>
              <span id={`af-subj-${a.id}`} hidden>{a.subject}</span>
            </div>)}</td>
          </tr>)}</tbody>
        </table></Scroll>
      </Card>}
  </>;
}

function ModelDetail({ id }) {
  const t = useT('af'); const tf = useT('fin');
  const { number, dateTime } = useNum();
  const session = useSession();
  const q = useQuery({ queryKey: ['af', 'model', id], queryFn: () => read(`/ai/models/${id}`), retry: false });
  const [subject, setSubject] = useState({});
  const [why, setWhy] = useState('');
  const [format, setFormat] = useState('xlsx');
  const [notice, setNotice] = useState(null);
  const act = useAiAct('af');
  const xp = useExport();
  if (q.isPending) return <Skeleton label={t('m.detail')} rows={6} />;
  if (q.error?.status === 404) return <Missing title={t('m.missing')} body={t('m.missingBody')} back={t('back')} onBack={() => go({ id: '' })} />;
  if (q.error?.status === 403) return <NoPermission what={t('m.detail')} permission="ai.model.view" />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const m = q.data; const bt = m.backtest;
  const body = (x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, k === 'region' ? v : Number(v)]));
  const run = async (path, payload, done) => {
    setNotice(null);
    const res = await act.go(async () => (await write('post', `/ai/models/${id}${path}`, payload)).data);
    if (!res) return;
    setWhy(''); setNotice(done);
    if (res.id && String(res.id) !== String(id)) go({ id: res.id });
  };
  const withReason = (path, done) => { if (check(act.setError, { 'af-why': why.trim().length < 5 ? t('v.reason') : null }, summary(tf))) run(path, { reason: why.trim() }, done); };
  const canExport = can(session.data, 'ai.forecast.export');
  return <Card title={`${m.name} · v${m.version}`} subtitle={`${m.docNo} · ${m.code} · ${m.useCaseLabel}`} testid="af-model" menu={<button type="button" className="btn" onClick={() => go({ id: '' })}>{t('back')}</button>}>
    <div className="actions-row"><StatusBadge status={TONE[m.status]} label={t(`st.${m.status}`)} />{m.official && <StatusBadge status="APPROVED" label={t('m.official')} />}</div>
    <FormErrors error={act.error} labels={{ 'af-why': t('m.reason') }} testid="af-model-errors" />
    <dl className="kv"><dt>{t('m.method')}</dt><dd>{m.methodLabel}</dd><dt>{t('m.params')}</dt><dd><code>{JSON.stringify(m.params)}</code></dd><dt>{t('m.horizon')}</dt><dd>{m.horizon}</dd>
      {m.approvedBy && <><dt>{t('m.approved')}</dt><dd>{m.approvedBy} · {dateTime(m.approvedAt)}</dd></>}</dl>
    <p className="muted small" data-testid="af-provenance">{t('m.provenance')}</p>
    <h3>{t('b.title')}</h3>
    {m.can.backtest && <form className="form-grid" data-testid="af-backtest-form" aria-busy={act.busy} onSubmit={(e) => { e.preventDefault(); run('/backtest', body(subject), t('b.doneNotice')); }}>
      <SubjectPicker useCase={m.useCase} value={subject} prefix="af-bt" onChange={setSubject} />
      <div className="actions-row"><button type="submit" className="btn" disabled={act.busy || !ready(m.useCase, subject)} data-testid="af-backtest">{act.busy ? t('working') : t('b.run')}</button></div>
    </form>}
    {!bt ? <p className="muted">{t('b.none')}</p> : <>
      <KpiRow testid="af-backtest-tiles" label={t('b.title')}>
        <KpiTile label={t('forecasts.mae')} value={number(bt.mae, { decimals: 2 })}>{t('b.naive', { v: bt.naive?.mae ?? '—' })}</KpiTile>
        <KpiTile testid="af-bt-mape" label={t('forecasts.mape')} value={bt.mape == null ? '—' : `${number(bt.mape, { decimals: 1 })}%`} tone={bt.mape != null && bt.mape <= 10 ? 'success' : 'warning'}>{t('b.points', { n: bt.n })}</KpiTile>
        <KpiTile label={t('forecasts.rmse')} value={number(bt.rmse, { decimals: 2 })}>{t('b.bias', { v: bt.bias })}</KpiTile>
        <KpiTile label={t('b.coverage')} value={bt.coverage == null ? '—' : `${number(bt.coverage, { decimals: 1 })}%`}>{t('b.skill', { v: bt.skill == null ? '—' : `${Math.round(bt.skill * 100)}%` })}</KpiTile>
      </KpiRow>
      <p className="muted small" data-testid="af-bt-scope">{t('b.on', { subject: bt.subject, at: dateTime(bt.at) })} · {t('b.rows', { n: bt.rows.length, from: bt.rows[0]?.period ?? '—', to: bt.rows.at(-1)?.period ?? '—' })}</p>
      <Scroll label={t('b.title')}><table className="data-table" data-testid="af-backtest-rows">
        <thead><tr><th>{t('c.period')}</th><th className="num">{t('k.ACTUAL')}</th><th className="num">{t('b.oneStep')}</th><th className="num">{t('b.error')}</th><th className="num">{t('low')}</th><th className="num">{t('high')}</th></tr></thead>
        <tbody>{bt.rows.map((r) => <tr key={r.period}><td data-label={t('c.period')}>{r.period}</td><td data-label={t('k.ACTUAL')} className="num">{number(r.actual, { decimals: 2 })}</td><td data-label={t('b.oneStep')} className="num">{number(r.forecast, { decimals: 2 })}</td>
          <td data-label={t('b.error')} className="num">{number(r.error, { decimals: 2 })}</td><td data-label={t('low')} className="num">{r.low == null ? '—' : number(r.low, { decimals: 2 })}</td><td data-label={t('high')} className="num">{r.high == null ? '—' : number(r.high, { decimals: 2 })}</td></tr>)}</tbody>
      </table></Scroll>
      {canExport && <>
        <div className="actions-row"><label className="sr-only" htmlFor="af-format">{t('format')}</label><select id="af-format" value={format} onChange={(e) => setFormat(e.target.value)}>{['xlsx', 'csv', 'pdf'].map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}</select>
          <button type="button" className="btn" onClick={() => xp.get(() => downloadReport(`/api/v1/ai/models/${id}/backtest/export?format=${format}`, `backtest.${format}`), t('b.exported', { n: bt.rows.length, f: format.toUpperCase() }))} disabled={xp.busy} aria-busy={xp.busy || undefined} aria-describedby="af-bt-export-note" data-testid="af-bt-export">{xp.busy ? t('exporting') : t('export')}</button></div>
        <p className="muted small" id="af-bt-export-note">{t('b.exportNote', { n: bt.rows.length, subject: bt.subject })}</p>
        <ExportOutcome x={xp} testid="af-bt-export-outcome" />
      </>}
    </>}
    {notice && <p role="status" data-testid="af-model-notice">{notice}</p>}
    <div className="actions-row">
      {m.can.submit && <button type="button" className="btn btn-primary" onClick={() => run('/submit', undefined, t('m.submittedNotice'))} disabled={act.busy || !bt} aria-describedby={bt ? undefined : 'af-submit-note'} data-testid="af-submit">{t('m.submit')}</button>}
      {m.approval?.taskId && <Link to={`/workflow/tasks?task=${m.approval.taskId}`}>{t('m.openTask')}</Link>}
    </div>
    {m.can.submit && !bt && <p className="muted small" id="af-submit-note">{t('m.submitNote')}</p>}
    {(m.can.retire || m.can.amend) && <form className="form-grid" noValidate onSubmit={(e) => e.preventDefault()} aria-busy={act.busy}>
      <Field name="af-why" label={t('m.reason')} hint={t('m.reasonHint')} error={act.error}><input name="af-why" minLength={5} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
      <div className="actions-row">
        {m.can.retire && <button type="button" className="btn" disabled={act.busy} onClick={() => withReason('/retire', t('m.retiredNotice'))} data-testid="af-retire">{t('m.retire')}</button>}
        {m.can.amend && <button type="button" className="btn" disabled={act.busy} onClick={() => withReason('/amend', t('m.amendedNotice'))} data-testid="af-amend">{t('m.amend')}</button>}
      </div>
    </form>}
  </Card>;
}

const MODEL_FIELDS = { code: 'af-code', name: 'af-name', useCase: 'af-uc', method: 'af-method', horizon: 'af-horizon' };

function Models({ search }) {
  const t = useT('af'); const tf = useT('fin');
  const { number } = useNum();
  const q = useQuery({ queryKey: ['af', 'models'], queryFn: () => read('/ai/models'), retry: false });
  const [form, setForm] = useState(null);
  const act = useAiAct('af');
  // a code already used for another forecast comes back as one message (422): it is said at the code
  const error = useMemo(() => (act.error?.status === 422 && /use another code/i.test(act.error.form ?? '') ? { ...act.error, form: summary(tf)(1), fields: { 'af-code': act.error.form } }
    : onFields(act.error, { ...MODEL_FIELDS, ...Object.fromEntries(Object.keys(form?.params ?? {}).map((k) => [`params.${k}`, `af-p-${k}`])) })), [act.error, form, tf]);
  const id = search.get('id');
  if (id) return <ModelDetail id={id} />;
  if (q.isPending) return <Skeleton label={t('tab.models')} rows={5} />;
  if (q.error?.status === 403) return <NoPermission what={t('tab.models')} permission="ai.model.view" />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const method = d.methods.find((x) => x.code === form?.method);
  const labels = { 'af-code': t('m.code'), 'af-name': t('m.name'), 'af-uc': t('f.useCase'), 'af-method': t('m.method'), 'af-horizon': t('m.horizon'), ...Object.fromEntries(Object.keys(method?.params ?? {}).map((k) => [`af-p-${k}`, t(`p.${k}`)])) };
  const save = async (e) => {
    e.preventDefault();
    const params = Object.entries(method?.params ?? {}).map(([k, [, min, max]]) => [k, form.params[k] ?? '', min, max]);
    if (!check(act.setError, {
      'af-code': /^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(form.code.trim()) ? null : t('v.code'),
      'af-name': form.name.trim().length >= 3 ? null : t('v.name'),
      ...Object.fromEntries(params.map(([k, v, min, max]) => [`af-p-${k}`, v === '' || (Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max) ? null : t('v.between', { min, max })])),
      'af-horizon': Number.isInteger(Number(form.horizon)) && Number(form.horizon) >= 1 && Number(form.horizon) <= 24 && form.horizon !== '' ? null : t('v.horizon'),
    }, summary(tf))) return;
    const res = await act.go(async () => (await write('post', '/ai/models', { code: form.code.trim().toUpperCase(), name: form.name.trim(), useCase: form.useCase, method: form.method, horizon: Number(form.horizon),
      params: Object.fromEntries(params.filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])) })).data);
    if (res) { setForm(null); go({ id: res.id }); }
  };
  return <>
    <p className="muted small" role="status" data-testid="af-scope">{t('m.scope', { n: d.rows.length, official: d.rows.filter((m) => m.official).length })}</p>
    {d.canCreate && !form && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setForm({ code: '', name: '', useCase: 'RATE', method: 'REGRESSION', params: {}, horizon: '6' }); }} data-testid="af-new-model">{t('m.new')}</button>}
    {form && <Card title={t('m.new')} testid="af-model-form"><form className="form-grid" noValidate onSubmit={save} aria-busy={act.busy}>
      <FormErrors error={error} labels={labels} testid="af-model-form-errors" />
      <Field name="af-code" label={`${t('m.code')} *`} hint={t('m.codeHint')} error={error}><input name="af-code" required maxLength={40} autoCapitalize="characters" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
      <Field name="af-name" label={`${t('m.name')} *`} error={error}><input name="af-name" required minLength={3} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field name="af-uc" label={`${t('f.useCase')} *`} error={error}><select name="af-uc" value={form.useCase} onChange={(e) => setForm({ ...form, useCase: e.target.value })}>{USE_CASES.map((u) => <option key={u} value={u}>{t(`uc.${u}`)}</option>)}</select></Field>
      <Field name="af-method" label={`${t('m.method')} *`} error={error}><select name="af-method" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value, params: {} })}>{d.methods.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
      {Object.entries(method?.params ?? {}).map(([k, [def, min, max]]) => <Field key={k} name={`af-p-${k}`} label={t(`p.${k}`)} hint={t('m.between', { min, max, def })} error={error}>
        <input name={`af-p-${k}`} type="number" inputMode="decimal" step="any" min={min} max={max} placeholder={String(def)} value={form.params[k] ?? ''} onChange={(e) => setForm({ ...form, params: { ...form.params, [k]: e.target.value } })} /></Field>)}
      <Field name="af-horizon" label={`${t('m.horizon')} *`} hint={t('m.horizonHint')} error={error}><input name="af-horizon" type="number" inputMode="numeric" min={1} max={24} value={form.horizon} onChange={(e) => setForm({ ...form, horizon: e.target.value })} /></Field>
      <p className="muted small">{t('m.draftNote')}</p>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy}>{act.busy ? t('saving') : t('save')}</button><button type="button" className="btn" onClick={() => { setForm(null); act.setError(null); }}>{t('cancel')}</button></div>
    </form></Card>}
    {!d.rows.length ? <EmptyState title={t('m.none')} message={t('m.noneBody')} /> : <Card title={t('tab.models')} count={{ shown: d.rows.length, total: d.rows.length }} testid="af-card-models">
      <Scroll label={t('tab.models')}><table className="data-table" data-testid="af-models">
        <thead><tr><th>{t('m.code')}</th><th>{t('f.useCase')}</th><th>{t('m.method')}</th><th>{t('f.status')}</th><th className="num">{t('forecasts.mape')}</th></tr></thead>
        <tbody>{d.rows.map((m) => <tr key={m.id} data-testid="af-model-row"><td data-label={t('m.code')}><Link to={`/ai/forecasts?tab=models&id=${m.id}`}>{m.code} v{m.version}</Link></td><td data-label={t('f.useCase')}>{t(`uc.${m.useCase}`)}</td>
          <td data-label={t('m.method')}>{m.methodLabel}</td><td data-label={t('f.status')}><StatusBadge status={TONE[m.status]} label={m.official ? t('m.official') : t(`st.${m.status}`)} size="sm" /></td>
          <td data-label={t('forecasts.mape')} className="num">{m.backtest?.mape == null ? '—' : `${number(m.backtest.mape, { decimals: 1 })}%`}</td></tr>)}</tbody>
      </table></Scroll>
    </Card>}
  </>;
}

export function ForecastsPage() {
  const t = useT('af');
  const session = useSession();
  const search = useSearch();
  usePageTitle(t('title'));
  const tabs = ['forecasts', ...(can(session.data, 'ai.anomaly.view') ? ['anomalies'] : []), ...(can(session.data, 'ai.model.view') ? ['models'] : [])];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'forecasts';
  return <section aria-labelledby="af-h" className="fin-page fin-masters ai-fc" data-testid="af-page">
    <PageHeader id="af-h" title={t('title')} subtitle={t('subtitle')} />
    <div data-testid="af-tabs"><Tabs prefix="af" label={t('title')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'forecasts' ? '' : k, id: '', status: '', kind: '' })} /></div>
    <div id="af-panel" role="tabpanel" aria-labelledby={`af-tab-${tab}`}>
      {tab === 'forecasts' && <ForecastView search={search} />}
      {tab === 'anomalies' && <Anomalies search={search} />}
      {tab === 'models' && <Models search={search} />}
    </div>
  </section>;
}
