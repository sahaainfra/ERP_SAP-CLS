import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, exp } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import { whenIST, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Expense Policies (HR, part 07.12, the Config page): the limits by grade, category and city tier (a limit for a line, a per diem, a mileage rate, the amount above which a bill photo is mandatory), each with its effective dates. A new or changed
// policy is a draft until somebody else activates it (maker-checker); every change is in the history with the old and new figures. The most specific active policy in force on the day of a bill applies.
// P253: the policy being changed (`edit=`) is in the address (kept on reload); what is wrong is said in a summary before anything is sent (each line moves to its field), with the server's refusals,
// and what was typed stays; activating and retiring ask first; one action at a time; the history in India time; "Read on …" with Refresh; the links only to pages the person may open.
const TONE = { DRAFT: 'DRAFT', ACTIVE: 'COMPLETED', RETIRED: 'CANCELLED' };
const inr = (n) => (n == null || n === 0 ? '—' : `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const CATS = ['TRAVEL', 'LODGING', 'FOOD', 'LOCAL_CONVEYANCE', 'SITE_PURCHASE', 'PER_DIEM', 'MILEAGE', 'OTHER'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IDS = { grade: 'po-f-grade', category: 'po-f-category', cityTier: 'po-f-tier', limit: 'po-f-limit', perDiem: 'po-f-perdiem', mileageRate: 'po-f-mileage', receiptAbove: 'po-f-receipt', effectiveFrom: 'po-f-from', effectiveTo: 'po-f-to' };
const amountOk = (x) => String(x ?? '').trim() === '' || (Number.isFinite(Number(x)) && Number(x) >= 0);
/** What is wrong with a policy before it is saved: a grade (or *), amounts from 0, at least one figure, a start and an end not before it. Returns { field: code }. */
export function checkPolicy(v) {
  const out = {};
  if (!/^(\*|[A-Z0-9][A-Z0-9 _-]{0,19})$/.test(String(v.grade ?? '').trim())) out.grade = 'grade';
  for (const k of ['limit', 'perDiem', 'mileageRate', 'receiptAbove']) if (!amountOk(v[k])) out[k] = 'amount';
  if (!out.limit && !out.perDiem && !out.mileageRate && !out.receiptAbove && ['limit', 'perDiem', 'mileageRate'].every((k) => !(Number(v[k]) > 0)) && String(v.receiptAbove ?? '').trim() === '') out.limit = 'figure';
  if (!DAY.test(v.effectiveFrom ?? '')) out.effectiveFrom = 'from';
  else if (v.effectiveTo && (!DAY.test(v.effectiveTo) || v.effectiveTo < v.effectiveFrom)) out.effectiveTo = 'to';
  return out;
}
const editOf = () => { const n = Number(new URLSearchParams(window.location.search).get('edit')); return Number.isInteger(n) && n > 0 ? n : null; };
export default function ExpensePoliciesPage() {
  const t = useT('exp');
  const columns = useMemo(() => [
    { key: 'grade', label: t('pol.grade') },
    { key: 'category', label: t('claim.category'), value: row => row.category === '*' ? t('pol.any') : t(`cat.${row.category}`) },
    { key: 'cityTier', label: t('claim.tier'), value: row => row.cityTier === '*' ? t('pol.any') : t(`tier.${row.cityTier}`) },
    { key: 'limit', label: t('pol.limit'), type: 'money' },
    { key: 'perDiem', label: t('pol.perDiem'), type: 'money' },
    { key: 'mileageRate', label: t('pol.mileage'), type: 'money' },
    { key: 'receiptAbove', label: t('pol.receipt'), type: 'money' },
    { key: 'effectiveFrom', label: t('pol.effective'), type: 'date' },
    { key: 'status', label: t('act.status'), ...statusOptions(TONE, code => t(`pst.${code}`)) },
  ], [t]);
  usePageTitle(t('pol.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canActivate = perms.includes('hr.expense.config_approve');
  const q = useQuery({ queryKey: ['exp', 'policies'], queryFn: exp.policies, retry: false });
  const blank = { grade: 'G3', category: 'LODGING', cityTier: '*', limit: '', perDiem: '', mileageRate: '', receiptAbove: '', effectiveFrom: dayIST(0), effectiveTo: '' };
  const [v, setV] = useState(blank); const [editing, setEditing0] = useState(null); const [hist, setHist] = useState(null);
  const [error, setError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false); const opened = useRef(false);
  const setEditing = (p) => {
    setEditing0(p); writeParam('edit', p ? String(p.id) : ''); setError(null);
    setV(p ? { grade: p.grade, category: p.category, cityTier: p.cityTier, limit: p.limit ? String(p.limit) : '', perDiem: p.perDiem ? String(p.perDiem) : '', mileageRate: p.mileageRate ? String(p.mileageRate) : '', receiptAbove: p.receiptAbove == null ? '' : String(p.receiptAbove), effectiveFrom: p.effectiveFrom, effectiveTo: p.effectiveTo ?? '' } : blank);
  };
  // a reload or a shared link with `edit=` opens that policy again
  useEffect(() => { if (!q.data || opened.current) return; opened.current = true; const id = editOf(); const p = id ? q.data.find((x) => x.id === id) : null; if (p) setEditing(p); else writeParam('edit', ''); }, [q.data]);
  if (q.error?.status === 403) return <NoPermission what={t('pol.title')} permission="hr.expense.configure" />;
  /** One action at a time; its result said above the list. */
  const act = async (key, fn, done, onError = setRowError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setRowError(null); setNote(null);
    try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['exp'] }); return true; } catch (e) { onError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const labels = { grade: t('pol.grade'), category: t('claim.category'), cityTier: t('claim.tier'), limit: t('pol.limit'), perDiem: t('pol.perDiem'), mileageRate: t('pol.mileage'), receiptAbove: t('pol.receipt'), effectiveFrom: t('pol.from'), effectiveTo: t('pol.to') };
  const save = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    setNote(null);
    const local = checkPolicy(v);
    if (Object.keys(local).length) { setError({ form: t('pol.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`pol.check.${m}`)])) }); return; }
    setError(null);
    const body = { ...(editing ? { id: editing.id, version: editing.rowVersion } : {}), grade: v.grade.trim() || '*', category: v.category, cityTier: v.cityTier, limit: Number(v.limit || 0), perDiem: Number(v.perDiem || 0), mileageRate: Number(v.mileageRate || 0), receiptAbove: v.receiptAbove === '' ? null : Number(v.receiptAbove), effectiveFrom: v.effectiveFrom, effectiveTo: v.effectiveTo || null };
    if (await act('save', () => exp.savePolicy(body), t('pol.saved'), setError)) setEditing(null);
  };
  const ask = (text, key, fn, done) => { if (window.confirm(text)) act(key, fn, done); };
  const nameOf = (p) => `${p.grade} · ${p.category === '*' ? t('pol.any') : t(`cat.${p.category}`)} · ${p.cityTier === '*' ? t('pol.any') : t(`tier.${p.cityTier}`)}`;
  const openHistory = (p) => act(`history-${p.id}`, async () => setHist({ id: p.id, name: nameOf(p), rows: await exp.policyHistory(p.id) }), null);
  return (
    <section aria-labelledby="po-title" data-testid="policies" className="hr-cls hr-workspace">
      <PageHeader id="po-title" title={t('pol.title')} />
      {rowError?.form && <p className="field-error" role="alert" data-testid="po-error">{rowError.form}{rowError.fields ? ` ${Object.values(rowError.fields).join('; ')}` : ''}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="po-note">{note}</p>}
      <AsOf query={q} t={t} testid="po-asof" />
      {q.isPending ? <Skeleton label={t('pol.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.length === 0 ? <EmptyState title={t('pol.none')} message={t('pol.noneHint')} /> : (
        <PlainTable title={t('pol.title')} rows={q.data} testId="po-table" actions={t('act.actions')} columns={columns}>
          {(p) => (
              <tr key={p.id} data-testid="po-row" data-status={p.status} data-id={p.id}>
                <th scope="row" data-label={t('pol.grade')}>{p.grade}</th><td data-label={t('claim.category')}>{p.category === '*' ? t('pol.any') : t(`cat.${p.category}`)}</td><td data-label={t('claim.tier')}>{p.cityTier === '*' ? t('pol.any') : t(`tier.${p.cityTier}`)}</td>
                <td data-label={t('pol.limit')}>{inr(p.limit)}</td><td data-label={t('pol.perDiem')}>{inr(p.perDiem)}</td><td data-label={t('pol.mileage')}>{inr(p.mileageRate)}</td><td data-label={t('pol.receipt')}>{p.receiptAbove == null ? t('pol.default') : inr(p.receiptAbove)}</td>
                <td data-label={t('pol.effective')}>{p.effectiveFrom}{p.effectiveTo ? ` → ${p.effectiveTo}` : ''}</td><td data-label={t('act.status')}><StatusBadge status={TONE[p.status]} label={t(`pst.${p.status}`)} /></td>
                <td data-label={t('act.actions')}><div className="actions-row">
                  <button type="button" className="btn btn-small" onClick={() => setEditing(p)} aria-label={`${t('act.edit')}: ${nameOf(p)}`} data-testid="po-edit"><Truncate text={t('act.edit')} /></button>
                  {canActivate && p.status === 'DRAFT' && <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy)} aria-busy={busy === `activate-${p.id}`} onClick={() => ask(t('pol.activateAsk', { name: nameOf(p) }), `activate-${p.id}`, () => exp.policyAct(p.id, 'activate'), t('pol.activated'))} data-testid="po-activate"><Truncate text={busy === `activate-${p.id}` ? t('claim.working') : t('pol.activate')} /></button>}
                  {canActivate && p.status === 'ACTIVE' && <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `retire-${p.id}`} onClick={() => ask(t('pol.retireAsk', { name: nameOf(p) }), `retire-${p.id}`, () => exp.policyAct(p.id, 'retire'), t('pol.retired'))} data-testid="po-retire"><Truncate text={busy === `retire-${p.id}` ? t('claim.working') : t('pol.retire')} /></button>}
                  <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => openHistory(p)} aria-label={`${t('act.history')}: ${nameOf(p)}`} data-testid="po-history"><Truncate text={t('act.history')} /></button>
                </div></td>
              </tr>)}
        </PlainTable>
      )}
      {hist && <div className="mdm-panel" data-testid="po-history-panel"><h3>{t('act.history')}: {hist.name}</h3><ul className="mdm-list">{hist.rows.map((h, i) => <li key={i}><span className="muted small">{whenIST(h.at)}</span> {h.action} · {h.by}{h.old ? ` · ${JSON.stringify(h.old)} → ${JSON.stringify(h.new)}` : ''}</li>)}</ul><div className="actions"><button type="button" className="btn" onClick={() => setHist(null)} data-testid="po-history-close"><Truncate text={t('act.close')} /></button></div></div>}
      <form className="mdm-panel mdm-fields" noValidate onSubmit={save} data-testid="po-form" aria-label={editing ? `${t('act.edit')}: ${nameOf(editing)}` : t('pol.new')}>
        <h3>{editing ? `${t('act.edit')}: ${nameOf(editing)}` : t('pol.new')}</h3>
        <div className="hr-full" data-testid="po-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.grade, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="po-summary" /></div>
        <Field label={labels.grade} name="grade" error={error} hint={t('pol.gradeHint')}><input id={IDS.grade} value={v.grade} maxLength={20} onChange={(e) => setV({ ...v, grade: e.target.value.toUpperCase() })} required data-testid="po-grade" /></Field>
        <Field label={labels.category} name="category" error={error}><select id={IDS.category} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} data-testid="po-category"><option value="*">{t('pol.any')}</option>{CATS.map((x) => <option key={x} value={x}>{t(`cat.${x}`)}</option>)}</select></Field>
        <Field label={labels.cityTier} name="cityTier" error={error}><select id={IDS.cityTier} value={v.cityTier} onChange={(e) => setV({ ...v, cityTier: e.target.value })} data-testid="po-tier"><option value="*">{t('pol.any')}</option>{['T1', 'T2', 'T3'].map((x) => <option key={x} value={x}>{t(`tier.${x}`)}</option>)}</select></Field>
        <Field label={labels.limit} name="limit" error={error} hint={t('pol.limitHint')}><input id={IDS.limit} type="number" min="0" step="0.01" value={v.limit} onChange={(e) => setV({ ...v, limit: e.target.value })} data-testid="po-limit" /></Field>
        <Field label={labels.perDiem} name="perDiem" error={error}><input id={IDS.perDiem} type="number" min="0" step="0.01" value={v.perDiem} onChange={(e) => setV({ ...v, perDiem: e.target.value })} data-testid="po-perdiem" /></Field>
        <Field label={labels.mileageRate} name="mileageRate" error={error}><input id={IDS.mileageRate} type="number" min="0" step="0.01" value={v.mileageRate} onChange={(e) => setV({ ...v, mileageRate: e.target.value })} data-testid="po-mileage" /></Field>
        <Field label={labels.receiptAbove} name="receiptAbove" error={error} hint={t('pol.receiptHint')}><input id={IDS.receiptAbove} type="number" min="0" step="0.01" value={v.receiptAbove} onChange={(e) => setV({ ...v, receiptAbove: e.target.value })} data-testid="po-receipt" /></Field>
        <Field label={labels.effectiveFrom} name="effectiveFrom" error={error}><input id={IDS.effectiveFrom} type="date" value={v.effectiveFrom} onChange={(e) => setV({ ...v, effectiveFrom: e.target.value })} required data-testid="po-from" /></Field>
        <Field label={labels.effectiveTo} name="effectiveTo" error={error}><input id={IDS.effectiveTo} type="date" value={v.effectiveTo} onChange={(e) => setV({ ...v, effectiveTo: e.target.value })} data-testid="po-to" /></Field>
        <ActionBar>{editing && <button type="button" className="btn" onClick={() => setEditing(null)} data-testid="po-close"><Truncate text={t('act.close')} /></button>}<button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="po-save"><Truncate text={busy === 'save' ? t('claim.working') : t('act.save')} /></button></ActionBar>
      </form>
      <p className="small hr-links" data-testid="po-links">{perms.includes('hr.expense.report') && <><Link to="/expenses/analysis"><Truncate text={t('ana.title')} /></Link> · </>}<Link to="/expenses"><Truncate text={t('my.title')} /></Link></p>
    </section>
  );
}
