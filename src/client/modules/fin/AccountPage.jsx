import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { FormErrors, Tabs, check, failure, keepInAddress } from './masterParts.jsx';
import { CHANGE_STATUS, CONTROLS, REQ, TYPES, fin } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Account (Finance, part 06.05, FR-02, FR-04, BR-01, BR-02): one ledger with its properties (group and nature, type, normal side, currency, control account, manual posting, blocked), its dimension rules
// (which of project, site, WBS, cost centre ... a posting must carry, may carry or must not carry), what maps to it (cost heads, item categories) and its change history. A change is sent to the CFO; an account
// with postings keeps its nature and is blocked rather than deleted. "Check a posting" shows what the posting check (T-01) says for a line to this account.
// P639: the tab is kept in the address and names its panel; a missing account says so with the way back; block and delete need the reason
// (checked before they are sent) and delete asks first on the page; a change refused because someone else changed the account offers to reload
// it, keeping what was typed, and the error summary of each form takes the focus and links to its fields.
export default function AccountPage() {
  const t = useT('fin');
  const tabs = [['properties', t('financeTab.properties')], ['dimensions', t('financeTab.dimensions')], ['mapping', t('financeTab.mapping')], ['history', t('financeTab.history')]];
  const id = Number(new URLSearchParams(window.location.search).get('id'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['fin', 'account', id], queryFn: () => fin.account(id), enabled: id > 0, retry: false });
  usePageTitle(q.data ? `${q.data.code} ${q.data.name}` : t('account.account'));
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') ?? 'properties');
  useEffect(() => { keepInAddress({ tab: tab === 'properties' ? '' : tab }); }, [tab]);
  const [confirming, setConfirming] = useState(false);
  const [edit, setEdit] = useState(null);
  const [rules, setRules] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [probe, setProbe] = useState({ source: 'MANUAL', PROJECT: '', SITE: '', WBS: '', result: null });
  const groups = useGroups(Boolean(edit));
  if (!(id > 0)) return (
    <section className="fin-page fin-masters fin-view" aria-labelledby="acc-title">
      <PageHeader id="acc-title" title={t('account.account')} />
      <EmptyState title={t('account.noAccountChosen')} message={t('finance.choose')}
        action={{ label: t('account.chartOfAccounts'), onClick: () => navigateTo('/finance/chart-of-accounts') }} />
    </section>
  );
  if (q.error?.status === 403) return <NoPermission what={t('finance.chart')} permission="fin.coa.view" />;
  if (q.error?.status === 404) return <section className="fin-page fin-masters fin-view" data-testid="account-missing"><EmptyState title={t('masters.accountMissing')} message={t('masters.accountMissingBody')} action={<Link to="/finance/chart-of-accounts">{t('account.chartOfAccounts')}</Link>} /></section>;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('account.loadingTheAccount')} rows={5} />;
  const a = q.data;
  const pending = Boolean(a.pendingChangeId);
  const sent = (out) => { setNote(t('cmx.sent', { what: out.what, id: out.id })); setEdit(null); setRules(null); setReason(''); setError(null); qc.invalidateQueries({ queryKey: ['fin'] }); };
  const run = async (fn) => { setError(null); try { sent(await fn()); } catch (err) { setError(failure(err)); } };
  const summary = (n) => t('masters.v.summary', { n });
  const reasonOk = () => check(setError, { reason: !reason.trim() && t('masters.v.reason') }, summary);
  const reload = <button type="button" className="btn btn-small" onClick={() => { setError(null); q.refetch(); }} data-testid="acc-reload">{t('masters.reload')}</button>;
  const saveProps = (e) => { e.preventDefault(); if (!check(setError, { name: !edit.name.trim() && t('masters.v.name'), reason: !reason.trim() && t('masters.v.reason') }, summary)) return; run(() => fin.updateAccount(a.id, { name: edit.name, groupId: Number(edit.groupId), type: edit.type, normalBalance: edit.normalBalance, isControl: Boolean(edit.controlKind), controlKind: edit.controlKind || null, manualPosting: edit.manualPosting, ...(edit.contra ? { contraReason: reason } : {}), reason, version: a.rowVersion })); };
  const saveRules = (e) => { e.preventDefault(); if (!reasonOk()) return; run(() => fin.dimensions(a.id, { rules: Object.entries(rules).filter(([, r]) => r).map(([dimension, requirement]) => ({ dimension, requirement })), reason, version: a.rowVersion })); };
  const block = () => reasonOk() && run(() => fin.block(a.id, { block: a.status !== 'BLOCKED', reason }));
  const remove = async () => { setError(null); try { await fin.remove(a.id, reason); qc.invalidateQueries({ queryKey: ['fin'] }); navigateTo('/finance/chart-of-accounts'); } catch (err) { setConfirming(false); setError(failure(err)); } };
  const probeCheck = async () => { const dims = Object.fromEntries(['PROJECT', 'SITE', 'WBS'].filter((k) => probe[k]).map((k) => [k, k === 'WBS' ? probe[k] : Number(probe[k])])); try { setProbe({ ...probe, result: await fin.checkPosting({ accountId: a.id, source: probe.source, dimensions: dims }) }); } catch (err) { setError(failure(err)); } };
  return (
    <section aria-labelledby="acc-title" data-testid="account-page" className="fin-page fin-masters fin-view">
      <p className="small"><Link to="/finance/chart-of-accounts">{t('account.chartOfAccounts')}</Link> › {a.group.path.map((p) => p.name).join(' › ')}</p>
      <PageHeader id="acc-title" title={<>{a.code} {a.name}</>} status={<StatusBadge status={a.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED'} label={a.status === 'ACTIVE' ? t('account.active') : t('account.blocked')} />} actions={<>{a.isControl && <span className="chip">{t('account.control', { controlLabel: a.controlLabel ?? '' })}</span>}</>} />
      {pending && <p className="mdm-banner" data-testid="acc-pending">{t('account.aChangeOfThis', { pendingChangeId: a.pendingChangeId ?? '' })}).</p>}
      {a.status === 'BLOCKED' && <p className="mdm-banner is-warning">{t('account.blocked')}{a.blockReason ? `: ${a.blockReason}` : ''}{t('account.itTakesNoPostings')}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="acc-note">{note}</p>}
      <Tabs tabs={tabs} value={tab} onChange={(k) => { setTab(k); setError(null); setConfirming(false); }} label={t('account.sections')} prefix="acc" />
      <div id="acc-panel" role="tabpanel" aria-labelledby={`acc-tab-${tab}`}>
      {tab === 'properties' && (!edit ? (
        <div data-testid="acc-props">
          <dl className="mdm-dl">
            <dt>{t('account.group')}</dt><dd>{a.group.code} {a.group.name} ({t(`nature.${a.nature}`)}){a.group.schedule3Label ? ` · ${t('financeTab.schedule')}: ${a.group.schedule3Label}` : ''}</dd>
            <dt>{t('account.type')}</dt><dd>{t(`typeLabel.${a.type}`)}</dd><dt>{t('account.normalSide')}</dt><dd>{a.normalBalance === 'DR' ? t('account.debit') : t('account.credit')}</dd><dt>{t('account.currency')}</dt><dd>{a.currency}</dd>
            <dt>{t('account.controlAccount')}</dt><dd>{a.isControl ? t(a.manualPosting ? 'finance.manual' : 'finance.auto', { name: a.controlLabel }) : t('account.no')}</dd>
            <dt>{t('account.manualJournals')}</dt><dd data-testid="acc-manual">{a.manualPosting ? t('account.allowed') : t('account.notAllowed')}</dd><dt>{t('account.postings')}</dt><dd data-testid="acc-postings">{a.postings}</dd>
          </dl>
          {a.canEdit && !pending && <form className="mdm-fields" noValidate aria-label={t('account.reasonForBlockUnblock')} onSubmit={(e) => e.preventDefault()}>
            <FormErrors error={error} testid="acc-error-summary" labels={{ reason: t('account.reasonForBlockUnblock') }} action={error?.status === 409 ? reload : null} />
            <Field label={t('account.reasonForBlockUnblock')} name="reason" error={error}><input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="acc-reason" /></Field>
            <div className="actions-row ff-actionbar"><button type="button" className="btn btn-primary btn-small" onClick={() => { setError(null); setEdit({ name: a.name, groupId: a.groupId, type: a.type, normalBalance: a.normalBalance, controlKind: a.controlKind ?? '', manualPosting: a.manualPosting, contra: false }); }} data-testid="acc-edit">{t('account.change')}</button>
              <button type="button" className="btn btn-small" onClick={block} data-testid="acc-block">{a.status === 'BLOCKED' ? t('account.unblock') : t('account.block')}</button>
              {a.canDelete ? <button type="button" className="btn btn-small" onClick={() => reasonOk() && setConfirming(true)} aria-expanded={confirming} data-testid="acc-delete">{t('account.delete')}</button> : <span className="muted small">{a.postings ? t('account.hasPostingsItCan') : a.isControl ? t('account.aControlAccountIs') : t('account.usedByACost')}</span>}</div>
            {confirming && <div className="mdm-banner is-warning" role="alertdialog" aria-labelledby="acc-del-q" data-testid="acc-delete-confirm"><p id="acc-del-q">{t('masters.deleteQuestion', { account: `${a.code} ${a.name}` })}</p><div className="actions-row"><button type="button" className="btn btn-small btn-primary" onClick={remove} autoFocus data-testid="acc-delete-ok">{t('account.delete')}</button><button type="button" className="btn btn-small" onClick={() => setConfirming(false)}>{t('masters.notNow')}</button></div></div>}</form>}
          {!(a.canEdit && !pending) && error?.form && <p className="field-error" role="alert" data-testid="acc-error">{error.form}</p>}
          <h2>{t('account.checkAPosting')}</h2>
          <div className="mdm-fields" data-testid="acc-probe">
            <Field label={t('account.source')} name="source"><select value={probe.source} onChange={(e) => setProbe({ ...probe, source: e.target.value, result: null })} data-testid="acc-probe-source"><option value="MANUAL">{t('account.manualJournal')}</option><option value="ENGINE">{t('account.postingEngineADocument')}</option></select></Field>
            <Field label={t('account.projectId')} name="PROJECT"><input inputMode="numeric" value={probe.PROJECT} onChange={(e) => setProbe({ ...probe, PROJECT: e.target.value, result: null })} data-testid="acc-probe-project" /></Field>
            <Field label={t('account.siteId')} name="SITE"><input inputMode="numeric" value={probe.SITE} onChange={(e) => setProbe({ ...probe, SITE: e.target.value, result: null })} /></Field>
            <Field label={t('account.wbs')} name="WBS"><input value={probe.WBS} onChange={(e) => setProbe({ ...probe, WBS: e.target.value, result: null })} /></Field>
            <div className="actions-row"><button type="button" className="btn btn-small" onClick={probeCheck} data-testid="acc-probe-check">{t('account.check')}</button></div>
          </div>
          {probe.result && <p className={`mdm-banner ${probe.result.ok ? '' : 'is-warning'}`} role="status" data-testid="acc-probe-result">{probe.result.ok ? t('account.thisLineWouldBe') : `Rejected: ${probe.result.errors.map((x) => x.message).join(' ')}`}</p>}
        </div>
      ) : (
        <form onSubmit={saveProps} noValidate aria-label={t('account.changeTheAccount')} data-testid="acc-form">
          <FormErrors error={error} testid="acc-error-summary" labels={{ name: t('account.name'), reason: t('account.reasonRequired') }} action={error?.status === 409 ? reload : null} />
          <div className="mdm-fields">
            <Field label={t('account.name')} name="name" error={error}><input name="name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-testid="acc-f-name" /></Field>
            <Field label={t('account.group')} name="groupId" error={error}><select name="groupId" value={edit.groupId} onChange={(e) => setEdit({ ...edit, groupId: e.target.value })}>{(groups ?? [a.group]).filter((g) => g.parentId).map((g) => <option key={g.id} value={g.id}>{g.code} {g.name}</option>)}</select></Field>
            <Field label={t('account.type')} name="type" error={error}><select name="type" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>{TYPES.map(([k]) => <option key={k} value={k}>{t(`typeLabel.${k}`)}</option>)}</select></Field>
            <Field label={t('account.normalSide')} name="normalBalance" error={error}><select name="normalBalance" value={edit.normalBalance} onChange={(e) => setEdit({ ...edit, normalBalance: e.target.value, contra: e.target.value !== a.normalBalance })}><option value="DR">{t('account.debit')}</option><option value="CR">{t('account.credit')}</option></select></Field>
            <Field label={t('account.controlAccount')} name="controlKind" error={error}><select name="controlKind" value={edit.controlKind} onChange={(e) => setEdit({ ...edit, controlKind: e.target.value })}><option value="">{t('account.no')}</option>{CONTROLS.map(([k]) => <option key={k} value={k}>{t(`controlLabel.${k}`)}</option>)}</select></Field>
            <label className="check"><input type="checkbox" checked={edit.manualPosting} onChange={(e) => setEdit({ ...edit, manualPosting: e.target.checked })} data-testid="acc-f-manual" />{' '}{t('account.manualJournalsMayPost')}{edit.controlKind ? " " + t('account.anExceptionForA') : ''}</label>
            <Field label={t('account.reasonRequired')} name="reason" error={error}><input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="acc-f-reason" /></Field>
          </div>
          <div className="actions ff-actionbar"><button type="button" className="btn" onClick={() => { setEdit(null); setError(null); }}>{t('account.cancel')}</button><button type="submit" className="btn btn-primary" disabled={q.isFetching} data-testid="acc-f-save">{t('account.sendForApproval')}</button></div>
        </form>
      ))}
      {tab === 'dimensions' && (
        <form onSubmit={saveRules} noValidate aria-label={t('account.dimensionRules')} data-testid="acc-dims">
          <FormErrors error={error} testid="acc-error-summary" labels={{ reason: t('account.reasonRequired') }} action={error?.status === 409 ? reload : null} />
          <p className="small">{t('account.companyIsAlwaysSet')}</p>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('account.rules')}><table className="grid"><thead><tr><th>{t('account.dimension')}</th><th>{t('account.rule')}</th></tr></thead>
            <tbody>{a.dimensionsList.map((dm) => { const cur = (rules ?? a.dimensions)[dm.code] ?? ''; return <tr key={dm.code} data-testid="acc-dim"><th scope="row" data-label={t('account.dimension')}><Truncate text={dm.label} /></th><td data-label={t('account.rule')}>{a.canEdit && !pending ? <select aria-label={`${dm.label} rule`} value={cur} onChange={(e) => setRules({ ...(rules ?? a.dimensions), [dm.code]: e.target.value })} data-testid={`acc-dim-${dm.code}`}><option value="">{t('account.notUsedOptional')}</option>{REQ.map(([k]) => <option key={k} value={k}>{t(`requirement.${k}`)}</option>)}</select> : (REQ.some(([k]) => k === cur) ? t(`requirement.${cur}`) : t('account.notUsed'))}</td></tr>; })}</tbody></table></div>
          {rules && <div className="mdm-fields"><Field label={t('account.reasonRequired')} name="reason" error={error}><input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="acc-dims-reason" /></Field>
            <div className="actions ff-actionbar"><button type="button" className="btn" onClick={() => setRules(null)}>{t('account.cancel')}</button><button type="submit" className="btn btn-primary" disabled={q.isFetching} data-testid="acc-dims-save">{t('account.sendForApproval')}</button></div></div>}
        </form>
      )}
      {tab === 'mapping' && (
        <div data-testid="acc-mapping">
          <h2>{t('account.costHeadsPostedHere')}</h2>{a.costHeads.length ? <ul className="mdm-list">{a.costHeads.map((h) => <li key={h.id}><Link to="/finance/cost-codes">{h.code} {h.name}</Link></li>)}</ul> : <p className="muted">{t('account.none')}</p>}
          <h2>{t('account.itemCategories')}</h2>{a.mappings.length ? <ul className="mdm-list">{a.mappings.map((m) => <li key={m.id}>{m.code} {m.name} <span className="muted small">({m.role === 'Inventory' ? t('account.stock') : t('account.consumption')})</span></li>)}</ul> : <p className="muted">{t('account.none')}</p>}
          <p className="small"><Link to="/finance/category-mapping">{t('account.itemCategoryMapping')}</Link></p>
        </div>
      )}
      {tab === 'history' && (a.changes.length === 0 ? <EmptyState title={t('account.noChangeYet')} message={t('finance.history')} /> : (
        <ul className="mdm-list" data-testid="acc-history">{a.changes.map((c) => <li key={c.id}>#{c.id} {c.what} · {c.requestedBy} · {formatDateTime(c.createdAt)} · <StatusBadge status={CHANGE_STATUS[c.status][0]} label={t(`financeStatus.${c.status}`)} />{c.reason ? ` · ${c.reason}` : ''}</li>)}</ul>))}
      </div>
    </section>
  );
}
/** The groups for the "Group" choice, loaded only while the form is open. */
function useGroups(enabled) {
  const q = useQuery({ queryKey: ['fin', 'chart', 'groups'], queryFn: () => fin.chart({}), enabled, retry: false });
  return q.data?.groups ?? null;
}
