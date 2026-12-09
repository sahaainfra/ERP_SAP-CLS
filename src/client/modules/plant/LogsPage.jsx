import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf, whenIST } from '../bd/cls.js';
import { LOG_TONE, fmtDate, fmtQty, fmtRs, lg, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Act, Decide, Related, Said, Tabs, Why, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkBreakdown } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Equipment log books (part 17.03): the list of logs and of breakdowns, the log with its readings, flags, cost and history, and the report of a breakdown.
// P495: the open list (logs or breakdowns) and its search, sort and page are kept in the address, so Back from a log shows the same rows. On a log, sending is asked first; withdraw, cancel and amend
// (the authorised correction of a verified log: meters are never edited in place) say their reason on the page, never in a browser prompt; a return or rejection says why. A flagged reading and its
// explanation are in front of the verifier. A breakdown is checked first (the machine, what happened in 5 to 500 characters) and resolving one says what was done on the page. Each view says when it
// was read; times are in IST. Changing between the two lists starts the other one afresh (their search and sort are not the same), and Back returns to the first.
const CATS = ['MECHANICAL', 'HYDRAULIC', 'ELECTRICAL', 'TYRE', 'ACCIDENT', 'OTHER'];
function Log({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'log', id], queryFn: () => lg.log(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'log-history', id, q.data?.status], queryFn: () => lg.history(id), enabled: q.isSuccess, retry: false });
  const act = usePlantAct(); usePageTitle(t('l.logTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('l.logTitle')} permission="plant.log.view" />; if (q.isPending) return <Skeleton label={t('l.logTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const send = async (action, reason) => { const r = await lg.act(x.id, action, { reason }); act.setNote(t({ withdraw: 'withdrawn', cancel: 'cancelled', amend: 'amended' }[action])); act.stop(); return r ?? true; };
  const submit = () => { if (act.ask(t('l.sendAsk', { doc: x.docNo, asset: x.assetCode, day: fmtDate(x.date) }))) act.run('submit', () => lg.act(x.id, 'submit'), t('submitted')); };
  const print = () => act.run('print', () => pl.exportFile({}, `${x.docNo.replaceAll('/', '-')}.pdf`, `/logs/${x.id}/print`), t('cls.fileReady'));
  const kv = (k, v) => <div><dt>{t(k)}</dt><dd>{v ?? '—'}</dd></div>;
  const history = hq.data ? [...hq.data.approvals.map((h) => ({ at: h.at, who: h.actor, what: `${h.event}${h.step_code ? ` (${h.step_code})` : ''}`, c: h.comment })), ...hq.data.audit.map((h) => ({ at: h.at, who: h.actor, what: h.action, c: h.reason }))].sort((p, q2) => String(p.at).localeCompare(String(q2.at))) : [];
  return (
    <div data-testid="lg-object" data-status={x.status}><PageHeader id="lg-h" title={<>{x.docNo} <StatusBadge status={LOG_TONE[x.status]} label={t(`rs.${x.status}`)} /></>} subtitle={<>{x.assetCode} · {fmtDate(x.date)} · {x.shiftLabel} · {x.project}{x.site ? `/${x.site}` : ''}</>} />
      <Related t={t} links={[{ to: '/plant/logs', text: t('l.logsTitle'), testid: 'lg-back' }, { to: `/plant/equipment?id=${x.equipmentId}`, text: x.assetCode, testid: 'lg-machine' }, { to: '/plant/log-verification', text: t('l.verifyTitle'), testid: 'lg-verify' }]} testid="lg-related" />
      <AsOf query={q} t={t} testid="lg-asof" />
      <Said t={t} act={act} fieldOf={{ comment: ['lg-comment-i', t('comment')] }} fallback="lg-h" testid="lg" />
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), amend: t('amend') }} send={send} testid="lg-why" />
      {x.anomalies.length > 0 && <div className="mdm-banner" role="alert" data-testid="lg-flags"><strong>{t('l.flagged')}</strong><ul className="pl-list">{x.anomalies.map((a) => <li key={a.code}>{a.message}</li>)}</ul>{x.anomalyNote && <p data-testid="lg-explanation">{t('l.explanation')}: {x.anomalyNote}</p>}</div>}
      {x.status === 'APPROVED' && !x.useRecorded && x.useNote && <p className="mdm-banner" role="alert" data-testid="lg-usenote">{t('l.useNote', { n: x.useNote })}</p>}
      <div className="pr-actions pr-big no-print">{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={submit} testid="lg-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="lg-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="lg-cancel">{t('cancel')}</button>}{can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="lg-amend">{t('amend')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('print')} onClick={print} testid="lg-print" />}</div>
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="lg" />}
      <dl className="kv" data-testid="lg-details">{kv('l.operator', x.operator)}{kv('l.startMeter', fmtQty(x.startMeter))}{kv('l.endMeter', fmtQty(x.endMeter))}{kv('l.meterRunLabel', fmtQty(x.meterRun))}{kv('l.working', fmtQty(x.workingHrs))}{kv('l.idle', `${fmtQty(x.idleHrs)}${x.idleReasonLabel ? ` (${x.idleReasonLabel})` : ''}`)}{kv('l.breakdown', fmtQty(x.breakdownHrs))}{kv('l.wa', x.wa)}{kv('a.activity', x.activity)}{kv('l.workQty', `${fmtQty(x.workQty)} ${x.workUom ?? ''}`)}{kv('l.fuel', fmtQty(x.fuelLitres))}{x.hire && kv('l.vendorRep', x.vendorSigned ? x.vendorRep : t('l.notSigned'))}{x.cost != null && kv('l.cost', fmtRs(x.cost))}{x.meterPhotoFileId && <div><dt>{t('l.meterPhoto')}</dt><dd><a href={`/api/v1/core/files/${x.meterPhotoFileId}/download`} target="_blank" rel="noreferrer" data-testid="lg-photo">{t('open')}</a></dd></div>}</dl>
      {hq.data && <Region label={t('approvals')} testid="lg-history"><table className="data-table"><caption>{t('approvals')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('who')}</th><th scope="col">{t('event')}</th><th scope="col">{t('comment')}</th></tr></thead><tbody>{history.map((h, i) => <tr key={i}><th scope="row" data-label={t('when')}>{whenIST(h.at)}</th><td data-label={t('who')}>{h.who}</td><td data-label={t('event')}>{h.what}</td><td data-label={t('comment')}>{h.c ?? ''}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}
const NEW_BD = { equipmentId: '', category: 'MECHANICAL', description: '' };
function Breakdowns({ t, session, perms }) {
  const mayReport = perms.includes('plant.breakdown.report'); const oq = useQuery({ queryKey: ['plant', 'log-options'], queryFn: () => lg.options({}), enabled: mayReport, retry: false });
  const act = usePlantAct(); const [f, setF] = useState(NEW_BD); const [open, setOpen] = useState(false); const [pick, setPick] = useState(null); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const go = async () => {
    const found = checkBreakdown(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const m = oq.data?.machines.find((x) => String(x.id) === String(f.equipmentId));
    if (!act.ask(t('l.reportAsk', { asset: m?.assetCode ?? '' }))) return;
    if (await act.run('report', () => lg.report({ equipmentId: Number(f.equipmentId), category: f.category, description: f.description.trim() }), t('l.reported'))) { setOpen(false); setF(NEW_BD); }
  };
  const send = async (_k, text) => { const r = await lg.resolve(pick.id, { resolution: text }); act.setNote(t('l.resolved')); act.stop(); setPick(null); return r ?? true; };
  const fieldOf = { equipmentId: ['bd-equipment-i', t('l.machine')], category: ['bd-category-i', t('l.category')], description: ['bd-description-i', t('l.whatHappened')] };
  return (
    <div data-testid="lg-breakdowns">
      <Said t={t} act={act} fieldOf={fieldOf} fallback="lgl-h" testid="bd" />
      <Why t={t} act={act} titles={{ resolve: pick ? `${t('l.resolve')} · ${pick.docNo}` : t('l.resolve') }} send={send} testid="bd-why" />
      {mayReport && <div className="pr-actions pr-big no-print"><button type="button" className="btn btn-primary" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="bd-form" data-testid="bd-open">{t('l.reportBreakdown')}</button></div>}
      {open && <form id="bd-form" className="mdm-panel pr-form" noValidate onSubmit={(e) => { e.preventDefault(); go(); }} aria-label={t('l.reportBreakdown')} data-testid="bd-form"><div className="form-grid"><Field label={<>{t('l.machine')}<span aria-hidden="true" className="muted"> *</span></>} name="equipmentId" error={act.error}><select id="bd-equipment-i" value={f.equipmentId} onChange={(ev) => set('equipmentId', ev.target.value)} aria-required="true" data-testid="bd-equipment"><option value="">{t('choose')}</option>{(oq.data?.machines ?? []).map((m) => <option key={m.id} value={m.id}>{m.assetCode} · {m.project}{m.site ? `/${m.site}` : ''}</option>)}</select></Field>
        <Field label={t('l.category')} name="category" error={act.error}><select id="bd-category-i" value={f.category} onChange={(ev) => set('category', ev.target.value)} data-testid="bd-category">{CATS.map((c) => <option key={c} value={c}>{t(`l.bc.${c}`)}</option>)}</select></Field></div>
        <Field label={<>{t('l.whatHappened')}<span aria-hidden="true" className="muted"> *</span></>} name="description" error={act.error}><textarea id="bd-description-i" value={f.description} onChange={(ev) => set('description', ev.target.value)} rows={2} maxLength={500} className="pl-wide" aria-required="true" data-testid="bd-description" /></Field>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="report" primary label={t('l.reportGo')} onClick={go} testid="bd-go" /></div></form>}
      <ListReport listCode="plant.breakdowns" endpoint="/plant/breakdowns" exportEndpoint="/ui/lists/plant.breakdowns/export" title={t('l.breakdownsTitle')} session={session} address rowHref={() => '/plant/logs?tab=breakdowns'} onOpen={(r) => { if (r.can?.resolve) { setPick(r); act.reason('resolve'); } else act.setNote(t('l.bdNotYours')); }} cardFields={['docNo', 'assetCode', 'category', 'status']} statusKey="status" dateKey="reported" empty={{ title: t('l.bdEmptyTitle'), text: t('l.bdEmptyBody') }} /></div>
  );
}
export default function LogsPage() {
  const t = useT('plant'); usePageTitle(t('l.logsTitle')); const [a] = useAddress({ id: '', tab: 'logs' }); const id = Number(a.id) || null; const session = useSession(); const perms = session.data?.permissions ?? []; const tab = a.tab === 'breakdowns' ? 'breakdowns' : 'logs';
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="lg-h" data-testid="plant-lg"><Log key={id} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="lgl-h" data-testid="plant-logs"><PageHeader id="lgl-h" title={t('l.logsTitle')} subtitle={t('l.logsIntro')} />
      <Related t={t} links={[{ to: '/plant/log-entry', text: t('l.entryTitle'), testid: 'lgl-entry', show: perms.includes('plant.log.create') }, { to: '/plant/log-verification', text: t('l.verifyTitle'), testid: 'lgl-verify', show: perms.includes('plant.log.approve') }, { to: '/plant/utilisation', text: t('l.utilTitle'), testid: 'lgl-util', show: perms.includes('plant.log.report') }]} testid="lgl-related" />
      <div className="pr-actions pr-big no-print"><ExportButton query={{}} name="equipment-logs.csv" path="/logs/export" testId="lg-export" /></div>
      <Tabs tabs={['logs', 'breakdowns'].map((k) => [k, t(`l.tab.${k}`)])} value={tab} onChange={(k) => navigateTo(k === 'logs' ? '/plant/logs' : '/plant/logs?tab=breakdowns')} label={t('l.logsTitle')} testid="lg-tab" />
      {tab === 'breakdowns' ? <Breakdowns key="bd" t={t} session={session.data} perms={perms} /> : <ListReport key="logs" listCode="plant.logs" endpoint="/plant/logs" title={t('l.logsTitle')} session={session.data} address rowHref={(r) => `/plant/logs?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/logs?id=${r.id}`)} cardFields={['docNo', 'assetCode', 'date', 'status']} statusKey="status" dateKey="date" empty={{ title: t('l.logsEmptyTitle'), text: t('l.logsEmptyBody') }} />}
    </section>
  );
}
