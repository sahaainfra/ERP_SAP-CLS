import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import './DelegationsPage.css';
import { useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatINR } from '../../platform/format.js';
import { useCreateDelegation, useDelegations, useRevokeDelegation } from '../../platform/workflow/api.js';
import { Field, Link, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';

// Delegations (part 04.02, section 7.5): My delegations, and for administrators everyone's. A person hands their approvals to another for a period, all kinds of
// document or selected ones, up to an amount no higher than their own authority. The delegate decides on their behalf and it shows on the record. A delegation of
// more than 15 days waits for the delegator's manager. Not to someone who raised a document waiting for the delegator, nor to someone with lower clearance.
const STATUS = { PENDING: ['submitted', 'engChoice.WaitingForTheManager'], ACTIVE: ['approved', 'escalation.inForce'], REVOKED: ['cancelled', 'engChoice.Ended'], REJECTED: ['rejected', 'syncStatus.group.refused'] };
const PAGE = 25;

function NewForm({ types, onDone, onCancel }) {
  const tt = useT('eng');
  const create = useCreateDelegation();
  const [error, setError] = useState(null);
  const [chosen, setChosen] = useState([]);
  const today = todayIst();
  const [from, setFrom] = useState(today);
  const submission = useRef(null);
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { delegate: String(f.get('delegate')).trim(), docTypes: chosen, from: String(f.get('from')), to: String(f.get('to')), reason: String(f.get('reason')), ...(String(f.get('maxAmount')).trim() ? { maxAmount: String(f.get('maxAmount')).trim() } : {}) };
    if (create.isPending || !types) return;
    const payload = JSON.stringify(body);
    if (submission.current?.payload !== payload) submission.current = { payload, key: crypto.randomUUID() };
    setError(null);
    create.mutate({ ...body, key: submission.current.key }, { onSuccess: (r) => onDone(r), onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <form className="form-grid" aria-busy={create.isPending} onSubmit={submit} aria-label={tt('delegations.newDelegation')}>
      <Field label={tt('delegations.delegateToUserName')} name="delegate" error={error}><input disabled={create.isPending} name="delegate" required minLength={2} maxLength={60} /></Field>
      <Field label={tt('delegations.from')} name="from" error={error}><input disabled={create.isPending} name="from" type="date" required min={today} value={from} onChange={e => setFrom(e.target.value)} /></Field>
      <Field label={tt('delegations.to')} name="to" error={error}><input disabled={create.isPending} name="to" type="date" required min={from || today} defaultValue={today} /></Field>
      <Field label={tt('delegations.mostTheDelegateMay')} name="maxAmount" error={error} hint={tt('engHint.neverMoreThanYourOwnLimit')}><input disabled={create.isPending} name="maxAmount" inputMode="decimal" /></Field>
      <Field label={tt('delegations.reason')} name="reason" error={error}><input disabled={create.isPending} name="reason" required minLength={5} maxLength={500} /></Field>
      <fieldset disabled={create.isPending}><legend>{tt('delegations.whichDocumentsNoneTicked')}</legend>
        <div className="wf-inline delegation-document-types">{types?.map((t) => <label className="check" key={t.docType}><input type="checkbox" checked={chosen.includes(t.docType)} onChange={(e) => setChosen(e.target.checked ? [...chosen, t.docType] : chosen.filter((x) => x !== t.docType))} /> {t.label}</label>)}</div>
      </fieldset>
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      <ActionBar><button type="submit" className="btn btn-primary" disabled={create.isPending || !types}><Truncate text={tt('delegations.delegate')} /></button><button type="button" className="btn" disabled={create.isPending} onClick={onCancel}><Truncate text={tt('delegations.cancel')} /></button></ActionBar>
    </form>
  );
}

export default function DelegationsPage({ session }) {
  const t = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  usePageTitle(t('delegations.delegations'));
  const [scope, setScope] = useState('mine');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const [revoking, setRevoking] = useState(null);
  const list = useDelegations({ scope, status, includeDocTypes: true, limit: PAGE, offset: (page - 1) * PAGE });
  const revoke = useRevokeDelegation();
  const data = list.isPlaceholderData || list.isError ? undefined : list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  if (list.error?.status === 403 && scope === 'mine') return <NoPermission what={t('engWhat.delegations')} permission="eng.delegation.use" />;
  return (
    <section className="eng-workspace" aria-labelledby="dl-title" data-testid="delegations">
      <PageHeader id="dl-title" title={t('delegations.delegations')} subtitle={t('delegations.handYourApprovalsTo')} />
      {notice && <p role="status" className="notice" data-testid="dl-notice">{notice}</p>}
      <div className="srch-tools">
        <div role="tablist" aria-label={t('delegations.whoseDelegations')} className="op-tabs">
          <button type="button" role="tab" aria-selected={scope === 'mine'} className={scope === 'mine' ? 'op-tab is-active' : 'op-tab'} onClick={() => { setScope('mine'); setPage(1); }}><Truncate text={t('delegations.myDelegations')} /></button>
          {(data?.canSeeAll || can(session, 'eng.delegation.admin')) && <button type="button" role="tab" aria-selected={scope === 'all'} className={scope === 'all' ? 'op-tab is-active' : 'op-tab'} onClick={() => { setScope('all'); setPage(1); }}><Truncate text={t('delegations.everyoneSDelegations')} /></button>}
        </div>
        {!creating && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Truncate text={t('delegations.newDelegation')} /></button>}
      </div>
      {creating && <NewForm types={data?.docTypes} onCancel={() => setCreating(false)} onDone={(r) => { setCreating(false); setNotice(r.delegation.status === 'PENDING' ? t('engMessage.manager', { value: r.delegation.id }) : t('engMessage.validFrom', { value: r.delegation.id, second: r.delegation.from })); }} />}
      <form className="srch-form" role="search" aria-label={t('delegations.filterTheDelegations')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('delegations.status')}</span><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">{t('delegations.anyStatus')}</option>{Object.entries(statusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </form>
      {(list.isPending || list.isPlaceholderData) && <Skeleton label={t('delegations.loadingTheDelegations')} rows={3} />}
      {list.isError && <ErrorState title={t('delegations.theDelegationsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {data && (data.rows.length === 0 ? <EmptyState title={t('delegations.noDelegation')} message={t('engMessage.whenYouAreAwayDelegateYour')} action={creating ? undefined : { label: t('delegations.newDelegation'), onClick: () => setCreating(true) }} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('delegations.delegations')}>
          <table className="grid">
            <thead><tr><th>{t('delegations.from')}</th><th>{t('delegations.to')}</th><th>{t('delegations.dates')}</th><th>{t('delegations.documents')}</th><th className="num">{t('delegations.cap')}</th><th>{t('delegations.status')}</th><th><span className="sr-only">{t('delegations.actions')}</span></th></tr></thead>
            <tbody>{data.rows.map((d) => (
              <tr key={d.id} data-testid={`dl-row-${d.id}`}>
                <th scope="row" data-label={t('delegations.from')}>{d.delegator}</th><td data-label={t('delegations.to')}>{d.delegate}</td><td data-label={t('delegations.dates')}>{t('delegations.to2', { from: d.from ?? '', to: d.to ?? '' })} ({d.days}{' '}{t('delegations.days')}</td>
                <td data-label={t('delegations.documents')}>{d.docTypes.length ? d.docTypes.join(', ') : t('delegations.all')}</td><td className="num" data-label={t('delegations.cap')}>{d.maxAmount == null ? t('delegations.yourOwnLimit') : formatINR(d.maxAmount)}</td>
                <td data-label={t('delegations.status')}><StatusBadge status={statusLabels[d.status][0]} label={statusLabels[d.status][1]} />{d.instanceId && d.status === 'PENDING' && <> <Link to={`/workflow/instance?id=${d.instanceId}`}><Truncate text={t('delegations.seeTheApproval')} /></Link></>}</td>
                <td>{['PENDING', 'ACTIVE'].includes(d.status) && (d.delegator === session?.user || scope === 'all') && <button type="button" className="btn btn-small" onClick={() => setRevoking(d)}>{t('delegations.end')}<span className="sr-only">{' '}{t('delegations.delegation', { id: d.id ?? '' })}</span></button>}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      {data && <div className="pager"><span>{data?.total ?? 0}{' '}{t('delegations.delegationSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={t('delegations.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={t('delegations.next')} /></button></div>}
      <ConfirmDialog open={Boolean(revoking)} title={t('delegations.endThisDelegation')} text={revoking ? t('engDetail.delegate', { a: revoking.delegate, b: revoking.delegator }) : ''} confirmLabel={t('engConfirmLabel.endTheDelegation')} danger commentOptional
        onConfirm={async ({ reason }) => { await revoke.mutateAsync({ id: revoking.id, reason: reason || 'Ended early' }); setRevoking(null); setNotice(t('engMessage.ended')); }} onCancel={() => setRevoking(null)} />
    </section>
  );
}
