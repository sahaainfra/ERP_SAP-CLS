import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { lv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Leave Types & Rules (HR, part 07.07, FR-01 and FR-02): the types a company grants (casual, sick, earned, maternity, paternity, comp-off, bereavement, leave without pay) and the rules of each: the yearly quota and how it accrues, pro-rata
// for joiners, carry-forward and encashment limits, the least service, the longest run, a certificate after some days, the sandwich rule, half days, advance leave, the genders and employment categories it is for. HR changes them here
// (each change is audited); a change applies from the next application and the next accrual.
// P219: the type open for editing is in the address (`edit=<code>`, `edit=new`), so a reload or a shared link opens the same form; what is wrong is said in a summary at the top before anything is sent (the
// code, the name, each number in its range, the limits not above the quota), each line a link to its field, with the server's refusals (a change made meanwhile by someone else included) in the same summary;
// what was typed stays; Save says it is working and cannot be pressed twice; those who only read (payroll, audit) see the rules without New or Edit; the labels in en, hi and te; 44 px targets.
const NUM = ['quota', 'carryForwardMax', 'encashMax', 'minServiceDays', 'maxConsecutive', 'documentAfterDays', 'advanceMax', 'expiryDays'];
const REQUIRED = new Set(['quota', 'carryForwardMax', 'minServiceDays', 'advanceMax']);
const MAX = { quota: 366, carryForwardMax: 366, encashMax: 366, minServiceDays: 3650, maxConsecutive: 366, documentAfterDays: 366, advanceMax: 366, expiryDays: 3650 };
const BOOL = ['proRata', 'encashable', 'sandwich', 'allowHalfDay', 'special'];
const ACCRUAL = ['NONE', 'ANNUAL', 'QUARTERLY', 'MONTHLY'];
/** What is wrong with a leave type before it is saved: a code of 2 to 10 capital letters, digits or _ (a new type), a name of at least 2 characters, each number from 0 to its limit in half days, and the
 * carry-forward and encashment limits not above the yearly quota (where the type has one). */
export function checkType(e) {
  const out = {};
  if (!e.id && !/^[A-Z0-9_]{2,10}$/.test(e.code ?? '')) out.code = 'code';
  if ((e.name ?? '').trim().length < 2) out.name = 'name';
  for (const k of NUM) {
    const raw = e.rules[k];
    if (raw === '' || raw == null) { if (REQUIRED.has(k)) out[k] = 'required'; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > MAX[k] || Math.round(n * 2) !== n * 2) out[k] = 'range';
  }
  const quota = Number(e.rules.quota);
  if (!out.quota && quota > 0) for (const k of ['carryForwardMax', 'encashMax']) if (!out[k] && e.rules[k] !== '' && e.rules[k] != null && Number(e.rules[k]) > quota && e.rules.accrual !== 'NONE') out[k] = 'aboveQuota';
  return out;
}
const blankType = () => ({ id: null, code: '', name: '', paid: true, status: 'ACTIVE', rules: { quota: 0, accrual: 'NONE', proRata: true, carryForwardMax: 0, encashable: false, encashMax: null, minServiceDays: 0, maxConsecutive: null, documentAfterDays: null, sandwich: false, allowHalfDay: true, advanceMax: 0, special: false, genders: [], categories: [], expiryDays: null } });
const editOf = (t) => ({ id: t.id, version: t.rowVersion, code: t.code, name: t.name, paid: t.paid, status: t.status, rules: { ...t.rules } });
export default function LeaveTypesPage() {
  const tt = useT('hr');
  const columns = useMemo(() => [
    { key: 'code', label: tt('leaveTypes.code') },
    { key: 'name', label: tt('leaveTypes.name') },
    { key: 'paid', label: tt('leaveTypes.paid'), type: 'yes/no' },
    { key: 'quota', label: tt('leaveTypes.quotaDays'), type: 'number', value: row => row.rules.quota },
    { key: 'accrual', label: tt('leaveTypes.accrual'), value: row => tt(`leaveTypes.acc.${row.rules.accrual}`) },
    { key: 'carryForwardMax', label: tt('leaveTypes.carryForwardDays'), type: 'number', value: row => row.rules.carryForwardMax },
    { key: 'status', label: tt('leaveTypes.status'), type: 'status', order: ['ACTIVE', 'INACTIVE'], labels: { ACTIVE: tt('leaveTypes.inUse'), INACTIVE: tt('leaveTypes.notInUse') } },
  ], [tt]);
  usePageTitle(tt('leaveTypes.leaveTypesRules'));
  const qc = useQueryClient();
  const session = useSession();
  const canEdit = (session.data?.permissions ?? []).includes('lv.type.edit');
  const q = useQuery({ queryKey: ['lv', 'types-all'], queryFn: lv.types, retry: false });
  const [want, setWant] = useState(() => new URLSearchParams(window.location.search).get('edit') ?? '');
  useEffect(() => { const back = () => setWant(new URLSearchParams(window.location.search).get('edit') ?? ''); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  // the type named in the address opens once the types have come (and again when Back changes it)
  useEffect(() => {
    if (!canEdit || !q.data) return;
    if (!want) { setEdit(null); return; }
    if (edit && (want === 'new' ? !edit.id : edit.code === want)) return;
    const found = q.data.find((x) => x.code === want);
    setEdit(want === 'new' ? blankType() : found ? editOf(found) : null);
  }, [want, q.data, canEdit]);
  if (q.error?.status === 403) return <NoPermission what={tt('leaveTypes.leaveTypes')} permission="lv.type.view" />;
  const open = (t) => { setNote(null); setError(null); setEdit(t ? editOf(t) : blankType()); const k = t ? t.code : 'new'; setWant(k); writeParam('edit', k); };
  const close = () => { setEdit(null); setError(null); setWant(''); writeParam('edit', ''); };
  const setRule = (k, v) => setEdit((e) => ({ ...e, rules: { ...e.rules, [k]: v } }));
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const labelOf = (k) => (NUM.includes(k) ? tt(`leaveTypes.num.${k}`) : k === 'code' ? tt('leaveTypes.code') : k === 'name' ? tt('leaveTypes.name') : k);
  const save = async () => {
    if (busy) return;
    const local = checkType(edit);
    if (Object.keys(local).length) { setError({ form: tt('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, tt(`leaveTypes.check.${m}`, { max: MAX[k] ?? '' })])) }); return; }
    setError(null); setBusy(true);
    const rules = { ...edit.rules, ...Object.fromEntries(NUM.map((k) => [k, REQUIRED.has(k) ? Number(edit.rules[k] ?? 0) : num(edit.rules[k])])) };
    try {
      if (edit.id) await lv.updateType(edit.id, { name: edit.name.trim(), paid: edit.paid, rules, status: edit.status, version: edit.version });
      else await lv.createType({ code: edit.code, name: edit.name.trim(), paid: edit.paid, rules, status: edit.status });
      setNote(tt('leaveTypes.saved', { name: edit.name.trim() })); setEdit(null); setWant(''); writeParam('edit', ''); qc.invalidateQueries({ queryKey: ['lv'] });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const fieldId = (k) => `lt-f-${k}`;
  return (
    <section aria-labelledby="lt-title" data-testid="leave-types" className="hr-cls hr-workspace">
      <PageHeader id="lt-title" title={tt('leaveTypes.leaveTypesRules')} />
      {note && <p className="mdm-banner" role="status" data-testid="lt-note">{note}</p>}
      {canEdit && <div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => open(null)} data-testid="lt-new"><Truncate text={tt('leaveTypes.newLeaveType')} /></button></div>}
      {q.data && <p className="muted small hr-asof" data-testid="lt-asof">{tt('leaveTypes.typesRead', { n: q.data.length, ...readAt(q.dataUpdatedAt) })}</p>}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={tt('leaveTypes.loadingTheTypes')} rows={4} /> : (
        <PlainTable title={tt('leaveTypes.leaveTypes')} rows={q.data} columns={columns} testId="lt-table" actions={canEdit && tt('leaveTypes.actions')}>
          {(t) => (
            <tr key={t.id} data-testid="lt-row" data-code={t.code}><th scope="row" data-label={tt('leaveTypes.code')}>{t.code}</th><td data-label={tt('leaveTypes.name')}><Truncate text={t.name} /></td><td data-label={tt('leaveTypes.paid')}>{t.paid ? tt('leaveTypes.paid') : tt('leaveTypes.unpaid')}</td><td className="num" data-label={tt('leaveTypes.quotaDays')}>{t.rules.quota}</td><td data-label={tt('leaveTypes.accrual')}>{tt(`leaveTypes.acc.${t.rules.accrual}`)}</td><td className="num" data-label={tt('leaveTypes.carryForwardDays')}>{t.rules.carryForwardMax}</td><td data-label={tt('leaveTypes.status')}>{t.status === 'ACTIVE' ? tt('leaveTypes.inUse') : tt('leaveTypes.notInUse')}</td>
              {canEdit && <td data-label={tt('leaveTypes.actions')}><button type="button" className="btn btn-small" disabled={busy} onClick={() => open(t)} aria-label={tt('leaveTypes.editRow', { code: t.code })} data-testid="lt-edit"><Truncate text={tt('leaveTypes.edit')} /></button></td>}</tr>)}
        </PlainTable>
      )}
      {edit && (
        <form className="mdm-panel" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-label={tt('leaveTypes.leaveType')} data-testid="lt-form">
          <h2>{edit.id ? edit.code : tt('leaveTypes.newLeaveType')}</h2>
          <div data-testid="lt-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fieldId(k.replace(/^rules\./, '')), labelOf(k.replace(/^rules\./, '')), m])} correlationId={error?.correlationId} correlationLabel={tt('newRequisition.correlationId')} testid="lt-summary" /></div>
          {!edit.id && <Field label={tt('leaveTypes.codeHint')} name="code" error={error}><input id={fieldId('code')} value={edit.code} maxLength={10} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} data-testid="lt-code" /></Field>}
          <Field label={tt('leaveTypes.name')} name="name" error={error}><input id={fieldId('name')} value={edit.name} maxLength={80} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-testid="lt-name" /></Field>
          <label className="check"><input type="checkbox" checked={edit.paid} onChange={(e) => setEdit({ ...edit, paid: e.target.checked })} data-testid="lt-paid" />{' '}{tt('leaveTypes.paidLeave')}</label>
          <Field label={tt('leaveTypes.accrual')} name="accrual" error={error}><select id={fieldId('accrual')} value={edit.rules.accrual} onChange={(e) => setRule('accrual', e.target.value)} data-testid="lt-accrual">{ACCRUAL.map((k) => <option key={k} value={k}>{tt(`leaveTypes.accLong.${k}`)}</option>)}</select></Field>
          {NUM.map((k) => <Field key={k} label={tt(`leaveTypes.num.${k}`)} name={k} error={error?.fields?.[`rules.${k}`] ? { fields: { [k]: error.fields[`rules.${k}`] } } : error}><input id={fieldId(k)} type="number" min="0" max={MAX[k]} step="0.5" value={edit.rules[k] ?? ''} onChange={(e) => setRule(k, e.target.value)} data-testid={`lt-${k}`} /></Field>)}
          {BOOL.map((k) => <label key={k} className="check"><input type="checkbox" checked={Boolean(edit.rules[k])} onChange={(e) => setRule(k, e.target.checked)} data-testid={`lt-${k}`} /> {tt(`leaveTypes.bool.${k}`)}</label>)}
          <Field label={tt('leaveTypes.for')} name="genders" error={error}><select id={fieldId('genders')} value={edit.rules.genders[0] ?? ''} onChange={(e) => setRule('genders', e.target.value ? [e.target.value] : [])} data-testid="lt-gender"><option value="">{tt('leaveTypes.everyone')}</option><option value="FEMALE">{tt('leaveTypes.women')}</option><option value="MALE">{tt('leaveTypes.men')}</option></select></Field>
          <Field label={tt('leaveTypes.status')} name="status" error={error}><select id={fieldId('status')} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })} data-testid="lt-status"><option value="ACTIVE">{tt('leaveTypes.inUse')}</option><option value="INACTIVE">{tt('leaveTypes.notInUse')}</option></select></Field>
          <ActionBar><button type="button" className="btn" onClick={close} data-testid="lt-close"><Truncate text={tt('leaveTypes.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="lt-save"><Truncate text={busy ? tt('requisition.working') : tt('leaveTypes.save')} /></button></ActionBar>
        </form>
      )}
      <p className="small hr-links"><Link to="/leave/balances"><Truncate text={tt('leaveTypes.leaveBalanceReport')} /></Link></p>
    </section>
  );
}
