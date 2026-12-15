import { EmptyState } from '../../platform/feedback/states.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { Banner } from '../../platform/feedback/Feedback.jsx';
import DashboardView from '../../platform/dashboard/DashboardView.jsx';
import { QueryState, errorInfo, navigateTo } from '../core/pages/ui.jsx';
import { openFile, useGate, useGates, useReviewCriterion, useSubmitGate } from './gatesApi.js';
import { useT, translate } from '../../platform/i18n/index.js';
import './hr-overviews.css';

// Part 07.14 (built in 166.6): the workforce dashboard (cards of the 166.5 framework) and the gates G1–G4: a list of the gates and an object page
// per gate with its criteria, their evidence, status, reviewer and date, the sign-off and the report.

const title = (t) => { if (typeof document !== 'undefined') document.title = `${t} - ERP`; };
const go = (to) => (e) => { e.preventDefault(); navigateTo(to); };
const STATUS_TONE = { OPEN: 'DRAFT', SUBMITTED: 'SUBMITTED', PASSED: 'APPROVED', RETURNED: 'RETURNED', MET: 'APPROVED', NOT_MET: 'REJECTED' };
// the server's own words (a reason is required, the gate is locked): there are no form fields here to highlight
const say = (e) => { const i = errorInfo(e); return `${e?.message ?? i.form}${i.correlationId ? translate('hr', 'gatePages.correlation', { id: i.correlationId }) : ''}`; };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).replace(/ /g, '-') : '—');

/** The workforce dashboard: the cards of the person's role on the overview framework (the site cards first, so a phone shows them first). */
export function WorkforcePage() {
  const t = useT('hr');
  useEffect(() => title(t('gatePages.workforceDashboard')), [t]);
  return (
    <div data-testid="workforce" className="hr-ov">
      <DashboardView code="ov-workforce" heading={t('gatePages.workforceDashboard')} intro={t('gatePages.workforceIntro')} />
    </div>
  );
}

/** The status of the address that narrows the gates ('' for all). */
export const gateStatusOf = (search) => { const v = new URLSearchParams(search).get('status') ?? ''; return ['OPEN', 'SUBMITTED', 'PASSED', 'RETURNED'].includes(v) ? v : ''; };
/** The totals of a set of gates: gates, passed, criteria met, not met, open and in all. */
export const gateTotals = (gates) => gates.reduce((t, g) => ({ gates: t.gates + 1, passed: t.passed + (g.status === 'PASSED' ? 1 : 0), met: t.met + g.counts.met, notMet: t.notMet + (g.counts.notMet ?? 0), open: t.open + (g.counts.open ?? 0), total: t.total + g.counts.total }), { gates: 0, passed: 0, met: 0, notMet: 0, open: 0, total: 0 });

/** The gates: each with its status and how many of its criteria are met.
 * P175: a status narrows the gates and is in the address (a reload, a link or Back from a gate keeps it); the totals of what is shown (gates, passed, criteria met of all, not met, open) are said with the
 * time the gates were read; a status no gate has is said with a way back to all gates; 44 px targets. */
export function GatesPage() {
  const t = useT('hr');
  useEffect(() => title(t('gatePages.programmeGates')), [t]);
  const q = useGates();
  const [status, setStatus0] = useState(() => gateStatusOf(globalThis.location?.search ?? ''));
  const setStatus = (v) => {
    setStatus0(v);
    const p = new URLSearchParams(window.location.search);
    if (v) p.set('status', v); else p.delete('status');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`);
  };
  useEffect(() => { const back = () => setStatus0(gateStatusOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const shown = (q.data ?? []).filter((g) => !status || g.status === status);
  const sum = gateTotals(shown);
  return (
    <section aria-labelledby="gates-h" data-testid="gates" className="gates-page">
      <PageHeader id="gates-h" title={t('gatePages.programmeGates')} subtitle={t('gatePages.gatesIntro')} />
      <QueryState query={q} what={t('gatePages.theGates')} />
      {q.data && (
        <>
          <div className="gates-filters" role="group" aria-label={t('gatePages.whichGates')}>
            {['', 'OPEN', 'SUBMITTED', 'RETURNED', 'PASSED'].map((k) => <button key={k} type="button" aria-pressed={status === k} className={`btn btn-small ${status === k ? 'btn-primary' : ''}`} onClick={() => setStatus(k)} data-testid={`gates-status-${k || 'all'}`}>{k ? t(`gatePages.status.${k}`) : t('gatePages.allGates')} ({(q.data ?? []).filter((g) => !k || g.status === k).length})</button>)}
          </div>
          <dl className="gates-totals" data-testid="gates-totals">
            <div><dt>{t('gatePages.totGates')}</dt><dd data-testid="gates-total-gates">{sum.gates}</dd></div>
            <div><dt>{t('gatePages.totPassed')}</dt><dd data-testid="gates-total-passed">{sum.passed}</dd></div>
            <div><dt>{t('gatePages.totMet')}</dt><dd data-testid="gates-total-met">{t('gatePages.nOfM', { n: sum.met, m: sum.total })}</dd></div>
            <div><dt>{t('gatePages.notMet')}</dt><dd data-testid="gates-total-notmet">{sum.notMet}</dd></div>
            <div><dt>{t('gatePages.open')}</dt><dd data-testid="gates-total-open">{sum.open}</dd></div>
          </dl>
          <p className="muted small" data-testid="gates-asof">{t('gatePages.readAt', { at: day(new Date(q.dataUpdatedAt).toISOString()), time: new Date(q.dataUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) })}</p>
          <p className="muted small" data-testid="gates-derived">{t('gatePages.theCriteriaAreDerived')}</p>
          {shown.length === 0 ? <div data-testid="gates-none"><EmptyState compact title={t('gatePages.noneWithStatus', { status: t(`gatePages.status.${status}`) })} action={<button type="button" className="btn" onClick={() => setStatus('')} data-testid="gates-clear"><Truncate text={t('gatePages.allGates')} /></button>} /></div> : (
            <ul className="gate-list">
              {shown.map((g) => (
                <li key={g.code} className="ui-card" data-testid={`gate-${g.code}`}>
                  <div className="ui-card-head"><h2><a href={`/admin/gate?code=${g.code}`} onClick={go(`/admin/gate?code=${g.code}`)}><Truncate text={`${g.code} ${g.name}`} lines={2} /></a></h2><StatusBadge status={STATUS_TONE[g.status]} label={t(`gatePages.status.${g.status}`)} /></div>
                  <div className="ui-card-body">
                    <p><strong>{g.counts.met}</strong>{' '}{t('gatePages.ofCriteriaMet', { total: g.counts.total ?? '' })}{g.counts.notMet ? `, ${t('gatePages.nNotMet', { n: g.counts.notMet })}` : ''}{g.counts.open ? `, ${t('gatePages.nOpen', { n: g.counts.open })}` : ''}.</p>
                    <progress max={g.counts.total} value={g.counts.met} aria-label={t('gatePages.progressLabel', { code: g.code, met: g.counts.met, total: g.counts.total })} />
                    {g.passedAt && <p className="muted small">{t('gatePages.passedOn')}{' '}{day(g.passedAt)}.</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** The criteria filter of a gate's address ('ALL' when none or not known). */
export const criteriaFilterOf = (search) => { const v = new URLSearchParams(search).get('criteria') ?? ''; return ['MET', 'NOT_MET', 'OPEN'].includes(v) ? v : 'ALL'; };
const CRITERION_WORD = { MET: 'gatePages.met', NOT_MET: 'gatePages.notMet', OPEN: 'gatePages.open' };

function Criterion({ c, canReview, review }) {
  const t = useT('hr');
  const [note, setNote] = useState(c.note ?? '');
  const [error, setError] = useState(null);
  const [opening, setOpening] = useState(null);
  const set = (status) => {
    setError(null);
    review.mutate({ criterion: c.code, status, note: note.trim() || undefined, version: c.version }, { onError: (e) => setError(say(e)) });
  };
  const open = async (e) => { setOpening(e.path); try { await openFile(e.href.replace(/^\/api\/v1/, '')); } catch (err) { setError(err.message); } finally { setOpening(null); } };
  return (
    <li className="gate-criterion" data-testid={`criterion-${c.code}`} data-status={c.status}>
      <div className="gate-criterion-head">
        <strong>{c.code}</strong> <StatusBadge status={STATUS_TONE[c.status]} label={t(CRITERION_WORD[c.status] ?? 'gatePages.open')} variant="outline" />
        <span className="gate-criterion-title">{c.title}</span>
      </div>
      <ul className="gate-evidence small" aria-label={t('gatePages.evidenceOf', { code: c.code })}>
        {c.evidence.map((e) => (
          <li key={e.path}>
            {e.resolves
              ? <button type="button" className="btn btn-small" onClick={() => open(e)} disabled={opening === e.path} aria-busy={opening === e.path} data-testid="evidence-open">{e.label}</button>
              : <span className="field-error">{e.label}{t('gatePages.missing', { path: e.path ?? '' })})</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">{c.reviewedBy ? t('gatePages.reviewedBy', { by: c.reviewedBy, on: day(c.reviewedAt) }) : t('gatePages.notReviewedYet')}{c.note ? `: ${c.note}` : ''}</p>
      {canReview && (
        <div className="gate-review">
          <label className="small">{t('gatePages.note')}<input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={c.status === 'NOT_MET' ? t('gatePages.whyItIsNot') : ''} /></label>
          <span className="gate-review-actions">
            <button type="button" className="btn btn-small btn-primary" disabled={review.isPending || c.status === 'MET'} onClick={() => set('MET')}><Truncate text={t('gatePages.met')} /></button>
            <button type="button" className="btn btn-small" disabled={review.isPending || c.status === 'NOT_MET'} onClick={() => set('NOT_MET')}><Truncate text={t('gatePages.notMet')} /></button>
            {c.status !== 'OPEN' && <button type="button" className="btn btn-small" disabled={review.isPending} onClick={() => set('OPEN')}><Truncate text={t('gatePages.backToOpen')} /></button>}
          </span>
        </div>
      )}
      {error && <p className="field-error small" role="alert">{error}</p>}
    </li>
  );
}

/** One gate: the header with its status and counts, sign-off and report, then its criteria with their evidence.
 * P176: the criteria filter (Met, Not met, Open) is in the address (`criteria=`, kept on reload, a link and Back); what is shown is said ("n of m criteria") with the time the gate was read; a filter no
 * criterion has is said with a way back to all criteria; the PDF report says it is being prepared and can be pressed again after a failure; every label in en, hi and te; 44 px targets. */
export function GatePage() {
  const t = useT('hr');
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  const code = (params.get('code') ?? '').toUpperCase();
  const q = useGate(/^G[1-8]$/.test(code) ? code : null);
  const review = useReviewCriterion(code);
  const submit = useSubmitGate(code);
  const [message, setMessage] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [filter, setFilter0] = useState(() => criteriaFilterOf(globalThis.location?.search ?? ''));
  const setFilter = (v) => {
    setFilter0(v);
    const p = new URLSearchParams(window.location.search);
    if (v === 'ALL') p.delete('criteria'); else p.set('criteria', v);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`);
  };
  useEffect(() => { const back = () => setFilter0(criteriaFilterOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  useEffect(() => title(q.data ? `${q.data.code} ${q.data.name}` : t('gatePages.gate')), [q.data, t]);
  const toGates = <a href="/admin/gates" onClick={go('/admin/gates')} data-testid="gate-back"><Truncate text={t('gatePages.programmeGates')} /></a>;
  if (!/^G[1-8]$/.test(code)) return <section aria-labelledby="gate-h" className="gate-page" data-testid="gate-none-chosen"><PageHeader id="gate-h" title={t('gatePages.gate')} subtitle={t('gatePages.openFromList')} meta={toGates} /></section>;
  if (!q.data) return <section aria-labelledby="gate-h" className="gate-page"><PageHeader id="gate-h" title={t('gatePages.gateCode', { code })} meta={toGates} /><QueryState query={q} what={t('gatePages.gateCode', { code })} /></section>;
  const g = q.data;
  const allMet = g.counts.met === g.counts.total;
  const send = () => { setMessage(null); submit.mutate({}, { onSuccess: () => setMessage({ tone: 'success', text: t('gatePages.sentForSignOff', { code: g.code }) }), onError: (e) => setMessage({ tone: 'error', text: say(e) }) }); };
  const report = async () => {
    setMessage(null); setPreparing(true);
    try { await openFile(`/hr/gates/${g.code}/report`, { save: `gate-${g.code}-report.pdf` }); } catch (e) { setMessage({ tone: 'error', text: t('gatePages.reportFailed', { why: e.message }) }); } finally { setPreparing(false); }
  };
  const shown = g.criteria.filter((c) => filter === 'ALL' || c.status === filter);
  const readAt = t('gatePages.readAt', { at: day(new Date(q.dataUpdatedAt).toISOString()), time: new Date(q.dataUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) });
  const toggle = (k) => () => setFilter(filter === k ? 'ALL' : k);
  return (
    <section aria-labelledby="gate-h" data-testid="gate" data-status={g.status} className="gate-page">
      <PageHeader
        id="gate-h" title={`${g.code} ${g.name}`} status={<StatusBadge status={STATUS_TONE[g.status]} label={t(`gatePages.status.${g.status}`)} variant="solid" />}
        meta={toGates}
        facts={[{ label: t('gatePages.totMet'), value: t('gatePages.nOfM', { n: g.counts.met, m: g.counts.total }), testid: 'gate-met' }, { label: t('gatePages.notMet'), value: String(g.counts.notMet), testid: 'gate-notmet' }, { label: t('gatePages.open'), value: String(g.counts.open), testid: 'gate-open' }, { label: t('gatePages.passedOn'), value: day(g.passedAt) }]}
        actions={<>
          {g.canExport && <button type="button" className="btn" onClick={report} disabled={preparing} aria-busy={preparing} data-testid="gate-report">{preparing ? t('gatePages.preparingReport') : t('gatePages.downloadTheReportPdf')}</button>}
          {g.canReview && <button type="button" className="btn btn-primary" onClick={send} disabled={!allMet || submit.isPending} title={allMet ? undefined : t('gatePages.everyCriterionMustBe')} data-testid="gate-submit">{t('gatePages.sendForSignOff')}</button>}
        </>}
      />
      {message && <Banner tone={message.tone} onClose={() => setMessage(null)} testId="gate-message">{message.text}</Banner>}
      {g.canReview && !allMet && <p className="muted small" data-testid="gate-blocked">{t('gatePages.theGateCanBe', { v: g.counts.total - g.counts.met })}</p>}
      <KpiRow label={t('gatePages.criteriaOf', { code: g.code })}>
        <KpiTile label={t('gatePages.met')} value={g.counts.met} tone="success" pressed={filter === 'MET'} onClick={toggle('MET')} testid="gate-filter-MET" />
        <KpiTile label={t('gatePages.notMet')} value={g.counts.notMet} tone={g.counts.notMet ? 'error' : 'neutral'} pressed={filter === 'NOT_MET'} onClick={toggle('NOT_MET')} testid="gate-filter-NOT_MET" />
        <KpiTile label={t('gatePages.open')} value={g.counts.open} tone={g.counts.open ? 'warning' : 'neutral'} pressed={filter === 'OPEN'} onClick={toggle('OPEN')} testid="gate-filter-OPEN" />
      </KpiRow>
      <p className="muted small" data-testid="gate-asof">{readAt} · {t('gatePages.showingNofM', { n: shown.length, m: g.criteria.length })}</p>
      {g.history.length > 0 && (
        <section aria-labelledby="gate-signoff" className="ui-card">
          <h2 id="gate-signoff" className="ui-card-head">{t('gatePages.signOff')}</h2>
          <ol className="ui-card-body gate-history small">{g.history.map((h, i) => <li key={i}>{day(h.at)} · {h.role ?? h.step ?? ''} · {h.by}: {h.event.toLowerCase().replace(/_/g, ' ')}{h.comment ? ` (${h.comment})` : ''}</li>)}</ol>
        </section>
      )}
      <h2>{t('gatePages.criteria')}{filter !== 'ALL' ? ` (${t(CRITERION_WORD[filter]).toLowerCase()})` : ''}</h2>
      {shown.length === 0
        ? <div data-testid="gate-criteria-none"><EmptyState compact title={t('gatePages.noCriterionIs', { code: g.code, status: t(CRITERION_WORD[filter]) })} action={<button type="button" className="btn" onClick={() => setFilter('ALL')} data-testid="gate-criteria-all"><Truncate text={t('gatePages.allCriteria')} /></button>} /></div>
        : <ul className="gate-criteria">{shown.map((c) => <Criterion key={c.code} c={c} canReview={g.canReview} review={review} />)}</ul>}
    </section>
  );
}
