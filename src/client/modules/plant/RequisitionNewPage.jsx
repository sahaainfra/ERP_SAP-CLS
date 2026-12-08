import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { pa } from './api.js';
import { Act, Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkRequisition } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// New equipment requisition (part 17.02, FR-01): the class, capacity, quantity, period, purpose and activity; the availability of the fleet for the period is shown while the form is filled.
// P490: saving is never greyed out: what the server would refuse is checked first (the project and class; a whole quantity from 1 to 1000; real dates with the end not before the start; what it
// is for in 3 to 300 characters; the capacity length) and said in a summary linked to each field, with every value kept. Sending for approval is asked first and names what is asked for; leaving with
// changes asks before they are lost. When the server refuses (the activity of another project, a change by someone else meanwhile) it is said and nothing typed is lost; a draft already made is
// opened rather than made twice. Availability is the server's.
const blank = { projectId: '', siteId: '', classItemId: '', capacity: '', qty: '1', fromDate: '', toDate: '', purpose: '', activityId: '', priority: 'NORMAL' };
const LABEL = { projectId: 'project', siteId: 'site', classItemId: 'class', capacity: 'capacity', qty: 'a.qtyMachines', fromDate: 'a.from', toDate: 'a.to', purpose: 'a.purpose', activityId: 'a.activity' };
const ID = { projectId: 'rn-project-i', siteId: 'rn-site-i', classItemId: 'rn-class-i', capacity: 'rn-capacity-i', qty: 'rn-qty-i', fromDate: 'rn-from-i', toDate: 'rn-to-i', purpose: 'rn-purpose-i', activityId: 'rn-activity-i' };

export default function RequisitionNewPage() {
  const t = useT('plant'); const [a] = useAddress({ id: '' }); const id = Number(a.id) || null; usePageTitle(id ? t('a.reqEdit') : t('a.reqNew')); const oq = useQuery({ queryKey: ['plant', 'req-options'], queryFn: pa.reqOptions, retry: false });
  const eq = useQuery({ queryKey: ['plant', 'req', id], queryFn: () => pa.req(id), enabled: Boolean(id), retry: false }); const act = usePlantAct();
  const [f, setF] = useState(blank); const [start, setStart] = useState(blank); const [loaded, setLoaded] = useState(false); const [made, setMade] = useState(null); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  useEffect(() => { const x = eq.data; if (x && !loaded) { setLoaded(true); const v = { projectId: String(x.projectId), siteId: x.siteId ? String(x.siteId) : '', classItemId: String(x.classItemId), capacity: x.capacity ?? '', qty: String(x.qty), fromDate: x.fromDate, toDate: x.toDate, purpose: x.purpose, activityId: x.activityId ? String(x.activityId) : '', priority: x.priority }; setF(v); setStart(v); } }, [eq.data, loaded]);
  const av = useQuery({ queryKey: ['plant', 'avail-form', f.classItemId, f.fromDate, f.toDate], queryFn: () => pa.availability({ classItemId: f.classItemId, fromDate: f.fromDate, toDate: f.toDate }), enabled: Boolean(f.classItemId && f.fromDate && f.toDate && f.toDate >= f.fromDate), retry: false });
  if (oq.error?.status === 403 || eq.error?.status === 403 || eq.error?.status === 404) return <NoPermission what={t('a.reqNew')} permission="plant.requisition.create" />; if (oq.isPending || (id && eq.isPending)) return <Skeleton label={t('a.reqNew')} rows={5} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const sites = o.sites.filter((s) => String(s.projectId) === String(f.projectId)); const acts = o.activities.filter((x) => String(x.projectId) === String(f.projectId));
  const changed = JSON.stringify(f) !== JSON.stringify(start);
  const body = () => ({ projectId: Number(f.projectId), siteId: f.siteId ? Number(f.siteId) : null, classItemId: Number(f.classItemId), capacity: f.capacity.trim() || null, qty: Number(f.qty), fromDate: f.fromDate, toDate: f.toDate, purpose: f.purpose.trim(), activityId: f.activityId ? Number(f.activityId) : null, priority: f.priority });
  const save = async (submit) => {
    const found = checkRequisition(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const cls = o.classes.find((c) => String(c.id) === String(f.classItemId)); const pj = o.projects.find((p) => String(p.id) === String(f.projectId));
    if (submit && !act.ask(t('a.submitNewAsk', { n: Number(f.qty), cls: cls?.name ?? '', project: pj?.code ?? '', from: f.fromDate, to: f.toDate }))) return;
    const key = submit ? 'submit' : 'save'; const rid = id ?? made;
    const r = await act.run(key, () => (rid ? pa.reqUpdate(rid, { ...body(), rowVersion: rid === id ? eq.data?.version : undefined }) : pa.reqCreate(body())), submit ? null : t('saved'));
    if (!r) return; if (!id) setMade(r.id); setStart(f);
    if (submit && !(await act.run(key, () => pa.reqAct(r.id, 'submit'), t('submitted')))) return;
    navigateTo(`/plant/requisitions?id=${r.id}`, { force: true });
  };
  const leave = () => { if (!changed || act.ask(t('discardAsk'))) navigateTo(id ? `/plant/requisitions?id=${id}` : '/plant/requisitions', { force: true }); };
  const req = <span aria-hidden="true" className="muted"> *</span>;
  const fieldOf = Object.fromEntries(Object.entries(LABEL).map(([k, l]) => [k, [ID[k], t(l)]]));
  const want = Number(f.qty) || 1;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rn-h" data-testid="plant-rq-new"><PageHeader id="rn-h" title={id ? t('a.reqEdit') : t('a.reqNew')} subtitle={t('a.reqNewIntro')} />
      <Related t={t} links={[{ to: '/plant/requisitions', text: t('a.reqTitle'), testid: 'rn-list' }, ...(id ? [{ to: `/plant/requisitions?id=${id}`, text: eq.data?.docNo ?? '', testid: 'rn-record' }] : [])]} testid="rn-related" />
      <p className="muted small">{t('requiredNote')}</p>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="rn-h" testid="rn" />
      {made && !id && <p className="mdm-banner" role="status" data-testid="rn-made">{t('draftMade')}</p>}
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} aria-labelledby="rn-h" className="pr-form">
      <section className="mdm-panel" aria-labelledby="rn-s1"><h2 id="rn-s1">{t('a.secWhere')}</h2><div className="form-grid">
        <Field label={<>{t('project')}{req}</>} name="projectId" error={act.error}><select id={ID.projectId} value={f.projectId} onChange={(ev) => setF({ ...f, projectId: ev.target.value, siteId: '', activityId: '' })} data-testid="rn-project" aria-required="true"><option value="">{t('choose')}</option>{o.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('site')} name="siteId" error={act.error}><select id={ID.siteId} value={f.siteId} onChange={(ev) => set('siteId', ev.target.value)} disabled={!f.projectId} data-testid="rn-site"><option value="">{t('noSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label={t('a.activity')} name="activityId" error={act.error}><select id={ID.activityId} value={f.activityId} onChange={(ev) => set('activityId', ev.target.value)} disabled={!f.projectId} data-testid="rn-activity"><option value="">{t('a.noActivity')}</option>{acts.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field></div></section>
      <section className="mdm-panel" aria-labelledby="rn-s2"><h2 id="rn-s2">{t('a.secWhat')}</h2><div className="form-grid">
        <Field label={<>{t('class')}{req}</>} name="classItemId" error={act.error}><select id={ID.classItemId} value={f.classItemId} onChange={(ev) => set('classItemId', ev.target.value)} data-testid="rn-class" aria-required="true"><option value="">{t('choose')}</option>{o.classes.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
        <Field label={t('capacity')} name="capacity" error={act.error}><input id={ID.capacity} value={f.capacity} onChange={(ev) => set('capacity', ev.target.value)} maxLength={80} data-testid="rn-capacity" /></Field>
        <Field label={<>{t('a.qtyMachines')}{req}</>} name="qty" error={act.error}><input id={ID.qty} type="number" inputMode="numeric" min="1" max="1000" step="1" value={f.qty} onChange={(ev) => set('qty', ev.target.value)} aria-required="true" data-testid="rn-qty" /></Field>
        <Field label={<>{t('a.from')}{req}</>} name="fromDate" error={act.error}><input id={ID.fromDate} type="date" value={f.fromDate} onChange={(ev) => set('fromDate', ev.target.value)} aria-required="true" data-testid="rn-from" /></Field>
        <Field label={<>{t('a.to')}{req}</>} name="toDate" error={act.error}><input id={ID.toDate} type="date" value={f.toDate} min={f.fromDate || undefined} onChange={(ev) => set('toDate', ev.target.value)} aria-required="true" data-testid="rn-to" /></Field>
        <Field label={t('a.priority')} name="priority" error={act.error}><select id="rn-priority-i" value={f.priority} onChange={(ev) => set('priority', ev.target.value)} data-testid="rn-priority">{o.priorities.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field></div>
        <Field label={<>{t('a.purpose')}{req}</>} name="purpose" error={act.error}><textarea id={ID.purpose} value={f.purpose} onChange={(ev) => set('purpose', ev.target.value)} rows={2} maxLength={300} className="pl-wide" aria-required="true" data-testid="rn-purpose" /></Field>
        {av.data && <p className={av.data.usable >= want ? 'mdm-banner' : 'field-error'} role="status" data-testid="rn-avail">{av.data.usable >= want ? t('a.availOk', { n: av.data.usable }) : t('a.availShort', { n: av.data.usable, q: want })}</p>}</section>
      <div className="pr-actions pr-big" data-testid="rn-actions"><Act t={t} act={act} k="save" label={t('saveDraft')} onClick={() => save(false)} testid="rn-save" /><Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => save(true)} testid="rn-submit" /><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={leave} data-testid="rn-cancel">{t('cancel')}</button></div></form>
    </section>
  );
}
