import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { RISK_CATEGORIES, RISK_STRATEGIES, dayIST, rk, st } from './api.js';
import { checkNewRisk } from './checks.js';
import { FormSummary, useAct } from '../bd/cls.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Risk and Opportunity Register (part 10.06, FR-01, FR-02): the register of every project you may see; a new risk or opportunity starts with its assessment, the score, level and EMV are worked out on the server and shown on its page.
// P325: the list's search, sort, page, size and filters in the address, the project and the heat-map cell of the dashboard kept (a reload, a shared link and Back from a risk return to the same rows);
// New only with the right to create; the new risk checked before sending (the project, a title of 3, the owner, the most likely cost as an amount, the first action's due date) in a summary linked to the
// field, the values kept (Create was greyed out without saying why), Create saying it is working and sent once; the dashboard and the issue log linked for the same project; 44 px targets. The rows,
// counts, levels and export are the server's, within the person's project scope.
export const emptyRisk = () => ({ projectId: '', rtype: 'RISK', title: '', category: 'TECHNICAL', ownerUser: '', probability: 3, impactCost: 3, impactTime: 1, impactQuality: 1, impactSafety: 1, strategy: 'MITIGATE', mostLikely: '0', actionText: '', actionOwner: '', actionDue: dayIST(14) });
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'rk-f-project', rtype: 'rk-f-type', title: 'rk-f-title', category: 'rk-f-category', ownerUser: 'rk-f-owner', probability: 'rk-f-probability', impactCost: 'rk-f-impactCost', impactTime: 'rk-f-impactTime', impactQuality: 'rk-f-impactQuality', impactSafety: 'rk-f-impactSafety', strategy: 'rk-f-strategy', exposureCost: 'rk-f-ml', actions: 'rk-f-action', actionDue: 'rk-f-due' };
export default function RisksPage() {
  const t = useT('proj');
  usePageTitle(t('rk.registerTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const search = useSearch(); const fp = Number(search.get('filter[projectId]')) || null;
  const act = useAct('proj'); const { error, busy } = act;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ ...emptyRisk(), projectId: fp ?? '' });
  const pq = useQuery({ queryKey: ['proj', 'picker'], queryFn: st.projects, retry: false, enabled: open });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, ...(k === 'rtype' ? { strategy: v === 'RISK' ? 'MITIGATE' : 'EXPLOIT' } : {}) }));
  const label = { projectId: t('st.project'), rtype: t('f.type'), title: t('rk.col.title'), category: t('rk.col.category'), ownerUser: t('rk.col.owner'), probability: t('rk.probability'), impactCost: t('rk.impactCost'), impactTime: t('rk.impactTime'), impactQuality: t('rk.impactQuality'), impactSafety: t('rk.impactSafety'), strategy: t('rk.strategy'), exposureCost: t('rk.mostLikely'), actions: t('rk.firstAction'), actionDue: t('rk.actionDue') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkNewRisk(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const ml = String(f.mostLikely).trim() || '0';
    const body = { projectId: Number(f.projectId), rtype: f.rtype, title: f.title.trim(), category: f.category, ownerUser: f.ownerUser, probability: Number(f.probability), impactCost: Number(f.impactCost), impactTime: Number(f.impactTime), impactQuality: Number(f.impactQuality), impactSafety: Number(f.impactSafety), strategy: f.strategy,
      exposureCost: { min: '0', mostLikely: ml, max: ml }, actions: f.actionText.trim() ? [{ description: f.actionText.trim(), ownerUser: f.actionOwner || f.ownerUser, dueDate: f.actionDue }] : [] };
    const r = await act.run('create', () => rk.createRisk(body));
    if (r?.id) navigateTo(`/proj/risk?id=${r.id}`);
  };
  const scale = [1, 2, 3, 4, 5];
  const num = (k, lbl) => <Field label={lbl} name={k} error={error}><select value={f[k]} onChange={(e) => set(k, e.target.value)} id={`rk-f-${k}`} data-testid={`rk-f-${k}`}>{scale.map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>;
  return (
    <section aria-labelledby="rk-list-h" data-testid="risks" className="hr-cls bd-pages">
      <PageHeader id="rk-list-h" srOnly title={t('rk.registerTitle')} />
      <div className="actions-row no-print">
        {perms.includes('proj.risk.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="rk-new">{t('rk.new')}</button>}
        <span className="hr-links" data-testid="rk-links"><Link to={fp ? `/proj/risk-dashboard?projectId=${fp}` : '/proj/risk-dashboard'}>{t('rk.dashTitle')}</Link> · <Link to={fp ? `/proj/issues?filter[projectId]=${fp}` : '/proj/issues'}>{t('rk.issuesTitle')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" noValidate aria-label={t('rk.new')} data-testid="rk-new-form" onSubmit={create}>
          <h2>{t('rk.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'rk-f-title', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rk-error" />
          <div className="form-grid">
            <Field label={t('st.project')} name="projectId" error={error}><select value={f.projectId} onChange={(e) => set('projectId', e.target.value)} required id="rk-f-project" data-testid="rk-f-project"><option value="">{t('st.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.projectId} value={p.projectId}>{p.code} · {p.name}</option>)}</select></Field>
            <Field label={t('f.type')} name="rtype" error={error}><select value={f.rtype} onChange={(e) => set('rtype', e.target.value)} id="rk-f-type" data-testid="rk-f-type"><option value="RISK">{t('rk.type.RISK')}</option><option value="OPPORTUNITY">{t('rk.type.OPPORTUNITY')}</option></select></Field>
            <Field label={t('rk.col.title')} name="title" error={error}><input value={f.title} onChange={(e) => set('title', e.target.value)} required maxLength={200} id="rk-f-title" data-testid="rk-f-title" /></Field>
            <Field label={t('rk.col.category')} name="category" error={error}><select value={f.category} onChange={(e) => set('category', e.target.value)} id="rk-f-category" data-testid="rk-f-category">{RISK_CATEGORIES.map((k) => <option key={k} value={k}>{t(`rk.cat.${k}`)}</option>)}</select></Field>
            <LookupField id="rk-f-owner" label={t('rk.col.owner')} lookup="proj/people" valueKey="code" value={f.ownerUser} onChange={(v) => set('ownerUser', v)} required />
            {num('probability', t('rk.probability'))}{num('impactCost', t('rk.impactCost'))}{num('impactTime', t('rk.impactTime'))}{num('impactQuality', t('rk.impactQuality'))}{num('impactSafety', t('rk.impactSafety'))}
            <Field label={t('rk.strategy')} name="strategy" error={error}><select value={f.strategy} onChange={(e) => set('strategy', e.target.value)} id="rk-f-strategy" data-testid="rk-f-strategy">{RISK_STRATEGIES[f.rtype].map((k) => <option key={k} value={k}>{t(`rk.strat.${k}`)}</option>)}</select></Field>
            <Field label={t('rk.mostLikely')} name="exposureCost" error={error}><input value={f.mostLikely} onChange={(e) => set('mostLikely', e.target.value)} inputMode="decimal" id="rk-f-ml" data-testid="rk-f-ml" /></Field>
            <Field label={t('rk.firstAction')} name="actions" error={error}><input value={f.actionText} onChange={(e) => set('actionText', e.target.value)} maxLength={1000} id="rk-f-action" data-testid="rk-f-action" /></Field>
            <Field label={t('rk.actionDue')} name="actionDue" error={error}><input type="date" value={f.actionDue} onChange={(e) => set('actionDue', e.target.value)} id="rk-f-due" data-testid="rk-f-due" /></Field>
          </div>
          <p className="small muted">{t('rk.serverScores')}</p>
          <div className="actions"><button type="button" className="btn" onClick={() => { act.setError(null); setOpen(false); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="rk-create">{busy === 'create' ? t('cls.working') : t('rk.create')}</button></div>
        </form>
      )}
      <ListReport listCode="proj.risks" endpoint="/proj/risks" title={t('rk.registerTitle')} session={session.data} address rowHref={(r) => `/proj/risk?id=${r.id}`} onOpen={(r) => navigateTo(`/proj/risk?id=${r.id}`)} cardFields={['docNo', 'title', 'levelLabel', 'emv', 'statusLabel']} statusKey="statusLabel" empty={{ title: t('rk.emptyTitle'), text: t('rk.emptyText') }}
        contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
