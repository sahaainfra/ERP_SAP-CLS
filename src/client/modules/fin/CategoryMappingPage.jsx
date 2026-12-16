import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { fin } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { FormErrors, check } from './masterParts.jsx';
import { dateOk, summary } from './pageParts.jsx';

// Item Category → GL / Cost Code Mapping (Finance, configuration, part 06.05, FR-05, AC-01): for every item category of the item master, the stock account (for stocked items), the consumption account and the
// cost code a purchase, issue or consumption of its items is posted to. A category without its own mapping uses its parent's; a category with neither is listed as missing (the mapping must be complete). The
// accounts manager changes rows and sends them, with a date from which they apply, to the CFO (maker-checker); the earlier mapping holds until the day before.
// P684: the page carries fin-masters (44 px targets) and its texts are in the catalogue. The rows changed and not sent are counted; sending checks what the
// server checks (a consumption account for every changed row, a date, a reason of 10 characters) in a summary that takes the focus and links to each field,
// with the server's answers at the field of their row; what was chosen stays. A category whose change another person sent meanwhile (409) is said in the
// summary and its row shows the change waiting. The send panel is not pinned, so it does not sit over the keyboard. Who may not propose changes reads the
// mapping and is told who changes it; a company without item categories says so.
export default function CategoryMappingPage() {
  const t = useT('fin');
  usePageTitle(t('categoryMapping.itemCategoryGlCost'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['fin', 'mappings'], queryFn: fin.mappings, retry: false });
  const chart = useQuery({ queryKey: ['fin', 'chart', {}], queryFn: () => fin.chart({}), retry: false });
  const costs = useQuery({ queryKey: ['fin', 'costs'], queryFn: fin.costs, retry: false });
  const [edits, setEdits] = useState({});
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const { stockOptions, consumptionOptions, codesOptions } = useMemo(() => {
    const accounts = (chart.data?.accounts ?? []).filter((a) => a.status === 'ACTIVE');
    const stock = accounts.filter((a) => ['INVENTORY', 'WIP'].includes(a.type));
    const consumption = accounts.filter((a) => !a.isControl && ['EXPENSE', 'FIXED_ASSET', 'WIP'].includes(a.type));
    const codes = (costs.data?.codes ?? []).filter((c) => c.status === 'ACTIVE');
    return {
      stockOptions: stock.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>),
      consumptionOptions: consumption.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>),
      codesOptions: codes.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>),
    };
  }, [chart.data, costs.data]);
  if (q.error?.status === 403) return <NoPermission what={t('categoryMapping.itemCategoryGlCost')} permission="fin.coa.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('categoryMapping.loadingTheMapping')} rows={6} />;
  const m = q.data;
  const cur = (r) => edits[r.categoryId] ?? { inventoryAccountId: r.inherited ? '' : r.mapping?.inventory?.id ?? '', expenseAccountId: r.inherited ? '' : r.mapping?.expense?.id ?? '', costCodeId: r.inherited ? '' : r.mapping?.costCode?.id ?? '' };
  const set = (r, p) => setEdits({ ...edits, [r.categoryId]: { ...cur(r), ...p } });
  const ids = Object.keys(edits).map(Number);
  const changed = ids.length;
  const nameOf = (id) => m.rows.find((r) => r.categoryId === id)?.name ?? String(id);
  const labelOf = { stock: (n) => t('cmx.stockOf', { name: n }), expense: (n) => t('cmx.expenseOf', { name: n }), code: (n) => t('cmx.codeOf', { name: n }) };
  const labels = { effectiveFrom: t('categoryMapping.appliesFromTodayWhen'), reason: t('cmx.reason'), rows: t('categoryMapping.categories'), ...Object.fromEntries(ids.flatMap((id) => [[`inventoryAccountId-${id}`, labelOf.stock(nameOf(id))], [`expenseAccountId-${id}`, labelOf.expense(nameOf(id))], [`costCodeId-${id}`, labelOf.code(nameOf(id))]])) };
  const send = async (e) => {
    e.preventDefault(); setNote(null);
    const problems = Object.fromEntries(ids.map((id) => [`expenseAccountId-${id}`, !edits[id].expenseAccountId && t('cmx.v.expense')]));
    if (!check(setError, { ...problems, effectiveFrom: Boolean(from) && !dateOk(from) && t('cmx.v.date'), reason: reason.trim().length < 10 && t('cmx.v.reason') }, summary(t))) return;
    setError(null); setBusy(true);
    try {
      const rows = ids.map((categoryId) => { const x = edits[categoryId]; return { categoryId, inventoryAccountId: x.inventoryAccountId ? Number(x.inventoryAccountId) : null, expenseAccountId: Number(x.expenseAccountId), costCodeId: x.costCodeId ? Number(x.costCodeId) : null }; });
      const out = await fin.saveMappings({ rows, ...(from ? { effectiveFrom: from } : {}), reason: reason.trim() });
      setNote(t('cmx.sent', { what: out.what, id: out.id })); setEdits({}); setReason(''); setFrom(''); qc.invalidateQueries({ queryKey: ['fin'] });
    } catch (err) {
      // the server names a row by its place in what was sent: its message goes to the field of that category
      const info = errorInfo(err); const fields = {};
      for (const [k, v] of Object.entries(info.fields ?? {})) { const x = /^rows\.(\d+)\.(\w+)$/.exec(k); fields[x && ids[Number(x[1])] ? `${x[2]}-${ids[Number(x[1])]}` : k] = v; }
      setError({ ...info, fields });
      // a category another person sent meanwhile now shows its change waiting; its edit is dropped so the rest can be sent
      if (err?.status === 409) { const fresh = await q.refetch(); const waiting = new Set((fresh.data?.rows ?? []).filter((r) => r.pendingChangeId).map((r) => r.categoryId)); setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !waiting.has(Number(k))))); }
    } finally { setBusy(false); }
  };
  const fieldErr = (id, k) => error?.fields?.[`${k}-${id}`];
  const fieldProps = (id, k) => ({ name: `${k}-${id}`, id: `${k}-${id}`, 'aria-invalid': fieldErr(id, k) ? true : undefined, 'aria-describedby': fieldErr(id, k) ? `${k}-${id}-error` : undefined });
  const err = (id, k) => fieldErr(id, k) && <div className="field-error" id={`${k}-${id}-error`}>{fieldErr(id, k)}</div>;
  const status = (r) => (r.pendingChangeId ? <Link to="/finance/chart-of-accounts?tab=changes">{t('cmx.waiting', { id: r.pendingChangeId })}</Link> : r.mapping ? (r.inherited ? t('cmx.from', { code: r.inheritedFrom }) : t('cmx.since', { date: r.mapping.effectiveFrom })) : <strong>{t('categoryMapping.missing')}</strong>);
  return (
    <section aria-labelledby="cm-title" data-testid="category-mapping" className="fin-page fin-masters fin-view">
      <PageHeader id="cm-title" title={t('categoryMapping.itemCategoryGlCost')} subtitle={t('cmx.intro')} />
      <p className={`mdm-banner ${m.complete ? '' : 'is-warning'}`} role="status" data-testid="cm-status">{m.complete ? t('cmx.complete', { total: m.total }) : t('cmx.incomplete', { n: m.missing.length, total: m.total, names: m.missing.map((x) => x.name).join(', ') })}</p>
      {!m.canEdit && <p className="muted small" data-testid="cm-readonly">{t('cmx.readOnly')}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="cm-note">{note}</p>}
      {m.rows.length === 0 ? <EmptyState compact title={t('cmx.noCategories')} message={t('cmx.noCategoriesBody')} action={<Link className="btn" to="/admin/items/categories">{t('categoryMapping.itemCategories')}</Link>} /> : (
      <form onSubmit={send} noValidate aria-label={t('categoryMapping.mapping')}>
        {changed > 0 && <p className="small" role="status" data-testid="cm-changed">{t('cmx.changedCount', { n: changed })}</p>}
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('categoryMapping.categories')}><table className="grid"><thead><tr><th>{t('categoryMapping.category')}</th><th>{t('categoryMapping.stockAccount')}</th><th>{t('categoryMapping.consumptionAccount')}</th><th>{t('categoryMapping.costCode')}</th><th>{t('categoryMapping.status')}</th></tr></thead>
          <tbody>{m.rows.map((r) => { const x = cur(r); const id = r.categoryId; const edit = m.canEdit && !r.pendingChangeId; return (
            <tr key={id} className={!r.mapping && r.status === 'ACTIVE' ? 'is-overdue' : ''} data-testid="cm-row">
              <th scope="row" data-label={t('categoryMapping.category')} className={r.parentId ? 'cm-child' : undefined}>{r.code} {r.name}{r.status !== 'ACTIVE' && <div className="muted small">{t('categoryMapping.notInUse')}</div>}</th>
              <td data-label={t('categoryMapping.stockAccount')}>{edit ? <select aria-label={labelOf.stock(r.name)} {...fieldProps(id, 'inventoryAccountId')} value={x.inventoryAccountId} onChange={(e) => set(r, { inventoryAccountId: e.target.value })}><option value="">{r.inherited ? t('cmx.inherit', { code: r.mapping?.inventory?.code ?? t('categoryMapping.none'), from: r.inheritedFrom }) : t('categoryMapping.notStocked')}</option>{stockOptions}</select> : r.mapping?.inventory ? `${r.mapping.inventory.code} ${r.mapping.inventory.name}` : '—'}{err(id, 'inventoryAccountId')}</td>
              <td data-label={t('categoryMapping.consumptionAccount')}>{edit ? <select aria-label={labelOf.expense(r.name)} {...fieldProps(id, 'expenseAccountId')} value={x.expenseAccountId} onChange={(e) => set(r, { expenseAccountId: e.target.value })} data-testid="cm-expense"><option value="">{r.inherited ? t('cmx.inherit', { code: r.mapping?.expense?.code, from: r.inheritedFrom }) : t('categoryMapping.choose')}</option>{consumptionOptions}</select> : r.mapping?.expense ? `${r.mapping.expense.code} ${r.mapping.expense.name}` : '—'}{err(id, 'expenseAccountId')}</td>
              <td data-label={t('categoryMapping.costCode')}>{edit ? <select aria-label={labelOf.code(r.name)} {...fieldProps(id, 'costCodeId')} value={x.costCodeId} onChange={(e) => set(r, { costCodeId: e.target.value })} data-testid="cm-costcode"><option value="">{r.inherited ? t('cmx.inherit', { code: r.mapping?.costCode?.code ?? t('categoryMapping.none'), from: r.inheritedFrom }) : t('categoryMapping.none')}</option>{codesOptions}</select> : r.mapping?.costCode ? `${r.mapping.costCode.code} ${r.mapping.costCode.name}` : '—'}{err(id, 'costCodeId')}</td>
              <td data-label={t('categoryMapping.status')}>{status(r)}{edits[id] ? <div className="small">{t('categoryMapping.changed')}</div> : null}</td>
            </tr>); })}</tbody></table></div>
        {m.canEdit && changed > 0 && <div className="mdm-panel" data-testid="cm-send">
          <FormErrors error={error} labels={labels} testid="cm-errors" />
          <div className="form-grid">
            <Field label={t('categoryMapping.appliesFromTodayWhen')} name="effectiveFrom" error={error} hint={t('cmx.u.from')}><input type="date" name="effectiveFrom" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="cm-from" /></Field>
            <Field label={t('cmx.reason')} name="reason" error={error} hint={t('cmx.u.reason')}><textarea name="reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="cm-reason" /></Field>
          </div>
          <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="cm-save">{busy ? t('cmx.sending') : t('cmx.send', { n: changed })}</button><button type="button" className="btn" disabled={busy} onClick={() => { setEdits({}); setError(null); }} data-testid="cm-discard">{t('categoryMapping.discard')}</button></div>
        </div>}
      </form>)}
      <p className="small actions-row"><Link to="/admin/items/categories">{t('categoryMapping.itemCategories')}</Link><Link to="/finance/chart-of-accounts?tab=changes">{t('categoryMapping.changesWaitingForApproval')}</Link></p>
    </section>
  );
}
