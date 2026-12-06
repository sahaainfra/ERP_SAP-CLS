import { useEffect, useState } from 'react';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { Banner } from '../../platform/feedback/Feedback.jsx';
import DashboardView from '../../platform/dashboard/DashboardView.jsx';
import { QueryState, errorInfo, navigateTo } from '../core/pages/ui.jsx';
import { openFile, useGate, useGates, useReviewCriterion, useSubmitGate } from './gatesApi.js';
import { useT } from '../../platform/i18n/index.js';
import './hr-overviews.css';

// Part 07.14 (built in 166.6): the workforce dashboard (cards of the 166.5 framework) and the gates G1–G4: a list of the gates and an object page
// per gate with its criteria, their evidence, status, reviewer and date, the sign-off and the report.

const title = (t) => { if (typeof document !== 'undefined') document.title = `${t} - ERP`; };
const go = (to) => (e) => { e.preventDefault(); navigateTo(to); };
const STATUS_WORD = { OPEN: 'Open', SUBMITTED: 'With the reviewers', PASSED: 'Passed', RETURNED: 'Returned', MET: 'Met', NOT_MET: 'Not met' };
const STATUS_TONE = { OPEN: 'DRAFT', SUBMITTED: 'SUBMITTED', PASSED: 'APPROVED', RETURNED: 'RETURNED', MET: 'APPROVED', NOT_MET: 'REJECTED' };
const badge = (s, variant) => <StatusBadge status={STATUS_TONE[s]} label={STATUS_WORD[s]} variant={variant} />;
// the server's own words (a reason is required, the gate is locked): there are no form fields here to highlight
const say = (e) => { const i = errorInfo(e); return `${e?.message ?? i.form}${i.correlationId ? ` (Correlation ID ${i.correlationId})` : ''}`; };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).replace(/ /g, '-') : '—');

/** The workforce dashboard: the cards of the person's role on the overview framework (the site cards first, so a phone shows them first). */
export function WorkforcePage() {
  useEffect(() => title('Workforce Dashboard'), []);
  const t = useT('hr');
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
          {shown.length === 0 ? <div data-testid="gates-none"><p>{t('gatePages.noneWithStatus', { status: t(`gatePages.status.${status}`) })}</p><button type="button" className="btn" onClick={() => setStatus('')} data-testid="gates-clear">{t('gatePages.allGates')}</button></div> : (
            <ul className="gate-list">
              {shown.map((g) => (
                <li key={g.code} className="ui-card" data-testid={`gate-${g.code}`}>
                  <div className="ui-card-head"><h2><a href={`/admin/gate?code=${g.code}`} onClick={go(`/admin/gate?code=${g.code}`)}>{g.code} {g.name}</a></h2>{badge(g.status)}</div>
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
        <strong>{c.code}</strong> {badge(c.status, 'outline')}
        <span className="gate-criterion-title">{c.title}</span>
      </div>
      <ul className="gate-evidence small" aria-label={`Evidence of ${c.code}`}>
        {c.evidence.map((e) => (
          <li key={e.path}>
            {e.resolves
              ? <button type="button" className="btn btn-small" onClick={() => open(e)} disabled={opening === e.path} data-testid="evidence-open">{e.label}</button>
              : <span className="field-error">{e.label}{t('gatePages.missing', { path: e.path ?? '' })})</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">{c.reviewedBy ? `Reviewed by ${c.reviewedBy} on ${day(c.reviewedAt)}` : t('gatePages.notReviewedYet')}{c.note ? `: ${c.note}` : ''}</p>
      {canReview && (
        <div className="gate-review">
          <label className="small">{t('gatePages.note')}<input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={c.status === 'NOT_MET' ? t('gatePages.whyItIsNot') : ''} /></label>
          <span className="gate-review-actions">
            <button type="button" className="btn btn-small btn-primary" disabled={review.isPending || c.status === 'MET'} onClick={() => set('MET')}>{t('gatePages.met')}</button>
            <button type="button" className="btn btn-small" disabled={review.isPending || c.status === 'NOT_MET'} onClick={() => set('NOT_MET')}>{t('gatePages.notMet')}</button>
            {c.status !== 'OPEN' && <button type="button" className="btn btn-small" disabled={review.isPending} onClick={() => set('OPEN')}>{t('gatePages.backToOpen')}</button>}
          </span>
        </div>
      )}
      {error && <p className="field-error small" role="alert">{error}</p>}
    </li>
  );
}

/** One gate: the header with its status and counts, sign-off and report, then its criteria with their evidence. */
export function GatePage() {
  const t = useT('hr');
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  const code = (params.get('code') ?? '').toUpperCase();
  const q = useGate(/^G[1-8]$/.test(code) ? code : null);
  const review = useReviewCriterion(code);
  const submit = useSubmitGate(code);
  const [message, setMessage] = useState(null);
  const [filter, setFilter] = useState('ALL');
  useEffect(() => title(q.data ? `${q.data.code} ${q.data.name}` : 'Gate'), [q.data]);
  if (!/^G[1-8]$/.test(code)) return <section aria-labelledby="gate-h"><PageHeader id="gate-h" title={t('gatePages.gate')} subtitle="Open a gate from the list of programme gates." meta={<a href="/admin/gates" onClick={go('/admin/gates')}>{t('gatePages.programmeGates')}</a>} /></section>;
  if (!q.data) return <section aria-labelledby="gate-h"><PageHeader id="gate-h" title={`Gate ${code}`} /><QueryState query={q} what={`gate ${code}`} /></section>;
  const g = q.data;
  const allMet = g.counts.met === g.counts.total;
  const send = () => { setMessage(null); submit.mutate({}, { onSuccess: () => setMessage({ tone: 'success', text: `${g.code} is with the technical lead and then the director for sign-off.` }), onError: (e) => setMessage({ tone: 'error', text: say(e) }) }); };
  const report = async () => { setMessage(null); try { await openFile(`/hr/gates/${g.code}/report`, { save: `gate-${g.code}-report.pdf` }); } catch (e) { setMessage({ tone: 'error', text: e.message }); } };
  const shown = g.criteria.filter((c) => filter === 'ALL' || c.status === filter);
  return (
    <section aria-labelledby="gate-h" data-testid="gate" data-status={g.status}>
      <PageHeader
        id="gate-h" title={`${g.code} ${g.name}`} status={badge(g.status, 'solid')}
        meta={<a href="/admin/gates" onClick={go('/admin/gates')}>{t('gatePages.programmeGates')}</a>}
        facts={[{ label: 'Criteria met', value: `${g.counts.met} of ${g.counts.total}`, testid: 'gate-met' }, { label: 'Not met', value: String(g.counts.notMet) }, { label: 'Open', value: String(g.counts.open) }, { label: 'Passed on', value: day(g.passedAt) }]}
        actions={<>
          {g.canExport && <button type="button" className="btn" onClick={report} data-testid="gate-report">{t('gatePages.downloadTheReportPdf')}</button>}
          {g.canReview && <button type="button" className="btn btn-primary" onClick={send} disabled={!allMet || submit.isPending} title={allMet ? undefined : t('gatePages.everyCriterionMustBe')} data-testid="gate-submit">{t('gatePages.sendForSignOff')}</button>}
        </>}
      />
      {message && <Banner tone={message.tone} onClose={() => setMessage(null)} testId="gate-message">{message.text}</Banner>}
      {g.canReview && !allMet && <p className="muted small" data-testid="gate-blocked">{t('gatePages.theGateCanBe', { v: g.counts.total - g.counts.met })}</p>}
      <KpiRow label={`${g.code} criteria`}>
        <KpiTile label={t('gatePages.met')} value={g.counts.met} tone="success" pressed={filter === 'MET'} onClick={() => setFilter(filter === 'MET' ? 'ALL' : 'MET')} />
        <KpiTile label={t('gatePages.notMet')} value={g.counts.notMet} tone={g.counts.notMet ? 'error' : 'neutral'} pressed={filter === 'NOT_MET'} onClick={() => setFilter(filter === 'NOT_MET' ? 'ALL' : 'NOT_MET')} />
        <KpiTile label={t('gatePages.open')} value={g.counts.open} tone={g.counts.open ? 'warning' : 'neutral'} pressed={filter === 'OPEN'} onClick={() => setFilter(filter === 'OPEN' ? 'ALL' : 'OPEN')} />
      </KpiRow>
      {g.history.length > 0 && (
        <section aria-labelledby="gate-signoff" className="ui-card">
          <h2 id="gate-signoff" className="ui-card-head">{t('gatePages.signOff')}</h2>
          <ol className="ui-card-body gate-history small">{g.history.map((h, i) => <li key={i}>{day(h.at)} · {h.role ?? h.step ?? ''} · {h.by}: {h.event.toLowerCase().replace(/_/g, ' ')}{h.comment ? ` (${h.comment})` : ''}</li>)}</ol>
        </section>
      )}
      <h2>{t('gatePages.criteria')}{filter !== 'ALL' ? ` (${STATUS_WORD[filter].toLowerCase()})` : ''}</h2>
      <ul className="gate-criteria">{shown.map((c) => <Criterion key={c.code} c={c} canReview={g.canReview} review={review} />)}</ul>
    </section>
  );
}
