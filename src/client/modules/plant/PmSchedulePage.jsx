import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, mt, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Act, Related, Said, Tabs, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkPlan } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// PM schedule (part 17.05, FR-01): the services due from the meter and the date, and the plans (by equipment class or one machine; hours, kilometres or days). A plan of a class reaches every machine of it; a critical plan that is overdue blocks putting the machine to work.
// P505: the tab, the state filter and the open plan form are kept in the address (the dashboard's tiles open the schedule filtered). The due list says how many services are overdue and due. A new
// plan is offered only to those who may set plans up; its code, task, class or machine, interval and warning are checked first and said in a summary linked to each field, every value kept, and
// creating it is never greyed out. Taking a plan out of use is asked first; a change made by someone else meanwhile is refused by its row version and said. Intervals carry their unit. When the
// schedule was read is shown. The due states, meters and dates are the server's.
const PLAN = { code: '', task: '', target: 'class', classItemId: '', equipmentId: '', intervalType: 'HOURS', interval: '', warnBefore: '', critical: false };
const STATES = ['OVERDUE', 'DUE', 'OK'];
const unit = (type) => (type === 'KM' ? 'km' : type === 'DAYS' ? '' : 'h');
export default function PmSchedulePage() {
  const t = useT('plant'); usePageTitle(t('m.scheduleTitle')); const session = useSession(); const perms = session.data?.permissions ?? []; const manage = perms.includes('plant.pm.manage');
  const [a, setA] = useAddress({ tab: 'due', state: '', form: '' }); const tab = a.tab === 'plans' ? 'plans' : 'due'; const state = STATES.includes(a.state) ? a.state : '';
  const act = usePlantAct(); const [f, setF] = useState(PLAN); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const dq = useQuery({ queryKey: ['plant', 'pm-due', state], queryFn: () => mt.due({ pageSize: 100, ...(state ? { 'filter[state]': state } : {}) }), retry: false });
  const pq = useQuery({ queryKey: ['plant', 'pm-plans'], queryFn: () => mt.plans({ pageSize: 100 }), retry: false, enabled: tab === 'plans' });
  const open = tab === 'plans' && manage && Boolean(a.form);
  const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false, enabled: open }); const jq = useQuery({ queryKey: ['plant', 'job-options'], queryFn: mt.options, retry: false, enabled: open });
  if (dq.error?.status === 403) return <NoPermission what={t('m.scheduleTitle')} permission="plant.pm.view" />; if (dq.isPending) return <Skeleton label={t('m.scheduleTitle')} rows={5} />; if (dq.isError) return <ErrorState error={dq.error} onRetry={dq.refetch} />;
  const rows = dq.data.data ?? []; const count = (s) => rows.filter((r) => r.state === s).length;
  const create = async () => {
    const found = checkPlan(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const d = await act.run('create', () => mt.planCreate({ code: f.code.trim(), task: f.task.trim(), classItemId: f.target === 'class' ? Number(f.classItemId) : null, equipmentId: f.target === 'machine' ? Number(f.equipmentId) : null, intervalType: f.intervalType, interval: Number(f.interval), warnBefore: Number(f.warnBefore || 0), critical: f.critical }), t('m.planCreated'));
    if (d) { setA('form', ''); setF(PLAN); }
  };
  const toggle = (p) => { if (p.status === 'ACTIVE' && !act.ask(t('m.deactivateAsk', { code: p.code, n: p.machines }))) return; act.run(`toggle-${p.id}`, () => mt.planUpdate(p.id, { status: p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE', rowVersion: p.version }), t('m.planChanged')); };
  const fieldOf = { code: ['ps-code-i', t('f.code')], task: ['ps-task-i', t('m.task')], classItemId: ['ps-class-i', t('m.class')], equipmentId: ['ps-machine-i', t('assetCode')], interval: ['ps-interval-i', t('m.interval')], warnBefore: ['ps-warn-i', t('m.warnBefore')], intervalType: ['ps-type-i', t('m.intervalType')] };
  const req = <span aria-hidden="true" className="muted"> *</span>;
  const pick = (k, v) => { act.setError(null); act.setNote(null); setA(k, v); };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ps-h" data-testid="plant-pm-schedule"><PageHeader id="ps-h" title={t('m.scheduleTitle')} subtitle={t('m.scheduleIntro')} />
      <Related t={t} links={[{ to: '/plant/maintenance', text: t('m.dashTitle'), testid: 'ps-dash', show: perms.includes('plant.maint.report') }, { to: '/plant/job-cards', text: t('m.jobsTitle'), testid: 'ps-jobs', show: perms.includes('plant.job_card.view') }]} testid="ps-related" />
      <Tabs tabs={[['due', t('m.tab.due')], ['plans', t('m.tab.plans')]]} value={tab} onChange={(k) => pick('tab', k)} label={t('m.scheduleTitle')} testid="ps-tab" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="ps-h" testid="ps" />
      {tab === 'due' ? <>
        <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('filters')}><div className="form-grid"><Field label={t('m.state')} name="state" error={null}><select id="ps-state-i" value={state} onChange={(ev) => pick('state', ev.target.value)} data-testid="ps-state"><option value="">{t('m.allStates')}</option>{STATES.map((k) => <option key={k} value={k}>{t(`m.ps.${k}`)}</option>)}</select></Field></div></form>
        {perms.includes('plant.job_card.export') && <div className="pr-actions pr-big no-print"><ExportButton query={{ kind: 'due' }} name="maintenance-due.csv" path="/maintenance/export" testId="ps-export" /></div>}
        <AsOf query={dq} t={t} testid="ps-asof" />
        <p data-testid="ps-counts" className={count('OVERDUE') ? 'field-error' : 'muted'}>{state ? t('m.countShown', { n: rows.length, state: t(`m.ps.${state}`) }) : t('m.counts', { n: rows.length, overdue: count('OVERDUE'), due: count('DUE') })}</p>
        {rows.length === 0 ? <div className="mdm-panel" data-testid="ps-empty"><h2>{t('m.dueEmptyTitle')}</h2><p className="muted">{t('m.dueEmptyBody')}</p></div> :
          <Region label={t('m.tab.due')} testid="ps-region"><table className="data-table" data-testid="ps-table"><caption>{t('m.tab.due')}{state ? ` · ${t(`m.ps.${state}`)}` : ''}</caption><thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('m.task')}</th><th scope="col">{t('m.state')}</th><th scope="col" className="num">{t('m.meterNow')}</th><th scope="col" className="num">{t('m.nextDue')}</th><th scope="col" className="num">{t('m.left')}</th><th scope="col">{t('m.job')}</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id} data-testid="ps-row" data-state={r.state}><th scope="row" data-label={t('assetCode')}><Link to={`/plant/equipment?id=${r.equipmentId}`}>{r.assetCode}</Link></th><td data-label={t('m.task')}>{r.task}{r.critical ? ` · ${t('m.critical')}` : ''}</td><td className={r.state === 'OVERDUE' ? 'field-error' : undefined} data-label={t('m.state')}>{t(`m.ps.${r.state}`)}</td><td className="num" data-label={t('m.meterNow')}>{r.intervalType === 'DAYS' ? '—' : `${fmtQty(r.meter)} ${unit(r.intervalType)}`}</td><td className="num" data-label={t('m.nextDue')}>{r.intervalType === 'DAYS' ? fmtDate(r.nextDueDate) : `${fmtQty(r.nextDueMeter)} ${unit(r.intervalType)}`}</td><td className="num" data-label={t('m.left')}>{r.intervalType === 'DAYS' ? `${r.left} ${t('m.days')}` : `${fmtQty(r.left)} ${unit(r.intervalType)}`}</td>
              <td data-label={t('m.job')}>{r.openJob ? <Link to={`/plant/job-cards?id=${r.openJob.id}`}>{r.openJob.docNo}</Link> : r.can.jobCard && r.state !== 'OK' ? <span data-testid="ps-raise"><Link to={`/plant/job-cards?new=1&equipmentId=${r.equipmentId}&pm=${r.id}`}>{t('m.raiseJob')}</Link></span> : '—'}</td></tr>)}</tbody></table></Region>}</> : <>
        {manage && <div className="pr-actions pr-big no-print"><button type="button" className="btn btn-primary" onClick={() => pick('form', a.form ? '' : '1')} aria-expanded={open} aria-controls={open ? 'ps-form' : undefined} data-testid="ps-new">{t('m.newPlan')}</button></div>}
        {open && <form id="ps-form" className="mdm-panel pr-form" noValidate onSubmit={(e) => { e.preventDefault(); create(); }} aria-labelledby="ps-form-h" data-testid="ps-form"><h2 id="ps-form-h">{t('m.newPlan')}</h2><p className="muted small">{t('requiredNote')}</p><div className="form-grid">
          <Field label={<>{t('f.code')}{req}</>} name="code" error={act.error}><input id="ps-code-i" value={f.code} onChange={(ev) => set('code', ev.target.value)} maxLength={30} aria-required="true" data-testid="ps-code" /></Field>
          <Field label={<>{t('m.task')}{req}</>} name="task" error={act.error}><input id="ps-task-i" value={f.task} onChange={(ev) => set('task', ev.target.value)} maxLength={200} aria-required="true" data-testid="ps-task" /></Field>
          <Field label={t('m.target')} name="target" error={act.error}><select id="ps-target-i" value={f.target} onChange={(ev) => set('target', ev.target.value)} data-testid="ps-target"><option value="class">{t('m.byClass')}</option><option value="machine">{t('m.byMachine')}</option></select></Field>
          {f.target === 'class' ? <Field label={<>{t('m.class')}{req}</>} name="classItemId" error={act.error}><select id="ps-class-i" value={f.classItemId} onChange={(ev) => set('classItemId', ev.target.value)} aria-required="true" data-testid="ps-class"><option value="">{t('choose')}</option>{(oq.data?.classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
            : <Field label={<>{t('assetCode')}{req}</>} name="equipmentId" error={act.error}><select id="ps-machine-i" value={f.equipmentId} onChange={(ev) => set('equipmentId', ev.target.value)} aria-required="true" data-testid="ps-machine"><option value="">{t('choose')}</option>{(jq.data?.equipment ?? []).map((c) => <option key={c.id} value={c.id}>{c.assetCode}</option>)}</select></Field>}
          <Field label={t('m.intervalType')} name="intervalType" error={act.error}><select id="ps-type-i" value={f.intervalType} onChange={(ev) => set('intervalType', ev.target.value)} data-testid="ps-type">{['HOURS', 'KM', 'DAYS'].map((k) => <option key={k} value={k}>{t(`m.it.${k}`)}</option>)}</select></Field>
          <Field label={<>{t('m.interval')} ({t(`m.iu.${f.intervalType}`)}){req}</>} name="interval" error={act.error}><input id="ps-interval-i" type="number" inputMode="decimal" step="any" min="0" value={f.interval} onChange={(ev) => set('interval', ev.target.value)} aria-required="true" data-testid="ps-interval" /></Field>
          <Field label={`${t('m.warnBefore')} (${t(`m.iu.${f.intervalType}`)})`} name="warnBefore" error={act.error}><input id="ps-warn-i" type="number" inputMode="decimal" step="any" min="0" value={f.warnBefore} onChange={(ev) => set('warnBefore', ev.target.value)} data-testid="ps-warn" /></Field></div>
          <label className="pl-check"><input type="checkbox" checked={f.critical} onChange={(ev) => set('critical', ev.target.checked)} data-testid="ps-critical" />{t('m.criticalHelp')}</label>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="create" primary label={t('m.createPlan')} onClick={create} testid="ps-create" /><button type="button" className="btn" onClick={() => pick('form', '')} data-testid="ps-form-close">{t('cancel')}</button></div></form>}
        {pq.isPending ? <Skeleton label={t('m.tab.plans')} rows={3} /> : pq.isError ? <ErrorState error={pq.error} onRetry={pq.refetch} /> : (pq.data?.data ?? []).length === 0 ? <p className="muted" data-testid="ps-plans-empty">{t('m.plansEmpty')}</p> :
          <Region label={t('m.tab.plans')} testid="ps-plans-region"><table className="data-table" data-testid="ps-plans"><caption>{t('m.tab.plans')}</caption><thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('m.task')}</th><th scope="col">{t('m.target')}</th><th scope="col" className="num">{t('m.interval')}</th><th scope="col" className="num">{t('m.machines')}</th><th scope="col">{t('m.state')}</th><th scope="col"><span className="sr-only">{t('actions')}</span></th></tr></thead>
            <tbody>{pq.data.data.map((p) => <tr key={p.id} data-testid="ps-plan-row" data-status={p.status}><th scope="row" data-label={t('f.code')}>{p.code}</th><td data-label={t('m.task')}>{p.task}{p.critical ? ` · ${t('m.critical')}` : ''}</td><td data-label={t('m.target')}>{p.assetCode ?? p.class}</td><td className="num" data-label={t('m.interval')}>{fmtQty(p.interval)} {t(`m.iu.${p.intervalType}`)}</td><td className="num" data-label={t('m.machines')}>{p.machines}</td><td data-label={t('m.state')}>{p.status === 'ACTIVE' ? t('m.active') : t('m.inactive')}</td>
              <td data-label={t('actions')}>{p.can.manage && <Act t={t} act={act} k={`toggle-${p.id}`} label={p.status === 'ACTIVE' ? t('m.deactivate') : t('m.activate')} onClick={() => toggle(p)} testid="ps-toggle" />}</td></tr>)}</tbody></table></Region>}</>}
    </section>
  );
}
