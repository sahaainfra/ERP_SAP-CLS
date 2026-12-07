import { useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { DELIV_DISCIPLINES, DELIV_TYPES, ep } from './api.js';
import { checkDeliverable } from './checks.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { FormSummary, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Deliverable Register (part 11.04, FR-01): every drawing, calculation, specification, data sheet and MTO with its weight, planned dates and progress.
// P348: the list's search, sort, page, size and filters in the address, the project kept (a reload, a shared link and Back from a deliverable return to the same rows); New only with the right to create;
// the new deliverable checked before sending (the project, a number of 2 to 60, a title of 3 to 200, a whole weight of at least 1, the planned dates) in a summary linked to the field, the values kept
// (Create was greyed out without saying why), Create saying it is working and sent once; progress and the vendor documents linked for the same project; 44 px targets. Numbers, progress and the rows are the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'del-f-project', deliverableNo: 'del-f-deliverableNo', title: 'del-f-title', discipline: 'del-f-discipline', type: 'del-f-type', packageName: 'del-f-packageName', weight: 'del-f-weight', planIfr: 'del-f-planIfr', planIfa: 'del-f-planIfa', planIfc: 'del-f-planIfc', planAsbuilt: 'del-f-planAsbuilt' };
const empty = () => ({ projectId: '', deliverableNo: '', title: '', discipline: 'STRUCTURAL', type: 'DRAWING', packageName: '', weight: '100', planIfr: '', planIfa: '', planIfc: '', planAsbuilt: '' });
export default function DeliverablesPage() {
  const t = useT('engg');
  usePageTitle(t('del.registerTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  const act = useAct('engg'); const { error, busy } = act;
  const [open, setOpen] = useState(false); const [f, setF] = useState({ ...empty(), projectId: fp ?? '' });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('f.project'), deliverableNo: t('del.no'), title: t('col.title'), discipline: t('col.discipline'), type: t('sub.type'), packageName: t('col.package'), weight: t('prog.weight'), planIfr: t('del.planIfr'), planIfa: t('del.planIfa'), planIfc: t('del.planIfc'), planAsbuilt: t('del.planAsbuilt') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkDeliverable(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => ep.createDeliverable({ projectId: Number(f.projectId), deliverableNo: f.deliverableNo.trim(), title: f.title.trim(), discipline: f.discipline, type: f.type, packageName: f.packageName.trim() || null, weight: Number(f.weight), planIfr: f.planIfr || null, planIfa: f.planIfa || null, planIfc: f.planIfc || null, planAsbuilt: f.planAsbuilt || null }));
    if (r?.id) navigateTo(`/engg/deliverable?id=${r.id}`, { force: true });
  };
  const txt = (k, text, props = {}) => <Field label={text} name={k}><input id={FIELD[k]} value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={`del-f-${k}`} {...props} /></Field>;
  return (
    <section aria-labelledby="del-list-h" data-testid="eg-deliverables" className="hr-cls bd-pages">
      <PageHeader id="del-list-h" srOnly title={t('del.registerTitle')} />
      <div className="actions-row no-print">
        {perms.includes('engg.deliverable.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="del-new">{t('del.new')}</button>}
        <span className="hr-links" data-testid="del-links"><Link to={fp ? `/engg/progress?projectId=${fp}` : '/engg/progress'}>{t('prog.title')}</Link> · <Link to={fp ? `/engg/vdr?projectId=${fp}` : '/engg/vdr'}>{t('nav.vdr')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" aria-label={t('del.new')} data-testid="del-new-form" onSubmit={create} noValidate>
          <h2>{t('del.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'del-f-title', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="del-error" />
          <div className="form-grid">
            <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="del-f-project" id="del-f-project" />
            {txt('deliverableNo', t('del.no'), { required: true, maxLength: 60 })}{txt('title', t('col.title'), { required: true, maxLength: 200 })}
            <Field label={t('col.discipline')} name="discipline"><select id="del-f-discipline" value={f.discipline} onChange={(e) => set('discipline', e.target.value)} data-testid="del-f-discipline">{DELIV_DISCIPLINES.map((k) => <option key={k} value={k}>{t(`ddisc.${k}`)}</option>)}</select></Field>
            <Field label={t('sub.type')} name="type"><select id="del-f-type" value={f.type} onChange={(e) => set('type', e.target.value)} data-testid="del-f-type">{DELIV_TYPES.map((k) => <option key={k} value={k}>{t(`dtype.${k}`)}</option>)}</select></Field>
            {txt('packageName', t('col.package'), { maxLength: 80 })}
            {txt('weight', t('prog.weight'), { inputMode: 'numeric', required: true })}
            {['planIfr', 'planIfa', 'planIfc', 'planAsbuilt'].map((k) => <Field key={k} label={t(`del.${k}`)} name={k}><input id={FIELD[k]} type="date" value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={`del-f-${k}`} /></Field>)}
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => setOpen(false)}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="del-create">{busy === 'create' ? t('cls.working') : t('del.create')}</button></div>
        </form>
      )}
      <ListReport listCode="engg.deliverables" endpoint="/engg/deliverables" title={t('del.registerTitle')} session={session.data} address rowHref={(r) => `/engg/deliverable?id=${r.id}`} onOpen={(r) => navigateTo(`/engg/deliverable?id=${r.id}`)} cardFields={['deliverableNo', 'title', 'milestone', 'progress']} statusKey="milestone"
        empty={{ title: t('del.emptyTitle'), text: t('del.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
