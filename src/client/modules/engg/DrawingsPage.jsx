import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { DISCIPLINES, ORIGINATORS, SIZES, STATUS_CODES, dayIST, eg } from './api.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { checkNewDrawing } from './checks.js';
import { FormSummary, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Drawing Register (part 11.01, FR-01): every drawing with its current revision and status code; a new drawing starts with its first revision as a draft.
// P335: the list's search, sort, page, size and filters in the address, the project kept (a reload, a shared link and Back from a drawing return to the same rows); New only with the right to create; the
// new drawing checked before sending (the project, a number of 2 to 60, a title of 3 to 200, the first revision, a date) in a summary linked to the field, the values kept (Create was greyed out without
// saying why), Create saying it is working and sent once; the dashboard and transmittals linked for the same project; 44 px targets. Numbers, status codes and the rows are the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'eg-f-project', drawingNo: 'eg-f-no', title: 'eg-f-title', discipline: 'eg-f-discipline', packageName: 'eg-f-package', scale: 'eg-f-scale', sheetSize: 'eg-f-size', originatorType: 'eg-f-originatorType', originator: 'eg-f-originator', plannedReceipt: 'eg-f-planned', wbsId: 'eg-f-wbs', locationId: 'eg-f-location', links: 'eg-f-activity', label: 'eg-f-label', revision: 'eg-f-label', statusCode: 'eg-f-statusCode', changeNote: 'eg-f-note' };
const empty = () => ({ projectId: '', drawingNo: '', title: '', discipline: 'STRUCTURAL', packageName: '', scale: '', sheetSize: 'A1', originatorType: 'CONSULTANT', originator: '', plannedReceipt: '', wbsId: '', locationId: '', activity: '', label: 'A', statusCode: 'IFC', changeNote: '' });
export default function DrawingsPage() {
  const t = useT('engg');
  usePageTitle(t('reg.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  const act = useAct('engg'); const { error, busy } = act;
  const [open, setOpen] = useState(false); const [f, setF] = useState({ ...empty(), projectId: fp ?? '' });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const st = useQuery({ queryKey: ['engg', 'structure', f.projectId], queryFn: () => eg.structure(f.projectId), enabled: open && Boolean(f.projectId), retry: false });
  const label = { projectId: t('f.project'), drawingNo: t('col.drawingNo'), title: t('col.title'), discipline: t('col.discipline'), packageName: t('col.package'), scale: t('f.scale'), sheetSize: t('f.size'), originatorType: t('f.originatorType'), originator: t('f.originator'), plannedReceipt: t('col.planned'), wbsId: t('f.wbs'), locationId: t('f.location'), links: t('f.activity'), label: t('f.revision'), revision: t('f.revision'), statusCode: t('f.statusCode'), changeNote: t('f.changeNote') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkNewDrawing(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('create', () => {
      const links = f.activity.trim() ? [{ type: 'ACTIVITY', ref: f.activity.trim() }] : [];
      return eg.createDrawing({ projectId: Number(f.projectId), drawingNo: f.drawingNo.trim(), title: f.title.trim(), discipline: f.discipline, packageName: f.packageName.trim() || null, scale: f.scale.trim() || null, sheetSize: f.sheetSize, originatorType: f.originatorType, originator: f.originator.trim() || null,
        plannedReceipt: f.plannedReceipt || null, wbsId: f.wbsId ? Number(f.wbsId) : null, locationId: f.locationId ? Number(f.locationId) : null, links, revision: { label: f.label.trim(), statusCode: f.statusCode, changeNote: f.changeNote.trim() || null, receivedOn: dayIST() } });
    });
    if (r?.id) navigateTo(`/engg/drawing?id=${r.id}`, { force: true });
  };
  const sel = (k, label, opts, tk) => <Field label={label} name={k}><select id={`eg-f-${k}`} value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={`eg-f-${k}`}>{opts.map((o) => <option key={o} value={o}>{t(`${tk}.${o}`)}</option>)}</select></Field>;
  return (
    <section aria-labelledby="eg-list-h" data-testid="eg-drawings" className="hr-cls bd-pages">
      <PageHeader id="eg-list-h" srOnly title={t('reg.title')} />
      <div className="actions-row no-print">
        {perms.includes('engg.drawing.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="eg-new">{t('reg.new')}</button>}
        <span className="hr-links" data-testid="eg-links"><Link to={fp ? `/engg/dashboard?projectId=${fp}` : '/engg/dashboard'}>{t('dash.title')}</Link> · <Link to={fp ? `/engg/transmittals?filter[projectId]=${fp}` : '/engg/transmittals'}>{t('nav.transmittals')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" aria-label={t('reg.new')} data-testid="eg-new-form" onSubmit={create} noValidate>
          <h2>{t('reg.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'eg-f-no', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="eg-error" />
          <div className="form-grid">
            <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="eg-f-project" id="eg-f-project" />
            <Field label={t('col.drawingNo')} name="drawingNo"><input id="eg-f-no" value={f.drawingNo} onChange={(e) => set('drawingNo', e.target.value)} required maxLength={60} data-testid="eg-f-no" /></Field>
            <Field label={t('col.title')} name="title"><input id="eg-f-title" value={f.title} onChange={(e) => set('title', e.target.value)} required maxLength={200} data-testid="eg-f-title" /></Field>
            {sel('discipline', t('col.discipline'), DISCIPLINES, 'disc')}
            <Field label={t('col.package')} name="packageName"><input id="eg-f-package" value={f.packageName} onChange={(e) => set('packageName', e.target.value)} maxLength={80} data-testid="eg-f-package" /></Field>
            <Field label={t('f.scale')} name="scale"><input id="eg-f-scale" value={f.scale} onChange={(e) => set('scale', e.target.value)} maxLength={20} placeholder="1:50" /></Field>
            <Field label={t('f.size')} name="sheetSize"><select id="eg-f-size" value={f.sheetSize} onChange={(e) => set('sheetSize', e.target.value)}>{SIZES.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
            {sel('originatorType', t('f.originatorType'), ORIGINATORS, 'orig')}
            <Field label={t('f.originator')} name="originator"><input id="eg-f-originator" value={f.originator} onChange={(e) => set('originator', e.target.value)} maxLength={120} /></Field>
            <Field label={t('col.planned')} name="plannedReceipt"><input id="eg-f-planned" type="date" value={f.plannedReceipt} onChange={(e) => set('plannedReceipt', e.target.value)} data-testid="eg-f-planned" /></Field>
            <Field label={t('f.wbs')} name="wbsId"><select id="eg-f-wbs" value={f.wbsId} onChange={(e) => set('wbsId', e.target.value)}><option value="">—</option>{(st.data?.wbs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>
            <Field label={t('f.location')} name="locationId"><select id="eg-f-location" value={f.locationId} onChange={(e) => set('locationId', e.target.value)}><option value="">—</option>{(st.data?.locations ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>
            <Field label={t('f.activity')} name="links"><input id="eg-f-activity" value={f.activity} onChange={(e) => set('activity', e.target.value)} maxLength={120} data-testid="eg-f-activity" /></Field>
            <Field label={t('f.revision')} name="revision"><input id="eg-f-label" value={f.label} onChange={(e) => set('label', e.target.value)} required maxLength={10} data-testid="eg-f-label" /></Field>
            {sel('statusCode', t('f.statusCode'), STATUS_CODES, 'code')}
            <Field label={t('f.changeNote')} name="changeNote"><input id="eg-f-note" value={f.changeNote} onChange={(e) => set('changeNote', e.target.value)} maxLength={2000} /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => setOpen(false)}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="eg-create">{busy === 'create' ? t('cls.working') : t('reg.create')}</button></div>
        </form>
      )}
      <ListReport listCode="engg.drawings" endpoint="/engg/drawings" title={t('reg.title')} session={session.data} address rowHref={(r) => `/engg/drawing?id=${r.id}`} onOpen={(r) => navigateTo(`/engg/drawing?id=${r.id}`)} cardFields={['drawingNo', 'title', 'revision', 'statusCode']} statusKey="statusCode"
        empty={{ title: t('reg.emptyTitle'), text: t('reg.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
