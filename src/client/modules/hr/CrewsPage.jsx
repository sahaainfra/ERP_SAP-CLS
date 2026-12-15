import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../core/api/index.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { deploy } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Crews & Gangs (HR, part 07.03): the List Report of crews with their site, trade, supervisor and the members in force today. "New crew" opens a short form: the site, a code, a name, the trade and the supervisor (an employee).
// A crew belongs to one site; its members are staff deployed at that site (contract labour joins with the labour register, part 07.08).
// P192: the list's search, sort, page, size and filters are in the address, and so is the open New crew form (`new=1`); the form says what is missing in a summary at the top, each line a link to its field,
// with the server's refusals in the same summary, and cannot be sent twice; 44 px targets; the texts in en, hi and te.
const IDS = { siteId: 'cw-site', code: 'cw-f-code', name: 'cw-f-name', trade: 'cw-f-trade', supervisorId: 'cw-supervisor' };
const CODE = /^[A-Za-z0-9._-]{2,20}$/;
/** What is wrong with a new crew before it is sent: the site, a code of 2 to 20 letters, digits, dots, dashes or underscores, and a name of at least 2 characters. */
export function checkCrew(v) {
  const out = {};
  if (!v.siteId) out.siteId = 'site';
  if (!CODE.test(v.code.trim())) out.code = 'code';
  if (v.name.trim().length < 2) out.name = 'name';
  return out;
}
export default function CrewsPage() {
  const t = useT('hr');
  usePageTitle(t('crews.crewsGangs'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.crew.edit');
  const [adding, setAdding0] = useState(() => new URLSearchParams(window.location.search).get('new') === '1');
  useEffect(() => { const back = () => setAdding0(new URLSearchParams(window.location.search).get('new') === '1'); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setAdding = (on) => { setAdding0(on); writeParam('new', on ? '1' : ''); };
  return (
    <section aria-labelledby="cw-title" data-testid="crews" className="hr-cls hr-workspace">
      <PageHeader id="cw-title" srOnly title={t('crews.crewsGangs')} />
      <ListReport listCode="hr.crews" endpoint="/hr/crews" exportEndpoint="/ui/lists/hr.crews/export" title={t('crews.crewsGangs')} session={session.data} address
        rowHref={(r) => `/hr/crews/crew?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/crews/crew?id=${r.id}`)}
        cardFields={['name', 'code', 'active', 'site', 'members']} statusKey="active"
        newAction={canNew ? { label: t('crews.newCrew'), onClick: () => setAdding(true) } : undefined}
        empty={{ title: t('crews.noCrewHere'), text: canNew ? t('crews.emptyMaker') : t('crews.emptyReader') }} />
      {adding && canNew && <NewCrew close={() => setAdding(false)} />}
      <p className="small hr-links"><Link to="/hr/deployment-board"><Truncate text={t('crews.deploymentBoard')} /></Link> · <Link to="/hr/deployments"><Truncate text={t('crews.deployments')} /></Link></p>
    </section>
  );
}

function NewCrew({ close }) {
  const t = useT('hr');
  const qc = useQueryClient();
  const [v, setV] = useState({ projectId: '', siteId: '', code: '', name: '', trade: '', supervisorId: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => setV((x) => ({ ...x, ...p }));
  const fe = (k) => error?.fields?.[k];
  const go = async (e) => {
    e.preventDefault();
    if (busy) return;
    const local = checkCrew(v);
    if (Object.keys(local).length) { setError({ form: t('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`crews.check.${m}`)])) }); return; }
    setError(null); setBusy(true);
    try {
      const c = await deploy.crews.create({ siteId: Number(v.siteId), code: v.code.trim(), name: v.name.trim(), trade: v.trade.trim() || null, supervisorId: v.supervisorId ? Number(v.supervisorId) : null });
      qc.invalidateQueries({ queryKey: ['hr'] }); navigateTo(`/hr/crews/crew?id=${c.id}`, { force: true });
    } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const labels = { siteId: t('crews.site'), code: t('crews.codeRequired'), name: t('crews.nameRequired'), trade: t('crews.trade'), supervisorId: t('crews.supervisor') };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'cw-site', labels[k] ?? k, m]);
  return (
    <form className="mdm-panel mdm-fields" onSubmit={go} noValidate data-testid="cw-new-form" aria-label={t('crews.newCrew')}>
      <div data-testid="cw-error"><FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="cw-summary" /></div>
      <LookupField id="cw-project" label={t('crews.project')} lookup="iam/projects" value={v.projectId} onChange={(x) => set({ projectId: x, siteId: '' })} />
      <LookupField id="cw-site" label={t('crews.site')} lookup="iam/sites" parent={v.projectId || undefined} parentLabel="project" value={v.siteId} onChange={(x) => set({ siteId: x })} error={fe('siteId')} required />
      <Field label={t('crews.codeRequired')} name="code" error={error}><input id="cw-f-code" value={v.code} maxLength={20} onChange={(e) => set({ code: e.target.value })} required data-testid="cw-code" /></Field>
      <Field label={t('crews.nameRequired')} name="name" error={error}><input id="cw-f-name" value={v.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} required data-testid="cw-name" /></Field>
      <Field label={t('crews.trade')} name="trade" error={error}><input id="cw-f-trade" value={v.trade} maxLength={60} onChange={(e) => set({ trade: e.target.value })} data-testid="cw-trade" /></Field>
      <LookupField id="cw-supervisor" label={t('crews.supervisor')} lookup="hr/employees" value={v.supervisorId} onChange={(x) => set({ supervisorId: x })} error={fe('supervisorId')} />
      <ActionBar><button type="button" className="btn" onClick={close} data-testid="cw-close"><Truncate text={t('crews.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cw-create"><Truncate text={busy ? t('requisition.working') : t('crews.makeTheCrew')} /></button></ActionBar>
    </form>
  );
}
