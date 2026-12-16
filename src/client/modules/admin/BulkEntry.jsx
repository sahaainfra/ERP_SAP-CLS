import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { Missing } from '../ai/aiParts.jsx';
import { ExportOutcome, FormErrors, Tabs, check, onFields, summary, useAdmAct, useExport } from './adminParts.jsx';

// Part 29.04: template packs by module (list report, UI v3 §3.1) and the bulk data entry workspace (form): a grid checked by the Excel
// engine on every edit, paste from Excel, a draft batch, and the batch submitted whole — approval-controlled data goes to the module approver
// before it is imported all or nothing. Bulk entry is desk work: on a phone the page says so and the grid scrolls inside its frame.
// P741: each tab says what it shows; save, submit, publish and the batch decisions are checked on press with a summary that links to the
// field or cell (no silently disabled button) and keep what was typed; a batch changed elsewhere offers Reload; the row check says when it
// is checking and when it could not; cancelling a batch is asked first; a missing batch is said as missing; a download says its outcome.

const read = async (path) => (await api.get(path)).data;
const send = (method, path, body) => api[method](path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/bulk${p.toString() ? `?${p}` : ''}`);
};
const ST = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', RETURNED: 'RETURNED', REJECTED: 'REJECTED', IMPORTED: 'APPROVED', FAILED: 'REJECTED', CANCELLED: 'CANCELLED' };
const blank = (cols) => Object.fromEntries(cols.map((c) => [c.key, '']));
const filled = (r) => Object.values(r).some((v) => String(v ?? '').trim() !== '');
const denied = (t) => <NoPermission what={t('pageTitle')} permission="adm.bulk.use" />;
const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);

function Packs() {
  const t = useT('bk'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const q = useQuery({ queryKey: ['bk', 'packs'], queryFn: () => read('/admin/bulk/packs'), retry: false });
  const [pub, setPub] = useState({});
  const [notice, setNotice] = useState(null);
  const [at, setAt] = useState(null);
  const x = useExport();
  const act = useAdmAct('bk');
  if (q.isPending) return <Skeleton label={t('tab.packs')} rows={5} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const rows = q.data.rows;
  const importable = rows.reduce((n, p) => n + p.templates.filter((y) => y.canImport).length, 0);
  const publish = async (p) => {
    const f = { ins: `bk-ins-${p.code}`, notes: `bk-notes-${p.code}` }; const v = pub[p.code] ?? {};
    const ins = v.instructions ?? p.instructions; const notes = (v.notes ?? '').trim(); setAt(p.code); setNotice(null);
    if (!check(act.setError, { [f.notes]: notes.length < 5 ? t('v.notes') : null, [f.ins]: String(ins ?? '').length > 5000 ? t('v.instructions') : null }, summary(tf))) return;
    const r = await act.go(() => send('post', `/admin/bulk/packs/${p.code}/versions`, { instructions: ins, notes }));
    if (r) { setPub({ ...pub, [p.code]: {} }); setNotice(t('n.published', { name: p.name, v: r.data?.version ?? p.version + 1 })); } else act.setError((e) => onFields(e, { notes: f.notes, instructions: f.ins }));
  };
  return <>
    <p className="muted small" data-testid="bk-scope">{t('packs.scope', { n: rows.length, m: importable })}</p>
    <Notice text={notice} testid="bk-pub-notice" />
    <ExportOutcome x={x} testid="bk-dl-outcome" />
    <ul className="bk-cards" data-testid="bk-packs">{rows.map((p) => { const mine = at === p.code ? act.error : null; return <li key={p.code} className="bk-card" data-testid="bk-pack" data-code={p.code}>
      <div className="actions-row"><strong>{p.name}</strong><StatusBadge status="APPROVED" label={t('version', { v: p.version })} size="sm" /></div>
      <p className="muted small">{p.module} · {t('published', { by: p.publishedBy, at: p.publishedAt ? dateTime(p.publishedAt) : t('builtIn') })}</p>
      <p className="small">{p.notes}</p>
      <ul className="bk-templates">{p.templates.map((y) => <li key={y.code} data-testid="bk-template">
        <span><strong>{y.label}</strong> <span className="muted small">{y.needsApproval ? t('approvedBy', { role: y.approver }) : t('ownFlow')}</span></span>
        {y.canImport ? <button type="button" className="btn" onClick={() => go({ tab: 'workspace', template: y.code, pack: p.code, batch: '' })} data-testid="bk-enter"><Truncate text={t('enter')} /></button> : <span className="muted small">{t('noRight')}</span>}
      </li>)}</ul>
      {p.missing.length > 0 && <p className="muted small">{t('missing', { n: p.missing.length })}</p>}
      <div className="actions-row"><button type="button" className="btn btn-primary" disabled={x.busy} aria-busy={x.busy} onClick={() => x.get(() => downloadReport(`/api/v1/admin/bulk/packs/${p.code}/download`, `${p.code}-pack-v${p.version}.zip`), t('x.pack', { name: p.name, v: p.version }))} data-testid="bk-download"><Truncate text={x.busy ? t('x.saving') : t('download')} /></button></div>
      <details className="bk-history"><summary><Truncate text={t('history')} /></summary><ul>{p.history.map((h) => <li key={h.version} className="small">v{h.version} · {t(`ps.${h.status}`)} · {h.notes} · {h.by}</li>)}</ul></details>
      {q.data.canManage && <details className="bk-history"><summary><Truncate text={t('publish')} /></summary>
        <form className="bk-form" noValidate onSubmit={(e) => { e.preventDefault(); publish(p); }} aria-busy={act.busy}>
          <FormErrors error={mine} labels={{ [`bk-ins-${p.code}`]: t('instructions'), [`bk-notes-${p.code}`]: t('notes') }} testid="bk-pub-errors" />
          <Field name={`bk-ins-${p.code}`} label={t('instructions')} error={mine}><textarea id={`bk-ins-${p.code}`} name={`bk-ins-${p.code}`} rows={3} value={pub[p.code]?.instructions ?? p.instructions} onChange={(e) => setPub({ ...pub, [p.code]: { ...pub[p.code], instructions: e.target.value } })} /></Field>
          <Field name={`bk-notes-${p.code}`} label={t('notes')} error={mine}><input id={`bk-notes-${p.code}`} name={`bk-notes-${p.code}`} value={pub[p.code]?.notes ?? ''} onChange={(e) => setPub({ ...pub, [p.code]: { ...pub[p.code], notes: e.target.value } })} /></Field>
          <button type="submit" className="btn" disabled={act.busy} data-testid="bk-publish"><Truncate text={act.busy && at === p.code ? t('publishing') : t('publishBtn')} /></button>
        </form></details>}
    </li>; })}</ul>
  </>;
}

function Grid({ cols, rows, setRows, errors, locked }) {
  const t = useT('bk');
  const paste = (r0, c0) => (e) => {
    const text = e.clipboardData.getData('text/plain');
    if (!/[\t\n]/.test(text)) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    const next = rows.map((r) => ({ ...r }));
    lines.forEach((cells, i) => {
      const ri = r0 + i; while (next.length <= ri) next.push(blank(cols));
      cells.forEach((v, j) => { const c = cols[c0 + j]; if (c) next[ri][c.key] = v.trim(); });
    });
    setRows(next);
  };
  const set = (ri, key, v) => setRows(rows.map((r, i) => (i === ri ? { ...r, [key]: v } : r)));
  return <div className="bk-grid-frame" role="region" aria-label={t('grid')} tabIndex={0}>
    <table className="bk-grid" data-testid="bk-grid">
      <caption className="sr-only">{t('grid')}</caption>
      <thead><tr><th scope="col">#</th>{cols.map((c) => <th key={c.key} scope="col" title={c.help}>{c.label}{c.required ? ' *' : ''}</th>)}<th scope="col"><span className="sr-only">{t('remove')}</span></th></tr></thead>
      <tbody>{rows.map((r, ri) => <tr key={ri} data-testid="bk-row">
        <th scope="row">{ri + 1}</th>
        {cols.map((c, ci) => { const err = errors[`${ri}:${c.key}`]; const id = `bk-${ri}-${c.key}`; const props = { id, name: id, value: r[c.key] ?? '', disabled: locked, 'aria-label': `${c.label} ${ri + 1}`, 'aria-invalid': err ? 'true' : undefined, 'aria-describedby': err ? `${id}-err` : undefined, title: err ?? c.help, className: err ? 'bk-bad' : undefined, onPaste: paste(ri, ci), 'data-cell': `${ri}:${c.key}` };
          return <td key={c.key} data-label={c.label + (c.required ? ' *' : '')}>{c.type === 'enum' || c.type === 'bool'
            ? <select {...props} onChange={(e) => set(ri, c.key, e.target.value)}><option value="" />{(c.values ?? []).map((v) => <option key={v} value={v}>{v}</option>)}</select>
            : <input {...props} inputMode={['int', 'decimal', 'money'].includes(c.type) ? 'decimal' : undefined} list={c.type === 'lookup' && c.values?.length ? `bk-list-${c.key}` : undefined} onChange={(e) => set(ri, c.key, e.target.value)} />}
            {err && <span id={`${id}-err`} className="sr-only">{err}</span>}</td>; })}
        <td data-label={t('remove')}><button type="button" className="btn bk-x" disabled={locked} aria-label={t('removeRow', { n: ri + 1 })} onClick={() => setRows(rows.length > 1 ? rows.filter((_, i) => i !== ri) : [blank(cols)])}>×</button></td>
      </tr>)}</tbody>
    </table>
    {cols.filter((c) => c.type === 'lookup' && c.values?.length).map((c) => <datalist key={c.key} id={`bk-list-${c.key}`}>{c.values.map((v) => <option key={v} value={v} />)}</datalist>)}
  </div>;
}

function Workspace() {
  const t = useT('bk'); const tf = useT('fin');
  const { number } = useFormat();
  const search = useSearch();
  const code = search.get('template') ?? '';
  const batchId = search.get('batch') ?? '';
  const packCode = search.get('pack') ?? '';
  const packs = useQuery({ queryKey: ['bk', 'packs'], queryFn: () => read('/admin/bulk/packs'), retry: false });
  const batchQ = useQuery({ queryKey: ['bk', 'batch', batchId], queryFn: () => read(`/admin/bulk/batches/${batchId}`), enabled: Boolean(batchId), retry: false });
  const tcode = batchQ.data?.templateCode ?? code;
  const colsQ = useQuery({ queryKey: ['bk', 'cols', tcode], queryFn: () => read(`/admin/bulk/templates/${tcode}`), enabled: Boolean(tcode), retry: false });
  const [rows, setRows] = useState([]);
  const [title, setTitle] = useState('');
  const [onExisting, setOnExisting] = useState('ERROR');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [checking, setChecking] = useState('idle');
  const [again, setAgain] = useState(0);
  const [batch, setBatch] = useState(null);
  const [notice, setNotice] = useState(null);
  const loadedFor = useRef('');
  const act = useAdmAct('bk');
  const cols = useMemo(() => colsQ.data?.columns ?? [], [colsQ.data]);
  useEffect(() => {
    const k = `${tcode}:${batchId}:${batchQ.data?.rowVersion ?? ''}`;
    if (!cols.length || loadedFor.current === k || (batchId && !batchQ.data)) return;
    loadedFor.current = k;
    if (batchQ.data) { setRows([...batchQ.data.data.map((r) => ({ ...blank(cols), ...r })), blank(cols)]); setTitle(batchQ.data.title); setOnExisting(batchQ.data.onExisting); setBatch(batchQ.data); }
    else { setRows(Array.from({ length: 8 }, () => blank(cols))); setTitle(''); setBatch(null); }
  }, [cols, tcode, batchId, batchQ.data]);
  // FR-02: every edit is checked by the engine (debounced); the cells in error are highlighted with the reason. P741: the page says it is
  // checking, and says so when the check could not run (the rows are kept and checked again on the next edit or on Check again).
  useEffect(() => {
    if (!cols.length || !rows.some(filled)) { setErrors({}); setResult(null); setChecking('idle'); return undefined; }
    setChecking('busy');
    const timer = setTimeout(async () => {
      const idx = rows.map((r, i) => (filled(r) ? i : -1)).filter((i) => i >= 0);
      try {
        const res = (await api.post('/admin/bulk/check', { templateCode: tcode, rows: idx.map((i) => rows[i]), onExisting })).data.results;
        const map = {}; let bad = 0;
        for (const r of res) { if (r.errors.length) bad += 1; for (const e of r.errors) map[`${idx[r.line - 1]}:${e.column ?? cols[0].key}`] = e.message; }
        setErrors(map); setChecking('done');
        setResult({ rows: res.length, bad, create: res.filter((r) => r.action === 'CREATE').length, update: res.filter((r) => r.action === 'UPDATE').length, list: res.filter((r) => r.errors.length).slice(0, 8).map((r) => ({ row: idx[r.line - 1] + 1, text: r.errors.map((e) => e.message).join(' ') })) });
      } catch { setChecking('failed'); }
    }, 500);
    return () => clearTimeout(timer);
  }, [rows, cols, tcode, onExisting, again]);
  const importable = (packs.data?.rows ?? []).flatMap((p) => p.templates.filter((x) => x.canImport).map((x) => ({ ...x, pack: p.code, packName: p.name })));
  const locked = Boolean(batch && !batch.canEdit);
  const firstBad = Object.keys(errors).sort((a, b) => Number(a.split(':')[0]) - Number(b.split(':')[0]))[0];
  const cell = (k) => `bk-${k.replace(':', '-')}`;
  const reload = async () => { loadedFor.current = ''; act.setError(null); await batchQ.refetch(); };
  const save = async () => {
    setNotice(null);
    const keep = rows.filter(filled);
    if (!check(act.setError, { 'bk-title': title.trim().length < 3 ? t('v.title') : null, [`bk-0-${cols[0]?.key}`]: keep.length ? null : t('v.rows') }, summary(tf))) return;
    const body = { templateCode: tcode, title: title.trim(), rows: keep, onExisting, ...(packCode ? { packCode } : {}) };
    const r = await act.go(() => (batch ? send('put', `/admin/bulk/batches/${batch.id}`, { ...body, version: batch.rowVersion }) : send('post', '/admin/bulk/batches', body)));
    if (!r) { act.setError((e) => onFields(e, { title: 'bk-title' })); return; }
    setBatch(r.data); loadedFor.current = `${tcode}:${r.data.id}:${r.data.rowVersion}`; go({ batch: r.data.id });
    setNotice(t('n.saved', { no: r.data.docNo, n: number(r.data.rows, { decimals: 0 }), e: number(r.data.errors, { decimals: 0 }) }));
  };
  const submit = async () => {
    setNotice(null);
    const bad = result?.bad ?? 0;
    if (!check(act.setError, { 'bk-reason': reason.trim().length < 5 ? t('v.reason') : null, ...(bad && firstBad ? { [cell(firstBad)]: t('v.bad', { n: number(bad, { decimals: 0 }) }) } : {}) }, summary(tf))) return;
    const r = await act.go(() => send('post', `/admin/bulk/batches/${batch.id}/submit`, { reason: reason.trim(), version: batch.rowVersion }));
    if (!r) { act.setError((e) => onFields(e, { reason: 'bk-reason' })); return; }
    setBatch(r.data); loadedFor.current = `${tcode}:${r.data.id}:${r.data.rowVersion}`;
    setNotice(r.data.status === 'IMPORTED' ? t('n.imported', { no: r.data.docNo, c: number(r.data.result?.created ?? 0, { decimals: 0 }), u: number(r.data.result?.updated ?? 0, { decimals: 0 }) }) : r.data.status === 'SUBMITTED' ? t('n.submitted', { no: r.data.docNo, role: colsQ.data?.approver ?? '' }) : t(`s.${r.data.status}`));
  };
  const labels = { 'bk-title': t('title'), 'bk-reason': t('reason'), ...Object.fromEntries(Object.keys(errors).map((k) => [cell(k), t('cell', { n: Number(k.split(':')[0]) + 1, col: cols.find((c) => c.key === k.split(':')[1])?.label ?? '' })])), [`bk-0-${cols[0]?.key}`]: t('grid') };
  if (batchId && batchQ.error) return batchQ.error.status === 404 ? <Missing title={t('m.batch')} body={t('m.batchBody')} back={t('m.back')} onBack={() => go({ tab: 'batches', batch: '', template: '', pack: '' })} />
    : batchQ.error.status === 403 ? denied(t) : <ErrorState error={batchQ.error} onRetry={batchQ.refetch} />;
  return <>
    <p className="bk-desk" data-testid="bk-desk">{t('desk')}</p>
    <div className="toolbar">
      <Field name="bk-template" label={t('template')}><select id="bk-template" value={tcode} onChange={(e) => { const x = importable.find((i) => i.code === e.target.value); go({ template: e.target.value, pack: x?.pack ?? '', batch: '' }); }} disabled={Boolean(batchId)}>
        <option value="">{t('choose')}</option>{importable.map((x) => <option key={`${x.pack}-${x.code}`} value={x.code}>{x.packName} · {x.label}</option>)}</select></Field>
    </div>
    {!tcode && !batchId ? <EmptyState title={t('pick')} message={t('pickBody')} action={<button type="button" className="btn" onClick={() => go({ tab: '' })}><Truncate text={t('tab.packs')} /></button>} />
      : colsQ.isPending || (batchId && batchQ.isPending) ? <Skeleton label={t('tab.workspace')} rows={6} />
      : colsQ.error ? (colsQ.error.status === 403 ? <NoPermission what={t('importOf', { what: tcode })} permission="adm.bulk.use" /> : <ErrorState error={colsQ.error} onRetry={colsQ.refetch} />)
      : <Card title={colsQ.data.label} subtitle={colsQ.data.needsApproval ? t('needsApproval', { role: colsQ.data.approver }) : t('ownFlowLong')} testid="bk-workspace">
        <p className="muted small" data-testid="bk-ws-scope">{t('ws.scope', { label: colsQ.data.label, n: cols.length, req: cols.filter((c) => c.required).length })}</p>
        {batch && <p className="small" data-testid="bk-batch">{batch.docNo} · <StatusBadge status={ST[batch.status]} label={t(`s.${batch.status}`)} size="sm" />{batch.result ? ` · ${t('result', { c: number(batch.result.created, { decimals: 0 }), u: number(batch.result.updated, { decimals: 0 }) })}` : ''}{locked ? ` · ${t('locked')}` : ''}</p>}
        {batch?.rowErrors?.length > 0 && batch.status === 'FAILED' && <p role="alert" className="small bk-problem">{batch.rowErrors.flatMap((r) => r.errors.map((e) => e.message)).join(' ')}</p>}
        <Notice text={notice} testid="bk-notice" />
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-busy={act.busy}>
          <FormErrors error={act.error} labels={labels} testid="bk-form-errors"
            action={act.error?.status === 409 ? <button type="button" className="btn" onClick={reload} data-testid="bk-reload"><Truncate text={t('reload')} /></button> : null} />
          <div className="bk-form">
            <Field name="bk-title" label={t('title')} error={act.error}><input id="bk-title" name="bk-title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={locked} maxLength={120} /></Field>
            <Field name="bk-existing" label={t('existing')}><select id="bk-existing" value={onExisting} onChange={(e) => setOnExisting(e.target.value)} disabled={locked}>{colsQ.data.onExisting.map((o) => <option key={o} value={o}>{t(`ex.${o}`)}</option>)}</select></Field>
          </div>
          <p className="muted small">{t('pasteHelp')}</p>
          <Grid cols={cols} rows={rows} setRows={setRows} errors={errors} locked={locked} />
          <div className="actions-row bk-bar">
            {!locked && <button type="button" className="btn" onClick={() => setRows([...rows, ...Array.from({ length: 5 }, () => blank(cols))])}><Truncate text={t('addRows')} /></button>}
            {checking === 'busy' && <span className="small muted" role="status" data-testid="bk-checking">{t('checking')}</span>}
            {checking === 'failed' && <span className="small field-error" role="alert" data-testid="bk-check-failed">{t('checkFailed')} <button type="button" className="btn" onClick={() => setAgain(again + 1)} data-testid="bk-check-again"><Truncate text={t('checkAgain')} /></button></span>}
            {checking === 'done' && result && <span className="small" role="status" data-testid="bk-summary">{t('summary', { n: number(result.rows, { decimals: 0 }), bad: number(result.bad, { decimals: 0 }), c: number(result.create, { decimals: 0 }), u: number(result.update, { decimals: 0 }) })}</span>}
          </div>
          {checking === 'done' && result?.list?.length > 0 && <ul className="bk-errors" data-testid="bk-errors">{result.list.map((e) => <li key={e.row} className="small">{t('rowErr', { n: e.row, text: e.text })}</li>)}</ul>}
          {!locked && <div className="bk-form">
            <button type="submit" className="btn" disabled={act.busy} data-testid="bk-save"><Truncate text={act.busy ? t('saving') : t('saveDraft')} /></button>
            {!batch && <p className="muted small">{t('saveFirst')}</p>}
          </div>}
          {!locked && batch && <div className="bk-form">
            <Field name="bk-reason" label={t('reason')} error={act.error}><input id="bk-reason" name="bk-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
            <p className="muted small" id="bk-submit-note">{colsQ.data.needsApproval ? t('submitNote', { role: colsQ.data.approver }) : t('submitNoteOwn')}</p>
            <button type="button" className="btn btn-primary" disabled={act.busy} aria-describedby="bk-submit-note" onClick={submit} data-testid="bk-submit"><Truncate text={colsQ.data.needsApproval ? t('submit') : t('submitImport')} /></button>
          </div>}
        </form>
      </Card>}
  </>;
}

function Batches() {
  const t = useT('bk'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const scope = search.get('scope') ?? 'mine';
  const status = search.get('status') ?? '';
  const q = useQuery({ queryKey: ['bk', 'batches', scope, status], queryFn: () => read(`/admin/bulk/batches?scope=${scope}${status ? `&status=${status}` : ''}`), retry: false });
  const [comment, setComment] = useState({});
  const [asking, setAsking] = useState(null);
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('bk');
  if (q.isPending) return <Skeleton label={t('tab.batches')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const tag = (b) => (x) => act.setError(typeof x === 'function' ? (e) => { const y = x(e); return y && { ...y, at: b.id }; } : x && { ...x, at: b.id });
  const decide = async (b, action) => {
    const f = `bk-c-${b.id}`; const c = (comment[b.id] ?? '').trim(); setNotice(null);
    if (action !== 'approve' && !check(tag(b), { [f]: c.length < 5 ? t('v.comment') : null }, summary(tf))) return;
    const r = await act.go(() => send('post', `/admin/bulk/batches/${b.id}/act`, { action, comment: c || undefined }));
    if (r) { setComment({ ...comment, [b.id]: '' }); setNotice(r.data?.status === 'FAILED' ? t('n.failed', { no: b.docNo }) : t(`n.${action}`, { no: b.docNo })); } else act.setError((e) => (e ? { ...onFields(e, { comment: f }), at: b.id } : e));
  };
  const cancel = async (b) => {
    setNotice(null);
    const r = await act.go(() => send('post', `/admin/bulk/batches/${b.id}/cancel`, {}));
    setAsking(null); if (r) setNotice(t('n.cancelled', { no: b.docNo })); else tag(b)((e) => e);
  };
  const rows = q.data.rows;
  return <>
    <div className="toolbar">
      <Field name="bk-scope" label={t('show')}><select id="bk-scope" value={scope} onChange={(e) => go({ scope: e.target.value === 'mine' ? '' : e.target.value })}><option value="mine">{t('sc.mine')}</option><option value="approve">{t('sc.approve', { n: q.data.awaiting })}</option>{q.data.canViewAll && <option value="all">{t('sc.all')}</option>}</select></Field>
      <Field name="bk-status" label={t('status')}><select id="bk-status" value={status} onChange={(e) => go({ status: e.target.value })}><option value="">{t('all')}</option>{Object.keys(ST).map((s) => <option key={s} value={s}>{t(`s.${s}`)}</option>)}</select></Field>
    </div>
    <p className="muted small" data-testid="bk-b-scope">{t('b.scope', { n: number(rows.length, { decimals: 0 }), total: number(q.data.total, { decimals: 0 }), scope: t(`sc.${scope}`, { n: q.data.awaiting }), status: status ? t(`s.${status}`) : t('all') })}</p>
    <Notice text={notice} testid="bk-b-notice" />
    {!rows.length ? (status
      ? <EmptyState title={t('noBatchesOf', { status: t(`s.${status}`) })} message={t('noBatchesOfBody')} action={<button type="button" className="btn" onClick={() => go({ status: '' })} data-testid="bk-show-all"><Truncate text={t('showAll')} /></button>} />
      : <EmptyState title={t('noBatches')} message={t('noBatchesBody')} action={<button type="button" className="btn" onClick={() => go({ tab: '', scope: '', status: '' })}><Truncate text={t('tab.packs')} /></button>} />) :
      <Card title={t('tab.batches')} count={{ shown: rows.length, total: q.data.total }} testid="bk-batches">
        <ul className="bk-cards">{rows.map((b) => { const mine = act.error?.at === b.id ? act.error : null; return <li key={b.id} className="bk-card" data-testid="bk-batch-card">
          <div className="actions-row"><strong>{b.docNo} · {b.title}</strong><StatusBadge status={ST[b.status]} label={t(`s.${b.status}`)} size="sm" /></div>
          <p className="muted small">{b.template} · {t('rowsN', { n: number(b.rows, { decimals: 0 }), e: number(b.errors, { decimals: 0 }) })} · {b.by} · {dateTime(b.createdAt)}</p>
          {b.needsApproval && <p className="muted small">{t('approvedBy', { role: b.approver })}</p>}
          {b.result && <p className="small">{t('result', { c: number(b.result.created, { decimals: 0 }), u: number(b.result.updated, { decimals: 0 }) })}</p>}
          {mine && !(b.canApprove && b.status === 'SUBMITTED') && <FormErrors error={mine} testid="bk-act-errors" />}
          <div className="actions-row">
            {(b.canEdit || b.status !== 'DRAFT') && <button type="button" className="btn" onClick={() => go({ tab: 'workspace', batch: b.id, template: b.templateCode, scope: '', status: '' })}><Truncate text={b.canEdit ? t('open') : t('view')} /></button>}
            {b.canEdit && b.status !== 'FAILED' && asking !== b.id && <button type="button" className="btn" disabled={act.busy} onClick={() => setAsking(b.id)} data-testid="bk-cancel"><Truncate text={t('cancel')} /></button>}
          </div>
          {asking === b.id && <div className="bk-confirm" role="group" aria-label={t('cancel')} data-testid="bk-cancel-confirm">
            <p className="small">{t('cancelAsk', { no: b.docNo })}</p>
            <div className="actions-row"><button type="button" className="btn" onClick={() => setAsking(null)}><Truncate text={t('keep')} /></button>
              <button type="button" className="btn btn-primary" disabled={act.busy} onClick={() => cancel(b)} data-testid="bk-cancel-yes"><Truncate text={t('cancelYes')} /></button></div>
          </div>}
          {b.canApprove && b.status === 'SUBMITTED' && <form className="bk-decide" noValidate onSubmit={(e) => { e.preventDefault(); decide(b, 'approve'); }} aria-busy={act.busy}>
            <FormErrors error={mine} labels={{ [`bk-c-${b.id}`]: t('comment') }} testid="bk-act-errors"
              action={mine?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="bk-reload"><Truncate text={t('reloadList')} /></button> : null} />
            <Field name={`bk-c-${b.id}`} label={t('comment')} error={mine}><input id={`bk-c-${b.id}`} name={`bk-c-${b.id}`} value={comment[b.id] ?? ''} onChange={(e) => setComment({ ...comment, [b.id]: e.target.value })} maxLength={500} /></Field>
            <p className="muted small" id={`bk-act-note-${b.id}`}>{t('decideNote')}</p>
            <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-describedby={`bk-act-note-${b.id}`} data-testid="bk-approve"><Truncate text={t('approve')} /></button>
              <button type="button" className="btn" disabled={act.busy} onClick={() => decide(b, 'return')} data-testid="bk-return"><Truncate text={t('return')} /></button>
              <button type="button" className="btn" disabled={act.busy} onClick={() => decide(b, 'reject')} data-testid="bk-reject"><Truncate text={t('reject')} /></button></div>
          </form>}
        </li>; })}</ul>
      </Card>}
  </>;
}

export function BulkEntry() {
  const t = useT('bk');
  const search = useSearch();
  usePageTitle(t('pageTitle'));
  const tabs = ['packs', 'workspace', 'batches'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'packs';
  return <section aria-labelledby="bk-h" data-testid="bk-page" className="admin-page fin-page fin-masters adm-bk">
    <PageHeader id="bk-h" title={t('pageTitle')} subtitle={t('subtitle')} />
    <div data-testid="bk-tabs"><Tabs prefix="bk" label={t('pageTitle')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'packs' ? '' : k, template: '', batch: '', pack: '', scope: '', status: '' })} /></div>
    <div id="bk-panel" role="tabpanel" aria-labelledby={`bk-tab-${tab}`}>
      {tab === 'packs' && <Packs />}
      {tab === 'workspace' && <Workspace />}
      {tab === 'batches' && <Batches />}
    </div>
  </section>;
}
