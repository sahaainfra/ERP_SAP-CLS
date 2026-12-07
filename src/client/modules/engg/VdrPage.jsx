import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { VDR_TYPES, dayIST, ep } from './api.js';
import { checkVdr } from './checks.js';
import { ProjectSelect } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// VDR Tracker by PO and vendor (part 11.04, FR-04): the documents vendors owe on each purchase order, with their status and the overdue ones.
// P350: read in India time with Refresh; the project in the address with the list's search, sort, page and filters (a reload, a shared link and Back from a vendor document return to the same rows and
// totals); New only with the right to create; the new requirement checked before sending (the project, the purchase order, a vendor of 2 to 160, a title of 3 to 200, the due date) in a summary linked to the
// field, the values kept (Create was greyed out without saying why), Create saying it is working and sent once; the sharing box a labelled 44 px control; the tracker a labelled scroll region with row
// headers; progress linked for the same project; 44 px targets. Every total, percentage and overdue count is the server's, within the person's project scope.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'vdr-f-project', poRef: 'vdr-f-poRef', vendor: 'vdr-f-vendor', shareWithSupplier: 'vdr-f-share', docType: 'vdr-f-docType', title: 'vdr-f-title', dueDate: 'vdr-f-dueDate' };
export default function VdrPage() {
  const t = useT('engg');
  usePageTitle(t('vdr.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const [projectId, setP0] = useState(() => new URLSearchParams(window.location.search).get('projectId') ?? '');
  const setProjectId = (v) => { setP0(v); writeParam('projectId', v); };
  const act = useAct('engg'); const { error, busy } = act;
  const [open, setOpen] = useState(false); const [f, setF] = useState(() => ({ projectId, poRef: '', vendor: '', shareWithSupplier: false, docType: 'GA_DRAWING', title: '', dueDate: dayIST(14) }));
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const tr = useQuery({ queryKey: ['engg', 'tracker', projectId], queryFn: () => ep.tracker(projectId), retry: false });
  const label = { projectId: t('f.project'), poRef: t('vdr.po'), vendor: t('vdr.vendor'), shareWithSupplier: t('vdr.shareWithSupplierOn'), docType: t('vdr.docType'), title: t('col.title'), dueDate: t('vdr.due') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkVdr(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => ep.createVdr({ projectId: Number(f.projectId), poRef: f.poRef.trim(), vendor: f.vendor.trim(), shareWithSupplier: f.shareWithSupplier, docType: f.docType, title: f.title.trim(), dueDate: f.dueDate }));
    if (r?.id) navigateTo(`/engg/vdr-item?id=${r.id}`, { force: true });
  };
  if (tr.error?.status === 403) return <NoPermission what={t('vdr.title')} permission="engg.vdr_item.view" />;
  if (tr.isError) return <ErrorState error={tr.error} onRetry={tr.refetch} />;
  const txt = (k, text, props = {}) => <Field label={text} name={k}><input id={FIELD[k]} value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={`vdr-f-${k}`} {...props} /></Field>;
  return (
    <section aria-labelledby="vdr-h" data-testid="eg-vdr" className="hr-cls bd-pages">
      <PageHeader id="vdr-h" title={t('vdr.title')} />
      <div className="actions-row no-print">
        {perms.includes('engg.vdr_item.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="vdr-new">{t('vdr.new')}</button>}
        <span className="hr-links" data-testid="vdr-links"><Link to={projectId ? `/engg/progress?projectId=${projectId}` : '/engg/progress'}>{t('prog.title')}</Link> · <Link to={projectId ? `/engg/deliverables?filter[projectId]=${projectId}` : '/engg/deliverables'}>{t('nav.deliverables')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" aria-label={t('vdr.new')} data-testid="vdr-new-form" onSubmit={create} noValidate>
          <h2>{t('vdr.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'vdr-f-title', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="vdr-error" />
          <div className="form-grid">
            <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="vdr-f-project" id="vdr-f-project" />
            {txt('poRef', t('vdr.po'), { required: true, maxLength: 80 })}{txt('vendor', t('vdr.vendor'), { required: true, maxLength: 160 })}
            <Field label={t('vdr.docType')} name="docType"><select id="vdr-f-docType" value={f.docType} onChange={(e) => set('docType', e.target.value)} data-testid="vdr-f-docType">{VDR_TYPES.map((k) => <option key={k} value={k}>{t(`vtype.${k}`)}</option>)}</select></Field>
            {txt('title', t('col.title'), { required: true, maxLength: 200 })}
            <Field label={t('vdr.due')} name="dueDate"><input id="vdr-f-dueDate" type="date" required value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} data-testid="vdr-f-dueDate" /></Field>
          </div>
          <label className="eg-check"><input id="vdr-f-share" type="checkbox" checked={f.shareWithSupplier} onChange={(e) => set('shareWithSupplier', e.target.checked)} data-testid="vdr-f-share" /> {t('vdr.shareWithSupplierOn')}</label>
          <div className="actions"><button type="button" className="btn" onClick={() => setOpen(false)}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="vdr-create">{busy === 'create' ? t('cls.working') : t('vdr.create')}</button></div>
        </form>
      )}
      <div className="actions-row no-print"><ProjectSelect value={projectId} onChange={setProjectId} allowAll testId="vdr-filter-project" /></div>
      <AsOf query={tr} t={t} testid="vdr-asof" />
      {tr.isPending ? <Skeleton label={t('vdr.title')} rows={3} /> : (
        <div className="mdm-panel" data-testid="vdr-tracker"><h2 id="vdr-po-h">{t('vdr.byPo')}</h2>
          {tr.data.groups.length === 0 ? <p className="muted">{t('vdr.none')}</p> : (
            <div className="table-wrap" role="region" aria-labelledby="vdr-po-h" tabIndex={0}><table><thead><tr><th scope="col">{t('vdr.po')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('vdr.vendor')}</th><th scope="col" className="num">{t('sched.total')}</th><th scope="col" className="num">{t('vdr.required')}</th><th scope="col" className="num">{t('vdr.received')}</th><th scope="col" className="num">{t('vdr.inReview')}</th><th scope="col" className="num">{t('sched.approved')}</th><th scope="col" className="num">{t('vdr.resubmit')}</th><th scope="col" className="num">{t('sched.overdue')}</th></tr></thead>
              <tbody>{tr.data.groups.map((g) => <tr key={`${g.projectId}${g.poRef}${g.vendor}`} data-testid={`vdr-po-${g.poRef}`} data-overdue={g.overdue}><th scope="row">{g.poRef}</th><td>{g.project}</td><td>{g.vendor}</td><td className="num">{g.total}</td><td className="num">{g.required}</td><td className="num">{g.received}</td><td className="num">{g.inReview}</td><td className="num">{g.accepted} ({g.acceptedPct}%)</td><td className="num">{g.resubmit}</td><td className="num">{g.overdue}</td></tr>)}</tbody></table></div>
          )}</div>
      )}
      <ListReport listCode="engg.vdr_items" endpoint="/engg/vdr-items" title={t('vdr.items')} session={session.data} address rowHref={(r) => `/engg/vdr-item?id=${r.id}`} onOpen={(r) => navigateTo(`/engg/vdr-item?id=${r.id}`)} cardFields={['vdrNo', 'vendor', 'title', 'statusLabel']} statusKey="statusLabel"
        empty={{ title: t('vdr.emptyTitle'), text: t('vdr.emptyBody') }} contextFilters={projectId ? [{ key: 'projectId', op: 'eq', value: String(projectId) }] : []} />
    </section>
  );
}
