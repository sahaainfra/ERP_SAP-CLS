import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import './SampleBillsPage.css';
import { Fragment, useRef, useState } from 'react';
import { useCalcTraces, useCreateBill, useRecalculateBill, useSampleBills, useSubmitBill, useUpdateBill } from '../api/index.js';
import { TraceView } from '../components/TraceView.jsx';
import { formatINR } from '../../../platform/format.js';
import { Field, FormDialog, Pager, QueryState, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const FIELDS = [['taxableAmount', 'Taxable'], ['cgstAmount', 'CGST'], ['sgstAmount', 'SGST'], ['igstAmount', 'IGST'], ['totalAmount', 'Total']];

function TraceDialog({ dialogRef, bill, field, onClose }) {
  const tt = useT('core');
  const traces = useCalcTraces('sample_bill', bill?.id, Boolean(bill));
  const calc = bill && field ? bill.calculations[field] : null;
  const trace = calc ? traces.data?.find((t) => t.formula.code === calc.formula) : null;
  return (
    <dialog onClose={onClose} ref={dialogRef} className="dialog dialog-wide" aria-labelledby="trace-title">
      <h2 id="trace-title">{tt('sampleBills.how')}{' '}{calc ? FIELDS.find(([k]) => k === field)[1] : ''}{' '}{tt('sampleBills.wasCalculated')}</h2>
      {traces.isPending && <p className="muted">{tt('sampleBills.loadingTheCalculation')}</p>}
      {traces.isError && (
        <>
          <p className="field-error" role="alert">
            {traces.error.message}
            {traces.error.correlationId && <>{' '}{tt('sampleBills.correlationId')}{' '}<code>{traces.error.correlationId}</code>)</>}
          </p>
          <button type="button" className="btn" onClick={() => traces.refetch()}><Truncate text={tt('jobs.retry')} /></button>
        </>
      )}
      {calc && trace && (
        <>
          <p>{tt('sampleBills.theValue')}{' '}<strong>{bill[field]}</strong>{' '}{tt('sampleBills.isTheOutput')}{' '}<code>{calc.output}</code>{' '}{tt('sampleBills.ofThisCalculation')}</p>
          <TraceView trace={trace} />
        </>
      )}
      <div className="actions"><button type="button" className="btn" onClick={() => dialogRef.current?.close()}><Truncate text={tt('sampleBills.close')} /></button></div>
    </dialog>
  );
}

/**
 * The reference record for the calculation engine: a bill whose amounts are calculated on the server by registered formulas.
 * Each amount has a "Show calculation" link, and the formula versions used are kept on the bill.
 */
export default function SampleBillsPage() {
  const t = useT('core');
  usePageTitle(t('sampleBills.sampleBills2'));
  const [page, setPage] = useState(1);
  const list = useSampleBills(page);
  const create = useCreateBill();
  const update = useUpdateBill();
  const submit = useSubmitBill();
  const recalc = useRecalculateBill();
  const [editing, setEditing] = useState(null);
  const [shown, setShown] = useState({ bill: null, field: null });
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const formDialog = useRef(null);
  const traceDialog = useRef(null);
  const rows = list.data?.data ?? [];

  const openForm = (bill) => {
    setEditing(bill);
    setError(null);
    formDialog.current?.showModal();
  };
  const save = async (f) => {
    setError(null);
    const body = { title: String(f.get('title')), quantity: String(f.get('quantity')), unitRate: String(f.get('unitRate')), gstPercent: String(f.get('gstPercent')), supply: String(f.get('supply')) };
    try {
      const bill = editing ? await update.mutateAsync({ id: editing.id, version: editing.version, ...body }) : await create.mutateAsync(body);
      formDialog.current?.close();
      setNotice(`${bill.title} saved. Every amount was calculated by the server.`);
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  const act = async (fn, progress, done) => {
    setNotice(progress);
    try {
      const out = await fn();
      setNotice(typeof done === 'function' ? done(out) : done);
    } catch (err) {
      setNotice([err.message, err.correlationId].filter(Boolean).join(' · '));
    }
  };

  return (
    <section data-setup-page="" className="sample-bills" aria-labelledby="page-title">
      <nav aria-label={t('sampleBills.breadcrumb')} className="breadcrumb">{t('sampleBills.administrationReferenceSampleBills')}</nav>
      <PageHeader id="page-title" title={t('sampleBills.sampleBills2')} actions={<><button type="button" className="btn btn-primary" onClick={() => openForm(null)}><Truncate text={t('sampleBills.newSampleBill')} /></button></>} subtitle={<>{t('sampleBills.quantityXRateGives')}<code>boq.line_amount</code>{t('sampleBills.gstIsSplitBy')}{' '}<code>tax.gst_split</code>{t('sampleBills.theAmountsAreNever')}</>} />
      <p role="status" className="notice">{notice}</p>
      <QueryState query={list} what={t('ui.sampleBills')} permission="core.sample.use" />
      {list.data && rows.length === 0 && <div className="state"><h2>{t('sampleBills.noSampleBillsYet')}</h2><p>{t('sampleBills.createOneToSee')}</p><button type="button" className="btn btn-primary" onClick={() => openForm(null)}><Truncate text={t('sampleBills.newSampleBill')} /></button></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('sampleBills.sampleBills')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('sampleBills.sampleBills')}</caption>
              <thead><tr><th>{t('sampleBills.bill')}</th><th className="num">{t('sampleBills.qty')}</th><th className="num">{t('sampleBills.rate')}</th><th className="num">{t('sampleBills.gst')}</th><th>{t('sampleBills.supply')}</th>{FIELDS.map(([, l]) => <th key={l} className="num">{l}</th>)}<th>{t('sampleBills.formulas')}</th><th>{t('sampleBills.status')}</th><th><span className="sr-only">{t('sampleDocuments.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id} data-testid={`bill-${b.id}`}>
                    <td data-label={t('sampleBills.bill')}><Truncate text={b.title} lines={2} /></td>
                    <td data-label={t('sampleBills.qty')} className="num">{b.quantity}</td><td data-label={t('sampleBills.rate')} className="num">{b.unitRate}</td><td data-label={t('sampleBills.gst')} className="num">{b.gstPercent}</td><td data-label={t('sampleBills.supply')}>{b.supply === 'intra' ? t('sampleBills.withinState') : t('sampleBills.betweenStates')}</td>
                    {FIELDS.map(([k, l]) => (
                      <td key={k} data-label={l} className="num">
                        <span data-testid={`bill-${b.id}-${k}`}>{formatINR(b[k], { symbol: false })}</span>
                        <button type="button" className="link" aria-label={`Show calculation of ${l} for ${b.title}`} onClick={() => { setShown({ bill: b, field: k }); traceDialog.current?.showModal(); }}><Truncate text={t('sampleBills.show')} /></button>
                      </td>
                    ))}
                    <td data-label={t('sampleBills.formulas')} className="small">{Object.entries(b.formulaPins).map(([c, v]) => <div key={c}><code>{c}</code> v{v}</div>)}</td>
                    <td data-label={t('sampleBills.status')}><span className={`chip ${b.status === 'DRAFT' ? 'chip-off' : 'chip-on'}`}>{b.status}</span></td>
                    <td data-label={t('sampleDocuments.actions')}>
                      {b.status === 'DRAFT' && <button type="button" className="link" onClick={() => openForm(b)} aria-label={`Edit ${b.title}`}><Truncate text={t('sampleBills.edit')} /></button>}
                      <button type="button" className="link" disabled={recalc.isPending || submit.isPending} onClick={() => act(() => recalc.mutateAsync(b.id), t('sampleBills.recalculating'), (o) => (o.recalculation.usedPinnedVersions ? 'Calculated again with the versions this bill was calculated with: the amounts are unchanged.' : o.recalculation.changed ? 'Calculated again with the formula versions in force today: the amounts changed.' : 'Calculated again: nothing changed.'))} aria-label={`Recalculate ${b.title}`}><Truncate text={t('sampleBills.recalculate')} /></button>
                      {b.status === 'DRAFT' && <button type="button" className="link" disabled={recalc.isPending || submit.isPending} onClick={() => act(() => submit.mutateAsync({ id: b.id, version: b.version }), t('sampleBills.submitting'), `${b.title} submitted. Its amounts and formula versions are now fixed.`)} aria-label={`Submit ${b.title}`}><Truncate text={t('sampleBills.submit')} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="bills" />
        </>
      )}

      <TraceDialog dialogRef={traceDialog} bill={shown.bill} field={shown.field} onClose={() => setShown({ bill: null, field: null })} />

      <FormDialog dialogRef={formDialog} title={editing ? `Edit ${editing.title}` : t('sampleBills.newSampleBill')} reason={false} error={error} busy={create.isPending || update.isPending} submitLabel={t('ui.save')} onSubmit={save}>
        <Fragment key={editing ? `${editing.id}-${editing.version}` : 'new'}>
          <Field label={t('sampleBills.title')} name="title" error={error}><input name="title" required minLength={2} maxLength={120} defaultValue={editing?.title ?? ''} /></Field>
          <Field label={t('sampleBills.quantity')} name="quantity" error={error} hint={t('ui.upTo3DecimalPlaces')}><input name="quantity" required inputMode="decimal" defaultValue={editing?.quantity ?? ''} /></Field>
          <Field label={t('sampleBills.rate')} name="unitRate" error={error} hint={t('ui.upTo4DecimalPlaces')}><input name="unitRate" required inputMode="decimal" defaultValue={editing?.unitRate ?? ''} /></Field>
          <Field label={t('sampleBills.gst')} name="gstPercent" error={error}><input name="gstPercent" required inputMode="decimal" defaultValue={editing?.gstPercent ?? '18'} /></Field>
          <Field label={t('sampleBills.supply')} name="supply" error={error}>
            <select name="supply" defaultValue={editing?.supply ?? 'intra'}><option value="intra">{t('sampleBills.withinTheStateCgst')}</option><option value="inter">{t('sampleBills.betweenStatesIgst')}</option></select>
          </Field>
        </Fragment>
      </FormDialog>
    </section>
  );
}
