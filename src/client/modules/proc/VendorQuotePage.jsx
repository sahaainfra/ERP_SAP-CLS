import { useEffect, useRef, useState } from 'react';
import { vq, fmtDate, fmtQty } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// The vendor's page (part 15.03, FR-03): outside the application shell and before anybody is signed in. The link in the enquiry leads here (/vendor-quote?token=...). It shows the request, takes one quotation and then stops working;
// it shows no estimate and no other vendor. Plain words, large touch targets, one column on a phone.
// P764: a link the server refuses (400, 404, 410) says so and what to do; one it could not ask about (no answer, 429, 5xx) offers Try again. The page checks a quotation before sending it and ties
// the server's refusals to their fields; the button keeps the focus while it works and a second press is ignored; not quoting is a step on the page (no browser prompt); the result takes the focus.
const token = () => new URLSearchParams(window.location.search).get('token') ?? '';
const addDays = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const num = (s) => (s === '' || s == null ? undefined : Number(s));
/** The request could not be made at all: no answer, or the server is down or busy. Anything else is the server's answer about the link. */
const passing = (err) => !err?.status || err.status === 429 || err.status >= 500;
/** P768: the server is answering, but this connection sent too many requests in the last minute: said as such, not as no connection. */
const tooMany = (err) => err?.status === 429;
const LINE_FIELDS = [['offeredQty', 'vendorQuote.quantityYouOffer', '0.001'], ['rate', 'vendorQuote.ratePer', '0.01'], ['discountPct', 'vendorQuote.discountPct', '0.01'], ['gstRate', 'vendorQuote.gstPct', '0.01'], ['freight', 'vendorQuote.freight', '0.01'], ['loading', 'vendorQuote.loading', '0.01'], ['otherCharges', 'vendorQuote.otherCharges', '0.01']];

export default function VendorQuotePage() {
  const t = useT('proc');
  const [info, setInfo] = useState(null);
  const [view, setView] = useState('loading'); // loading | ready | gone | down | done | declined
  const [limited, setLimited] = useState(false); // the page is down because of too many attempts, not for want of a connection
  const [gone, setGone] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(null); // null | 'send' | 'decline' | 'ask'
  const [rows, setRows] = useState([]);
  const [asked, setAsked] = useState(null);
  const [question, setQuestion] = useState('');
  const [questionError, setQuestionError] = useState(null);
  const [problems, setProblems] = useState({}); // field -> message (the page's checks and the server's)
  const [formError, setFormError] = useState(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [f, setF] = useState({ quoteRef: '', validUntil: addDays(30), deliveryDays: '7', paymentTerms: '', freightTerms: '', gstInclusive: false, deviations: '' });
  const outcome = useRef(null);
  const focusNext = useRef(null);
  useEffect(() => {
    const target = focusNext.current; if (!target) return;
    const el = target === 'outcome' ? outcome.current : document.getElementById(target);
    if (el) { el.focus(); focusNext.current = null; }
  });
  const title = { done: t('vendorQuote.titleDone'), declined: t('vendorQuote.titleDeclined'), gone: t('vendorQuote.titleGone'), down: t(limited ? 'vendorQuote.titleTooMany' : 'vendorQuote.titleUnreachable') }[view] ?? t('vendorQuote.title');
  useEffect(() => { document.title = title; }, [title]);
  useEffect(() => {
    if (!token()) { setGone(t('vendorQuote.incomplete')); setView('gone'); return; } // a link without its token is not sent to the server
    setView('loading');
    vq.info(token()).then((d) => {
      setInfo(d); setRows(d.lines.map((l) => ({ rfqLineId: l.id, offeredQty: String(l.qty), rate: '', discountPct: '', gstRate: '', freight: '', loading: '', otherCharges: '', make: '', deviation: '' })));
      const days = Number(d.rfq.terms?.validityDays); if (days) setF((x) => ({ ...x, validUntil: addDays(days) }));
      setView('ready');
    }).catch((e) => { if (passing(e)) { setLimited(tooMany(e)); setView('down'); } else { setGone(e.message); setView('gone'); } if (attempt) focusNext.current = 'outcome'; });
  }, [attempt]);
  const set = (k, v) => setF({ ...f, [k]: v });
  const setRow = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const idOf = (field) => `vq-f-${field.replace(/\./g, '-')}`;
  /** The page's own checks, the same rules the server applies to the shape of the quotation. */
  const check = () => {
    const out = {};
    if (!rows.some((r) => r.rate !== '')) out['lines.0.rate'] = t('vendorQuote.rateNeeded');
    rows.forEach((r, i) => { for (const [k] of LINE_FIELDS) if (r[k] !== '' && !(Number(r[k]) >= 0)) out[`lines.${i}.${k}`] = t('vendorQuote.notANumber'); });
    if (!f.validUntil) out.validUntil = t('vendorQuote.validUntilNeeded');
    else if (f.validUntil < addDays(0)) out.validUntil = t('vendorQuote.validUntilPast');
    return out;
  };
  const failed = (e, field) => {
    if (passing(e)) { setFormError({ message: t(tooMany(e) ? 'vendorQuote.tooMany' : 'vendorQuote.notSent') }); focusNext.current = 'outcome'; return; }
    const sent = rows.map((r, i) => [r, i]).filter(([r]) => r.rate !== '');
    // the server names lines by their place in what was sent (only the lines with a rate): put each message on the field of the page
    const mine = {}; const rest = [];
    for (const d of e.details ?? []) {
      const m = /^lines\.(\d+)\.(\w+)$/.exec(d.field ?? '');
      if (m && sent[Number(m[1])]) mine[`lines.${sent[Number(m[1])][1]}.${m[2]}`] = d.message;
      else if (d.field === 'validUntil') mine.validUntil = d.message;
      else rest.push(d.message);
    }
    setProblems(mine);
    setFormError({ message: [e.message, ...rest].join(' ') });
    if (e.status === 410) { setGone(e.message); setView('gone'); focusNext.current = 'outcome'; return; }
    focusNext.current = Object.keys(mine)[0] ? idOf(Object.keys(mine)[0]) : field ?? 'outcome';
  };
  const send = async (ev) => {
    ev.preventDefault(); if (busy) return;
    const found = check(); setProblems(found); setFormError(null);
    if (Object.keys(found).length) { focusNext.current = idOf(Object.keys(found)[0]); return; }
    setBusy('send');
    try {
      setDone(await vq.submit(token(), { quoteRef: f.quoteRef.trim() || null, validUntil: f.validUntil, deliveryDays: Number(f.deliveryDays || 0), paymentTerms: f.paymentTerms.trim() || null, freightTerms: f.freightTerms.trim() || null, gstInclusive: f.gstInclusive, deviations: f.deviations.trim() || null,
        lines: rows.filter((r) => r.rate !== '').map((r) => ({ rfqLineId: r.rfqLineId, offeredQty: num(r.offeredQty), rate: Number(r.rate), discountPct: num(r.discountPct), gstRate: num(r.gstRate), freight: num(r.freight), loading: num(r.loading), otherCharges: num(r.otherCharges), make: r.make.trim() || null, deviation: r.deviation.trim() || null })) }));
      setView('done'); focusNext.current = 'outcome';
    } catch (e) { failed(e); } finally { setBusy(null); }
  };
  const decline = async () => {
    if (busy) return; setBusy('decline'); setFormError(null);
    try { setDone(await vq.decline(token(), reason.trim() || null)); setView('declined'); focusNext.current = 'outcome'; } catch (e) { failed(e, 'vq-decline-go'); } finally { setBusy(null); }
  };
  const ask = async () => {
    if (busy) return;
    if (question.trim().length < 5) { setQuestionError(t('vendorQuote.questionTooShort')); focusNext.current = 'vq-question'; return; }
    setQuestionError(null); setAsked(null); setBusy('ask');
    try { setAsked((await vq.ask(token(), question.trim())).message); setQuestion(''); focusNext.current = 'vq-asked'; }
    catch (e) { setQuestionError(passing(e) ? t(tooMany(e) ? 'vendorQuote.tooMany' : 'vendorQuote.questionNotSent') : e.message); focusNext.current = 'vq-question'; } finally { setBusy(null); }
  };
  const shell = (children) => <main id="main" className="vendor-page" data-testid="vendor-quote-page">{children}</main>;
  const busyProps = (what) => ({ 'aria-disabled': busy ? 'true' : undefined, 'aria-busy': busy === what ? 'true' : undefined });
  if (view === 'done' || view === 'declined') return shell(<>
    <PageHeader title={t('vendorQuote.thankYou')} titleProps={{ ref: outcome, tabIndex: -1 }} />
    <p role="status" data-testid="vq-done">{done.message}</p>
    {done.docNo && <p>{t('vendorQuote.yourReferenceIs', { docNo: done.docNo, versionNo: done.versionNo ?? '' })}</p>}
  </>);
  if (view === 'gone') return shell(<>
    <PageHeader title={t('vendorQuote.sendYourQuotation')} />
    <div ref={outcome} tabIndex={-1} className="vendor-state" role="alert"><p className="field-error" data-testid="vq-error">{gone}</p><p>{t('vendorQuote.askForANewLink')}</p></div>
  </>);
  if (view === 'down') return shell(<>
    <PageHeader title={t('vendorQuote.sendYourQuotation')} />
    <div ref={outcome} tabIndex={-1} className="notice is-warning vendor-state" role="alert" data-testid="vq-unreachable"><p>{t(limited ? 'vendorQuote.tooMany' : 'vendorQuote.unreachable')}</p>
      <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)} data-testid="vq-retry">{t('vendorQuote.tryAgain')}</button></div>
  </>);
  if (view === 'loading') return shell(<><PageHeader title={t('vendorQuote.sendYourQuotation')} /><p role="status">{t('vendorQuote.openingTheRequest')}</p></>);
  const marked = (field) => (problems[field] ? { 'aria-invalid': 'true', 'aria-describedby': `${idOf(field)}-error` } : {});
  const note = (field) => problems[field] && <span id={`${idOf(field)}-error`} className="field-error">{problems[field]}</span>;
  return shell(
    <>
      <PageHeader title={info.rfq.title} subtitle={<>{t('vendorQuote.asksForAQuotation', { company: info.company ?? '', vendor: info.vendor ?? '' })}{' '}<strong>{info.rfq.docNo}</strong>{t('vendorQuote.pleaseReplyBy')}{' '}<strong>{fmtDate(info.rfq.dueDate)}</strong>. {info.revising && <strong data-testid="vq-revising">{t('vendorQuote.youHaveQuotedBefore')}</strong>}</>} />
      <dl className="kv"><div><dt>{t('vendorQuote.delivery')}</dt><dd>{info.rfq.terms?.delivery ?? '—'}</dd></div><div><dt>{t('vendorQuote.payment')}</dt><dd>{info.rfq.terms?.payment ?? '—'}</dd></div>{info.rfq.terms?.technicalSpecs && <div><dt>{t('vendorQuote.specification')}</dt><dd>{info.rfq.terms.technicalSpecs}</dd></div>}{info.rfq.terms?.approvedMakes && <div><dt>{t('vendorQuote.approvedMakes')}</dt><dd>{info.rfq.terms.approvedMakes}</dd></div>}</dl>
      {info.clarifications.length > 0 && <div data-testid="vq-clarifications"><h2>{t('vendorQuote.questionsAndAnswers')}</h2><ul>{info.clarifications.map((c, i) => <li key={i}><strong>{c.question}</strong><div>{c.answer}</div></li>)}</ul></div>}
      <form onSubmit={send} noValidate data-testid="vq-form">
        <h2>{t('vendorQuote.yourRates')}</h2><p className="muted">{t('vendorQuote.ratesInRupeesFor')}</p>
        {info.lines.map((l, i) => (
          <fieldset key={l.id} className="vendor-line" data-testid="vq-line"><legend>{l.lineNo}. {l.item}: {fmtQty(l.qty)} {l.uom}{l.requiredBy ? t('vendorQuote.byDate', { date: fmtDate(l.requiredBy) }) : ''}</legend>{l.spec && <p className="muted small">{l.spec}</p>}
            <div className="form-grid vendor-grid">
              {LINE_FIELDS.map(([k, label, step]) => { const field = `lines.${i}.${k}`; return (
                <label key={k} className="field"><span>{t(label, { uom: l.uom })}</span><input id={idOf(field)} type="number" inputMode="decimal" min="0" step={step} value={rows[i]?.[k] ?? ''} onChange={(ev) => setRow(i, k, ev.target.value)} {...marked(field)} data-testid={`vq-${k}`} />{note(field)}</label>); })}
              <label className="field"><span>{t('vendorQuote.makeOrBrand')}</span><input value={rows[i]?.make ?? ''} maxLength={120} onChange={(ev) => setRow(i, 'make', ev.target.value)} data-testid="vq-make" /></label>
              <label className="field"><span>{t('vendorQuote.deviationFromTheSpecification')}</span><input value={rows[i]?.deviation ?? ''} maxLength={500} onChange={(ev) => setRow(i, 'deviation', ev.target.value)} /></label>
            </div>
          </fieldset>))}
        <div className="form-grid vendor-grid">
          <label className="field"><span>{t('vendorQuote.yourQuotationNumber')}</span><input value={f.quoteRef} maxLength={60} onChange={(ev) => set('quoteRef', ev.target.value)} data-testid="vq-ref" /></label>
          <label className="field"><span>{t('vendorQuote.validUntil')}</span><input id={idOf('validUntil')} type="date" value={f.validUntil} onChange={(ev) => set('validUntil', ev.target.value)} {...marked('validUntil')} data-testid="vq-valid" />{note('validUntil')}</label>
          <label className="field"><span>{t('vendorQuote.deliveryInDays')}</span><input type="number" min="0" value={f.deliveryDays} onChange={(ev) => set('deliveryDays', ev.target.value)} data-testid="vq-days" /></label>
          <label className="field"><span>{t('vendorQuote.paymentTermsYouOffer')}</span><input value={f.paymentTerms} maxLength={300} onChange={(ev) => set('paymentTerms', ev.target.value)} /></label>
          <label className="field"><span>{t('vendorQuote.freightTerms')}</span><input value={f.freightTerms} maxLength={300} onChange={(ev) => set('freightTerms', ev.target.value)} /></label>
          <label className="field"><span>{t('vendorQuote.otherDeviationsOrConditions')}</span><input value={f.deviations} maxLength={1000} onChange={(ev) => set('deviations', ev.target.value)} /></label>
          <label className="vendor-check"><input type="checkbox" checked={f.gstInclusive} onChange={(ev) => set('gstInclusive', ev.target.checked)} data-testid="vq-incl" />{' '}{t('vendorQuote.myRatesIncludeGst')}</label>
        </div>
        {formError && <p ref={outcome} tabIndex={-1} className="field-error" role="alert" data-testid="vq-form-error">{formError.message}</p>}
        <div className="actions-row">
          <button type="submit" className="btn btn-primary" {...busyProps('send')} data-testid="vq-submit">{busy === 'send' ? t('vendorQuote.sending') : t('vendorQuote.sendMyQuotation')}</button>
          {!declining && <button id="vq-decline-btn" type="button" className="btn" {...busyProps('decline')} onClick={() => { if (busy) return; setDeclining(true); focusNext.current = 'vq-reason'; }} data-testid="vq-decline">{t('vendorQuote.iWillNotQuote')}</button>}
        </div>
        {declining && (
          <div className="mdm-panel" data-testid="vq-declining">
            <label className="field"><span>{t('vendorQuote.whyNotQuoting')}</span><textarea id="vq-reason" rows={2} maxLength={500} value={reason} onChange={(ev) => setReason(ev.target.value)} data-testid="vq-reason" /></label>
            <p className="muted small">{t('vendorQuote.declineEndsLink')}</p>
            <div className="actions-row">
              <button id="vq-decline-go" type="button" className="btn btn-primary" {...busyProps('decline')} onClick={decline} data-testid="vq-decline-go">{busy === 'decline' ? t('vendorQuote.sending') : t('vendorQuote.sendMyAnswer')}</button>
              <button type="button" className="btn" onClick={() => { setDeclining(false); setReason(''); focusNext.current = 'vq-decline-btn'; }} data-testid="vq-decline-cancel">{t('vendorQuote.keepQuoting')}</button>
            </div>
          </div>)}
      </form>
      <div className="vendor-ask"><h2>{t('vendorQuote.askAQuestion')}</h2>
        <label className="field"><span>{t('vendorQuote.yourQuestionAboutThis')}</span><textarea id="vq-question" rows={2} value={question} maxLength={1000} onChange={(ev) => setQuestion(ev.target.value)} aria-invalid={questionError ? 'true' : undefined} aria-describedby={questionError ? 'vq-question-error' : undefined} data-testid="vq-question" /></label>
        {questionError && <p id="vq-question-error" className="field-error" role="alert" data-testid="vq-question-error">{questionError}</p>}
        <div className="actions-row"><button type="button" className="btn" {...busyProps('ask')} onClick={ask} data-testid="vq-ask">{busy === 'ask' ? t('vendorQuote.sending') : t('vendorQuote.sendQuestion')}</button></div>
        {asked && <p id="vq-asked" tabIndex={-1} role="status" className="mdm-banner" data-testid="vq-asked">{asked}</p>}
      </div>
    </>,
  );
}
