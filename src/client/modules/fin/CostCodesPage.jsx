import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { FormErrors, check, failure, keepInAddress } from './masterParts.jsx';
import { fin } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Cost Heads & Cost Codes (Finance, part 06.05, FR-03): the cost structure of the company (1 Material › 1.1 Cement, 2 Labour, 3 Plant and machinery, 4 Subcontract, 5 Site overheads, 6 Head office overheads ...),
// each top head posted to an account, and the cost codes under the heads (with a unit) that estimates, budgets, purchase orders, work orders and site costs are coded to. The project controls manager (or the
// accounts manager) proposes a new or changed head or code; the accounts manager checks a proposal of project controls and the CFO approves it.
// P640: the chosen head is kept in the address (reload, Back and a shared link reopen it); each head names its code count and says when it
// is chosen; each Change names its cost code; the form is checked before it is sent with an error summary that takes the focus; the accounts a
// head can post to say when they could not be read, with Retry.
export default function CostCodesPage() {
  const t = useT('fin');
  usePageTitle(t('costCodes.costHeadsCostCodes'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['fin', 'costs'], queryFn: fin.costs, retry: false });
  const accounts = useQuery({ queryKey: ['fin', 'chart', {}], queryFn: () => fin.chart({}), retry: false });
  const [sel, setSel] = useState(() => Number(new URLSearchParams(window.location.search).get('head')) || null);
  useEffect(() => { keepInAddress({ head: sel ?? '' }); }, [sel]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  if (q.error?.status === 403) return <NoPermission what="the cost codes" permission="fin.coa.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('costCodes.loadingTheCostHeads')} rows={6} />;
  const { heads, codes, canEdit } = q.data;
  const head = heads.find((h) => h.id === sel) ?? null;
  const expense = (accounts.data?.accounts ?? []).filter((a) => !a.isControl && a.status === 'ACTIVE');
  const submit = async (e) => {
    e.preventDefault(); setError(null);
    const need = (v, key) => !String(v ?? '').trim() && t(key);
    if (!check(setError, { code: !form.id && need(form.code, 'masters.v.code'), name: need(form.name, 'masters.v.name'), accountId: form.kind === 'head' && !form.parentId && need(form.accountId, 'masters.v.account'), reason: need(form.reason, 'masters.v.reason') }, (n) => t('masters.v.summary', { n }))) return;
    try {
      let out;
      if (form.kind === 'head') out = form.id ? await fin.updateHead(form.id, { name: form.name, accountId: form.accountId ? Number(form.accountId) : null, status: form.status, reason: form.reason, version: form.rowVersion }) : await fin.createHead({ code: form.code, name: form.name, parentId: form.parentId ?? null, accountId: form.accountId ? Number(form.accountId) : null, reason: form.reason });
      else out = form.id ? await fin.updateCode(form.id, { name: form.name, uom: form.uom || null, status: form.status, reason: form.reason, version: form.rowVersion }) : await fin.createCode({ code: form.code, name: form.name, costHeadId: form.costHeadId, uom: form.uom || null, reason: form.reason });
      setNote(`${out.what} was sent for approval (change #${out.id}${out.makerRole === 'PCMGR' ? ': the accounts manager checks it, then the CFO' : ': the CFO approves it'}).`); setForm(null); qc.invalidateQueries({ queryKey: ['fin'] });
    } catch (err) { setError(failure(err)); }
  };
  const nextCode = (parent) => { const kids = heads.filter((h) => h.parentId === (parent?.id ?? null)).map((h) => Number(h.code.split('.').at(-1))).filter(Number.isFinite); const n = (kids.length ? Math.max(...kids) : 0) + 1; return parent ? `${parent.code}.${n}` : String(n); };
  const tree = (parent, depth) => heads.filter((h) => h.parentId === parent).map((h) => (
    <li key={h.id}><button type="button" className={`btn btn-small item-tree-node${sel === h.id ? ' btn-primary' : ''}`} style={{ marginInlineStart: `${depth}rem` }} aria-pressed={sel === h.id} aria-label={t('masters.headLabel', { head: `${h.code} ${h.name}`, n: codes.filter((c) => c.costHeadId === h.id).length })} onClick={() => { setSel(h.id); setForm(null); setError(null); }} data-testid="cc-head">{h.code} {h.name} <span className="muted small">{codes.filter((c) => c.costHeadId === h.id).length}</span>{h.status !== 'ACTIVE' ? " " + t('costCodes.notInUse') : ''}</button>
      {heads.some((x) => x.parentId === h.id) && <ul className="item-tree">{tree(h.id, depth + 1)}</ul>}</li>));
  const headCodes = head ? codes.filter((c) => c.costHeadId === head.id) : [];
  return (
    <section aria-labelledby="cc-title" data-testid="cost-codes" className="fin-page fin-masters">
      <PageHeader id="cc-title" title={t('costCodes.costHeadsCostCodes')} />
      {note && <p className="mdm-banner" role="status" data-testid="cc-note">{note}</p>}
      <div className="item-master">
        <nav aria-label={t('costCodes.costHeads')} className="item-tree-pane"><ul className="item-tree">{tree(null, 0)}</ul>{canEdit && <button type="button" className="btn btn-small" onClick={() => { setError(null); setForm({ kind: 'head', code: nextCode(null), name: '', parentId: null, accountId: '', status: 'ACTIVE', reason: '' }); }} data-testid="cc-new-top">{t('costCodes.newTopCostHead')}</button>}</nav>
        <div className="item-list-pane">
          {form ? (
            <form onSubmit={submit} noValidate aria-label={form.kind === 'head' ? t('costCodes.costHead') : t('costCodes.costCode')} data-testid="cc-form">
              <FormErrors error={error} testid="cc-error-summary" labels={{ code: t('costCodes.codeRequired'), name: t('costCodes.nameRequired'), accountId: t('costCodes.accountRequired'), reason: t('costCodes.reasonRequired') }} action={error?.status === 409 ? <button type="button" className="btn btn-small" onClick={() => { setError(null); q.refetch(); }}>{t('masters.reload')}</button> : null} />
              <h2>{form.id ? `Change ${form.code}` : form.kind === 'head' ? t('costCodes.newCostHead') : `New cost code under ${head?.code} ${head?.name}`}</h2>
              <div className="mdm-fields">
                <Field label={t('costCodes.codeRequired')} name="code" error={error}><input name="code" value={form.code} disabled={Boolean(form.id)} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} data-testid="cc-f-code" /></Field>
                <Field label={t('costCodes.nameRequired')} name="name" error={error}><input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="cc-f-name" /></Field>
                {form.kind === 'head' ? <Field label={form.parentId ? t('costCodes.accountTheParentHead') : t('costCodes.accountRequired')} name="accountId" error={error}><select name="accountId" value={form.accountId ?? ''} onChange={(e) => setForm({ ...form, accountId: e.target.value })} data-testid="cc-f-account"><option value="">—</option>{expense.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
                  : <Field label={t('costCodes.unit')} name="uom" error={error}><input name="uom" value={form.uom ?? ''} onChange={(e) => setForm({ ...form, uom: e.target.value.toUpperCase() })} data-testid="cc-f-uom" /></Field>}
                {form.id && <Field label={t('costCodes.inUse')} name="status" error={error}><select name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="ACTIVE">{t('costCodes.yes')}</option><option value="INACTIVE">{t('costCodes.no')}</option></select></Field>}
                <Field label={t('costCodes.reasonRequired')} name="reason" error={error}><input name="reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="cc-f-reason" /></Field>
              </div>
              {form.kind === 'head' && accounts.isError && <ErrorState error={accounts.error} onRetry={accounts.refetch} />}
              <div className="actions"><button type="button" className="btn" onClick={() => { setForm(null); setError(null); }}>{t('costCodes.cancel')}</button><button type="submit" className="btn btn-primary" data-testid="cc-f-save">{t('costCodes.sendForApproval')}</button></div>
            </form>
          ) : !head ? <EmptyState title={t('costCodes.chooseACostHead')} message="Its account and its cost codes show here." /> : (
            <div data-testid="cc-detail">
              <h2>{head.code} {head.name}</h2>
              <p>{t('costCodes.postedTo')}{' '}{head.account ? <strong>{head.account.code} {head.account.name}</strong> : <span className="muted">{t('costCodes.theAccountOfIts')}</span>}{head.pendingChangeId && <span className="small">{' '}{t('costCodes.aChangeIsWaiting')}</span>}</p>
              {canEdit && <div className="actions-row"><button type="button" className="btn btn-small" onClick={() => { setError(null); setForm({ kind: 'head', id: head.id, code: head.code, name: head.name, accountId: head.accountId ?? '', status: head.status, rowVersion: head.rowVersion, parentId: head.parentId, reason: '' }); }} data-testid="cc-edit-head">{t('costCodes.changeTheHead')}</button>
                <button type="button" className="btn btn-small" onClick={() => { setError(null); setForm({ kind: 'head', code: nextCode(head), name: '', parentId: head.id, accountId: '', status: 'ACTIVE', reason: '' }); }} data-testid="cc-new-sub">{t('costCodes.addASubHead')}</button>
                <button type="button" className="btn btn-small btn-primary" onClick={() => { setError(null); setForm({ kind: 'code', code: '', name: '', costHeadId: head.id, uom: '', status: 'ACTIVE', reason: '' }); }} data-testid="cc-new-code">{t('costCodes.newCostCode')}</button></div>}
              {headCodes.length === 0 ? <p className="muted">{t('costCodes.noCostCodeUnder')}</p> : (
                <div className="table-wrap" tabIndex={0} role="region" aria-label={t('costCodes.costCodes')}><table className="grid"><thead><tr><th>{t('costCodes.code')}</th><th>{t('costCodes.name')}</th><th>{t('costCodes.unit')}</th><th>{t('costCodes.inUse')}</th><th><span className="sr-only">{t('costCodes.actions')}</span></th></tr></thead>
                  <tbody>{headCodes.map((c) => <tr key={c.id} data-testid="cc-code"><th scope="row" data-label="Code">{c.code}</th><td data-label="Name">{c.name}</td><td data-label="Unit">{c.uom ?? '—'}</td><td data-label="In use">{c.status === 'ACTIVE' ? t('costCodes.yes') : t('costCodes.no')}{c.pendingChangeId ? " " + t('costCodes.changeWaiting') : ''}</td><td>{canEdit && !c.pendingChangeId && <button type="button" className="btn btn-small" aria-label={t('masters.changeN', { what: `${c.code} ${c.name}` })} onClick={() => { setError(null); setForm({ kind: 'code', id: c.id, code: c.code, name: c.name, uom: c.uom ?? '', status: c.status, rowVersion: c.rowVersion, reason: '' }); }}>{t('costCodes.change')}</button>}</td></tr>)}</tbody></table></div>)}
            </div>
          )}
          <p className="small"><Link to="/finance/chart-of-accounts?tab=changes">{t('costCodes.changesWaitingForApproval')}</Link> · <Link to="/finance/category-mapping">{t('costCodes.itemCategoryMapping')}</Link></p>
        </div>
      </div>
    </section>
  );
}
