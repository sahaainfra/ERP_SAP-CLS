import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { OfflineNotice, PhotoButton, filePhoto, useOnline } from '../inv/GateParts.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { fmtQty, fu } from './api.js';
import { Act, Related, Said, usePlantAct } from './plant-cls.jsx';
import { checkFuelIssue, checkFuelSend } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Fuel issue (part 17.04, FR-02, mobile): the fuel attendant picks the tank and the machine, types the meter and the litres, names who received the fuel, and files the photograph of the meter and the pump. The server holds the issue to the capacity of the machine and to a meter that advances.
// What is typed is kept on the device until it is saved, so a lost signal does not lose it.
// P498: saving is never greyed out. What the server refuses is checked first and said in a summary linked to each field, every value kept: the tank and a machine that burns its fuel; a date and time
// that has come; a meter that never goes back from the last issue (an unchanged meter says why); litres more than zero, no more than the machine's tank or what the tank holds. Sending checks the
// photograph of the meter and pump and who received the fuel, and is asked first; without a signal the page says so. The consumption against the norm is the server's: with no earlier reading, or a
// meter that did not move, there is nothing to divide by and the page says so rather than showing a figure. When the server refuses (someone changed the issue meanwhile) it is said.
const now = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 16); const KEEP = 'erp.plant.fueldraft';
const blank = () => ({ tankId: '', equipmentId: '', issueAt: now(), meterReading: '', litres: '', fullTank: true, receivedBy: '', noAdvanceReason: '' });
const keepGet = () => { try { return { ...blank(), ...JSON.parse(globalThis.localStorage?.getItem(KEEP) ?? '{}') }; } catch { return blank(); } }; const keepSet = (v) => { try { globalThis.localStorage?.setItem(KEEP, JSON.stringify(v)); } catch { /* the device keeps nothing: the page still works */ } };
const LABEL = { tankId: 'f.tank', equipmentId: 'f.machine', issueAt: 'f.when', meterReading: 'f.meter', litres: 'f.litres', noAdvanceReason: 'f.noAdvance', receivedBy: 'f.receivedBy', photo: 'f.photo', fullTank: 'f.fullTank', issuedBy: 'f.issuedBy' };
const ID = (k) => ({ photo: 'fi-photo-i' }[k] ?? `fi-${k}-i`);

export default function FuelIssuePage() {
  const t = useT('plant'); usePageTitle(t('f.issueTitle')); const online = useOnline(); const [f, setF] = useState(keepGet); const [issue, setIssue] = useState(null); const act = usePlantAct();
  const set = (k, v) => setF((s) => { const n = { ...s, [k]: v }; keepSet(n); return n; });
  const oq = useQuery({ queryKey: ['plant', 'fuel-options'], queryFn: fu.options, retry: false });
  useEffect(() => { const m = oq.data?.equipment.find((x) => String(x.id) === String(f.equipmentId)); if (m && m.lastMeter != null && f.meterReading === '') setF((s) => ({ ...s, meterReading: String(m.lastMeter) })); }, [oq.data, f.equipmentId, f.meterReading]);
  if (oq.error?.status === 403) return <NoPermission what={t('f.issueTitle')} permission="plant.issue.create" />; if (oq.isPending) return <Skeleton label={t('f.issueTitle')} rows={5} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const m = o.equipment.find((x) => String(x.id) === String(f.equipmentId)); const tank = o.tanks.find((x) => String(x.id) === String(f.tankId)); const req = <span aria-hidden="true" className="muted"> *</span>;
  const lastMeter = issue ? null : m?.lastMeter ?? null; const equalMeter = m && m.lastMeter != null && f.meterReading !== '' && Number(f.meterReading) === Number(m.lastMeter);
  const fieldOf = Object.fromEntries(Object.entries(LABEL).map(([k, l]) => [k, [ID(k), t(l)]]));
  const offline = () => act.setError({ form: t('f.offline') });
  const body = () => ({ tankId: Number(f.tankId), equipmentId: Number(f.equipmentId), issueAt: f.issueAt, meterReading: Number(f.meterReading), litres: Number(f.litres), fullTank: f.fullTank, receivedBy: f.receivedBy.trim() || null, noAdvanceReason: f.noAdvanceReason.trim() || null });
  const save = async () => {
    const found = checkFuelIssue(f, { now: now(), lastMeter, capacity: m?.tankCapacity ?? 0, inTank: tank && tank.type !== 'CARD' && !issue ? tank.bookLitres : null }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!online) { offline(); return; }
    const d = await act.run('save', () => (issue ? fu.update(issue.id, { ...body(), rowVersion: issue.version }) : fu.create(body())), t('f.saved')); if (d) setIssue(d);
  };
  const photo = (file) => (online ? act.run('photo', async () => { const up = await filePhoto(file, 'plt_fuel_issues', issue.id); return fu.attach(issue.id, up.id); }, t('f.photoAdded')).then((d) => d && setIssue(d)) : offline());
  const send = async () => {
    const found = checkFuelSend({ photo: Boolean(issue.photoFileId), receivedBy: issue.receivedBy ?? f.receivedBy }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!online) { offline(); return; }
    if (!act.ask(t('f.sendAsk', { doc: issue.docNo, l: fmtQty(issue.litres), asset: m?.assetCode ?? '' }))) return;
    const d = await act.run('send', () => fu.act(issue.id, 'submit'), t('submitted')); if (d) { keepSet(blank()); navigateTo(`/plant/fuel-issues?id=${d.id ?? issue.id}`, { force: true }); }
  };
  const startOver = () => { if (act.ask(t('discardAsk'))) { keepSet(blank()); setF(blank()); setIssue(null); act.setError(null); act.setNote(null); } };
  const locked = Boolean(issue);
  const sel = (k, label, list, extra = {}) => <Field label={label} name={k} error={act.error}><select id={ID(k)} value={f[k]} onChange={(ev) => set(k, ev.target.value)} data-testid={`fi-${k}`} {...extra}><option value="">{t('choose')}</option>{list}</select></Field>;
  const inp = (k, label, extra = {}) => <Field label={label} name={k} error={act.error}><input id={ID(k)} value={f[k]} onChange={(ev) => set(k, ev.target.value)} data-testid={`fi-${k}`} inputMode={extra.type === 'number' ? 'decimal' : undefined} {...extra} /></Field>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="fi-h" data-testid="plant-fuel-issue"><PageHeader id="fi-h" title={t('f.issueTitle')} subtitle={t('f.issueIntro')} />
      <Related t={t} links={[{ to: '/plant/fuel-issues', text: t('f.issuesTitle'), testid: 'fi-list' }, { to: '/plant/fuel-dip', text: t('f.dipTitle'), testid: 'fi-dip' }]} testid="fi-related" />
      <OfflineNotice t={() => t('f.offline')} on={online} /><p className="muted small">{t('requiredNote')} {t('l.keptOnDevice')}</p>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="fi-h" testid="fi" />
      {o.tanks.length === 0 ? <div className="mdm-panel" data-testid="fi-empty"><h2>{t('f.noTanksTitle')}</h2><p className="muted">{t('f.noTanksBody')}</p></div> : <>
        <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-labelledby="fi-h" className="pr-form">
          <section className="mdm-panel" aria-labelledby="fi-s1"><h2 id="fi-s1">{t('f.secWhat')}</h2>
            {sel('tankId', <>{t('f.tank')}{req}</>, o.tanks.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name} · {fmtQty(x.bookLitres)} l</option>), { 'aria-required': 'true', disabled: locked })}
            {sel('equipmentId', <>{t('f.machine')}{req}</>, o.equipment.filter((x) => !tank || x.fuel === tank.fuel).map((x) => <option key={x.id} value={x.id}>{x.assetCode}</option>), { 'aria-required': 'true', disabled: locked })}
            {m && <p className="muted small" data-testid="fi-machine">{t('f.machineInfo', { cap: fmtQty(m.tankCapacity), norm: fmtQty(m.norm), unit: m.normUnit, last: m.lastMeter == null ? '—' : fmtQty(m.lastMeter) })}</p>}</section>
          <section className="mdm-panel" aria-labelledby="fi-s2"><h2 id="fi-s2">{t('f.secFuel')}</h2><div className="form-grid">{inp('issueAt', <>{t('f.when')}{req}</>, { type: 'datetime-local', max: now(), 'aria-required': 'true' })}{inp('meterReading', <>{t('f.meter')}{req}</>, { type: 'number', step: 'any', min: m?.lastMeter ?? 0, 'aria-required': 'true' })}{inp('litres', <>{t('f.litres')}{req}</>, { type: 'number', step: 'any', min: 0, 'aria-required': 'true' })}</div>
            {m && Number(f.litres) > m.tankCapacity && m.tankCapacity > 0 && <p className="field-error" data-testid="fi-over">{t('f.overCapacity', { cap: fmtQty(m.tankCapacity) })}</p>}
            {equalMeter && inp('noAdvanceReason', <>{t('f.noAdvance')}{req}</>, { maxLength: 200, 'aria-required': 'true' })}
            <label className="pl-file"><input id={ID('fullTank')} type="checkbox" checked={f.fullTank} onChange={(ev) => set('fullTank', ev.target.checked)} data-testid="fi-full" />{t('f.fullTank')}</label>
            {inp('receivedBy', <>{t('f.receivedBy')}{req}</>, { maxLength: 80, autoComplete: 'name' })}</section>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="save" primary={!issue} label={issue ? t('f.update') : t('f.save')} onClick={save} testid="fi-save" /><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={startOver} data-testid="fi-reset">{t('l.startOver')}</button></div></form>
        {issue && <section className="mdm-panel pr-form" aria-labelledby="fi-rh" data-testid="fi-review"><h2 id="fi-rh">{t('f.review')} {issue.docNo}</h2>
          <p className="muted" data-testid="fi-calc">{issue.consumption == null ? t('f.noRate') : t('f.consumption', { c: fmtQty(issue.consumption), n: issue.norm == null ? '—' : fmtQty(issue.norm), u: issue.normUnit, d: issue.deviationPct ?? '—' })}</p>
          <div id={ID('photo')} tabIndex={-1} className="pl-file"><PhotoButton label={t('f.photo')} onPick={photo} testId="fi-photo" done={Boolean(issue.photoFileId)} />{!issue.photoFileId && <span className="muted small">{t('f.photoNeeded')}</span>}</div>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="send" primary label={t('f.send')} onClick={send} testid="fi-send" /></div></section>}</>}
    </section>
  );
}
