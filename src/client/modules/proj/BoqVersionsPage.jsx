import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { bq } from './api.js';
import { checkBoqVersion } from './checks.js';
import { FormSummary, useAct } from '../bd/cls.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// BOQ Versions (part 10.04, FR-01): the tender, contract and revised versions of the BOQ of every project with their status, items and totals; a new version starts from the award, another version or nothing; a revised version only comes from an approved variation.
// P314: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a version return to the same rows); New version, Import and the reports only with their
// rights; the new version checked before sending (the project, a name, the version copied from) in a summary linked to the field, the values kept, Create saying it is working and sent once; 44 px targets.
// The rows, counts and export are the server's, within the person's project scope.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'bq-f-project', vtype: 'bq-f-type', name: 'bq-f-name', from: 'bq-f-from', sourceVersionId: 'bq-f-source' };
export default function BoqVersionsPage() {
  const t = useT('proj');
  usePageTitle(t('bq.listTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const changeId = sp.get('change');
  const [open, setOpen] = useState(false); const [f, setF] = useState({ projectId: '', vtype: 'TENDER', name: '', from: 'AWARD', sourceVersionId: '' }); const act = useAct('proj'); const { error, busy } = act;
  const pq = useQuery({ queryKey: ['proj', 'boq-projects'], queryFn: bq.projects, retry: false, enabled: open });
  const vq = useQuery({ queryKey: ['proj', 'boq-source', f.projectId], queryFn: () => bq.versions(`&filter[projectId][eq]=${f.projectId}`), enabled: open && Boolean(f.projectId), retry: false });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { projectId: t('st.project'), vtype: t('f.type'), name: t('f.name'), from: t('bq.from'), sourceVersionId: t('bq.sourceVersion') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkBoqVersion(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => bq.create({ projectId: Number(f.projectId), vtype: f.vtype, name: f.name.trim(), from: f.from, ...(f.from === 'VERSION' ? { sourceVersionId: Number(f.sourceVersionId) } : {}) }));
    if (r?.id) navigateTo(`/proj/version?id=${r.id}`, { force: true });
  };
  return (
    <section aria-labelledby="bq-list-h" data-testid="boq-versions" className="hr-cls bd-pages">
      <PageHeader id="bq-list-h" srOnly title={t('bq.listTitle')} />
      {changeId && <p className="mdm-banner" role="status">{t('bq.changeOpen')}</p>}
      <div className="actions-row no-print">
        {perms.includes('proj.version.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="bq-new">{t('bq.new')}</button>}
        <span className="hr-links" data-testid="bq-links">{perms.includes('proj.boq.import') && <><Link to="/proj/boq-import">{t('bq.import')}</Link> · </>}<Link to="/proj/boq-reports">{t('bq.reports')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" onSubmit={create} noValidate aria-label={t('bq.new')} data-testid="bq-new-form">
          <h2>{t('bq.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'bq-f-name', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bq-error" />
          <div className="form-grid">
            <Field label={t('st.project')} name="projectId" error={error}><select value={f.projectId} onChange={(e) => set('projectId', e.target.value)} required id="bq-f-project" data-testid="bq-f-project"><option value="">{t('st.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.projectId} value={p.projectId}>{p.code} · {p.name}</option>)}</select></Field>
            <Field label={t('f.type')} name="vtype" error={error}><select value={f.vtype} onChange={(e) => set('vtype', e.target.value)} id="bq-f-type" data-testid="bq-f-type"><option value="TENDER">{t('bq.type.TENDER')}</option><option value="CONTRACT">{t('bq.type.CONTRACT')}</option></select></Field>
            <Field label={t('f.name')} name="name" error={error}><input value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={200} id="bq-f-name" data-testid="bq-f-name" /></Field>
            <Field label={t('bq.from')} name="from" error={error}><select value={f.from} onChange={(e) => set('from', e.target.value)} id="bq-f-from" data-testid="bq-f-from"><option value="AWARD">{t('bq.from.AWARD')}</option><option value="VERSION">{t('bq.from.VERSION')}</option><option value="EMPTY">{t('bq.from.EMPTY')}</option></select></Field>
            {f.from === 'VERSION' && <Field label={t('bq.sourceVersion')} name="sourceVersionId" error={error}><select value={f.sourceVersionId} onChange={(e) => set('sourceVersionId', e.target.value)} id="bq-f-source" data-testid="bq-f-source"><option value="">—</option>{(vq.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.docNo} · {v.name}</option>)}</select></Field>}
          </div>
          <p className="small muted">{t('bq.revisedNote')}</p>
          <div className="actions"><button type="button" className="btn" onClick={() => { act.setError(null); setOpen(false); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="bq-f-create">{busy === 'create' ? t('cls.working') : t('bq.create')}</button></div>
        </form>
      )}
      <ListReport listCode="proj.boq_versions" endpoint="/proj/versions" title={t('bq.listTitle')} session={session.data} address rowHref={(r) => `/proj/version?id=${r.id}`} onOpen={(r) => navigateTo(`/proj/version?id=${r.id}`)} cardFields={['docNo', 'name', 'typeLabel', 'statusLabel', 'total']} empty={{ title: t('bq.emptyTitle'), text: t('bq.emptyText') }} />
    </section>
  );
}
