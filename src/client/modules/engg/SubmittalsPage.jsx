import { useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { SUB_TYPES, dayIST, sb } from './api.js';
import { checkSubmittal } from './checks.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { FormSummary, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Submittal Register (part 11.03, FR-01, FR-02): every submittal of the projects you may see; a new one starts as a draft with its required-by date (or the site need date, the lead time and the review days).
// P344: the list's search, sort, page, size and filters in the address, the project kept (a reload, a shared link and Back from a submittal return to the same rows); New only with the right to create; the
// new submittal checked before sending (the project, a title of 3 to 200, a date, whole days for the lead and review times) in a summary linked to the field, the values kept (Create was greyed out without
// saying why), Create saying it is working and sent once; the schedule linked for the same project; 44 px targets. Numbers, required-by dates and the rows are the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'sub-f-project', type: 'sub-f-type', title: 'sub-f-title', specSection: 'sub-f-specSection', activityRef: 'sub-f-activityRef', itemId: 'sub-f-item', materialRef: 'sub-f-materialRef', make: 'sub-f-make', model: 'sub-f-model', supplier: 'sub-f-supplier', consultant: 'sub-f-consultant', hseRef: 'sub-f-hseRef', needDate: 'sub-f-need', leadTimeDays: 'sub-f-lead', reviewDays: 'sub-f-review' };
const empty = () => ({ projectId: '', type: 'MAR', title: '', specSection: '', activityRef: '', itemId: '', materialRef: '', make: '', model: '', supplier: '', consultant: '', needDate: dayIST(60), leadTimeDays: '21', reviewDays: '14', hseRef: '' });
export default function SubmittalsPage() {
  const t = useT('engg');
  usePageTitle(t('sub.registerTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  const act = useAct('engg'); const { error, busy } = act;
  const [open, setOpen] = useState(false); const [f, setF] = useState({ ...empty(), projectId: fp ?? '' });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('f.project'), type: t('sub.type'), title: t('col.title'), specSection: t('sub.spec'), activityRef: t('f.activity'), itemId: t('sub.item'), materialRef: t('sub.material'), make: t('sub.make'), model: t('sub.model'), supplier: t('sub.supplier'), consultant: t('rfi.consultant'), hseRef: t('sub.hse'), needDate: t('sub.needDate'), leadTimeDays: t('sub.leadTime'), reviewDays: t('sub.reviewDays') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkSubmittal(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => sb.create({ projectId: Number(f.projectId), type: f.type, title: f.title.trim(), specSection: f.specSection.trim() || null, activityRef: f.activityRef.trim() || null, itemId: f.itemId ? Number(f.itemId) : null, materialRef: f.materialRef.trim() || null, make: f.make.trim() || null, model: f.model.trim() || null, supplier: f.supplier.trim() || null, consultant: f.consultant.trim() || null, hseRef: f.hseRef.trim() || null, needDate: f.needDate || null, leadTimeDays: Number(f.leadTimeDays), reviewDays: Number(f.reviewDays) }));
    if (r?.id) navigateTo(`/engg/submittal?id=${r.id}`, { force: true });
  };
  const txt = (k, text, props = {}) => <Field label={text} name={k}><input id={FIELD[k]} value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={`sub-f-${k}`} {...props} /></Field>;
  return (
    <section aria-labelledby="sub-list-h" data-testid="eg-submittals" className="hr-cls bd-pages">
      <PageHeader id="sub-list-h" srOnly title={t('sub.registerTitle')} />
      <div className="actions-row no-print">
        {perms.includes('engg.submittal.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="sub-new">{t('sub.new')}</button>}
        <span className="hr-links" data-testid="sub-links"><Link to={fp ? `/engg/submittal-schedule?projectId=${fp}` : '/engg/submittal-schedule'}>{t('sub.scheduleTitle')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" aria-label={t('sub.new')} data-testid="sub-new-form" onSubmit={create} noValidate>
          <h2>{t('sub.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'sub-f-title', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="sub-error" />
          <div className="form-grid">
            <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="sub-f-project" id="sub-f-project" />
            <Field label={t('sub.type')} name="type"><select id="sub-f-type" value={f.type} onChange={(e) => set('type', e.target.value)} data-testid="sub-f-type">{SUB_TYPES.map((k) => <option key={k} value={k}>{t(`stype.${k}`)}</option>)}</select></Field>
            {txt('title', t('col.title'), { required: true, maxLength: 200 })}{txt('specSection', t('sub.spec'), { maxLength: 120 })}{txt('activityRef', t('f.activity'), { maxLength: 120 })}
            {f.type === 'MAR' && <>
              <LookupField id="sub-f-item" label={t('sub.item')} lookup="mdm/items" value={f.itemId} onChange={(v) => set('itemId', v)} />
              {txt('materialRef', t('sub.material'), { maxLength: 160 })}{txt('make', t('sub.make'), { maxLength: 120 })}{txt('model', t('sub.model'), { maxLength: 120 })}{txt('supplier', t('sub.supplier'), { maxLength: 160 })}
            </>}
            {f.type === 'METHOD_STATEMENT' && txt('hseRef', t('sub.hse'), { maxLength: 120 })}
            {txt('consultant', t('rfi.consultant'), { maxLength: 160 })}
            <Field label={t('sub.needDate')} name="needDate"><input id="sub-f-need" type="date" value={f.needDate} onChange={(e) => set('needDate', e.target.value)} data-testid="sub-f-need" /></Field>
            <Field label={t('sub.leadTime')} name="leadTimeDays"><input id="sub-f-lead" inputMode="numeric" value={f.leadTimeDays} onChange={(e) => set('leadTimeDays', e.target.value)} data-testid="sub-f-lead" /></Field>
            <Field label={t('sub.reviewDays')} name="reviewDays"><input id="sub-f-review" inputMode="numeric" value={f.reviewDays} onChange={(e) => set('reviewDays', e.target.value)} data-testid="sub-f-review" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => setOpen(false)}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="sub-create">{busy === 'create' ? t('cls.working') : t('sub.create')}</button></div>
        </form>
      )}
      <ListReport listCode="engg.submittals" endpoint="/engg/submittals" title={t('sub.registerTitle')} session={session.data} address rowHref={(r) => `/engg/submittal?id=${r.id}`} onOpen={(r) => navigateTo(`/engg/submittal?id=${r.id}`)} cardFields={['submittalNo', 'title', 'typeLabel', 'statusLabel']} statusKey="statusLabel"
        empty={{ title: t('sub.emptyTitle'), text: t('sub.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
