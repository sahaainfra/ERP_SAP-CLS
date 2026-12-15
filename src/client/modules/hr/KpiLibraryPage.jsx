import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, perf } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import { useAddressTab, whenIST } from './hrAddress.js';
import './hr-pages.css';

// KPI Library & Cycles (HR, part 07.11, FR-01 and the Config page): the KPIs (a metric the system computes, a target, a direction, a weight, who it applies to, effective dates) and the review cycles. A KPI that is new or changed is a draft until
// a second person activates it; the history of each KPI is the audit trail. HR opens and closes cycles and runs the daily computation on demand.
// P246: the KPIs and the cycles are two tabs (`tab=` in the address, kept on reload); each form checks itself before anything is sent and says what is wrong in its own summary (each line moves to
// its field) with the server's refusals, keeping what was typed; activating, retiring, opening and closing ask first; one action at a time; the history in India time; "Read on …" with Refresh.
const KTONE = { DRAFT: 'DRAFT', ACTIVE: 'COMPLETED', RETIRED: 'CANCELLED' };
const CTONE = { DRAFT: 'DRAFT', OPEN: 'ACTIVE', CLOSED: 'CLOSED' };
const TABS = [['kpis', 'kpi.library'], ['cycles', 'kpi.cycles']];
const CODE = /^[A-Z0-9_-]{2,30}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const csv = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const KIDS = { code: 'kl-f-code', name: 'kl-f-name', nameHi: 'kl-f-namehi', formulaRef: 'kl-f-metric', direction: 'kl-f-direction', target: 'kl-f-target', weight: 'kl-f-weight', effectiveFrom: 'kl-f-from', effectiveTo: 'kl-f-to', designations: 'kl-f-desig', departments: 'kl-f-dept' };
const CIDS = { code: 'cy-f-code', name: 'cy-f-name', kind: 'cy-f-kind', startDate: 'cy-f-start', endDate: 'cy-f-end', selfDue: 'cy-f-due', seniorFromLevel: 'cy-f-senior' };
/** What is wrong with a KPI before it is saved (the server's own rules): a code of 2 to 30 letters, digits, - or _, a name, a target from 0, a whole-number weight from 1 to 100, a start and an end not before it. */
export function checkKpi(k) {
  const out = {};
  if (!CODE.test(String(k.code ?? '').trim().toUpperCase())) out.code = 'code';
  if ((k.name ?? '').trim().length < 2) out.name = 'name';
  if (String(k.target).trim() === '' || !(Number(k.target) >= 0)) out.target = 'target';
  const w = Number(k.weight); if (!Number.isInteger(w) || w < 1 || w > 100) out.weight = 'weight';
  if (!DAY.test(k.effectiveFrom ?? '')) out.effectiveFrom = 'from';
  else if (k.effectiveTo && k.effectiveTo < k.effectiveFrom) out.effectiveTo = 'to';
  return out;
}
/** What is wrong with a cycle before it is saved: a code, a name, a start, an end after it, a senior grade from 1 to 20. */
export function checkCycle(c) {
  const out = {};
  if (!CODE.test(String(c.code ?? '').trim().toUpperCase())) out.code = 'code';
  if ((c.name ?? '').trim().length < 2) out.name = 'name';
  if (!DAY.test(c.startDate ?? '')) out.startDate = 'from';
  else if (!DAY.test(c.endDate ?? '') || c.endDate <= c.startDate) out.endDate = 'end';
  const s = Number(c.seniorFromLevel); if (!Number.isInteger(s) || s < 1 || s > 20) out.seniorFromLevel = 'senior';
  return out;
}
export default function KpiLibraryPage() {
  const t = useT('prf');
  const kpiColumns = useMemo(() => [
    { key: 'code', label: t('kpi.code') },
    { key: 'name', label: t('kpi.name') },
    { key: 'metricLabel', label: t('kpi.metric') },
    { key: 'target', label: t('my.target'), type: 'number' },
    { key: 'weight', label: t('my.weight'), type: 'number' },
    { key: 'appliesTo', label: t('kpi.appliesTo'), value: row => row.appliesTo.all ? t('setup.everyone') : [...(row.appliesTo.designationCodes ?? []), ...(row.appliesTo.departmentCodes ?? [])].join(', ') },
    { key: 'status', label: t('s.status'), ...statusOptions(KTONE, code => t(`kpi.st.${code}`)) },
  ], [t]);
  const cycleColumns = useMemo(() => [
    { key: 'code', label: t('kpi.code') },
    { key: 'name', label: t('kpi.name') },
    { key: 'startDate', label: t('cyc.period'), type: 'date' },
    { key: 'reviews', label: t('rvl.title'), type: 'number' },
    { key: 'status', label: t('s.status'), ...statusOptions(CTONE, code => t(`cyc.st.${code}`)) },
  ], [t]);
  usePageTitle(t('kpi.title'));
  const qc = useQueryClient();
  const session = useSession();
  const canActivate = (session.data?.permissions ?? []).includes('hr.perf.config_approve');
  const kpis = useQuery({ queryKey: ['perf', 'kpis'], queryFn: perf.kpis, retry: false });
  const metrics = useQuery({ queryKey: ['perf', 'metrics'], queryFn: perf.metrics, retry: false });
  const cycles = useQuery({ queryKey: ['perf', 'cycles'], queryFn: perf.cycles, retry: false });
  const [tab0, setTab] = useAddressTab('kpis');
  const tab = TABS.some(([k]) => k === tab0) ? tab0 : 'kpis';
  const [kError, setKError] = useState(null); const [cError, setCError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null); const [hist, setHist] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const blank = { code: '', name: '', nameHi: '', formulaRef: 'TASK_ONTIME_PCT', direction: 'HIGHER', target: '80', weight: '20', all: true, designations: '', departments: '', effectiveFrom: dayIST(0), effectiveTo: '' };
  const [k, setK] = useState(blank); const [editing, setEditing] = useState(null);
  const cBlank = { code: '', name: '', kind: 'ANNUAL', startDate: `${dayIST(0).slice(0, 4)}-04-01`, endDate: `${Number(dayIST(0).slice(0, 4)) + 1}-03-31`, selfDue: '', seniorFromLevel: '7' };
  const [c, setC] = useState(cBlank);
  if (kpis.error?.status === 403) return <NoPermission what={t('kpi.title')} permission="hr.perf.configure" />;
  const kLabels = { code: t('kpi.code'), name: t('kpi.name'), nameHi: t('setup.titleHi'), formulaRef: t('kpi.metric'), direction: t('kpi.direction'), target: t('my.target'), weight: t('my.weight'), effectiveFrom: t('kpi.from'), effectiveTo: t('kpi.to'), designations: t('setup.designations'), departments: t('kpi.departments') };
  const cLabels = { code: t('kpi.code'), name: t('kpi.name'), kind: t('cyc.kind'), startDate: t('kpi.from'), endDate: t('kpi.to'), selfDue: t('cyc.selfDue'), seniorFromLevel: t('cyc.senior') };
  /** One action at a time; resolves true when the server took it. */
  const run = async (key, fn, done, onError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setNote(null); setRowError(null);
    try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['perf'] }); return true; } catch (e) { onError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const ask = (msg, key, fn, done) => { if (window.confirm(msg)) run(key, fn, done, setRowError); };
  const saveKpi = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkKpi(k);
    if (Object.keys(local).length) { setNote(null); setKError({ form: t('kpi.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([f, m]) => [f, t(`kpi.check.${m}`)])) }); return; }
    setKError(null);
    const body = { ...(editing ? { id: editing.id, version: editing.rowVersion } : {}), code: k.code.trim().toUpperCase(), name: k.name.trim(), nameHi: k.nameHi.trim() || null, formulaRef: k.formulaRef, direction: k.direction, target: Number(k.target), weight: Number(k.weight), appliesTo: { ...(k.all ? { all: true } : {}), ...(csv(k.designations).length ? { designationCodes: csv(k.designations) } : {}), ...(csv(k.departments).length ? { departmentCodes: csv(k.departments) } : {}) }, effectiveFrom: k.effectiveFrom, effectiveTo: k.effectiveTo || null };
    if (await run('kpi', () => perf.saveKpi(body), t('kpi.saved'), setKError)) { setK(blank); setEditing(null); }
  };
  const saveCycle = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkCycle(c);
    if (Object.keys(local).length) { setNote(null); setCError({ form: t('kpi.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([f, m]) => [f, t(`cyc.check.${m}`)])) }); return; }
    setCError(null);
    if (await run('cycle', () => perf.saveCycle({ code: c.code.trim().toUpperCase(), name: c.name.trim(), kind: c.kind, startDate: c.startDate, endDate: c.endDate, selfDue: c.selfDue || null, seniorFromLevel: Number(c.seniorFromLevel) }), t('cyc.saved'), setCError)) setC({ ...c, code: '', name: '' });
  };
  const edit = (x) => { setEditing(x); setKError(null); setK({ code: x.code, name: x.name, nameHi: x.nameHi ?? '', formulaRef: x.formulaRef, direction: x.direction, target: String(x.target), weight: String(x.weight), all: Boolean(x.appliesTo.all), designations: (x.appliesTo.designationCodes ?? []).join(', '), departments: (x.appliesTo.departmentCodes ?? []).join(', '), effectiveFrom: x.effectiveFrom, effectiveTo: x.effectiveTo ?? '' }); document.getElementById(KIDS.name)?.focus(); };
  const showHistory = async (x) => { setRowError(null); try { setHist({ code: x.code, rows: await perf.kpiHistory(x.id) }); } catch (e) { setRowError(errorInfo(e)); } };
  const summary = (error, ids, labels, testid) => <div className="hr-full" data-testid={`${testid}-wrap`}><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([f, m]) => [ids[f] ?? Object.values(ids)[0], labels[f] ?? f, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} /></div>;
  const label = (key, text) => (busy === key ? t('goal.working') : text);
  return (
    <section aria-labelledby="kl-title" data-testid="kpi-library" className="hr-cls hr-workspace">
      <PageHeader id="kl-title" title={t('kpi.title')} />
      <div className="op-tabs" role="tablist" aria-label={t('kpi.title')}>{TABS.map(([key, l]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab(key)} data-testid={`kl-tab-${key}`}><Truncate text={t(l)} /></button>)}</div>
      {rowError?.form && <p className="field-error" role="alert" data-testid="kl-error">{rowError.form}{rowError.fields ? ` ${Object.values(rowError.fields).join('; ')}` : ''}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="kl-note">{note}</p>}
      {tab === 'kpis' ? (
        <div role="tabpanel" aria-label={t('kpi.library')}>
          <h2 className={kpis.data?.length ? 'sr-only' : undefined}>{t('kpi.library')}</h2>
          <AsOf query={kpis} t={t} testid="kl-asof" />
          {kpis.isPending ? <Skeleton label={t('kpi.library')} rows={3} /> : kpis.isError ? <ErrorState error={kpis.error} onRetry={kpis.refetch} /> : kpis.data.length === 0 ? <EmptyState title={t('kpi.none')} message={t('kpi.noneHint')} /> : (
            <PlainTable title={t('kpi.library')} rows={kpis.data} testId="kl-table" actions={t('act.actions')} columns={kpiColumns}>
              {(x) => (
                  <tr key={x.id} data-testid="kl-row" data-code={x.code} data-status={x.status}>
                    <th scope="row" data-label={t('kpi.code')}>{x.code}</th><td data-label={t('kpi.name')}><Truncate text={x.name} /></td><td data-label={t('kpi.metric')}><Truncate text={x.metricLabel} /></td><td data-label={t('my.target')}>{x.target}{x.direction === 'LOWER' ? ` (${t('my.lower')})` : ''}</td><td data-label={t('my.weight')}>{x.weight}%</td>
                    <td data-label={t('kpi.appliesTo')}>{x.appliesTo.all ? t('setup.everyone') : [...(x.appliesTo.designationCodes ?? []), ...(x.appliesTo.departmentCodes ?? [])].join(', ') || '—'}</td>
                    <td data-label={t('s.status')}><StatusBadge status={KTONE[x.status]} label={t(`kpi.st.${x.status}`)} /></td>
                    <td data-label={t('act.actions')}><div className="actions-row">
                      <button type="button" className="btn btn-small" onClick={() => edit(x)} aria-label={`${t('act.edit')}: ${x.code}`} data-testid="kl-edit"><Truncate text={t('act.edit')} /></button>
                      {canActivate && x.status === 'DRAFT' && <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy)} aria-busy={busy === `activate-${x.id}`} onClick={() => ask(t('kpi.activateAsk', { code: x.code }), `activate-${x.id}`, () => perf.kpiAct(x.id, 'activate'), t('kpi.activated'))} data-testid="kl-activate"><Truncate text={label(`activate-${x.id}`, t('kpi.activate'))} /></button>}
                      {canActivate && x.status === 'ACTIVE' && <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `retire-${x.id}`} onClick={() => ask(t('kpi.retireAsk', { code: x.code }), `retire-${x.id}`, () => perf.kpiAct(x.id, 'retire'), t('kpi.retired'))} data-testid="kl-retire"><Truncate text={label(`retire-${x.id}`, t('kpi.retire'))} /></button>}
                      <button type="button" className="btn btn-small" onClick={() => showHistory(x)} aria-label={`${t('ses.history')}: ${x.code}`} data-testid="kl-history"><Truncate text={t('ses.history')} /></button>
                    </div></td>
                  </tr>)}
            </PlainTable>
          )}
          {hist && <div className="mdm-panel" data-testid="kl-history-panel"><h3>{t('ses.history')}: {hist.code}</h3><ul className="mdm-list">{hist.rows.map((h, i) => <li key={i}><span className="muted small">{whenIST(h.at)}</span> {h.action} · {h.by}{h.old ? ` · ${JSON.stringify(h.old)} → ${JSON.stringify(h.new)}` : ''}</li>)}</ul><div className="actions"><button type="button" className="btn" onClick={() => setHist(null)} data-testid="kl-history-close"><Truncate text={t('act.close')} /></button></div></div>}
          <form className="mdm-panel mdm-fields" noValidate onSubmit={saveKpi} data-testid="kl-form" aria-label={editing ? `${t('act.edit')}: ${editing.code}` : t('kpi.new')}>
            <h3>{editing ? `${t('act.edit')}: ${editing.code}` : t('kpi.new')}</h3>
            {summary(kError, KIDS, kLabels, 'kl-summary')}
            <Field label={kLabels.code} name="code" error={kError} hint={t('kpi.codeHint')}><input id={KIDS.code} value={k.code} maxLength={30} disabled={Boolean(editing)} onChange={(e) => setK({ ...k, code: e.target.value.toUpperCase() })} required data-testid="kl-code" /></Field>
            <Field label={kLabels.name} name="name" error={kError}><input id={KIDS.name} value={k.name} maxLength={120} onChange={(e) => setK({ ...k, name: e.target.value })} required data-testid="kl-name" /></Field>
            <Field label={kLabels.nameHi} name="nameHi" error={kError}><input id={KIDS.nameHi} value={k.nameHi} maxLength={120} onChange={(e) => setK({ ...k, nameHi: e.target.value })} data-testid="kl-namehi" /></Field>
            <Field label={kLabels.formulaRef} name="formulaRef" error={kError}><select id={KIDS.formulaRef} value={k.formulaRef} onChange={(e) => setK({ ...k, formulaRef: e.target.value })} data-testid="kl-metric">{(metrics.data ?? []).map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select></Field>
            <Field label={kLabels.direction} name="direction" error={kError}><select id={KIDS.direction} value={k.direction} onChange={(e) => setK({ ...k, direction: e.target.value })} data-testid="kl-direction"><option value="HIGHER">{t('kpi.higher')}</option><option value="LOWER">{t('kpi.lower')}</option></select></Field>
            <Field label={kLabels.target} name="target" error={kError}><input id={KIDS.target} type="number" min="0" step="any" value={k.target} onChange={(e) => setK({ ...k, target: e.target.value })} required data-testid="kl-target" /></Field>
            <Field label={`${kLabels.weight} (%)`} name="weight" error={kError}><input id={KIDS.weight} type="number" min="1" max="100" step="1" value={k.weight} onChange={(e) => setK({ ...k, weight: e.target.value })} required data-testid="kl-weight" /></Field>
            <label className="check"><input type="checkbox" checked={k.all} onChange={(e) => setK({ ...k, all: e.target.checked })} data-testid="kl-all" /> {t('setup.everyone')}</label>
            <Field label={kLabels.designations} name="designations" error={kError} hint={t('setup.csvHint')}><input id={KIDS.designations} value={k.designations} onChange={(e) => setK({ ...k, designations: e.target.value })} data-testid="kl-desig" /></Field>
            <Field label={kLabels.departments} name="departments" error={kError} hint={t('setup.csvHint')}><input id={KIDS.departments} value={k.departments} onChange={(e) => setK({ ...k, departments: e.target.value })} data-testid="kl-dept" /></Field>
            <Field label={kLabels.effectiveFrom} name="effectiveFrom" error={kError}><input id={KIDS.effectiveFrom} type="date" value={k.effectiveFrom} onChange={(e) => setK({ ...k, effectiveFrom: e.target.value })} required data-testid="kl-from" /></Field>
            <Field label={kLabels.effectiveTo} name="effectiveTo" error={kError}><input id={KIDS.effectiveTo} type="date" value={k.effectiveTo} onChange={(e) => setK({ ...k, effectiveTo: e.target.value })} data-testid="kl-to" /></Field>
            <ActionBar>{editing && <button type="button" className="btn" onClick={() => { setEditing(null); setK(blank); setKError(null); }} data-testid="kl-close"><Truncate text={t('act.close')} /></button>}<button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'kpi'} data-testid="kl-save"><Truncate text={label('kpi', t('act.save'))} /></button></ActionBar>
          </form>
        </div>
      ) : (
        <div role="tabpanel" aria-label={t('kpi.cycles')}>
          <h2 className={cycles.data?.length ? 'sr-only' : undefined}>{t('kpi.cycles')}</h2>
          <AsOf query={cycles} t={t} testid="cy-asof" />
          {cycles.isPending ? <Skeleton label={t('kpi.cycles')} rows={2} /> : cycles.isError ? <ErrorState error={cycles.error} onRetry={cycles.refetch} /> : cycles.data.length === 0 ? <div data-testid="cy-none"><EmptyState compact title={t('kpi.noCycles')} /></div> : (
            <PlainTable title={t('kpi.cycles')} rows={cycles.data} testId="cy-table" actions={t('act.actions')} columns={cycleColumns}>
              {(x) => (
                  <tr key={x.id} data-testid="cy-row" data-code={x.code} data-status={x.status}>
                    <th scope="row" data-label={t('kpi.code')}>{x.code}</th><td data-label={t('kpi.name')}><Truncate text={x.name} /></td><td data-label={t('cyc.period')}>{x.startDate} → {x.endDate}</td><td data-label={t('rvl.title')}>{x.reviews}</td>
                    <td data-label={t('s.status')}><StatusBadge status={CTONE[x.status]} label={t(`cyc.st.${x.status}`)} /></td>
                    <td data-label={t('act.actions')}>
                      {x.status === 'DRAFT' && <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy)} aria-busy={busy === `open-${x.id}`} onClick={() => ask(t('cyc.openAsk', { name: x.name }), `open-${x.id}`, () => perf.cycleAct(x.id, 'open'), t('cyc.opened'))} data-testid="cy-open"><Truncate text={label(`open-${x.id}`, t('cyc.open'))} /></button>}
                      {x.status === 'OPEN' && <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `close-${x.id}`} onClick={() => ask(t('cyc.closeAsk', { name: x.name, n: x.reviews }), `close-${x.id}`, () => perf.cycleAct(x.id, 'close'), t('cyc.closed'))} data-testid="cy-close"><Truncate text={label(`close-${x.id}`, t('cyc.close'))} /></button>}
                    </td>
                  </tr>)}
            </PlainTable>
          )}
          <form className="mdm-panel mdm-fields" noValidate onSubmit={saveCycle} data-testid="cy-form" aria-label={t('cyc.new')}>
            <h3><Truncate text={t('cyc.new')} lines={2} /></h3>
            {summary(cError, CIDS, cLabels, 'cy-summary')}
            <Field label={cLabels.code} name="code" error={cError} hint={t('kpi.codeHint')}><input id={CIDS.code} value={c.code} maxLength={30} onChange={(e) => setC({ ...c, code: e.target.value.toUpperCase() })} required data-testid="cy-code" /></Field>
            <Field label={cLabels.name} name="name" error={cError}><input id={CIDS.name} value={c.name} maxLength={120} onChange={(e) => setC({ ...c, name: e.target.value })} required data-testid="cy-name" /></Field>
            <Field label={cLabels.kind} name="kind" error={cError}><select id={CIDS.kind} value={c.kind} onChange={(e) => setC({ ...c, kind: e.target.value })} data-testid="cy-kind">{['ANNUAL', 'HALF_YEARLY', 'QUARTERLY'].map((x) => <option key={x} value={x}>{t(`cyc.kind.${x}`)}</option>)}</select></Field>
            <Field label={cLabels.startDate} name="startDate" error={cError}><input id={CIDS.startDate} type="date" value={c.startDate} onChange={(e) => setC({ ...c, startDate: e.target.value })} required data-testid="cy-start" /></Field>
            <Field label={cLabels.endDate} name="endDate" error={cError}><input id={CIDS.endDate} type="date" value={c.endDate} onChange={(e) => setC({ ...c, endDate: e.target.value })} required data-testid="cy-end" /></Field>
            <Field label={cLabels.selfDue} name="selfDue" error={cError}><input id={CIDS.selfDue} type="date" value={c.selfDue} onChange={(e) => setC({ ...c, selfDue: e.target.value })} data-testid="cy-due" /></Field>
            <Field label={cLabels.seniorFromLevel} name="seniorFromLevel" error={cError} hint={t('cyc.seniorHint')}><input id={CIDS.seniorFromLevel} type="number" min="1" max="20" step="1" value={c.seniorFromLevel} onChange={(e) => setC({ ...c, seniorFromLevel: e.target.value })} data-testid="cy-senior" /></Field>
            <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'cycle'} data-testid="cy-save"><Truncate text={label('cycle', t('act.save'))} /></button></ActionBar>
          </form>
        </div>
      )}
      <p className="small hr-links"><Link to="/performance/reviews"><Truncate text={t('rvl.title')} /></Link> · <Link to="/performance/team"><Truncate text={t('team.title')} /></Link></p>
    </section>
  );
}
