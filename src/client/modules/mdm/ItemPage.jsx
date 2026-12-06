import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDate, formatDateTime } from '../../platform/format.js';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import { api } from '../../platform/api/index.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { ITEM_STATUS, items, keyMaker, mdm, todayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './ItemPage.css';

// Item (Administration, part 06.03): the object page of one item. The header: code and version, status, type, category, base unit, rates where the person may see them, and the actions their role allows on
// this status (change, new version, out of use). Tabs: Details · Units · Specification · Bill of resources (work items and composites) · Makes and alternates · Documents · Usage (where used) · Price history
// · Approvals · Timeline · Discussion. A steward of the category changes the item; everyone reads it.
// P160: the open tab is in the address (a reload, a link or Back keeps it); Change, New version and Out of use are checked on the page with an error summary that links to the field, keep what was typed
// on any error, say "Saving…" while sent, send one key per body (a retry after a lost answer acts once) and, when someone else changed the item first, keep the entries and offer to reload it.
const TABS = [['details', 'Details'], ['uoms', 'Units'], ['spec', 'Specification'], ['resources', 'Bill of resources'], ['makes', 'Makes and alternates'], ['documents', 'Documents'], ['usage', 'Usage'], ['prices', 'Price history'], ['approvals', 'Approvals'], ['timeline', 'Timeline'], ['discussion', 'Discussion']];
const idFromUrl = () => Number(new URLSearchParams(window.location.search).get('id')) || null;
/** Back to the Item Master as it was left (its category, search, sort and page), when the item was opened from it in this tab. */
export const LIST_KEY = 'erp.items.list';
const backTo = () => { try { const u = window.sessionStorage.getItem(LIST_KEY); return u && u.startsWith('/admin/items') ? u : '/admin/items'; } catch { return '/admin/items'; } };
const tabFromUrl = () => { const k = new URLSearchParams(window.location.search).get('tab'); return TABS.some(([x]) => x === k) ? k : 'details'; };
export default function ItemPage() {
  const t = useT('mdm');
  const id = idFromUrl();
  const q = useQuery({ queryKey: ['mdm', 'item', id], queryFn: () => items.get(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.code} ${q.data.name}` : t('item.item'));
  const [tab, setTab] = useState(tabFromUrl);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (tab === 'details') p.delete('tab'); else p.set('tab', tab);
    const url = `${window.location.pathname}?${p}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [tab]);
  useEffect(() => { const back = () => setTab(tabFromUrl()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  if (!id) return <ErrorState title={t('item.noItemChosen')} error={{ message: 'Open an item from the Item Master.' }} />;
  if (q.error?.status === 403) return <NoPermission what="the item catalogue" permission="mdm.record.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('item.loadingTheItem')} rows={6} />;
  const r = q.data;
  const tabs = TABS.filter(([k]) => k !== 'resources' || r.hasResources);
  const onKey = (e) => { const i = tabs.findIndex(([k]) => k === tab); const n = e.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] : e.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length] : null; if (n) { e.preventDefault(); setTab(n[0]); document.getElementById(`it-tab-${n[0]}`)?.focus(); } };
  const sent = new URLSearchParams(window.location.search).get('sent');
  return (
    <section aria-labelledby="it-title" data-testid="item-page" className="it-page">
      <p className="it-back"><Link to={backTo()}>{t('item.itemMaster')}</Link></p>
      {sent && r.status === 'SUBMITTED' && <p className="mdm-banner" role="status" data-testid="it-sent">{t('item.sentTheStewardOf')}{' '}{r.category?.name} ({r.category?.stewardRole}{t('item.approvesItItCan')}</p>}
      <header className="op-header">
        <PageHeader id="it-title" title={<>{r.code}{r.versionNo > 1 ? ` v${r.versionNo}` : ''} · {r.name}</>} status={<StatusBadge status={ITEM_STATUS[r.status][0]} label={ITEM_STATUS[r.status][1]} />} />
        <dl className="op-figures">
          <div><dt>{t('item.type')}</dt><dd>{r.typeLabel}</dd></div><div><dt>{t('item.category')}</dt><dd>{r.category?.name}</dd></div><div><dt>{t('item.baseUnit')}</dt><dd data-testid="it-uom">{r.baseUom}</dd></div><div><dt>{t('item.hsnSacGst')}</dt><dd>{r.hsnSac ?? '—'} · {r.gstRate ?? '—'}</dd></div>
          {!r.ratesMasked && <div><dt>{t('item.standardRate')}</dt><dd className="num" data-testid="it-rate">₹{r.standardRate ?? '0'}</dd></div>}
          {!r.ratesMasked && <div><dt>{t('item.lastPurchaseRate')}</dt><dd className="num">{r.lastPurchaseRate ? `₹${r.lastPurchaseRate}` : t('item.noneYetFromProcurement')}</dd></div>}
          {r.hasResources && r.resourceCost != null && <div><dt>{t('item.resourcesPer', { baseUom: r.baseUom ?? '' })}</dt><dd className="num" data-testid="it-cost">₹{r.resourceCost}</dd></div>}
          <div><dt>{t('item.applies')}</dt><dd>{formatDate(r.effectiveFrom)}{r.effectiveTo ? ` to ${formatDate(r.effectiveTo)}` : " " + t('item.onwards')}</dd></div>
        </dl>
        <Actions r={r} />
      </header>
      <div role="tablist" aria-label={t('item.itemSections')} className="op-tabs" onKeyDown={onKey}>
        {tabs.map(([k, l]) => <button key={k} type="button" role="tab" id={`it-tab-${k}`} aria-selected={tab === k} aria-controls={`it-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`it-tab-${k}`}>{l}</button>)}
      </div>
      <div role="tabpanel" id={`it-panel-${tab}`} aria-labelledby={`it-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'details' && <Details r={r} />}
        {tab === 'uoms' && <Uoms r={r} />}
        {tab === 'spec' && <dl className="kv-list" data-testid="it-spec">{r.attributes.map((a) => <div className="kv" key={a.key}><dt>{a.label}{a.unit ? ` (${a.unit})` : ''}</dt><dd>{r.spec[a.key] ?? '—'}</dd></div>)}{Object.keys(r.spec).filter((k) => !r.attributes.some((a) => a.key === k)).map((k) => <div className="kv" key={k}><dt>{k}</dt><dd>{r.spec[k]}</dd></div>)}</dl>}
        {tab === 'resources' && <Resources r={r} />}
        {tab === 'makes' && <Makes r={r} />}
        {tab === 'documents' && <div data-testid="it-docs"><AttachmentList entity="mdm_item" entityId={r.id} canEdit={r.canEdit} />{r.canEdit && <FileUploader entity="mdm_item" entityId={r.id} />}</div>}
        {tab === 'usage' && (r.whereUsed.length === 0 ? <p className="muted">{t('item.notUsedYet')}</p> : <ul className="mdm-list" data-testid="it-usage">{r.whereUsed.map((u, i) => <li key={i}>{u.source}: {u.route ? <Link to={u.route}>{u.label}</Link> : u.label}{u.transaction ? <span className="muted small">{' '}{t('item.transaction')}</span> : null}</li>)}</ul>)}
        {tab === 'prices' && (r.ratesMasked ? <p className="muted">{t('item.ratesAreNotShown')}</p> : r.priceHistory.length === 0 ? <p className="muted">{t('item.noRateChangeYet')}</p> : <div className="table-wrap" tabIndex={0} role="region" aria-label={t('item.priceHistory')}><table className="grid"><thead><tr><th>{t('item.when')}</th><th>{t('item.by')}</th><th className="num">{t('item.before')}</th><th className="num">{t('item.rate')}</th></tr></thead><tbody>{r.priceHistory.map((p, i) => <tr key={i} data-testid="it-price"><td data-label="When">{formatDateTime(p.at)}</td><td data-label="By">{p.by}</td><td className="num" data-label="Before">{p.before ?? '—'}</td><td className="num" data-label="Rate">{p.rate}</td></tr>)}</tbody></table></div>)}
        {tab === 'approvals' && <Approvals r={r} />}
        {tab === 'timeline' && <TimelineTab entity="mdm_item" id={r.id} />}
        {tab === 'discussion' && <DiscussionTab entity="mdm_item" id={r.id} />}
      </div>
    </section>
  );
}

const DECIMAL = /^\d{1,13}(\.\d{1,4})?$/;
/** What is wrong with an item action before it is sent (paths are the field names the server uses). */
export function checkAction(mode, form, t) {
  const e = {};
  if (mode === 'edit') {
    if (!form.name.trim()) e.name = t('item.errName');
    if (String(form.standardRate ?? '').trim() && !DECIMAL.test(String(form.standardRate).trim())) e.standardRate = t('item.errRate');
  }
  if (mode === 'version') {
    if (!form.baseUom.trim()) e.baseUom = t('item.errUom');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.effectiveFrom)) e.effectiveFrom = t('item.errFrom');
    else if (form.effectiveFrom < todayIST()) e.effectiveFrom = t('item.errFromPast');
    if (form.justification.trim().length < 10) e.justification = t('item.errWhy');
  }
  if (mode === 'status' && form.reason.trim().length < 5) e.reason = t('item.errReason');
  return e;
}

function Actions({ r }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const [mode, setMode] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const keyOf = useRef(keyMaker()).current;
  const refresh = () => qc.invalidateQueries({ queryKey: ['mdm'] });
  const open = (m, f) => { setForm(f); setError(null); setDone(null); setMode(m); };
  const run = async (fn, body, message) => {
    if (busy) return;
    setDone(null);
    const problems = checkAction(mode, form, t);
    if (Object.keys(problems).length) { setError({ form: t('item.correctTheFields'), fields: problems }); return; }
    setBusy(true); setError(null);
    try { await fn(keyOf(JSON.stringify([mode, r.id, body]))); setMode(null); setDone(message); refresh(); } catch (e) {
      if (!e?.status) setError({ form: t('item.notSent'), fields: {} });
      else if (e.status === 409) setError({ ...errorInfo(e), conflict: true });
      else setError(errorInfo(e));
    } finally { setBusy(false); }
  };
  if (!r.canEdit) return r.versions.length > 1 ? <p className="muted small">{t('item.versions')}{' '}{r.versions.map((v) => <a key={v.id} href={`?id=${v.id}`} onClick={(e) => { e.preventDefault(); navigateTo(`/admin/items/item?id=${v.id}`); window.location.reload(); }}>v{v.versionNo} ({v.status.toLowerCase()}) </a>)}</p> : null;
  const fields = error?.fields ?? {};
  const labelOf = (p) => ({ name: t('item.name'), standardRate: t('item.standardRate2'), reason: mode === 'status' ? t('item.reasonRequired') : t('item.reason'), baseUom: t('item.baseUnit'), effectiveFrom: t('item.appliesFrom'), justification: t('item.whyRequired') }[p] ?? p);
  const summary = <>
    <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
    {error?.conflict && <div className="actions"><button type="button" className="btn" onClick={() => { setError(null); setMode(null); qc.invalidateQueries({ queryKey: ['mdm', 'item', r.id] }); }} data-testid="it-reload">{t('item.reloadTheItem')}</button></div>}
  </>;
  const inv = (k) => (fields[k] ? { 'aria-invalid': true } : {});
  const saveLabel = (l) => (busy ? t('item.saving') : l);
  return (
    <div className="actions-row" data-testid="it-actions">
      <button type="button" className="btn btn-primary" aria-expanded={mode === 'edit'} onClick={() => open('edit', { name: r.name, description: r.description ?? '', standardRate: r.standardRate ?? '', reason: '' })} data-testid="it-edit">{t('item.change')}</button>
      <button type="button" className="btn" aria-expanded={mode === 'version'} onClick={() => open('version', { baseUom: r.baseUom, effectiveFrom: '', justification: '' })} data-testid="it-version">{t('item.newVersion')}</button>
      <button type="button" className="btn" aria-expanded={mode === 'status'} onClick={() => open('status', { reason: '' })} data-testid="it-status">{r.status === 'ACTIVE' ? t('item.outOfUse') : t('item.backInUse')}</button>
      {done && <p className="mdm-banner it-done" role="status" data-testid="it-done">{done}</p>}
      {mode === 'edit' && (() => { const body = { name: form.name.trim(), description: form.description || null, standardRate: String(form.standardRate ?? '').trim() || undefined, version: r.rowVersion, reason: form.reason || undefined }; return (
        <form className="mdm-panel it-form" noValidate data-testid="it-edit-form" onSubmit={(e) => { e.preventDefault(); run((key) => items.update(r.id, body, key), body, t('item.savedChange')); }}>
          {summary}
          <Field label={t('item.name')} name="name" error={{ fields }}><input id="f-name" value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="it-edit-name" {...inv('name')} /></Field>
          <Field label={t('item.description')} name="description" error={{ fields }}><textarea id="f-description" rows="2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} data-testid="it-edit-desc" /></Field>
          {!r.ratesMasked && <Field label={t('item.standardRate2')} name="standardRate" error={{ fields }} hint={t('item.rateHint')}><input id="f-standardRate" inputMode="decimal" value={form.standardRate} onChange={(e) => setForm({ ...form, standardRate: e.target.value })} data-testid="it-edit-rate" {...inv('standardRate')} /></Field>}
          <Field label={t('item.reason')} name="reason" error={{ fields }}><input id="f-reason" value={form.reason} maxLength={300} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="it-edit-reason" /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => setMode(null)} disabled={busy}>{t('item.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="it-edit-save">{saveLabel(t('item.save'))}</button></div></form>); })()}
      {mode === 'version' && (() => { const body = { baseUom: form.baseUom.trim(), effectiveFrom: form.effectiveFrom, justification: form.justification.trim() }; return (
        <form className="mdm-panel it-form" noValidate data-testid="it-version-form" onSubmit={(e) => { e.preventDefault(); run((key) => items.newVersion(r.id, body, key), body, t('item.sentVersion')); }}>
          <p className="muted small">{r.usedInTransactions ? `${r.code} is used in ${r.usedInTransactions} transaction(s): a change of its base unit is a new version (BR-01).` : t('item.aNewVersionFrom')}</p>
          {summary}
          <Field label={t('item.baseUnit')} name="baseUom" error={{ fields }}><input id="f-baseUom" value={form.baseUom} maxLength={10} onChange={(e) => setForm({ ...form, baseUom: e.target.value.toUpperCase() })} data-testid="it-v-uom" {...inv('baseUom')} /></Field>
          <Field label={t('item.appliesFrom')} name="effectiveFrom" error={{ fields }}><input id="f-effectiveFrom" type="date" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} data-testid="it-v-from" {...inv('effectiveFrom')} /></Field>
          <Field label={t('item.whyRequired')} name="justification" error={{ fields }}><textarea id="f-justification" rows="2" value={form.justification} maxLength={500} onChange={(e) => setForm({ ...form, justification: e.target.value })} data-testid="it-v-why" {...inv('justification')} /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => setMode(null)} disabled={busy}>{t('item.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="it-v-send">{saveLabel(t('item.sendForApproval'))}</button></div></form>); })()}
      {mode === 'status' && (() => { const body = { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE', reason: form.reason.trim(), version: r.rowVersion }; return (
        <form className="mdm-panel it-form" noValidate data-testid="it-status-form" onSubmit={(e) => { e.preventDefault(); run((key) => items.setStatus(r.id, body, key), body, body.status === 'INACTIVE' ? t('item.nowOutOfUse') : t('item.nowInUse')); }}>
          {summary}
          <Field label={t('item.reasonRequired')} name="reason" error={{ fields }}><input id="f-reason" value={form.reason} maxLength={300} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="it-status-reason" {...inv('reason')} /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => setMode(null)} disabled={busy}>{t('item.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="it-status-confirm">{saveLabel(t('item.confirm'))}</button></div></form>); })()}
    </div>
  );
}

function Details({ r }) {
  const t = useT('mdm');
  return (
    <dl className="kv-list" data-testid="it-details">
      {[['Code', `${r.code}${r.versionNo > 1 ? ` (version ${r.versionNo})` : ''}`], ['Name', r.name], ['Name (Hindi)', r.nameHi], ['Description', r.description], ['Type', r.typeLabel], ['Category', r.category?.name], ['Stock tracked', r.stockTracked ? 'Yes' : 'No'], ['Batch tracked', r.batchTracked ? 'Yes' : 'No'], ['Serial numbers', r.serialTracked ? 'Yes' : 'No'], ['Shelf life', r.shelfLifeDays ? `${r.shelfLifeDays} days` : null], ['Reorder level', r.stockTracked ? `${r.reorderLevel} ${r.baseUom}` : null], ['Reorder quantity', r.stockTracked ? `${r.reorderQuantity} ${r.baseUom}` : null], ['Preferred brands', r.preferredBrands.join(', ')], ['Migrated from', r.legacyCode], ['Requested by', r.requestedBy]]
        .map(([k, v]) => <div className="kv" key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}
      {r.versions.length > 1 && <div className="kv"><dt>{t('item.versions2')}</dt><dd>{r.versions.map((v) => <span key={v.id}><Link to={`/admin/items/item?id=${v.id}`}>v{v.versionNo}</Link> {v.status.toLowerCase()}{' '}{t('item.from', { effectiveFrom: formatDate(v.effectiveFrom) })} ({v.baseUom}); </span>)}</dd></div>}
    </dl>
  );
}

function Uoms({ r }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const units = useQuery({ queryKey: ['mdm', 'common', 'uom', 'all'], queryFn: () => mdm.common('uom', { limit: 200, offset: 0 }), retry: false, staleTime: 300_000 });
  const [rows, setRows] = useState(r.uoms.map((u) => ({ uom: u.uom, factorToBase: u.factorToBase })));
  const [conv, setConv] = useState({ quantity: '1', from: r.uoms[0]?.uom ?? r.baseUom, to: r.baseUom, result: null });
  const [error, setError] = useState(null);
  const save = async () => { setError(null); try { await items.saveUoms(r.id, { uoms: rows.filter((x) => x.uom), version: r.rowVersion }); qc.invalidateQueries({ queryKey: ['mdm', 'item', r.id] }); } catch (e) { setError(errorInfo(e)); } };
  const test = async () => { setError(null); try { const o = await items.convert(r.id, { quantity: conv.quantity, from: conv.from, to: conv.to }); setConv({ ...conv, result: o.result }); } catch (e) { setError(errorInfo(e)); } };
  return (
    <div data-testid="it-uoms">
      <p>{t('item.baseUnit2')}{' '}<strong>{r.baseUom}</strong>{t('item.itemUnitsAreWritten')}</p>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('item.units')}><table className="grid"><thead><tr><th>{t('item.unit')}</th><th>{t('item.n1Unit', { baseUom: r.baseUom ?? '' })}</th>{r.canEdit && <th><span className="sr-only">{t('item.remove')}</span></th>}</tr></thead>
        <tbody>{rows.map((u, i) => <tr key={i} data-testid="it-uom-row"><td data-label="Unit">{r.canEdit ? <select aria-label={t('item.unit')} value={u.uom} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, uom: e.target.value } : x)))}><option value="">{t('item.choose')}</option>{(units.data?.rows ?? []).map((x) => <option key={x.id} value={x.code}>{x.code}</option>)}</select> : u.uom}</td>
          <td data-label="Factor">{r.canEdit ? <input aria-label={`Factor of ${u.uom}`} inputMode="decimal" value={u.factorToBase} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, factorToBase: e.target.value } : x)))} /> : u.factorToBase}</td>{r.canEdit && <td><button type="button" className="btn btn-small" onClick={() => setRows(rows.filter((_, j) => j !== i))}>{t('item.remove')}</button></td>}</tr>)}</tbody></table></div>
      {r.canEdit && <div className="actions-row"><button type="button" className="btn btn-small" onClick={() => setRows([...rows, { uom: '', factorToBase: '' }])}>{t('item.addAUnit')}</button><button type="button" className="btn btn-primary btn-small" onClick={save} data-testid="it-uom-save">{t('item.saveUnits')}</button></div>}
      <div className="actions-row" aria-label={t('item.tryAConversion')}><Field label={t('item.quantity')} name="q" error={null}><input inputMode="decimal" value={conv.quantity} onChange={(e) => setConv({ ...conv, quantity: e.target.value, result: null })} data-testid="it-conv-q" /></Field>
        <Field label={t('item.from2')} name="from" error={null}><input value={conv.from} onChange={(e) => setConv({ ...conv, from: e.target.value.toUpperCase(), result: null })} data-testid="it-conv-from" /></Field><Field label={t('item.to')} name="to" error={null}><input value={conv.to} onChange={(e) => setConv({ ...conv, to: e.target.value.toUpperCase(), result: null })} data-testid="it-conv-to" /></Field>
        <button type="button" className="btn" onClick={test} data-testid="it-conv-go">{t('item.convert')}</button>{conv.result != null && <output data-testid="it-conv-result">{conv.quantity} {conv.from} = {conv.result} {conv.to}</output>}</div>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function Resources({ r }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const [rows, setRows] = useState(r.resources.map((x) => ({ componentId: x.componentId, code: x.code, name: x.name, typeLabel: x.typeLabel, quantity: x.quantity, uom: x.uom, uoms: [x.baseUom], wastagePct: x.wastagePct, rate: x.rate })));
  const [pick, setPick] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);
  const add = (list) => setRows([...rows, ...list.filter((it) => !rows.some((x) => x.componentId === it.id)).map((it) => ({ componentId: it.id, code: it.code, name: it.name, typeLabel: it.typeLabel, quantity: '', uom: it.uom, uoms: it.uoms, wastagePct: '0', rate: it.standardRate }))]);
  const save = async () => { setError(null); try { const o = await items.saveResources(r.id, { lines: rows.map((x) => ({ componentId: x.componentId, quantity: String(x.quantity), uom: x.uom, wastagePct: String(x.wastagePct || '0') })), version: r.rowVersion }); setSaved(o.resourceCost); qc.invalidateQueries({ queryKey: ['mdm', 'item', r.id] }); } catch (e) { setError(errorInfo(e)); } };
  return (
    <div data-testid="it-resources">
      <p className="muted">{t('item.whatOneOfTakes', { baseUom: r.baseUom ?? '', name: r.name ?? '' })}</p>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('item.billOfResources')}><table className="grid"><thead><tr><th>{t('item.component')}</th><th>{t('item.type')}</th><th className="num">{t('item.quantity')}</th><th>{t('item.unit')}</th><th className="num">{t('item.wastage')}</th>{!r.ratesMasked && <th className="num">{t('item.rate')}</th>}{r.canEdit && <th><span className="sr-only">{t('item.remove')}</span></th>}</tr></thead>
        <tbody>{rows.map((x, i) => <tr key={x.componentId} data-testid="it-res-row"><th scope="row" data-label="Component"><Link to={`/admin/items/item?id=${x.componentId}`}>{x.code}</Link> {x.name}</th><td data-label="Type">{x.typeLabel}</td>
          <td className="num" data-label="Quantity">{r.canEdit ? <input aria-label={`Quantity of ${x.code}`} inputMode="decimal" value={x.quantity} onChange={(e) => setRows(rows.map((y, j) => (j === i ? { ...y, quantity: e.target.value } : y)))} data-testid="it-res-qty" /> : x.quantity}</td>
          <td data-label="Unit">{r.canEdit && x.uoms?.length > 1 ? <select aria-label={`Unit of ${x.code}`} value={x.uom} onChange={(e) => setRows(rows.map((y, j) => (j === i ? { ...y, uom: e.target.value } : y)))}>{x.uoms.map((u) => <option key={u}>{u}</option>)}</select> : x.uom}</td>
          <td className="num" data-label="Wastage">{r.canEdit ? <input aria-label={`Wastage of ${x.code}`} inputMode="decimal" value={x.wastagePct} onChange={(e) => setRows(rows.map((y, j) => (j === i ? { ...y, wastagePct: e.target.value } : y)))} /> : x.wastagePct}</td>
          {!r.ratesMasked && <td className="num" data-label="Rate">{x.rate ?? '—'}</td>}{r.canEdit && <td><button type="button" className="btn btn-small" onClick={() => setRows(rows.filter((_, j) => j !== i))}>{t('item.remove')}</button></td>}</tr>)}</tbody></table></div>
      {rows.length === 0 && <p className="muted">{t('item.noComponentYet')}</p>}
      {r.canEdit && <div className="actions-row"><button type="button" className="btn btn-small" onClick={() => setPick(true)} data-testid="it-res-add">{t('item.addComponents')}</button><button type="button" className="btn btn-primary btn-small" onClick={save} data-testid="it-res-save">{t('item.saveTheBillOf')}</button></div>}
      {saved != null && <p role="status" data-testid="it-res-saved">{t('item.savedResourcesPer', { baseUom: r.baseUom ?? '' })}: ₹{saved}</p>}
      {error && <p className="field-error" role="alert" data-testid="it-res-error">{error.form}{Object.values(error.fields ?? {}).length ? `: ${Object.values(error.fields).join('; ')}` : ''}</p>}
      <ItemSelector open={pick} onClose={() => setPick(false)} onPick={add} title={t('item.chooseComponents')} />
    </div>
  );
}

function Makes({ r }) {
  const t = useT('mdm');
  const qc = useQueryClient();
  const [make, setMake] = useState({ make: '', model: '' });
  const [pick, setPick] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn) => { setError(null); try { await fn(); qc.invalidateQueries({ queryKey: ['mdm', 'item', r.id] }); } catch (e) { setError(errorInfo(e)); } };
  return (
    <div data-testid="it-makes">
      <h3>{t('item.makes')}</h3>
      {r.makes.length === 0 ? <p className="muted">{t('item.noMakeListed')}</p> : <ul className="mdm-list">{r.makes.map((m) => <li key={m.id} data-testid="it-make">{m.make}{m.model ? ` ${m.model}` : ''} · {m.approved ? <strong>{t('item.approvedBy', { approvedBy: m.approvedBy ?? '' })}</strong> : <span className="muted">{t('item.proposedBy', { addedBy: m.addedBy ?? '' })}</span>}
        {r.canEdit && !m.approved && <> <button type="button" className="btn btn-small" onClick={() => run(() => items.decideMake(r.id, m.id, { approved: true }))} data-testid="it-make-approve">{t('item.approve')}</button> <button type="button" className="btn btn-small" onClick={() => run(() => items.decideMake(r.id, m.id, { approved: false }))}>{t('item.remove')}</button></>}</li>)}</ul>}
      {r.canEdit && <form className="actions-row" onSubmit={(e) => { e.preventDefault(); run(() => items.addMake(r.id, { make: make.make, model: make.model || null })).then(() => setMake({ make: '', model: '' })); }}><Field label={t('item.make')} name="make" error={error}><input required value={make.make} onChange={(e) => setMake({ ...make, make: e.target.value })} data-testid="it-make-name" /></Field><Field label={t('item.model')} name="model" error={null}><input value={make.model} onChange={(e) => setMake({ ...make, model: e.target.value })} /></Field><button type="submit" className="btn btn-small" data-testid="it-make-add">{t('item.proposeAMake')}</button></form>}
      <h3>{t('item.alternateItems')}</h3>
      {r.alternates.length === 0 ? <p className="muted">{t('item.noAlternate')}</p> : <ul className="mdm-list">{r.alternates.map((a) => <li key={a.id}><Link to={`/admin/items/item?id=${a.id}`}>{a.code}</Link> {a.name}{r.canEdit && <> <button type="button" className="btn btn-small" onClick={() => run(() => items.alternate(r.id, { alternateId: a.id, on: false }))}>{t('item.remove')}</button></>}</li>)}</ul>}
      {r.canEdit && <button type="button" className="btn btn-small" onClick={() => setPick(true)}>{t('item.addAnAlternate')}</button>}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      <ItemSelector open={pick} onClose={() => setPick(false)} onPick={(list) => list.forEach((it) => run(() => items.alternate(r.id, { alternateId: it.id })))} title={t('item.chooseAlternates')} />
    </div>
  );
}

function Approvals({ r }) {
  const t = useT('mdm');
  const inst = useQuery({ queryKey: ['workflow', 'instance', r.instanceId], queryFn: async () => (await api.get(`/workflow/instances/${r.instanceId}`)).data, enabled: Boolean(r.instanceId), retry: false });
  if (!r.instanceId) return <p className="muted">{t('item.noApprovalTheItem')}</p>;
  if (inst.isPending) return <Skeleton label={t('item.loadingTheApproval')} rows={2} />;
  if (inst.isError) return <ErrorState error={inst.error} onRetry={inst.refetch} />;
  const i = inst.data;
  const events = i.history ?? i.events ?? [];
  return (
    <div data-testid="it-approvals">
      <p>{t('item.approval')}{' '}{i.status?.toLowerCase()}{' '}{t('item.requestedBy', { requestedBy: r.requestedBy ?? '' })}{i.submittedAt ? ` on ${formatDateTime(i.submittedAt)}` : ''}.</p>
      {events.length > 0 && <ol className="mdm-list">{events.map((e, k) => <li key={k}>{formatDateTime(e.at ?? e.createdAt)} · {String(e.event ?? e.action ?? '').toLowerCase().replace(/_/g, ' ')} · {e.actor ?? e.by ?? ''}{e.comment ? `: ${e.comment}` : ''}</li>)}</ol>}
      {r.status === 'SUBMITTED' && <p><Link to="/approvals">{t('item.openMyApprovals')}</Link>{' '}{t('item.toDecideIfIt')}</p>}
    </div>
  );
}
