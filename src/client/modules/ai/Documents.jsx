import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { ExportOutcome, FormErrors, Missing, Scroll, check, summary, useAiAct, useExport } from './aiParts.jsx';

// Part 28.04: Extraction Review (worklist, UI v3 §3.1). The queue of documents read on upload, oldest first with its SLA chip; a document opens
// beside its suggested fields, each with its confidence and the place in the text it came from. Accepting creates a draft in the owner module
// (22.06 invoice, 11.05 letter, 21.01 clauses, 04.10 validity); a field below the confidence threshold must be confirmed or corrected (BR-01).
// P735: accepting and rejecting are checked with a summary that leads to each field (what was typed is kept); a review changed elsewhere offers
// Reload; a missing extraction is said; the queue says what it shows of how many, and the export its progress and outcome; 44 px targets.

const read = async (path) => (await api.get(path)).data;
const write = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); const s = p.toString(); return s ? `?${s}` : ''; };
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/ai/documents${p.toString() ? `?${p}` : ''}`);
};
const SLA_TONE = { ON_TIME: 'APPROVED', DUE_SOON: 'AT_RISK', OVERDUE: 'REJECTED' };
const STATUS_TONE = { EXTRACTED: 'IN_REVIEW', NO_TEXT: 'DRAFT', ACCEPTED: 'APPROVED', REJECTED: 'CANCELLED', FAILED: 'REJECTED' };
const CATS = ['NOTICE', 'TIME_BAR', 'VARIATION', 'PAYMENT', 'TERMINATION', 'LD', 'PVC', 'DISPUTE', 'INSURANCE', 'SECURITY', 'OTHER'];
const pct = (v) => `${Math.round(Number(v) * 100)}%`;
// PACK-63: the GST invoice fields are labelled from the catalogue (en, hi, te); the older fields keep the label the server gives
const GST_FIELDS = new Set(['buyerGstin', 'placeOfSupply', 'hsnCodes', 'cgst', 'sgst', 'igst', 'cgstRate', 'sgstRate', 'igstRate', 'reverseCharge', 'irn', 'ewayBillNo', 'gstCheck']);

/** The text with the source of each suggested field marked. */
function SourceText({ text, fields, active }) {
  const spans = fields.filter((f) => f.start != null).sort((a, b) => a.start - b.start);
  const parts = []; let at = 0;
  for (const f of spans) { if (f.start < at) continue; parts.push(text.slice(at, f.start)); parts.push(<mark key={f.key} className={active === f.key ? 'di-mark is-active' : 'di-mark'} data-field={f.key}>{text.slice(f.start, f.end)}</mark>); at = f.end; }
  parts.push(text.slice(at));
  return <pre className="di-text" data-testid="di-text">{parts}</pre>;
}

function Review({ id }) {
  const t = useT('di'); const tf = useT('fin');
  const { date } = useFormat();
  const q = useQuery({ queryKey: ['di', 'one', id], queryFn: () => read(`/ai/documents/${id}`), retry: false });
  const [values, setValues] = useState({});
  const [confirmed, setConfirmed] = useState([]);
  const [target, setTarget] = useState({});
  const [clauses, setClauses] = useState({});
  const [active, setActive] = useState(null);
  const [why, setWhy] = useState('');
  const [notice, setNotice] = useState(null);
  const act = useAiAct('di');
  // The old rowVersion is still on screen until the refreshed extraction arrives.
  const busy = act.busy || q.isFetching;
  const stale = act.error?.status === 409;
  const error = act.error;
  if (q.isPending) return <Skeleton label={t('detail')} rows={8} />;
  if (q.error?.status === 404) return <Missing title={t('missing')} body={t('missingBody')} back={t('back')} onBack={() => go({ id: '' })} />;
  if (q.error?.status === 403) return <NoPermission what={t('detail')} permission="ai.docintel.view" />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data;
  const isImage = /\.(png|jpe?g)$/i.test(x.fileName);
  const tg = x.targets ?? {};
  const labelOf = (f) => (GST_FIELDS.has(f.key) ? t(`fld.${f.key}`) : f.label);
  const pending = x.fields.filter((f) => f.mustConfirm && !confirmed.includes(f.key) && (values[f.key] === undefined || String(values[f.key]) === String(f.value)));
  const picked = Object.entries(clauses).filter(([, c]) => c.pick).map(([i, c]) => ({ index: Number(i), category: c.category, confirmed: Boolean(c.confirmed) }));
  const targetField = x.docType === 'INVOICE' ? 'di-po' : x.docType === 'LETTER' ? 'di-project' : x.docType === 'CONTRACT' ? 'di-contract' : null;
  const targetMissing = (x.docType === 'INVOICE' && !target.poId) || (x.docType === 'LETTER' && !target.projectId) || (x.docType === 'CONTRACT' && !target.contractId);
  const labels = { ...Object.fromEntries(x.fields.map((f) => [`di-${f.key}`, labelOf(f)])), 'di-po': t('order'), 'di-project': t('project'), 'di-contract': t('contract'), 'di-clauses': t('clauses'), 'di-why': t('rejectWhy') };
  const reload = () => { act.reload(); setNotice(null); };
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setNotice(null);
    const problems = Object.fromEntries(pending.map((f) => [`di-${f.key}`, t('v.confirm')]));
    if (targetField) problems[targetField] = targetMissing ? t(`v.${targetField}`) : null;
    if (x.docType === 'CONTRACT') problems['di-clauses'] = picked.length ? null : t('v.clauses');
    if (!tg.kind) problems['di-po'] = t('noTarget');
    if (!check(act.setError, problems, summary(tf))) return;
    const res = await act.go(async () => (await write(`/ai/documents/${id}/accept`, { values, confirmed, target: Object.fromEntries(Object.entries(target).map(([k, v]) => [k, Number(v)])), ...(x.docType === 'CONTRACT' ? { clauses: picked } : {}), rowVersion: x.rowVersion })).data);
    if (res) setNotice(t('acceptedNotice', { what: res.applied?.label ?? tg.label ?? '' }));
  };
  const reject = async (e) => {
    e.preventDefault();
    if (busy) return;
    setNotice(null);
    if (!check(act.setError, { 'di-why': why.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    const res = await act.go(async () => (await write(`/ai/documents/${id}/reject`, { reason: why.trim(), rowVersion: x.rowVersion })).data);
    if (res) { setWhy(''); setNotice(t('rejectedNotice', { name: x.fileName })); }
  };
  const errors = <FormErrors error={error} labels={labels} testid="di-errors"
    action={stale ? <button type="button" className="btn" onClick={reload} data-testid="di-reload">{t('reload')}</button> : null} />;
  return <Card title={`${x.fileName}`} subtitle={`${x.docNo} · ${x.docTypeLabel} (${pct(x.classConfidence)}) · ${t(`engine.${x.engine}`)}`} testid="di-review" menu={<button type="button" className="btn" onClick={() => go({ id: '' })}>{t('back')}</button>}>
    <div className="actions-row"><StatusBadge status={STATUS_TONE[x.status]} label={t(`st.${x.status}`)} />{x.sla && <StatusBadge status={SLA_TONE[x.sla]} label={t(`sla.${x.sla}`, { h: x.ageHours })} size="sm" />}
      {x.duplicate && <StatusBadge status="AT_RISK" label={t(x.duplicate.kind === 'EXACT' ? 'dupExact' : 'dupNear', { name: x.duplicate.name, pct: pct(x.duplicate.similarity) })} />}</div>
    {x.reason && <p className="muted" role="status">{x.reason}</p>}
    <p className="muted small" data-testid="di-provenance">{t('provenance', { pct: pct(x.threshold) })}</p>
    {notice && <p role="status" data-testid="di-notice">{notice}</p>}
    <div className="di-split">
      <section className="di-doc" aria-label={t('document')}>
        {x.preview ? (isImage ? <img src={x.preview} alt={x.fileName} className="di-preview" /> : <p className="muted small"><a href={x.preview} target="_blank" rel="noreferrer">{t('openFile')}</a></p>) : <p className="muted small">{t('noPreview')}</p>}
        {x.text ? <SourceText text={x.text} fields={x.fields} active={active} /> : <EmptyState compact title={t('noText')} message={x.reason ?? ''} />}
      </section>
      <section className="di-fields" aria-label={t('fields')}>
        {x.status === 'ACCEPTED' && x.applied && <p role="status" data-testid="di-applied"><StatusBadge status="APPROVED" label={t('applied')} /> <Link to={x.applied.route}>{x.applied.label}</Link></p>}
        {x.status === 'REJECTED' && <p role="status" data-testid="di-rejected">{t('rejectedBy', { by: x.reviewedBy, note: x.reviewNote })}</p>}
        <form onSubmit={submit} noValidate data-testid="di-form" aria-busy={busy}>
          {x.can.review && errors}
          {x.fields.map((f) => <div key={f.key} className="di-field" data-testid="di-field" data-key={f.key} onFocus={() => setActive(f.key)}>
            <Field name={`di-${f.key}`} label={`${labelOf(f)}${f.mustConfirm ? ' *' : ''}`} hint={f.quote ? t('from', { quote: f.quote }) : null} error={error}>
              <input name={`di-${f.key}`} value={values[f.key] ?? f.value ?? ''} inputMode={typeof f.value === 'number' ? 'decimal' : 'text'} disabled={!x.can.review} onChange={(e) => setValues({ ...values, [f.key]: typeof f.value === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value })} />
            </Field>
            <div className="actions-row"><StatusBadge status={f.mustConfirm ? 'AT_RISK' : 'APPROVED'} label={t('confidence', { pct: pct(f.confidence) })} size="sm" />
              {f.mustConfirm && x.can.review && <label className="di-confirm"><input type="checkbox" checked={confirmed.includes(f.key)} onChange={(e) => setConfirmed(e.target.checked ? [...confirmed, f.key] : confirmed.filter((k) => k !== f.key))} data-testid={`di-confirm-${f.key}`} aria-label={t('confirmField', { field: labelOf(f) })} /> {t('confirm')}</label>}</div>
          </div>)}
          {x.docType === 'CONTRACT' && <>
            {x.summary && <p className="muted small">{x.summary}</p>}
            <ul className="di-clauses" data-testid="di-clauses" id="di-clauses" tabIndex={-1}>{x.clauses.map((c) => { const st = clauses[c.index] ?? {}; return <li key={c.index}>
              <label className="di-confirm"><input type="checkbox" checked={Boolean(st.pick)} disabled={!x.can.review} onChange={(e) => setClauses({ ...clauses, [c.index]: { ...st, pick: e.target.checked, category: st.category ?? c.category } })} /> <strong>{c.clauseNo}</strong> {c.title}</label>
              <div className="muted small">{c.summary}{c.timeBarDays ? ` · ${t('timeBar', { n: c.timeBarDays })}` : ''}</div>
              <div className="actions-row"><label className="sr-only" htmlFor={`di-cat-${c.index}`}>{t('category')}</label><select id={`di-cat-${c.index}`} value={st.category ?? c.category} disabled={!x.can.review} onChange={(e) => setClauses({ ...clauses, [c.index]: { ...st, category: e.target.value } })}>{CATS.map((k) => <option key={k} value={k}>{t(`cat.${k}`)}</option>)}</select>
                <StatusBadge status={c.mustConfirm ? 'AT_RISK' : 'APPROVED'} label={t('confidence', { pct: pct(c.confidence) })} size="sm" />
                {c.mustConfirm && <label className="di-confirm"><input type="checkbox" checked={Boolean(st.confirmed)} disabled={!x.can.review} onChange={(e) => setClauses({ ...clauses, [c.index]: { ...st, confirmed: e.target.checked } })} /> {t('confirm')}</label>}</div>
            </li>; })}</ul>
          </>}
          {x.can.review && <>
            <h3>{tg.label ?? t('noTarget')}</h3>
            {x.docType === 'INVOICE' && <>
              <p className="muted small">{x.vendor ? t('vendorFound', { name: x.vendor.name }) : t('vendorMissing')}</p>
              <Field name="di-po" label={`${t('order')} *`} error={error}><select name="di-po" value={target.poId ?? ''} onChange={(e) => setTarget({ poId: e.target.value })}><option value="">{t('choose')}</option>{(tg.orders ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></Field>
            </>}
            {x.docType === 'LETTER' && <Field name="di-project" label={`${t('project')} *`} error={error}><select name="di-project" value={target.projectId ?? ''} onChange={(e) => setTarget({ projectId: e.target.value })}><option value="">{t('choose')}</option>{(tg.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>}
            {x.docType === 'CONTRACT' && <Field name="di-contract" label={`${t('contract')} *`} error={error}><select name="di-contract" value={target.contractId ?? ''} onChange={(e) => setTarget({ contractId: e.target.value })}><option value="">{t('choose')}</option>{(tg.contracts ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>}
            {x.docType === 'CERTIFICATE' && <p className="muted small">{tg.document ? t('certDoc', { doc: tg.document.label, until: tg.document.validUntil ? date(tg.document.validUntil) : '—' }) : t('certNoDoc')}</p>}
            {pending.length > 0 && <p className="muted small" role="status" data-testid="di-pending">{t('pending', { fields: pending.map(labelOf).join(', ') })}</p>}
            <p className="muted small" id="di-accept-note">{t('acceptNote', { what: tg.label ?? '' })}</p>
            <div className="actions-row di-actions">
              <button type="submit" className="btn btn-primary" disabled={busy} aria-describedby="di-accept-note" data-testid="di-accept">{act.busy ? t('working') : t('accept')}</button>
            </div>
          </>}
        </form>
        {x.can.reject ? (<form className="form-grid" noValidate onSubmit={reject} aria-busy={busy} data-testid="di-reject-form">
          {!x.can.review && errors}
          <Field name="di-why" label={t('rejectWhy')} hint={t('rejectHint')} error={error}><input name="di-why" value={why} minLength={5} maxLength={500} onChange={(e) => setWhy(e.target.value)} /></Field>
          <div className="actions-row di-actions"><button type="submit" className="btn" disabled={busy} data-testid="di-reject">{t('reject')}</button></div>
        </form>) : null}
      </section>
    </div>
  </Card>;
}

export function DocumentsPage() {
  const t = useT('di');
  const { number, dateTime } = useFormat();
  const search = useSearch();
  usePageTitle(t('title'));
  const xp = useExport();
  const [qError, setQError] = useState(null);
  const id = search.get('id');
  const status = search.get('status') ?? 'OPEN'; const docType = search.get('docType') ?? ''; const text = search.get('q') ?? '';
  const [qText, setQText] = useState(text);
  const [format, setFormat] = useState('xlsx');
  const q = useQuery({ queryKey: ['di', 'list', status, docType, text], queryFn: () => read(`/ai/documents${qs({ status, docType, q: text })}`), retry: false, enabled: !id });
  const header = <PageHeader id="di-h" title={t('title')} subtitle={t('subtitle')} />;
  if (id) return <section aria-labelledby="di-h" className="fin-page fin-masters ai-di" data-testid="di-page">{header}<Review id={id} /></section>;
  let body;
  if (q.isPending) body = <Skeleton label={t('title')} rows={6} />;
  else if (q.error?.status === 403) body = <NoPermission what={t('title')} permission="ai.docintel.view" />;
  else if (q.error) body = <ErrorState error={q.error} onRetry={q.refetch} />;
  else {
    const d = q.data;
    const open = Object.values(d.open).reduce((a, b) => a + b, 0);
    const find = (e) => { e.preventDefault(); const v = qText.trim(); if (v.length === 1) { setQError({ fields: { 'di-q': t('v.search') } }); return; } setQError(null); go({ q: v }); };
    body = <>
      <KpiRow testid="di-tiles" label={t('title')}>
        <KpiTile testid="di-open-all" label={t('toReview')} value={number(open, { decimals: 0 })} tone={open ? 'warning' : 'success'} to="/ai/documents">{t('oldestFirst')}</KpiTile>
        {d.types.filter((x) => x.code !== 'OTHER').map((x) => <KpiTile key={x.code} label={t(`type.${x.code}`)} value={number(d.open[x.code] ?? 0, { decimals: 0 })} to={`/ai/documents?docType=${x.code}`} />)}
      </KpiRow>
      <div className="toolbar">
        <Field name="di-status" label={t('status')}><select value={status} onChange={(e) => go({ status: e.target.value === 'OPEN' ? '' : e.target.value })}>{['OPEN', 'ACCEPTED', 'REJECTED', 'ALL'].map((s) => <option key={s} value={s}>{t(`f.${s}`)}</option>)}</select></Field>
        <Field name="di-type" label={t('docType')}><select value={docType} onChange={(e) => go({ docType: e.target.value })}><option value="">{t('allTypes')}</option>{d.types.map((x) => <option key={x.code} value={x.code}>{t(`type.${x.code}`)}</option>)}</select></Field>
        <form onSubmit={find} noValidate role="search" aria-label={t('search')}><Field name="di-q" label={t('search')} hint={t('searchHint')} error={qError}><input name="di-q" type="search" inputMode="search" maxLength={100} value={qText} onChange={(e) => setQText(e.target.value)} /></Field>
          <button type="submit" className="btn" data-testid="di-find">{t('find')}</button></form>
        <span className="actions-row"><label className="sr-only" htmlFor="di-format">{t('format')}</label><select id="di-format" value={format} onChange={(e) => setFormat(e.target.value)}>{['xlsx', 'csv', 'pdf'].map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}</select>
          <button type="button" className="btn" disabled={xp.busy || !d.total} aria-busy={xp.busy || undefined} aria-describedby="di-export-note" data-testid="di-export"
            onClick={() => xp.get(() => downloadReport(`/api/v1/ai/documents/export${qs({ status, docType, q: text, format })}`, `document-extractions.${format}`), t('exported', { n: d.total, f: format.toUpperCase() }))}>{xp.busy ? t('exporting') : t('export')}</button></span>
      </div>
      <p className="muted small" id="di-export-note">{d.total ? t('exportNote', { n: d.total }) : t('exportNone')}</p>
      <ExportOutcome x={xp} testid="di-export-outcome" />
      <p className="muted small" role="status" data-testid="di-scope">{t('scope', { shown: d.rows.length, total: d.total, status: t(`f.${status}`), type: docType ? t(`type.${docType}`) : t('allTypes') })}{text ? ` · ${t('scopeQ', { q: text })}` : ''}</p>
      <p className="muted small">{t('rule', { pct: pct(d.threshold) })}</p>
      {!d.rows.length ? <EmptyState title={status === 'OPEN' && !docType && !text ? t('empty') : t('noMatch')} message={status === 'OPEN' && !docType && !text ? t('emptyBody') : t('noMatchBody')} action={<Link to="/documents">{t('toRegister')}</Link>} /> :
        <Card title={t('queue')} count={{ shown: d.rows.length, total: d.total }} testid="di-card-queue">
          <Scroll label={t('queue')}><table className="data-table" data-testid="di-queue">
            <thead><tr><th>{t('file')}</th><th>{t('docType')}</th><th>{t('sla')}</th><th className="num">{t('toConfirm')}</th><th>{t('status')}</th><th>{t('extracted')}</th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.id} data-testid="di-row" data-type={r.docType}>
              <td data-label={t('file')}><Link to={`/ai/documents?id=${r.id}`}>{r.fileName}</Link><div className="muted small">{r.docNo}{r.duplicate ? ` · ${t(r.duplicate.kind === 'EXACT' ? 'dupShortExact' : 'dupShortNear')}` : ''}</div></td>
              <td data-label={t('docType')}>{t(`type.${r.docType}`)} <span className="muted small">{pct(r.classConfidence)}</span></td>
              <td data-label={t('sla')}>{r.sla ? <StatusBadge status={SLA_TONE[r.sla]} label={t(`sla.${r.sla}`, { h: r.ageHours })} size="sm" /> : '—'}</td>
              <td data-label={t('toConfirm')} className="num">{number(r.lowConfidence, { decimals: 0 })}</td>
              <td data-label={t('status')}><StatusBadge status={STATUS_TONE[r.status]} label={t(`st.${r.status}`)} size="sm" /></td>
              <td data-label={t('extracted')}>{dateTime(r.extractedAt)}</td>
            </tr>)}</tbody>
          </table></Scroll>
        </Card>}
    </>;
  }
  return <section aria-labelledby="di-h" className="fin-page fin-masters ai-di" data-testid="di-page">{header}{body}</section>;
}
