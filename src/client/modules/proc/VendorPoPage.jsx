import { useEffect, useRef, useState } from 'react';
import { vpo, fmtDate, fmtQty } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

/** The request could not be made at all: no answer, or the server is down or busy. Anything else is the server's answer. */
const passing = (err) => !err?.status || err.status === 429 || err.status >= 500;
/** P768: the server is answering, but this connection sent too many requests in the last minute: said as such, not as no connection. */
const tooMany = (err) => err?.status === 429;
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

// The milestones panel (part 15.07, FR-01): the vendor tells the forecast date, the actual date and a note of each milestone of the expediting plan; the planned dates stay as the buyer approved them.
// P765: the answer of a save is said above the steps and takes the focus; a save keeps the focus on its button while it works; the row's fields are named after the step.
function Milestones({ tk }) {
  const t = useT('proc');
  const [data, setData] = useState(null); const [edit, setEdit] = useState({}); const [msg, setMsg] = useState(null); const [err, setErr] = useState(null); const [saving, setSaving] = useState(null);
  const answer = useRef(null);
  const load = () => vpo.milestones(tk).then(setData).catch(() => setData({ plan: null, milestones: [] }));
  useEffect(() => { load(); }, []);
  useEffect(() => { if ((msg || err) && answer.current) answer.current.focus(); }, [msg, err]);
  if (!data?.plan) return null;
  const set = (m, k, v) => setEdit({ ...edit, [m.id]: { ...(edit[m.id] ?? {}), [k]: v } });
  const save = async (m) => {
    if (saving) return;
    setMsg(null); setErr(null); setSaving(m.id); const e = edit[m.id] ?? {};
    try { const r = await vpo.milestone(tk, m.id, { forecastDate: e.forecastDate ?? m.forecastDate ?? null, actualDate: e.actualDate ?? m.actualDate ?? null, remarks: e.remarks ?? m.remarks ?? null }); setEdit({}); await load(); setMsg({ id: m.id, text: r.message }); }
    catch (x) { setErr({ id: m.id, text: passing(x) ? t(tooMany(x) ? 'vendorPo.tooMany' : 'vendorPo.notSaved') : x.message }); } finally { setSaving(null); }
  };
  return (
    <div className="mdm-panel" data-testid="vp-milestones"><h2>{t('vendorPo.yourProgress')}</h2><p className="muted">{t('vendorPo.requiredAtSiteBy')}{' '}{fmtDate(data.plan.requiredOnSite)}{t('vendorPo.tellUsTheDate')}</p>
      {msg && <p ref={answer} tabIndex={-1} role="status" className="mdm-banner" data-testid="vp-ms-done">{msg.text}</p>}{err && <p ref={answer} tabIndex={-1} className="field-error" role="alert" data-testid="vp-ms-error">{err.text}</p>}
      <div className="table-scroll"><table className="data-table"><caption className="sr-only">{t('vendorPo.yourProgress')}</caption><thead><tr><th scope="col">{t('vendorPo.step')}</th><th scope="col">{t('vendorPo.planned')}</th><th scope="col">{t('vendorPo.expected')}</th><th scope="col">{t('vendorPo.finished')}</th><th scope="col">{t('vendorPo.note')}</th><th scope="col"><span className="sr-only">{t('vendorPo.save')}</span></th></tr></thead><tbody>{data.milestones.map((m) => <tr key={m.id} data-testid="vp-ms"><th scope="row">{m.name}</th><td>{fmtDate(m.plannedDate)}</td>
        <td><input type="date" value={edit[m.id]?.forecastDate ?? m.forecastDate ?? ''} onChange={(e) => set(m, 'forecastDate', e.target.value)} aria-label={t('vendorPo.stepExpected', { step: m.name })} data-testid="vp-ms-forecast" /></td>
        <td><input type="date" max={today()} value={edit[m.id]?.actualDate ?? m.actualDate ?? ''} onChange={(e) => set(m, 'actualDate', e.target.value)} aria-label={t('vendorPo.stepFinished', { step: m.name })} /></td>
        <td><input value={edit[m.id]?.remarks ?? m.remarks ?? ''} maxLength={500} onChange={(e) => set(m, 'remarks', e.target.value)} aria-label={t('vendorPo.stepNote', { step: m.name })} /></td>
        <td><button type="button" className="btn" aria-disabled={saving ? 'true' : undefined} aria-busy={saving === m.id ? 'true' : undefined} aria-label={t('vendorPo.saveStep', { step: m.name })} onClick={() => save(m)} data-testid="vp-ms-save">{saving === m.id ? t('vendorPo.saving') : t('vendorPo.save')}</button></td></tr>)}</tbody></table></div></div>
  );
}

// The vendor's page for an order (part 15.05, FR-04, FR-06): no sign-in, the link is the proof. The vendor reads the order, acknowledges it and tells the dispatch (advance shipping notice).
// P765: a link the server refuses (400, 404, 410) says so and what to do; one it could not ask about (no answer, 429, 5xx) offers Try again. The dispatch is checked on the page (a quantity, at most
// what is left) instead of a grey button; the buttons keep the focus while they work and a second press is ignored; every answer takes the focus.
const token = () => new URLSearchParams(window.location.search).get('token') ?? '';

export default function VendorPoPage() {
  const t = useT('proc');
  const [info, setInfo] = useState(null); const [view, setView] = useState('loading'); const [gone, setGone] = useState(null); const [attempt, setAttempt] = useState(0);
  const [limited, setLimited] = useState(false); // the page is down because of too many attempts, not for want of a connection
  const [error, setError] = useState(null); const [done, setDone] = useState(null); const [busy, setBusy] = useState(null); const [note, setNote] = useState(''); const [qty, setQty] = useState({}); const [problems, setProblems] = useState({});
  const [f, setF] = useState({ dispatchDate: today(), expectedArrival: '', vehicleNo: '', ewayBillNo: '', vendorInvoiceNo: '', lrNo: '' });
  const outcome = useRef(null); const focusNext = useRef(null);
  useEffect(() => {
    const target = focusNext.current; if (!target) return;
    const el = target === 'outcome' ? outcome.current : document.getElementById(target);
    if (el) { el.focus(); focusNext.current = null; }
  });
  const title = view === 'gone' ? t('vendorPo.titleGone') : view === 'down' ? t(limited ? 'vendorPo.titleTooMany' : 'vendorPo.titleUnreachable') : info ? t('vendorPo.titleOf', { docNo: info.docNo }) : t('vendorPo.title');
  useEffect(() => { document.title = title; }, [title]);
  const load = () => vpo.info(token()).then((d) => { setInfo(d); setView('ready'); });
  useEffect(() => {
    if (!token()) { setGone(t('vendorPo.incomplete')); setView('gone'); return; } // a link without its token is not sent to the server
    setView('loading');
    load().catch((e) => { if (passing(e)) { setLimited(tooMany(e)); setView('down'); } else { setGone(e.message); setView('gone'); } if (attempt) focusNext.current = 'outcome'; });
  }, [attempt]);
  const failed = (e, field) => {
    if (e.status === 410) { setGone(e.message); setView('gone'); focusNext.current = 'outcome'; return; }
    setError({ message: passing(e) ? t(tooMany(e) ? 'vendorPo.tooMany' : 'vendorPo.notSent') : e.message, details: passing(e) ? [] : e.details });
    focusNext.current = field ?? 'outcome';
  };
  const ack = async () => {
    if (busy) return; setBusy('ack'); setError(null); setDone(null);
    try { setDone((await vpo.ack(token(), note.trim() || null)).message); await load(); focusNext.current = 'outcome'; } catch (e) { failed(e); } finally { setBusy(null); }
  };
  const open = info ? info.lines.filter((l) => l.balanceQty > 0) : [];
  const send = async (ev) => {
    ev.preventDefault(); if (busy) return;
    const found = {};
    for (const l of open) { const v = qty[l.id]; if (v !== undefined && v !== '' && !(Number(v) >= 0)) found[l.id] = t('vendorPo.notANumber'); else if (Number(v) > l.balanceQty) found[l.id] = t('vendorPo.atMostLeft', { left: fmtQty(l.balanceQty), uom: l.uom }); }
    const lines = Object.entries(qty).filter(([, v]) => Number(v) > 0).map(([id, v]) => ({ poLineId: Number(id), qty: Number(v) }));
    if (!lines.length && !Object.keys(found).length && open[0]) found[open[0].id] = t('vendorPo.quantityNeeded');
    setProblems(found); setError(null); setDone(null);
    if (Object.keys(found).length) { focusNext.current = `vp-qty-${Object.keys(found)[0]}`; return; }
    setBusy('send');
    try { const r = await vpo.dispatch(token(), { dispatchDate: f.dispatchDate, expectedArrival: f.expectedArrival || undefined, vehicleNo: f.vehicleNo || null, ewayBillNo: f.ewayBillNo || null, vendorInvoiceNo: f.vendorInvoiceNo || null, lrNo: f.lrNo || null, lines }); setDone(`${r.message} ${r.asnNo}`); setQty({}); await load(); focusNext.current = 'outcome'; }
    catch (e) { failed(e); } finally { setBusy(null); }
  };
  const shell = (c) => <main id="main" className="vendor-page" data-testid="vendor-po-page">{c}</main>;
  const busyProps = (what) => ({ 'aria-disabled': busy ? 'true' : undefined, 'aria-busy': busy === what ? 'true' : undefined });
  if (view === 'gone') return shell(<><PageHeader title={t('vendorPo.yourPurchaseOrder')} />
    <div ref={outcome} tabIndex={-1} className="vendor-state" role="alert"><p className="field-error" data-testid="vp-error">{gone}</p><p>{t('vendorPo.askForANewLink')}</p></div></>);
  if (view === 'down') return shell(<><PageHeader title={t('vendorPo.yourPurchaseOrder')} />
    <div ref={outcome} tabIndex={-1} className="notice is-warning vendor-state" role="alert" data-testid="vp-unreachable"><p>{t(limited ? 'vendorPo.tooMany' : 'vendorPo.unreachable')}</p>
      <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)} data-testid="vp-retry">{t('vendorPo.tryAgain')}</button></div></>);
  if (!info) return shell(<><PageHeader title={t('vendorPo.yourPurchaseOrder')} /><p role="status">{t('vendorPo.openingTheOrder')}</p></>);
  const answer = done ? <p ref={outcome} tabIndex={-1} role="status" className="mdm-banner" data-testid="vp-done">{done}</p>
    : error ? <p ref={outcome} tabIndex={-1} className="field-error" role="alert" data-testid="vp-error">{error.message}{(error.details ?? []).map((d, i) => <span key={i}> {d.message}</span>)}</p> : null;
  return shell(
    <>
      <PageHeader title={<>{info.docNo}{info.amendmentNo ? ` ${t('vendorPo.amendment', { n: info.amendmentNo })}` : ''}</>} subtitle={<>{t('vendorPo.hasPlacedThisOrder', { company: info.company ?? '', vendor: info.vendor ?? '' })}{' '}{fmtDate(info.date)}. {info.acknowledgedAt ? <strong data-testid="vp-acked">{t('vendorPo.youAcknowledgedItOn')}{' '}{fmtDate(info.acknowledgedAt.slice(0, 10))}.</strong> : <strong data-testid="vp-not-acked">{t('vendorPo.pleaseAcknowledgeIt')}</strong>}</>} />
      {info.status === 'CLOSED' && <p className="mdm-banner" data-testid="vp-closed">{t('vendorPo.closedNothingToSend')}</p>}
      <dl className="kv"><div><dt>{t('vendorPo.deliverTo')}</dt><dd>{info.terms.deliveryAddress ?? '—'}</dd></div><div><dt>{t('vendorPo.payment')}</dt><dd>{info.terms.paymentTerms ?? '—'}{info.terms.advancePct ? t('vendorPo.advance', { pct: info.terms.advancePct }) : ''}</dd></div><div><dt>{t('vendorPo.valueWithGst')}</dt><dd>₹ {Number(info.totalAmount).toLocaleString('en-IN')}</dd></div>{info.terms.ldTerms && <div><dt>{t('vendorPo.lateDelivery')}</dt><dd>{info.terms.ldTerms}</dd></div>}{info.terms.documentsRequired && <div><dt>{t('vendorPo.documentsWithTheGoods')}</dt><dd>{info.terms.documentsRequired}</dd></div>}</dl>
      <div className="table-scroll"><table className="data-table" data-testid="vp-lines"><caption className="sr-only">{t('vendorPo.linesOfTheOrder')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('vendorPo.item')}</th><th scope="col">{t('vendorPo.quantity')}</th><th scope="col">{t('vendorPo.rate')}</th><th scope="col">{t('vendorPo.gst')}</th><th scope="col">{t('vendorPo.delivery')}</th><th scope="col">{t('vendorPo.sentSoFar')}</th></tr></thead><tbody>{info.lines.map((l) => <tr key={l.id} data-testid="vp-line"><td>{l.lineNo}</td><td>{l.description}</td><td>{fmtQty(l.qty)} {l.uom}</td><td>₹ {l.rate}</td><td>{l.gstPct}%</td><td>{l.schedule.map((s, i) => <div key={i}>{fmtDate(s.dueDate)}: {fmtQty(s.qty)}</div>)}</td><td>{t('vendorPo.sentAndLeft', { sent: fmtQty(l.receivedQty), left: fmtQty(l.balanceQty) })}</td></tr>)}</tbody></table></div>
      {answer}
      {!info.acknowledgedAt && <div className="mdm-panel"><h2>{t('vendorPo.acknowledge')}</h2><label className="field"><span>{t('vendorPo.noteOptional')}</span><input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} data-testid="vp-note" /></label>
        <div className="actions-row"><button type="button" className="btn btn-primary" {...busyProps('ack')} onClick={ack} data-testid="vp-ack">{busy === 'ack' ? t('vendorPo.sending') : t('vendorPo.iAcknowledgeThisOrder')}</button></div></div>}
      {info.status === 'APPROVED' && <form className="mdm-panel" onSubmit={send} noValidate data-testid="vp-asn"><h2>{t('vendorPo.tellUsWhatYou')}</h2><p className="muted">{t('vendorPo.enterTheQuantityOn')}</p>
        <div className="form-grid vendor-grid">{open.map((l) => <label key={l.id} className="field"><span>{t('vendorPo.lineToSend', { lineNo: l.lineNo, item: l.description, uom: l.uom, left: fmtQty(l.balanceQty) })}</span><input id={`vp-qty-${l.id}`} type="number" inputMode="decimal" min="0" step="0.001" max={l.balanceQty} value={qty[l.id] ?? ''} onChange={(e) => setQty({ ...qty, [l.id]: e.target.value })} aria-invalid={problems[l.id] ? 'true' : undefined} aria-describedby={problems[l.id] ? `vp-qty-${l.id}-error` : undefined} data-testid="vp-qty" />{problems[l.id] && <span id={`vp-qty-${l.id}-error`} className="field-error">{problems[l.id]}</span>}</label>)}</div>
        <div className="form-grid vendor-grid"><label className="field"><span>{t('vendorPo.dispatchDate')}</span><input type="date" value={f.dispatchDate} onChange={(e) => setF({ ...f, dispatchDate: e.target.value })} /></label><label className="field"><span>{t('vendorPo.expectedAtSite')}</span><input type="date" value={f.expectedArrival} onChange={(e) => setF({ ...f, expectedArrival: e.target.value })} data-testid="vp-arrival" /></label><label className="field"><span>{t('vendorPo.vehicleNumber')}</span><input value={f.vehicleNo} maxLength={30} onChange={(e) => setF({ ...f, vehicleNo: e.target.value })} data-testid="vp-vehicle" /></label><label className="field"><span>{t('vendorPo.eWayBill')}</span><input value={f.ewayBillNo} maxLength={30} onChange={(e) => setF({ ...f, ewayBillNo: e.target.value })} /></label><label className="field"><span>{t('vendorPo.yourInvoiceNumber')}</span><input value={f.vendorInvoiceNo} maxLength={60} onChange={(e) => setF({ ...f, vendorInvoiceNo: e.target.value })} /></label><label className="field"><span>{t('vendorPo.lrChallanNumber')}</span><input value={f.lrNo} maxLength={60} onChange={(e) => setF({ ...f, lrNo: e.target.value })} /></label></div>
        <div className="actions-row"><button type="submit" className="btn btn-primary" {...busyProps('send')} data-testid="vp-send">{busy === 'send' ? t('vendorPo.sending') : t('vendorPo.sendTheDispatchDetails')}</button></div></form>}
      {info.status === 'APPROVED' && <Milestones tk={token()} />}
    </>,
  );
}
