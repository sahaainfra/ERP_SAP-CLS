import { ChecklistTable, CloseTable, Progress } from './CloseTable.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { authHeaders } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { DraftBanner } from '../../platform/forms/layout.jsx';
import { useDraft } from '../../platform/forms/useDraft.js';
import { useT } from '../../platform/i18n/index.js';
import { downloadReport } from '../bi/api.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, Pager, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { ID, dateOk, summary } from '../fin/pageParts.jsx';
import { TONE, post, qs, read } from './common.js';
import { SignFields, atField, holds, len, moved, useAct, useSign } from './parts.jsx';

// Part 26.02: the handovers (list and new), a handover (checklist with evidence, readiness and certificate, client assets, dossier index) and
// the client asset register. The API checks every rule again.
// P706–P708: the list offers a new handover only to who may start one (ho.manage), filters by project and status in the address and keeps the
// form as a server draft; the form checks what the server checks (project, title, an area's name, the liability months) and puts a second
// whole-project handover at the scope. A handover records each checklist item in its own form (the evidence the server asks for, a reason for
// an item that does not apply, the item's version so a change by someone else is caught), adds client assets with the same checks, records
// the client's signature with the shared signature form and says when it is read-only. One that does not exist says so with the way back.
// The register filters by project and handover on the server, pages 25 rows at a time in the address, states its scope and the export's, and
// offers the export only to who may take it (ho.export), with the same filters. A filter change keeps the rows shown until the server answers, so
// an open filter sheet or a form being typed stays.
const transport = browserTransport(authHeaders);
const HO_TONE = { ...TONE, DRAFT: 'DRAFT', DONE: 'APPROVED', NOT_APPLICABLE: 'CANCELLED' };
const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'ISSUED', 'REJECTED', 'CANCELLED'];
const EDITABLE = ['DRAFT', 'REJECTED'];
const PAGE = 25;
const CAP = 2000;
const Badge = ({ t, status }) => <StatusBadge status={HO_TONE[status] ?? 'DRAFT'} label={t(`ho.st.${status}`)} size="sm" />;
const pageClass = 'fin-page fin-masters close-tnc close-ho';
const idOf = (x) => (x && ID.test(x) ? x : '');
const scopeOf = (t, h) => (h.scopeType === 'AREA' ? h.areaLabel ?? t('ho.area') : t('ho.whole'));
/** A wide table in a region of its own: named, and reachable by the keyboard to scroll it on a narrow screen. */
const Scroll = ({ label, children }) => <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>{children}</div>;

function Guard({ q, title, children, missing }) {
  if (q.error?.status === 403) return <NoPermission what={title} permission="ho.view" />;
  if (q.isPending) return <section className={pageClass}><PageHeader title={title} /><Skeleton label={title} rows={6} /></section>;
  if (q.error?.status === 404 && missing) return missing;
  if (q.error) return <section className={pageClass}><PageHeader title={title} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  return children(q.data);
}

export function Handovers() {
  const t = useT('close'); useT('fin'); usePageTitle(t('ho.title'));
  const session = useSession(); const canMake = holds(session, 'ho.manage');
  const search = useSearch(); const projectId = idOf(search.get('projectId')); const status = STATUSES.includes(search.get('status')) ? search.get('status') : '';
  const q = useQuery({ queryKey: ['close', 'ho', 'list', projectId, status], queryFn: () => read(`/handovers${qs({ projectId, status })}`), retry: false, placeholderData: keepPreviousData });
  const opts = useQuery({ queryKey: ['close', 'ho', 'options'], queryFn: () => read('/handovers/options'), retry: false });
  const [adding, setAdding] = useState(() => search.get('new') === '1');
  const projects = opts.data?.projects ?? [];
  const scope = projectId ? projects.find((p) => String(p.id) === projectId) : null;
  const go = (k, v) => navigateTo(`/close/handovers${qs({ projectId, status, [k]: v })}`);
  const any = Boolean(projectId || status);
  return <Guard q={q} title={t('ho.title')}>{(rows) => <section className={pageClass} aria-labelledby="ho-h" aria-busy={q.isPlaceholderData || undefined} data-testid="close-handovers">
    <PageHeader id="ho-h" title={t('ho.title')} subtitle={t('ho.subtitle')} actions={<>
      <Link className="btn" to={`/close/client-assets${qs({ projectId })}`} data-testid="ho-register">{t('ho.toRegister')}</Link>
      {canMake && <button type="button" className="btn btn-primary" aria-expanded={adding} aria-controls={adding ? 'ho-new-form' : undefined} onClick={() => setAdding(!adding)} data-testid="ho-add">{t('ho.add')}</button>}
    </>} />
    {canMake && adding && <NewHandover t={t} projects={projects} projectId={projectId} onClose={() => setAdding(false)} />}
    <div className="filters" role="group" aria-label={t('ho.filters')}>
      <label>{t('f.project')}<select value={projectId} onChange={(e) => go('projectId', e.target.value)} data-testid="ho-project"><option value="">{t('f.allProjects')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
      <label>{t('f.status')}<select value={status} onChange={(e) => go('status', e.target.value)} data-testid="ho-status"><option value="">{t('ho.allStatuses')}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`ho.st.${s}`)}</option>)}</select></label>
      {any && <button type="button" className="btn" onClick={() => navigateTo('/close/handovers')} data-testid="ho-clear">{t('tp.clear')}</button>}
    </div>
    <p className="muted" data-testid="ho-scope">{t('ho.scope', { n: rows.length, project: scope ? `${scope.code} ${scope.name}` : t('f.allProjects'), status: status ? t(`ho.st.${status}`) : t('ho.allStatuses') })}</p>
    <KpiRow testid="ho-tiles" label={t('ho.kShown')}>
      {['DRAFT', 'SUBMITTED', 'APPROVED', 'ISSUED'].map((s) => <KpiTile key={s} testid={`ho-k-${s}`} label={t(`ho.st.${s}`)} kind="count" value={String(rows.filter((h) => h.status === s).length)}>{t('ho.kHandovers')}</KpiTile>)}
    </KpiRow>
    {!rows.length ? <EmptyState title={any ? t('ho.noMatch') : t('ho.none')} message={any ? t('ho.noMatchBody') : t('ho.noneBody')} action={any ? <button type="button" className="btn" onClick={() => navigateTo('/close/handovers')} data-testid="ho-clear-empty">{t('tp.clear')}</button> : null} />
      : <Card title={t('ho.title')} testid="ho-list"><Scroll label={t('ho.title')}><table className="data-table" data-testid="ho-table">
        <caption className="sr-only">{t('ho.title')}</caption>
        <thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('ho.f.title')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('ho.f.scope')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('ho.f.checklist')}</th><th scope="col">{t('ho.f.effective')}</th><th scope="col">{t('ho.f.dlpEnds')}</th></tr></thead>
        <tbody>{rows.map((h) => <tr key={h.id} data-testid="ho-row" data-status={h.status}>
          <td data-label={t('f.docNo')}><Link to={`/close/handover?id=${h.id}`}>{h.docNo}</Link></td><td data-label={t('ho.f.title')}><Truncate text={h.title} lines={2} /></td><td data-label={t('f.project')}>{h.project}</td><td data-label={t('ho.f.scope')}>{scopeOf(t, h)}</td>
          <td data-label={t('f.status')}><Badge t={t} status={h.status} /></td><td data-label={t('ho.f.checklist')}>{t('ho.itemsDone', { done: h.items.done, total: h.items.total })}</td><td data-label={t('ho.f.effective')}>{h.effectiveOn ?? ''}</td><td data-label={t('ho.f.dlpEnds')}>{h.dlpEndsOn ?? ''}</td>
        </tr>)}</tbody>
      </table></Scroll></Card>}
  </section>}</Guard>;
}

const EMPTY_HO = { projectId: '', title: '', scopeType: 'PROJECT', areaLabel: '', dlpMonths: '12' };
function NewHandover({ t, projects, projectId, onClose }) {
  const tf = useT('fin'); const { error, setError, busy, go } = useAct();
  const [v, setV] = useState({ ...EMPTY_HO, projectId }); const [dirty, setDirty] = useState(false);
  const draft = useDraft({ formCode: 'close.new_handover', values: v, dirty, title: v.title, projectId: v.projectId || null });
  const set = (k, x) => { setDirty(true); setV((s) => ({ ...s, [k]: x })); };
  const resume = () => { const saved = draft.resume(); if (saved) { setV({ ...EMPTY_HO, ...saved }); setDirty(true); setError(null); } };
  const labels = { projectId: t('f.project'), title: t('ho.f.title'), scopeType: t('ho.f.scope'), areaLabel: t('ho.f.areaLabel'), dlpMonths: t('ho.f.dlpMonths') };
  const area = v.scopeType === 'AREA';
  const save = async (e) => {
    e.preventDefault();
    const months = String(v.dlpMonths).trim();
    const problems = {
      projectId: !ID.test(v.projectId) && t('v.project'),
      title: !len(v.title, 3, 200) && t('ho.v.title'),
      areaLabel: area && !len(v.areaLabel, 1, 200) && t('ho.v.area'),
      dlpMonths: !(/^\d{1,3}$/.test(months) && Number(months) <= 120) && t('ho.v.dlp'),
    };
    if (!check(setError, problems, summary(tf))) return;
    const h = await go(() => post('/handovers', { projectId: Number(v.projectId), title: v.title.trim(), scopeType: v.scopeType, dlpMonths: Number(months), ...(area ? { areaLabel: v.areaLabel.trim() } : {}) }));
    if (h) { setDirty(false); await draft.discard(); navigateTo(`/close/handover?id=${h.id}`); }
  };
  // a second whole-project handover is refused without a field: it is about the scope
  const shown = atField(error, 409, 'scopeType');
  return <Card title={t('ho.add')} testid="ho-new">
    <DraftBanner draft={draft} onResume={resume} onDiscard={draft.discard} />
    <form className="form-grid" id="ho-new-form" onSubmit={save} onBlur={draft.onBlur} noValidate aria-label={t('ho.add')}>
      <FormErrors error={shown} labels={labels} testid="nh-errors" />
      <Field name="projectId" label={t('f.project')} error={shown}><select id="nh-project" name="projectId" value={v.projectId} onChange={(e) => set('projectId', e.target.value)} data-testid="nh-project"><option value="">{t('f.choose')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
      <Field name="title" label={t('ho.f.title')} error={shown} hint={t('ho.u.title')}><input id="nh-title" name="title" maxLength={200} value={v.title} onChange={(e) => set('title', e.target.value)} data-testid="nh-title" /></Field>
      <Field name="scopeType" label={t('ho.f.scope')} error={shown} hint={t('ho.u.scope')}><select id="nh-scope" name="scopeType" value={v.scopeType} onChange={(e) => set('scopeType', e.target.value)} data-testid="nh-scope"><option value="PROJECT">{t('ho.whole')}</option><option value="AREA">{t('ho.area')}</option></select></Field>
      {area && <Field name="areaLabel" label={t('ho.f.areaLabel')} error={shown} hint={t('ho.u.area')}><input id="nh-area" name="areaLabel" maxLength={200} value={v.areaLabel} onChange={(e) => set('areaLabel', e.target.value)} data-testid="nh-area" /></Field>}
      <Field name="dlpMonths" label={t('ho.f.dlpMonths')} error={shown} hint={t('ho.u.dlp')}><input id="nh-dlp" name="dlpMonths" type="number" inputMode="numeric" min="0" max="120" step="1" value={v.dlpMonths} onChange={(e) => set('dlpMonths', e.target.value)} data-testid="nh-dlp" /></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="nh-save">{busy ? t('saving') : t('save')}</button><button type="button" className="btn" onClick={onClose} data-testid="nh-cancel">{t('cancel')}</button></div>
    </form>
  </Card>;
}

export function Handover() {
  const t = useT('close'); useT('fin'); const id = useSearch().get('id'); const ok = Boolean(id) && ID.test(id);
  const q = useQuery({ queryKey: ['close', 'ho', 'one', id], queryFn: () => read(`/handovers/${id}`), retry: false, enabled: ok });
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.title}` : t('ho.one'));
  const exp = useAct(); const [exported, setExported] = useState(null);
  const back = <Link className="btn" to="/close/handovers" data-testid="hd-back">{t('ho.back')}</Link>;
  if (!ok) return <section className={pageClass} aria-labelledby="hd-h" data-testid="close-handover" data-state="none"><PageHeader id="hd-h" title={t('ho.one')} /><EmptyState title={t('ho.pick')} message={t('ho.pickBody')} action={back} /></section>;
  const missing = <section className={pageClass} aria-labelledby="hd-h" data-testid="ho-missing"><PageHeader id="hd-h" title={t('ho.one')} /><EmptyState title={t('ho.missing')} message={t('ho.missingBody')} action={back} /></section>;
  return <Guard q={q} title={t('ho.one')} missing={missing}>{(h) => {
    const editable = h.can.manage && EDITABLE.includes(h.status);
    const exportDossier = async () => {
      setExported(null);
      const done = await exp.go(async () => { await downloadReport(`/api/v1/close/handovers/${h.id}/dossier/export`, `dossier-${h.docNo}.csv`); return true; });
      if (done) setExported(h.checklist.length);
    };
    return <section className={pageClass} aria-labelledby="hd-h" data-testid="close-handover" data-status={h.status}>
      <PageHeader id="hd-h" title={`${h.docNo} ${h.title}`} subtitle={`${h.project} · ${scopeOf(t, h)} · ${t('ho.dlp', { n: h.dlpMonths })}`} status={<Badge t={t} status={h.status} />}
        actions={<>
          <Link className="btn" to={`/close/handovers${qs({ projectId: h.projectId })}`} data-testid="hd-back">{t('ho.back')}</Link>
          {h.can.export && <button type="button" className="btn" disabled={exp.busy} aria-busy={exp.busy || undefined} onClick={exportDossier} data-testid="hd-dossier-csv">{exp.busy ? t('ho.exporting') : t('ho.dossierCsv')}</button>}
        </>} />
      {h.can.export && <p className="muted small" data-testid="hd-dossier-scope">{t('ho.dossierScope', { n: h.checklist.length })}</p>}
      <FormErrors error={exp.error} labels={{}} testid="hd-export-errors" />
      {exported != null && <p role="status" data-testid="hd-exported">{t('ho.exported', { n: exported })}</p>}
      {!h.can.manage && !h.can.request && !h.can.sign && <p className="muted" role="note" data-testid="hd-readonly">{t('ho.readOnly')}</p>}
      {h.can.manage && !editable && <p className="muted" role="note" data-testid="hd-locked">{t('ho.locked', { status: t(`ho.st.${h.status}`) })}</p>}
      <Certificate t={t} h={h} />
      <Checklist t={t} h={h} editable={editable} />
      <Assets t={t} h={h} editable={editable} />
    </section>;
  }}</Guard>;
}

function Certificate({ t, h }) {
  const req = useAct(); const [sent, setSent] = useState(false); const [signed, setSigned] = useState(false);
  const r = h.readiness;
  const request = async () => { setSent(false); if (await req.go(() => post(`/handovers/${h.id}/request`))) setSent(true); };
  const canRequest = EDITABLE.includes(h.status) && h.can.request;
  return <Card title={t('ho.certificate')} subtitle={t('ho.certificateBody')} testid="hd-certificate">
    <p data-testid="hd-ready" data-ready={r.ready ? 'yes' : 'no'}><StatusBadge status={r.ready ? 'APPROVED' : 'REJECTED'} label={r.ready ? t('sys.ready') : t('sys.notReady')} size="sm" /></p>
    {!r.ready && <ul className="small" aria-label={t('ho.blockers')} data-testid="hd-blockers">{r.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
    {h.status === 'ISSUED' && <p className="small" data-testid="hd-issued">{t('ho.issued', { who: h.clientSignatory, on: h.clientSignedOn, ends: h.dlpEndsOn })}</p>}
    {signed && <p role="status" data-testid="hd-signed">{t('ho.signedNow')}</p>}
    {h.status === 'SUBMITTED' && <p className="muted small" data-testid="hd-in-approval">{t('ho.inApproval')}</p>}
    {sent && <p role="status" data-testid="hd-requested">{t('ho.requested')}</p>}
    <FormErrors error={req.error} labels={{}} testid="hd-request-errors" action={req.error?.status === 409 ? <button type="button" className="btn" onClick={req.reload} data-testid="hd-request-reload">{t('ho.reload')}</button> : null} />
    {canRequest && r.ready && <button type="button" className="btn btn-primary" disabled={req.busy} aria-busy={req.busy || undefined} onClick={request} data-testid="hd-request">{req.busy ? t('ho.requesting') : t('ho.request')}</button>}
    {canRequest && !r.ready && <p className="muted small" data-testid="hd-request-later">{t('ho.requestWhenReady')}</p>}
    {h.status === 'APPROVED' && (h.can.sign ? <HandoverSign t={t} h={h} onDone={() => setSigned(true)} /> : <p className="muted small" data-testid="hd-who-signs">{t('ho.whoSigns')}</p>)}
  </Card>;
}

function HandoverSign({ t, h, onDone }) {
  const s = useSign({ t, path: `/handovers/${h.id}/client-sign`, entity: 'ho_handovers', entityId: h.id, onDone });
  const labels = { signatory: t('f.signatory'), signedOn: t('f.signedOn'), file: t('f.signedCopy') };
  return <form className="form-grid" id="hd-sign-form" onSubmit={s.submit} noValidate aria-label={t('ho.signOf', { doc: h.docNo })} data-testid="hd-sign-form">
    <FormErrors error={s.error} labels={labels} testid="hd-sign-errors" action={s.error?.status === 409 ? <button type="button" className="btn" onClick={s.reload} data-testid="hd-reload">{t('ho.reload')}</button> : null} />
    <p className="muted small">{t('ho.signLead')}</p>
    <SignFields t={t} s={s} prefix="hd" />
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={s.busy} aria-busy={s.busy || undefined} data-testid="hd-sign">{s.busy ? t('sign.working') : t('ce.issue')}</button></div>
  </form>;
}

function Checklist({ t, h, editable }) {
  const [edit, setEdit] = useState(null); const [recorded, setRecorded] = useState(null);
  const opts = useQuery({ queryKey: ['close', 'ho', 'options', h.projectId], queryFn: () => read(`/handovers/options${qs({ projectId: h.projectId })}`), enabled: editable, retry: false });
  const open = editable ? h.checklist.find((i) => i.id === edit) : null;
  return <Card title={t('ho.checklist')} subtitle={t('ho.checklistBody')} testid="hd-checklist">
    <Progress label={t('ho.checklist')} done={h.items.done} total={h.items.total} />
    <p className="muted small" data-testid="hd-items-count">{t('ho.itemsLine', { done: h.items.done, total: h.items.total, open: h.items.mandatoryOpen })}</p>
    {recorded && <p role="status" data-testid="hi-recorded">{t('ho.recorded', { item: recorded.title, status: t(`ho.st.${recorded.status}`) })}</p>}
    <ChecklistTable handover t={t} rows={h.checklist} editable={editable} Badge={Badge}>
      {i => <button type="button" className="btn btn-small" aria-expanded={edit === i.id} aria-controls={edit === i.id ? 'hi-form' : undefined} aria-label={t('ho.recordOf', { item: i.title })} onClick={() => { setRecorded(null); setEdit(edit === i.id ? null : i.id); }} data-testid={`hi-edit-${i.id}`}>{t('f.record')}</button>}
    </ChecklistTable>
    {open && <ItemRecord key={`${open.id}-${open.version}`} t={t} i={open} certificates={opts.data?.certificates ?? []} onClose={() => setEdit(null)} onDone={(status) => { setEdit(null); setRecorded({ title: open.title, status }); }} />}
  </Card>;
}

/** One checklist item: the evidence the server asks for (an issued certificate for commissioning, a file otherwise, nothing for the snags). */
function ItemRecord({ t, i, certificates, onClose, onDone }) {
  const tf = useT('fin'); const act = useAct(); const [v, setV] = useState({ note: i.note ?? '', file: null, certificateId: '' });
  const stored = useRef(null);
  const set = (k, x) => setV((s) => ({ ...s, [k]: x }));
  const commissioning = i.category === 'COMMISSIONING';
  const labels = { evidence: t('ho.f.evidence'), certificateId: t('f.certificate'), note: t('f.note'), status: t('f.status') };
  const record = async (status) => {
    const problems = {
      certificateId: status === 'DONE' && commissioning && !v.certificateId && t('ho.v.cert'),
      evidence: status === 'DONE' && !commissioning && i.category !== 'SNAGS' && !v.file && t('ho.v.evidence'),
      note: (status === 'NOT_APPLICABLE' && !len(v.note, 5, 1000) && t('ho.v.naNote')) || (v.note.length > 1000 && t('ho.v.note')),
    };
    if (!check(act.setError, problems, summary(tf))) return;
    const done = await act.go(async () => {
      const body = { status, rowVersion: i.version, ...(v.note.trim() ? { note: v.note.trim() } : {}) };
      if (status === 'DONE' && v.file) {
        const key = `${v.file.name}|${v.file.size}|${v.file.lastModified}`;
        if (stored.current?.key !== key) {
          try { stored.current = { key, id: (await uploadFile(v.file, { transport, entity: 'ho_checklist_items', entityId: i.id })).id }; } catch (err) { throw Object.assign(err instanceof Error ? err : new Error(String(err)), { details: [{ field: 'evidence', message: t('sign.v.upload') }] }); }
        }
        body.fileId = stored.current.id;
      }
      if (status === 'DONE' && v.certificateId) body.certificateId = Number(v.certificateId);
      return post(`/handover-items/${i.id}/record`, body);
    });
    if (done) { onDone(status); return; }
    act.setError((er) => moved(er, { fileId: 'evidence', docRevisionId: 'evidence' }));
  };
  return <form className="form-grid" id="hi-form" onSubmit={(e) => { e.preventDefault(); record('DONE'); }} noValidate aria-label={t('ho.recordOf', { item: i.title })} data-testid="hi-form">
    <h3>{t('ho.recordOf', { item: i.title })}</h3>
    <FormErrors error={act.error} labels={labels} testid="hi-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => { act.reload(); onClose(); }} data-testid="hi-reload">{t('ho.reloadItem')}</button> : null} />
    {commissioning
      ? <Field name="certificateId" label={t('f.certificate')} error={act.error} hint={certificates.length ? t('ho.u.cert') : t('ho.u.noCert')}><select id={`hi-cert-${i.id}`} name="certificateId" value={v.certificateId} onChange={(e) => set('certificateId', e.target.value)} data-testid={`hi-cert-${i.id}`}><option value="">{t('f.choose')}</option>{certificates.map((c) => <option key={c.id} value={c.id}>{c.kind} {c.docNo} {c.system}</option>)}</select></Field>
      : i.category !== 'SNAGS' && <Field name="evidence" label={t('ho.f.evidence')} error={act.error} hint={v.file ? t('sign.u.chosen', { name: v.file.name }) : t('ho.u.evidence')}><input id={`hi-file-${i.id}`} name="evidence" type="file" onChange={(e) => set('file', e.target.files?.[0] ?? null)} data-testid={`hi-file-${i.id}`} /></Field>}
    <Field name="note" label={t('f.note')} error={act.error} hint={i.mandatory ? t('ho.u.note') : t('ho.u.noteNa')}><input id={`hi-note-${i.id}`} name="note" maxLength={1000} value={v.note} onChange={(e) => set('note', e.target.value)} data-testid={`hi-note-${i.id}`} /></Field>
    <div className="actions-row ff-actionbar">
      <button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid={`hi-done-${i.id}`}>{act.busy ? t('saving') : t('ho.done')}</button>
      {!i.mandatory && <button type="button" className="btn" disabled={act.busy} onClick={() => record('NOT_APPLICABLE')} data-testid={`hi-na-${i.id}`}>{t('ho.na')}</button>}
      {i.status !== 'OPEN' && <button type="button" className="btn" disabled={act.busy} onClick={() => record('OPEN')} data-testid={`hi-open-${i.id}`}>{t('ho.reopen')}</button>}
      <button type="button" className="btn" onClick={onClose} data-testid="hi-cancel">{t('cancel')}</button>
    </div>
  </form>;
}

const ASSET_FIELDS = ['tagNo', 'description', 'location', 'make', 'model', 'serialNo', 'warrantyUntil'];
const ASSET_MAX = { tagNo: 60, description: 300, location: 200, make: 120, model: 120, serialNo: 120 };
const BLANK = Object.fromEntries(ASSET_FIELDS.map((k) => [k, '']));
function Assets({ t, h, editable }) {
  const tf = useT('fin'); const act = useAct(); const [v, setV] = useState(BLANK); const [added, setAdded] = useState(null);
  const labels = Object.fromEntries(ASSET_FIELDS.map((k) => [k, t(`ca.f.${k}`)]));
  const add = async (e) => {
    e.preventDefault(); setAdded(null);
    const problems = {
      tagNo: !len(v.tagNo, 1, 60) && t('ca.v.tagNo'),
      description: !len(v.description, 3, 300) && t('ca.v.description'),
      warrantyUntil: v.warrantyUntil !== '' && !dateOk(v.warrantyUntil) && t('ca.v.warranty'),
      ...Object.fromEntries(['location', 'make', 'model', 'serialNo'].map((k) => [k, v[k].length > ASSET_MAX[k] && t('ca.v.long', { n: ASSET_MAX[k] })])),
    };
    if (!check(act.setError, problems, summary(tf))) return;
    const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()]).filter(([, x]) => x !== ''));
    const done = await act.go(() => post(`/handovers/${h.id}/assets`, body));
    if (done) { setAdded(body.tagNo); setV(BLANK); }
  };
  // a tag already on the handover is refused without a field: it is about the tag
  const shown = atField(act.error, 409, 'tagNo');
  return <Card title={t('ca.title')} testid="hd-assets">
    <p><Link className="btn" to={`/close/client-assets${qs({ handoverId: h.id })}`} data-testid="hd-register">{t('ca.openRegister')}</Link></p>
    {added && <p role="status" data-testid="as-added">{t('ca.added', { tag: added })}</p>}
    {!h.assets.length ? <EmptyState compact title={t('ca.none')} message={editable ? t('ca.noneHere') : t('ca.noneBody')} /> : <AssetTable t={t} rows={h.assets} />}
    {editable && <form className="form-grid" onSubmit={add} noValidate aria-label={t('ca.add')} data-testid="hd-asset-form">
      <h3>{t('ca.add')}</h3>
      <FormErrors error={shown} labels={labels} testid="as-errors" />
      {ASSET_FIELDS.map((k) => <Field key={k} name={k} label={t(`ca.f.${k}`)} error={shown} hint={k === 'tagNo' ? t('ca.u.tagNo') : k === 'description' ? t('ca.u.description') : undefined}>
        <input id={`as-${k}`} name={k} type={k === 'warrantyUntil' ? 'date' : 'text'} maxLength={ASSET_MAX[k]} autoComplete="off" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} data-testid={`as-${k}`} />
      </Field>)}
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" disabled={act.busy} aria-busy={act.busy || undefined} data-testid="as-add">{act.busy ? t('saving') : t('ca.add')}</button></div>
    </form>}
  </Card>;
}

function AssetTable({ t, rows, links = false }) {
  const columns = useMemo(() => [
    'handover', 'tagNo', 'description', 'location', 'make', 'model', 'serialNo', 'warrantyUntil',
  ].map(key => ({ key, label: t(`ca.f.${key}`), type: key === 'warrantyUntil' ? 'date' : 'text' })), [t]);
  return <CloseTable testid="ca-table" title={t('ca.title')} rows={rows} columns={columns} complete={!links}>
    {a => <tr key={a.id} data-testid="ca-row" data-handover={a.handoverId}>
      <td data-label={t('ca.f.handover')}>{links ? <Link to={`/close/handover?id=${a.handoverId}`}>{a.handover}</Link> : a.handover}</td><td data-label={t('ca.f.tagNo')}>{a.tagNo}</td><td data-label={t('ca.f.description')}><Truncate text={a.description} lines={2} /></td><td data-label={t('ca.f.location')}>{a.location ?? ''}</td><td data-label={t('ca.f.make')}>{a.make ?? ''}</td><td data-label={t('ca.f.model')}>{a.model ?? ''}</td><td data-label={t('ca.f.serialNo')}>{a.serialNo ?? ''}</td><td data-label={t('ca.f.warrantyUntil')}>{a.warrantyUntil ?? ''}</td>
    </tr>}
  </CloseTable>;
}

export function ClientAssets() {
  const t = useT('close'); useT('fin'); usePageTitle(t('ca.title'));
  const session = useSession(); const canExport = holds(session, 'ho.export');
  const search = useSearch(); const projectId = idOf(search.get('projectId')); const handoverId = idOf(search.get('handoverId'));
  const asked = Math.max(1, Number.parseInt(search.get('page') ?? '1', 10) || 1);
  const q = useQuery({ queryKey: ['close', 'ho', 'assets', projectId, handoverId], queryFn: () => read(`/client-assets${qs({ projectId, handoverId })}`), retry: false, placeholderData: keepPreviousData });
  const opts = useQuery({ queryKey: ['close', 'ho', 'options'], queryFn: () => read('/handovers/options'), retry: false });
  const hos = useQuery({ queryKey: ['close', 'ho', 'list', projectId, ''], queryFn: () => read(`/handovers${qs({ projectId })}`), retry: false });
  const exp = useAct(); const [exported, setExported] = useState(null); const sheet = useRef(null);
  const projects = opts.data?.projects ?? []; const handovers = hos.data ?? [];
  const project = projectId ? projects.find((p) => String(p.id) === projectId) : null;
  const handover = handoverId ? handovers.find((h) => String(h.id) === handoverId) : null;
  const to = (o) => navigateTo(`/close/client-assets${qs(o)}`);
  // a new project keeps the handover only when it is one of that project's; any filter starts again at page 1
  const setProject = (x) => { setExported(null); to({ projectId: x, handoverId: x && handover && String(handover.projectId) !== x ? '' : handoverId }); };
  const setHandover = (x) => { setExported(null); to({ projectId, handoverId: x }); };
  const any = Boolean(projectId || handoverId);
  const filters = (pre) => <>
    <label>{t('f.project')}<select value={projectId} onChange={(e) => setProject(e.target.value)} data-testid={`${pre}-project`}><option value="">{t('f.allProjects')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
    <label>{t('ca.f.handover')}<select value={handoverId} onChange={(e) => setHandover(e.target.value)} data-testid={`${pre}-handover`}><option value="">{t('ca.allHandovers')}</option>{handovers.map((h) => <option key={h.id} value={h.id}>{h.docNo} {h.title}</option>)}</select></label>
    {any && <button type="button" className="btn" onClick={() => { setExported(null); to({}); }} data-testid={`${pre}-clear`}>{t('tp.clear')}</button>}
  </>;
  return <Guard q={q} title={t('ca.title')}>{(rows) => {
    const n = rows.length; const pages = Math.max(1, Math.ceil(n / PAGE)); const page = Math.min(asked, pages);
    const shown = rows.slice((page - 1) * PAGE, page * PAGE);
    const scope = t('ca.scope', { n, project: project ? `${project.code} ${project.name}` : t('f.allProjects'), handover: handover ? handover.docNo : t('ca.allHandovers') });
    const exportCsv = async () => {
      setExported(null);
      const done = await exp.go(async () => { await downloadReport(`/api/v1/close/client-assets/export${qs({ projectId, handoverId })}`, 'client-assets.csv'); return true; });
      if (done) setExported(n);
    };
    return <section className={`${pageClass} close-ca`} aria-labelledby="ca-h" aria-busy={q.isPlaceholderData || undefined} data-testid="close-client-assets">
      <PageHeader id="ca-h" title={t('ca.title')} subtitle={t('ca.subtitle')} actions={<>
        <Link className="btn" to={`/close/handovers${qs({ projectId })}`} data-testid="ca-handovers">{t('ca.toHandovers')}</Link>
        {canExport && <button type="button" className="btn" disabled={exp.busy || !n} aria-busy={exp.busy || undefined} aria-describedby="ca-export-scope" onClick={exportCsv} data-testid="ca-export">{exp.busy ? t('ca.exporting') : t('ca.export')}</button>}
      </>} />
      <div className="filters ca-inline-filters" role="group" aria-label={t('ca.filters')}>{filters('ca')}</div>
      <div className="ca-sheet-row">
        <button type="button" className="btn ca-sheet-trigger" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()} data-testid="ca-filters">{any ? t('ca.filtersOn') : t('ca.filters')}</button>
      </div>
      <dialog className="dialog ca-filter-sheet" ref={sheet} aria-label={t('ca.filters')} data-testid="ca-sheet">
        <h2>{t('ca.filters')}</h2>
        <div className="filters" role="group" aria-label={t('ca.filters')}>{filters('cas')}</div>
        <button type="button" className="btn btn-primary" onClick={() => sheet.current?.close()} data-testid="ca-sheet-done">{t('ca.showResults', { n })}</button>
      </dialog>
      <p className="muted" data-testid="ca-scope">{scope}{n > PAGE ? ` ${t('ca.showing', { from: (page - 1) * PAGE + 1, to: Math.min(page * PAGE, n) })}` : ''}</p>
      {n >= CAP && <p className="muted" role="note" data-testid="ca-capped">{t('ca.capped', { n: CAP })}</p>}
      {canExport && <p className="muted small" id="ca-export-scope" data-testid="ca-export-scope">{t('ca.exportScope', { n })}</p>}
      <FormErrors error={exp.error} labels={{}} testid="ca-export-errors" />
      {exported != null && <p role="status" data-testid="ca-exported">{t('ca.exported', { n: exported })}</p>}
      {!n ? <EmptyState title={any ? t('ca.noMatch') : t('ca.none')} message={any ? t('ca.noMatchBody') : t('ca.noneBody')} action={any ? <button type="button" className="btn" onClick={() => to({})} data-testid="ca-clear-empty">{t('tp.clear')}</button> : null} />
        : <Card title={t('ca.title')} testid="ca-list"><AssetTable t={t} rows={shown} links />
          {pages > 1 && <Pager meta={{ total: n, page, totalPages: pages }} page={page} setPage={(x) => to({ projectId, handoverId, page: x > 1 ? x : '' })} noun={t('ca.noun')} />}
        </Card>}
    </section>;
  }}</Guard>;
}
