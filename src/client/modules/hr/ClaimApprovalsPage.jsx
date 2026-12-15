import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { exp } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Claim Approvals (HR, part 07.12, the worklist): what waits for the person's decision (claims, advances, travel requests), with the policy flags of each claim and the reasons the claimant gave, so that the approver sees the deviations; approve, return
// or reject one or many. For the accounts manager also: the approved claims to pass for payment, the passed ones to mark paid, and the approved advances to record as paid out.
// P251: the kind shown (`kind=`) is in the address (kept on reload and Back) with the count of each kind; what is picked is said and can be picked all at once; approving asks first; returning and
// rejecting ask their reason on the page, recording a payment its reference (not a browser prompt); a decision that failed for some records names them and keeps them picked; one action at a time;
// "Read on …" (India time) with Refresh; the links only to pages the person may open.
const inr = (n) => (n == null ? '—' : `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const KINDS = ['claim', 'advance', 'travel'];
/** The kind of record the address asks to show, or every kind (''). */
export const approvalKindOf = (search) => { const k = new URLSearchParams(search).get('kind') ?? ''; return KINDS.includes(k) ? k : ''; };
export default function ClaimApprovalsPage() {
  const t = useT('exp');
  usePageTitle(t('appr.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const q = useQuery({ queryKey: ['exp', 'approvals'], queryFn: exp.approvals, retry: false });
  const [kind, setKind0] = useState(() => approvalKindOf(window.location.search));
  useEffect(() => { const back = () => setKind0(approvalKindOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const [picked, setPicked] = useState([]); const [note, setNote] = useState(null); const [error, setError] = useState(null);
  const [mode, setMode] = useState(null); // { kind: 'RETURN' | 'REJECT' } | { pay: claim } | { disburse: advance }
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  if (q.error?.status === 403) return <NoPermission what={t('appr.title')} permission="hr.claim.approve" />;
  const d = q.data;
  const setKind = (k) => { setKind0(k); writeParam('kind', k); setPicked([]); setError(null); };
  /** One action at a time; its result said above the list. Resolves true when the server took it. */
  const run = async (key, fn, done) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setError(null); setNote(null);
    try { const out = await fn(); setNote(typeof done === 'function' ? done(out) : done); qc.invalidateQueries({ queryKey: ['exp'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const items = d ? (kind ? d.items.filter((x) => x.kind === kind) : d.items) : [];
  const shownIds = items.map((x) => x.taskId);
  const chosen = picked.filter((x) => shownIds.includes(x));
  const docOf = (taskId) => d.items.find((x) => x.taskId === taskId)?.docNo ?? `#${taskId}`;
  /** Decides the records picked; those the server refused stay picked and are named. */
  const decide = async (decision, comment) => run(decision, async () => {
    const r = await exp.bulk({ taskIds: chosen, decision, comment: comment || undefined });
    const failed = (r.results ?? []).filter((x) => !x.ok);
    if (failed.length) { setPicked(failed.map((x) => x.taskId).filter(Boolean)); throw Object.assign(new Error(t('appr.someFailed', { n: failed.length, of: chosen.length, list: failed.map((x) => `${docOf(x.taskId)}: ${x.error}`).join('; ') })), { status: 422 }); }
    setPicked([]);
    return r;
  }, t('appr.done', { n: chosen.length }));
  const approve = () => { if (chosen.length && window.confirm(t('appr.approveAsk', { n: chosen.length, list: chosen.map(docOf).join(', ') }))) decide('APPROVE'); };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const all = chosen.length > 0 && chosen.length === shownIds.length;
  const pass = (c) => { if (window.confirm(t('claim.passAsk', { no: c.docNo, amount: inr(c.netPayable) }))) run(`pass-${c.id}`, () => exp.claimAct(c.id, 'pass'), t('claim.passed')); };
  const count = (k) => (d ? d.items.filter((x) => !k || x.kind === k).length : 0);
  const links = [['hr.expense.report', '/expenses/analysis', t('ana.title')], ['hr.expense.configure', '/expenses/policies', t('pol.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="ca-title" data-testid="approvals" className="hr-cls hr-workspace">
      <PageHeader id="ca-title" title={t('appr.title')} />
      {error?.form && !mode && <p className="field-error" role="alert" data-testid="ca-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="ca-note">{note}</p>}
      {q.isPending ? <Skeleton label={t('appr.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <AsOf query={q} t={t} testid="ca-asof" />
          <h2><Truncate text={t('appr.waiting')} lines={2} /></h2>
          <div className="actions-row no-print" role="group" aria-label={t('appr.showKind')} data-testid="ca-kinds">
            {['', ...KINDS].map((k) => <button key={k || 'all'} type="button" className="btn btn-small" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`ca-kind-${k || 'all'}`}><Truncate text={k ? t(`appr.kind.${k}`) : t('appr.all')} /> ({count(k)})</button>)}
          </div>
          {items.length === 0 ? <EmptyState title={t('appr.none')} message={t('appr.noneHint')} /> : (
            <>
              <p className="muted small" role="status" data-testid="ca-picked">{t('appr.pickedN', { n: chosen.length, of: items.length })}</p>
              <div className="table-wrap" tabIndex={0} role="region" aria-label={t('appr.waiting')}>
                <table className="grid" data-testid="ca-table"><thead><tr><th><input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : shownIds)} aria-label={t('appr.pickAll')} data-testid="ca-pick-all" /></th><th>{t('appr.record')}</th><th>{t('appr.employee')}</th><th>{t('claim.amount')}</th><th>{t('claim.flag')}</th></tr></thead>
                  <tbody>{items.map((x) => (
                    <tr key={x.taskId} data-testid="ca-row" data-kind={x.kind} data-flags={x.flags.length} data-doc={x.docNo}>
                      <td data-label={t('appr.pick')}><input type="checkbox" checked={picked.includes(x.taskId)} onChange={() => toggle(x.taskId)} aria-label={`${t('appr.pick')} ${x.docNo}`} data-testid="ca-pick" /></td>
                      <th scope="row" data-label={t('appr.record')}><Link to={`/expenses/${x.kind}?id=${x.docId}`}>{x.docNo}</Link> <span className="muted small">{t(`appr.kind.${x.kind}`)} · {x.title}</span></th>
                      <td data-label={t('appr.employee')}><Truncate text={x.employee} /> <span className="muted small">{x.employeeCode}</span></td>
                      <td data-label={t('claim.amount')}>{inr(x.amount)}{x.kind === 'claim' ? <span className="muted small"> · {t('claim.net')} {inr(x.netPayable)}</span> : null}</td>
                      <td data-label={t('claim.flag')}>{x.flags.length === 0 ? '—' : <ul className="mdm-list">{x.flags.map((f) => <li key={f.lineNo}><StatusBadge status="AT_RISK" label={t(`flag.${f.flag}`)} /> {t('claim.line', { n: f.lineNo })}: {f.text}{f.justification ? ` — ${f.justification}` : ''}</li>)}</ul>}</td>
                    </tr>))}</tbody></table>
              </div>
              {mode?.kind && (
                <ReasonPanel title={`${t(mode.kind === 'RETURN' ? 'appr.return' : 'appr.reject')}: ${chosen.map(docOf).join(', ')}`} label={t('appr.why')} short={t('appr.reasonFirst')} go={t(mode.kind === 'RETURN' ? 'appr.return' : 'appr.reject')} working={t('claim.working')} close={t('act.close')}
                  busy={Boolean(busy)} error={error?.form} onSend={(why) => decide(mode.kind, why)} onClose={() => { setMode(null); setError(null); }} testid="ca-reason" />
              )}
              <div className="actions-row no-print" data-testid="ca-bulk">
                <button type="button" className="btn btn-primary" disabled={chosen.length === 0 || Boolean(busy)} aria-busy={busy === 'APPROVE'} onClick={approve} data-testid="ca-approve"><Truncate text={busy === 'APPROVE' ? t('claim.working') : t('appr.approve')} /></button>
                <button type="button" className="btn" disabled={chosen.length === 0 || Boolean(busy)} onClick={() => { setError(null); setMode({ kind: 'RETURN' }); }} data-testid="ca-return"><Truncate text={t('appr.return')} /></button>
                <button type="button" className="btn" disabled={chosen.length === 0 || Boolean(busy)} onClick={() => { setError(null); setMode({ kind: 'REJECT' }); }} data-testid="ca-reject"><Truncate text={t('appr.reject')} /></button>
              </div>
            </>
          )}
          {(mode?.pay || mode?.disburse) && (
            <ReasonPanel title={`${t(mode.pay ? 'claim.markPaid' : 'adv.markPaid')}: ${(mode.pay ?? mode.disburse).docNo}`} label={t('claim.payRef')} min={2} multiline={false} short={t('claim.refShort')} go={t(mode.pay ? 'claim.markPaid' : 'adv.markPaid')} working={t('claim.working')} close={t('act.close')}
              busy={Boolean(busy)} error={error?.form} testid="ca-pay"
              onSend={(ref) => (mode.pay ? run(`paid-${mode.pay.id}`, () => exp.claimAct(mode.pay.id, 'paid', { reference: ref }), t('claim.paidNote')) : run(`disburse-${mode.disburse.id}`, () => exp.advanceAct(mode.disburse.id, 'disburse', { reference: ref }), t('adv.paidNote')))}
              onClose={() => { setMode(null); setError(null); }} />
          )}
          {d.toPass.length > 0 && <><h2><Truncate text={t('appr.toPass')} lines={2} /></h2><ul className="mdm-list" data-testid="ca-topass">{d.toPass.map((c) => <li key={c.id} data-testid="ca-pass-row"><Link to={`/expenses/claim?id=${c.id}`}>{c.docNo}</Link> · {c.employee} · {t('claim.net')} {inr(c.netPayable)} <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy)} aria-busy={busy === `pass-${c.id}`} onClick={() => pass(c)} data-testid="ca-pass"><Truncate text={busy === `pass-${c.id}` ? t('claim.working') : t('claim.pass')} /></button></li>)}</ul></>}
          {d.toPay.length > 0 && <><h2><Truncate text={t('appr.toPay')} lines={2} /></h2><ul className="mdm-list" data-testid="ca-topay">{d.toPay.map((c) => <li key={c.id} data-testid="ca-pay-row"><Link to={`/expenses/claim?id=${c.id}`}>{c.docNo}</Link> · {c.employee} · {inr(c.netPayable)} <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => { setError(null); setMode({ pay: c }); }} data-testid="ca-paid"><Truncate text={t('claim.markPaid')} /></button></li>)}</ul></>}
          {d.toDisburse.length > 0 && <><h2><Truncate text={t('appr.toDisburse')} lines={2} /></h2><ul className="mdm-list" data-testid="ca-todisburse">{d.toDisburse.map((a) => <li key={a.id}><Link to={`/expenses/advance?id=${a.id}`}>{a.docNo}</Link> · {a.employee} · {t(`atype.${a.type}`)} {inr(a.amount)} <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => { setError(null); setMode({ disburse: a }); }} data-testid="ca-disburse"><Truncate text={t('adv.markPaid')} /></button></li>)}</ul></>}
        </>
      )}
      <p className="small hr-links" data-testid="ca-links"><Link to="/expenses"><Truncate text={t('my.title')} /></Link>{links.map(([p, to, label]) => <span key={p}> · <Link to={to}><Truncate text={label} /></Link></span>)}</p>
    </section>
  );
}
