import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf, whenIST } from '../bd/cls.js';
import { CERT_TONE, PHASE_TONE, REQ_TONE, fmtDate, fmtQty, fmtRs, pa, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Act, Decide, Related, Said, Tabs, Why, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkArrive, checkDemobilise, checkMobilise, checkOperator, checkTransfer } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Equipment allocation (part 17.02, FR-02 to FR-05): the allocation with its mobilisation (transport, gate pass, departure meter), arrival (meter and checklist), operators with their certificates, transfer and demobilisation.
// P491: the list's search, sort and page and the open tab of an allocation are kept in the address (Back from an allocation shows the same rows). Every movement is checked first against what the
// server refuses (a meter never goes back: arrival not below departure, departure not below arrival; a day that has come and in order; a transfer to another place with its reason), said in a summary
// linked to the field, and what was typed is kept when the server refuses (for example when someone else moved the machine meanwhile). Sending, mobilising, demobilising and transferring are asked first;
// withdraw, cancel, amend and ending an operator say their reason on the page (never a browser prompt). Statuses, phases and certificates stay the server's; times are in IST.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const num = (v) => (v === '' || v == null ? null : Number(v));
const TABS = ['details', 'mobilisation', 'operators', 'approvals'];

function Mobilise({ t, x, act }) {
  const [f, setF] = useState({ vehicleNo: '', trailerNo: '', driverName: '', gatePassNo: '', dispatchMeter: '', dispatchedOn: today() }); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const go = () => {
    const found = checkMobilise(f, { today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('a.mobAsk', { asset: x.assetCode, project: x.project }))) return;
    act.run('mobilise', () => pa.allocAct(x.id, 'mobilise', { vehicleNo: f.vehicleNo.trim() || null, trailerNo: f.trailerNo.trim() || null, driverName: f.driverName.trim() || null, gatePassNo: f.gatePassNo.trim() || null, dispatchMeter: num(f.dispatchMeter), dispatchedOn: f.dispatchedOn }), t('a.mobilised'));
  };
  const inp = (k, label, extra = {}) => <Field label={label} name={k} error={act.error}><input id={`al-${k}-i`} value={f[k]} onChange={(ev) => set(k, ev.target.value)} {...extra} /></Field>;
  return (
    <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); go(); }} aria-labelledby="al-mob-h" data-testid="al-mobilise"><h3 id="al-mob-h">{t('a.mobTitle')}</h3><p className="muted">{t('a.mobHint')}</p><div className="form-grid">
      {inp('vehicleNo', t('a.vehicleNo'), { maxLength: 20, 'data-testid': 'al-vehicle' })}{inp('trailerNo', t('a.trailerNo'), { maxLength: 20 })}
      {inp('driverName', t('a.driver'), { maxLength: 80 })}{inp('gatePassNo', t('a.gatePass'), { maxLength: 40, 'data-testid': 'al-gatepass' })}
      {inp('dispatchMeter', t('a.dispatchMeter'), { type: 'number', inputMode: 'decimal', min: 0, step: 'any', 'data-testid': 'al-dispatch-meter' })}{inp('dispatchedOn', t('a.dispatchedOn'), { type: 'date', max: today(), 'data-testid': 'al-dispatched-on' })}</div>
      <div className="pr-actions pr-big"><Act t={t} act={act} k="mobilise" primary label={t('a.mobGo')} onClick={go} testid="al-mobilise-go" /></div></form>
  );
}
function Arrive({ t, x, act }) {
  const [meter, setMeter] = useState(''); const [on, setOn] = useState(today()); const [sheet, setSheet] = useState(() => Object.fromEntries(x.checklistItems.map((c) => [c.code, { result: 'PASS', note: '' }])));
  const set = (code, k, v) => setSheet((s) => ({ ...s, [code]: { ...s[code], [k]: v } }));
  const go = () => {
    const found = checkArrive({ arrivalMeter: meter, arrivedOn: on, checklist: sheet }, { dispatchMeter: x.dispatchMeter, dispatchedOn: x.dispatchedOn, today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    act.run('arrive', () => pa.allocAct(x.id, 'arrive', { arrivalMeter: Number(meter), arrivedOn: on, checklist: x.checklistItems.map((c) => ({ code: c.code, result: sheet[c.code].result, note: sheet[c.code].note.trim() || null })) }), t('a.arrived'));
  };
  return (
    <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); go(); }} aria-labelledby="al-arr-h" data-testid="al-arrive"><h3 id="al-arr-h">{t('a.arriveTitle')}</h3><p className="muted">{t('a.arriveHint')}{x.dispatchMeter != null ? ` ${t('a.leftAt', { m: fmtQty(x.dispatchMeter) })}` : ''}</p><div className="form-grid">
      <Field label={<>{t('a.arrivalMeter')}<span aria-hidden="true" className="muted"> *</span></>} name="arrivalMeter" error={act.error}><input id="al-arrivalMeter-i" type="number" inputMode="decimal" min={x.dispatchMeter ?? 0} step="any" value={meter} onChange={(ev) => setMeter(ev.target.value)} aria-required="true" data-testid="al-arrival-meter" /></Field>
      <Field label={t('a.arrivedOn')} name="arrivedOn" error={act.error}><input id="al-arrivedOn-i" type="date" max={today()} value={on} onChange={(ev) => setOn(ev.target.value)} data-testid="al-arrived-on" /></Field></div>
      <Region label={t('a.checklist')} testid="al-checklist-region"><table className="data-table" data-testid="al-checklist"><caption>{t('a.checklist')}</caption><thead><tr><th scope="col">{t('a.check')}</th><th scope="col">{t('a.result')}</th><th scope="col">{t('note')}</th></tr></thead>
        <tbody>{x.checklistItems.map((c) => <tr key={c.code} data-testid="al-check-row"><th scope="row" data-label={t('a.check')}>{c.label}{c.critical ? <span className="muted small"> · {t('a.critical')}</span> : null}</th>
          <td data-label={t('a.result')}><select value={sheet[c.code].result} onChange={(ev) => set(c.code, 'result', ev.target.value)} aria-label={`${c.label} ${t('a.result')}`} data-testid={`al-check-${c.code}`}><option value="PASS">{t('a.pass')}</option><option value="FAIL">{t('a.fail')}</option><option value="NA">{t('a.na')}</option></select></td>
          <td data-label={t('note')}><input id={`al-note-${c.code}-i`} value={sheet[c.code].note} onChange={(ev) => set(c.code, 'note', ev.target.value)} maxLength={300} aria-label={`${c.label} ${t('note')}`} data-testid={`al-note-${c.code}`} /></td></tr>)}</tbody></table></Region>
      <div className="pr-actions pr-big"><Act t={t} act={act} k="arrive" primary label={t('a.arriveGo')} onClick={go} testid="al-arrive-go" /></div></form>
  );
}
function Demobilise({ t, x, act }) {
  const [dm, setDm] = useState({ departureMeter: '', departedOn: today(), note: '' });
  const go = () => {
    const found = checkDemobilise(dm, { arrivalMeter: x.arrivalMeter, arrivedOn: x.arrivedOn, today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('a.demobAsk', { asset: x.assetCode, project: x.project, m: dm.departureMeter }))) return;
    act.run('demobilise', () => pa.allocAct(x.id, 'demobilise', { departureMeter: Number(dm.departureMeter), departedOn: dm.departedOn, note: dm.note.trim() || null }), t('a.demobilised'));
  };
  return (
    <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); go(); }} aria-labelledby="al-dm-h" data-testid="al-demob"><h3 id="al-dm-h">{t('a.demobTitle')}</h3>{x.arrivalMeter != null && <p className="muted">{t('a.arrivedAt', { m: fmtQty(x.arrivalMeter) })}</p>}<div className="form-grid">
      <Field label={<>{t('a.departureMeter')}<span aria-hidden="true" className="muted"> *</span></>} name="departureMeter" error={act.error}><input id="al-departureMeter-i" type="number" inputMode="decimal" min={x.arrivalMeter ?? 0} step="any" value={dm.departureMeter} onChange={(ev) => setDm({ ...dm, departureMeter: ev.target.value })} aria-required="true" data-testid="al-departure-meter" /></Field>
      <Field label={t('a.departedOn')} name="departedOn" error={act.error}><input id="al-departedOn-i" type="date" max={today()} value={dm.departedOn} onChange={(ev) => setDm({ ...dm, departedOn: ev.target.value })} data-testid="al-departed-on" /></Field>
      <Field label={t('note')} name="note" error={act.error}><input id="al-note-i" value={dm.note} onChange={(ev) => setDm({ ...dm, note: ev.target.value })} maxLength={300} data-testid="al-demob-note" /></Field></div>
      <div className="pr-actions pr-big"><Act t={t} act={act} k="demobilise" primary label={t('a.demobGo')} onClick={go} testid="al-demob-go" /></div></form>
  );
}
function Transfer({ t, x, act, o }) {
  const [tf, setTf] = useState({ toProjectId: '', toSiteId: '', onDate: today(), reason: '' }); const sites = (o?.sites ?? []).filter((s) => String(s.projectId) === String(tf.toProjectId));
  const go = async () => {
    const found = checkTransfer(tf, { projectId: x.projectId, siteId: x.siteId }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const pj = o?.projects.find((p) => String(p.id) === String(tf.toProjectId));
    if (!act.ask(t('a.transferAsk', { asset: x.assetCode, project: pj?.code ?? '' }))) return;
    const d = await act.run('transfer', () => pa.allocAct(x.id, 'transfer', { toProjectId: Number(tf.toProjectId), toSiteId: tf.toSiteId ? Number(tf.toSiteId) : null, onDate: tf.onDate, reason: tf.reason.trim() }), t('a.transferMade'));
    if (d?.id) navigateTo(`/plant/allocations?id=${d.id}`, { force: true });
  };
  return (
    <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); go(); }} aria-labelledby="al-tf-h" data-testid="al-transfer"><h3 id="al-tf-h">{t('a.transferTitle')}</h3><p className="muted">{t('a.transferHint')}</p><div className="form-grid">
      <Field label={<>{t('project')}<span aria-hidden="true" className="muted"> *</span></>} name="toProjectId" error={act.error}><select id="al-toProjectId-i" value={tf.toProjectId} onChange={(ev) => setTf({ ...tf, toProjectId: ev.target.value, toSiteId: '' })} aria-required="true" data-testid="al-tf-project"><option value="">{t('choose')}</option>{(o?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
      <Field label={t('site')} name="toSiteId" error={act.error}><select id="al-toSiteId-i" value={tf.toSiteId} onChange={(ev) => setTf({ ...tf, toSiteId: ev.target.value })} disabled={!tf.toProjectId} data-testid="al-tf-site"><option value="">{t('noSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
      <Field label={t('a.onDate')} name="onDate" error={act.error}><input id="al-onDate-i" type="date" value={tf.onDate} onChange={(ev) => setTf({ ...tf, onDate: ev.target.value })} data-testid="al-tf-on" /></Field></div>
      <Field label={<>{t('a.transferWhy')}<span aria-hidden="true" className="muted"> *</span></>} name="reason" error={act.error}><textarea id="al-reason-i" rows={2} className="pl-wide" value={tf.reason} onChange={(ev) => setTf({ ...tf, reason: ev.target.value })} maxLength={300} aria-required="true" data-testid="al-tf-reason" /></Field>
      <div className="pr-actions pr-big"><Act t={t} act={act} k="transfer" label={t('a.transferGo')} onClick={go} testid="al-tf-go" /></div></form>
  );
}
function Operators({ t, x, act }) {
  const [q, setQ] = useState(''); const [f, setF] = useState({ pick: '', shift: 'GENERAL', fromDate: x.fromDate, toDate: x.toDate }); const cq = useQuery({ queryKey: ['plant', 'candidates', q], queryFn: () => pa.candidates(q), enabled: x.can.assignOperator, retry: false });
  const go = async () => {
    const found = checkOperator(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const [type, id] = f.pick.split(':');
    if (await act.run('assign', () => pa.assign({ equipmentId: x.equipmentId, allocationId: x.id, personType: type, personId: Number(id), shift: f.shift, fromDate: f.fromDate, toDate: f.toDate }), t('a.opAssigned'))) setF((s) => ({ ...s, pick: '' }));
  };
  return (
    <div data-testid="al-operators">{x.operators.length === 0 ? <p className="muted" data-testid="al-ops-empty">{x.operatorRequired ? t('a.opRequired') : t('a.opNone')}</p> : <Region label={t('a.operators')} testid="al-ops-region"><table className="data-table"><caption>{t('a.operators')}</caption><thead><tr><th scope="col">{t('a.operator')}</th><th scope="col">{t('a.shift')}</th><th scope="col">{t('a.period')}</th><th scope="col">{t('a.licence')}</th><th scope="col"><span className="sr-only">{t('a.opEnd')}</span></th></tr></thead>
      <tbody>{x.operators.map((o) => <tr key={o.id} data-testid="al-op-row"><th scope="row" data-label={t('a.operator')}>{o.person}</th><td data-label={t('a.shift')}>{t(`a.sh.${o.shift}`)}</td><td data-label={t('a.period')}>{fmtDate(o.fromDate)} – {fmtDate(o.toDate)}</td><td data-label={t('a.licence')}>{o.certOk ? <StatusBadge status="APPROVED" label={t('a.valid')} /> : <span className="field-error">{o.certProblems.join('; ')}</span>}</td>
        <td>{x.can.assignOperator && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`endop:${o.id}`)} aria-label={`${t('a.opEnd')} ${o.person}`} data-testid="al-op-end">{t('a.opEnd')}</button>}</td></tr>)}</tbody></table></Region>}
      {x.can.assignOperator && <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); go(); }} aria-labelledby="al-op-h" data-testid="al-op-form"><h3 id="al-op-h">{t('a.opAssign')}</h3><div className="form-grid">
        <Field label={t('a.search')} name="q" error={null}><input id="al-op-q-i" type="search" value={q} onChange={(ev) => setQ(ev.target.value)} data-testid="al-op-search" /></Field>
        <Field label={<>{t('a.operator')}<span aria-hidden="true" className="muted"> *</span></>} name="personId" error={act.error}><select id="al-personId-i" value={f.pick} onChange={(ev) => setF({ ...f, pick: ev.target.value })} aria-required="true" data-testid="al-op-person"><option value="">{t('choose')}</option>{(cq.data ?? []).map((c) => <option key={`${c.personType}:${c.id}`} value={`${c.personType}:${c.id}`}>{c.code} · {c.name} ({t(`a.pt.${c.personType}`)})</option>)}</select></Field>
        <Field label={t('a.shift')} name="shift" error={act.error}><select id="al-shift-i" value={f.shift} onChange={(ev) => setF({ ...f, shift: ev.target.value })} data-testid="al-op-shift">{['GENERAL', 'DAY', 'NIGHT'].map((s) => <option key={s} value={s}>{t(`a.sh.${s}`)}</option>)}</select></Field>
        <Field label={t('a.from')} name="fromDate" error={act.error}><input id="al-fromDate-i" type="date" value={f.fromDate} onChange={(ev) => setF({ ...f, fromDate: ev.target.value })} /></Field><Field label={t('a.to')} name="toDate" error={act.error}><input id="al-toDate-i" type="date" value={f.toDate} min={f.fromDate || undefined} onChange={(ev) => setF({ ...f, toDate: ev.target.value })} /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="assign" primary label={t('a.opAssignGo')} onClick={go} testid="al-op-go" /></div></form>}
    </div>
  );
}
function Allocation({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'alloc', id], queryFn: () => pa.alloc(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'alloc-history', id, q.data?.status, q.data?.phase], queryFn: () => pa.allocHistory(id), enabled: q.isSuccess, retry: false }); const oq = useQuery({ queryKey: ['plant', 'alloc-options'], queryFn: pa.options, retry: false, enabled: q.isSuccess });
  const act = usePlantAct(); const [a, setA] = useAddress({ tab: 'details' }); const tab = TABS.includes(a.tab) ? a.tab : 'details'; usePageTitle(t('a.allocTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('a.allocTitle')} permission="plant.allocation.view" />; if (q.isPending) return <Skeleton label={t('a.allocTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const send = async (action, reason) => {
    if (action.startsWith('endop:')) { const r = await pa.endOperator(Number(action.slice(6)), reason); act.setNote(t('a.opEnded')); act.stop(); return r ?? true; }
    const r = await pa.allocAct(x.id, action, { reason }); act.setNote(t({ withdraw: 'withdrawn', cancel: 'cancelled', amend: 'amended' }[action])); act.stop(); return r ?? true;
  };
  const titles = { withdraw: t('withdraw'), cancel: t('cancel'), amend: t('amend'), ...Object.fromEntries(x.operators.map((o) => [`endop:${o.id}`, `${t('a.opEnd')} · ${o.person}`])) };
  const submit = () => { if (act.ask(t('a.allocSubmitAsk', { doc: x.docNo, asset: x.assetCode, project: x.project, from: fmtDate(x.fromDate), to: fmtDate(x.toDate) }))) act.run('submit', () => pa.allocAct(x.id, 'submit'), t('submitted')); };
  const print = () => act.run('print', () => pl.exportFile({}, `${x.docNo.replaceAll('/', '-')}.pdf`, `/allocations/${x.id}/print`), t('cls.fileReady'));
  const fieldOf = {
    vehicleNo: ['al-vehicleNo-i', t('a.vehicleNo')], trailerNo: ['al-trailerNo-i', t('a.trailerNo')], driverName: ['al-driverName-i', t('a.driver')], gatePassNo: ['al-gatePassNo-i', t('a.gatePass')], dispatchMeter: ['al-dispatchMeter-i', t('a.dispatchMeter')], dispatchedOn: ['al-dispatchedOn-i', t('a.dispatchedOn')],
    arrivalMeter: ['al-arrivalMeter-i', t('a.arrivalMeter')], arrivedOn: ['al-arrivedOn-i', t('a.arrivedOn')], departureMeter: ['al-departureMeter-i', t('a.departureMeter')], departedOn: ['al-departedOn-i', t('a.departedOn')], note: ['al-note-i', t('note')],
    toProjectId: ['al-toProjectId-i', t('project')], toSiteId: ['al-toSiteId-i', t('site')], onDate: ['al-onDate-i', t('a.onDate')], reason: ['al-reason-i', t('a.transferWhy')],
    personId: ['al-personId-i', t('a.operator')], fromDate: ['al-fromDate-i', t('a.from')], toDate: ['al-toDate-i', t('a.to')], comment: ['al-comment-i', t('comment')],
    ...Object.fromEntries(x.checklistItems.map((c) => [`checklist.${c.code}`, [`al-note-${c.code}-i`, `${c.label} · ${t('note')}`]])),
  };
  const history = hq.data ? [...hq.data.approvals.map((h) => ({ at: h.at, who: h.actor, what: `${h.event}${h.step_code ? ` (${h.step_code})` : ''}`, c: h.comment })), ...hq.data.audit.map((h) => ({ at: h.at, who: h.actor, what: h.action, c: h.reason }))].sort((p, q2) => String(p.at).localeCompare(String(q2.at))) : [];
  const meter = (v) => (v == null ? '—' : fmtQty(v));
  return (
    <div data-testid="al-object" data-status={x.status} data-phase={x.phase}>
      <PageHeader id="al-h" title={<>{x.docNo} <StatusBadge status={REQ_TONE[x.status]} label={t(`rs.${x.status}`)} /> {x.status === 'APPROVED' && <StatusBadge status={PHASE_TONE[x.phase]} label={t(`a.ph.${x.phase}`)} />}</>} subtitle={<>{x.assetCode} {x.class} → {x.project}{x.site ? `/${x.site}` : ''}{x.kind === 'TRANSFER' ? ` · ${t('a.transferOf', { d: x.transferFrom ?? '' })}` : ''}</>} />
      <Related t={t} links={[{ to: '/plant/allocations', text: t('a.allocTitle'), testid: 'al-back' }, { to: `/plant/equipment?id=${x.equipmentId}`, text: x.assetCode, testid: 'al-machine' }, ...(x.requisitionId ? [{ to: `/plant/requisitions?id=${x.requisitionId}`, text: x.requisition, testid: 'al-req' }] : []), { to: '/plant/gantt', text: t('a.ganttTitle'), testid: 'al-gantt' }]} testid="al-related" />
      <AsOf query={q} t={t} testid="al-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="al-h" testid="al" />
      <Why t={t} act={act} titles={titles} send={send} testid="al-why" />
      <div className="pr-actions pr-big no-print">{can.edit && <Link to={`/plant/allocations/new?id=${x.id}`} className="btn" data-testid="al-edit">{t('edit')}</Link>}{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={submit} testid="al-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="al-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="al-cancel">{t('cancel')}</button>}{can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="al-amend">{t('amend')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('print')} onClick={print} testid="al-print" />}</div>
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="al" />}
      <Tabs tabs={TABS.map((k) => [k, t(`a.tab.${k}`)])} value={tab} onChange={(k) => setA('tab', k)} label={x.docNo} testid="al-tab" />
      {tab === 'details' && <div data-testid="al-details"><dl className="kv"><div><dt>{t('a.period')}</dt><dd>{fmtDate(x.fromDate)} – {fmtDate(x.toDate)}</dd></div><div><dt>{t('a.source')}</dt><dd>{x.source === 'OWN' ? t('a.own') : t('a.hire')}</dd></div>{x.requisition && <div><dt>{t('a.requisition')}</dt><dd><Link to={`/plant/requisitions?id=${x.requisitionId}`}>{x.requisition}</Link></dd></div>}{x.internalRate != null && <div><dt>{t('a.rate')}</dt><dd>{fmtRs(x.internalRate)} {t(`a.rb.${x.rateBasis}`)}</dd></div>}{x.estimatedAmount != null && <div><dt>{t('a.estimate')}</dt><dd data-testid="al-estimate">{fmtRs(x.estimatedAmount)}</dd></div>}{x.transferReason && <div><dt>{t('a.transferWhy')}</dt><dd>{x.transferReason}</dd></div>}</dl>
        <Region label={t('a.certsOnStart')} testid="al-certs-region"><table className="data-table" data-testid="al-certs"><caption>{t('a.certsOnStart')}</caption><thead><tr><th scope="col">{t('docType')}</th><th scope="col">{t('validUntil')}</th><th scope="col">{t('state')}</th></tr></thead><tbody>{x.certificates.length === 0 ? <tr><td colSpan={3} className="muted">{t('a.noCertsNeeded')}</td></tr> : x.certificates.map((c, i) => <tr key={i}><th scope="row" data-label={t('docType')}>{t(`dt.${c.docType}`)}</th><td data-label={t('validUntil')}>{c.validUntil ? fmtDate(c.validUntil) : '—'}</td><td data-label={t('state')}><StatusBadge status={CERT_TONE[c.state]} label={t(`cs.${c.state}`)} /></td></tr>)}</tbody></table></Region></div>}
      {tab === 'mobilisation' && <div data-testid="al-mob">
        <dl className="kv"><div><dt>{t('a.vehicleNo')}</dt><dd>{x.vehicleNo ?? '—'}</dd></div><div><dt>{t('a.trailerNo')}</dt><dd>{x.trailerNo ?? '—'}</dd></div><div><dt>{t('a.driver')}</dt><dd>{x.driverName ?? '—'}</dd></div><div><dt>{t('a.gatePass')}</dt><dd>{x.gatePass ?? '—'}</dd></div><div><dt>{t('a.dispatchMeter')}</dt><dd>{meter(x.dispatchMeter)}</dd></div><div><dt>{t('a.arrivalMeter')}</dt><dd data-testid="al-arrival-shown">{meter(x.arrivalMeter)}</dd></div><div><dt>{t('a.departureMeter')}</dt><dd>{meter(x.departureMeter)}</dd></div>{x.usage != null && <div><dt>{t('a.usage')}</dt><dd data-testid="al-usage">{fmtQty(x.usage)}</dd></div>}</dl>
        {can.mobilise && <Mobilise t={t} x={x} act={act} />}{can.arrive && <Arrive key={x.phase} t={t} x={x} act={act} />}
        {x.checklist.length > 0 && <Region label={t('a.checklist')} testid="al-checklist-done-region"><table className="data-table" data-testid="al-checklist-done"><caption>{t('a.checklist')}</caption><thead><tr><th scope="col">{t('a.check')}</th><th scope="col">{t('a.result')}</th><th scope="col">{t('note')}</th></tr></thead><tbody>{x.checklist.map((c) => <tr key={c.code}><th scope="row" data-label={t('a.check')}>{c.label}</th><td data-label={t('a.result')}>{c.result}</td><td data-label={t('note')}>{c.note ?? ''}</td></tr>)}</tbody></table></Region>}
        {can.demobilise && <Demobilise t={t} x={x} act={act} />}{can.transfer && <Transfer t={t} x={x} act={act} o={oq.data} />}
        {x.successor && <p className="muted">{t('a.successor')} <Link to={`/plant/allocations?id=${x.successor.id}`}>{x.successor.doc_no}</Link></p>}</div>}
      {tab === 'operators' && <Operators t={t} x={x} act={act} />}
      {tab === 'approvals' && hq.data && <Region label={t('approvals')} testid="al-history"><table className="data-table"><caption>{t('approvals')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('who')}</th><th scope="col">{t('event')}</th><th scope="col">{t('comment')}</th></tr></thead><tbody>{history.map((h, i) => <tr key={i}><th scope="row" data-label={t('when')}>{whenIST(h.at)}</th><td data-label={t('who')}>{h.who}</td><td data-label={t('event')}>{h.what}</td><td data-label={t('comment')}>{h.c ?? ''}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}
export default function AllocationsPage() {
  const t = useT('plant'); usePageTitle(t('a.allocTitle')); const [a] = useAddress({ id: '' }); const id = Number(a.id) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="al-h" data-testid="plant-al"><Allocation key={id} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="all-h" data-testid="plant-al-list"><PageHeader id="all-h" title={t('a.allocTitle')} subtitle={t('a.allocIntro')} />
      <Related t={t} links={[{ to: '/plant/allocations/new', text: t('a.allocNew'), testid: 'all-new', show: perms.includes('plant.allocation.create') }, { to: '/plant/requisitions', text: t('a.reqTitle'), testid: 'all-reqs' }, { to: '/plant/gantt', text: t('a.ganttTitle'), testid: 'all-gantt' }]} testid="all-related" />
      <div className="pr-actions pr-big no-print"><ExportButton query={{}} name="allocations.csv" path="/allocations/export" testId="al-export" /></div>
      <ListReport listCode="plant.allocations" endpoint="/plant/allocations" title={t('a.allocTitle')} session={session.data} address rowHref={(r) => `/plant/allocations?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/allocations?id=${r.id}`)} cardFields={['docNo', 'assetCode', 'project', 'phase']} statusKey="status" dateKey="created" empty={{ title: t('a.allocEmptyTitle'), text: t('a.allocEmptyBody') }} />
    </section>
  );
}
