import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, Link, QueryState, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { mdm, todayIST } from './api.js';
import { useT } from '../../platform/i18n/index.js';
import './StatutoryPage.css';

// Part 166.8: the statutory changes of 2025-26 in one place, read from the dated masters. On a date: the GST rate of an HSN/SAC code and the TDS
// section of a nature of payment (with its legal reference, payment code and certificate form); the forms in force; the statutory calendar; and the
// documents not yet approved whose tax differs from the master on their date (FR-04). Every value is a master row with its dates: this page only reads.
// The question asked ("on a date") is in the address, so a link opens the same answer; the page checks the entries before asking, says when the entries
// differ from the answer shown, and keeps the last answer (said to be from before) when a later question fails.

const day = (iso) => (iso ? formatDate(iso) : '—');
const go = (to) => (e) => { e.preventDefault(); navigateTo(to); };
const NATURES = ['CONTRACTOR', 'PROFESSIONAL', 'PURCHASE_GOODS', 'RENT_PLANT', 'RENT_LAND', 'COMMISSION', 'OTHER'];
const PAYEES = ['INDIVIDUAL', 'PARTNERSHIP'];
const DEFAULTS = () => ({ date: todayIST(), hsn: '2523', nature: 'CONTRACTOR', constitution: 'PARTNERSHIP' });
/** The question from the address; anything not understood keeps its default. */
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  const d = DEFAULTS();
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(s.get('date') ?? '') ? s.get('date') : d.date,
    hsn: s.has('hsn') && /^\d{0,8}$/.test(s.get('hsn')) ? s.get('hsn') : d.hsn,
    nature: NATURES.includes(s.get('nature')) ? s.get('nature') : d.nature,
    constitution: PAYEES.includes(s.get('payee')) ? s.get('payee') : d.constitution,
  };
};
const toUrl = (f) => {
  const s = new URLSearchParams(window.location.search);
  s.set('date', f.date); s.set('hsn', f.hsn); s.set('nature', f.nature); s.set('payee', f.constitution);
  return `${window.location.pathname}?${s}`;
};
/** What the page can see is wrong before asking: field -> message. The server checks the same again. */
export function checkLookup(f, t) {
  const e = {};
  if (!f.date) e.date = t('statutory.errDate');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || Number.isNaN(Date.parse(f.date))) e.date = t('statutory.errDateFormat');
  if (f.hsn && !/^\d{4,8}$/.test(f.hsn)) e.hsn = t('statutory.errHsn');
  return e;
}

export default function StatutoryPage() {
  const t = useT('mdm');
  usePageTitle(t('statutory.statutoryChanges'));
  return (
    <section aria-labelledby="st-title" data-testid="statutory">
      <PageHeader id="st-title" title={t('statutory.statutoryChanges')} subtitle="GST rates from 22-Sep-2025, the Labour Codes from 21-Nov-2025 and the Income-tax Act, 2025 from 01-Apr-2026, as dated master rows: a document takes the value of its own date." />
      <nav className="small st-masters" aria-label={t('statutory.theMasters')}>
        <span className="muted">{t('statutory.masters')}{' '}</span>
        {[['GST Rates', '/admin/master-data/common/gst-rates'], ['HSN/SAC Codes', '/admin/master-data/common/hsn-sac'], ['TDS/TCS Sections', '/admin/master-data/common/tds-sections'], ['TDS Forms', '/admin/master-data/common/tds-forms'], ['Statutory Calendar', '/admin/master-data/common/statutory-calendar'], ['Labour Code Rules', '/admin/master-data/common/labour-rules'], ['Pay Components', '/admin/master-data/common/pay-components']]
          .map(([l, to]) => <Link key={to} to={to}>{l}</Link>)}
      </nav>
      <OnADate />
      <Calendar />
      <Report />
    </section>
  );
}

/** FR-02: what applies on a date. */
function OnADate() {
  const t = useT('mdm');
  const [f, setF] = useState(fromUrl);
  const [ask, setAsk] = useState(f);
  const [error, setError] = useState(null);
  const kept = useRef(null);
  const resultRef = useRef(null);
  const q = useQuery({ queryKey: ['mdm', 'statutory', 'lookup', ask], queryFn: () => mdm.statutoryLookup(ask), retry: false, placeholderData: (p) => p });
  if (q.data && !q.isPlaceholderData) kept.current = { data: q.data, at: q.dataUpdatedAt };
  const d = q.data ?? (q.isError ? kept.current?.data : undefined);
  const older = q.isError && !q.data && Boolean(d);
  useEffect(() => { if (toUrl(ask) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', toUrl(ask)); }, [ask]);
  useEffect(() => { const on = () => { const next = fromUrl(); setF(next); setAsk(next); }; window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); }, []);
  // a question the server refuses: its message is linked to the field, the entries stay
  useEffect(() => { if (q.isError && q.error?.status === 400) setError(errorInfo(q.error)); }, [q.isError, q.error]);
  const changed = JSON.stringify(f) !== JSON.stringify(ask);
  const submit = (e) => {
    e.preventDefault();
    const wrong = checkLookup(f, t);
    if (Object.keys(wrong).length) { setError({ form: t('statutory.correctTheFields'), fields: wrong }); return; }
    setError(null);
    if (!changed) { q.refetch(); return; }
    setAsk({ ...f });
    resultRef.current?.focus();
  };
  const reset = () => { const d0 = DEFAULTS(); setF(d0); setError(null); setAsk(d0); };
  const fields = error?.fields ?? {};
  const labelOf = (k) => ({ date: t('statutory.dateOfTheDocument'), hsn: t('statutory.hsnSacCode'), nature: t('statutory.natureOfPayment'), constitution: t('statutory.payee') }[k] ?? k);
  const at = older ? kept.current.at : q.dataUpdatedAt;
  const fetchedAt = at ? formatDateTime(new Date(at).toISOString()) : '';
  return (
    <section className="ui-card" aria-labelledby="st-date-title" data-testid="st-lookup">
      <h2 id="st-date-title" className="ui-card-head">{t('statutory.onADate')}</h2>
      <div className="ui-card-body">
        <form className="form-grid st-form" onSubmit={submit} noValidate>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
          <Field label={t('statutory.dateOfTheDocument')} name="date" error={{ fields }} hint={t('statutory.dateHint')}><input id="f-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="st-date" /></Field>
          <Field label={t('statutory.hsnSacCode')} name="hsn" error={{ fields }} hint={t('statutory.hsnHint')}><input id="f-hsn" inputMode="numeric" maxLength={8} value={f.hsn} onChange={(e) => setF({ ...f, hsn: e.target.value.replace(/\D/g, '') })} data-testid="st-hsn" /></Field>
          <Field label={t('statutory.natureOfPayment')} name="nature" error={{ fields }}>
            <select id="f-nature" value={f.nature} onChange={(e) => setF({ ...f, nature: e.target.value })} data-testid="st-nature">
              {(d?.natures ?? [{ code: 'CONTRACTOR', label: 'Payment to a contractor' }]).map((n) => <option key={n.code} value={n.code}>{n.label}</option>)}
            </select>
          </Field>
          <Field label={t('statutory.payee')} name="constitution" error={{ fields }}>
            <select id="f-constitution" value={f.constitution} onChange={(e) => setF({ ...f, constitution: e.target.value })} data-testid="st-payee">
              <option value="INDIVIDUAL">{t('statutory.individualOrHuf')}</option><option value="PARTNERSHIP">{t('statutory.companyFirmOrOthers')}</option>
            </select>
          </Field>
          <div className="actions st-actions">
            <button type="submit" className="btn btn-primary" aria-busy={q.isFetching} data-testid="st-go">{q.isFetching ? t('statutory.looking') : t('statutory.show')}</button>
            <button type="button" className="btn" onClick={reset} data-testid="st-reset">{t('statutory.today')}</button>
          </div>
        </form>
        {changed && d && <p className="mdm-banner st-changed" role="status" data-testid="st-changed">{t('statutory.changedNote', { date: day(ask.date) })}</p>}
        <h3 className="sr-only" tabIndex={-1} ref={resultRef}>{t('statutory.valuesOn', { date: day(ask.date) })}</h3>
        {q.isPending && <QueryState query={q} what="the values on that date" />}
        {q.isError && !d && q.error?.status !== 400 && <QueryState query={q} what="the values on that date" />}
        {(older || (q.isError && d && q.error?.status !== 400)) && <p className="field-error" role="alert" data-testid="st-stale">{t('statutory.stale', { at: fetchedAt, date: day(d.date) })}{' '}<button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid="st-retry">{t('statutory.tryAgain')}</button></p>}
        {d && (
          <>
            <p className="muted small" role="status" data-testid="st-asked">{t('statutory.answerFor', { date: day(d.date) })}{' '}{t('statutory.fetchedAt', { at: fetchedAt })}</p>
            <dl className="kv-list" data-testid="st-result" aria-busy={q.isFetching}>
              <div><dt>{t('statutory.gst')}</dt><dd data-testid="st-gst">{d.gst ? <><strong>{d.gst.pct}%</strong> ({d.gst.rateCode}{t('statutory.forHsn', { hsn: d.gst.hsn ?? '' })}, {d.gst.description}{t('statutory.thisRateAppliesFrom')}{' '}{day(d.gst.hsnFrom)}{d.gst.hsnTo ? ` to ${day(d.gst.hsnTo)}` : ''}</> : ask.hsn ? t('statutory.thatHsnSacCode') : t('statutory.noHsnAsked')}</dd></div>
              <div><dt>{t('statutory.tds')}</dt><dd data-testid="st-tds">{d.tds ? <><strong>{d.tds.pct}%</strong>{' '}{t('statutory.under', { legalRef: d.tds.legalRef ?? '' })}{d.tds.paymentCode ? `, payment code ${d.tds.paymentCode}` : ''}{t('statutory.thresholdAPaymentA', { v: d.tds.thresholdSingle.toLocaleString('en-IN'), v2: d.tds.thresholdAnnual.toLocaleString('en-IN'), certificate: d.tds.certificate ?? '', statement: d.tds.statement ?? '' })}</> : t('statutory.noSectionForThat')}</dd></div>
              {d.forms.map((x) => <div key={x.purpose}><dt>{x.label}</dt><dd>{x.formCode ? <>{t('statutory.form', { formCode: x.formCode ?? '' })}{x.replaces ? ` (replaces Form ${x.replaces})` : ''}, {x.legalRef}</> : '—'}</dd></div>)}
            </dl>
          </>
        )}
      </div>
    </section>
  );
}

/** FR-03: the statutory calendar. */
function Calendar() {
  const t = useT('mdm');
  const q = useQuery({ queryKey: ['mdm', 'statutory', 'calendar'], queryFn: () => mdm.statutoryCalendar({}), retry: false });
  const rows = q.data?.rows ?? [];
  const soon = rows.filter((r) => r.daysToDue >= 0 && r.daysToDue <= r.alertDays).length;
  const passed = rows.filter((r) => r.daysToDue < 0).length;
  return (
    <section className="ui-card" aria-labelledby="st-cal" data-testid="st-calendar">
      <h2 id="st-cal" className="ui-card-head">{t('statutory.statutoryCalendar')}</h2>
      <div className="ui-card-body">
        <p className="muted small">{t('statutory.returnsAndDepositsOf')}</p>
        <QueryState query={q} what="the calendar" />
        {q.data && (
          <>
            <dl className="st-totals" data-testid="st-cal-totals">
              <div><dt>{t('statutory.window')}</dt><dd>{t('statutory.windowValue', { from: q.data.from, to: q.data.to })}</dd></div>
              <div><dt>{t('statutory.dueDates')}</dt><dd data-testid="st-cal-total">{rows.length}</dd></div>
              <div><dt>{t('statutory.dueSoon')}</dt><dd data-testid="st-cal-soon">{soon}</dd></div>
              <div><dt>{t('statutory.passedCount')}</dt><dd data-testid="st-cal-passed">{passed}</dd></div>
            </dl>
            {rows.length === 0 ? <p data-testid="st-cal-empty">{t('statutory.noDueDates')}</p> : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label={t('statutory.statutoryDueDates')}>
                <table className="data-table">
                  <caption className="sr-only">{t('statutory.statutoryDueDates')}</caption>
                  <thead><tr><th scope="col">{t('statutory.obligation')}</th><th scope="col">{t('statutory.period')}</th><th scope="col">{t('statutory.form2')}</th><th scope="col">{t('statutory.due')}</th><th scope="col">{t('statutory.daysLeft')}</th><th scope="col">{t('statutory.rule')}</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={`${r.code}/${r.periodEnd}`} data-testid="st-due">
                        <td data-label="Obligation">{r.obligation}</td><td data-label="Period">{r.period}</td><td data-label="Form">{r.form ?? '—'}</td><td data-label="Due">{day(r.dueDate)}</td>
                        <td data-label="Days left">{r.daysToDue < 0 ? <span className="muted">{t('statutory.passed')}</span> : r.daysToDue <= r.alertDays ? <StatusBadge status="SUBMITTED" label={`${r.daysToDue} days`} size="sm" /> : r.daysToDue}</td>
                        <td data-label="Rule" className="small muted">{r.legalRef}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** FR-04: documents not yet approved whose tax differs from the master on their date. */
function Report() {
  const t = useT('mdm');
  const q = useQuery({ queryKey: ['mdm', 'statutory', 'report'], queryFn: mdm.migrationReport, retry: false });
  return (
    <section className="ui-card" aria-labelledby="st-rep" data-testid="st-report">
      <h2 id="st-rep" className="ui-card-head">{t('statutory.documentsToReview')}</h2>
      <div className="ui-card-body">
        <QueryState query={q} what="the documents to review" />
        {q.data && (
          <>
            <p className="muted small">{q.data.note}</p>
            <p className="small" role="status" data-testid="st-report-count">{t('statutory.reportCount', { n: q.data.rows.length })}</p>
            {q.data.rows.length === 0 ? <p data-testid="st-report-empty">{t('statutory.noDocumentWaitingFor')}</p> : (
              <div className="table-scroll" tabIndex={0} role="region" aria-label={t('statutory.documentsToReview')}>
                <table className="data-table">
                  <caption className="sr-only">{t('statutory.documentsToReview')}</caption>
                  <thead><tr><th scope="col">{t('statutory.document')}</th><th scope="col">{t('statutory.date')}</th><th scope="col">{t('statutory.status')}</th><th scope="col">{t('statutory.what')}</th><th scope="col">{t('statutory.has')}</th><th scope="col">{t('statutory.inForceOnIts')}</th><th scope="col">{t('statutory.toDo')}</th></tr></thead>
                  <tbody>
                    {q.data.rows.map((r) => (
                      <tr key={`${r.kind}-${r.id}-${r.what}`} data-testid="st-report-row">
                        <td data-label="Document">{r.label} <a href={r.route} onClick={go(r.route)}>{r.ref}</a></td><td data-label="Date">{day(r.date)}</td>
                        <td data-label="Status"><StatusBadge status={r.status} size="sm" /></td><td data-label="What">{r.what}</td><td data-label="Has">{r.has}</td><td data-label="In force">{r.inForce}</td><td data-label="To do" className="small">{r.action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {q.data.changes.length > 0 && <p className="small muted">{t('statutory.masterRowsOfThe', { v: q.data.changes.map((c) => `${c.kind} ${c.ref} from ${day(c.from)}`).join('; ') })}.</p>}
          </>
        )}
      </div>
    </section>
  );
}
