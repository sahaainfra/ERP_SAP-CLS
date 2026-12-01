import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { Field, Link, QueryState, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { mdm, todayIST } from './api.js';
import { useT } from '../../platform/i18n/index.js';

// Part 166.8: the statutory changes of 2025-26 in one place, read from the dated masters. On a date: the GST rate of an HSN/SAC code and the TDS
// section of a nature of payment (with its legal reference, payment code and certificate form); the forms in force; the statutory calendar; and the
// documents not yet approved whose tax differs from the master on their date (FR-04). Every value is a master row with its dates: this page only reads.

const day = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/ /g, '-') : '—');
const go = (to) => (e) => { e.preventDefault(); navigateTo(to); };

export default function StatutoryPage() {
  const t = useT('mdm');
  usePageTitle(t('statutory.statutoryChanges'));
  return (
    <section aria-labelledby="st-title" data-testid="statutory">
      <PageHeader id="st-title" title={t('statutory.statutoryChanges')} subtitle="GST rates from 22-Sep-2025, the Labour Codes from 21-Nov-2025 and the Income-tax Act, 2025 from 01-Apr-2026, as dated master rows: a document takes the value of its own date." />
      <nav className="small" aria-label={t('statutory.theMasters')}>
        <span className="muted">{t('statutory.masters')}{' '}</span>
        {[['GST Rates', '/admin/master-data/common/gst-rates'], ['HSN/SAC Codes', '/admin/master-data/common/hsn-sac'], ['TDS/TCS Sections', '/admin/master-data/common/tds-sections'], ['TDS Forms', '/admin/master-data/common/tds-forms'], ['Statutory Calendar', '/admin/master-data/common/statutory-calendar'], ['Labour Code Rules', '/admin/master-data/common/labour-rules'], ['Pay Components', '/admin/master-data/common/pay-components']]
          .map(([l, to], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{l}</Link></span>)}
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
  const [f, setF] = useState({ date: todayIST(), hsn: '2523', nature: 'CONTRACTOR', constitution: 'PARTNERSHIP' });
  const [ask, setAsk] = useState(f);
  const q = useQuery({ queryKey: ['mdm', 'statutory', 'lookup', ask], queryFn: () => mdm.statutoryLookup(ask), retry: false });
  const d = q.data;
  return (
    <section className="ui-card" aria-labelledby="st-date" data-testid="st-lookup">
      <h2 id="st-date" className="ui-card-head">{t('statutory.onADate')}</h2>
      <div className="ui-card-body">
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); setAsk(f); }}>
          <Field label={t('statutory.dateOfTheDocument')} name="date"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="st-date" /></Field>
          <Field label={t('statutory.hsnSacCode')} name="hsn"><input inputMode="numeric" maxLength={8} value={f.hsn} onChange={(e) => setF({ ...f, hsn: e.target.value.replace(/\D/g, '') })} data-testid="st-hsn" /></Field>
          <Field label={t('statutory.natureOfPayment')} name="nature">
            <select value={f.nature} onChange={(e) => setF({ ...f, nature: e.target.value })} data-testid="st-nature">
              {(d?.natures ?? [{ code: 'CONTRACTOR', label: 'Payment to a contractor' }]).map((n) => <option key={n.code} value={n.code}>{n.label}</option>)}
            </select>
          </Field>
          <Field label={t('statutory.payee')} name="constitution">
            <select value={f.constitution} onChange={(e) => setF({ ...f, constitution: e.target.value })}>
              <option value="INDIVIDUAL">{t('statutory.individualOrHuf')}</option><option value="PARTNERSHIP">{t('statutory.companyFirmOrOthers')}</option>
            </select>
          </Field>
          <div className="actions"><button type="submit" className="btn btn-primary" data-testid="st-go">{t('statutory.show')}</button></div>
        </form>
        <QueryState query={q} what="the values on that date" />
        {d && (
          <dl className="kv-list" data-testid="st-result">
            <div><dt>{t('statutory.gst')}</dt><dd data-testid="st-gst">{d.gst ? <><strong>{d.gst.pct}%</strong> ({d.gst.rateCode}{t('statutory.forHsn', { hsn: d.gst.hsn ?? '' })}, {d.gst.description}{t('statutory.thisRateAppliesFrom')}{' '}{day(d.gst.hsnFrom)}{d.gst.hsnTo ? ` to ${day(d.gst.hsnTo)}` : ''}</> : t('statutory.thatHsnSacCode')}</dd></div>
            <div><dt>{t('statutory.tds')}</dt><dd data-testid="st-tds">{d.tds ? <><strong>{d.tds.pct}%</strong>{' '}{t('statutory.under', { legalRef: d.tds.legalRef ?? '' })}{d.tds.paymentCode ? `, payment code ${d.tds.paymentCode}` : ''}{t('statutory.thresholdAPaymentA', { v: d.tds.thresholdSingle.toLocaleString('en-IN'), v2: d.tds.thresholdAnnual.toLocaleString('en-IN'), certificate: d.tds.certificate ?? '', statement: d.tds.statement ?? '' })}</> : t('statutory.noSectionForThat')}</dd></div>
            {d.forms.map((x) => <div key={x.purpose}><dt>{x.label}</dt><dd>{x.formCode ? <>{t('statutory.form', { formCode: x.formCode ?? '' })}{x.replaces ? ` (replaces Form ${x.replaces})` : ''}, {x.legalRef}</> : '—'}</dd></div>)}
          </dl>
        )}
      </div>
    </section>
  );
}

/** FR-03: the statutory calendar. */
function Calendar() {
  const t = useT('mdm');
  const q = useQuery({ queryKey: ['mdm', 'statutory', 'calendar'], queryFn: () => mdm.statutoryCalendar({}), retry: false });
  return (
    <section className="ui-card" aria-labelledby="st-cal" data-testid="st-calendar">
      <h2 id="st-cal" className="ui-card-head">{t('statutory.statutoryCalendar')}</h2>
      <div className="ui-card-body">
        <p className="muted small">{t('statutory.returnsAndDepositsOf')}</p>
        <QueryState query={q} what="the calendar" />
        {q.data && (
          <div className="table-scroll">
            <table className="data-table">
              <caption className="sr-only">{t('statutory.statutoryDueDates')}</caption>
              <thead><tr><th scope="col">{t('statutory.obligation')}</th><th scope="col">{t('statutory.period')}</th><th scope="col">{t('statutory.form2')}</th><th scope="col">{t('statutory.due')}</th><th scope="col">{t('statutory.daysLeft')}</th><th scope="col">{t('statutory.rule')}</th></tr></thead>
              <tbody>
                {q.data.rows.map((r) => (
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
            {q.data.rows.length === 0 ? <p data-testid="st-report-empty">{t('statutory.noDocumentWaitingFor')}</p> : (
              <div className="table-scroll">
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
