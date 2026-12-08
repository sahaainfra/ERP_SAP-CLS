import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { pl } from './api.js';
import { Act, Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkEquipment } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// New Equipment (part 17.01, FR-01): grouped sections, required markers, the rules of the server shown inline, a draft that can be saved at any time, and send for approval. The same form edits a draft or a returned entry.
// P488: saving is never greyed out: what the server would refuse is checked first (the class; the owner of a hired machine; the year, rupees, litres and norm; a site only with its project; the
// lengths) and said in a summary linked to each field, with every value kept; the units are in the labels. Sending for approval is asked first; leaving with changes asks before they are lost. When
// the server refuses (a duplicate code or registration, a change by someone else meanwhile) it is said and nothing typed is lost; a draft already made is opened rather than made twice.
const blank = { assetCode: '', classItemId: '', make: '', model: '', year: '', serialNo: '', chassisNo: '', engineNo: '', regNo: '', capacity: '', ownership: 'OWNED', ownerPartnerId: '', purchaseValue: '', purchaseDate: '', meterType: 'HOURS', fuelType: 'DIESEL', tankCapacity: '', fuelNorm: '', gpsDeviceId: '', roadVehicle: false, lifting: false, operatorRequired: false, operatorLicenceClass: '', projectId: '', siteId: '' };
const num = (v) => (v === '' || v == null ? 0 : Number(v)); const orNull = (v) => (v === '' || v == null ? null : String(v).trim() || null);
const fromServer = (x) => ({ ...blank, assetCode: x.assetCode, classItemId: String(x.classItemId), make: x.make ?? '', model: x.model ?? '', year: x.year ?? '', serialNo: x.serialNo ?? '', chassisNo: x.chassisNo ?? '', engineNo: x.engineNo ?? '', regNo: x.regNo ?? '', capacity: x.capacity ?? '', ownership: x.ownership, ownerPartnerId: x.ownerPartnerId ? String(x.ownerPartnerId) : '', purchaseValue: x.purchaseValue == null ? '' : x.purchaseValue / 100, purchaseDate: x.purchaseDate ?? '', meterType: x.meterType, fuelType: x.fuelType, tankCapacity: x.tankCapacity ?? '', fuelNorm: x.fuelNorm ?? '', gpsDeviceId: x.gpsDeviceId ?? '', roadVehicle: x.roadVehicle, lifting: x.lifting, operatorRequired: x.operatorRequired, operatorLicenceClass: x.operatorLicenceClass ?? '', projectId: x.projectId ? String(x.projectId) : '', siteId: x.siteId ? String(x.siteId) : '' });
const LABEL = { assetCode: 'assetCode', classItemId: 'class', make: 'make', model: 'model', year: 'year', regNo: 'regNo', serialNo: 'serialNo', chassisNo: 'chassisNo', engineNo: 'engineNo', capacity: 'capacity', ownerPartnerId: 'owner', purchaseValue: 'purchaseValueRs', purchaseDate: 'purchaseDate', tankCapacity: 'tankL', fuelNorm: 'fuelNorm', gpsDeviceId: 'gps', operatorLicenceClass: 'licenceClass', projectId: 'project', siteId: 'site' };

export default function EquipmentNewPage() {
  const t = useT('plant'); const [a] = useAddress({ id: '' }); const id = Number(a.id) || null; usePageTitle(id ? t('editTitle') : t('newTitle')); const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false });
  const eq = useQuery({ queryKey: ['plant', 'eq', id], queryFn: () => pl.equipment(id), enabled: Boolean(id), retry: false }); const act = usePlantAct();
  const [f, setF] = useState(blank); const [start, setStart] = useState(blank); const [loaded, setLoaded] = useState(false); const [made, setMade] = useState(null); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  useEffect(() => { const x = eq.data; if (x && !loaded) { setLoaded(true); const v = fromServer(x); setF(v); setStart(v); } }, [eq.data, loaded]);
  if (oq.error?.status === 403 || eq.error?.status === 403 || eq.error?.status === 404) return <NoPermission what={t('newTitle')} permission="plant.equipment.create" />; if (oq.isPending || (id && eq.isPending)) return <Skeleton label={t('newTitle')} rows={5} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const sites = o.sites.filter((s) => String(s.projectId) === String(f.projectId)); const unit = f.meterType === 'HOURS' ? 'L_PER_HOUR' : 'KM_PER_L';
  const changed = JSON.stringify(f) !== JSON.stringify(start);
  const body = () => ({ assetCode: orNull(f.assetCode), classItemId: Number(f.classItemId), make: orNull(f.make), model: orNull(f.model), year: f.year === '' ? null : Number(f.year), serialNo: orNull(f.serialNo), chassisNo: orNull(f.chassisNo), engineNo: orNull(f.engineNo), regNo: orNull(f.regNo), capacity: orNull(f.capacity), ownership: f.ownership, ownerPartnerId: f.ownership === 'OWNED' || !f.ownerPartnerId ? null : Number(f.ownerPartnerId), purchaseValue: f.ownership === 'OWNED' ? num(f.purchaseValue) : 0, purchaseDate: f.ownership === 'OWNED' ? orNull(f.purchaseDate) : null, meterType: f.meterType, fuelType: f.fuelType, tankCapacity: num(f.tankCapacity), fuelNorm: num(f.fuelNorm), fuelNormUnit: unit, gpsDeviceId: orNull(f.gpsDeviceId), roadVehicle: f.roadVehicle, lifting: f.lifting, operatorRequired: f.operatorRequired, operatorLicenceClass: f.operatorRequired ? orNull(f.operatorLicenceClass) : null, projectId: f.projectId ? Number(f.projectId) : null, siteId: f.siteId ? Number(f.siteId) : null });
  const save = async (submit) => {
    const found = checkEquipment({ ...f, ...(f.ownership === 'OWNED' ? {} : { purchaseValue: '', purchaseDate: '' }), ...(f.operatorRequired ? {} : { operatorLicenceClass: '' }) }, { submit }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (submit && !act.ask(t('submitNewAsk', { what: [f.assetCode.trim() || t('autoCode'), f.make, f.model].filter(Boolean).join(' ') }))) return;
    const key = submit ? 'submit' : 'save'; const rid = id ?? made;
    const r = await act.run(key, () => (rid ? pl.update(rid, { ...body(), rowVersion: rid === id ? eq.data?.version : undefined }) : pl.create({ ...body(), state: 'AVAILABLE' })), submit ? null : t('saved'));
    if (!r) return; if (!id) setMade(r.id); setStart(f);
    if (submit && !(await act.run(key, () => pl.act(r.id, 'submit'), t('submitted')))) return;
    navigateTo(`/plant/equipment?id=${r.id}`, { force: true });
  };
  const leave = () => { if (!changed || act.ask(t('discardAsk'))) navigateTo(id ? `/plant/equipment?id=${id}` : '/plant/equipment', { force: true }); };
  const req = <span aria-hidden="true" className="muted"> *</span>;
  const inp = (k, label, extra = {}, required = false) => <Field label={<>{label}{required && req}</>} name={k} error={act.error}><input id={`en-${k}-i`} value={f[k]} onChange={(ev) => set(k, ev.target.value)} data-testid={`en-${k}`} aria-required={required} {...extra} /></Field>;
  const chk = (k, label) => <label className="check"><input type="checkbox" checked={f[k]} onChange={(ev) => set(k, ev.target.checked)} data-testid={`en-${k}`} /> {label}</label>;
  const fieldOf = Object.fromEntries(Object.entries(LABEL).map(([k, l]) => [k, [`en-${k}-i`, t(l)]]));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="en-h" data-testid="plant-new"><PageHeader id="en-h" title={id ? t('editTitle') : t('newTitle')} subtitle={t('newIntro')} />
      <Related t={t} links={[{ to: '/plant/equipment', text: t('registerTitle'), testid: 'en-register' }, ...(id ? [{ to: `/plant/equipment?id=${id}`, text: eq.data?.assetCode ?? '', testid: 'en-record' }] : [])]} testid="en-related" />
      <p className="muted small">{t('requiredNote')}</p>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="en-h" testid="en" />
      {made && !id && <p className="mdm-banner" role="status" data-testid="en-made">{t('draftMade')}</p>}
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} aria-labelledby="en-h" className="pr-form">
      <section className="mdm-panel" aria-labelledby="en-s1"><h2 id="en-s1">{t('secIdentity')}</h2><div className="form-grid">
        {inp('assetCode', t('assetCode'), { maxLength: 40, placeholder: t('autoCode') })}
        <Field label={<>{t('class')}{req}</>} name="classItemId" error={act.error}><select id="en-classItemId-i" value={f.classItemId} onChange={(ev) => set('classItemId', ev.target.value)} data-testid="en-classItemId" aria-required="true"><option value="">{t('choose')}</option>{o.classes.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
        {inp('make', t('make'), { maxLength: 80 })}{inp('model', t('model'), { maxLength: 80 })}{inp('year', t('year'), { type: 'number', inputMode: 'numeric', min: 1950, step: 1 })}{inp('regNo', t('regNo'), { maxLength: 20 })}{inp('serialNo', t('serialNo'), { maxLength: 80 })}{inp('chassisNo', t('chassisNo'), { maxLength: 80 })}{inp('engineNo', t('engineNo'), { maxLength: 80 })}{inp('capacity', t('capacity'), { maxLength: 80 })}</div>
        {chk('roadVehicle', t('roadVehicle'))}{chk('lifting', t('lifting'))}{chk('operatorRequired', t('operatorRequired'))}{f.operatorRequired && <div className="form-grid">{inp('operatorLicenceClass', t('licenceClass'), { maxLength: 40 })}</div>}</section>
      <section className="mdm-panel" aria-labelledby="en-s2"><h2 id="en-s2">{t('secOwnership')}</h2><div className="form-grid">
        <Field label={<>{t('ownership')}{req}</>} name="ownership" error={act.error}><select id="en-ownership-i" value={f.ownership} onChange={(ev) => set('ownership', ev.target.value)} data-testid="en-ownership">{o.ownership.map((x) => <option key={x.id} value={x.id}>{t(`ow.${x.id}`)}</option>)}</select></Field>
        {f.ownership !== 'OWNED' && <Field label={<>{t('owner')}{req}</>} name="ownerPartnerId" error={act.error}><select id="en-ownerPartnerId-i" value={f.ownerPartnerId} onChange={(ev) => set('ownerPartnerId', ev.target.value)} aria-required="true" data-testid="en-ownerPartnerId"><option value="">{t('choose')}</option>{o.partners.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>}
        {f.ownership === 'OWNED' && inp('purchaseValue', t('purchaseValueRs'), { type: 'number', inputMode: 'decimal', min: 0, step: '0.01' })}{f.ownership === 'OWNED' && inp('purchaseDate', t('purchaseDate'), { type: 'date' })}</div></section>
      <section className="mdm-panel" aria-labelledby="en-s3"><h2 id="en-s3">{t('secFuel')}</h2><div className="form-grid">
        <Field label={t('meter')} name="meterType" error={act.error}><select id="en-meterType-i" value={f.meterType} onChange={(ev) => set('meterType', ev.target.value)} data-testid="en-meterType"><option value="HOURS">{t('mt.HOURS')}</option><option value="KM">{t('mt.KM')}</option></select></Field>
        <Field label={t('fuelType')} name="fuelType" error={act.error}><select id="en-fuelType-i" value={f.fuelType} onChange={(ev) => set('fuelType', ev.target.value)} data-testid="en-fuelType">{o.fuelTypes.map((x) => <option key={x.id} value={x.id}>{t(`ft.${x.id}`)}</option>)}</select></Field>
        {inp('tankCapacity', t('tankL'), { type: 'number', inputMode: 'decimal', min: 0, step: '0.001' })}{inp('fuelNorm', `${t('fuelNorm')} (${f.meterType === 'HOURS' ? t('lph') : t('kmpl')})`, { type: 'number', inputMode: 'decimal', min: 0, step: '0.001' })}{inp('gpsDeviceId', t('gps'), { maxLength: 60 })}</div></section>
      <section className="mdm-panel" aria-labelledby="en-s4"><h2 id="en-s4">{t('secLocation')}</h2><div className="form-grid">
        <Field label={t('project')} name="projectId" error={act.error}><select id="en-projectId-i" value={f.projectId} onChange={(ev) => setF({ ...f, projectId: ev.target.value, siteId: '' })} data-testid="en-projectId"><option value="">{t('yard')}</option>{o.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('site')} name="siteId" error={act.error}><select id="en-siteId-i" value={f.siteId} onChange={(ev) => set('siteId', ev.target.value)} disabled={!f.projectId} data-testid="en-siteId"><option value="">{t('noSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field></div></section>
      <div className="pr-actions pr-big"><Act t={t} act={act} k="save" label={t('saveDraft')} onClick={() => save(false)} testid="en-save" /><Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => save(true)} testid="en-submit" />
        <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={leave} data-testid="en-cancel">{t('cancel')}</button></div></form>
    </section>
  );
}
