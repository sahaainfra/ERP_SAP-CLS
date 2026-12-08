import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { AsOf } from '../bd/cls.js';
import { gt } from './api.js';
import { Related } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Gate Register (part 16.02, FR-07): every vehicle in and every gate pass out, with the figures of the day and the turnaround time of the delivery vehicles. Each figure opens the records behind it.
// P453: the side shown (in or out) is in the address (`tab=`), and each list keeps its search, sort and page there too, so a reload, a shared link and Back from a record show the same rows; changing
// side starts that side's list afresh. The figures say when they were read and name what each one opens; a figure the server does not give (gate passes for a role without them) is not drawn as zero.
// The tabs are real tabs with their panel. The lists, counts and export stay the server's (inv.gate_inward, inv.gate_passes).
const LIST_KEYS = /^(q|sort|page|pageSize|filter\[.*)$/;
function useSide() {
  const read = () => (new URLSearchParams(window.location.search).get('tab') === 'out' ? 'out' : 'in');
  const [side, setSide0] = useState(read);
  useEffect(() => { const back = () => setSide0(read()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setSide = (k) => {
    if (k === side) return;
    const p = new URLSearchParams(window.location.search);
    for (const key of [...p.keys()]) if (LIST_KEYS.test(key)) p.delete(key);
    if (k === 'in') p.delete('tab'); else p.set('tab', k);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`);
    setSide0(k);
  };
  return [side, setSide];
}

export default function GateRegisterPage() {
  const t = useT('inv'); usePageTitle(t('g.registerTitle')); const session = useSession(); const perms = session.data?.permissions ?? []; const [side, setTab] = useSide();
  // a role without gate passes sees only the vehicles in (the passes list would refuse it)
  const sides = session.isSuccess && !perms.includes('inv.pass.view') ? ['in'] : ['in', 'out']; const tab = sides.includes(side) ? side : 'in';
  const dq = useQuery({ queryKey: ['inv', 'gate-dashboard'], queryFn: () => gt.dashboard({}), retry: false });
  if (dq.error?.status === 403) return <NoPermission what={t('g.registerTitle')} permission="inv.inward.view" />;
  const d = dq.data; const passes = d?.passesAwaitingApproval != null;
  const tiles = d ? [['inToday', d.inToday, 'in'], ['inYard', d.inYard, 'in'], ['awaiting', d.awaitingAcceptance, 'in'], ['unexpected', d.unexpected30, 'in'], ['weightFlags', d.weightFlags30, 'in'], ['turnaround', d.turnaround.avgMin == null ? '—' : `${d.turnaround.avgMin} ${t('g.min')}`, 'in'], ...(passes ? [['passesWaiting', d.passesAwaitingApproval, 'out'], ['outToday', d.outToday, 'out'], ['returnablesOut', d.returnablesOut, 'out'], ['overdue', d.returnablesOverdue, 'out']] : [])] : [];
  const sideName = { in: t('g.tabIn'), out: t('g.tabOut') };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="gr-h" data-testid="gate-register"><PageHeader id="gr-h" title={t('g.registerTitle')} subtitle={t('g.registerIntro')} />
      <Related t={t} links={[{ to: '/inv/gate-entry', text: t('g.entryTitle'), testid: 'gr-entry', show: perms.includes('inv.inward.create') }, { to: '/inv/gate-exit', text: t('g.exitTitle'), testid: 'gr-exit', show: perms.includes('inv.pass.verify') }, { to: '/inv/gate-pass', text: t('g.newPass'), testid: 'gr-new-pass', show: perms.includes('inv.pass.create') }, { to: '/inv/gate-passes', text: t('g.returnables'), testid: 'gr-passes', show: perms.includes('inv.pass.view') }]} />
      <AsOf query={dq} t={t} testid="gr-asof" />
      {dq.isPending ? <Skeleton label={t('g.registerTitle')} rows={2} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : (
        <ul className="kpi-row iv-rows-reset" data-testid="gr-kpis" aria-label={t('g.figures')}>{tiles.map(([k, v, to]) => <li key={k}><button type="button" className="kpi-tile iv-kpi" aria-label={t('g.figureOpens', { label: t(`g.kpi.${k}`), value: v, side: sideName[to] })} onClick={() => setTab(sides.includes(to) ? to : 'in')} data-testid={`gr-kpi-${k}`}><span className="kpi-value">{v}</span><span className="kpi-label">{t(`g.kpi.${k}`)}</span></button></li>)}</ul>)}
      <div role="tablist" aria-label={t('g.registerTitle')} className="pr-actions pr-big pr-form">{sides.map((k) => <button key={k} type="button" role="tab" id={`gr-tab-${k}-b`} aria-controls="gr-panel" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} className={`btn ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)} onKeyDown={(ev) => { if (['ArrowLeft', 'ArrowRight'].includes(ev.key)) { const next = sides[(sides.indexOf(k) + 1) % sides.length]; setTab(next); document.getElementById(`gr-tab-${next}-b`)?.focus(); } }} data-testid={`gr-tab-${k}`}>{sideName[k]}</button>)}</div>
      <div role="tabpanel" id="gr-panel" aria-labelledby={`gr-tab-${tab}-b`} data-testid={`gr-panel-${tab}`}>
        {tab === 'in' ? <ListReport key="in" listCode="inv.gate_inward" endpoint="/inv/inward" exportEndpoint="/ui/lists/inv.gate_inward/export" title={t('g.tabIn')} session={session.data} rowHref={(r) => `/inv/gate-entry?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/gate-entry?id=${r.id}`)} cardFields={['docNo', 'vehicle', 'vendor', 'status']} statusKey="status" dateKey="date" empty={{ title: t('g.inEmptyTitle'), text: t('g.inEmptyBody') }} address />
          : <ListReport key="out" listCode="inv.gate_passes" endpoint="/inv/passes" exportEndpoint="/ui/lists/inv.gate_passes/export" title={t('g.tabOut')} session={session.data} rowHref={(r) => `/inv/gate-pass?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/gate-pass?id=${r.id}`)} cardFields={['docNo', 'type', 'destination', 'status']} statusKey="status" dateKey="date" empty={{ title: t('g.outEmptyTitle'), text: t('g.outEmptyBody') }} address />}
      </div>
    </section>
  );
}
