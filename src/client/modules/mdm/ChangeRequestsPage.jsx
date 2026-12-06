import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, FormDialog, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CHANGE, REQUEST_STATUS, mdm } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Master Change Requests (Administration, part 06.01, FR-05): a worklist of the changes of governed masters. "Mine" are the requests I made (withdraw one that waits, correct and send again one that was returned);
// "To review" are the requests of the masters I am steward of, oldest first, coloured by how long they have waited; "All" is for the people who govern master data. A request shows what changes, field by field (sensitive
// values masked unless I may see them), its justification, the date it applies from and the possible duplicates found when it was made. The decision itself is taken in the approval inbox.
const sp = () => new URLSearchParams(window.location.search);
export default function ChangeRequestsPage() {
  const t = useT('mdm');
  usePageTitle(t('changeRequests.masterChangeRequests'));
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({ view: sp().get('view') ?? 'mine', status: sp().get('status') ?? '', type: sp().get('type') ?? '' }));
  const [openId, setOpenId] = useState(() => Number(sp().get('open')) || null);
  const q = useQuery({ queryKey: ['mdm', 'requests', f], queryFn: () => mdm.requests(f), retry: false });
  const one = useQuery({ queryKey: ['mdm', 'request', openId], queryFn: () => mdm.request(openId), enabled: Boolean(openId), retry: false });
  const [error, setError] = useState(null);
  const [fix, setFix] = useState('');
  const dialog = useRef(null);
  const withdrawing = useRef(null);
  const [withdrawError, setWithdrawError] = useState(null);
  const [busy, setBusy] = useState(false);
  const selectRequest = (id) => { setOpenId(id); setFix(''); setError(null); };
  if (q.error?.status === 403) return <NoPermission what="these change requests" permission={f.view === 'all' ? 'mdm.governance.view' : 'mdm.record.view'} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('changeRequests.loadingTheChangeRequests')} rows={4} />;
  const set = (p) => { selectRequest(null); setF((cur) => ({ ...cur, ...p })); };
  const refresh = () => qc.invalidateQueries({ queryKey: ['mdm'] });
  const withdraw = (r) => {
    withdrawing.current = r.id;
    setWithdrawError(null);
    dialog.current.showModal();
  };
  const confirmWithdrawal = async (data) => {
    if (busy) return;
    const reason = String(data.get('reason')).trim();
    if (reason.length < 5) { setWithdrawError({ form: t('changeRequests.reasonLength') }); return; }
    setBusy(true);
    setWithdrawError(null);
    try {
      await mdm.cancel(withdrawing.current, reason);
      dialog.current?.close();
      await refresh();
    } catch (e) { setWithdrawError(errorInfo(e)); }
    finally { setBusy(false); }
  };
  const tooShort = fix.trim().length > 0 && fix.trim().length < 10;
  const resend = async (r) => {
    if (busy || tooShort) return;
    setBusy(true);
    setError(null);
    try { await mdm.resubmit(r.id, fix.trim() ? { justification: fix.trim() } : {}); setFix(''); await refresh(); }
    catch (e) { setError(errorInfo(e)); }
    finally { setBusy(false); }
  };
  const d = q.data;
  const c = one.data;
  const total = Object.values(d.counts).reduce((sum, count) => sum + count, 0);
  return (
    <section aria-labelledby="mcr-title" data-testid="mdm-requests">
      <PageHeader id="mcr-title" title={t('changeRequests.masterChangeRequests')} />
      <div className="seg" role="tablist" aria-label={t('changeRequests.whichRequests')}>{[['mine', 'My requests'], ['review', 'To review'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" role="tab" disabled={busy} aria-selected={f.view === k} className={`btn btn-small ${f.view === k ? 'btn-primary' : ''}`} onClick={() => set({ view: k })} data-testid={`mcr-view-${k}`}>{l}</button>)}</div>
      <form className="srch-form" aria-label={t('changeRequests.filterTheRequests')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('changeRequests.status')} name="status" error={null}><select disabled={busy} value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="mcr-status"><option value="">{t('changeRequests.all')}</option><option value="WAITING">{t('changeRequests.waitingGroup')}</option>{Object.entries(REQUEST_STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      </form>
      <div className="cc-tiles" role="group" aria-label={t('changeRequests.totals')}>{Object.entries(REQUEST_STATUS).filter(([k]) => d.counts[k]).map(([k, [, l]]) => <div key={k} className="cc-tile"><span className="cc-value num" data-testid={`mcr-count-${k}`}>{d.counts[k]}</span><span className="cc-label">{l}</span></div>)}</div>
      {total > d.rows.length && <p role="status">{t('changeRequests.showing', { count: d.rows.length, total })}</p>}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {d.rows.length === 0 ? <EmptyState title={t('changeRequests.noRequest')} message={f.view === 'review' ? t('changeRequests.nothingWaitsForYou') : t('changeRequests.requestsAppearHereWhen')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('changeRequests.changeRequests')}><table className="grid"><thead><tr><th>{t('changeRequests.request')}</th><th>{t('changeRequests.record')}</th><th>{t('changeRequests.change')}</th><th>{t('changeRequests.justification')}</th><th>{t('changeRequests.from')}</th><th>{t('changeRequests.by')}</th><th>{t('changeRequests.status')}</th><th>{t('changeRequests.waiting')}</th><th><span className="sr-only">{t('changeRequests.actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.id} className={['PENDING', 'RETURNED'].includes(r.status) ? (r.ageHours >= 96 ? 'is-overdue' : r.ageHours >= 48 ? 'is-soon' : '') : ''} data-testid="mcr-row">
              <th scope="row" data-label="Request"><a href={`?open=${r.id}`} onClick={(e) => { e.preventDefault(); if (!busy) selectRequest(r.id); }}>#{r.id}</a><div className="muted small">{r.masterLabel}</div></th>
              <td data-label="Record">{r.record ? `${r.record.code} ${r.record.name}` : '—'}{r.target && <div className="muted small">{t('changeRequests.into', { code: r.target.code ?? '' })} {r.target.name}</div>}</td>
              <td data-label="Change">{CHANGE[r.changeType]}{r.sensitive && <span className="muted small">{' '}{t('changeRequests.sensitive')}</span>}</td>
              <td data-label="Justification">{r.justification}</td>
              <td data-label="From">{r.effectiveFrom ? formatDate(r.effectiveFrom) : '—'}</td>
              <td data-label="By">{r.requestedBy.name}</td>
              <td data-label="Status"><StatusBadge status={REQUEST_STATUS[r.status][0]} label={REQUEST_STATUS[r.status][1]} /></td>
              <td data-label="Waiting">{['PENDING', 'RETURNED'].includes(r.status) ? `${Math.floor(r.ageHours / 24)} d ${r.ageHours % 24} h` : formatDate(r.decidedAt ?? r.createdAt)}</td>
              <td>{r.mine && r.status === 'PENDING' && <button type="button" className="btn btn-small" disabled={busy} onClick={() => withdraw(r)} data-testid="mcr-withdraw">{t('changeRequests.withdraw')}</button>}{r.canReview && r.status === 'PENDING' && !r.mine && r.instanceId && <button type="button" className="btn btn-small btn-primary" onClick={() => navigateTo('/approvals')} data-testid="mcr-decide">{t('changeRequests.decide')}</button>}</td>
            </tr>))}</tbody></table></div>
      )}
      {openId && (
        <aside className="mdm-panel" aria-labelledby="mcr-one" data-testid="mcr-detail">
          {one.isPending ? <Skeleton label={t('changeRequests.loadingTheRequest')} rows={3} /> : one.isError ? <ErrorState error={one.error} onRetry={one.refetch} /> : <>
            <div className="page-head"><h2 id="mcr-one">{t('changeRequests.request2', { id: c.id ?? '' })}: {CHANGE[c.changeType]}</h2><StatusBadge status={REQUEST_STATUS[c.status][0]} label={REQUEST_STATUS[c.status][1]} /><button type="button" className="btn btn-small" disabled={busy} onClick={() => selectRequest(null)}>{t('changeRequests.close')}</button></div>
            <dl className="kv-list"><div className="kv"><dt>{t('changeRequests.record')}</dt><dd>{c.record ? <Link to={`/admin/master-data/records?type=${c.masterType}&id=${c.recordId}`}>{c.record.code} {c.record.name}</Link> : '—'}</dd></div>
              <div className="kv"><dt>{t('changeRequests.justification')}</dt><dd>{c.justification}</dd></div><div className="kv"><dt>{t('changeRequests.appliesFrom')}</dt><dd>{c.effectiveFrom ? formatDate(c.effectiveFrom) : '—'}</dd></div>
              <div className="kv"><dt>{t('changeRequests.askedBy')}</dt><dd>{c.requestedBy.name} · {formatDateTime(c.createdAt)}</dd></div>{c.decidedBy && <div className="kv"><dt>{t('changeRequests.decidedBy')}</dt><dd>{c.decidedBy} · {formatDateTime(c.decidedAt)}</dd></div>}</dl>
            {c.fields.length > 0 && <div className="table-wrap" tabIndex={0} role="region" aria-label={t('changeRequests.whatChanges')}><table className="grid"><thead><tr><th>{t('changeRequests.field')}</th><th>{t('changeRequests.now')}</th><th>{t('changeRequests.askedFor')}</th></tr></thead><tbody>{c.fields.map((x) => <tr key={x.key} data-testid="mcr-field"><th scope="row" data-label="Field">{x.label}{x.sensitive && <span className="muted small">{' '}{t('changeRequests.sensitive')}</span>}</th><td data-label="Now">{x.before ?? '—'}</td><td data-label="Asked for"><strong>{x.after ?? '—'}</strong></td></tr>)}</tbody></table></div>}
            {c.duplicates?.length > 0 && <p className="mdm-banner" role="note">{t('changeRequests.possibleDuplicatesWhenIt', { v: c.duplicates.map((x) => `${x.code} ${x.name} (${(x.rules ?? []).join(', ')})`).join('; ') })}</p>}
            {c.mine && c.status === 'RETURNED' && <div className="mdm-fix"><Field label={t('changeRequests.correctedJustificationOptional')} name="fix" error={error}><textarea disabled={busy} aria-invalid={tooShort} aria-describedby={tooShort ? "mcr-min" : undefined} rows="2" value={fix} onChange={(e) => setFix(e.target.value)} maxLength={500} data-testid="mcr-fix" /></Field>{tooShort && <p id="mcr-min" role="status">{t('changeRequests.fixLength')}</p>}<button type="button" className="btn btn-primary" disabled={busy || tooShort} onClick={() => resend(c)} data-testid="mcr-resend">{t('changeRequests.sendAgain')}</button>{' '}<button type="button" className="btn" disabled={busy} onClick={() => withdraw(c)}>{t('changeRequests.withdraw')}</button></div>}
          </>}
        </aside>
      )}
      <FormDialog dialogRef={dialog} title={t('changeRequests.withdraw')} busy={busy} submitLabel={t('changeRequests.withdraw')} reason={false} error={withdrawError} onSubmit={confirmWithdrawal}>
        <Field label={t('changeRequests.reasonLength')} name="reason" error={withdrawError}><textarea name="reason" required minLength={5} maxLength={300} /></Field>
      </FormDialog>
    </section>
  );
}
