import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { PO_TONE, RC_TONE, addDays, fmtDate, fmtQty, fmtRs, pc, procFile } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkIndex, checkPvPeriod, checkRc } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Rate contracts (part 15.06): the list with consumption and expiry; the contract with its rates and ceilings, the call-off orders made from it, the price-variation history and the index; a form to make or change one. A call-off is made from the contract
// (Create purchase order) within its validity and ceilings; a price-variation revision is worked out from the index and applied only when approved.
// P426: the list keeps its search, sort and page in the address; the contract says when it was read; sending and deleting are asked first, withdrawing, amending, closing and cancelling ask the reason
// on the page; an index value (a month and a value above zero) and a price-variation period are checked first and the variation is asked first; the form checks what the server refuses (the title,
// vendor, validity, ceiling, the index formula with at least one linked line, rates and ceilings) with each problem linked to its field and the save always pressable; lines, revisions and call-offs
// have row headers; the print says why it failed; history is India time. Consumption, the variation and what may be done stay the server's.

function Rc({ t, id }) {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ['proc', 'rc', id], queryFn: () => pc.rc(id), retry: false });
  const hq = useQuery({ queryKey: ['proc', 'rc-history', id, q.data?.status, q.data?.revisions?.length], queryFn: () => pc.rcHistory(id), enabled: q.isSuccess, retry: false });
  const iq = useQuery({ queryKey: ['proc', 'rc-indices', q.data?.pv?.indexCode], queryFn: () => pc.indices(q.data.pv.indexCode), enabled: Boolean(q.data?.pv?.indexCode), retry: false });
  const act = useAct('proc'); const [ix, setIx] = useState({ period: '', value: '' }); const [period, setPeriod] = useState('');
  usePageTitle(t('r.title'));
  if (q.error?.status === 403) return <NoPermission what={t('r.title')} permission="proc.rate_contract.view" />;
  if (q.isPending) return <Skeleton label={t('r.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const m = (n) => (r.canSeeRates ? fmtRs(n) : '—');
  const done = { withdraw: 'r.withdrawn', close: 'r.closed', cancel: 'r.cancelled', amend: 'c.saved' };
  const send = async (action, reason) => { const d = await pc.rcAct(r.id, action, { reason }); act.setNote(t(done[action])); if (d && action === 'amend') navigateTo(`/proc/rate-contracts?id=${d.id}`); return d ?? true; };
  const submit = () => { if (act.ask(t('cls.sendAsk', { no: r.docNo }))) act.run('submit', () => pc.rcAct(r.id, 'submit'), t('r.submitted')); };
  const remove = async () => { if (act.ask(t('r.deleteAsk')) && await act.run('delete', () => pc.rcDelete(r.id))) navigateTo('/proc/rate-contracts'); };
  const saveIndex = async () => {
    const found = checkIndex(ix); if (Object.keys(found).length) { act.setError(mineOf(t, Object.fromEntries(Object.entries(found).map(([k, v]) => [`ix.${k}`, v])))); return; }
    if (await act.run('index', () => pc.indexSet({ indexCode: r.pv.indexCode, period: ix.period, value: Number(ix.value), source: r.pv.source }), t('r.indexSaved'))) { qc.invalidateQueries({ queryKey: ['proc', 'rc-indices'] }); setPeriod(ix.period); }
  };
  const requestPv = () => {
    const found = checkPvPeriod(period); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (act.ask(t('cls.pvAsk', { no: r.docNo, p: period }))) act.run('pv', () => pc.rcAct(r.id, 'price-variation', { period }), t('r.pvSent'));
  };
  const fieldOf = { 'ix.period': ['rc-ix-period-i', t('r.period')], 'ix.value': ['rc-ix-value-i', t('r.indexValue')], period: ['rc-pv-period-i', t('r.period')], comment: ['rc-decide-comment-i', t('p.comment')] };
  return (
    <div data-testid="rc-object" data-status={r.status}>
      <PageHeader id="rc-h" title={<>{r.docNo} <StatusBadge status={RC_TONE[r.status]} label={t(`r.s.${r.status}`)} />{r.expired && <> <StatusBadge status="AT_RISK" label={t('r.expired')} /></>}</>} meta={r.title} />
      <Related t={t} links={[{ to: '/proc/rate-contracts', text: t('r.back'), testid: 'rc-back' }, { to: `/proc/rate-contracts?new=1&edit=${r.id}`, text: t('r.edit'), testid: 'rc-edit', show: Boolean(can.edit) }, { to: `/proc/po-new?rc=${r.id}`, text: t('r.callOff'), testid: 'rc-calloff', show: Boolean(can.calloff) }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('r.approval'), testid: 'rc-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="rc-asof" />
      <dl className="kv" data-testid="rc-figures"><div><dt>{t('r.vendor')}</dt><dd>{r.vendor}</dd></div><div><dt>{t('r.validity')}</dt><dd>{fmtDate(r.validFrom)} – {fmtDate(r.validTo)}{r.status === 'APPROVED' && ` (${r.daysLeft} ${t('r.daysLeft')})`}</dd></div>
        <div><dt>{t('r.ceilingValue')}</dt><dd>{r.ceilingValue ? m(r.ceilingValue) : t('r.none')}</dd></div><div><dt>{t('r.used')}</dt><dd data-testid="rc-used">{m(r.consumedValue)} · {r.usedPct}%</dd></div>
        <div><dt>{t('r.pv')}</dt><dd>{r.pv ? `${r.pv.indexCode} (${r.pv.source}), ${t(`r.freq.${r.pv.frequency}`)}, ${t('r.base')} ${r.pv.baseIndex} ${r.pv.basePeriod}, ${r.pv.linkedPct}% ${t('r.linked')}` : t('r.none')}</dd></div>{r.paymentTerms && <div><dt>{t('r.payment')}</dt><dd>{r.paymentTerms}</dd></div>}</dl>
      <progress className="pr-bar" value={Math.min(100, r.usedPct)} max="100" aria-label={`${t('r.used')} ${r.usedPct}%`} data-testid="rc-bar" />
      {r.warnings.map((w, i) => <p key={i} className="mdm-banner" role="status" data-testid="rc-warning">{w.message}</p>)}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="rc-h" testid="rc" />
      <Region label={t('r.lines')} testid="rc-lines-region"><table className="data-table" data-testid="rc-lines"><caption>{t('r.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('r.item')}</th><th scope="col">{t('r.uom')}</th>{r.canSeeRates && <><th scope="col" className="num">{t('r.rate')}</th><th scope="col" className="num">{t('r.baseRate')}</th></>}<th scope="col" className="num">{t('r.ceilingQty')}</th><th scope="col" className="num">{t('r.consumed')}</th><th scope="col" className="num">{t('r.remaining')}</th><th scope="col">{t('r.pvLinked')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id} data-testid="rc-line"><td>{l.lineNo}</td><th scope="row">{l.itemCode ? `${l.itemCode} · ` : ''}{l.description}</th><td>{l.uom}</td>{r.canSeeRates && <><td className="num" data-testid="rc-rate">{fmtRs(l.rate)}</td><td className="num">{fmtRs(l.baseRate)}</td></>}<td className="num">{l.ceilingQty ? fmtQty(l.ceilingQty) : '—'}</td><td className="num">{fmtQty(l.consumedQty)}{l.usedPct != null ? ` (${l.usedPct}%)` : ''}</td><td className="num" data-testid="rc-remaining">{l.remainingQty == null ? '—' : fmtQty(l.remainingQty)}</td><td>{l.pvLinked ? t('r.yes') : t('o.no')}</td></tr>)}</tbody></table></Region>
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('r.submit')} onClick={submit} testid="rc-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('r.withdraw')} onClick={() => act.reason('withdraw')} testid="rc-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('r.amend')} onClick={() => act.reason('amend')} testid="rc-amend" />}
        {can.close && <Act t={t} act={act} k="close" label={t('r.close')} onClick={() => act.reason('close')} testid="rc-close" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('r.cancel')} onClick={() => act.reason('cancel')} testid="rc-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('r.delete')} onClick={remove} testid="rc-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('r.print')} onClick={() => act.run('print', () => procFile(`/rate-contracts/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="rc-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="rc-reason-panel" titles={{ withdraw: t('r.withdraw'), amend: t('r.amend'), close: t('r.close'), cancel: t('r.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="rc-decide" />}
      {r.pv && r.status === 'APPROVED' && (
        <section className="mdm-panel pr-form" aria-labelledby="rc-pv-h" data-testid="rc-pv"><h2 id="rc-pv-h">{t('r.pvTitle')}</h2><p className="muted">{t('r.pvHelp')}</p>
          {iq.data && iq.data.length > 0 && <p className="small" data-testid="rc-indices">{iq.data.slice(0, 6).map((x) => `${x.period}: ${x.value}`).join(' · ')}</p>}
          <div className="form-grid no-print"><Field label={t('r.period')} name="ix.period" error={act.error}><input id="rc-ix-period-i" value={ix.period} placeholder="2026-11" maxLength={7} onChange={(e) => setIx({ ...ix, period: e.target.value })} data-testid="rc-ix-period" /></Field>
            <Field label={t('r.indexValue')} name="ix.value" error={act.error}><input id="rc-ix-value-i" type="number" inputMode="decimal" step="0.01" value={ix.value} onChange={(e) => setIx({ ...ix, value: e.target.value })} data-testid="rc-ix-value" /></Field>
            <div className="pr-actions"><Act t={t} act={act} k="index" label={t('r.saveIndex')} onClick={saveIndex} testid="rc-ix-save" /></div></div>
          {can.pv && <div className="form-grid no-print"><Field label={t('r.period')} name="period" error={act.error}><input id="rc-pv-period-i" value={period} placeholder="2026-11" maxLength={7} onChange={(e) => setPeriod(e.target.value)} data-testid="rc-pv-period" /></Field>
            <div className="pr-actions"><Act t={t} act={act} k="pv" primary label={t('r.requestPv')} onClick={requestPv} testid="rc-pv-go" /></div></div>}</section>)}
      {r.revisions.length > 0 && <Region label={t('r.pvHistory')} testid="rc-revisions-region"><table className="data-table" data-testid="rc-revisions"><caption>{t('r.pvHistory')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('r.period')}</th><th scope="col">{t('r.index')}</th><th scope="col">{t('r.changes')}</th><th scope="col">{t('r.status')}</th></tr></thead>
        <tbody>{r.revisions.map((v) => <tr key={v.id} data-testid="rc-revision"><th scope="row">{v.revisionNo}</th><td>{v.period}</td><td>{v.indexCode} {v.indexValue} / {v.baseIndex}</td><td>{v.changes.map((c) => <div key={c.rcLineId}>{c.description}: {fmtRs(c.oldRate)} → <strong>{fmtRs(c.newRate)}</strong> ({c.changePct}%)</div>)}</td><td>{t(`r.pvs.${v.status}`)}</td></tr>)}</tbody></table></Region>}
      {r.callOffs.length > 0 && <Region label={t('r.calloffs')} testid="rc-calloffs-region"><table className="data-table" data-testid="rc-calloffs"><caption>{t('r.calloffs')}</caption><thead><tr><th scope="col">{t('r.order')}</th><th scope="col">{t('r.date')}</th><th scope="col">{t('r.project')}</th>{r.canSeeRates && <th scope="col" className="num">{t('r.basic')}</th>}<th scope="col">{t('r.status')}</th></tr></thead>
        <tbody>{r.callOffs.map((p) => <tr key={p.id}><th scope="row"><Link to={`/proc/purchase-orders?id=${p.id}`}>{p.docNo}</Link></th><td>{fmtDate(p.date)}</td><td>{p.projectCode}</td>{r.canSeeRates && <td className="num">{fmtRs(p.basic)}</td>}<td><StatusBadge status={PO_TONE[p.status]} label={t(`o.s.${p.status}`)} /></td></tr>)}</tbody></table></Region>}
      <HistoryTable t={t} data={hq.data} testid="rc-history" />
    </div>
  );
}

function RcForm({ t, editId }) {
  const eq = useQuery({ queryKey: ['proc', 'rc', editId], queryFn: () => pc.rc(editId), enabled: Boolean(editId), retry: false }); const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: pc.projects, retry: false });
  const vq = useQuery({ queryKey: ['proc', 'po-options-vendors'], queryFn: async () => { const ps = await pc.projects(); return ps[0] ? (await pc.poOptions(ps[0].id)).vendors : []; }, retry: false });
  const [f, setF] = useState(null); const [rows, setRows] = useState(null); const [picking, setPicking] = useState(false); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const e = eq.data;
  const form = f ?? { title: e?.title ?? '', vendorId: e ? String(e.vendorId) : '', validFrom: e?.validFrom ?? addDays(0), validTo: e?.validTo ?? addDays(365), ceilingValue: e?.ceilingValue ? String(e.ceilingValue) : '', paymentTerms: e?.paymentTerms ?? '', terms: e?.terms ?? '', projectIds: e?.projectIds ?? [], pvOn: Boolean(e?.pv), indexCode: e?.pv?.indexCode ?? '', source: e?.pv?.source ?? 'MANUAL', frequency: e?.pv?.frequency ?? 'MONTHLY', basePeriod: e?.pv?.basePeriod ?? '', baseIndex: e?.pv ? String(e.pv.baseIndex) : '', linkedPct: e?.pv ? String(e.pv.linkedPct) : '' };
  const lines = rows ?? (e ? e.lines.map((l) => ({ itemId: l.itemId, label: `${l.itemCode ?? ''} ${l.description}`, uoms: [l.uom], uom: l.uom, rate: String(l.rate ?? ''), ceilingQty: l.ceilingQty ? String(l.ceilingQty) : '', pvLinked: l.pvLinked, taxCode: l.taxCode })) : []);
  usePageTitle(editId ? t('r.edit') : t('r.new'));
  if (pq.error?.status === 403 || eq.error?.status === 403) return <NoPermission what={t('r.new')} permission="proc.rate_contract.create" />;
  if (pq.isPending || (editId && eq.isPending)) return <Skeleton label={t('r.new')} rows={4} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const set = (k, v) => setF({ ...form, [k]: v }); const setRow = (i, k, v) => setRows(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const body = () => ({ title: form.title.trim(), vendorId: Number(form.vendorId), validFrom: form.validFrom, validTo: form.validTo, ceilingValue: form.ceilingValue ? Number(form.ceilingValue) : 0, projectIds: form.projectIds.map(Number), paymentTerms: form.paymentTerms.trim() || null, terms: form.terms.trim() || null,
    pv: form.pvOn ? { enabled: true, indexCode: form.indexCode.trim(), source: form.source, frequency: form.frequency, basePeriod: form.basePeriod, baseIndex: Number(form.baseIndex), linkedPct: Number(form.linkedPct) } : null,
    lines: lines.map((l) => ({ itemId: l.itemId ?? null, description: l.itemId ? undefined : l.label.trim(), uom: l.uom, rate: Number(l.rate), taxCode: l.taxCode ?? null, ceilingQty: l.ceilingQty ? Number(l.ceilingQty) : 0, pvLinked: Boolean(l.pvLinked) })) });
  const save = async () => {
    if (busy) return;
    const found = checkRc(form, lines, { editing: Boolean(editId) }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(true);
    try { const b = body(); const d = editId ? await pc.rcUpdate(editId, { ...b, vendorId: undefined, rowVersion: e.rowVersion }) : await pc.rcCreate(b); navigateTo(`/proc/rate-contracts?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const fieldOf = { title: ['rcn-title-i', t('r.titleField')], vendorId: ['rcn-vendor-i', t('r.vendor')], validFrom: ['rcn-from-i', t('r.validFrom')], validTo: ['rcn-to-i', t('r.validTo')], ceilingValue: ['rcn-ceiling-i', t('r.ceilingValueField')], projectIds: ['rcn-projects-i', t('r.appliesTo')], paymentTerms: ['rcn-payment-i', t('r.payment')], terms: ['rcn-terms-i', t('r.terms')],
    'pv.indexCode': ['rcn-index-i', t('r.indexCode')], 'pv.source': ['rcn-source-i', t('r.indexSource')], 'pv.frequency': ['rcn-freq-i', t('r.frequency')], 'pv.basePeriod': ['rcn-base-period-i', t('r.basePeriod')], 'pv.baseIndex': ['rcn-base-index-i', t('r.baseIndex')], 'pv.linkedPct': ['rcn-linked-i', t('r.linkedPct')], lines: ['rcn-add', t('r.lines')],
    ...Object.fromEntries(lines.flatMap((l, i) => [[`lines.${i}.rate`, [`rcn-rate-${i}`, `${l.label} · ${t('r.rate')}`]], [`lines.${i}.uom`, [`rcn-uom-${i}`, `${l.label} · ${t('r.uom')}`]], [`lines.${i}.ceilingQty`, [`rcn-cq-${i}`, `${l.label} · ${t('r.ceilingQty')}`]]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rcn-h" data-testid="proc-rc-form"><PageHeader id="rcn-h" title={editId ? t('r.edit') : t('r.new')} subtitle={t('r.newHelp')} />
      <Related t={t} links={[{ to: '/proc/rate-contracts', text: t('r.back'), testid: 'rcn-back' }, { to: `/proc/rate-contracts?id=${editId}`, text: e?.docNo ?? '', testid: 'rcn-to-rc', show: Boolean(editId) }]} />
      {editId && <AsOf query={eq} t={t} testid="rcn-asof" />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate aria-labelledby="rcn-h">
        <div className="form-grid">
          <Field label={t('r.titleField')} name="title" error={error}><input id="rcn-title-i" value={form.title} maxLength={200} onChange={(ev) => set('title', ev.target.value)} data-testid="rcn-title" /></Field>
          <Field label={t('r.vendor')} name="vendorId" error={error}><select id="rcn-vendor-i" value={form.vendorId} disabled={Boolean(editId)} onChange={(ev) => set('vendorId', ev.target.value)} data-testid="rcn-vendor"><option value="">{t('r.choose')}</option>{(vq.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label={t('r.validFrom')} name="validFrom" error={error}><input id="rcn-from-i" type="date" value={form.validFrom} onChange={(ev) => set('validFrom', ev.target.value)} data-testid="rcn-valid-from" /></Field>
          <Field label={t('r.validTo')} name="validTo" error={error}><input id="rcn-to-i" type="date" value={form.validTo} onChange={(ev) => set('validTo', ev.target.value)} data-testid="rcn-valid-to" /></Field>
          <Field label={t('r.ceilingValueField')} name="ceilingValue" error={error}><input id="rcn-ceiling-i" type="number" inputMode="decimal" min="0" step="0.01" value={form.ceilingValue} onChange={(ev) => set('ceilingValue', ev.target.value)} data-testid="rcn-ceiling" /></Field>
          <Field label={t('r.appliesTo')} name="projectIds" error={error}><select id="rcn-projects-i" className="pr-multi" multiple value={form.projectIds.map(String)} onChange={(ev) => set('projectIds', [...ev.target.selectedOptions].map((o) => o.value))} data-testid="rcn-projects">{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field>
          <Field label={t('r.payment')} name="paymentTerms" error={error}><input id="rcn-payment-i" value={form.paymentTerms} maxLength={500} onChange={(ev) => set('paymentTerms', ev.target.value)} /></Field>
          <Field label={t('r.terms')} name="terms" error={error}><input id="rcn-terms-i" value={form.terms} maxLength={5000} onChange={(ev) => set('terms', ev.target.value)} /></Field>
        </div>
        <label className="pr-check"><input type="checkbox" checked={form.pvOn} onChange={(ev) => set('pvOn', ev.target.checked)} data-testid="rcn-pv-on" /> {t('r.pvOn')}</label>
        {form.pvOn && <fieldset className="form-grid" data-testid="rcn-pv"><legend>{t('r.pv')}</legend><Field label={t('r.indexCode')} name="pv.indexCode" error={error}><input id="rcn-index-i" value={form.indexCode} maxLength={30} onChange={(ev) => set('indexCode', ev.target.value)} data-testid="rcn-index-code" /></Field>
          <Field label={t('r.indexSource')} name="pv.source" error={error}><select id="rcn-source-i" value={form.source} onChange={(ev) => set('source', ev.target.value)}>{['MANUAL', 'RBI', 'JPC', 'IMPORT'].map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
          <Field label={t('r.frequency')} name="pv.frequency" error={error}><select id="rcn-freq-i" value={form.frequency} onChange={(ev) => set('frequency', ev.target.value)}><option value="MONTHLY">{t('r.freq.MONTHLY')}</option><option value="QUARTERLY">{t('r.freq.QUARTERLY')}</option></select></Field>
          <Field label={t('r.basePeriod')} name="pv.basePeriod" error={error}><input id="rcn-base-period-i" value={form.basePeriod} placeholder="2026-04" maxLength={7} onChange={(ev) => set('basePeriod', ev.target.value)} data-testid="rcn-base-period" /></Field>
          <Field label={t('r.baseIndex')} name="pv.baseIndex" error={error}><input id="rcn-base-index-i" type="number" inputMode="decimal" step="0.01" value={form.baseIndex} onChange={(ev) => set('baseIndex', ev.target.value)} data-testid="rcn-base-index" /></Field>
          <Field label={t('r.linkedPct')} name="pv.linkedPct" error={error}><input id="rcn-linked-i" type="number" inputMode="decimal" min="0" max="100" step="0.01" value={form.linkedPct} onChange={(ev) => set('linkedPct', ev.target.value)} data-testid="rcn-linked" /></Field></fieldset>}
        <h2>{t('r.lines')}</h2>{lines.length === 0 && <p className="muted" data-testid="rcn-no-lines">{t('r.noLines')}</p>}
        {lines.map((l, i) => <fieldset key={i} className="mdm-panel pr-line" data-testid="rcn-line"><legend>{l.label}</legend><div className="form-grid">
          <Field label={t('r.rate')} name={`lines.${i}.rate`} error={error}><input id={`rcn-rate-${i}`} type="number" inputMode="decimal" min="0" step="0.01" value={l.rate} onChange={(ev) => setRow(i, 'rate', ev.target.value)} data-testid="rcn-rate" /></Field>
          <Field label={t('r.uom')} name={`lines.${i}.uom`} error={error}><select id={`rcn-uom-${i}`} value={l.uom} onChange={(ev) => setRow(i, 'uom', ev.target.value)}>{l.uoms.map((u) => <option key={u} value={u}>{u}</option>)}</select></Field>
          <Field label={t('r.ceilingQty')} name={`lines.${i}.ceilingQty`} error={error}><input id={`rcn-cq-${i}`} type="number" inputMode="decimal" min="0" step="0.001" value={l.ceilingQty} onChange={(ev) => setRow(i, 'ceilingQty', ev.target.value)} data-testid="rcn-ceiling-qty" /></Field>
          <label className="pr-check"><input type="checkbox" checked={Boolean(l.pvLinked)} onChange={(ev) => setRow(i, 'pvLinked', ev.target.checked)} data-testid="rcn-pv-linked" /> {t('r.pvLinked')}</label></div>
          <button type="button" className="btn" onClick={() => setRows(lines.filter((_, j) => j !== i))} aria-label={`${t('r.removeLine')}: ${l.label}`}>{t('r.removeLine')}</button></fieldset>)}
        <div className="pr-actions pr-big"><button id="rcn-add" type="button" className="btn" onClick={() => setPicking(true)} data-testid="rcn-add">{t('r.addItems')}</button></div>
        <ItemSelector open={picking} onClose={() => setPicking(false)} onPick={(items) => setRows([...lines, ...items.map((it) => ({ itemId: it.id, label: `${it.code} · ${it.name}`, uoms: it.uoms ?? [it.uom], uom: it.uom, rate: '', ceilingQty: '', pvLinked: false }))])} title={t('r.addItems')} />
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="rcn-h" testid="rcn-error" />
        <div className="pr-actions pr-big"><button id="rcn-save" type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="rcn-save">{busy ? t('cls.working') : t('r.saveDraft')}</button></div></form></section>
  );
}

export default function RateContractsPage() {
  const t = useT('proc'); usePageTitle(t('r.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <RcForm key={sp.get('edit') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="rc-h" data-testid="proc-rcs"><Rc key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rcs-h" data-testid="proc-rcs"><PageHeader id="rcs-h" title={t('r.title')} subtitle={t('r.intro')} />
      <Related t={t} links={[{ to: '/proc/rate-contracts?new=1', text: t('r.new'), testid: 'rcs-new', show: perms.includes('proc.rate_contract.create') }, { to: '/proc/purchase-orders', text: t('r.orders'), testid: 'rcs-pos' }]} />
      <ListReport listCode="proc.rate_contracts" endpoint="/proc/rate-contracts" exportEndpoint="/ui/lists/proc.rate_contracts/export" title={t('r.title')} session={session.data} rowHref={(r) => `/proc/rate-contracts?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/rate-contracts?id=${r.id}`)}
        cardFields={['docNo', 'vendor', 'validTo', 'ceiling', 'used']} statusKey="status" empty={{ title: t('r.emptyTitle'), text: t('r.emptyBody') }} address /></section>
  );
}
