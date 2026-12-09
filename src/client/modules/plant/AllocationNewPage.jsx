import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { fmtDate, pa } from './api.js';
import { Act, Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkAllocation } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// New allocation (part 17.02, FR-02): a machine of the fleet for a project, site and period, usually against an approved requisition. The machine list shows who is free for the period and whose certificates are in order.
// P492: saving is never greyed out: what the server would refuse is checked first (the project, the machine, real dates in order, a site only with its project, the rate in rupees) and said in a
// summary linked to each field, with every value kept. Sending for approval is asked first and names the machine, the project and the period; leaving with changes asks before they are lost. When the
// server refuses (the machine is taken for those days, a certificate lapses, someone changed the draft meanwhile) it is said and nothing typed is lost; a draft already made is updated rather than made
// twice. Availability and the certificates are the server's.
const blank = { requisitionId: '', equipmentId: '', projectId: '', siteId: '', fromDate: '', toDate: '', internalRate: '', rateBasis: 'DAY' };
const LABEL = { projectId: 'project', siteId: 'site', fromDate: 'a.from', toDate: 'a.to', equipmentId: 'a.machine', internalRate: 'a.rate', rateBasis: 'a.rateBasis', requisitionId: 'a.requisition' };
const ID = { projectId: 'an-project-i', siteId: 'an-site-i', fromDate: 'an-from-i', toDate: 'an-to-i', equipmentId: 'an-equipment-i', internalRate: 'an-rate-i', rateBasis: 'an-basis-i', requisitionId: 'an-equipment-i' };

export default function AllocationNewPage() {
  const t = useT('plant'); const [a] = useAddress({ id: '', requisitionId: '', equipmentId: '' }); const id = Number(a.id) || null; const preReq = a.requisitionId || null; const preEq = a.equipmentId || null; usePageTitle(id ? t('a.allocEdit') : t('a.allocNew'));
  const oq = useQuery({ queryKey: ['plant', 'alloc-options'], queryFn: pa.options, retry: false });
  const eq = useQuery({ queryKey: ['plant', 'alloc', id], queryFn: () => pa.alloc(id), enabled: Boolean(id), retry: false }); const rq = useQuery({ queryKey: ['plant', 'req', preReq], queryFn: () => pa.req(preReq), enabled: Boolean(preReq && !id), retry: false });
  const act = usePlantAct(); const [f, setF] = useState(blank); const [start, setStart] = useState(blank); const [loaded, setLoaded] = useState(false); const [made, setMade] = useState(null); const [version, setVersion] = useState(null); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  useEffect(() => {
    if (loaded) return; const x = eq.data;
    if (x) { setLoaded(true); setVersion(x.version); const v = { requisitionId: x.requisitionId ? String(x.requisitionId) : '', equipmentId: String(x.equipmentId), projectId: String(x.projectId), siteId: x.siteId ? String(x.siteId) : '', fromDate: x.fromDate, toDate: x.toDate, internalRate: x.internalRate == null ? '' : String(x.internalRate / 100), rateBasis: x.rateBasis }; setF(v); setStart(v); }
    else if (rq.data) { setLoaded(true); const r = rq.data; const v = { ...blank, requisitionId: String(r.id), equipmentId: preEq ?? '', projectId: String(r.projectId), siteId: r.siteId ? String(r.siteId) : '', fromDate: r.fromDate, toDate: r.toDate }; setF(v); setStart(v); }
  }, [eq.data, rq.data, loaded, preEq]);
  const classId = rq.data?.classItemId; const av = useQuery({ queryKey: ['plant', 'avail-alloc', classId, f.fromDate, f.toDate, id], queryFn: () => pa.availability({ classItemId: classId, fromDate: f.fromDate, toDate: f.toDate, ...(id ? { excludeAllocationId: id } : {}) }), enabled: Boolean(f.fromDate && f.toDate && f.toDate >= f.fromDate), retry: false });
  if (oq.error?.status === 403 || eq.error?.status === 403 || eq.error?.status === 404) return <NoPermission what={t('a.allocNew')} permission="plant.allocation.create" />; if (oq.isPending || (id && eq.isPending) || (preReq && !id && rq.isPending)) return <Skeleton label={t('a.allocNew')} rows={5} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const sites = o.sites.filter((s) => String(s.projectId) === String(f.projectId)); const rows = av.data?.rows ?? []; const machine = rows.find((m) => String(m.equipmentId) === String(f.equipmentId));
  const changed = JSON.stringify(f) !== JSON.stringify(start);
  const body = () => ({ equipmentId: Number(f.equipmentId), projectId: Number(f.projectId), siteId: f.siteId ? Number(f.siteId) : null, requisitionId: f.requisitionId ? Number(f.requisitionId) : null, fromDate: f.fromDate, toDate: f.toDate, internalRate: f.internalRate === '' ? 0 : Number(f.internalRate), rateBasis: f.rateBasis });
  const save = async (submit) => {
    const found = checkAllocation(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const pj = o.projects.find((p) => String(p.id) === String(f.projectId));
    if (submit && !act.ask(t('a.allocNewAsk', { asset: machine?.assetCode ?? '', project: pj?.code ?? '', from: fmtDate(f.fromDate), to: fmtDate(f.toDate) }))) return;
    const key = submit ? 'submit' : 'save'; const rid = id ?? made;
    const r = await act.run(key, () => (rid ? pa.allocUpdate(rid, { ...body(), rowVersion: version ?? undefined }) : pa.allocCreate(body())), submit ? null : t('saved'));
    if (!r) return; if (!id) setMade(r.id); setVersion(r.version ?? null); setStart(f);
    if (submit && !(await act.run(key, () => pa.allocAct(r.id, 'submit'), t('submitted')))) return;
    navigateTo(`/plant/allocations?id=${r.id}`, { force: true });
  };
  const leave = () => { if (!changed || act.ask(t('discardAsk'))) navigateTo(id ? `/plant/allocations?id=${id}` : '/plant/allocations', { force: true }); };
  const req = <span aria-hidden="true" className="muted"> *</span>;
  const fieldOf = Object.fromEntries(Object.entries(LABEL).map(([k, l]) => [k, [ID[k], t(l)]]));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="an-h" data-testid="plant-al-new"><PageHeader id="an-h" title={id ? t('a.allocEdit') : t('a.allocNew')} subtitle={<>{t('a.allocNewIntro')}{rq.data ? <> · {t('a.against')} {rq.data.docNo} ({rq.data.qty} × {rq.data.class})</> : null}</>} />
      <Related t={t} links={[{ to: '/plant/allocations', text: t('a.allocTitle'), testid: 'an-list' }, ...(rq.data ? [{ to: `/plant/requisitions?id=${rq.data.id}`, text: rq.data.docNo, testid: 'an-req' }] : []), ...(id ? [{ to: `/plant/allocations?id=${id}`, text: eq.data?.docNo ?? '', testid: 'an-record' }] : []), { to: '/plant/gantt', text: t('a.ganttTitle'), testid: 'an-gantt' }]} testid="an-related" />
      <p className="muted small">{t('requiredNote')}</p>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="an-h" testid="an" />
      {made && !id && <p className="mdm-banner" role="status" data-testid="an-made">{t('draftMade')}</p>}
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} aria-labelledby="an-h" className="pr-form">
        <section className="mdm-panel" aria-labelledby="an-s1"><h2 id="an-s1">{t('a.secPlace')}</h2><div className="form-grid">
          <Field label={<>{t('project')}{req}</>} name="projectId" error={act.error}><select id={ID.projectId} value={f.projectId} onChange={(ev) => setF({ ...f, projectId: ev.target.value, siteId: '' })} aria-required="true" data-testid="an-project"><option value="">{t('choose')}</option>{o.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('site')} name="siteId" error={act.error}><select id={ID.siteId} value={f.siteId} onChange={(ev) => set('siteId', ev.target.value)} disabled={!f.projectId} data-testid="an-site"><option value="">{t('noSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
          <Field label={<>{t('a.from')}{req}</>} name="fromDate" error={act.error}><input id={ID.fromDate} type="date" value={f.fromDate} onChange={(ev) => set('fromDate', ev.target.value)} aria-required="true" data-testid="an-from" /></Field>
          <Field label={<>{t('a.to')}{req}</>} name="toDate" error={act.error}><input id={ID.toDate} type="date" value={f.toDate} min={f.fromDate || undefined} onChange={(ev) => set('toDate', ev.target.value)} aria-required="true" data-testid="an-to" /></Field></div></section>
        <section className="mdm-panel" aria-labelledby="an-s2"><h2 id="an-s2">{t('a.secMachine')}</h2>
          <Field label={<>{t('a.machine')}{req}</>} name="equipmentId" error={act.error}><select id={ID.equipmentId} value={f.equipmentId} onChange={(ev) => set('equipmentId', ev.target.value)} aria-required="true" data-testid="an-equipment"><option value="">{f.fromDate && f.toDate ? t('choose') : t('a.periodFirst')}</option>{rows.map((m) => <option key={m.equipmentId} value={m.equipmentId}>{m.assetCode} · {m.class}{m.usable ? '' : ` — ${t('a.notUsable')}`}</option>)}{f.equipmentId && !machine && <option value={f.equipmentId}>{eq.data?.assetCode ?? f.equipmentId}</option>}</select></Field>
          {machine && !machine.usable && <p className="field-error" role="alert" data-testid="an-machine-problem">{machine.free ? machine.problems.join('; ') : t('a.busy', { d: machine.conflict.docNo })}</p>}{machine?.lapsesDuring?.length > 0 && <p className="mdm-banner" role="status" data-testid="an-lapses">{t('a.lapsesDuring', { list: machine.lapsesDuring.map((l) => `${t(`dt.${l.docType}`)} ${fmtDate(l.validUntil)}`).join(', ') })}</p>}
          <div className="form-grid"><Field label={t('a.rate')} name="internalRate" error={act.error}><input id={ID.internalRate} type="number" inputMode="decimal" min="0" step="0.01" value={f.internalRate} onChange={(ev) => set('internalRate', ev.target.value)} data-testid="an-rate" /></Field>
            <Field label={t('a.rateBasis')} name="rateBasis" error={act.error}><select id={ID.rateBasis} value={f.rateBasis} onChange={(ev) => set('rateBasis', ev.target.value)} data-testid="an-basis">{o.rateBasis.map((b) => <option key={b.id} value={b.id}>{t(`a.rb.${b.id}`)}</option>)}</select></Field></div></section>
        <div className="pr-actions pr-big" data-testid="an-actions"><Act t={t} act={act} k="save" label={t('saveDraft')} onClick={() => save(false)} testid="an-save" /><Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => save(true)} testid="an-submit" /><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={leave} data-testid="an-cancel">{t('cancel')}</button></div></form>
    </section>
  );
}
