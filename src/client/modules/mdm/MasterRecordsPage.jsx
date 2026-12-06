import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { api } from '../../platform/api/index.js';
import { CHANGE, RECORD_STATUS, REQUEST_STATUS, keyMaker, mdm, scoreTone, todayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './MasterRecordsPage.css';

/** A field kept in a common master (06.02, AC-01): the choices come from its lookup; the value stored is the name. */
function LookupSelect({ lookup, id, name, value, onChange, onBlur, testId, invalid }) {
  const t = useT('mdm');
  const q = useQuery({ queryKey: ['mdm', 'lookup', lookup], queryFn: async () => (await api.get(`/mdm/lookups/${lookup}?pageSize=100`)).data, retry: false, staleTime: 300_000 });
  if (q.isError) return <input id={id} name={name} value={value} aria-invalid={invalid || undefined} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} data-testid={testId} />;
  return <select id={id} name={name} value={value} aria-invalid={invalid || undefined} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} data-testid={testId}><option value="">{t('masterRecords.choose')}</option>{(q.data ?? []).map((o) => <option key={o.id} value={o.name}>{o.name}{o.extra?.gstCode ? ` (${o.extra.gstCode})` : ''}</option>)}</select>;
}

// Master Records (Administration, part 06.01): the records of a governed master (the business partner first), with filters, "as of" a date (FR-03) and the quality score (FR-04). A record opens with its versions (each with
// the date it applies from), its quality checks, its change requests and who refers to it; a merged record shows the record it was merged into (BR-01). A new record or a change is checked for duplicates before it is sent
// (FR-02): an identical PAN or GSTIN blocks, a similar name or the same mobile asks the person to confirm. Everything is a request to the steward unless it changes only fields that are not sensitive and the person may edit.
// The master, the filters, the page and the open record are in the address: a filter replaces the history entry, opening a record adds one, so Back returns to the same list. The server filters and pages; the status line
// gives its total. A request sends a key made from what is sent, so pressing again after a lost answer sends one request.
const PAGE = 25;
const SORTS = ['code', 'name', 'score', 'changed'];
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  const score = s.get('maxScore');
  return {
    type: (s.get('type') ?? '').toUpperCase(), q: (s.get('q') ?? '').slice(0, 80), status: Object.keys(RECORD_STATUS).includes(s.get('status')) ? s.get('status') : '',
    maxScore: /^\d{1,3}$/.test(score ?? '') && Number(score) <= 100 ? score : '', asOf: /^\d{4}-\d{2}-\d{2}$/.test(s.get('asOf') ?? '') ? s.get('asOf') : '',
    sort: SORTS.includes(s.get('sort')) ? s.get('sort') : 'code', page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1), id: /^\d+$/.test(s.get('id') ?? '') ? Number(s.get('id')) : null,
  };
};
const toUrl = (f) => {
  const s = new URLSearchParams();
  if (f.type) s.set('type', f.type);
  for (const k of ['q', 'status', 'maxScore', 'asOf']) if (f[k]) s.set(k, f[k]);
  if (f.sort !== 'code') s.set('sort', f.sort);
  if (f.page > 1) s.set('page', String(f.page));
  if (f.id) s.set('id', String(f.id));
  return `${window.location.pathname}${s.toString() ? `?${s}` : ''}`;
};

export default function MasterRecordsPage() {
  const tt = useT('mdm');
  usePageTitle(tt('masterRecords.masterRecords'));
  const [f, setF] = useState(fromUrl);
  const pushed = useRef(false);
  const masters = useQuery({ queryKey: ['mdm', 'masters'], queryFn: mdm.masters, retry: false });
  useEffect(() => { if (toUrl(f) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', toUrl(f)); }, [f]);
  useEffect(() => { const on = () => { pushed.current = false; setF(fromUrl()); }; window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); }, []);
  if (masters.error?.status === 403) return <NoPermission what="the master records" permission="mdm.record.view" />;
  if (masters.isError) return <ErrorState error={masters.error} onRetry={masters.refetch} />;
  if (masters.isPending) return <Skeleton label={tt('masterRecords.loadingTheMasters')} rows={3} />;
  // an address naming a master that is not there shows the first one
  const def = masters.data.rows.find((m) => m.type === f.type) ?? masters.data.rows[0];
  const open = (id) => { const next = { ...f, id }; window.history.pushState(null, '', toUrl(next)); pushed.current = true; setF(next); };
  const back = () => { if (pushed.current) window.history.back(); else setF({ ...f, id: null }); };
  return f.id
    ? <RecordDetail def={def} id={f.id} onBack={back} onOpen={open} />
    : <RecordList def={def} masters={masters.data.rows} f={f} setF={setF} onOpen={open} />;
}

function RecordList({ def, masters, f, setF, onOpen }) {
  const t = useT('mdm');
  const [typed, setTyped] = useState(f.q);
  const params = { q: f.q, status: f.status, maxScore: f.maxScore, asOf: f.asOf, sort: f.sort, limit: PAGE, offset: (f.page - 1) * PAGE };
  const q = useQuery({ queryKey: ['mdm', 'records', def.type, params], queryFn: () => mdm.records(def.type, params), retry: false, placeholderData: (p) => p });
  const formRef = useRef(null);
  const results = useRef(null);
  useEffect(() => { setTyped(f.q); }, [f.q]);
  // the search waits until typing stops
  useEffect(() => { const h = setTimeout(() => setF((cur) => (cur.q === typed.trim() ? cur : { ...cur, q: typed.trim(), page: 1 })), 300); return () => clearTimeout(h); }, [typed]);
  const total = q.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  useEffect(() => { if (q.data && !q.isPlaceholderData && f.page > pages) setF((cur) => ({ ...cur, page: pages })); }, [q.data, pages]);
  const set = (p) => setF((cur) => ({ ...cur, page: 1, ...p }));
  const filtered = Boolean(f.q || f.status || f.maxScore || f.asOf);
  const clear = () => { setTyped(''); set({ q: '', status: '', maxScore: '', asOf: '' }); };
  const turn = (page) => { setF((cur) => ({ ...cur, page })); results.current?.focus(); };
  const first = (f.page - 1) * PAGE + 1;
  const last = Math.min(total, f.page * PAGE);
  const fetchedAt = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const offline = q.fetchStatus === 'paused';
  const label = def.label.toLowerCase();
  return (
    <section aria-labelledby="mdr-title" data-testid="mdm-records">
      <PageHeader id="mdr-title" title={t('masterRecords.masterRecords')} actions={<><button type="button" className="btn btn-primary" onClick={() => formRef.current?.open()} data-testid="mdm-new">{def.canEdit ? `New ${label}` : `Request a new ${label}`}</button></>} subtitle={<>{def.label}{t('masterRecords.everyNewRecordAnd')}{def.financial ? " " + t('masterRecords.andTheAccountsManager') : ''}{t('masterRecords.inactiveRecordsStayHere')}</>} />
      <form className="srch-form mdr-filters" role="search" aria-label={t('masterRecords.filterTheRecords')} onSubmit={(e) => e.preventDefault()}>
        {masters.length > 1 && <Field label={t('masterRecords.master')} name="type" error={null}><select value={def.type} onChange={(e) => { setTyped(''); setF({ ...fromUrlDefaults(), type: e.target.value }); }} data-testid="mdr-type">{masters.map((m) => <option key={m.type} value={m.type}>{m.label}</option>)}</select></Field>}
        <Field label={t('masterRecords.search')} name="q" error={null}><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('masterRecords.nameOrCode')} data-testid="mdr-q" /></Field>
        <Field label={t('masterRecords.status')} name="status" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="mdr-status"><option value="">{t('masterRecords.allButRejected')}</option>{Object.entries(RECORD_STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('masterRecords.scoreAtMost')} name="maxScore" error={null}><input type="number" inputMode="numeric" min="0" max="100" value={f.maxScore} onChange={(e) => set({ maxScore: /^\d{0,3}$/.test(e.target.value) && Number(e.target.value) <= 100 ? e.target.value : f.maxScore })} data-testid="mdr-score" /></Field>
        <Field label={t('masterRecords.asOf')} name="asOf" error={null} hint={t('masterRecords.asOfHint')}><input type="date" value={f.asOf} onChange={(e) => set({ asOf: e.target.value })} data-testid="mdr-asof" /></Field>
        <Field label={t('masterRecords.sort')} name="sort" error={null}><select value={f.sort} onChange={(e) => set({ sort: e.target.value })} data-testid="mdr-sort"><option value="code">{t('masterRecords.code')}</option><option value="name">{t('masterRecords.name')}</option><option value="score">{t('masterRecords.lowestScore')}</option><option value="changed">{t('masterRecords.lastChanged')}</option></select></Field>
        {filtered && <button type="button" className="btn" onClick={clear} data-testid="mdr-clear">{t('masterRecords.clearFilters')}</button>}
      </form>
      {q.data && <p className="muted small" role="status" data-testid="mdr-status-line">{total === 0 ? t('masterRecords.showingNone') : t('masterRecords.showing', { first, last, total, master: label })}{' '}{f.asOf ? t('masterRecords.dataAsOf', { date: formatDate(f.asOf) }) : t('masterRecords.dataToday')}{' '}{offline ? t('masterRecords.offline', { at: fetchedAt }) : q.isError ? t('masterRecords.stale', { at: fetchedAt }) : q.isFetching ? t('masterRecords.updating') : t('masterRecords.fetchedAt', { at: fetchedAt })}{' '}{(q.isError || offline) && <button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid="mdr-retry">{t('masterRecords.tryAgain')}</button>}</p>}
      <h2 id="mdr-results" className="sr-only" tabIndex={-1} ref={results}>{t('masterRecords.records')}</h2>
      {q.isError && !q.data ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('masterRecords.loadingTheRecords')} rows={4} /> : q.data.rows.length === 0 ? <EmptyState title={t('masterRecords.noRecord')} message={filtered ? t('masterRecords.nothingMatchesTheseFilters') : `No ${label} yet. Request the first one.`} action={filtered ? <button type="button" className="btn" onClick={clear} data-testid="mdr-clear-empty">{t('masterRecords.clearFilters')}</button> : undefined} /> : (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('masterRecords.records')} aria-busy={q.isFetching}><table className="grid"><thead><tr><th>{t('masterRecords.code')}</th><th>{t('masterRecords.name')}</th><th>{t('masterRecords.kind')}</th><th>{t('masterRecords.status')}</th><th className="num">{t('masterRecords.quality')}</th><th>{t('masterRecords.versionFrom')}</th><th>{t('masterRecords.mobile')}</th></tr></thead>
            <tbody>{q.data.rows.map((r) => (
              <tr key={r.id} data-testid="mdr-row">
                <th scope="row" data-label="Code"><a href={toUrl({ ...f, id: r.id })} onClick={(e) => { e.preventDefault(); onOpen(r.id); }} data-testid="mdr-open">{r.code}</a></th>
                <td data-label="Name">{r.name}</td><td data-label="Kind">{r.data.kind ?? '—'}</td>
                <td data-label="Status"><StatusBadge status={RECORD_STATUS[r.status]?.[0] ?? r.status} label={RECORD_STATUS[r.status]?.[1]} /></td>
                <td data-label="Quality" className="num"><span className={`mdm-score mdm-score-${scoreTone(r.dqScore)}`}>{r.dqScore ?? '—'}</span></td>
                <td data-label="Version from">{r.effectiveFrom ? formatDate(r.effectiveFrom) : '—'}</td><td data-label="Mobile">{r.data.mobile ?? '—'}</td>
              </tr>))}</tbody></table></div>
          {pages > 1 && (
            <nav className="actions mdr-pages" aria-label={t('masterRecords.pages')}>
              <button type="button" className="btn" disabled={f.page <= 1} onClick={() => turn(f.page - 1)} data-testid="mdr-prev">{t('masterRecords.previous')}</button>
              <span data-testid="mdr-page">{t('masterRecords.pageOf', { page: f.page, pages })}</span>
              <button type="button" className="btn" disabled={f.page >= pages} onClick={() => turn(f.page + 1)} data-testid="mdr-next">{t('masterRecords.next')}</button>
            </nav>
          )}
        </>
      )}
      <RecordForm ref={formRef} def={def} onDone={(r) => r?.record?.id && onOpen(r.record.id)} />
    </section>
  );
}
const fromUrlDefaults = () => ({ type: '', q: '', status: '', maxScore: '', asOf: '', sort: 'code', page: 1, id: null });

/** What the page can see is wrong before sending: field -> message. The server checks the same again (and the format rules). */
export function check(def, data, meta, { record = null, direct = false } = {}, t) {
  const e = {};
  for (const f of def.fields) {
    // a change is checked on what it changes: a value kept as it was is not the person's to fix here
    if (record && (data[f.key] ?? '') === (record.data[f.key] ?? '')) continue;
    const v = data[f.key];
    if (f.required && (v == null || String(v).trim() === '')) e[f.key] = t('masterRecords.errRequired', { label: f.label });
  }
  if (!meta.effectiveFrom) e.effectiveFrom = t('masterRecords.errFrom');
  else if (meta.effectiveFrom < todayIST()) e.effectiveFrom = t('masterRecords.errPast');
  if (!direct && meta.justification.trim().length < 10) e.justification = t('masterRecords.errWhy');
  return e;
}

/** The form of a new record or a change: live check (errors, warnings, possible duplicates), the date it applies from and the justification. */
function RecordForm({ ref, def, record = null, onDone, onReload }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const dlg = useRef(null);
  const doneRef = useRef(null);
  const keyOf = useRef(keyMaker()).current;
  const [data, setData] = useState({});
  const [meta, setMeta] = useState({ justification: '', effectiveFrom: todayIST(), ack: false });
  const [live, setLive] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [result, setResult] = useState(null);
  const [discarding, setDiscarding] = useState(false);
  const [conflict, setConflict] = useState(false);
  useEffect(() => { if (ref) ref.current = { open: () => { setData(record ? { ...record.data } : {}); setMeta({ justification: '', effectiveFrom: todayIST(), ack: false }); setLive(null); setError(null); setDone(null); setDiscarding(false); setConflict(false); dlg.current?.showModal(); } }; });
  useEffect(() => { if (done) doneRef.current?.focus(); }, [done]);
  const changed = record ? Object.fromEntries(Object.entries(data).filter(([k, v]) => (v ?? '') !== (record.data[k] ?? ''))) : Object.fromEntries(Object.entries(data).filter(([, v]) => v !== '' && v != null));
  const sensitive = record && Object.keys(changed).some((k) => def.fields.find((x) => x.key === k)?.sensitive);
  const direct = Boolean(record && def.canEdit && !sensitive);
  const dirty = Object.keys(changed).length > 0 || meta.justification.trim() !== '';
  const runCheck = async () => { try { setLive(await mdm.check(def.type, Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v === '' ? null : v])), record?.id)); } catch { setLive(null); } };
  const close = () => { setDiscarding(false); dlg.current?.close(); };
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const wrong = check(def, data, meta, { record, direct }, t);
    if (Object.keys(wrong).length) { setError({ form: t('masterRecords.correctTheFields'), fields: wrong }); return; }
    setBusy(true);
    const payload = Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v === '' ? null : v]));
    try {
      const body = record
        ? { data: payload, effectiveFrom: meta.effectiveFrom, justification: meta.justification.trim() || undefined, version: record.rowVersion }
        : { data: payload, justification: meta.justification.trim(), effectiveFrom: meta.effectiveFrom, acknowledgeDuplicates: meta.ack };
      const key = keyOf(JSON.stringify([def.type, record?.id ?? null, body]));
      const r = record ? await mdm.update(def.type, record.id, body, key) : await mdm.create(def.type, body, key);
      qc.invalidateQueries({ queryKey: ['mdm'] });
      setDone(r.applied ? t('masterRecords.savedFrom', { date: formatDate(r.effectiveFrom) }) : t('masterRecords.sentToSteward', { id: r.changeRequestId }));
      setResult(r);
    } catch (err) {
      if (!err?.status) { setError({ form: t('masterRecords.notSent'), fields: {} }); return; }
      const dup = err.code === 'DUPLICATE_WARNING' || err.code === 'DUPLICATE';
      if (err.status === 409 && record && !dup) setConflict(true);
      setError(dup ? { ...errorInfo(err), form: err.message } : errorInfo(err));
      if (dup) runCheck();
    } finally { setBusy(false); }
  };
  const warnDup = live?.duplicates?.filter((d) => !d.block) ?? [];
  const blockDup = live?.duplicates?.filter((d) => d.block) ?? [];
  const fields = error?.fields ?? {};
  const labelOf = (k) => def.fields.find((x) => x.key === k)?.label ?? { effectiveFrom: t('masterRecords.appliesFrom'), justification: t('masterRecords.justification'), data: t('masterRecords.data') }[k] ?? k;
  return (
    <dialog ref={dlg} className="dialog dialog-wide mdr-dialog" aria-labelledby="mdf-title" data-testid="mdm-form" onCancel={(e) => { if (dirty && !done) { e.preventDefault(); setDiscarding(true); } }}>
      <form onSubmit={submit} noValidate>
        <h2 id="mdf-title">{record ? `Change ${record.code} ${record.name}` : `New ${def.label.toLowerCase()}`}</h2>
        {done ? <><p role="status" tabIndex={-1} ref={doneRef} data-testid="mdm-form-done">{done}</p><div className="actions"><button type="button" className="btn btn-primary" onClick={() => { dlg.current?.close(); onDone?.(result); }}>{t('masterRecords.close')}</button></div></> : <>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
          {error?.form && <span className="sr-only" data-testid="mdf-error">{error.form}</span>}
          {conflict && <div className="mdm-banner" role="alert" data-testid="mdf-conflict"><p>{t('masterRecords.conflict')}</p><div className="actions"><button type="button" className="btn btn-primary" onClick={() => { close(); onReload?.(); }} data-testid="mdf-reload">{t('masterRecords.reloadRecord')}</button></div></div>}
          <div className="mdm-fields">{def.fields.map((f) => (
            <Field key={f.key} label={`${f.label}${f.required ? ' (required)' : ''}${f.sensitive ? ' · sensitive' : ''}`} name={f.key} error={{ fields }} hint={f.formatHint}>
              {f.lookup
                ? <LookupSelect id={`f-${f.key}`} lookup={f.lookup} name={f.key} value={data[f.key] ?? ''} invalid={Boolean(fields[f.key])} onChange={(v) => setData({ ...data, [f.key]: v })} onBlur={runCheck} testId={`mdf-${f.key}`} />
                : f.type === 'enum'
                ? <select id={`f-${f.key}`} name={f.key} value={data[f.key] ?? ''} onChange={(e) => setData({ ...data, [f.key]: e.target.value })} onBlur={runCheck} data-testid={`mdf-${f.key}`}><option value="">{t('masterRecords.choose')}</option>{f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                : <input id={`f-${f.key}`} name={f.key} value={data[f.key] ?? ''} maxLength={f.max ?? 300} onChange={(e) => setData({ ...data, [f.key]: e.target.value })} onBlur={runCheck} autoComplete="off" data-testid={`mdf-${f.key}`} />}
            </Field>))}</div>
          {live && (live.errors.length > 0 || live.warnings.length > 0 || live.duplicates.length > 0) && (
            <div className="mdm-check" role="status" data-testid="mdm-check">
              {blockDup.map((d) => <p key={d.id} className="field-error">{t('masterRecords.alreadyExists')}{' '}<strong>{d.code} {d.name}</strong> ({d.rules.join(', ')}{t('masterRecords.itCannotBeSaved')}</p>)}
              {warnDup.length > 0 && <><p><strong>{t('masterRecords.thisLooksLike')}</strong></p><ul>{warnDup.map((d) => <li key={d.id} data-testid="mdm-similar">{d.code} {d.name} · {d.rules.join(', ')} · {d.score}%</li>)}</ul></>}
              {live.errors.map((x) => <p key={`${x.field}${x.message}`} className="field-error">{x.message}</p>)}
              {live.warnings.map((x) => <p key={`${x.field}${x.message}`} className="muted small">{x.message}</p>)}
              <p className="muted small">{t('masterRecords.qualityScoreAfterThis', { score: live.score ?? '' })}</p>
            </div>
          )}
          {!record && warnDup.length > 0 && <label className="check mdr-check"><input type="checkbox" checked={meta.ack} onChange={(e) => setMeta({ ...meta, ack: e.target.checked })} data-testid="mdf-ack" /><span>{t('masterRecords.iCheckedThisIs')}{' '}{def.label.toLowerCase()}</span></label>}
          <Field label={t('masterRecords.appliesFrom')} name="effectiveFrom" error={{ fields }} hint={t('masterRecords.fromHint')}><input id="f-effectiveFrom" type="date" min={todayIST()} value={meta.effectiveFrom} onChange={(e) => setMeta({ ...meta, effectiveFrom: e.target.value })} data-testid="mdf-from" /></Field>
          <Field label={direct ? t('masterRecords.justificationOptionalThisChange') : t('masterRecords.justificationRequiredMin10')} name="justification" error={{ fields }}><textarea id="f-justification" rows="2" value={meta.justification} maxLength={500} onChange={(e) => setMeta({ ...meta, justification: e.target.value })} data-testid="mdf-why" /></Field>
          {record && <p className="muted small" data-testid="mdf-route">{Object.keys(changed).length === 0 ? t('masterRecords.nothingChangedYet') : direct ? t('masterRecords.onlyFieldsThatAre') : t('masterRecords.goesToTheSteward')}</p>}
          {discarding ? (
            <div role="group" aria-labelledby="mdf-discard-title" className="mdm-banner" data-testid="mdf-discard-panel">
              <p id="mdf-discard-title"><strong>{t('masterRecords.discardTitle')}</strong></p>
              <div className="actions"><button type="button" className="btn btn-danger" onClick={close} data-testid="mdf-discard-confirm">{t('masterRecords.discard')}</button><button type="button" className="btn" onClick={() => setDiscarding(false)}>{t('masterRecords.keepEditing')}</button></div>
            </div>
          ) : (
            <div className="actions mdr-actions"><button type="button" className="btn" onClick={() => (dirty ? setDiscarding(true) : close())} data-testid="mdf-cancel">{t('masterRecords.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy || conflict || (record && Object.keys(changed).length === 0)} aria-busy={busy} data-testid="mdf-submit">{busy ? t('masterRecords.sending') : record ? (direct ? t('masterRecords.save') : t('masterRecords.sendForApproval')) : t('masterRecords.sendForApproval')}</button></div>
          )}
        </>}
      </form>
    </dialog>
  );
}

function RecordDetail({ def, id, onBack, onOpen }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const [asOf, setAsOf] = useState('');
  const q = useQuery({ queryKey: ['mdm', 'record', def.type, id, asOf], queryFn: () => mdm.record(def.type, id, asOf || undefined), retry: false, placeholderData: (p) => p });
  const refs = useQuery({ queryKey: ['mdm', 'refs', def.type, id], queryFn: () => mdm.references(def.type, id), retry: false });
  const formRef = useRef(null);
  const statusRef = useRef(null);
  const heading = useRef(null);
  const noticeRef = useRef(null);
  const keyOf = useRef(keyMaker()).current;
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => { if (q.data && !q.isPlaceholderData) heading.current?.focus(); }, [q.data?.id]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const back = <button type="button" className="btn" onClick={onBack} data-testid="mdd-back">{t('masterRecords.allRecords')}</button>;
  if (q.isError && !q.data) return <section data-testid="mdm-record"><div className="actions">{back}</div><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  if (q.isPending) return <Skeleton label={t('masterRecords.loadingTheRecord')} rows={5} />;
  const r = q.data;
  const review = async () => {
    if (busy) return;
    setError(null); setNotice(''); setBusy(true);
    try { await mdm.review(def.type, id, keyOf(`review-${id}-${r.rowVersion}`)); qc.invalidateQueries({ queryKey: ['mdm'] }); setNotice(t('masterRecords.reviewedNotice', { code: r.code })); } catch (e) { setError(e?.status ? errorInfo(e) : { form: t('masterRecords.notSent') }); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="mdd-title" data-testid="mdm-record">
      <div className="actions">{back}</div>
      <PageHeader id="mdd-title" title={<span tabIndex={-1} ref={heading} className="mdd-heading">{r.code} {r.name}</span>} status={<StatusBadge status={RECORD_STATUS[r.status]?.[0] ?? r.status} label={RECORD_STATUS[r.status]?.[1]} />} />
      {r.survivor && <p className="mdm-banner" role="note" data-testid="mdd-merged">{t('masterRecords.mergedInto')}{' '}<a href={`?id=${r.survivor.id}`} onClick={(e) => { e.preventDefault(); onOpen(r.survivor.id); }}>{r.survivor.code} {r.survivor.name}</a>{t('masterRecords.thisRecordIsKept', { code: r.survivor.code ?? '' })}.</p>}
      {r.merged.length > 0 && <p className="muted small">{t('masterRecords.recordsMergedIntoThis', { v: r.merged.map((m) => `${m.code} ${m.name}`).join(', ') })}</p>}
      <div className="actions-row mdd-actions">
        {r.canEdit && <button type="button" className="btn btn-primary" onClick={() => formRef.current?.open()} data-testid="mdd-change">{def.canEdit ? t('masterRecords.change') : t('masterRecords.requestAChange')}</button>}
        {r.canEdit && <button type="button" className="btn" onClick={() => statusRef.current?.open()} data-testid="mdd-status">{r.status === 'ACTIVE' ? t('masterRecords.makeInactive') : t('masterRecords.makeActiveAgain')}</button>}
        {r.canEdit && def.canEdit && <button type="button" className="btn" onClick={review} disabled={busy} aria-busy={busy} data-testid="mdd-review">{busy ? t('masterRecords.sending') : t('masterRecords.confirmStillCorrect')}</button>}
        <Field label={t('masterRecords.showAsOf')} name="asOf" error={null}><input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} data-testid="mdd-asof" /></Field>
      </div>
      {!r.canEdit && <p className="muted small" data-testid="mdd-readonly">{t('masterRecords.readOnly')}</p>}
      {notice && <p className="notice" role="status" tabIndex={-1} ref={noticeRef} data-testid="mdd-notice">{notice}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="mdd-error">{error.form}</p>}
      {asOf && <p className="mdm-banner" role="status" data-testid="mdd-asof-note">{r.versionNo ? `As of ${formatDate(asOf)}: version ${r.versionNo}, in force from ${formatDate(r.effectiveFrom)}.` : `Nothing applied on ${formatDate(asOf)}.`}</p>}
      <div className="mdm-two">
        <section aria-labelledby="mdd-data"><h2 id="mdd-data">{t('masterRecords.data')}{r.masked ? <span className="muted small">{' '}{t('masterRecords.sensitiveFieldsMasked')}</span> : null}</h2>
          <dl className="kv-list">{def.fields.map((f) => <div className="kv" key={f.key}><dt>{f.label}</dt><dd data-testid={`mdd-${f.key}`}>{r.data[f.key] ?? '—'}</dd></div>)}</dl>
        </section>
        <section aria-labelledby="mdd-q"><h2 id="mdd-q">{t('masterRecords.quality')}{' '}<span className={`mdm-score mdm-score-${scoreTone(r.quality.score)}`} data-testid="mdd-score">{r.quality.score}</span></h2>
          <ul className="mdm-list">{r.quality.results.filter((x) => !x.pass).map((x) => <li key={`${x.rule}${x.field}`} className={`mdm-sev-${x.severity.toLowerCase()}`}>{x.severity.toLowerCase()}: {x.message}</li>)}{r.quality.results.every((x) => x.pass) && <li>{t('masterRecords.everyRulePasses')}</li>}</ul>
          <p className="muted small">{t('masterRecords.stewards')}{' '}{r.stewards.length ? r.stewards.map((s) => `${s.name} (${s.role.toLowerCase()})`).join(', ') : t('masterRecords.noneNamed')}</p>
        </section>
      </div>
      <h2>{t('masterRecords.history')}</h2>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('masterRecords.versions')}><table className="grid"><thead><tr><th className="num">{t('masterRecords.version')}</th><th>{t('masterRecords.appliesFrom')}</th><th>{t('masterRecords.state')}</th><th>{t('masterRecords.recordAfter')}</th><th>{t('masterRecords.approvedBy')}</th><th>{t('masterRecords.changed')}</th></tr></thead>
        <tbody>{r.versions.map((v, i) => { const prev = r.versions[i + 1]; const diff = prev ? def.fields.filter((f) => (v.data[f.key] ?? null) !== (prev.data[f.key] ?? null)).map((f) => f.label) : ['first version']; return (
          <tr key={v.id} data-testid="mdd-version"><td className="num" data-label="Version">{v.version}</td><td data-label="Applies from">{formatDate(v.effectiveFrom)}</td><td data-label="State"><StatusBadge status={v.status === 'SUPERSEDED' ? 'RETIRED' : v.status} label={v.status.toLowerCase().replace(/^./, (c) => c.toUpperCase())} /></td><td data-label="Record after">{v.statusAfter.toLowerCase()}</td><td data-label="Approved by">{v.approvedBy ?? '—'}{v.approvedAt ? <div className="muted small">{formatDateTime(v.approvedAt)}</div> : null}</td><td data-label="Changed">{diff.join(', ') || t('masterRecords.statusOnly')}</td></tr>); })}</tbody></table></div>
      <h2>{t('masterRecords.changeRequests')}</h2>
      {r.requests.length === 0 ? <p className="muted">{t('masterRecords.none')}</p> : <ul className="mdm-list">{r.requests.map((c) => <li key={c.id}><Link to={`/admin/master-data/change-requests?view=${c.mine ? 'mine' : 'all'}&open=${c.id}`}>{CHANGE[c.changeType]} · {formatDate(c.createdAt)}</Link> · <StatusBadge status={REQUEST_STATUS[c.status][0]} label={REQUEST_STATUS[c.status][1]} /> <span className="muted small">{c.justification}</span></li>)}</ul>}
      <h2>{t('masterRecords.referredToBy')}</h2>
      {refs.data?.rows?.length ? <ul className="mdm-list" data-testid="mdd-refs">{refs.data.rows.map((x) => <li key={`${x.entity}${x.id}`}>{x.source}: {x.route ? <Link to={x.route}>{x.label}</Link> : x.label}{x.redirectedFrom ? <span className="muted small">{' '}{t('masterRecords.throughMerged', { redirectedFrom: x.redirectedFrom ?? '' })})</span> : null}</li>)}</ul> : <p className="muted">{t('masterRecords.nothingRefersToThis')}</p>}
      <RecordForm ref={formRef} def={def} record={r} onReload={() => q.refetch()} />
      <StatusDialog ref={statusRef} def={def} record={r} />
    </section>
  );
}

function StatusDialog({ ref, def, record }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const dlg = useRef(null);
  const keyOf = useRef(keyMaker()).current;
  const [why, setWhy] = useState('');
  const [from, setFrom] = useState(todayIST());
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const action = record.status === 'ACTIVE' ? 'INACTIVATE' : 'REACTIVATE';
  useEffect(() => { if (ref) ref.current = { open: () => { setWhy(''); setFrom(todayIST()); setError(null); setDone(null); dlg.current?.showModal(); } }; });
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const wrong = {};
    if (!from) wrong.statusFrom = t('masterRecords.errFrom'); else if (from < todayIST()) wrong.statusFrom = t('masterRecords.errPast');
    if (why.trim().length < 10) wrong.statusWhy = t('masterRecords.errWhy');
    if (Object.keys(wrong).length) { setError({ form: t('masterRecords.correctTheFields'), fields: wrong }); return; }
    setBusy(true);
    try {
      const body = { action, justification: why.trim(), effectiveFrom: from };
      const r = await mdm.setStatus(def.type, record.id, body, keyOf(JSON.stringify([record.id, body])));
      setDone(t('masterRecords.sentToSteward', { id: r.changeRequestId }));
      qc.invalidateQueries({ queryKey: ['mdm'] });
    } catch (err) {
      if (!err?.status) { setError({ form: t('masterRecords.notSent'), fields: {} }); return; }
      // the dialog's own field names: the change form's fields are on the same page
      const info = errorInfo(err);
      setError({ ...info, fields: Object.fromEntries(Object.entries(info.fields ?? {}).map(([k, v]) => [{ effectiveFrom: 'statusFrom', justification: 'statusWhy' }[k] ?? k, v])) });
    } finally { setBusy(false); }
  };
  const labelOf = (k) => ({ statusFrom: t('masterRecords.appliesFrom'), statusWhy: t('masterRecords.justification') }[k] ?? k);
  return (
    <dialog ref={dlg} className="dialog mdr-dialog" aria-labelledby="mds-title" data-testid="mdm-status-dialog">
      <form onSubmit={submit} noValidate>
        <h2 id="mds-title">{action === 'INACTIVATE' ? `Make ${record.code} inactive` : `Make ${record.code} active again`}</h2>
        {done ? <p role="status" data-testid="mds-done">{done}</p> : <>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={error?.fields ?? {}} labelOf={labelOf} />
          <p className="muted small">{action === 'INACTIVATE' ? t('masterRecords.anInactiveRecordStays') : t('masterRecords.itCanBeChosen')}</p>
          <Field label={t('masterRecords.appliesFrom')} name="statusFrom" error={error}><input id="f-statusFrom" type="date" min={todayIST()} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label={t('masterRecords.justificationRequiredMin10')} name="statusWhy" error={error}><textarea id="f-statusWhy" rows="2" maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} data-testid="mds-why" /></Field>
        </>}
        <div className="actions mdr-actions"><button type="button" className="btn" onClick={() => { setDone(null); dlg.current?.close(); }}>{done ? t('masterRecords.close') : t('masterRecords.cancel')}</button>{!done && <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="mds-submit">{busy ? t('masterRecords.sending') : t('masterRecords.sendForApproval')}</button>}</div>
      </form>
    </dialog>
  );
}
