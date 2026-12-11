import './forms.css';
import './register.css';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { api, authHeaders } from '../../platform/api/index.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { fmtDate, hse, qs } from './api.js';
import { HseDownload, registerCsvPath, DocBar, ErrorLine, ProjectSite, Status, big, useRecord, useRunner } from './HseParts.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Part 19.04: the safety observation card (phone), the observations register and object (action, verification, penalty), PPE issue by QR (phone) and the register by person, the safety equipment register, inspection schedules and the contractor scorecard.
const SEV_TONE = { LOW: 'APPROVED', MEDIUM: 'IN_REVIEW', HIGH: 'RETURNED', CRITICAL: 'REJECTED' }; const transport = browserTransport(authHeaders); const stamp = (s) => (s ? s.replace('T', ' ') : '—'); const nowIn = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export function ObservationCardPage() {
  const t = useT('hse');
  const common = useT('common');
  usePageTitle(t('ob.card'));
  const { error, run, busy } = useRunner();
  const [v, setV] = useState({ projectId: '', siteId: '' });
  const [f, setF] = useState({ obsType: 'UNSAFE_CONDITION', severity: 'MEDIUM', locationId: '', description: '', responsibleType: 'OWN_CREW', responsibleId: '', immediateAction: '' });
  const [photo, setPhoto] = useState(null);
  const [created, setCreated] = useState(null);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const attempt = useRef(null);
  const errorSummary = useRef(null);
  useEffect(() => { if (error) errorSummary.current?.focus(); }, [error]);
  const oq = useQuery({ queryKey: ['hse', 'obs-options', v.projectId], queryFn: () => hse.get(`/observations/options${qs({ projectId: v.projectId })}`), placeholderData: (p) => p, retry: false });
  if (oq.error?.status === 403) return <NoPermission what={t('ob.card')} permission="hse.observation.create" />;
  if (oq.isPending) return <Skeleton label={t('ob.card')} rows={4} />;
  if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data;
  const ready = v.siteId && f.description.trim().length >= 5 && (f.responsibleType === 'OWN_CREW' || f.responsibleId);
  const objectPath = (id) => `/hse/observations?id=${id}`;

  async function send() {
    const record = await run(async () => {
      attempt.current ??= { key: globalThis.crypto.randomUUID() };
      const submission = attempt.current;
      if (!submission.record) {
        setAwaitingConfirmation(true);
        try {
          const { data } = await api.post('/hse/observations', {
            projectId: Number(v.projectId), siteId: Number(v.siteId), obsType: f.obsType, severity: f.severity,
            locationId: f.locationId ? Number(f.locationId) : null, description: f.description,
            responsibleType: f.responsibleType, responsibleId: f.responsibleId ? Number(f.responsibleId) : null,
            immediateAction: f.immediateAction || null,
          }, { headers: { 'idempotency-key': submission.key } });
          submission.record = data;
          setCreated(data);
          setAwaitingConfirmation(false);
        } catch (failure) {
          const validationFailed = [400, 422].includes(failure.status) && failure.code !== 'IDEMPOTENCY_KEY_REUSED';
          const rejected = failure.status >= 400 && failure.status < 500 && failure.code !== 'REQUEST_IN_PROGRESS';
          if (validationFailed || (rejected && !submission.uncertain)) {
            attempt.current = null;
            setAwaitingConfirmation(false);
          } else {
            submission.uncertain = true;
          }
          throw failure;
        }
      }
      if (photo) {
        submission.file ??= await uploadFile(photo, { transport, entity: 'hse_observations', entityId: submission.record.id });
        await api.post(`/hse/observations/${submission.record.id}/photos`, { fileId: submission.file.id }, { headers: { 'idempotency-key': submission.key } });
      }
      return submission.record;
    });
    if (record) navigateTo(objectPath(record.id));
  }
  return (
    <section aria-labelledby="obc-h" data-testid="hse-obs-card"><PageHeader id="obc-h" title={t('ob.card')} subtitle={<><Link to="/hse/observations">{t('ob.title')}</Link> · {t('ob.cardHint')}</>} />{error && <div ref={errorSummary} tabIndex={-1} data-testid="hse-ob-error-summary"><ErrorLine error={error} id="hse-ob-error" /></div>}
      <fieldset className="mdm-panel" style={{ minInlineSize: 0 }} disabled={busy || awaitingConfirmation || Boolean(created)}>
        <div className="form-grid"><ProjectSite o={o} v={v} set={(next) => {
          if (v.projectId !== next.projectId) setF({ ...f, locationId: '' });
          setV(next);
        }} error={error} />
        <Field label={t('ob.type')} name="obsType" error={error}><select value={f.obsType} onChange={(e) => setF({ ...f, obsType: e.target.value })} style={big} data-testid="hse-ob-type">{['UNSAFE_ACT', 'UNSAFE_CONDITION', 'POSITIVE'].map((x) => <option key={x} value={x}>{t(`obt.${x}`)}</option>)}</select></Field>
        {f.obsType !== 'POSITIVE' && <Field label={t('ob.severity')} name="severity" error={error}><select value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })} style={big} data-testid="hse-ob-severity">{['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((x) => <option key={x} value={x}>{t(`obs.${x}`)}{o.sla?.[x] ? ` (${o.sla[x]} h)` : ''}</option>)}</select></Field>}
        <Field label={t('pm.location')} name="locationId" error={error}><select disabled={oq.isPlaceholderData || !v.projectId} value={f.locationId} onChange={(e) => setF({ ...f, locationId: e.target.value })} style={big}><option value="">—</option>{o.locations.map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select></Field>
        <Field label={t('ob.responsible')} name="responsibleType" error={error}><select value={f.responsibleType} onChange={(e) => setF({ ...f, responsibleType: e.target.value, responsibleId: '' })} style={big} data-testid="hse-ob-resp"><option value="OWN_CREW">{t('ob.OWN_CREW')}</option><option value="SUBCONTRACTOR">{t('ob.SUBCONTRACTOR')}</option><option value="SUPPLIER">{t('ob.SUPPLIER')}</option></select></Field>
        {f.responsibleType !== 'OWN_CREW' && <Field label={t('ob.party')} name="responsibleId" error={error}><select value={f.responsibleId} onChange={(e) => setF({ ...f, responsibleId: e.target.value })} style={big} data-testid="hse-ob-party"><option value="">—</option>{o.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}</div>
        <Field label={t('ob.what')} name="description" error={error}><textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={2000} style={{ width: '100%', fontSize: '1rem' }} data-testid="hse-ob-what" /></Field>
        <Field label={t('inc.immediate')} name="immediateAction" error={error}><input maxLength={1000} value={f.immediateAction} onChange={(e) => setF({ ...f, immediateAction: e.target.value })} style={big} /></Field>
        <Field label={t('perf.photo')} name="observationPhoto">
          <input type="file" accept="image/*" capture="environment" style={{ ...big, maxInlineSize: '100%' }} onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} data-testid="hse-ob-photo" />
        </Field>
      </fieldset>
      {error && !busy && awaitingConfirmation && <p role="status">{t('ob.retrySend')}</p>}
      {error && !busy && created && <p role="status">{t('ob.photoPending')} <Link to={objectPath(created.id)}>{created.docNo}</Link></p>}
      <div className="actions-row"><button type="button" className="btn btn-primary" style={big} aria-busy={busy} disabled={busy || !ready || oq.isPlaceholderData} onClick={send} data-testid="hse-ob-send">
        {busy ? common('working') : error && (created || awaitingConfirmation) ? common('tryAgain') : t('ob.send')}
      </button></div>
    </section>
  );
}
function Observation({ id }) {
  const t = useT('hse'); const { q, guard } = useRecord('/observations', id, t('ob.title'), 'hse.observation.view'); const { error, run, busy, note } = useRunner(); const [act, setAct] = useState(''); const [pen, setPen] = useState({ amount: '', reason: '' }); usePageTitle(t('ob.title')); if (guard) return guard; const x = q.data;
  const photo = async (ev) => { const file = ev.target.files?.[0]; ev.target.value = ''; if (!file) return; await run(async () => { const up = await uploadFile(file, { transport, entity: 'hse_observations', entityId: x.id }); return hse.post(`/observations/${x.id}/photos`, { fileId: up.id }); }, t('tbt.photoAdded')); };
  return (
    <div data-testid="hse-obs-object" data-state={x.state} data-status={x.status}><PageHeader id="obo-h" title={<>{x.docNo} <StatusBadge status={SEV_TONE[x.severity]} label={t(`obs.${x.severity}`)} /> <StatusBadge status={x.state === 'CLOSED' ? 'APPROVED' : x.overdue ? 'REJECTED' : 'IN_REVIEW'} label={t(`obst.${x.state}`)} />{x.escalationLevel > 0 && <> <StatusBadge status="REJECTED" label={t('ob.escalated', { n: x.escalationLevel })} /></>}</>} meta={<><Link to="/hse/observations">{t('ob.title')}</Link> · {x.project} · {t(`obt.${x.obsType}`)} · {x.responsible ?? t(`ob.${x.responsibleType}`)} · {t('ob.due')}: {stamp(x.dueAt)}{x.overdue ? ` · ${t('inc.overdue')}` : ''} · {x.observedBy}</>} />
      <p>{x.description}</p>{x.actionNote && <p data-testid="hse-ob-actionnote">{t('ob.actionDone')}: {x.actionNote} ({x.actionDoneBy}, {fmtDate(x.actionDoneOn)})</p>}{x.penalty && <p data-testid="hse-ob-penalty">{t('ob.penalty')}: ₹ {x.penalty.amount} · {x.penalty.reason}</p>}
      <ErrorLine error={error} id="hse-ob-error" />{note && <p className="mdm-banner" role="status" data-testid="hse-ob-note">{note}</p>}
      <div className="actions-row no-print">{x.can.photo && <label className="btn" style={{ minHeight: 'var(--erp-target-min)' }}>{t('tbt.addPhoto')}<input type="file" accept="image/*" capture="environment" hidden onChange={photo} data-testid="hse-ob-add-photo" /></label>}
        {x.can.close && <button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy} onClick={() => run(() => hse.act('/observations', x.id, 'close', {}), t('ob.closed'))} data-testid="hse-ob-close">{t('ob.verify')}</button>}
        {x.can.reopen && <button type="button" className="btn" disabled={busy} onClick={() => { const r = globalThis.prompt(t('why')); if (r) run(() => hse.act('/observations', x.id, 'reopen', { reason: r }), t('ob.reopened')); }}>{t('ob.reopen')}</button>}
        {x.can.cancel && x.state !== 'CLOSED' && <button type="button" className="btn" disabled={busy} onClick={() => { const r = globalThis.prompt(t('why')); if (r) run(() => hse.act('/observations', x.id, 'cancel', { reason: r }), t('cancelled')); }} data-testid="hse-ob-cancel-obs">{t('cancel')}</button>}</div>
      {x.can.act && <div className="mdm-panel no-print" data-testid="hse-ob-act"><h2>{t('ob.reportAction')}</h2><Field label={t('ob.actionTaken')} name="note" error={error}><textarea rows={2} value={act} onChange={(e) => setAct(e.target.value)} style={{ width: '100%' }} data-testid="hse-ob-act-note" /></Field><button type="button" className="btn btn-primary" style={big} disabled={busy || act.trim().length < 3} onClick={() => run(() => hse.act('/observations', x.id, 'act', { note: act }), t('ob.actionSaved'))} data-testid="hse-ob-act-go">{t('ob.actionDone')}</button></div>}
      {x.can.penalty && (
        <div className="mdm-panel no-print" data-testid="hse-ob-penalty-form"><h2>{t('ob.penalty')}</h2><div className="form-grid"><Field label={t('ob.amount')} name="amount" error={error}><input type="number" min="1" inputMode="decimal" value={pen.amount} onChange={(e) => setPen({ ...pen, amount: e.target.value })} style={big} data-testid="hse-pen-amount" /></Field><Field label={t('pm.reason')} name="reason" error={error}><input value={pen.reason} onChange={(e) => setPen({ ...pen, reason: e.target.value })} style={big} data-testid="hse-pen-reason" /></Field><button type="button" className="btn" style={big} disabled={busy || !pen.amount || pen.reason.length < 5} onClick={() => run(() => hse.post(`/observations/${x.id}/penalty`, { amount: Number(pen.amount), reason: pen.reason }), t('ob.penaltySaved'))} data-testid="hse-pen-save">{t('ob.proposePenalty')}</button></div></div>)}
      <DocBar kind="/observations" x={x} printAction={<HseDownload label={t('print')} getPath={() => `/observations/${x.id}/print`} filename={`${x.docNo}.pdf`} testId="hse-print" />} />
    </div>
  );
}
export function ObservationsPage() {
  const t = useT('hse'); usePageTitle(t('ob.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section aria-labelledby="obo-h"><Observation id={id} /></section>;
  return (
    <section className="observation-register" aria-labelledby="obl-h" data-testid="hse-observations"><PageHeader id="obl-h" title={t('ob.title')} subtitle={t('ob.intro')} />
      <div className="actions-row no-print">
        {session.data?.permissions.includes('hse.observation.create') && <Link to="/hse/observation" data-testid="hse-ob-new">{t('ob.card')}</Link>}
        {session.data?.permissions.includes('hse.observation.export') && <HseDownload label={t('export')} getPath={() => registerCsvPath('/observations/export')} filename="observations.csv" testId="ob-export" />}
      </div>
      <ListReport address exportPermission="hse.observation.export" csvExportEndpoint="/hse/observations/export" exportEndpoint="/ui/lists/hse.observations/export" listCode="hse.observations" endpoint="/hse/observations" title={t('ob.title')} session={session.data} rowHref={(r) => `/hse/observations?id=${r.id}`} onOpen={(r) => navigateTo(`/hse/observations?id=${r.id}`)} cardFields={['docNo', 'type', 'severity', 'state']} statusKey="status" empty={{ title: t('ob.emptyTitle'), text: t('ob.emptyBody') }} />
    </section>
  );
}
export function PpeIssuePage() {
  const t = useT('hse');
  const common = useT('common');
  usePageTitle(t('ppe.title'));
  const { error, run, busy } = useRunner();
  const [siteId, setSiteId] = useState('');
  const [itemId, setItemId] = useState('');
  const [badge, setBadge] = useState('');
  const [done, setDone] = useState([]);
  const [lastIssue, setLastIssue] = useState(null);
  const [retryKey, setRetryKey] = useState(null);
  const submitting = useRef(false);
  const summary = useRef(null);
  useEffect(() => { if (error) summary.current?.focus(); }, [error]);
  const oq = useQuery({ queryKey: ['hse', 'ppe-options'], queryFn: () => hse.get('/ppe/options'), retry: false });
  const holdings = useQuery({
    queryKey: ['hse', 'ppe-issue-holdings', lastIssue?.id],
    queryFn: () => hse.get('/ppe/person' + qs({ badge: lastIssue.badge })),
    enabled: Boolean(lastIssue), retry: false,
  });
  if (oq.error?.status === 403) return <NoPermission what={t('ppe.title')} permission="hse.ppe.give" />;
  if (oq.isPending) return <Skeleton label={t('ppe.title')} rows={3} />;
  if (!oq.data) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data;
  const ready = siteId && itemId && badge.trim().length >= 3;
  async function issue(event) {
    event.preventDefault();
    if (!ready || submitting.current) return;
    submitting.current = true;
    const key = retryKey ?? globalThis.crypto.randomUUID();
    try {
      const record = await run(async () => {
        try {
          return await hse.post('/ppe', { siteId: Number(siteId), ppeItemId: Number(itemId), badge: badge.trim() }, key);
        } catch (failure) {
          const validationFailed = failure.status === 400 || failure.status === 422;
          const uncertain = !failure.status || failure.status >= 500 || failure.status === 408 || failure.code === 'REQUEST_IN_PROGRESS';
          setRetryKey(uncertain || (retryKey && !validationFailed) ? key : null);
          throw failure;
        }
      });
      if (record) {
        setDone(previous => [record, ...previous]);
        setLastIssue({ id: record.id, badge: badge.trim() });
        setRetryKey(null);
        setBadge('');
      }
    } finally {
      submitting.current = false;
    }
  }
  const holds = holdings.data;
  return (
    <section aria-labelledby="ppe-h" data-testid="hse-ppe-issue"><PageHeader id="ppe-h" title={t('ppe.title')} subtitle={<><Link to="/hse/ppe-register">{t('ppe.register')}</Link> · {t('ppe.hint')}</>} />
      {error && <div ref={summary} tabIndex={-1}><ErrorLine error={error} id="hse-ppe-error" />{retryKey && <p>{t('ppe.retryIssue')}</p>}</div>}
      <form className="mdm-panel" onSubmit={issue}>
        <fieldset className="form-grid" aria-label={t('ppe.title')} disabled={busy || Boolean(retryKey)}>
          <Field label={t('site')} name="siteId" error={error}><select required value={siteId} onChange={e => setSiteId(e.target.value)} style={big} data-testid="hse-ppe-site"><option value="">—</option>{o.sites.map(s => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select></Field>
          <Field label={t('ppe.item')} name="ppeItemId" error={error}><select required value={itemId} onChange={e => setItemId(e.target.value)} style={big} data-testid="hse-ppe-item"><option value="">—</option>{o.items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
          <Field label={t('ind.badge')} name="badge" error={error}><input required maxLength={80} value={badge} onChange={e => setBadge(e.target.value)} placeholder={t('safetyPages.lab')} autoComplete="off" style={big} data-testid="hse-ppe-badge" /></Field>
        </fieldset>
        {!o.sites.length && <p role="status">{t('ppe.noSites')}</p>}
        {!o.items.length && <p role="status">{t('ppe.noItems')}</p>}
        <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} aria-busy={busy} disabled={busy || !ready} data-testid="hse-ppe-go">{busy ? common('working') : retryKey ? common('tryAgain') : t('ppe.issue')}</button></div>
      </form>
      {done.length > 0 && <div className="table-scroll"><table className="data-table" data-testid="hse-ppe-done"><caption>{t('ppe.issuedNow')}</caption><tbody>{done.map((d) => <tr key={d.id} data-testid="hse-ppe-done-row"><td>{d.docNo}</td><td>{d.personName} ({d.personCode})</td><td>{d.item}</td><td>{d.replacesId ? t('ppe.replacement') : ''}</td><td>{d.replaceDue ? `${t('ppe.replaceBy')} ${fmtDate(d.replaceDue)}` : ''}</td></tr>)}</tbody></table></div>}
      {lastIssue && holdings.isFetching && <p role="status">{common('working')}</p>}
      {holdings.isError && <ErrorState title={t('ppe.holdingsFailed')} error={holdings.error} onRetry={holdings.refetch} />}
      {holds && <p role="status" data-testid="hse-ppe-holds">{t('ppe.holds', { name: holds.person.name, n: holds.issued.length, od: holds.overdue })}</p>}
    </section>
  );
}
export function PpeRegisterPage() {
  const t = useT('hse');
  const common = useT('common');
  usePageTitle(t('ppe.register'));
  const session = useSession();
  const { run, busy, error, note } = useRunner();
  const feedback = useRef(null);
  useEffect(() => { if (error || note) feedback.current?.focus(); }, [error, note]);
  const attempts = useRef(new Map());
  const submitting = useRef(false);
  const can = permission => session.data?.permissions.includes(permission);

  async function returnIssue(row) {
    if (submitting.current) return;
    submitting.current = true;
    const key = attempts.current.get(row.id) ?? globalThis.crypto.randomUUID();
    attempts.current.set(row.id, key);
    try {
      const result = await run(() => hse.post(`/ppe/${row.id}/return`, { condition: 'GOOD' }, key), t('ppe.returned'));
      if (result) attempts.current.delete(row.id);
    } finally {
      submitting.current = false;
    }
  }
  const actions = row => row.can?.return ? [{
    label: t('ppe.return'), disabled: busy, onSelect: () => returnIssue(row),
  }] : [];
  return (
    <section className="ppe-register" aria-labelledby="ppr-h" data-testid="hse-ppe-register">
      <PageHeader id="ppr-h" title={t('ppe.register')} subtitle={<>{t('ppe.registerIntro')} {can('hse.ppe.give') && <Link to="/hse/ppe-issue">{t('ppe.title')}</Link>}</>} />
      {(error || note) && <div tabIndex={-1} ref={feedback}>
        <ErrorLine error={error} id="hse-ppr-error" />
        {note && <p className="mdm-banner" role="status" data-testid="hse-ppr-note">{note}</p>}
      </div>}
      {busy && <p role="status">{common('working')}</p>}
      <ListReport address clampPage listCode="hse.ppe_issues" endpoint="/hse/ppe"
        exportEndpoint="/ui/lists/hse.ppe_issues/export" exportPermission="hse.ppe.export"
        title={t('ppe.register')} session={session.data} cardFields={['person', 'docNo', 'item', 'replaceDue', 'state']}
        statusKey="state" dateKey="replaceDue" rowActions={can('hse.ppe.return') ? actions : undefined}
        empty={{ title: t('ppe.emptyTitle'), text: can('hse.ppe.give') ? t('ppe.emptyBody') : t('ppe.registerIntro') }} />
    </section>
  );
}
const emptyEquipment = { equipType: 'FIRE_EXTINGUISHER', tag: '', locationText: '', capacity: '', expiryDate: '' };

function RegisterEquipment() {
  const t = useT('hse');
  const common = useT('common');
  const { error, run, busy, note } = useRunner();
  const [v, setV] = useState({ projectId: '', siteId: '' });
  const [f, setF] = useState(emptyEquipment);
  const attempt = useRef(null);
  const oq = useQuery({ queryKey: ['hse', 'eq-options', v.projectId], queryFn: () => hse.get(`/equipment/options${qs({ projectId: v.projectId })}`), placeholderData: p => p, retry: false });
  async function save(event) {
    event.preventDefault();
    if (busy || !oq.isSuccess || oq.isPlaceholderData || !v.siteId || !f.tag.trim()) return;
    const payload = {
      projectId: Number(v.projectId), siteId: Number(v.siteId), equipType: f.equipType, tag: f.tag.trim(),
      locationText: f.locationText || null, capacity: f.capacity || null, expiryDate: f.expiryDate || null,
    };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: globalThis.crypto.randomUUID() };
    if (await run(() => hse.make('/equipment', payload, attempt.current.key), t('eq.saved'))) {
      setF(emptyEquipment);
      attempt.current = null;
    }
  }
  return <details className="mdm-panel no-print" data-testid="hse-eq-form"><summary>{t('eq.new')}</summary>
    {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
    {oq.isPending && <Skeleton label={t('eq.new')} rows={1} />}
    <ErrorLine error={error} id="hse-eq-error" />
    {note && <p className="mdm-banner" role="status" data-testid="hse-eq-note">{note}</p>}
    <form onSubmit={save}><fieldset disabled={busy}>
        <div className="form-grid"><ProjectSite o={oq.data} v={v} set={setV} error={error} />
          <Field label={t('eq.type')} name="equipType" error={error}><select value={f.equipType} onChange={(e) => setF({ ...f, equipType: e.target.value })} style={big}>{(oq.data?.types ?? []).map((x) => <option key={x.id} value={x.id}>{t(`eqt.${x.id}`)}</option>)}</select></Field>
          <Field label={t('eq.tag')} name="tag" error={error}><input required maxLength={60} value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })} style={big} data-testid="hse-eq-tag" /></Field><Field label={t('eq.where')} name="locationText" error={error}><input maxLength={200} value={f.locationText} onChange={(e) => setF({ ...f, locationText: e.target.value })} style={big} /></Field>
          <Field label={t('eq.capacity')} name="capacity" error={error}><input maxLength={60} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} style={big} /></Field><Field label={t('eq.expiry')} name="expiryDate" error={error}><input type="date" value={f.expiryDate} onChange={(e) => setF({ ...f, expiryDate: e.target.value })} style={big} data-testid="hse-eq-expiry" /></Field></div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" style={big}
        disabled={busy || !oq.isSuccess || oq.isPlaceholderData || !v.siteId || !f.tag.trim()} aria-busy={busy}
        data-testid="hse-eq-save">{busy ? common('working') : t('save')}</button></div>
    </fieldset></form></details>;
}

function EquipmentDetail({ id }) {
  const t = useT('hse');
  const { q, guard } = useRecord('/equipment', id, t('eq.title'), 'hse.equipment.view');
  if (guard) return guard;
  const item = q.data;
  const fields = [
    ['eq.type', t(`eqt.${item.equipType}`)], ['project', item.project], ['site', item.site],
    ['eq.where', item.locationText], ['eq.capacity', item.capacity], ['eq.expiry', fmtDate(item.expiryDate)],
    ['eq.lastInspected', fmtDate(item.lastInspectedOn)],
  ];
  return <section aria-labelledby="eq-detail" data-testid="hse-equipment-detail">
    <PageHeader id="eq-detail" title={item.tag} meta={<><Link className="btn" to="/hse/equipment">{t('eq.title')}</Link> <StatusBadge status={item.status} /></>} />
    <dl className="mdm-panel">{fields.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value || '—'}</dd></div>)}</dl>
  </section>;
}

export function EquipmentPage() {
  const t = useT('hse');
  usePageTitle(t('eq.title'));
  const session = useSession();
  const canRegister = session.data?.permissions.includes('hse.equipment.create');
  const id = useSearch().get('id');
  if (id !== null) {
    if (!/^[1-9][0-9]*$/.test(id)) return <NoPermission what={t('eq.title')} permission="hse.equipment.view" />;
    return <EquipmentDetail id={id} />;
  }
  return (
    <section aria-labelledby="eq-h" data-testid="hse-equipment"><PageHeader id="eq-h" title={t('eq.title')} subtitle={t('eq.intro')} />
      {canRegister && <RegisterEquipment />}
      <ListReport address listCode="hse.equipment" endpoint="/hse/equipment" exportEndpoint="/ui/lists/hse.equipment/export" title={t('eq.title')} session={session.data}
        rowHref={row => `/hse/equipment?id=${row.id}`} onOpen={row => navigateTo(`/hse/equipment?id=${row.id}`)}
        cardFields={['tag', 'type', 'site', 'location', 'expiry', 'lastInspected', 'status']} statusKey="status" dateKey="expiry"
        empty={{ title: t('eq.emptyTitle'), text: canRegister ? t('eq.emptyBody') : undefined }} />
    </section>
  );
}
const initialSchedule = () => ({ code: '', title: '', registerType: 'SCAFFOLD', templateId: '', frequencyDays: 7, nextDue: nowIn() });

function NewSchedule() {
  const t = useT('hse');
  const common = useT('common');
  const { error, run, busy, note } = useRunner();
  const [v, setV] = useState({ projectId: '', siteId: '' });
  const [f, setF] = useState(initialSchedule);
  const attempt = useRef(null);
  const oq = useQuery({ queryKey: ['hse', 'sch-options'], queryFn: () => hse.get('/inspection-schedules/options'), retry: false });
  const ready = oq.isSuccess && v.siteId && f.templateId && f.code.trim().length >= 2 && f.title.trim().length >= 3;
  async function save(event) {
    event.preventDefault();
    if (busy || !ready) return;
    const payload = { ...f, code: f.code.trim(), title: f.title.trim(), frequencyDays: Number(f.frequencyDays),
      projectId: Number(v.projectId), siteId: Number(v.siteId), templateId: Number(f.templateId) };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: globalThis.crypto.randomUUID() };
    if (await run(() => hse.make('/inspection-schedules', payload, attempt.current.key), t('sch.saved'))) {
      attempt.current = null;
      setF(initialSchedule());
    }
  }
  return <details className="mdm-panel no-print" data-testid="hse-sch-form"><summary>{t('sch.new')}</summary>
    {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
    {oq.isPending && <Skeleton label={t('sch.new')} rows={1} />}
    {oq.isSuccess && !oq.data.templates.length && <p role="status">{t('sch.noChecklist')}</p>}
    <ErrorLine error={error} id="hse-sch-error" />
    {note && <p className="mdm-banner" role="status" data-testid="hse-sch-note">{note}</p>}
    <form onSubmit={save}><fieldset disabled={busy}>
        <div className="form-grid"><ProjectSite o={oq.data} v={v} set={setV} error={error} /><Field label={t('lib.code')} name="code" error={error}><input required minLength={2} maxLength={40} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} style={big} data-testid="hse-sch-code" /></Field><Field label={t('sch.what')} name="title" error={error}><input required minLength={3} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} style={big} data-testid="hse-sch-title" /></Field>
          <Field label={t('sch.register')} name="registerType" error={error}><select value={f.registerType} onChange={(e) => setF({ ...f, registerType: e.target.value })} style={big}>{(oq.data?.registerTypes ?? []).map((x) => <option key={x.id} value={x.id}>{t(`reg.${x.id}`)}</option>)}</select></Field>
          <Field label={t('sch.checklist')} name="templateId" error={error}><select value={f.templateId} onChange={(e) => setF({ ...f, templateId: e.target.value })} style={big} data-testid="hse-sch-template"><option value="">—</option>{(oq.data?.templates ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label={t('sch.every')} name="frequencyDays" error={error}><input required type="number" min="1" max="366" value={f.frequencyDays} onChange={(e) => setF({ ...f, frequencyDays: e.target.value })} style={big} /></Field><Field label={t('sch.nextDue')} name="nextDue" error={error}><input required type="date" value={f.nextDue} onChange={(e) => setF({ ...f, nextDue: e.target.value })} style={big} /></Field></div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy || !ready}
        aria-busy={busy} data-testid="hse-sch-save">{busy ? common('working') : t('save')}</button></div>
    </fieldset></form></details>;
}

function ScheduleDetail({ id }) {
  const t = useT('hse');
  const { q, guard } = useRecord('/inspection-schedules', id, t('sch.title'), 'hse.schedule.view');
  if (guard) return guard;
  const x = q.data;
  const fields = [
    ['lib.code', x.code], ['project', x.project], ['site', x.site], ['sch.register', t(`reg.${x.registerType}`)],
    ['sch.checklist', x.checklist], ['sch.every', x.frequencyDays], ['sch.nextDue', fmtDate(x.nextDue)],
    ['eq.lastInspected', fmtDate(x.lastDoneOn)], ['pm.result', x.lastResult],
  ];
  return <section aria-labelledby="schedule-detail-h" data-testid="hse-schedule-detail">
    <PageHeader id="schedule-detail-h" title={x.title} meta={<><Link className="btn" to="/hse/inspection-schedules">{t('sch.title')}</Link>
      {' '}<StatusBadge status={x.status} /> {x.overdue && <StatusBadge status="RETURNED" label={t('inc.overdue')} />}</>} />
    <dl className="mdm-panel">{fields.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value || '—'}</dd></div>)}</dl>
  </section>;
}

export function SchedulesPage() {
  const t = useT('hse');
  usePageTitle(t('sch.title'));
  const session = useSession();
  const canCreate = session.data?.permissions.includes('hse.schedule.create');
  const id = useSearch().get('id');
  if (id !== null) {
    if (!/^[1-9][0-9]*$/.test(id)) return <NoPermission what={t('sch.title')} permission="hse.schedule.view" />;
    return <ScheduleDetail id={id} />;
  }
  return (
    <section aria-labelledby="sch-h" data-testid="hse-schedules"><PageHeader id="sch-h" title={t('sch.title')} subtitle={t('sch.intro')} />
      {canCreate && <NewSchedule />}
      <ListReport address listCode="hse.schedules" endpoint="/hse/inspection-schedules" exportEndpoint="/ui/lists/hse.schedules/export" title={t('sch.title')} session={session.data}
        rowHref={row => `/hse/inspection-schedules?id=${row.id}`} onOpen={row => navigateTo(`/hse/inspection-schedules?id=${row.id}`)}
        cardFields={['title', 'code', 'site', 'type', 'every', 'nextDue', 'lastDone', 'status']} statusKey="status" dateKey="nextDue"
        empty={{ title: t('sch.emptyTitle'), text: canCreate ? t('sch.emptyBody') : undefined }} />
    </section>
  );
}
const scoreTone = { A: 'APPROVED', B: 'IN_REVIEW', C: 'RETURNED', D: 'REJECTED' };
const scoreColumns = ['contractor', 'workers', 'induction', 'ppe', 'violations', 'incidents', 'penalties', 'score'];

export function ContractorScoresPage() {
  const t = useT('hse');
  usePageTitle(t('cs.title'));
  const session = useSession();
  const [period, setPeriod] = useState(() => nowIn().slice(0, 7));
  const q = useQuery({
    queryKey: ['hse', 'contractor-scores', period],
    queryFn: () => hse.get(`/contractor-scores${qs({ period })}`), retry: false,
  });
  if (q.error?.status === 403) return <NoPermission what={t('cs.title')} permission="hse.contractor_score.view" />;
  const d = q.isSuccess ? q.data : null;
  const canExport = session.data?.permissions.includes('hse.contractor_score.export');
  return (
    <section aria-labelledby="cs-h" data-testid="hse-contractor-scores">
      <PageHeader id="cs-h" title={t('cs.title')} subtitle={d && t('cs.intro', { v: d.weights.violation, i: d.weights.incident })} />
      <div className="actions-row no-print">
        <Field label={t('cs.period')} name="period"><input type="month" value={period} onChange={e => setPeriod(e.target.value || nowIn().slice(0, 7))} style={big} data-testid="hse-cs-period" /></Field>
        {canExport && d && <HseDownload key={d.period} label={t('export')} getPath={() => `/contractor-scores/export${qs({ period: d.period })}`}
          filename={`contractor-safety-${d.period}.csv`} testId="hse-cs-export" />}
      </div>
      {q.isPending && <Skeleton label={t('cs.title')} rows={4} />}
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {d && (d.rows.length === 0 ? <div className="empty-state" data-testid="hse-cs-empty"><h2>{t('cs.emptyTitle')}</h2><p>{t('cs.emptyBody')}</p></div> : <>
        <p>{t('cs.asOf', { date: fmtDate(d.asOf) })}</p>
        <CardGrid testid="hse-cs-cards">
          {d.rows.map(r => <Card key={r.partnerId} title={r.name}>
            <StatusBadge status={scoreTone[r.band]} label={`${r.score} (${r.band})`} />
            <div className="cs-scale"><span aria-hidden="true">0</span>
              <meter aria-label={`${r.name} · ${t('cs.score')}`} min="0" max="100" value={r.score}>{r.score}</meter>
              <span aria-hidden="true">100</span></div>
          </Card>)}
        </CardGrid>
        <div className="table-scroll"><table className="data-table" data-testid="hse-cs-table">
          <caption>{t('cs.details')}</caption>
          <thead><tr>{scoreColumns.map(k => <th key={k} scope="col">{t(`cs.${k}`)}</th>)}</tr></thead>
          <tbody>{d.rows.map(r => <tr key={r.partnerId} data-testid="hse-cs-row">
            <td>{r.name}</td><td>{r.workers}</td><td>{r.inductionPct}%</td><td>{r.ppePct}%</td>
            <td>{r.violations}</td><td>{r.incidents}</td><td>₹ {r.penalties}</td>
            <td><StatusBadge status={scoreTone[r.band]} label={`${r.score} (${r.band})`} /></td>
          </tr>)}</tbody>
        </table></div>
      </>)}
    </section>
  );
}
void Status;
