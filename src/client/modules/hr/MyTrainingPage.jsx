import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { ess, trn } from './api.js';
import { CertForm } from './CertificationsPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import AsOf from './AsOf.jsx';
import { writeParam } from './hrAddress.js';

// My Training (HR, part 07.10, FR-01 and FR-05): for the employee, the sessions they are nominated to (with sign-in by the QR code of the session, which opens this page with the code in the address), the sessions they went to with
// their scores and a way to rate them, their certificates with their validity, and the certificates their post needs. A phone is enough; English or Hindi.
// P238: the sign-in code the QR opens stays in the address only until it is used (a reload does not sign in twice); the open form of one's own certificate is in the address (`add=1`); signing in,
// rating and saving show they are working and cannot be pressed twice; what is wrong with a certificate is said in a summary before it is sent; the page is dated in India time; 44 px; en, hi, te.
const CERT_TONE = { VALID: 'COMPLETED', EXPIRING: 'AT_RISK', EXPIRED: 'OVERDUE', UNVERIFIED: 'IN_REVIEW', REVOKED: 'REJECTED' };
export default function MyTrainingPage() {
  const t = useT('trn');
  const columns = useMemo(() => [
    { key: 'certName', label: t('cert.type') },
    { key: 'number', label: t('cert.number') },
    { key: 'validUntil', label: t('cert.until'), type: 'date' },
    { key: 'state', label: t('s.status'), ...statusOptions(CERT_TONE, code => t(`cstate.${code}`)) },
  ], [t]);
  usePageTitle(t('mine.title'));
  const qc = useQueryClient();
  const [token, setToken] = useState(new URLSearchParams(window.location.search).get('t') ?? '');
  const [error, setError] = useState(null); const [note, setNote] = useState(null); const [rate, setRate] = useState({}); const [busy, setBusy] = useState(null);
  const [adding, setAdding0] = useState(() => new URLSearchParams(window.location.search).get('add') === '1');
  const setAdding = (o) => { setAdding0(o); writeParam('add', o ? '1' : ''); };
  const q = useQuery({ queryKey: ['trn', 'mine'], queryFn: trn.mine, retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('mine.title')} permission="hr.training.own" />;
  const d = q.data;
  const run = async (key, fn, done) => { if (busy) return false; setBusy(key); setError(null); setNote(null); try { const r = await fn(); if (done) setNote(typeof done === 'function' ? done(r) : done); qc.invalidateQueries({ queryKey: ['trn'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { setBusy(null); } };
  const signIn = async () => { if (!token.trim()) return; if (await run('sign', () => trn.signIn(token.trim()), (r) => t('mine.signedIn', { course: r.course }))) { setToken(''); writeParam('t', ''); } };
  return (
    <section aria-labelledby="mt-title" data-testid="my-training" className="hr-cls hr-workspace">
      <PageHeader id="mt-title" title={t('mine.title')} />
      <form className="mdm-panel mdm-fields" aria-label={t('mine.signIn')} onSubmit={(e) => { e.preventDefault(); signIn(); }} data-testid="mt-signin">
        <Field label={t('mine.code')} name="token" error={error} hint={t('mine.codeHint')}><input value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" data-testid="mt-token" /></Field>
        <ActionBar><button type="submit" className="btn btn-primary" disabled={!token.trim() || Boolean(busy)} aria-busy={busy === 'sign'} data-testid="mt-signin-go"><Truncate text={busy === 'sign' ? t('ses.working') : t('mine.signIn')} /></button></ActionBar>
      </form>
      {error?.form && <p className="field-error" role="alert" data-testid="mt-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="mt-note">{note}</p>}
      {q.isPending ? <Skeleton label={t('mine.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <AsOf query={q} t={t} testid="mt-asof" />
          <h2><Truncate text={t('mine.upcoming')} lines={2} /></h2>
          {d.upcoming.length === 0 ? <div data-testid="mt-none-upcoming"><EmptyState compact title={t('mine.noUpcoming')} /></div> : <ul className="mdm-list" data-testid="mt-upcoming">{d.upcoming.map((a) => <li key={a.id} data-testid="mt-up-row"><strong><Truncate text={a.course} /></strong> · {a.startAt.replace('T', ' ')} · {a.venue ?? ''} <StatusBadge status={a.attendance === 'ATTENDED' ? 'COMPLETED' : 'IN_REVIEW'} label={t(`att.${a.attendance}`)} /></li>)}</ul>}
          <h2><Truncate text={t('mine.history')} lines={2} /></h2>
          {d.history.length === 0 ? <p className="muted">{t('mine.noHistory')}</p> : (
            <ul className="mdm-list" data-testid="mt-history">{d.history.map((a) => (
              <li key={a.id} data-testid="mt-hist-row"><strong><Truncate text={a.course} /></strong> · {a.startAt.slice(0, 10)} · <StatusBadge status={a.attendance === 'ATTENDED' ? 'COMPLETED' : 'OVERDUE'} label={t(`att.${a.attendance}`)} />{a.score != null ? ` · ${t('ses.score')} ${a.score}` : ''}{a.passed != null ? ` · ${a.passed ? t('ses.passed') : t('ses.failed')}` : ''}
                {a.canRate && (
                  <span className="trn-rate"> <label className="check">{t('mine.rate')} <select value={rate[a.id] ?? ''} onChange={(e) => setRate({ ...rate, [a.id]: e.target.value })} data-testid="mt-rating"><option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>{' '}
                    <button type="button" className="btn btn-small" disabled={!rate[a.id] || Boolean(busy)} aria-busy={busy === `rate${a.id}`} onClick={() => run(`rate${a.id}`, () => trn.feedback(a.sessionId, { rating: Number(rate[a.id]) }), t('mine.thanks'))} data-testid="mt-rate-go"><Truncate text={t('act.send')} /></button></span>)}
              </li>))}</ul>
          )}
          <h2><Truncate text={t('mine.certs')} lines={2} /></h2>
          {d.required.length > 0 && <p className="muted small">{t('mine.required')}: {d.required.join(', ')}</p>}
          {d.certificates.length === 0 ? <EmptyState title={t('mine.noCerts')} message={t('mine.noCertsHint')} /> : (
            <PlainTable title={t('mine.certs')} rows={d.certificates} testId="mt-certs" columns={columns}>
              {(c) => <tr key={c.id} data-testid="mt-cert-row" data-state={c.state}><th scope="row" data-label={t('cert.type')}><Truncate text={c.certName} /></th><td data-label={t('cert.number')}>{c.number ?? '—'}</td><td data-label={t('cert.until')}>{c.validUntil ?? '—'}</td><td data-label={t('s.status')}><StatusBadge status={CERT_TONE[c.state]} label={t(`cstate.${c.state}`)} /></td></tr>}
            </PlainTable>
          )}
          <div className="actions-row"><button type="button" className="btn" onClick={() => setAdding(true)} data-testid="mt-add-cert"><Truncate text={t('cert.recordMine')} /></button></div>
          {adding && <OwnCert close={() => setAdding(false)} done={(m) => { setNote(m); qc.invalidateQueries({ queryKey: ['trn'] }); }} />}
        </>
      )}
      <p className="small hr-links"><Link to="/my-hr"><Truncate text={t('mine.home')} /></Link></p>
    </section>
  );
}

function OwnCert({ close, done }) {
  const me = useQuery({ queryKey: ['ess', 'home'], queryFn: ess.home, retry: false });
  if (me.isError) return <ErrorState error={me.error} onRetry={me.refetch} />;
  if (!me.data) return <Skeleton rows={3} />;
  return <CertForm close={close} done={done} own={me.data.employee.id} />;
}
