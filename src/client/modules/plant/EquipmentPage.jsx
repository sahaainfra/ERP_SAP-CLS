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
import { filePhoto } from '../inv/GateParts.jsx';
import { CERT_TONE, EQUIP_TONE, STATE_TONE, fmtDate, fmtQty, fmtRs, pl } from './api.js';
import { Act, Decide, Related, Said, Tabs, Why, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkDocument, checkState } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Equipment register and Equipment 360 (part 17.01, FR-01 to FR-04): the list, and the machine with its particulars, documents and certificates, history, status and tag. Deployment, logs, fuel, maintenance and costs come from the parts that record them.
// P487: the list keeps its search, sort and page in the address (Back from a machine shows the same rows) and the open tab of a machine is kept there too. Sending for approval, a change of status and
// removing a certificate are asked first; withdraw, cancel, amend and a removal say their reason on the page (never a browser prompt); a return or rejection needs a comment. A change of status and a
// certificate are checked before they are sent (a deployed machine needs its project, a site only with its project, real dates with the end not before the start), each problem linked to its field;
// what was typed stays when the server refuses, and a change made by someone else meanwhile is said. Each tab says when it was read; tables name their row; times are in IST. Statuses stay the server's.
const TABS = ['details', 'documents', 'history', 'deployment', 'logs', 'fuel', 'maintenance', 'costs']; const LATER = { deployment: '17.02', logs: '17.03', fuel: '17.04', maintenance: '17.05', costs: '17.07' };
const DOC_TYPES = ['RC', 'INSURANCE', 'FITNESS', 'PUC', 'ROAD_PERMIT', 'LOAD_TEST', 'THIRD_PARTY_INSPECTION', 'OTHER'];
const DOC_FIELDS = { number: 'eq-doc-number-i', issuer: 'eq-doc-issuer-i', validFrom: 'eq-doc-from-i', validUntil: 'eq-doc-until-i' };

function Documents({ t, x, act, setDoc }) {
  const [f, setF] = useState({ docType: 'INSURANCE', number: '', issuer: '', validFrom: '', validUntil: '', mandatory: true }); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const add = async () => {
    const found = checkDocument(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const r = await act.run('doc-add', () => pl.docAdd(x.id, { docType: f.docType, number: f.number.trim() || null, issuer: f.issuer.trim() || null, validFrom: f.validFrom || null, validUntil: f.validUntil || null, mandatory: f.mandatory }), t('docAdded'));
    if (r) setF({ ...f, number: '', issuer: '', validFrom: '', validUntil: '' });
  };
  const scan = (d, file) => act.run(`scan-${d.id}`, async () => { const up = await filePhoto(file, 'plt_documents', d.id); return pl.docAttach(d.id, up.id); }, t('scanAttached'));
  const remove = (d) => { setDoc(d); act.reason('remove'); };
  const missing = x.certificates.filter((c) => c.state === 'MISSING');
  return (
    <div data-testid="eq-documents">
      {missing.length > 0 && <p className="mdm-banner" role="alert" data-testid="eq-missing">{t('missingCerts', { list: missing.map((c) => t(`dt.${c.docType}`)).join(', ') })}</p>}
      <Region label={t('docsTitle')} testid="eq-docs-region"><table className="data-table" data-testid="eq-docs-table"><caption>{t('docsTitle')}</caption><thead><tr><th scope="col">{t('docType')}</th><th scope="col">{t('number')}</th><th scope="col">{t('validUntil')}</th><th scope="col">{t('state')}</th><th scope="col">{t('scan')}</th><th scope="col"><span className="sr-only">{t('remove')}</span></th></tr></thead>
        <tbody>{x.certificates.map((c) => { const d = x.documents.find((y) => y.id === c.docId); return (
          <tr key={`${c.docType}-${c.docId ?? 'x'}`} data-testid="eq-doc-row" data-state={c.state}><th scope="row" data-label={t('docType')}>{t(`dt.${c.docType}`)}{c.required ? <span className="muted small"> · {t('required')}</span> : null}</th><td data-label={t('number')}>{c.number ?? '—'}</td><td data-label={t('validUntil')}>{c.validUntil ? fmtDate(c.validUntil) : '—'}{c.daysLeft != null ? <span className="muted small"> ({t('daysN', { n: c.daysLeft })})</span> : null}</td><td data-label={t('state')}><StatusBadge status={CERT_TONE[c.state]} label={t(`cs.${c.state}`)} /></td>
            <td data-label={t('scan')}>{d?.fileId ? <a href={`/api/v1/core/files/${d.fileId}/download`} target="_blank" rel="noreferrer">{d.fileName ?? t('open')}</a> : d && x.can.manageDocuments ? <label className="btn pl-file">{act.busy === `scan-${d.id}` ? t('cls.working') : t('upload')}<input type="file" accept="image/*,application/pdf" className="sr-only" aria-label={`${t('upload')} ${t(`dt.${c.docType}`)}`} data-testid="eq-doc-file" onChange={(ev) => { const file = ev.target.files?.[0]; if (file) scan(d, file); ev.target.value = ''; }} /></label> : '—'}</td>
            <td>{d && x.can.manageDocuments && <button type="button" className="btn" disabled={Boolean(act.busy)} aria-label={`${t('remove')} ${t(`dt.${c.docType}`)}`} onClick={() => remove(d)} data-testid={`eq-doc-remove-${d.id}`}>{t('remove')}</button>}</td></tr>); })}</tbody></table></Region>
      {x.superseded.length > 0 && <p className="muted small" data-testid="eq-superseded">{t('superseded', { n: x.superseded.length })}</p>}
      {x.can.manageDocuments && <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); add(); }} aria-labelledby="eq-doc-h" data-testid="eq-doc-form"><h3 id="eq-doc-h">{t('addDoc')}</h3>
        <div className="form-grid"><Field label={t('docType')} name="docType" error={act.error}><select id="eq-doc-type-i" value={f.docType} onChange={(ev) => set('docType', ev.target.value)} data-testid="eq-doc-type">{DOC_TYPES.map((d) => <option key={d} value={d}>{t(`dt.${d}`)}</option>)}</select></Field>
          <Field label={t('number')} name="number" error={act.error}><input id={DOC_FIELDS.number} value={f.number} onChange={(ev) => set('number', ev.target.value)} maxLength={60} data-testid="eq-doc-number" /></Field>
          <Field label={t('issuer')} name="issuer" error={act.error}><input id={DOC_FIELDS.issuer} value={f.issuer} onChange={(ev) => set('issuer', ev.target.value)} maxLength={120} data-testid="eq-doc-issuer" /></Field>
          <Field label={t('validFrom')} name="validFrom" error={act.error}><input id={DOC_FIELDS.validFrom} type="date" value={f.validFrom} onChange={(ev) => set('validFrom', ev.target.value)} data-testid="eq-doc-from" /></Field>
          <Field label={t('validUntil')} name="validUntil" error={act.error}><input id={DOC_FIELDS.validUntil} type="date" value={f.validUntil} onChange={(ev) => set('validUntil', ev.target.value)} data-testid="eq-doc-until" /></Field></div>
        <label className="check"><input type="checkbox" checked={f.mandatory} onChange={(ev) => set('mandatory', ev.target.checked)} data-testid="eq-doc-mandatory" /> {t('mandatory')}</label>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="doc-add" primary label={t('addDocBtn')} onClick={add} testid="eq-doc-add" /></div></form>}
    </div>
  );
}

function Equipment({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'eq', id], queryFn: () => pl.equipment(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'eq-history', id, q.data?.status, q.data?.timeline?.length], queryFn: () => pl.history(id), enabled: q.isSuccess, retry: false });
  const act = usePlantAct(); const [a, setA] = useAddress({ tab: 'details' }); const tab = TABS.includes(a.tab) ? a.tab : 'details';
  const [sv, setSv] = useState({ state: '', projectId: '', siteId: '', note: '' }); const [qr, setQr] = useState(null); const [doc, setDoc] = useState(null); const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false });
  usePageTitle(t('registerTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('registerTitle')} permission="plant.equipment.view" />;
  if (q.isPending) return <Skeleton label={t('registerTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const o = oq.data;
  const send = async (action, reason) => { const r = action === 'remove' ? await pl.docRemove(doc.id, reason) : await pl.act(x.id, action, { reason }); act.setNote(t({ withdraw: 'withdrawn', cancel: 'cancelled', amend: 'amended', remove: 'docRemoved' }[action])); act.stop(); return r ?? true; };
  const submit = () => { if (act.ask(t('submitAsk', { code: x.assetCode }))) act.run('submit', () => pl.act(x.id, 'submit'), t('submitted')); };
  const changeState = () => {
    const found = checkState(sv); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const where = sv.state === 'DEPLOYED' ? ` ${(o?.projects ?? []).find((p) => String(p.id) === String(sv.projectId))?.code ?? ''}` : '';
    if (!act.ask(t('stateAsk', { code: x.assetCode, from: t(`st.${x.state}`), to: `${t(`st.${sv.state}`)}${where}` }))) return;
    act.run('state', () => pl.act(x.id, 'status', { state: sv.state, projectId: sv.projectId ? Number(sv.projectId) : null, siteId: sv.siteId ? Number(sv.siteId) : null, note: sv.note.trim() || null, rowVersion: x.version }), t('statusChanged')).then((r) => { if (r) setSv({ state: '', projectId: '', siteId: '', note: '' }); });
  };
  const photo = (file) => act.run('photo', () => filePhoto(file, 'plt_equipment', x.id), t('photoAdded'));
  const print = () => act.run('print', () => pl.exportFile({}, `${x.assetCode}.pdf`, `/equipment/${x.id}/print`), t('cls.fileReady'));
  const tag = () => act.run('tag', async () => { setQr(await pl.tag(x.id)); return true; });
  const kv = (k, v) => <div><dt>{t(k)}</dt><dd>{v ?? '—'}</dd></div>;
  const sites = (o?.sites ?? []).filter((s) => String(s.projectId) === String(sv.projectId));
  const fieldOf = { state: ['eq-state-i', t('newStatus')], projectId: ['eq-state-project-i', t('project')], siteId: ['eq-state-site-i', t('site')], note: ['eq-state-note-i', t('note')], number: [DOC_FIELDS.number, t('number')], issuer: [DOC_FIELDS.issuer, t('issuer')], validFrom: [DOC_FIELDS.validFrom, t('validFrom')], validUntil: [DOC_FIELDS.validUntil, t('validUntil')], comment: ['eq-comment-i', t('comment')] };
  return (
    <div data-testid="eq-object" data-status={x.status} data-state={x.state}>
      <PageHeader id="eq-h" title={<>{x.assetCode} <StatusBadge status={EQUIP_TONE[x.status]} label={t(`es.${x.status}`)} /> <StatusBadge status={STATE_TONE[x.state]} label={t(`st.${x.state}`)} /></>} subtitle={<>{x.class} · {x.make} {x.model}</>} />
      <Related t={t} links={[{ to: '/plant/equipment', text: t('registerTitle'), testid: 'eq-back' }, { to: '/plant/dashboard', text: t('dashTitle'), testid: 'eq-dash' }, ...(x.workflowInstanceId ? [{ to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'eq-flow' }] : [])]} testid="eq-related" />
      <AsOf query={q} t={t} testid="eq-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="eq-h" testid="eq" />
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), amend: t('amend'), remove: doc ? t('removeDocTitle', { doc: t(`dt.${doc.docType}`) }) : t('remove') }} send={send} testid="eq-why" />
      {x.compliance.blocking.length > 0 && x.approvedAt && <p className="mdm-banner" role="alert" data-testid="eq-blocked">{x.compliance.blocks ? t('blockedNote') : t('warnNote')} {x.compliance.blocking.join('; ')}</p>}
      <div className="pr-actions pr-big no-print">
        {can.edit && <Link to={`/plant/equipment/new?id=${x.id}`} className="btn" data-testid="eq-edit">{t('edit')}</Link>}{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={submit} testid="eq-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="eq-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="eq-cancel">{t('cancel')}</button>}{can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="eq-amend">{t('amend')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('print')} onClick={print} testid="eq-print" />}{can.print && <Act t={t} act={act} k="tag" label={t('showTag')} onClick={tag} testid="eq-tag" />}</div>
      {qr && <section className="mdm-panel pl-qr" aria-label={t('showTag')} data-testid="eq-qr"><span className="pl-qr-code" aria-hidden="true" dangerouslySetInnerHTML={{ __html: qr.svg }} /><span><strong>{qr.assetCode}</strong><br />{qr.title}<br /><code>{qr.code}</code><br /><button type="button" className="btn no-print" onClick={() => window.print()} data-testid="eq-qr-print">{t('print')}</button></span></section>}
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="eq" />}
      <Tabs tabs={TABS.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => setA('tab', k)} label={t('registerTitle')} testid="eq-tab" />
      {tab === 'details' && <div data-testid="eq-details"><dl className="kv">{kv('class', x.class)}{kv('makeModel', [x.make, x.model, x.year].filter(Boolean).join(' '))}{kv('regNo', x.regNo)}{kv('serialNo', x.serialNo)}{kv('chassisNo', x.chassisNo)}{kv('engineNo', x.engineNo)}{kv('capacity', x.capacity)}{kv('ownership', `${t(`ow.${x.ownership}`)}${x.owner ? `: ${x.owner}` : ''}`)}
        {x.purchaseValue != null && kv('purchaseValueRs', fmtRs(x.purchaseValue))}{kv('meter', t(`mt.${x.meterType}`))}{kv('fuelType', t(`ft.${x.fuelType}`))}{kv('tankL', fmtQty(x.tankCapacity))}{kv('fuelNorm', `${fmtQty(x.fuelNorm)} ${x.fuelNormUnit === 'L_PER_HOUR' ? t('lph') : t('kmpl')}`)}{kv('gps', x.gpsDeviceId)}
        {kv('operator', x.operatorRequired ? `${t('yes')}${x.operatorLicenceClass ? ` (${x.operatorLicenceClass})` : ''}` : t('no'))}{kv('currentProject', x.project ? `${x.project}${x.site ? `/${x.site}` : ''}` : t('yard'))}{kv('since', x.stateSince ? fmtDate(x.stateSince) : null)}{x.stateNote ? kv('stateNote', x.stateNote) : null}</dl>
        {can.setState && x.allowedStates.length > 0 && <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); changeState(); }} aria-labelledby="eq-status-h" data-testid="eq-status"><h2 id="eq-status-h">{t('changeStatus')}</h2><div className="form-grid">
          <Field label={t('newStatus')} name="state" error={act.error}><select id="eq-state-i" value={sv.state} onChange={(ev) => setSv({ ...sv, state: ev.target.value })} data-testid="eq-state"><option value="">{t('choose')}</option>{x.allowedStates.map((s) => <option key={s} value={s}>{t(`st.${s}`)}</option>)}</select></Field>
          {sv.state === 'DEPLOYED' && <><Field label={t('project')} name="projectId" error={act.error}><select id="eq-state-project-i" value={sv.projectId} onChange={(ev) => setSv({ ...sv, projectId: ev.target.value, siteId: '' })} aria-required="true" data-testid="eq-state-project"><option value="">{t('choose')}</option>{(o?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
            <Field label={t('site')} name="siteId" error={act.error}><select id="eq-state-site-i" value={sv.siteId} onChange={(ev) => setSv({ ...sv, siteId: ev.target.value })} disabled={!sv.projectId} data-testid="eq-state-site"><option value="">{t('noSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field></>}
          <Field label={t('note')} name="note" error={act.error}><input id="eq-state-note-i" value={sv.note} onChange={(ev) => setSv({ ...sv, note: ev.target.value })} maxLength={500} data-testid="eq-state-note" /></Field></div>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="state" primary label={t('apply')} onClick={changeState} testid="eq-state-go" /></div></form>}
        <section className="mdm-panel" aria-labelledby="eq-photos-h" data-testid="eq-photos"><h2 id="eq-photos-h">{t('photos')}</h2>{x.photos.length === 0 ? <p className="muted">{t('noPhotos')}</p> : <ul className="pl-list">{x.photos.map((p) => <li key={p.id}><a href={`/api/v1/core/files/${p.id}/download`} target="_blank" rel="noreferrer">{p.name}</a></li>)}</ul>}
          {can.manageDocuments && <label className="btn no-print pl-file">{act.busy === 'photo' ? t('cls.working') : t('addPhoto')}<input type="file" accept="image/*" capture="environment" className="sr-only" data-testid="eq-photo" onChange={(ev) => { const f = ev.target.files?.[0]; if (f) photo(f); ev.target.value = ''; }} /></label>}</section></div>}
      {tab === 'documents' && <Documents t={t} x={x} act={act} setDoc={setDoc} />}
      {tab === 'history' && <div data-testid="eq-history"><Region label={t('timeline')} testid="eq-timeline-region"><table className="data-table" data-testid="eq-timeline"><caption>{t('timeline')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('event')}</th><th scope="col">{t('where')}</th><th scope="col">{t('note')}</th><th scope="col">{t('who')}</th></tr></thead>
        <tbody>{x.timeline.map((e) => <tr key={e.id}><th scope="row" data-label={t('when')}>{whenIST(e.at)}</th><td data-label={t('event')}>{t(`ev.${e.event}`)}{e.fromState || e.toState ? ` ${e.fromState ? t(`st.${e.fromState}`) : ''} → ${e.toState ? t(`st.${e.toState}`) : ''}` : ''}</td><td data-label={t('where')}>{e.project}{e.site ? `/${e.site}` : ''}</td><td data-label={t('note')}>{e.note ?? ''}</td><td data-label={t('who')}>{e.doneBy}</td></tr>)}</tbody></table></Region>
        {hq.data && hq.data.approvals.length > 0 && <Region label={t('approvals')} testid="eq-approvals-region"><table className="data-table" data-testid="eq-approvals"><caption>{t('approvals')}</caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('who')}</th><th scope="col">{t('event')}</th><th scope="col">{t('comment')}</th></tr></thead><tbody>{hq.data.approvals.map((h, i) => <tr key={i}><th scope="row" data-label={t('when')}>{whenIST(h.at)}</th><td data-label={t('who')}>{h.actor}</td><td data-label={t('event')}>{h.event}{h.step_code ? ` (${h.step_code})` : ''}</td><td data-label={t('comment')}>{h.comment ?? ''}</td></tr>)}</tbody></table></Region>}</div>}
      {LATER[tab] && <div className="mdm-panel" data-testid={`eq-later-${tab}`}><p className="muted">{t('laterPart', { part: LATER[tab] })}</p></div>}
    </div>
  );
}

export default function EquipmentPage() {
  const t = useT('plant'); usePageTitle(t('registerTitle')); const [a] = useAddress({ id: '' }); const id = Number(a.id) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="eq-h" data-testid="plant-eq"><Equipment key={id} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="eql-h" data-testid="plant-eq-list"><PageHeader id="eql-h" title={t('registerTitle')} subtitle={t('registerIntro')} />
      <Related t={t} links={[{ to: '/plant/equipment/new', text: t('newTitle'), testid: 'eql-new', show: perms.includes('plant.equipment.create') }, { to: '/plant/dashboard', text: t('dashTitle'), testid: 'eql-dash' }, { to: '/plant/requisitions', text: t('rqTitle'), testid: 'eql-rq', show: perms.includes('plant.requisition.view') }]} testid="eql-related" />
      <ListReport listCode="plant.equipment" endpoint="/plant/equipment" exportEndpoint="/ui/lists/plant.equipment/export" title={t('registerTitle')} session={session.data} address rowHref={(r) => `/plant/equipment?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/equipment?id=${r.id}`)} cardFields={['assetCode', 'class', 'regNo', 'state']} statusKey="status" dateKey="created" empty={{ title: t('emptyTitle'), text: t('emptyBody') }} />
    </section>
  );
}
