import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { AttachmentList } from '../core/components/Attachments.jsx';
import { QUOTE_TONE, addDays, fmtDate, fmtQty, fmtRs, pc, procFile, today } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkQuote } from './proc-checks.js';
import { Act, Related, Said, Why } from './proc-parts.jsx';

// Quotation entry (part 15.03, FR-04 to FR-06): procurement keys in what a vendor quoted, line by line: rate, discount, GST rate, freight, loading, other charges, make and deviation. The landed rate of each line is worked out by the server
// when the draft is saved (GST left out when recoverable); recording it as received makes it the vendor's current quotation. A revision is a new version that replaces the earlier one. Rates are seen only by those with the right (BR-02).
// P420: the list keeps its search, sort and page in the address (Back from a quotation shows the same page); a quotation says when it was read; the grid is checked first (the RFQ and vendor, validity
// not before today, delivery in whole days, at least one line offered, each rate and charge zero or more with 2 decimals, discount and GST of 0 to 100) in a summary linked to the cell; what was typed is
// kept when the server refuses (a quotation of that vendor already received, a draft changed meanwhile); recording is asked first, revising, withdrawing and cancelling ask the reason on the page,
// deleting is asked first; every action has a working label and is never sent twice; the grid has row headers and each cell a label. Landed rates and who may see them stay the server's.
const blank = (l) => ({ rfqLineId: l.id, label: `${l.lineNo}. ${l.itemCode ? `${l.itemCode} · ` : ''}${l.itemName}`, uom: l.uom, rfqQty: l.qty, offeredQty: String(l.qty), rate: '', discountPct: '', gstRate: '', freight: '', loading: '', otherCharges: '', make: '', deviation: '', landedRate: null });
const num = (s) => (s === '' || s == null ? undefined : Number(s));

function Quote({ t, id }) {
  const tt = useT('proc');
  const q = useQuery({ queryKey: ['proc', 'quote', id], queryFn: () => pc.quote(id), retry: false });
  const hq = useQuery({ queryKey: ['proc', 'quote-history', id, q.data?.status], queryFn: () => pc.quoteHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc');
  usePageTitle(t('q.quoteTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('q.quoteTitle')} permission="proc.quotation.view" />;
  if (q.isPending) return <Skeleton label={t('q.quoteTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const send = async (action, reason) => { const d = await pc.quoteAct(r.id, action, { reason }); if (action === 'amend' && d?.id) navigateTo(`/proc/quotation-entry?id=${d.id}&edit=1`); else act.setNote(t(action === 'withdraw' ? 'q.withdrawnDone' : 'q.cancelled')); return d ?? true; };
  const record = () => { if (act.ask(t('qe.recordAsk', { v: r.vendor }))) act.run('submit', () => pc.quoteAct(r.id, 'submit'), t('q.recorded')); };
  const remove = async () => { if (act.ask(t('q.deleteAsk')) && await act.run('delete', () => pc.quoteDelete(r.id))) navigateTo(`/proc/rfqs?id=${r.rfqId}`); };
  return (
    <div data-testid="quote-object" data-status={r.status}>
      <PageHeader id="quote-h" title={<>{r.docNo} <StatusBadge status={QUOTE_TONE[r.status]} label={t(`q.qs.${r.status}`)} /> {r.expired && <StatusBadge status="AT_RISK" label={t('q.expired')} />}</>} />
      <Related t={t} links={[{ to: '/proc/quotation-entry', text: t('q.backQuotes'), testid: 'quote-back' }, { to: `/proc/rfqs?id=${r.rfqId}`, text: r.rfqNo, testid: 'quote-rfq' }, { to: `/proc/quotation-entry?id=${r.id}&edit=1`, text: t('q.edit'), testid: 'quote-edit', show: Boolean(can.edit) }]} />
      <AsOf query={q} t={t} testid="quote-asof" />
      <dl className="kv" data-testid="quote-figures"><div><dt>{t('q.vendor')}</dt><dd>{r.vendor}</dd></div><div><dt>{t('q.version')}</dt><dd>{r.versionNo}{r.enteredVia === 'PORTAL' ? ` · ${t('q.byVendor')}` : ''}</dd></div><div><dt>{t('q.quoteRef')}</dt><dd>{r.quoteRef ?? '—'}</dd></div><div><dt>{t('q.validUntil')}</dt><dd>{fmtDate(r.validUntil)}</dd></div>
        <div><dt>{t('q.deliveryDays')}</dt><dd>{r.deliveryDays}</dd></div><div><dt>{t('q.payment')}</dt><dd>{r.paymentTerms ?? '—'}</dd></div><div><dt>{t('q.gst')}</dt><dd>{r.gstInclusive ? t('q.gstIncl') : t('q.gstExcl')}</dd></div>{r.canSeeRates && <div><dt>{t('q.totalLanded')}</dt><dd data-testid="quote-total">{fmtRs(r.totalLanded)}</dd></div>}
        {r.deviations && <div><dt>{t('q.deviations')}</dt><dd>{r.deviations}</dd></div>}</dl>
      <Said t={t} act={act} fallback="quote-h" testid="quote" />
      <Region label={t('q.lines')} testid="quote-lines-region"><table className="data-table" data-testid="quote-lines"><caption>{t('q.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('q.item')}</th><th scope="col" className="num">{t('q.offered')}</th>{r.canSeeRates ? <><th scope="col" className="num">{t('q.rate')}</th><th scope="col" className="num">{t('q.discount')}</th><th scope="col" className="num">{t('q.gstPct')}</th><th scope="col" className="num">{t('q.charges')}</th><th scope="col" className="num">{t('q.landedRate')}</th><th scope="col" className="num">{t('q.landedAmount')}</th></> : null}<th scope="col">{t('q.make')}</th><th scope="col">{t('q.deviation')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.id} data-testid="quote-line"><td>{l.lineNo}</td><th scope="row">{l.itemCode ? `${l.itemCode} · ` : ''}{l.itemName}</th><td className="num">{fmtQty(l.offeredQty)} / {fmtQty(l.rfqQty)} {l.uom}{Number(l.offeredQty) < Number(l.rfqQty) && <div className="muted small" data-testid="quote-partial">{t('qe.partial')}</div>}</td>
          {r.canSeeRates && <><td className="num">{fmtRs(l.rate)}</td><td className="num">{l.discountPct}%</td><td className="num">{l.gstRate}%</td><td className="num">{fmtRs((l.freight ?? 0) + (l.loading ?? 0) + (l.otherCharges ?? 0))}</td><td className="num" data-testid="quote-landed-rate">{fmtRs(l.landedRate)}</td><td className="num">{fmtRs(l.landedAmount)}</td></>}<td>{l.make ?? ''}</td><td>{l.deviation ?? ''}</td></tr>)}</tbody></table></Region>
      {r.hasAttachments && <details className="mdm-panel no-print">
        <summary className="st-summary">{tt('quotationEntry.quotationAttachments')}</summary>
        <AttachmentList entity="proc_quotation" entityId={r.id} />
      </details>}
      <div className="pr-actions pr-big no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('q.record')} onClick={record} testid="quote-submit" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('q.revise')} onClick={() => act.reason('amend')} testid="quote-amend" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('q.withdraw')} onClick={() => act.reason('withdraw')} testid="quote-withdraw" />}
        {can.cancel && r.status !== 'RECEIVED' && <Act t={t} act={act} k="cancel" label={t('q.cancel')} onClick={() => act.reason('cancel')} testid="quote-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('q.delete')} onClick={remove} testid="quote-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('q.print')} onClick={() => act.run('print', () => procFile(`/quotations/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="quote-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="quote-reason-panel" titles={{ amend: t('q.revise'), withdraw: t('q.withdraw'), cancel: t('q.cancel') }} />
      {hq.data && hq.data.versions.length > 1 && <Region label={t('q.versions')} testid="quote-versions-region"><table className="data-table" data-testid="quote-versions"><caption>{t('q.versions')}</caption><thead><tr><th scope="col">{t('q.quotation')}</th><th scope="col">{t('q.version')}</th><th scope="col">{t('q.status')}</th><th scope="col">{t('q.when')}</th></tr></thead><tbody>{hq.data.versions.map((v) => <tr key={v.id}><th scope="row"><Link to={`/proc/quotation-entry?id=${v.id}`}>{v.docNo}</Link></th><td>{v.versionNo}</td><td>{t(`q.qs.${v.status}`)}</td><td>{String(v.receivedAt ?? '').slice(0, 16).replace('T', ' ')}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}

/** The entry grid: a new quotation (from an issued RFQ and one of its vendors) or the edit of a draft. */
function Entry({ t, rfqId, vendorId, editId }) {
  const iq = useQuery({ queryKey: ['proc', 'issued-rfqs'], queryFn: pc.issuedRfqs, retry: false });
  const eq = useQuery({ queryKey: ['proc', 'quote', editId], queryFn: () => pc.quote(editId), enabled: Boolean(editId), retry: false });
  const e = eq.data; const rid = e ? e.rfqId : rfqId;
  const rq = useQuery({ queryKey: ['proc', 'rfq', rid], queryFn: () => pc.rfq(rid), enabled: Boolean(rid), retry: false }); const rfq = rq.data;
  const [f, setF] = useState(null); const [rows, setRows] = useState(null); const [saved, setSaved] = useState(null); const act = useAct('proc'); const { error } = act;
  usePageTitle(t('q.entryTitle'));
  if (iq.error?.status === 403 || eq.error?.status === 403) return <NoPermission what={t('q.entryTitle')} permission="proc.quotation.create" />;
  if (iq.isPending || (editId && eq.isPending) || (rid && rq.isPending)) return <Skeleton label={t('q.entryTitle')} rows={4} />;
  if (iq.isError) return <ErrorState error={iq.error} onRetry={iq.refetch} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const issued = iq.data ?? [];
  const form = f ?? { vendorId: String(e?.vendorId ?? vendorId ?? ''), quoteRef: e?.quoteRef ?? '', validUntil: e?.validUntil ?? addDays(30), deliveryDays: String(e?.deliveryDays ?? 7), paymentTerms: e?.paymentTerms ?? '', gstInclusive: e?.gstInclusive ?? false, deviations: e?.deviations ?? '' };
  const base = rfq ? rfq.lines.map((l) => { const x = e?.lines?.find((y) => y.rfqLineId === l.id); const b = blank(l); return x ? { ...b, offeredQty: String(x.offeredQty), rate: x.rate == null ? '' : String(x.rate), discountPct: x.discountPct ? String(x.discountPct) : '', gstRate: x.gstRate ? String(x.gstRate) : '', freight: x.freight ? String(x.freight) : '', loading: x.loading ? String(x.loading) : '', otherCharges: x.otherCharges ? String(x.otherCharges) : '', make: x.make ?? '', deviation: x.deviation ?? '', landedRate: x.landedRate } : b; }) : [];
  const grid = rows ?? base; const set = (k, v) => setF({ ...form, [k]: v }); const setRow = (i, k, v) => setRows(grid.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const body = () => ({ quoteRef: form.quoteRef.trim() || null, validUntil: form.validUntil, deliveryDays: Number(form.deliveryDays || 0), paymentTerms: form.paymentTerms.trim() || null, gstInclusive: form.gstInclusive, deviations: form.deviations.trim() || null,
    lines: grid.filter((l) => l.rate !== '' || Number(l.offeredQty) === 0).map((l) => ({ rfqLineId: l.rfqLineId, offeredQty: num(l.offeredQty), rate: Number(l.rate || 0), discountPct: num(l.discountPct), gstRate: num(l.gstRate), freight: num(l.freight), loading: num(l.loading), otherCharges: num(l.otherCharges), make: l.make.trim() || null, deviation: l.deviation.trim() || null })) });
  const save = async (record) => {
    const found = checkQuote({ ...form, rfqId: rid }, grid, { today: today() });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const vendor = (rfq?.vendors ?? []).find((v) => String(v.vendorId) === String(form.vendorId))?.name ?? '';
    if (record && !act.ask(t('qe.recordAsk', { v: vendor }))) return;
    const d = await act.run(record ? 'record' : 'save', async () => {
      const payload = body();
      const x = saved ? await pc.quoteUpdate(saved.id, { ...payload, rowVersion: saved.rowVersion }) : editId ? await pc.quoteUpdate(editId, { ...payload, rowVersion: e.rowVersion }) : await pc.quoteCreate({ rfqId: Number(rid), vendorId: Number(form.vendorId), ...payload });
      setSaved(x); if (record) await pc.quoteAct(x.id, 'submit'); return x;
    }, null);
    if (!d?.id) return;
    if (record) navigateTo(`/proc/quotation-entry?id=${d.id}`); else setRows(grid.map((l) => { const x = d.lines.find((y) => y.rfqLineId === l.rfqLineId); return x ? { ...l, landedRate: x.landedRate } : l; }));
  };
  const fieldOf = { rfqId: ['qe-rfq-i', t('q.rfq')], vendorId: ['qe-vendor-i', t('q.vendor')], quoteRef: ['qe-ref-i', t('q.quoteRef')], validUntil: ['qe-valid-i', t('q.validUntil')], deliveryDays: ['qe-days-i', t('q.deliveryDays')], paymentTerms: ['qe-payment-i', t('q.payment')], deviations: ['qe-deviations-i', t('q.deviations')], lines: ['qe-grid-h', t('q.lines')] };
  grid.forEach((l, i) => { for (const k of ['offeredQty', 'rate', 'discountPct', 'gstRate', 'freight', 'loading', 'otherCharges', 'make', 'deviation', 'rfqLineId']) fieldOf[`lines.${i}.${k}`] = [`qe-${k === 'rfqLineId' ? 'rate' : k}-${i}`, `${t(`q.f.${k === 'rfqLineId' ? 'rate' : k}`)} · ${l.label}`]; });
  return (
    <section className="hr-cls bd-pages" aria-labelledby="qe-h" data-testid="proc-quote-entry">
      <PageHeader id="qe-h" title={t('q.entryTitle')} subtitle={t('q.entryHelp')} />
      <Related t={t} links={[{ to: '/proc/quotation-entry', text: t('q.backQuotes'), testid: 'qe-back' }, { to: `/proc/rfqs?id=${rid}`, text: rfq?.docNo ?? t('q.rfq'), testid: 'qe-to-rfq', show: Boolean(rid) }]} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate aria-labelledby="qe-h">
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="qe-save" testid="qe-error" />
        <div className="form-grid">
          <Field label={t('q.rfq')} name="rfqId" error={error}><select id="qe-rfq-i" value={rid || ''} disabled={Boolean(editId)} onChange={(ev) => navigateTo(`/proc/quotation-entry?rfq=${ev.target.value}`)} data-testid="qe-rfq"><option value="">{t('q.choose')}</option>{issued.map((x) => <option key={x.id} value={x.id}>{x.docNo} · {x.title}</option>)}</select></Field>
          <Field label={t('q.vendor')} name="vendorId" error={error}><select id="qe-vendor-i" value={form.vendorId} disabled={Boolean(editId) || Boolean(saved)} onChange={(ev) => set('vendorId', ev.target.value)} data-testid="qe-vendor"><option value="">{t('q.choose')}</option>{(rfq?.vendors ?? []).map((v) => <option key={v.vendorId} value={v.vendorId}>{v.name}</option>)}</select></Field>
          <Field label={t('q.quoteRef')} name="quoteRef" error={error}><input id="qe-ref-i" value={form.quoteRef} maxLength={60} onChange={(ev) => set('quoteRef', ev.target.value)} data-testid="qe-ref" /></Field>
          <Field label={t('q.validUntil')} name="validUntil" error={error}><input id="qe-valid-i" type="date" value={form.validUntil} min={today()} onChange={(ev) => set('validUntil', ev.target.value)} data-testid="qe-valid" /></Field>
          <Field label={t('q.deliveryDays')} name="deliveryDays" error={error}><input id="qe-days-i" type="number" inputMode="numeric" min="0" max="1000" value={form.deliveryDays} onChange={(ev) => set('deliveryDays', ev.target.value)} data-testid="qe-days" /></Field>
          <Field label={t('q.payment')} name="paymentTerms" error={error}><input id="qe-payment-i" value={form.paymentTerms} maxLength={300} onChange={(ev) => set('paymentTerms', ev.target.value)} data-testid="qe-payment" /></Field>
          <label className="pr-check"><input type="checkbox" checked={form.gstInclusive} onChange={(ev) => set('gstInclusive', ev.target.checked)} data-testid="qe-incl" /> {t('q.gstInclusive')}</label>
          <Field label={t('q.deviations')} name="deviations" error={error}><input id="qe-deviations-i" value={form.deviations} maxLength={1000} onChange={(ev) => set('deviations', ev.target.value)} data-testid="qe-deviations" /></Field>
        </div>
        {!rid && <p className="muted" data-testid="qe-choose-rfq">{t('qe.chooseRfq')}</p>}
        {rq.isError && <ErrorState error={rq.error} onRetry={rq.refetch} />}
        {rfq && (
          <Region label={t('q.lines')} testid="qe-grid-region"><table className="data-table" data-testid="qe-grid"><caption id="qe-grid-h" tabIndex={-1}>{t('q.lines')}</caption><thead><tr><th scope="col">{t('q.item')}</th><th scope="col">{t('q.offered')}</th><th scope="col">{t('q.rate')}</th><th scope="col">{t('q.discount')}</th><th scope="col">{t('q.gstPct')}</th><th scope="col">{t('q.freight')}</th><th scope="col">{t('q.loading')}</th><th scope="col">{t('q.other')}</th><th scope="col">{t('q.make')}</th><th scope="col">{t('q.deviation')}</th><th scope="col" className="num">{t('q.landedRate')}</th></tr></thead>
            <tbody>{grid.map((l, i) => {
              const cell = (k, extra = {}, wide = false) => <td><input {...extra} id={`qe-${k}-${i}`} className={wide ? 'pr-cell is-wide' : 'pr-cell'} value={l[k]} onChange={(ev) => setRow(i, k, ev.target.value)} aria-label={`${l.label} ${t(`q.f.${k}`)}`} aria-invalid={Boolean(error?.fields?.[`lines.${i}.${k}`])} data-testid={`qe-${k}`} /></td>;
              return <tr key={l.rfqLineId} data-testid="qe-row"><th scope="row">{l.label}<div className="muted small">{fmtQty(l.rfqQty)} {l.uom}</div></th>{cell('offeredQty', { type: 'number', min: '0', step: '0.001', inputMode: 'decimal' })}{cell('rate', { type: 'number', min: '0', step: '0.01', inputMode: 'decimal' })}{cell('discountPct', { type: 'number', min: '0', max: '100', step: '0.01', inputMode: 'decimal' })}{cell('gstRate', { type: 'number', min: '0', max: '100', step: '0.01', inputMode: 'decimal' })}
                {cell('freight', { type: 'number', min: '0', step: '0.01', inputMode: 'decimal' })}{cell('loading', { type: 'number', min: '0', step: '0.01', inputMode: 'decimal' })}{cell('otherCharges', { type: 'number', min: '0', step: '0.01', inputMode: 'decimal' })}{cell('make', { maxLength: 120 }, true)}{cell('deviation', { maxLength: 500 }, true)}<td className="num" data-testid="qe-landed">{l.landedRate == null ? '—' : fmtRs(l.landedRate)}</td></tr>;
            })}</tbody></table></Region>)}
        {saved && <p className="mdm-banner" role="status" data-testid="qe-saved">{t('q.draftSaved', { no: saved.docNo })}{saved.canSeeRates ? ` ${t('q.totalLanded')}: ${fmtRs(saved.totalLanded)}` : ''}</p>}
        <div className="pr-actions pr-big"><button type="submit" id="qe-save" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'save'} data-testid="qe-save">{act.busy === 'save' ? t('cls.working') : t('q.saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'record'} onClick={() => save(true)} data-testid="qe-record">{act.busy === 'record' ? t('cls.working') : t('q.record')}</button></div>
      </form>
    </section>
  );
}

export default function QuotationEntryPage() {
  const t = useT('proc'); usePageTitle(t('q.entryTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id && sp.get('edit') === '1') return <Entry key={`e${id}`} t={t} editId={id} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="quote-h" data-testid="proc-quotes"><Quote key={id} t={t} id={id} /></section>;
  if (sp.get('rfq')) return <Entry key={`r${sp.get('rfq')}${sp.get('vendor')}`} t={t} rfqId={Number(sp.get('rfq'))} vendorId={Number(sp.get('vendor')) || null} />;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="quotes-h" data-testid="proc-quotes">
      <PageHeader id="quotes-h" title={t('q.entryTitle')} subtitle={t('q.quotesIntro')} />
      <Related t={t} links={[{ to: '/proc/quotation-entry?rfq=0', text: t('q.newQuote'), testid: 'quotes-new', show: perms.includes('proc.quotation.create') }, { to: '/proc/rfqs', text: t('q.title'), testid: 'quotes-rfqs' }]} />
      <ListReport listCode="proc.quotations" endpoint="/proc/quotations" exportEndpoint="/ui/lists/proc.quotations/export" title={t('q.quotesTitle')} session={session.data} rowHref={(r) => `/proc/quotation-entry?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/quotation-entry?id=${r.id}`)}
        cardFields={['docNo', 'rfq', 'vendor', 'validUntil', 'total']} statusKey="status" empty={{ title: t('q.quotesEmptyTitle'), text: t('q.quotesEmptyBody') }} address />
    </section>
  );
}
