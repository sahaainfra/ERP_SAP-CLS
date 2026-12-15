import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { RegisterTable } from './HrTables.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { LV_STATUS, dayIST, lv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// My Leave (HR, part 07.07, FR-03 and FR-05): my balances by type (the balance, what waits for approval, what can still be asked for) and my applications with what can be done to each: send, withdraw, cancel (before it starts),
// amend (an approved one, with approval again), delete a draft, print. Opens with ?done= after an application was made.
// P215: the leave year and the status shown are in the address (`year=`, `status=`), so a reload, a shared link or Back opens the same report; the note after an application is said once and leaves the
// address; "Applications: n · days: x · read on …" over what is shown; withdraw, cancel and amend ask their reason on the page (at least 5 characters, said before anything is sent) instead of a browser
// prompt, a draft is deleted only after asking, and an action says it is working and cannot be pressed twice; the actions say which application they are for; the texts in en, hi and te; 44 px targets.
const STATUSES = ['', 'DRAFT', 'SUBMITTED', 'APPROVED', 'RETURNED', 'REJECTED', 'CANCELLED'];
const ASK = { withdraw: 'myLeave.whyWithdraw', cancel: 'myLeave.whyCancel', amend: 'myLeave.whatAmend' };
/** The year and status of the report, from the address: this leave year and every status when absent. */
export function myLeaveParamsOf(search) {
  const p = new URLSearchParams(search);
  const y = Number(p.get('year'));
  return { year: Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : Number(dayIST(0).slice(0, 4)), status: STATUSES.includes(p.get('status') ?? '') ? (p.get('status') ?? '') : '' };
}
export default function MyLeavePage() {
  const t = useT('hr');
  usePageTitle(t('myLeave.myLeave'));
  const qc = useQueryClient();
  const thisYear = Number(dayIST(0).slice(0, 4));
  const [f, setF] = useState(() => myLeaveParamsOf(window.location.search));
  useEffect(() => { const back = () => setF(myLeaveParamsOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(null); // { action, row }
  const [note, setNote] = useState(() => { const p = new URLSearchParams(window.location.search); return p.get('done') ? t(p.get('sent') ? 'myLeave.noteSent' : 'myLeave.noteSaved', { docNo: p.get('done') }) : null; });
  useEffect(() => { writeParam('done', ''); writeParam('sent', ''); }, []);
  const q = useQuery({ queryKey: ['lv', 'my', f.year], queryFn: () => lv.my(f.year === thisYear ? undefined : f.year), retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.yourLeave')} permission="hr.application.view" />;
  const setYear = (y) => { setF((x) => ({ ...x, year: y })); writeParam('year', String(y), String(thisYear)); setNote(null); setError(null); };
  const setStatus = (s) => { setF((x) => ({ ...x, status: s })); writeParam('status', s); };
  const run = async (fn, done) => {
    if (busy) return false;
    setError(null); setNote(null); setBusy(true);
    try { await fn(); setNote(done); setAsking(null); qc.invalidateQueries({ queryKey: ['lv'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { setBusy(false); }
  };
  const go = (action, a, why) => run(() => lv.applications[action](a.id, why), t(`myLeave.note.${action}`, { docNo: a.docNo }));
  const apps = (q.data?.applications ?? []).filter((a) => !f.status || a.status === f.status);
  const days = apps.reduce((s, a) => s + Number(a.days || 0), 0);
  return (
    <section aria-labelledby="ml-title" data-testid="my-leave" className="hr-cls hr-workspace">
      <PageHeader id="ml-title" title={t('myLeave.myLeave')} />
      <div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => navigateTo('/leave/apply')} data-testid="ml-apply"><Truncate text={t('myLeave.applyForLeave')} /></button></div>
      <form className="srch-form" aria-label={t('myLeave.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('myLeave.leaveYear')} name="year" error={null}><select value={f.year} onChange={(e) => setYear(Number(e.target.value))} data-testid="ml-year">{[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].concat([f.year]).filter((y, i, all) => all.indexOf(y) === i).sort((a, b) => b - a).map((y) => <option key={y} value={y}>{y}</option>)}</select></Field>
        <Field label={t('myLeave.status')} name="status" error={null}><select value={f.status} onChange={(e) => setStatus(e.target.value)} data-testid="ml-status">{STATUSES.map((k) => <option key={k} value={k}>{t(`myLeave.st.${k || 'ALL'}`)}</option>)}</select></Field>
      </form>
      {note && <p className="mdm-banner" role="status" data-testid="ml-note">{note}</p>}
      {error?.form && !asking && <p className="field-error" role="alert" data-testid="ml-error">{error.form}</p>}
      {asking && <Reason key={`${asking.action}-${asking.row.id}`} label={t(ASK[asking.action])} title={t(`myLeave.ask.${asking.action}`, { docNo: asking.row.docNo })} busy={busy} failed={error?.form} close={() => { setAsking(null); setError(null); }} go={(why) => go(asking.action, asking.row, why)} />}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('myLeave.loadingYourLeave')} rows={5} /> : (
        <>
          <p className="muted small hr-asof" data-testid="ml-asof">{t('myLeave.shownRead', { n: apps.length, days: Math.round(days * 100) / 100, ...readAt(q.dataUpdatedAt) })}</p>
          <h2>{t('myLeave.balancesIn', { year: q.data.year ?? '' })}</h2>
          <RegisterTable title={t('myLeave.balances')} rows={q.data.balances} testId="ml-balances" caption={t('myLeave.balancesCaption', { year: q.data.year ?? '' })} columns={[
            { key: 'name', label: t('myLeave.type') },
            { key: 'opening', label: t('myLeave.opening'), type: 'number' },
            { key: 'accrued', label: t('myLeave.accrued'), type: 'number' },
            { key: 'adjusted', label: t('myLeave.adjusted'), type: 'number' },
            { key: 'availed', label: t('myLeave.taken'), type: 'number' },
            { key: 'lapsed', label: t('myLeave.lapsed'), type: 'number' },
            { key: 'encashed', label: t('myLeave.encashed'), type: 'number' },
            { key: 'remaining', label: t('myLeave.balance'), type: 'number' },
            { key: 'reserved', label: t('myLeave.waiting'), type: 'number' },
          ]}>
            {(b) => (
                <tr key={b.code} data-testid="ml-balance" data-code={b.code}><th scope="row" data-label={t('myLeave.type')}>{b.name}{b.paid ? '' : ` ${t('myLeave.unpaid')}`}</th><td className="num" data-label={t('myLeave.opening')}>{b.opening}</td><td className="num" data-label={t('myLeave.accrued')}>{b.accrued}</td><td className="num" data-label={t('myLeave.adjusted')}>{b.adjusted}</td><td className="num" data-label={t('myLeave.taken')}>{b.availed}</td><td className="num" data-label={t('myLeave.lapsed')}>{b.lapsed}</td><td className="num" data-label={t('myLeave.encashed')}>{b.encashed}</td><td className="num" data-label={t('myLeave.balance')}><strong>{b.remaining}</strong></td><td className="num" data-label={t('myLeave.waiting')}>{b.reserved}</td></tr>)}
          </RegisterTable>
          <h2>{t('myLeave.myApplications')}</h2>
          {apps.length === 0 ? <EmptyState title={f.status ? t('myLeave.noneWithStatus') : t('myLeave.noLeaveAppliedFor')} message={f.status ? t('myLeave.noneWithStatusText') : t('myLeave.emptyText')} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('myLeave.applications')}>
              <table className="grid" data-testid="ml-table"><thead><tr><th>{t('myLeave.application')}</th><th>{t('myLeave.type')}</th><th>{t('myLeave.from')}</th><th>{t('myLeave.to')}</th><th className="num">{t('myLeave.days')}</th><th>{t('myLeave.status')}</th><th><span className="sr-only">{t('myLeave.actions')}</span></th></tr></thead>
                <tbody>{apps.map((a) => (
                  <tr key={a.id} data-testid="ml-row" data-status={a.status}>
                    <td data-label={t('myLeave.application')}>{a.docNo}{a.revision > 1 ? ` r${a.revision}` : ''}</td><td data-label={t('myLeave.type')}>{a.leaveType}</td><td data-label={t('myLeave.from')}>{a.fromDate}</td><td data-label={t('myLeave.to')}>{a.toDate}</td><td className="num" data-label={t('myLeave.days')}>{a.days}</td>
                    <td data-label={t('myLeave.status')}><StatusBadge status={(LV_STATUS[a.status] ?? [a.status])[0]} label={a.statusLabel} /></td>
                    <td data-label={t('myLeave.actions')}>
                      {a.can.submit && <button type="button" className="btn btn-small" disabled={busy} onClick={() => go('submit', a)} aria-label={t('myLeave.sendRow', { docNo: a.docNo })} data-testid="ml-submit"><Truncate text={t('myLeave.send')} /></button>}{' '}
                      {['withdraw', 'cancel', 'amend'].filter((k) => a.can[k]).map((k) => <span key={k}><button type="button" className="btn btn-small" disabled={busy} onClick={() => { setError(null); setNote(null); setAsking({ action: k, row: a }); }} aria-label={t(`myLeave.${k}Row`, { docNo: a.docNo })} data-testid={`ml-${k}`}><Truncate text={t(`myLeave.${k}`)} /></button>{' '}</span>)}
                      {a.can.delete && <button type="button" className="btn btn-small" disabled={busy} onClick={() => { if (window.confirm(t('myLeave.deleteConfirm', { docNo: a.docNo }))) go('remove', a); }} aria-label={t('myLeave.deleteRow', { docNo: a.docNo })} data-testid="ml-delete"><Truncate text={t('myLeave.delete')} /></button>}{' '}
                      {a.can.print && <a className="btn btn-small" href={`/api/v1/hr/applications/${a.id}/print`} target="_blank" rel="noreferrer" aria-label={t('myLeave.printRow', { docNo: a.docNo })}><Truncate text={t('myLeave.print')} /></a>}
                    </td>
                  </tr>))}</tbody></table>
            </div>
          )}
        </>
      )}
      <p className="small hr-links"><Link to="/leave/approvals"><Truncate text={t('myLeave.leaveApprovals')} /></Link> · <Link to="/leave/calendar"><Truncate text={t('myLeave.teamLeaveCalendar')} /></Link></p>
    </section>
  );
}

/** The reason of a withdrawal, a cancellation or an amendment, asked on the page: at least 5 characters, said before anything is sent; the server's refusal is shown inside. */
function Reason({ title, label, busy, failed, close, go }) {
  const t = useT('hr');
  const [why, setWhy] = useState('');
  const [short, setShort] = useState(null);
  const submit = (e) => { e.preventDefault(); if (why.trim().length < 5) { setShort({ fields: { reason: t('requisition.reasonTooShort') } }); return; } setShort(null); go(why.trim()); };
  return (
    <form className="mdm-panel hr-reason" noValidate onSubmit={submit} aria-label={title} data-testid="ml-reason-form">
      <h2 className="h3">{title}</h2>
      <Field label={label} name="reason" error={short}><textarea rows="2" maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} required autoFocus data-testid="ml-reason" /></Field>
      {failed && <p className="field-error" role="alert" data-testid="ml-reason-error">{failed}</p>}
      <ActionBar><button type="button" className="btn" onClick={close} data-testid="ml-reason-close"><Truncate text={t('offerBuilder.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="ml-reason-go"><Truncate text={busy ? t('requisition.working') : t('myLeave.confirmAction')} /></button></ActionBar>
    </form>
  );
}
