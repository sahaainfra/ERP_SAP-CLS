import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { OfflineNotice, PhotoButton, filePhoto, useOnline } from '../inv/GateParts.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { fmtQty, lg } from './api.js';
import { Act, Related, Said, usePlantAct } from './plant-cls.jsx';
import { checkLog, checkLogSend } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Daily equipment log (part 17.03, FR-01, mobile): pick the machine, the readings and the hours; the server checks them and flags what looks wrong; the photograph of the meter (and, for hired equipment, the vendor's signature) is filed with the log, and it is sent for verification.
// What is typed is kept on the device until it is saved, so a lost signal does not lose it.
// P494: saving is never greyed out. What the server refuses is checked first and said in a summary linked to each field, every value kept: the machine and a day that has come; both meters, the end
// never below the start (a meter only goes forward; a verified log is corrected by an authorised amend, never here); the hours together more than nothing and no more than a shift; why the machine was
// idle; the unit of work done; the operator of a machine that needs one. Sending checks the explanation of a flagged reading, the photograph of the meter and a hired machine's vendor signature, and is
// asked first. Without a signal the page says so instead of sending. When the server refuses (the same machine already logged for that shift, someone changed the log meanwhile) it is said.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const KEEP = 'erp.plant.logdraft'; const num = (v) => (v === '' || v == null ? 0 : Number(v));
const blank = () => ({ equipmentId: '', logDate: today(), shift: 'GENERAL', operator: '', startMeter: '', endMeter: '', workingHrs: '', idleHrs: '', idleReason: '', breakdownHrs: '', breakdownId: '', waId: '', workQty: '', workUom: '', fuelLitres: '', fuelRef: '', remarks: '' });
const keepGet = () => { try { return { ...blank(), ...JSON.parse(globalThis.localStorage?.getItem(KEEP) ?? '{}') }; } catch { return blank(); } }; const keepSet = (v) => { try { globalThis.localStorage?.setItem(KEEP, JSON.stringify(v)); } catch { /* the device keeps nothing: the page still works */ } };
const LABEL = { equipmentId: 'l.machine', logDate: 'l.date', shift: 'l.shift', operator: 'l.operator', startMeter: 'l.startMeter', endMeter: 'l.endMeter', workingHrs: 'l.working', idleHrs: 'l.idle', idleReason: 'l.idleReason', breakdownHrs: 'l.breakdown', breakdownId: 'l.breakdownRef', waId: 'l.wa', workQty: 'l.workQty', workUom: 'l.workUom', fuelLitres: 'l.fuel', fuelRef: 'l.fuelRef', remarks: 'l.remarks', anomalyNote: 'l.explain', meterPhoto: 'l.meterPhoto', vendorSignature: 'l.vendorSign', vendorRep: 'l.vendorRep', activityId: 'a.activity' };
const ID = (k) => ({ anomalyNote: 'le-anomaly-i', meterPhoto: 'le-photo-i', vendorSignature: 'le-sign-i', vendorRep: 'le-vendor-rep-i', activityId: 'le-waId-i' }[k] ?? `le-${k}-i`);

export default function LogEntryPage() {
  const t = useT('plant'); usePageTitle(t('l.entryTitle')); const online = useOnline(); const [f, setF] = useState(keepGet); const [log, setLog] = useState(null); const [note, setNote2] = useState(''); const [rep, setRep] = useState(''); const act = usePlantAct();
  const set = (k, v) => setF((s) => { const n = { ...s, [k]: v }; keepSet(n); return n; });
  const oq = useQuery({ queryKey: ['plant', 'log-options', f.equipmentId, f.logDate], queryFn: () => lg.options({ equipmentId: f.equipmentId || undefined, date: f.logDate || undefined }), retry: false });
  useEffect(() => { const o = oq.data; if (o?.previousMeter != null && f.startMeter === '' && f.equipmentId) setF((s) => ({ ...s, startMeter: String(o.previousMeter) })); }, [oq.data, f.equipmentId, f.startMeter]);
  if (oq.error?.status === 403) return <NoPermission what={t('l.entryTitle')} permission="plant.log.create" />; if (oq.isPending && !oq.data) return <Skeleton label={t('l.entryTitle')} rows={5} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const machine = o.machines.find((m) => String(m.id) === String(f.equipmentId)); const total = num(f.workingHrs) + num(f.idleHrs) + num(f.breakdownHrs); const run0 = f.endMeter !== '' && f.startMeter !== '' ? Number(f.endMeter) - Number(f.startMeter) : null;
  const fieldOf = Object.fromEntries(Object.entries(LABEL).map(([k, l]) => [k, [ID(k), t(l)]]));
  const offline = () => { act.setError({ form: t('l.offline') }); return false; };
  const body = () => ({ equipmentId: Number(f.equipmentId), logDate: f.logDate, shift: f.shift, operator: f.operator ? { personType: f.operator.split(':')[0], personId: Number(f.operator.split(':')[1]) } : null, startMeter: num(f.startMeter), endMeter: num(f.endMeter), workingHrs: num(f.workingHrs), idleHrs: num(f.idleHrs), idleReason: f.idleReason || null, breakdownHrs: num(f.breakdownHrs), breakdownId: f.breakdownId ? Number(f.breakdownId) : null, waId: f.waId ? Number(f.waId) : null, workQty: num(f.workQty), workUom: f.workUom.trim() || null, fuelLitres: num(f.fuelLitres), fuelRef: f.fuelRef.trim() || null, remarks: f.remarks.trim() || null });
  const save = async () => {
    const found = checkLog(f, { today: today(), shiftHours: o.shiftHours, needsOperator: Boolean(machine?.operatorRequired) }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!online) { offline(); return; }
    const d = await act.run('save', () => (log ? lg.update(log.id, { ...body(), rowVersion: log.version }) : lg.create(body())), t('l.saved')); if (d) setLog(d);
  };
  const photo = (file) => (online ? act.run('photo', async () => { const up = await filePhoto(file, 'plt_logs', log.id); return lg.attach(log.id, { kind: 'METER', fileId: up.id }); }, t('l.photoAdded')).then((d) => d && setLog(d)) : offline());
  const sign = (file) => {
    if (!rep.trim()) { act.setError(mineOf(t, { vendorRep: 'vendorRep' })); return; }
    if (online) act.run('sign', async () => { const up = await filePhoto(file, 'plt_logs', log.id); return lg.attach(log.id, { kind: 'VENDOR_SIGNATURE', fileId: up.id, vendorRep: rep.trim() }); }, t('l.signed')).then((d) => d && setLog(d)); else offline();
  };
  const send = async () => {
    const found = checkLogSend({ flags: log.anomalies.length, note, requirePhoto: o.requirePhoto, photo: Boolean(log.meterPhotoFileId), hire: log.hire, signed: log.vendorSigned }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!online) { offline(); return; }
    if (!act.ask(t('l.sendAsk', { doc: log.docNo, asset: log.assetCode, day: log.date }))) return;
    let cur = log; if (note.trim()) { const d = await act.run('send', () => lg.update(log.id, { anomalyNote: note.trim(), rowVersion: log.version }), null); if (!d) return; cur = d; setLog(d); }
    const d2 = await act.run('send', () => lg.act(cur.id, 'submit'), t('submitted')); if (d2) { keepSet(blank()); navigateTo(`/plant/logs?id=${d2.id ?? cur.id}`, { force: true }); }
  };
  const startOver = () => { if (act.ask(t('discardAsk'))) { keepSet(blank()); setF(blank()); setLog(null); setNote2(''); setRep(''); act.setError(null); act.setNote(null); } };
  const req = <span aria-hidden="true" className="muted"> *</span>; const locked = Boolean(log);
  const sel = (k, label, list, extra = {}) => <Field label={label} name={k} error={act.error}><select id={ID(k)} value={f[k]} onChange={(ev) => set(k, ev.target.value)} data-testid={`le-${k}`} {...extra}><option value="">{t('choose')}</option>{list}</select></Field>;
  const inp = (k, label, extra = {}) => <Field label={label} name={k} error={act.error}><input id={ID(k)} value={f[k]} onChange={(ev) => set(k, ev.target.value)} data-testid={`le-${k}`} inputMode={extra.type === 'number' ? 'decimal' : undefined} {...extra} /></Field>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="le-h" data-testid="plant-log-entry"><PageHeader id="le-h" title={t('l.entryTitle')} subtitle={t('l.entryIntro')} />
      <Related t={t} links={[{ to: '/plant/logs', text: t('l.logsTitle'), testid: 'le-logs' }, { to: '/plant/log-verification', text: t('l.verifyTitle'), testid: 'le-verify' }]} testid="le-related" />
      <OfflineNotice t={() => t('l.offline')} on={online} /><p className="muted small">{t('requiredNote')} {t('l.keptOnDevice')}</p>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="le-h" testid="le" />
      {o.machines.length === 0 ? <div className="mdm-panel" data-testid="le-empty"><h2>{t('l.noMachinesTitle')}</h2><p className="muted">{t('l.noMachinesBody')}</p><Link to="/plant/allocations">{t('a.allocTitle')}</Link></div> : <>
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-labelledby="le-h" className="pr-form">
          <section className="mdm-panel" aria-labelledby="le-s1"><h2 id="le-s1">{t('l.secWhat')}</h2>
            {sel('equipmentId', <>{t('l.machine')}{req}</>, o.machines.map((m) => <option key={m.id} value={m.id}>{m.assetCode} · {m.project}{m.site ? `/${m.site}` : ''}</option>), { 'aria-required': 'true', disabled: locked })}
            <div className="form-grid">{inp('logDate', <>{t('l.date')}{req}</>, { type: 'date', max: today(), disabled: locked, 'aria-required': 'true' })}{sel('shift', t('l.shift'), o.shifts.map((s) => <option key={s.id} value={s.id}>{s.label}</option>), { disabled: locked })}</div>
            {o.operators && sel('operator', <>{t('l.operator')}{machine?.operatorRequired ? req : null}</>, o.operators.map((p) => <option key={`${p.personType}:${p.personId}`} value={`${p.personType}:${p.personId}`}>{p.person} ({p.shift}){p.certOk ? '' : ` — ${t('l.certProblem')}`}</option>))}
            {o.operators && o.operators.length === 0 && <p className="muted small" data-testid="le-no-operator">{t('l.noOperators')}</p>}</section>
          <section className="mdm-panel" aria-labelledby="le-s2"><h2 id="le-s2">{t('l.secMeter')}</h2>{o.previousMeter != null && <p className="muted small" data-testid="le-previous">{t('l.previous', { m: fmtQty(o.previousMeter), f: o.previousFrom })}</p>}
            <div className="form-grid">{inp('startMeter', <>{t('l.startMeter')}{req}</>, { type: 'number', step: 'any', min: 0, 'aria-required': 'true' })}{inp('endMeter', <>{t('l.endMeter')}{req}</>, { type: 'number', step: 'any', min: f.startMeter || 0, 'aria-required': 'true' })}</div>{run0 != null && <p className={run0 < 0 ? 'field-error' : 'muted small'} data-testid="le-run">{t('l.meterRun', { n: run0 })}</p>}</section>
          <section className="mdm-panel" aria-labelledby="le-s3"><h2 id="le-s3">{t('l.secHours')}</h2><div className="form-grid">{inp('workingHrs', t('l.working'), { type: 'number', step: 'any', min: 0 })}{inp('idleHrs', t('l.idle'), { type: 'number', step: 'any', min: 0 })}{inp('breakdownHrs', t('l.breakdown'), { type: 'number', step: 'any', min: 0 })}</div>
            {num(f.idleHrs) > 0 && sel('idleReason', <>{t('l.idleReason')}{req}</>, o.idleReasons.map((x) => <option key={x.id} value={x.id}>{x.label}</option>), { 'aria-required': 'true' })}{num(f.breakdownHrs) > 0 && o.breakdowns?.length > 0 && sel('breakdownId', t('l.breakdownRef'), o.breakdowns.map((b) => <option key={b.id} value={b.id}>{b.docNo} · {b.description}</option>))}
            <p className={total > o.shiftHours ? 'field-error' : 'muted small'} data-testid="le-total">{t('l.total', { n: total, max: o.shiftHours })}</p></section>
          <section className="mdm-panel" aria-labelledby="le-s4"><h2 id="le-s4">{t('l.secWork')}</h2>{o.was && sel('waId', t('l.wa'), o.was.map((w) => <option key={w.id} value={w.id}>{w.waNo} · {w.activity}</option>))}<div className="form-grid">{inp('workQty', t('l.workQty'), { type: 'number', step: 'any', min: 0 })}{inp('workUom', <>{t('l.workUom')}{num(f.workQty) > 0 ? req : null}</>, { maxLength: 20 })}{inp('fuelLitres', t('l.fuel'), { type: 'number', step: 'any', min: 0 })}{inp('fuelRef', t('l.fuelRef'), { maxLength: 60 })}</div>{inp('remarks', t('l.remarks'), { maxLength: 300 })}</section>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="save" primary={!log} label={log ? t('l.update') : t('l.save')} onClick={save} testid="le-save" /><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={startOver} data-testid="le-reset">{t('l.startOver')}</button></div></form>
        {log && <section className="mdm-panel pr-form" aria-labelledby="le-rh" data-testid="le-review"><h2 id="le-rh">{t('l.review')} {log.docNo}</h2>
          {log.anomalies.length > 0 && <div className="mdm-banner" role="alert" data-testid="le-flags"><strong>{t('l.flagged')}</strong><ul className="pl-list">{log.anomalies.map((a) => <li key={a.code}>{a.message}</li>)}</ul><Field label={<>{t('l.explain')}{req}</>} name="anomalyNote" error={act.error}><textarea id={ID('anomalyNote')} value={note} onChange={(ev) => setNote2(ev.target.value)} rows={2} maxLength={300} className="pl-wide" data-testid="le-anomaly-note" /></Field></div>}
          <div id={ID('meterPhoto')} tabIndex={-1} className="pl-file"><PhotoButton label={t('l.meterPhoto')} onPick={photo} testId="le-photo" done={Boolean(log.meterPhotoFileId)} />{o.requirePhoto && !log.meterPhotoFileId && <span className="muted small">{t('l.photoNeeded')}</span>}</div>
          {log.hire && <div data-testid="le-vendor"><Field label={<>{t('l.vendorRep')}{req}</>} name="vendorRep" error={act.error}><input id={ID('vendorRep')} value={rep} onChange={(ev) => setRep(ev.target.value)} maxLength={80} data-testid="le-vendor-rep" /></Field><div id={ID('vendorSignature')} tabIndex={-1} className="pl-file"><PhotoButton label={t('l.vendorSign')} onPick={sign} testId="le-sign" done={log.vendorSigned} /></div></div>}
          <div className="pr-actions pr-big"><Act t={t} act={act} k="send" primary label={t('l.send')} onClick={send} testid="le-send" /></div></section>}</>}
    </section>
  );
}
