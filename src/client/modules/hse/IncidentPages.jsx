import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { authHeaders } from '../../platform/api/index.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { fmtDate, hse, qs } from './api.js';
import { useFlagOn } from '../../platform/shell/api.js';
import { DocBar, HseDownload, registerCsvPath, ErrorLine, ProjectSite, Status, big, useRecord, useRunner } from './HseParts.jsx';
import './forms.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Incidents (part 19.03): the two-minute report for the phone, the register with the rates, the incident with its investigation, actions, statutory and insurance records and lessons, and the Lessons Learned bulletin.
const SEV_TONE = { LOW: 'APPROVED', MEDIUM: 'IN_REVIEW', HIGH: 'RETURNED', CRITICAL: 'REJECTED' }; const stamp = (s) => (s ? s.replace('T', ' ') : '—'); const nowIn = (h = 0) => new Date(Date.now() + 5.5 * 3600_000 + h * 3_600_000).toISOString().slice(0, 16); const transport = browserTransport(authHeaders);
export function ReportIncidentPage() {
  const t = useT('hse');
  const common = useT('common');
  usePageTitle(t('inc.report'));
  const { error, run, busy } = useRunner();
  const [v, setV] = useState({ projectId: '', siteId: '' });
  const [f, setF] = useState(() => ({
    incidentType: 'INJURY', classification: '', occurredAt: nowIn(0), locationId: '', locationText: '',
    description: '', immediateAction: '', lostDays: 0, name: '', injury: '',
  }));
  const [photo, setPhoto] = useState(null);
  // PACK-32 (ff.hse.pack32): the location of the phone is taken as the form opens; a voice note can go with the report
  const quick = useFlagOn('ff.hse.pack32'); const [geo, setGeo] = useState({ state: 'idle', fix: null }); const [voice, setVoice] = useState(null);
  useEffect(() => { if (!quick || geo.state !== 'idle') return; if (!globalThis.navigator?.geolocation) { setGeo({ state: 'none', fix: null }); return; } setGeo({ state: 'locating', fix: null });
    globalThis.navigator.geolocation.getCurrentPosition((p) => setGeo({ state: 'ok', fix: { lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6, accuracyM: Math.round(p.coords.accuracy ?? 0) } }), () => setGeo({ state: 'none', fix: null }), { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }); }, [quick, geo.state]);
  const oq = useQuery({ queryKey: ['hse', 'incident-options', v.projectId], queryFn: () => hse.get(`/incidents/options${qs({ projectId: v.projectId })}`), placeholderData: (p) => p, retry: false });
  const attempt = useRef(null);
  const summary = useRef(null);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [locked, setLocked] = useState(false);
  useEffect(() => { if (error) summary.current?.focus(); }, [error]);
  if (oq.error?.status === 403) return <NoPermission what={t('inc.report')} permission="hse.incident.create" />;
  if (oq.isPending) return <Skeleton label={t('inc.report')} rows={4} />;
  if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data;
  async function send(event) {
    event.preventDefault();
    if (busy || oq.isPlaceholderData) return;
    if (!attempt.current) {
      const persons = f.name.trim() ? [{ kind: 'OTHER', name: f.name.trim(), role: 'INJURED', injury: f.injury || null }] : [];
      const payload = {
        projectId: Number(v.projectId), siteId: Number(v.siteId), incidentType: f.incidentType,
        classification: f.classification || undefined, occurredAt: f.occurredAt,
        locationId: f.locationId ? Number(f.locationId) : null, locationText: f.locationText || null,
        description: f.description, immediateAction: f.immediateAction || null,
        lostDays: f.classification === 'LTI' ? Number(f.lostDays) : 0, persons,
        ...(quick && geo.fix ? { geo: geo.fix } : {}),
      };
      attempt.current = { payload, key: globalThis.crypto.randomUUID(), record: null, attachments: {} };
    }
    const draft = attempt.current;
    setLocked(true);
    const record = await run(async () => {
      if (!draft.record) {
        try {
          draft.record = await hse.make('/incidents', draft.payload, draft.key);
        } catch (cause) {
          if ([400, 403, 404, 422].includes(cause.status)) {
            attempt.current = null;
            setLocked(false);
          }
          throw cause;
        }
      }
      for (const [kind, file] of [['photos', photo], ['voice', quick && voice]]) {
        if (!file) continue;
        let item = draft.attachments[kind];
        if (!item || item.file !== file) {
          item = { file, key: globalThis.crypto.randomUUID(), uploaded: null, linked: false };
          draft.attachments[kind] = item;
        }
        if (item.linked) continue;
        if (!item.uploaded) {
          setUploadProgress(0);
          item.uploaded = await uploadFile(file, {
            transport, entity: 'hse_incidents', entityId: draft.record.id, onProgress: setUploadProgress,
          });
        }
        await hse.post(`/incidents/${draft.record.id}/${kind}`, { fileId: item.uploaded.id }, item.key);
        item.linked = true;
      }
      return draft.record;
    });
    setUploadProgress(null);
    if (record) navigateTo(`/hse/incidents?id=${record.id}`);
  }
  return (
    <section aria-labelledby="inr-h" data-testid="hse-incident-report"><PageHeader id="inr-h" title={t('inc.report')} subtitle={<><Link to="/hse/incidents">{t('inc.register')}</Link> · {t('inc.reportHint')}</>} />{error && <div ref={summary} tabIndex={-1}><ErrorLine error={error} id="hse-inc-error" />{attempt.current?.record && <p>{t('inc.resumeEvidence', { docNo: attempt.current.record.docNo })}</p>}</div>}
      <form onSubmit={send}>
      {o.projects.length === 0 && <p role="status">{t('inc.noProjects')}</p>}
      <div className="mdm-panel"><fieldset disabled={locked || busy}><div className="form-grid"><ProjectSite o={o} v={v} set={next => { if (next.projectId !== v.projectId) setF({ ...f, locationId: '' }); setV(next); }} error={error} />
        <Field label={t('inc.type')} name="incidentType" error={error}><select value={f.incidentType} onChange={(e) => setF({ ...f, incidentType: e.target.value, classification: '' })} style={big} data-testid="hse-inc-type">{o.types.map((x) => <option key={x.id} value={x.id}>{t(`inct.${x.id}`)}</option>)}</select></Field>
        {f.incidentType === 'INJURY' && <Field label={t('inc.classification')} name="classification" error={error}><select value={f.classification} onChange={(e) => setF({ ...f, classification: e.target.value })} style={big} data-testid="hse-inc-class"><option value="">{t('inc.firstAidDefault')}</option>{['FATALITY', 'LTI', 'MEDICAL_TREATMENT', 'FIRST_AID'].map((c) => <option key={c} value={c}>{t(`incc.${c}`)}</option>)}</select></Field>}
        {(f.classification === 'LTI') && <Field label={t('inc.lostDays')} name="lostDays" error={error}><input type="number" required min="1" max="3650" inputMode="numeric" value={f.lostDays} onChange={(e) => setF({ ...f, lostDays: e.target.value })} style={big} data-testid="hse-inc-lost" /></Field>}
        <Field label={t('inc.when')} name="occurredAt" error={error}><input required type="datetime-local" max={nowIn(0)} value={f.occurredAt} onChange={(e) => setF({ ...f, occurredAt: e.target.value })} style={big} data-testid="hse-inc-when" /></Field>
        <Field label={t('pm.location')} name="locationId" error={error}><select disabled={oq.isPlaceholderData || !v.projectId} value={f.locationId} onChange={(e) => setF({ ...f, locationId: e.target.value })} style={big} data-testid="hse-inc-location"><option value="">—</option>{o.locations.map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select></Field></div>
        <Field label={t('inc.what')} name="description" error={error}><textarea required minLength={5} rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={3000} style={{ width: '100%', fontSize: '1rem' }} data-testid="hse-inc-what" /></Field>
        <div className="form-grid"><Field label={t('inc.person')} name="persons" error={error}><input minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={big} data-testid="hse-inc-person" /></Field><Field label={t('inc.injury')} name="injury" error={error}><input maxLength={200} value={f.injury} onChange={(e) => setF({ ...f, injury: e.target.value })} style={big} /></Field></div>
        <Field label={t('inc.immediate')} name="immediateAction" error={error}><textarea maxLength={2000} rows={2} value={f.immediateAction} onChange={(e) => setF({ ...f, immediateAction: e.target.value })} style={{ width: '100%', fontSize: '1rem' }} data-testid="hse-inc-immediate" /></Field></fieldset>
        <div className="actions-row"><label className="btn" style={big}>{t('perf.photo')}<input type="file" accept="image/*" capture="environment" disabled={busy || attempt.current?.attachments.photos?.linked} onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); e.target.value = ''; }} data-testid="hse-inc-photo" /></label><span className="muted">{photo?.name ?? ''}</span></div>
        {quick && <div className="actions-row"><label className="btn" style={big}>{t('inc.voice')}<input type="file" accept="audio/*" capture="user" disabled={busy || attempt.current?.attachments.voice?.linked} onChange={(e) => { setVoice(e.target.files?.[0] ?? null); e.target.value = ''; }} data-testid="hse-inc-voice" /></label><span className="muted" data-testid="hse-inc-voice-name">{voice ? t('inc.voiceAdded') : ''}</span></div>}
        {quick && <p className="muted" role="status" data-testid="hse-inc-geo" data-state={geo.state}>{geo.state === 'ok' ? t('inc.geo.ok', { m: geo.fix.accuracyM }) : geo.state === 'locating' ? t('inc.geo.locating') : geo.state === 'none' ? t('inc.geo.none') : ''}</p>}</div>
      {busy && uploadProgress !== null && <progress value={uploadProgress} max={1} aria-label={common('working')} />}
      <div className="actions-row"><button type="submit" aria-busy={busy} className="btn btn-primary" style={big} disabled={busy || oq.isPlaceholderData || !v.siteId || f.description.trim().length < 5} data-testid="hse-inc-send">{busy ? common('working') : locked ? common('tryAgain') : t('inc.send')}</button></div></form>
    </section>
  );
}
function Stats() {
  const t = useT('hse'); const q = useQuery({ queryKey: ['hse', 'incident-stats'], queryFn: () => hse.get('/incidents/stats'), retry: false }); if (!q.data) return null; const s = q.data; const f = (n) => (n == null ? '—' : n);
  return <p data-testid="hse-inc-stats">{t('inc.stats', { hours: s.manHours, total: s.total, lti: s.lti, lost: s.lostDays, ltifr: f(s.ltifr), trir: f(s.trir), sr: f(s.severityRate), base: s.rateBase })}</p>;
}
function Incident({ id }) {
  const t = useT('hse'); const { q, guard } = useRecord('/incidents', id, t('inc.title'), 'hse.incident.view'); const { error, run, busy, note } = useRunner(); const [inv, setInv] = useState(null); const [act, setAct] = useState({ actionType: 'CORRECTIVE', action: '', owner: '', dueDate: '' }); const [st, setSt] = useState({ authority: '', form: '', referenceNo: '', reportedOn: '' }); const [ins, setIns] = useState({ claimRef: '', insurer: '' }); const [ls, setLs] = useState({ title: '', summary: '' }); const [cls, setCls] = useState({ classification: '', lostDays: '' }); usePageTitle(t('inc.title')); if (guard) return guard; const x = q.data; const i0 = x.investigation ?? {};
  const form = inv ?? { team: (i0.team ?? []).join(', '), rootCause: i0.rootCause ?? '', contributing: (i0.contributing ?? []).join('\n'), timeline: (i0.timeline ?? []).map((e) => `${e.at} | ${e.event}`).join('\n'), statements: (i0.statements ?? []).map((e) => `${e.by} | ${e.text}`).join('\n') }; const pair = (s, a, b) => s.split('\n').map((l) => l.split('|').map((z) => z.trim())).filter((p) => p[0] && p[1]).map((p) => ({ [a]: p[0], [b]: p[1] }));
  const photo = async (ev) => { const file = ev.target.files?.[0]; ev.target.value = ''; if (!file) return; await run(async () => { const up = await uploadFile(file, { transport, entity: 'hse_incidents', entityId: x.id }); return hse.post(`/incidents/${x.id}/photos`, { fileId: up.id }); }, t('tbt.photoAdded')); };
  return (
    <div data-testid="hse-incident-object" data-state={x.state} data-status={x.status}><PageHeader id="ino-h" title={<>{x.docNo} <StatusBadge status={SEV_TONE[x.severity]} label={t(`incc.${x.classification}`)} /> <StatusBadge status={x.state === 'CLOSED' ? 'APPROVED' : 'IN_REVIEW'} label={t(`incs.${x.state}`)} /></>} meta={<><Link to="/hse/incidents">{t('inc.register')}</Link> · {x.project} · {t(`inct.${x.incidentType}`)} · {stamp(x.occurredAt)} · {x.reportedBy}{x.serious ? ` · ${t('inc.serious')}` : ''}{x.permitsSuspended ? ` · ${t('inc.permitsSuspended', { n: x.permitsSuspended })}` : ''}</>} />
      <p>{x.description}</p>{x.immediateAction && <p>{t('inc.immediate')}: {x.immediateAction}</p>}<ul>{x.persons.map((p, i) => <li key={i}>{p.name} · {t(`incr.${p.role}`)}{p.injury ? ` · ${p.injury}` : ''}</li>)}</ul>
      <p data-testid="hse-inc-lost-view">{t('inc.lostDays')}: {x.lostDays}{x.returnToWorkOn ? ` · ${t('inc.returnOn')} ${fmtDate(x.returnToWorkOn)}` : ''} · {t('inc.photos', { n: x.photoCount })}</p>
      <ErrorLine error={error} id="hse-inc-error" />{note && <p className="mdm-banner" role="status" data-testid="hse-inc-note">{note}</p>}
      {x.can.photo && <div className="actions-row no-print"><label className="btn" style={{ minHeight: 'var(--erp-target-min)' }}>{t('tbt.addPhoto')}<input type="file" accept="image/*" capture="environment" hidden onChange={photo} data-testid="hse-inc-add-photo" /></label></div>}
      {x.can.edit && <div className="mdm-panel no-print" data-testid="hse-inc-classify"><h2>{t('inc.classify')}</h2><div className="form-grid"><Field label={t('inc.classification')} name="classification" error={error}><select value={cls.classification} onChange={(e) => setCls({ ...cls, classification: e.target.value })} style={big} data-testid="hse-inc-reclass"><option value="">—</option>{['FATALITY', 'LTI', 'MEDICAL_TREATMENT', 'FIRST_AID', 'NEAR_MISS', 'DANGEROUS_OCCURRENCE', 'PROPERTY_DAMAGE', 'ENVIRONMENTAL'].map((c) => <option key={c} value={c}>{t(`incc.${c}`)}</option>)}</select></Field><Field label={t('inc.lostDays')} name="lostDays" error={error}><input type="number" min="0" value={cls.lostDays} onChange={(e) => setCls({ ...cls, lostDays: e.target.value })} style={big} data-testid="hse-inc-reclass-lost" /></Field>
        <button type="button" className="btn" style={big} disabled={busy || (!cls.classification && cls.lostDays === '')} onClick={() => run(() => hse.edit('/incidents', x.id, { ...(cls.classification ? { classification: cls.classification } : {}), ...(cls.lostDays !== '' ? { lostDays: Number(cls.lostDays) } : {}), rowVersion: x.version }), t('saved'))} data-testid="hse-inc-reclass-go">{t('save')}</button></div></div>}
      {(x.can.investigate || i0.rootCause) && (
        <div className="mdm-panel" data-testid="hse-inc-investigation"><h2>{t('inc.investigation')}</h2>
          {x.can.investigate ? (<><Field label={t('inc.team')} name="team" error={error}><input value={form.team} onChange={(e) => setInv({ ...form, team: e.target.value })} style={big} data-testid="hse-inv-team" /></Field><Field label={t('inc.rootCause')} name="rootCause" error={error}><textarea rows={2} value={form.rootCause} onChange={(e) => setInv({ ...form, rootCause: e.target.value })} style={{ width: '100%' }} data-testid="hse-inv-root" /></Field><Field label={t('inc.contributing')} name="contributing" error={error}><textarea rows={2} value={form.contributing} onChange={(e) => setInv({ ...form, contributing: e.target.value })} style={{ width: '100%' }} /></Field><Field label={t('inc.timeline')} name="timeline" error={error}><textarea rows={3} value={form.timeline} onChange={(e) => setInv({ ...form, timeline: e.target.value })} style={{ width: '100%' }} /></Field><Field label={t('inc.statements')} name="statements" error={error}><textarea rows={3} value={form.statements} onChange={(e) => setInv({ ...form, statements: e.target.value })} style={{ width: '100%' }} /></Field>
            <button type="button" className="btn btn-primary" style={big} disabled={busy || form.rootCause.trim().length < 5} onClick={() => run(() => hse.post(`/incidents/${x.id}/investigation`, { team: form.team.split(',').map((s) => s.trim()).filter(Boolean), rootCause: form.rootCause, contributing: form.contributing.split('\n').map((s) => s.trim()).filter(Boolean), timeline: pair(form.timeline, 'at', 'event'), statements: pair(form.statements, 'by', 'text') }), t('inc.investigationSaved'))} data-testid="hse-inv-save">{t('save')}</button></>) : <p>{i0.rootCause}</p>}</div>)}
      <div className="mdm-panel" data-testid="hse-inc-actions"><h2>{t('inc.actions')}</h2>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>{t('inc.action')}</th><th>{t('inc.owner')}</th><th>{t('inc.due')}</th><th>{t('inc.status')}</th><th /></tr></thead><tbody>{x.actions.map((a) => <tr key={a.id} data-testid="hse-inc-action-row"><td>{t(`inca.${a.type}`)}: {a.action}</td><td>{a.owner}</td><td>{fmtDate(a.dueDate)} {a.overdue && <StatusBadge status="REJECTED" label={t('inc.overdue')} />}</td><td>{t(`inca.${a.status}`)}</td><td>{a.canComplete && <button type="button" className="btn" style={{ minHeight: 'var(--erp-target-min)' }} disabled={busy} onClick={() => run(() => hse.post(`/incidents/${x.id}/actions/${a.id}/done`, {}), t('inc.actionDone'))} data-testid="hse-inc-action-done">{t('inc.markDone')}</button>}</td></tr>)}</tbody></table></div>
        {x.can.investigate && <div className="form-grid no-print"><Field label={t('inc.action')} name="action" error={error}><input value={act.action} onChange={(e) => setAct({ ...act, action: e.target.value })} style={big} data-testid="hse-act-text" /></Field><Field label={t('inc.actionType')} name="actionType" error={error}><select value={act.actionType} onChange={(e) => setAct({ ...act, actionType: e.target.value })} style={big}><option value="CORRECTIVE">{t('inca.CORRECTIVE')}</option><option value="PREVENTIVE">{t('inca.PREVENTIVE')}</option></select></Field><Field label={t('inc.owner')} name="owner" error={error}><input value={act.owner} onChange={(e) => setAct({ ...act, owner: e.target.value })} style={big} data-testid="hse-act-owner" /></Field><Field label={t('inc.due')} name="dueDate" error={error}><input type="date" value={act.dueDate} onChange={(e) => setAct({ ...act, dueDate: e.target.value })} style={big} data-testid="hse-act-due" /></Field>
          <button type="button" className="btn" style={big} disabled={busy || act.action.length < 5 || !act.owner || !act.dueDate} onClick={async () => { if (await run(() => hse.post(`/incidents/${x.id}/actions`, act), t('inc.actionAdded'))) setAct({ ...act, action: '' }); }} data-testid="hse-act-add">{t('inc.addAction')}</button></div>}</div>
      <div className="mdm-panel" data-testid="hse-inc-statutory"><h2>{t('inc.statutory')}</h2><ul>{x.statutory.map((s, i) => <li key={i}>{s.authority} · {s.form} · {s.referenceNo ?? '—'} · {fmtDate(s.reportedOn)}</li>)}{x.insurance.map((s, i) => <li key={`i${i}`}>{t('inc.claim')} {s.claimRef} · {s.insurer}</li>)}</ul>
        {x.can.record && <div className="form-grid no-print"><Field label={t('inc.authority')} name="authority" error={error}><input value={st.authority} onChange={(e) => setSt({ ...st, authority: e.target.value })} style={big} data-testid="hse-st-authority" /></Field><Field label={t('inc.form')} name="form" error={error}><input value={st.form} onChange={(e) => setSt({ ...st, form: e.target.value })} style={big} data-testid="hse-st-form" /></Field><Field label={t('inc.refNo')} name="referenceNo" error={error}><input value={st.referenceNo} onChange={(e) => setSt({ ...st, referenceNo: e.target.value })} style={big} /></Field><Field label={t('inc.reportedOn')} name="reportedOn" error={error}><input type="date" value={st.reportedOn} onChange={(e) => setSt({ ...st, reportedOn: e.target.value })} style={big} data-testid="hse-st-date" /></Field>
          <button type="button" className="btn" style={big} disabled={busy || !st.authority || !st.form || !st.reportedOn} onClick={() => run(() => hse.post(`/incidents/${x.id}/statutory`, { ...st, referenceNo: st.referenceNo || null }), t('inc.statutorySaved'))} data-testid="hse-st-add">{t('inc.addStatutory')}</button>
          <Field label={t('inc.claim')} name="claimRef" error={error}><input value={ins.claimRef} onChange={(e) => setIns({ ...ins, claimRef: e.target.value })} style={big} /></Field><Field label={t('inc.insurer')} name="insurer" error={error}><input value={ins.insurer} onChange={(e) => setIns({ ...ins, insurer: e.target.value })} style={big} /></Field><button type="button" className="btn" style={big} disabled={busy || !ins.claimRef || ins.insurer.length < 2} onClick={() => run(() => hse.post(`/incidents/${x.id}/insurance`, ins), t('inc.statutorySaved'))}>{t('inc.linkClaim')}</button></div>}</div>
      {x.lessons ? <div className="mdm-panel" data-testid="hse-inc-lesson"><h2>{t('inc.lesson')}</h2><p><b>{x.lessons.title}</b></p><p>{x.lessons.text}</p></div> : x.can.publish && (
        <div className="mdm-panel no-print" data-testid="hse-inc-lesson-form"><h2>{t('inc.lesson')}</h2><Field label={t('lib.titleField')} name="title" error={error}><input value={ls.title} onChange={(e) => setLs({ ...ls, title: e.target.value })} style={big} data-testid="hse-ls-title" /></Field><Field label={t('inc.lessonText')} name="summary" error={error}><textarea rows={3} value={ls.summary} onChange={(e) => setLs({ ...ls, summary: e.target.value })} style={{ width: '100%' }} data-testid="hse-ls-text" /></Field><button type="button" className="btn btn-primary" style={big} disabled={busy || ls.title.length < 3 || ls.summary.length < 10} onClick={() => run(() => hse.post(`/incidents/${x.id}/lessons`, ls), t('inc.lessonShared'))} data-testid="hse-ls-share">{t('inc.share')}</button></div>)}
      <DocBar kind="/incidents" x={x} printAction={<HseDownload label={t('print')} getPath={() => `/incidents/${x.id}/print`} filename={`${x.docNo}.pdf`} testId="hse-print" />} />
    </div>
  );
}
export function IncidentsPage() {
  const t = useT('hse'); usePageTitle(t('inc.register')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section aria-labelledby="ino-h"><Incident id={id} /></section>;
  return (
    <section aria-labelledby="inl2-h" data-testid="hse-incidents"><PageHeader id="inl2-h" title={t('inc.register')} subtitle={t('inc.intro')} /><Stats />
      <div className="actions-row no-print">
        {session.data?.permissions.includes('hse.incident.create') && <Link className="btn" to="/hse/incident-report" data-testid="hse-incident-new">{t('inc.report')}</Link>}
        {session.data?.permissions.includes('hse.lesson.view') && <Link className="btn" to="/hse/lessons">{t('les.title')}</Link>}
        {session.data?.permissions.includes('hse.incident.export') && <HseDownload label={t('export')} getPath={() => registerCsvPath('/incidents/export')} filename="incidents.csv" testId="hse-incident-export" />}
      </div>
      <ListReport address listCode="hse.incidents" endpoint="/hse/incidents" title={t('inc.register')} session={session.data}
        csvExportEndpoint="/hse/incidents/export" exportEndpoint="/ui/lists/hse.incidents/export" exportPermission="hse.incident.export"
        rowHref={r => `/hse/incidents?id=${r.id}`} onOpen={r => navigateTo(`/hse/incidents?id=${r.id}`)}
        cardFields={['docNo', 'classification', 'severity', 'occurredAt', 'state', 'status']} statusKey="status" empty={{ title: t('inc.emptyTitle'), text: t('inc.emptyBody') }} />
    </section>
  );
}
export function LessonsPage() {
  const t = useT('hse');
  const common = useT('common');
  usePageTitle(t('les.title'));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const q = useQuery({ queryKey: ['hse', 'lessons'], queryFn: () => hse.get('/lessons'), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('les.title')} permission="hse.lesson.view" />;
  if (q.isPending) return <Skeleton label={t('les.title')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const invalid = from && to && from > to;
  const lessons = invalid ? [] : q.data.filter((lesson) => {
    const date = lesson.sharedAt.slice(0, 10);
    return (!from || date >= from) && (!to || date <= to);
  });
  return (
    <section aria-labelledby="les-h" data-testid="hse-lessons" style={{ overflowWrap: 'anywhere' }}>
      <PageHeader id="les-h" title={t('les.title')} subtitle={t('les.intro')} />
      {q.data.length > 0 && <>
        <p>{t('les.scope')}</p>
        <div className="form-grid">
          <Field label={t('les.from')} name="lessonFrom"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={big} /></Field>
          <Field label={t('les.to')} name="lessonTo"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={big} /></Field>
          <div className="actions-row"><button type="button" className="btn" style={big} disabled={!from && !to} onClick={() => { setFrom(''); setTo(''); }}>{common('clear')}</button></div>
        </div>
        {invalid ? <p role="alert" className="field-error">{t('les.dateOrder')}</p> : <p role="status" data-testid="hse-les-count">{t('les.count', { shown: lessons.length, total: q.data.length })}</p>}
      </>}
      {q.data.length === 0 && <div className="empty-state" data-testid="hse-les-empty"><h2>{t('les.emptyTitle')}</h2><p>{t('les.emptyBody')}</p></div>}
      {!invalid && q.data.length > 0 && lessons.length === 0 && <p>{t('les.noMatches')}</p>}
      {lessons.length > 0 && <ul style={{ listStyle: 'none', padding: 0 }}>{lessons.map((l) => <li key={l.id} className="mdm-panel" data-testid="hse-les-card">
        <h2>{l.title}</h2><p>{l.summary}</p><small>{l.typeLabel} · {l.classLabel} · {l.project} · {t('les.sharedOn')} <time dateTime={l.sharedAt}>{fmtDate(l.sharedAt.slice(0, 10))}</time></small>
      </li>)}</ul>}
    </section>
  );
}
void Status;
