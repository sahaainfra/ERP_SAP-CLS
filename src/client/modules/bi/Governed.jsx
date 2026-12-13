// PACK-62 (27.01-27.03, ADR-816): governed reports. The datasets the person may use, their certification (maker-checker) and snapshots, a
// builder that runs only certified datasets (live or as of a captured month), saved reports, and schedules delivered through the outbound
// gateway with their delivery log. The server limits every row to the person's scope of the dataset's source permission.
// P729: the page says its scope and units; a run, a save, a certification and a schedule are checked as the server checks them, in a summary
// that takes the focus and keeps what was typed, show that they run and say what they did; a month without a snapshot is said at its field
// (no data, not zero); a result says its rows, its page and its version, adds up its measures and pages through the server's total; a saved
// report opens at its own address (the link of a scheduled delivery, /bi/governed?report=<id>), and Back returns to the list; a delete asks
// first; a version conflict (409) or a request decided elsewhere (422) offers Reload. Every action is the shared runner of biParts.
import { reportSourcePermissions } from '../../../shared/governedAccess.js';
import { hasRoutePermission } from '../../platform/access/index.js';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card, Section } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { FormErrors, Scroll, check, summary, useAct } from './biParts.jsx';

const G = '/bi/governed';
const PAGE_SIZE = 50;
const ROLE = /^[A-Z][A-Z0-9-]{1,19}$/;
const read = async (path) => (await api.get(path)).data;
const once = () => ({ headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
/** Paise (an integer) as a rupee string, without floating point. */
const rupees = (paise) => {
  const n = Number(paise ?? 0); const sign = n < 0 ? '-' : ''; const a = Math.abs(n);
  return `${sign}${Math.trunc(a / 100)}.${String(a % 100).padStart(2, '0')}`;
};

function useCell() {
  const { money, number } = useFormat();
  return (column, value) => (column.kind !== 'measure' ? (value ?? '—') : column.unit === 'paise' ? money(rupees(value)) : number(String(value ?? 0)));
}
/** A server code said in words when the catalogue has it (a status of a schedule or a delivery); otherwise the code itself. */
function useCode() {
  const t = useT('bi');
  return (prefix, code) => { const k = `${prefix}.${code}`; const v = t(k); return v === k ? code : v; };
}
const reloadOf = (t, act, testid) => ([409, 422].includes(act.error?.status) ? <button type="button" className="btn" onClick={() => act.reload()} data-testid={testid}>{t('governed.reload')}</button> : null);

/** A run's rows: its count, page, version and month; the measures added up for the rows shown; the pages of the server's total. */
function Result({ result, testid = 'governed-result', label, onPage }) {
  const t = useT('bi'); const { dateTime } = useFormat();
  const cell = useCell();
  if (!result) return null;
  const pages = Math.max(1, Math.ceil(result.total / (result.pageSize || PAGE_SIZE)));
  const measures = result.columns.filter((c) => c.kind === 'measure');
  const dims = result.columns.filter((c) => c.kind !== 'measure');
  const sums = Object.fromEntries(measures.map((c) => [c.key, result.rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0)]));
  const head = (c) => `${c.label}${c.unit === 'paise' ? ' (₹)' : ''}`;
  const when = result.asOf ? t('governed.asOfCaptured', { month: result.asOf, at: result.capturedAt ? dateTime(result.capturedAt) : '—' }) : t('governed.live');
  return <div className="stack-sm" data-testid={testid}>
    <p className="muted" data-testid={`${testid}-meta`}>{t('governed.resultOf', { total: result.total, version: result.datasetVersion })} · {when}{pages > 1 ? ` · ${t('governed.pageOf', { page: result.page, pages })}` : ''}</p>
    {result.rows.length === 0 ? <EmptyState title={t('governed.noRows')} message={t('governed.noRowsBody')} /> : <Scroll label={label}><table className="data-table">
      <thead><tr>{result.columns.map((c) => <th key={c.key} scope="col" className={c.kind === 'measure' ? 'num' : undefined}>{head(c)}</th>)}</tr></thead>
      <tbody>{result.rows.map((r, i) => <tr key={i}>{result.columns.map((c) => <td key={c.key} data-label={head(c)} className={c.kind === 'measure' ? 'num' : undefined}>{cell(c, r[c.key])}</td>)}</tr>)}</tbody>
      {dims.length > 0 && result.rows.length > 1 && <tfoot><tr data-testid={`${testid}-total`}>
        {dims.map((c, i) => (i === 0 ? <th key={c.key} scope="row" data-label={c.label}>{t('governed.totalOf', { n: result.rows.length })}</th> : <td key={c.key} />))}
        {measures.map((c) => <td key={c.key} data-label={head(c)} className="num">{cell(c, sums[c.key])}</td>)}
      </tr></tfoot>}
    </table></Scroll>}
    {pages > 1 && onPage && <nav className="actions-row" aria-label={t('governed.pages')}>
      <button type="button" className="btn" disabled={result.page <= 1} onClick={() => onPage(result.page - 1)}>{t('pages.previous')}</button>
      <span>{t('governed.pageOf', { page: result.page, pages })}</span>
      <button type="button" className="btn" disabled={result.page >= pages} onClick={() => onPage(result.page + 1)}>{t('pages.next')}</button>
    </nav>}
  </div>;
}

function Certification({ dataset, session }) {
  const t = useT('bi'); const tf = useT('fin');
  const code = dataset.code;
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [done, setDone] = useState(null);
  const requests = useQuery({ queryKey: ['bi', 'governed', 'cert', code], queryFn: () => read(`${G}/datasets/${code}/certification`), retry: false });
  const send = useAct(); const act = useAct();
  const pending = requests.data?.find((r) => r.status === 'SUBMITTED');
  const role = pending?.chain[pending.currentStep - 1];
  const mine = pending && session?.user === pending.requestedBy;
  const canDecide = pending && !mine && role?.split('|').some((r) => session?.roles?.includes(r));
  const submit = async (e) => {
    e.preventDefault(); setDone(null);
    const text = reason.trim();
    if (!check(send.setError, { reason: (text.length < 5 || text.length > 500) && t('governed.v.reason') }, summary(tf))) return;
    if (await send.go(() => api.post(`${G}/datasets/${code}/certification`, { certify: !dataset.certified, reason: text }, once()))) {
      setReason(''); setDone(t(dataset.certified ? 'governed.done.revocation' : 'governed.done.certification', { dataset: dataset.label }));
    }
  };
  const decide = async (e) => {
    e.preventDefault(); setDone(null);
    const action = e.nativeEvent.submitter?.value ?? 'approve';
    if (!check(act.setError, { comment: action !== 'approve' && comment.trim().length < 5 && t('governed.v.comment') }, summary(tf))) return;
    if (await act.go(() => api.post(`${G}/certification-requests/${pending.id}/decision`, { action, version: pending.version, ...(comment.trim() ? { comment: comment.trim() } : {}) }, once()))) {
      setComment(''); setDone(t(`governed.done.${action}`, { title: pending.title ?? dataset.label }));
    }
  };
  return <div className="stack-sm">
    <h4>{t('governed.certification')}</h4>
    {requests.isPending && <Skeleton label={t('governed.certification')} />}
    {requests.error && <ErrorState error={requests.error} onRetry={requests.refetch} />}
    {done && <p role="status" data-testid={`gov-done-${code}`}>{done}</p>}
    {pending ? <>
      <p data-testid={`gov-waiting-${code}`}>{t('governed.pending', { by: pending.requestedBy, reason: pending.reason ?? '' })}{' '}
        {mine ? t('governed.yours') : !canDecide ? t('governed.notYours', { role: role?.split('|').join(' / ') ?? '' }) : null}</p>
      {canDecide && <form noValidate onSubmit={decide} className="stack-sm">
        <Field name="comment" label={t('governed.comment')} error={act.error}>
          <input name="comment" value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} data-testid={`gov-comment-${code}`} />
        </Field>
        <FormErrors error={act.error} labels={{ comment: t('governed.comment') }} testid={`gov-decide-errors-${code}`} action={reloadOf(t, act, `gov-reload-${code}`)} />
        <div className="actions-row">
          <button className="btn btn-primary" value="approve" disabled={act.busy} aria-busy={act.busy || undefined} data-testid={`gov-approve-${code}`}>{t('governed.approve')}</button>
          <button className="btn" value="reject" disabled={act.busy} data-testid={`gov-reject-${code}`}>{t('governed.reject')}</button>
        </div>
      </form>}
    </> : requests.isSuccess && <form noValidate onSubmit={submit} className="stack-sm">
      <Field name="reason" label={t('governed.reason')} error={send.error}>
        <input name="reason" required value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid={`gov-reason-${code}`} />
      </Field>
      <p className="muted small">{t('governed.reasonHint')}</p>
      <FormErrors error={send.error} labels={{ reason: t('governed.reason') }} testid={`gov-request-errors-${code}`} action={reloadOf(t, send, `gov-reload-${code}`)} />
      <div className="actions-row"><button className="btn" disabled={send.busy} aria-busy={send.busy || undefined} data-testid={`gov-request-${code}`}>
        {send.busy ? t('governed.sending') : dataset.certified ? t('governed.requestRevoke') : t('governed.requestCertify')}</button></div>
    </form>}
  </div>;
}

function Builder({ datasets }) {
  const t = useT('bi'); const tf = useT('fin');
  const certified = datasets.filter((d) => d.certified);
  const [code, setCode] = useState(certified[0]?.code ?? '');
  const dataset = certified.find((d) => d.code === code);
  const [dims, setDims] = useState([]);
  const [measures, setMeasures] = useState([]);
  const [asOf, setAsOf] = useState('');
  const [name, setName] = useState('');
  const [result, setResult] = useState(null);
  const [saved, setSaved] = useState(null);
  const run = useAct(); const save = useAct();
  const definition = { dimensions: dims, measures, filters: {} };
  const go = async (page = 1) => {
    setSaved(null);
    if (!check(run.setError, { measures: !measures.length && t('governed.v.measures'), asOf: asOf && !/^\d{4}-(0[1-9]|1[0-2])$/.test(asOf) && t('governed.v.month') }, summary(tf))) return;
    const r = await run.go(async () => (await api.post(`${G}/query`, { dataset: code, ...definition, page, pageSize: PAGE_SIZE, ...(asOf ? { asOf } : {}) })).data);
    setResult(r);
  };
  const keep = async (e) => {
    e.preventDefault(); setSaved(null);
    const n = name.trim();
    if (!check(save.setError, { name: (!n || n.length > 80) && t('governed.v.name') }, summary(tf))) return;
    if (await save.go(() => api.post(`${G}/reports`, { name: n, dataset: code, definition }, once()))) { setName(''); setSaved(t('governed.done.saved', { name: n })); }
  };
  if (!certified.length) return <EmptyState title={t('governed.noCertified')} message={t('governed.noCertifiedBody')} />;
  const toggle = (list, set, k) => { set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]); setResult(null); };
  // a month the server has no snapshot of (404) is said at the month: no data, not zero
  const runError = run.error?.status === 404 && asOf ? { ...run.error, fields: { asOf: run.error.form } } : run.error;
  return <div className="stack">
    <form noValidate className="stack" onSubmit={(e) => { e.preventDefault(); go(1); }} data-testid="gov-builder">
      <Field name="dataset" label={t('governed.dataset')}>
        <select name="dataset" value={code} onChange={(e) => { setCode(e.target.value); setDims([]); setMeasures([]); setResult(null); run.setError(null); }}>
          {certified.map((d) => <option key={d.code} value={d.code}>{d.label} (v{d.version})</option>)}
        </select>
      </Field>
      {dataset && <>
        <fieldset><legend>{t('governed.dimensions')}</legend>{dataset.dimensions.map((d) => <label key={d.key} className="check">
          <input type="checkbox" name="dimensions" checked={dims.includes(d.key)} disabled={!dims.includes(d.key) && dims.length >= 4} onChange={() => toggle(dims, setDims, d.key)} />{d.label}</label>)}
          {dims.length >= 4 && <p className="muted small" data-testid="gov-dims-full">{t('governed.dimsFull')}</p>}</fieldset>
        <fieldset aria-invalid={Boolean(runError?.fields?.measures) || undefined} aria-describedby={runError?.fields?.measures ? 'gov-measures-err' : undefined}>
          <legend>{t('governed.measures')}</legend>{dataset.measures.map((m) => <label key={m.key} className="check">
            <input type="checkbox" name="measures" checked={measures.includes(m.key)} onChange={() => toggle(measures, setMeasures, m.key)} />{m.label}{m.unit === 'paise' ? ' (₹)' : ''}</label>)}
          {runError?.fields?.measures && <p className="field-error" id="gov-measures-err">{runError.fields.measures}</p>}
        </fieldset>
        <Field name="asOf" label={t('governed.asOfMonth')} error={runError}>
          <input type="month" name="asOf" value={asOf} aria-describedby="gov-asof-hint" onChange={(e) => { setAsOf(e.target.value); setResult(null); }} />
        </Field>
        <p className="muted small" id="gov-asof-hint">{t('governed.asOfHint')}</p>
        <FormErrors error={runError} labels={{ measures: t('governed.measures'), asOf: t('governed.asOfMonth') }} testid="gov-run-errors" />
        <div className="actions-row">
          <button type="submit" className="btn btn-primary" disabled={run.busy} aria-busy={run.busy || undefined} data-testid="gov-run">{run.busy ? t('governed.running') : t('governed.run')}</button>
        </div>
      </>}
    </form>
    {dataset && <Result result={result} label={t('governed.resultOfDataset', { dataset: dataset.label })} onPage={go} />}
    {result && asOf && <p className="muted" data-testid="gov-save-live">{t('governed.saveLive')}</p>}
    {result && !asOf && <form noValidate className="stack-sm" onSubmit={keep}>
      <Field name="name" label={t('governed.reportName')} error={save.error}>
        <input name="name" required value={name} maxLength={80} onChange={(e) => setName(e.target.value)} data-testid="gov-name" />
      </Field>
      <FormErrors error={save.error} labels={{ name: t('governed.reportName') }} testid="gov-save-errors" />
      <div className="actions-row"><button className="btn" disabled={save.busy} aria-busy={save.busy || undefined} data-testid="gov-save">{save.busy ? t('governed.saving') : t('governed.save')}</button></div>
    </form>}
    {saved && <p role="status" data-testid="gov-saved">{saved}</p>}
  </div>;
}

/** A saved report opened at its own address (?report=<id>): it runs as the person who opens it; Back returns to the list. */
function OpenReport({ id, reports }) {
  const t = useT('bi');
  const [page, setPage] = useState(1);
  const head = useRef(null);
  const run = useQuery({ queryKey: ['bi', 'governed', 'run', id, page], queryFn: async () => (await api.post(`${G}/reports/${id}/run`, { page, pageSize: PAGE_SIZE })).data, retry: false });
  useEffect(() => { if (run.isSuccess || run.isError) head.current?.focus(); }, [run.isSuccess, run.isError]);
  const name = run.data?.report?.name ?? reports?.find((r) => r.id === id)?.name ?? `#${id}`;
  const close = <button type="button" className="btn" onClick={() => navigateTo(G)} data-testid="gov-close">{t('governed.close')}</button>;
  return <div className="stack-sm" data-testid="gov-open">
    <h3 tabIndex={-1} ref={head}>{t('governed.openOf', { name })}</h3>
    {run.isPending && <Skeleton label={t('governed.openOf', { name })} />}
    {run.error?.status === 404 && <EmptyState title={t('governed.notFound')} message={t('governed.notFoundBody')} action={close} />}
    {run.error?.status === 409 && <div className="fin-error-summary" role="alert" data-testid="gov-open-conflict"><p>{run.error.message}</p></div>}
    {run.error && ![404, 409].includes(run.error.status) && <ErrorState error={run.error} onRetry={run.refetch} />}
    {run.data && <>
      <p className="muted">{run.data.report.dataset} v{run.data.report.datasetVersion}{run.data.report.mine ? '' : ` · ${t('governed.sharedBy', { owner: run.data.report.owner })}`}</p>
      <Result result={run.data} testid="gov-open-result" label={t('governed.openOf', { name })} onPage={setPage} />
    </>}
    {run.error?.status !== 404 && <div className="actions-row">{close}</div>}
  </div>;
}

function SavedReports({ reports, open }) {
  const t = useT('bi');
  const [asking, setAsking] = useState(null);
  const [done, setDone] = useState(null);
  const remove = useAct();
  if (!reports.length) return <EmptyState title={t('governed.noReports')} message={t('governed.noReportsBody')} />;
  const drop = async (r) => {
    setDone(null);
    if (await remove.go(() => api.delete(`${G}/reports/${r.id}?version=${r.version}`))) { setAsking(null); setDone(t('governed.done.deleted', { name: r.name })); if (open === r.id) navigateTo(G); }
  };
  return <div className="stack-sm">
    <ul className="stack-sm" data-testid="gov-saved-list">{reports.map((r) => <li key={r.id} className="stack-sm">
      <div className="actions-row">
        <strong>{r.name}</strong> <span className="muted">{r.dataset} v{r.datasetVersion}{r.mine ? '' : ` · ${t('governed.sharedBy', { owner: r.owner })}`}{r.current ? '' : ` · ${t('governed.outdated')}`}</span>
      </div>
      <div className="actions-row">
        <button type="button" className="btn" aria-current={open === r.id || undefined} aria-label={t('governed.runOf', { name: r.name })}
          onClick={() => navigateTo(`${G}?report=${r.id}`)} data-testid={`gov-open-${r.id}`}>{t('governed.run')}</button>
        {r.mine && asking !== r.id && <button type="button" className="btn" aria-label={t('governed.deleteOf', { name: r.name })} onClick={() => { setAsking(r.id); remove.setError(null); }} data-testid={`gov-delete-${r.id}`}>{t('governed.delete')}</button>}
      </div>
      {asking === r.id && <div className="stack-sm" role="group" aria-label={t('governed.deleteOf', { name: r.name })}>
        <p>{t('governed.deleteAsk', { name: r.name })}</p>
        <div className="actions-row">
          <button type="button" className="btn btn-danger" disabled={remove.busy} aria-busy={remove.busy || undefined} onClick={() => drop(r)} data-testid={`gov-delete-yes-${r.id}`}>{t('governed.deleteYes')}</button>
          <button type="button" className="btn" onClick={() => setAsking(null)}>{t('governed.keep')}</button>
        </div>
      </div>}
    </li>)}</ul>
    <FormErrors error={remove.error} testid="gov-delete-errors" action={reloadOf(t, remove, 'gov-delete-reload')} />
    {done && <p role="status" data-testid="gov-deleted">{done}</p>}
  </div>;
}

function Schedules({ reports, session }) {
  const t = useT('bi'); const tf = useT('fin'); const { dateTime } = useFormat(); const said = useCode();
  const list = useQuery({ queryKey: ['bi', 'governed', 'schedules'], queryFn: () => read(`${G}/schedules`) });
  const [open, setOpen] = useState(null);
  const deliveries = useQuery({ queryKey: ['bi', 'governed', 'deliveries', open], queryFn: () => read(`${G}/schedules/${open}/deliveries`), enabled: Boolean(open) });
  const mine = reports.filter((r) => r.mine);
  const [form, setForm] = useState({ reportId: '', frequency: 'DAILY', channel: 'EMAIL', role: '' });
  const [done, setDone] = useState(null);
  const create = useAct(); const change = useAct();
  const share = session?.permissions?.includes('ui.view.share');
  const reportId = Number(form.reportId || mine[0]?.id);
  const nameOf = (id) => reports.find((r) => r.id === id)?.name ?? `#${id}`;
  const add = async (e) => {
    e.preventDefault(); setDone(null);
    const role = form.role.trim().toUpperCase();
    if (!check(create.setError, { role: role && !ROLE.test(role) && t('governed.v.role') }, summary(tf))) return;
    const s = await create.go(async () => (await api.post(`${G}/schedules`, { reportId, frequency: form.frequency, channel: form.channel, ...(role ? { target: 'ROLE', role } : {}) }, once())).data);
    if (s) {
      setForm((f) => ({ ...f, role: '' }));
      setDone(t('governed.done.scheduled', { report: nameOf(s.reportId), frequency: said('governed.freq', s.frequency), channel: said('governed.channel', s.channel),
        to: s.target === 'ROLE' ? t('governed.role', { role: s.role }) : t('governed.me'), next: s.nextRunAt ? dateTime(s.nextRunAt) : '—' }));
    }
  };
  const flip = async (s) => {
    setDone(null);
    const status = s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    if (await change.go(() => api.put(`${G}/schedules/${s.id}`, { status, version: s.version }))) setDone(t(status === 'PAUSED' ? 'governed.done.paused' : 'governed.done.resumed', { report: nameOf(s.reportId) }));
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return <div className="stack">
    <p className="muted" data-testid="gov-schedule-scope">{t('governed.scheduleScope')}</p>
    {mine.length > 0 ? <form noValidate className="stack-sm" onSubmit={add} data-testid="gov-schedule-form">
      <div className="actions-row">
        <Field name="reportId" label={t('governed.report')}><select name="reportId" value={String(reportId)} onChange={set('reportId')}>{mine.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        <Field name="frequency" label={t('governed.frequency')}><select name="frequency" value={form.frequency} onChange={set('frequency')}>{['DAILY', 'WEEKLY', 'MONTHLY'].map((f) => <option key={f} value={f}>{t(`governed.freq.${f}`)}</option>)}</select></Field>
        <Field name="channel" label={t('governed.channel')}><select name="channel" value={form.channel} onChange={set('channel')}>{['EMAIL', 'WHATSAPP'].map((c) => <option key={c} value={c}>{t(`governed.channel.${c}`)}</option>)}</select></Field>
        {share && <Field name="role" label={t('governed.forRole')} error={create.error}><input name="role" value={form.role} maxLength={20} aria-describedby="gov-role-hint" onChange={set('role')} data-testid="gov-role" /></Field>}
      </div>
      {share && <p className="muted small" id="gov-role-hint">{t('governed.roleHint')}</p>}
      <FormErrors error={create.error} labels={{ role: t('governed.forRole') }} testid="gov-schedule-errors" />
      <div className="actions-row"><button className="btn btn-primary" disabled={create.busy} aria-busy={create.busy || undefined} data-testid="gov-schedule">{create.busy ? t('governed.scheduling') : t('governed.schedule')}</button></div>
    </form> : <p className="muted" data-testid="gov-schedule-none">{t('governed.scheduleNeedsReport')}</p>}
    {done && <p role="status" data-testid="gov-scheduled">{done}</p>}
    <FormErrors error={change.error} testid="gov-change-errors" action={reloadOf(t, change, 'gov-change-reload')} />
    {list.isPending && <Skeleton label={t('governed.schedules')} />}
    {list.error && <ErrorState error={list.error} onRetry={list.refetch} />}
    {list.data?.length === 0 && <EmptyState title={t('governed.noSchedules')} message={t('governed.noSchedulesBody')} />}
    {list.data?.length > 0 && <Scroll label={t('governed.schedules')}><table className="data-table" data-testid="gov-schedules"><thead><tr>
      <th scope="col">{t('governed.report')}</th><th scope="col">{t('governed.recipients')}</th><th scope="col">{t('governed.frequency')}</th><th scope="col">{t('governed.status')}</th>
      <th scope="col">{t('governed.nextRun')}</th><th scope="col"><span className="sr-only">{t('governed.actions')}</span></th>
    </tr></thead><tbody>{list.data.map((s) => <tr key={s.id}>
      <td data-label={t('governed.report')} id={`gov-s-${s.id}`}>{nameOf(s.reportId)}</td>
      <td data-label={t('governed.recipients')}>{s.target === 'ROLE' ? t('governed.role', { role: s.role }) : t('governed.me')} · {said('governed.channel', s.channel)}</td>
      <td data-label={t('governed.frequency')}>{said('governed.freq', s.frequency)}</td><td data-label={t('governed.status')}>{said('governed.state', s.status)}</td>
      <td data-label={t('governed.nextRun')}>{s.nextRunAt ? dateTime(s.nextRunAt) : '—'}</td>
      <td className="actions-row">
        <button type="button" className="btn" disabled={change.busy} aria-describedby={`gov-s-${s.id}`} onClick={() => flip(s)}>{s.status === 'ACTIVE' ? t('governed.pause') : t('governed.resume')}</button>
        <button type="button" className="btn" aria-expanded={open === s.id} aria-controls="gov-deliveries" aria-describedby={`gov-s-${s.id}`} onClick={() => setOpen(open === s.id ? null : s.id)}>{t('governed.deliveries')}</button>
      </td>
    </tr>)}</tbody></table></Scroll>}
    {open && <div id="gov-deliveries" className="stack-sm" data-testid="gov-deliveries">
      <h4>{t('governed.deliveriesOf', { report: nameOf(list.data?.find((s) => s.id === open)?.reportId) })}</h4>
      {deliveries.isPending && <Skeleton label={t('governed.deliveries')} />}
      {deliveries.error && <ErrorState error={deliveries.error} onRetry={deliveries.refetch} />}
      {deliveries.data && (deliveries.data.length === 0 ? <EmptyState title={t('governed.noDeliveries')} message={t('governed.noDeliveriesBody')} /> : <ul>{deliveries.data.map((d) => <li key={d.id}>
        {dateTime(d.scheduledFor)} · {d.recipient} · {said('governed.delivery', d.status)}{d.messageStatus ? ` (${said('governed.delivery', d.messageStatus)})` : ''}{d.detail ? ` · ${d.detail}` : ''}</li>)}</ul>)}
    </div>}
  </div>;
}

export function GovernedReports({ session }) {
  const t = useT('bi');
  usePageTitle(t('pages.governedReports'));
  const search = useSearch();
  const opened = Number(search.get('report')) || null;
  const datasets = useQuery({ queryKey: ['bi', 'governed', 'datasets'], queryFn: () => read(`${G}/datasets`), retry: false });
  const canReadReports = hasRoutePermission(session?.permissions, reportSourcePermissions);
  const reports = useQuery({ queryKey: ['bi', 'governed', 'reports'], enabled: canReadReports, queryFn: () => read(`${G}/reports`) });
  const usable = datasets.data?.filter((dataset) => session?.permissions?.includes(dataset.sourcePermission)) ?? [];
  return <section aria-labelledby="gov-h" className="fin-page fin-masters bi-gov" data-testid="bi-governed">
    <PageHeader id="gov-h" title={t('pages.governedReports')} subtitle={t('governed.subtitle')} />
    {datasets.isPending && <Skeleton label={t('governed.datasets')} />}
    {datasets.error?.status === 404 && <div data-testid="bi-missing"><EmptyState title={t('governed.unavailable')} message={t('governed.unavailableBody')} /></div>}
    {datasets.error && datasets.error.status !== 404 && <ErrorState error={datasets.error} onRetry={datasets.refetch} />}
    {datasets.data && <>
      <p className="muted" data-testid="gov-scope">{t('governed.scope', { n: datasets.data.length, certified: datasets.data.filter((d) => d.certified).length })}</p>
      <Section title={t('governed.datasets')}>
        {datasets.data.length === 0 ? <EmptyState title={t('governed.noDatasets')} message={t('governed.noDatasetsBody')} /> : <div className="card-grid" data-testid="gov-datasets">{datasets.data.map((d) => <Card key={d.code} title={`${d.label} · v${d.version}`}
          subtitle={d.certified ? t('governed.certified') : t('governed.notCertified')}>
          <p data-testid={`gov-snapshot-${d.code}`}>{d.snapshot ? t(d.snapshot.fresh ? 'governed.snapshotOf' : 'governed.snapshotOld', { month: d.snapshot.period, rows: d.snapshot.rows }) : t('governed.noSnapshot')}</p>
          <p className="muted">{t('governed.fieldsOf', { dims: d.dimensions.map((x) => x.label).join(', '), measures: d.measures.map((x) => x.label).join(', ') })}</p>
          {!session?.permissions?.includes(d.sourcePermission) && <p className="muted small">{t('governed.certifyOnly')}</p>}
          {d.canCertify && <Certification dataset={d} session={session} />}
        </Card>)}</div>}
      </Section>
      {canReadReports && <>
        <Section title={t('governed.builder')}><Builder key={usable.map((d) => `${d.code}${d.certified}`).join()} datasets={usable} /></Section>
        <Section title={t('governed.savedReports')}>
          {reports.isPending && <Skeleton label={t('governed.savedReports')} />}
          {reports.error ? <ErrorState error={reports.error} onRetry={reports.refetch} /> : reports.data && <SavedReports reports={reports.data} open={opened} />}
          {opened && <OpenReport key={opened} id={opened} reports={reports.data} />}
        </Section>
        <Section title={t('governed.schedules')}>{reports.data && <Schedules reports={reports.data} session={session} />}</Section>
      </>}
    </>}
  </section>;
}
