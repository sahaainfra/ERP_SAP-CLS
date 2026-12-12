import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { AttachmentPanel } from '../../platform/object/panels.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { useSearch } from '../site/parts.jsx';
import { bill, fmtDate, qs } from './api.js';
import { DocBar, ErrorLine, Missing, Status, big, checked, holds, useRecord, useRunner } from './BillParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';
import './mb.css';

// Vendor invoices (part 22.06): the registration form with the live match, the matching queue, the invoice with the order, the goods received and the invoice side by side, and the invoice management hub.
const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }); const mf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n = (v) => (v == null ? '—' : nf.format(v)); const money = (v) => (v == null ? '—' : `₹ ${mf.format(v)}`); const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const MATCH_TONE = { NOT_MATCHED: 'DRAFT', MATCHED: 'APPROVED', EXCEPTION: 'REJECTED', RESOLVED: 'IN_REVIEW', OVERRIDDEN: 'RETURNED' };
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/; const IRN = /^[0-9a-fA-F]{64}$/;
export function MatchBadge({ status }) { const t = useT('bill'); return <StatusBadge status={MATCH_TONE[status]} label={t(`vm.${status}`)} />; }

function Exceptions({ list }) {
  const t = useT('bill'); if (!list?.length) return null;
  return <ul className="mdm-panel" role="alert" data-testid="bill-vi-exceptions">{list.map((e, i) => <li key={i} data-code={e.code}>⛔ <strong>{t(`vx.${e.code}`)}</strong>: {e.message}</li>)}</ul>;
}
function PreviewTable({ d }) {
  const t = useT('bill');
  return (
    <div className="table-scroll" role="region" tabIndex={0} aria-label={t('vi.matchNow')}><table className="data-table" data-testid="bill-vi-preview-lines"><caption className="sr-only">{t('vi.matchNow')}</caption><thead><tr><th>{t('vi.line')}</th><th className="num">{t('vi.accepted')}</th><th className="num">{t('vi.before')}</th><th className="num">{t('vi.qty')}</th><th className="num">{t('vi.poRate')}</th><th className="num">{t('vi.rate')}</th><th className="num">{t('vi.taxable')}</th><th className="num">{t('vi.tax')}</th><th>{t('vi.result')}</th></tr></thead>
      <tbody>{d.lines.map((l) => <tr key={l.lineNo} data-result={l.result}><td>{l.lineNo} {l.description}</td><td className="num">{n(l.grnQty)}</td><td className="num">{n(l.invoicedBefore)}</td><td className="num">{n(l.qty)}</td><td className="num">{money(l.poRate)}</td><td className="num">{money(l.rate)}</td><td className="num">{money(l.taxable)}</td><td className="num">{money(l.tax)}</td><td>{l.result === 'OK' ? '✔' : l.notes.map((c) => t(`vx.${c}`)).join(', ')}</td></tr>)}</tbody></table></div>
  );
}

function RegisterForm() {
  const t = useT('bill'); const { error, setError, run, busy } = useRunner(); const o = useQuery({ queryKey: ['bill', 'vi-options'], queryFn: () => bill.get('/vendor-invoices/options'), retry: false });
  const [v, setV] = useState({ invoiceKind: 'PO', projectId: '', vendorId: '', sourceId: '', invoiceNo: '', invoiceDate: today(), vendorGstin: '', irn: '', declaredTotal: '', source: 'MANUAL', overrideReason: '', notes: '' }); const [lines, setLines] = useState({}); const [free, setFree] = useState({ description: '', rate: '', gstPct: '18' });
  const po = o.data?.purchaseOrders.find((p) => String(p.id) === String(v.sourceId)); const kind = v.invoiceKind;
  const picked = kind === 'PO' ? (po?.lines ?? []).filter((l) => lines[l.id]?.on).map((l) => ({ poLineId: l.id, qty: Number(lines[l.id].qty || l.accepted - l.invoiced), rate: Number(lines[l.id].rate || l.rate), gstPct: Number(lines[l.id].gstPct || l.gstPct) })) : (free.rate ? [{ poLineId: null, description: free.description || (kind === 'SERVICE' ? 'Services' : 'Equipment hire'), qty: 1, rate: Number(free.rate), gstPct: Number(free.gstPct || 0) }] : []);
  const gstinOk = !v.vendorGstin || GSTIN.test(v.vendorGstin);
  const body = v.vendorId && v.sourceId && v.invoiceNo.trim() && picked.length && gstinOk ? { invoiceKind: kind, vendorId: Number(v.vendorId), poId: kind === 'PO' ? Number(v.sourceId) : null, serviceEntryId: kind === 'SERVICE' ? Number(v.sourceId) : null, hireBillId: kind === 'HIRE' ? Number(v.sourceId) : null, projectId: v.projectId ? Number(v.projectId) : null, vendorGstin: v.vendorGstin || null, invoiceNo: v.invoiceNo.trim(), invoiceDate: v.invoiceDate, declaredTotal: v.declaredTotal === '' ? null : Number(v.declaredTotal), lines: picked } : null;
  const pv = useQuery({ queryKey: ['bill', 'vi-preview', JSON.stringify(body)], queryFn: () => bill.post('/vendor-invoices/preview', body), enabled: Boolean(body), retry: false, placeholderData: (p) => p });
  if (o.error?.status === 403) return <NoPermission what={t('vi.register')} permission="bill.vendor_invoice.create" />; if (o.isPending) return <Skeleton label={t('vi.register')} rows={4} />; if (o.isError) return <ErrorState error={o.error} onRetry={o.refetch} />;
  const d = o.data; const set = (k) => (e) => setV({ ...v, [k]: e.target.value }); const sources = kind === 'PO' ? d.purchaseOrders.filter((p) => !v.vendorId || String(p.vendorId) === String(v.vendorId)) : kind === 'SERVICE' ? d.serviceEntries.filter((p) => !v.vendorId || String(p.vendorId) === String(v.vendorId)) : d.hireBills.filter((p) => !v.vendorId || String(p.vendorId) === String(v.vendorId));
  const sourceKey = { PO: 'poId', SERVICE: 'serviceEntryId', HIRE: 'hireBillId' }[kind]; const none = !d.purchaseOrders.length && !d.serviceEntries.length && !d.hireBills.length;
  // P630: the checks of the server said on each field before the call; a duplicate the live match found is said on the invoice number
  const lineProblem = kind === 'PO' ? (v.sourceId && !picked.length ? t('vi.v.lines') : picked.some((l) => !(l.qty > 0) || !(l.rate > 0)) ? t('vi.v.lineValues') : null) : null;
  const problems = () => ({ vendorId: !v.vendorId && t('vi.v.vendor'), [sourceKey]: !v.sourceId && t(`vi.v.${kind}`), invoiceNo: !v.invoiceNo.trim() ? t('vi.v.invoiceNo') : pv.data?.duplicateOf && body ? t('vi.duplicate', { doc: pv.data.duplicateOf }) : null, invoiceDate: !v.invoiceDate && t('vi.v.date'),
    vendorGstin: !gstinOk && t('vi.v.gstin'), irn: v.irn && !IRN.test(v.irn) && t('vi.v.irn'), declaredTotal: v.declaredTotal !== '' && !(Number(v.declaredTotal) >= 0) && t('vi.v.declared'), ...(kind === 'PO' ? { lines: lineProblem } : { rate: !(Number(free.rate) > 0) && t('vi.v.amount') }) });
  const lineError = error?.fields?.lines ?? Object.entries(error?.fields ?? {}).find(([k]) => k.startsWith('lines.'))?.[1];
  return (
    <form className="mdm-panel" data-testid="bill-vi-form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!checked(setError, e.currentTarget, (k) => t('ce.v.summary', { n: k }), problems())) return; const r = await run(() => bill.post('/vendor-invoices', { ...body, siteId: null, source: v.source, irn: v.irn || null, overrideReason: v.overrideReason || null, notes: v.notes || null })); if (r) navigateTo(`/bill/vendor-invoices?id=${r.id}`); }}>
      <ErrorLine error={error} id="bill-error" />
      {none && <p className="mdm-banner" role="status" data-testid="bill-vi-no-source">{t('vi.noSource')}</p>}
      <div className="form-grid"><Field label={t('vi.kind')} name="invoiceKind" error={error}><select name="invoiceKind" value={kind} onChange={(e) => { setV({ ...v, invoiceKind: e.target.value, sourceId: '' }); setLines({}); }} style={big} data-testid="bill-vi-kind">{['PO', 'SERVICE', 'HIRE'].map((k) => <option key={k} value={k}>{t(`vk.${k}`)}</option>)}</select></Field>
        <Field label={t('vi.vendor')} name="vendorId" error={error}><select name="vendorId" value={v.vendorId} onChange={(e) => setV({ ...v, vendorId: e.target.value, sourceId: '' })} style={big} data-testid="bill-vi-vendor"><option value="">—</option>{d.vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label={t(`vs.${kind}`)} name={sourceKey} error={error}><select name={sourceKey} value={v.sourceId} onChange={(e) => { setV({ ...v, sourceId: e.target.value }); setLines({}); }} style={big} data-testid="bill-vi-source"><option value="">—</option>{sources.map((x) => <option key={x.id} value={x.id}>{x.docNo}{x.amount != null ? ` · ${money(x.amount)}` : ''}</option>)}</select></Field>
        <Field label={t('vi.invoiceNo')} name="invoiceNo" error={error}><input name="invoiceNo" value={v.invoiceNo} onChange={set('invoiceNo')} style={big} maxLength={40} data-testid="bill-vi-no" /></Field><Field label={t('vi.invoiceDate')} name="invoiceDate" error={error}><input name="invoiceDate" type="date" value={v.invoiceDate} onChange={set('invoiceDate')} style={big} data-testid="bill-vi-date" /></Field>
        <Field label={t('vi.gstin')} name="vendorGstin" error={error}><input name="vendorGstin" value={v.vendorGstin} onChange={(e) => setV({ ...v, vendorGstin: e.target.value.toUpperCase() })} style={big} maxLength={15} data-testid="bill-vi-gstin" /></Field><Field label={t('vi.irn')} name="irn" error={error}><input name="irn" value={v.irn} onChange={set('irn')} style={big} maxLength={64} data-testid="bill-vi-irn" /></Field>
        <Field label={t('vi.declared')} name="declaredTotal" error={error}><input name="declaredTotal" type="number" min="0" step="any" value={v.declaredTotal} onChange={set('declaredTotal')} style={big} data-testid="bill-vi-declared" /></Field>
        <Field label={t('vi.channel')} name="source" error={error}><select name="source" value={v.source} onChange={set('source')} style={big}>{['MANUAL', 'PORTAL', 'EMAIL', 'OCR'].map((k) => <option key={k} value={k}>{t(`vc.${k}`)}</option>)}</select></Field></div>
      <h2>{t('vi.lines')}</h2>
      {kind === 'PO' ? (!po ? <p className="muted">{t('vi.pickPo')}</p> : <div className="table-scroll" role="region" tabIndex={0} aria-label={t('vi.lines')}><table className="data-table" data-testid="bill-vi-lines"><caption className="sr-only">{t('vi.lines')}</caption><thead><tr><th>{t('vi.take')}</th><th>{t('vi.line')}</th><th className="num">{t('vi.ordered')}</th><th className="num">{t('vi.accepted')}</th><th className="num">{t('vi.before')}</th><th>{t('vi.qty')}</th><th>{t('vi.rate')}</th><th>{t('vi.gstPct')}</th></tr></thead>
        <tbody>{po.lines.map((l, i) => <tr key={l.id} data-testid="bill-vi-line"><td><label className="bill-check"><input type="checkbox" name={i === 0 ? 'lines' : undefined} aria-label={t('vi.takeN', { n: l.lineNo })} aria-invalid={i === 0 && lineError ? true : undefined} checked={Boolean(lines[l.id]?.on)} onChange={(e) => setLines({ ...lines, [l.id]: { ...lines[l.id], on: e.target.checked } })} data-testid="bill-vi-pick" /></label></td><td>{l.lineNo}. {l.item}</td><td className="num">{n(l.qty)} {l.uom}</td><td className="num">{n(l.accepted)}</td><td className="num">{n(l.invoiced)}</td>
          <td><input type="number" min="0" step="any" value={lines[l.id]?.qty ?? ''} placeholder={String(Math.max(0, l.accepted - l.invoiced))} onChange={(e) => setLines({ ...lines, [l.id]: { ...lines[l.id], qty: e.target.value } })} style={{ ...big, width: 120 }} aria-label={t('vi.qtyN', { n: l.lineNo })} data-testid="bill-vi-qty" /></td><td><input type="number" min="0" step="any" value={lines[l.id]?.rate ?? ''} placeholder={String(l.rate)} onChange={(e) => setLines({ ...lines, [l.id]: { ...lines[l.id], rate: e.target.value } })} style={{ ...big, width: 120 }} aria-label={t('vi.rateN', { n: l.lineNo })} data-testid="bill-vi-rate" /></td><td><input type="number" min="0" step="any" value={lines[l.id]?.gstPct ?? ''} placeholder={String(l.gstPct)} onChange={(e) => setLines({ ...lines, [l.id]: { ...lines[l.id], gstPct: e.target.value } })} style={{ ...big, width: 90 }} aria-label={t('vi.gstN', { n: l.lineNo })} /></td></tr>)}</tbody></table></div>)
        : <div className="form-grid"><Field label={t('rc.description')} name="description" error={error}><input name="description" value={free.description} onChange={(e) => setFree({ ...free, description: e.target.value })} style={big} maxLength={300} /></Field><Field label={t('vi.taxable')} name="rate" error={error}><input name="rate" type="number" min="0" step="any" value={free.rate} onChange={(e) => setFree({ ...free, rate: e.target.value })} style={big} data-testid="bill-vi-amount" /></Field><Field label={t('vi.gstPct')} name="gstPct" error={error}><input name="gstPct" type="number" min="0" step="any" value={free.gstPct} onChange={(e) => setFree({ ...free, gstPct: e.target.value })} style={big} /></Field></div>}
      {kind === 'PO' && lineError && <p className="field-error" data-testid="bill-vi-lines-error">{lineError}</p>}
      <h2>{t('vi.matchNow')}</h2>
      {!body ? <p className="muted">{t('vi.matchPick')}</p> : pv.isError ? <p className="field-error" role="alert" data-testid="bill-vi-preview-error">{pv.error?.message}</p> : pv.isPending ? <Skeleton label={t('vi.matchNow')} rows={2} /> : (<div data-testid="bill-vi-preview" data-match={pv.data.matchStatus}>
        {pv.data.duplicateOf && <p className="field-error" role="alert" data-testid="bill-vi-duplicate">{t('vi.duplicate', { doc: pv.data.duplicateOf })}</p>}<p><MatchBadge status={pv.data.matchStatus} /> {t('vi.total')}: <strong>{money(pv.data.total)}</strong></p><Exceptions list={pv.data.exceptions} />{kind === 'PO' && <PreviewTable d={pv.data} />}</div>)}
      <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="bill-vi-save">{busy ? t('vi.saving') : t('vi.save')}</button></div></form>
  );
}

function Invoice({ id }) {
  const t = useT('bill'); const { q, guard } = useRecord('/vendor-invoices', id, t('vi.title'), 'bill.vendor_invoice.view'); const { error, run, busy, note } = useRunner(); const [tab, setTab] = useState('match'); const [rs, setRs] = useState({ kind: 'DEBIT_NOTE', note: '', ref: '' }); const [reason, setReason] = useState(''); usePageTitle(t('vi.title'));
  if (q.error?.status === 404) return <><PageHeader id="vi-h" title={t('vi.title')} /><Missing title={t('vi.missingTitle')} body={t('vi.missingBody')} to="/bill/vendor-invoices" back={t('vi.queue')} testid="bill-vi-missing" /></>;
  if (guard) return guard; const x = q.data;
  return (
    <div data-testid="bill-vi-object" data-status={x.status} data-match={x.matchStatus} data-blocked={x.blocked ? '1' : '0'}><PageHeader id="vi-h" title={<>{x.invoiceNo} <Status x={x} /> <MatchBadge status={x.matchStatus} /></>} meta={<><Link to="/bill/vendor-invoices">{t('vi.queue')}</Link> · {x.docNo} · {x.project} · {x.vendor} · {t(`vk.${x.invoiceKind}`)}{x.po ? ` · ${x.po.docNo}` : ''} · {fmtDate(x.invoiceDate)}</>} />
      <DocumentFlow type="VINV" id={x.id} />
      <KpiRow><KpiTile label={t('vi.total')} value={money(x.total)} amount={x.total} kind="money" valueTestid="bill-vi-total"><div className="muted">{t('vi.taxable')} {money(x.taxable)} · {t('vi.tax')} {money(x.tax)}</div></KpiTile><KpiTile label={t('vi.payable')} value={money(x.payable)} amount={x.payable} kind="money" valueTestid="bill-vi-payable">{x.debit > 0 && <div className="muted">{t('vi.debit')} {money(x.debit)}</div>}<div className="muted">{x.paymentAllowed ? t('vi.payOk') : t('vi.payNo')} · {t('ce.due')} {fmtDate(x.dueDate)}</div></KpiTile></KpiRow>
      <ErrorLine error={error} id="bill-error" />{note && <p className="mdm-banner" role="status" data-testid="bill-note">{note}</p>}<Exceptions list={x.exceptions} />
      {x.resolution?.kind && <p data-testid="bill-vi-resolution">{t('vi.resolvedBy', { kind: t(`vr.${x.resolution.kind}`), by: x.resolution.by })}: {x.resolution.note}{x.resolution.ref ? ` (${x.resolution.ref})` : ''}</p>}
      {x.can.resolve && <form className="mdm-panel no-print form-grid" data-testid="bill-vi-resolve-form" onSubmit={(e) => { e.preventDefault(); run(() => bill.post(`/vendor-invoices/${x.id}/resolve`, { kind: rs.kind, note: rs.note, ref: rs.ref || null }), t('vi.resolved')); }}><Field label={t('vi.resolve')} name="kind" error={null}><select value={rs.kind} onChange={(e) => setRs({ ...rs, kind: e.target.value })} style={big} data-testid="bill-vi-resolve-kind">{['DEBIT_NOTE', 'PO_AMENDMENT', 'REJECT'].map((k) => <option key={k} value={k}>{t(`vr.${k}`)}</option>)}</select></Field><Field label={t('vi.note')} name="note" error={null}><input value={rs.note} onChange={(e) => setRs({ ...rs, note: e.target.value })} style={big} maxLength={500} data-testid="bill-vi-resolve-note" /></Field><Field label={t('vi.ref')} name="ref" error={null}><input value={rs.ref} onChange={(e) => setRs({ ...rs, ref: e.target.value })} style={big} maxLength={120} data-testid="bill-vi-resolve-ref" /></Field><div className="actions-row"><button className="btn btn-primary" style={big} disabled={busy || rs.note.trim().length < 5} data-testid="bill-vi-resolve">{t('vi.resolveDo')}</button></div></form>}
      {x.can.edit && x.matchStatus === 'EXCEPTION' && <form className="mdm-panel no-print form-grid" data-testid="bill-vi-override-form" onSubmit={(e) => { e.preventDefault(); run(() => bill.patch(`/vendor-invoices/${x.id}`, { overrideReason: reason, rowVersion: x.version }), t('k.saved')); }}><Field label={t('vi.override')} name="overrideReason" error={null}><input value={reason || x.overrideReason || ''} onChange={(e) => setReason(e.target.value)} style={big} maxLength={500} data-testid="bill-vi-override" /></Field><div className="actions-row"><button className="btn" style={big} disabled={busy || (reason || x.overrideReason || '').trim().length < 5} data-testid="bill-vi-override-save">{t('vi.overrideSave')}</button></div><p className="muted">{t('vi.overrideNote')}</p></form>}
      <div className="actions-row no-print" role="tablist">{['match', 'documents'].map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)} data-testid={`bill-vi-tab-${k}`}>{t(`vi.tab.${k}`)}</button>)}</div>
      {tab === 'match' && <div className="table-scroll" role="region" tabIndex={0} aria-label={t('vi.tab.match')} data-testid="bill-vi-match"><table className="data-table"><caption className="sr-only">{t('vi.tab.match')}</caption><thead><tr><th>{t('vi.line')}</th><th className="num">{t('vi.ordered')}</th><th className="num">{t('vi.poRate')}</th><th className="num">{t('vi.poGst')}</th><th className="num">{t('vi.accepted')}</th><th className="num">{t('vi.before')}</th><th className="num">{t('vi.qty')}</th><th className="num">{t('vi.rate')}</th><th className="num">{t('vi.gstPct')}</th><th className="num">{t('vi.taxable')}</th><th className="num">{t('vi.tax')}</th><th>{t('vi.result')}</th></tr></thead>
        <tbody>{x.lines.map((l) => <tr key={l.lineNo} data-testid="bill-vi-match-line" data-result={l.result}><td>{l.lineNo}. {l.description}{l.poLineNo ? ` (PO ${l.poLineNo})` : ''}</td><td className="num">{n(l.poQty)}</td><td className="num">{money(l.poRate)}</td><td className="num">{l.poGstPct ?? '—'}</td><td className="num">{n(l.grnQty)}</td><td className="num">{n(l.invoicedBefore)}</td><td className="num">{n(l.qty)}</td><td className="num">{money(l.rate)}</td><td className="num">{l.gstPct}</td><td className="num">{money(l.taxable)}</td><td className="num">{money(l.tax)}</td><td>{l.result === 'OK' ? '✔' : l.notes.map((c) => t(`vx.${c}`)).join(', ')}</td></tr>)}</tbody></table></div>}
      {tab === 'documents' && <AttachmentPanel type="bill_vendor_invoices" id={x.id} entity="bill_vendor_invoices" canEdit={x.can.edit} />}
      <DocBar kind="/vendor-invoices" x={x} printName={`${x.docNo.replaceAll('/', '-')}.pdf`} />
    </div>
  );
}

// P629: the queue is the shared list (search, sort, page and filters kept in the address, every row reachable, export of what it shows); a quick
// queue sets the list's own filters in the address, so it shows as a filter, survives a reload or Back, and narrows the export too
const QUEUES = { all: [], blocked: [['hold', 'BLOCKED']], approval: [['status', 'SUBMITTED']], matched: [['match', 'MATCHED'], ['hold', 'FREE']], approved: [['status', 'APPROVED']] };
const QKEYS = ['hold', 'status', 'match'];
const queueOf = (search) => { const p = new URLSearchParams(search); const on = QKEYS.filter((k) => p.get(`filter[${k}]`)); return Object.keys(QUEUES).find((q) => QUEUES[q].length === on.length && QUEUES[q].every(([k, v]) => p.get(`filter[${k}]`) === v)) ?? 'all'; };
export function VendorInvoicesPage() {
  const t = useT('bill'); usePageTitle(t('vi.queue')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const [f, setF] = useState(() => queueOf(window.location.search)); const [mount, setMount] = useState(0);
  if (id) return <section aria-labelledby="vi-h" className="bill-workspace"><Invoice id={id} /></section>;
  if (sp.get('new')) return <section aria-labelledby="vin-h" className="bill-workspace"><PageHeader id="vin-h" title={t('vi.register')} meta={<Link to="/bill/vendor-invoices">{t('vi.queue')}</Link>} /><RegisterForm /></section>;
  const pick = (k) => {
    const p = new URLSearchParams(window.location.search); for (const key of [...p.keys()]) if (QKEYS.some((q) => key.startsWith(`filter[${q}]`)) || key === 'page') p.delete(key);
    for (const [key, v] of QUEUES[k]) p.set(`filter[${key}]`, v); const qs0 = p.toString(); window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs0 ? `?${qs0}` : ''}`); setF(k); setMount((m) => m + 1);
  };
  return (
    <section aria-labelledby="vis-h" data-testid="bill-vendor-invoices" className="bill-register"><PageHeader id="vis-h" title={t('vi.queue')} subtitle={t('vi.intro')} />
      <div className="actions-row no-print">{holds(session, 'bill.vendor_invoice.create') && <><Link to="/bill/vendor-invoice-new" data-testid="bill-vi-new">{t('vi.register')}</Link> · </>}<Link to="/bill/invoice-hub">{t('hub.title')}</Link></div>
      <div className="actions-row no-print" role="group" aria-label={t('vi.queues')}>{Object.keys(QUEUES).map((k) => <button key={k} type="button" aria-pressed={f === k} className={`btn${f === k ? ' btn-primary' : ''}`} onClick={() => pick(k)} data-testid={`bill-vi-f-${k}`}>{t(`vi.f.${k}`)}</button>)}</div>
      <ListReport key={mount} listCode="bill.vendor_invoices" endpoint="/bill/vendor-invoices" address clampPage exportPermission="bill.vendor_invoice.export" exportEndpoint="/ui/lists/bill.vendor_invoices/export" title={t('vi.queue')} session={session.data} rowHref={(r) => `/bill/vendor-invoices?id=${r.id}`} onOpen={(r) => navigateTo(`/bill/vendor-invoices?id=${r.id}`)} cardFields={['invoiceNo', 'vendor', 'total', 'match', 'status']} statusKey="status" empty={{ title: t('vi.emptyTitle'), text: t('vi.emptyBody') }} />
    </section>
  );
}
export function RegisterVendorInvoicePage() { const t = useT('bill'); usePageTitle(t('vi.register')); return (<section aria-labelledby="vin-h" data-testid="bill-vi-register" className="bill-workspace"><PageHeader id="vin-h" title={t('vi.register')} subtitle={t('vi.registerIntro')} meta={<Link to="/bill/vendor-invoices">{t('vi.queue')}</Link>} /><RegisterForm /></section>); }

const HUB_TYPES = ['CLIENT', 'SUBCONTRACTOR', 'VENDOR'];
const HUB_STAGES = ['PREPARED', 'IN_APPROVAL', 'BLOCKED', 'APPROVED', 'WITH_CLIENT', 'CERTIFIED', 'INVOICED', 'PAYABLE'];

export function InvoiceHubPage() {
  const t = useT('bill');
  const platform = useT('plat');
  usePageTitle(t('hub.title'));
  const search = useSearch();
  const type = search.get('type') || '';
  const stage = search.get('stage') || '';
  const invalidType = Boolean(type && !HUB_TYPES.includes(type));
  const invalidStage = Boolean(stage && !HUB_STAGES.includes(stage));
  const invalid = invalidType || invalidStage;
  const q = useQuery({
    queryKey: ['bill', 'hub', type, stage],
    queryFn: () => bill.get(`/invoice-hub${qs({ type, stage })}`),
    enabled: !invalid,
    retry: false,
  });
  if (q.error?.status === 403) return <NoPermission what={t('hub.title')} permission="bill.invoice_hub.view" />;

  function update(changes) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== window.location.href) navigateTo(url.pathname + url.search + url.hash);
  }

  return (
    <section aria-labelledby="hub-h" className="bill-workspace bill-hub" data-testid="bill-hub">
      <PageHeader id="hub-h" title={t('hub.title')} subtitle={q.data && t('hub.intro', { date: fmtDate(q.data.asOf) })} />
      <div className="mdm-panel no-print">
        {invalid && <p role="alert" className="field-error"><a href={invalidType ? '#hub-type' : '#hub-stage'}>{t('hub.invalid')}</a></p>}
        <div className="form-grid">
          <Field label={t('hub.type')} name="type" error={invalidType ? { fields: { type: t('hub.invalid') } } : null}>
            <select id="hub-type" value={type} onChange={e => update({ type: e.target.value })} style={big} data-testid="bill-hub-type">
              <option value="">{t('rc.allLevels')}</option>
              {invalidType && <option disabled value={type}>{type}</option>}
              {HUB_TYPES.map(k => <option key={k} value={k}>{t(`ht.${k}`)}</option>)}
            </select>
          </Field>
          <Field label={t('hub.stage')} name="stage" error={invalidStage ? { fields: { stage: t('hub.invalid') } } : null}>
            <select id="hub-stage" value={stage} onChange={e => update({ stage: e.target.value })} style={big} data-testid="bill-hub-stage">
              <option value="">{t('rc.allLevels')}</option>
              {invalidStage && <option disabled value={stage}>{stage}</option>}
              {HUB_STAGES.map(k => <option key={k} value={k}>{t(`hs.${k}`)}</option>)}
            </select>
          </Field>
        </div>
        <div className="actions-row">
          <button type="button" className="btn" disabled={!type && !stage} onClick={() => update({ type: '', stage: '' })} data-testid="bill-hub-clear">
            {platform('listReport.clearTheFilters')}
          </button>
        </div>
      </div>
      {!invalid && q.isPending && <Skeleton label={t('hub.title')} rows={5} />}
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.isSuccess && <HubResults d={q.data} f={{ type, stage }} update={update} />}
    </section>
  );
}

function HubResults({ d, f, update }) {
  const t = useT('bill');
  const max = Math.max(1, ...d.stages.map(s => s.count));
  return (
    <>
      <KpiRow data-testid="bill-hub-kpis">{[['count', d.totals.count], ['open', d.totals.open], ['inApproval', d.totals.inApproval], ['blocked', d.totals.blocked], ['amount', money(d.totals.amount), d.totals.amount]].map(([k, v, amt, kd]) => <KpiTile label={t(`hub.k.${k}`)} value={v} amount={amt} kind={kd ?? (amt !== undefined ? 'money' : /day/i.test(k) ? 'time' : 'count')} key={k} data-testid={`bill-hub-k-${k}`} />)}
        {HUB_TYPES.map((k) => <KpiTile key={k} label={t(`ht.${k}`)} value={d.byType[k].count} kind="count" onClick={() => update({ type: k })} pressed={f.type === k} data-testid={`bill-hub-t-${k}`}><span className="muted">{money(d.byType[k].amount)}</span></KpiTile>)}</KpiRow>
      <h2 id="hub-stages">{t('hub.stages')}</h2>
      <div className="hub-stages" role="group" aria-labelledby="hub-stages" data-testid="bill-hub-stages">
        {d.stages.map(({ stage, count, amount }) => (
          <button key={stage} type="button" className="btn" aria-pressed={f.stage === stage}
            onClick={() => update({ stage })} data-testid={`bill-hub-s-${stage}`}>
            <span>{t(`hs.${stage}`)}</span>
            <span className="hub-bar" aria-hidden="true">
              <span style={{ width: `${Math.round(count / max * 100)}%`, background: stage === 'BLOCKED' ? 'var(--erp-color-status-error-fg)' : 'var(--erp-color-text-primary)' }} />
            </span>
            <span>{count} · {money(amount)}</span>
          </button>
        ))}
      </div>
      <h2>{t('hub.ageing')}</h2><div className="table-scroll"><table className="data-table" data-testid="bill-hub-ageing"><thead><tr><th>{t('hub.days')}</th><th className="num">{t('hub.k.count')}</th><th className="num">{t('hub.k.amount')}</th></tr></thead><tbody>{d.ageing.map((a) => <tr key={a.bucket} data-bucket={a.bucket}><td>{a.bucket}</td><td className="num">{a.count}</td><td className="num">{money(a.amount)}</td></tr>)}</tbody></table></div>
      <h2>{t('hub.mine')}</h2>{d.mine.length === 0 ? <p className="muted">{t('hub.noneMine')}</p> : <ul data-testid="bill-hub-mine">{d.mine.map((m) => <li key={m.id}>{m.title}</li>)}</ul>}
      <h2>{t('hub.invoices')}</h2>
      {d.rows.length < d.totals.count && <p className="muted">{t('hub.limit', { count: d.rows.length, total: d.totals.count })}</p>}
      {d.rows.length === 0 ? <div className="empty-state"><h2>{t('hub.emptyTitle')}</h2><p>{t('hub.emptyBody')}</p></div> : <div className="table-scroll"><table className="data-table" data-testid="bill-hub-rows"><thead><tr><th>{t('hub.type')}</th><th>{t('vi.invoiceNo')}</th><th>{t('hub.party')}</th><th>{t('project')}</th><th className="num">{t('hub.k.amount')}</th><th>{t('hub.stage')}</th><th className="num">{t('hub.age')}</th></tr></thead>
        <tbody>{d.rows.map((r) => <tr key={`${r.type}-${r.id}`} data-testid="bill-hub-row" data-type={r.type} data-stage={r.stage}><td>{t(`ht.${r.type}`)}</td><td><Link to={r.link}>{r.ref}</Link></td><td>{r.party}</td><td>{r.project}</td><td className="num">{money(r.amount)}</td><td>{t(`hs.${r.stage}`)}</td><td className="num">{r.ageDays}</td></tr>)}</tbody></table></div>}
    </>
  );
}
