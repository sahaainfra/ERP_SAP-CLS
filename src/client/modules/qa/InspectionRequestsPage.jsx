import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { ErrorSummary, FormSection } from '../../platform/forms/layout.jsx';
import { fieldId } from '../../platform/forms/useForm.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { fmtDate, qa } from './api.js';
import { DocBar, Status, sel, useRecord, useRunner } from './QaParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Inspection requests (part 18.02): the register with ageing, the request object where the inspector records findings and decides (the consultant also, when required), and the raise form for a phone.
const RES_TONE = { APPROVED: 'APPROVED', APPROVED_WITH_COMMENTS: 'RETURNED', REJECTED: 'REJECTED' }; const REASONS = ['WORKMANSHIP', 'MATERIAL', 'DRAWING', 'SAFETY', 'INCOMPLETE', 'DOCUMENTS', 'OTHER'];
const touch = { minHeight: 'var(--erp-target-large)', minWidth: 0, maxWidth: '100%', fontSize: '1rem' };
function Request({ id, canCreate }) {
  const t = useT('qa'); const { q, guard } = useRecord('/inspection-requests', id, t('ir.title'), 'qa.inspection_request.view'); const [reason, setReason] = useState(''); const [text, setText] = useState(''); const [insId, setInsId] = useState('');
  const iq = useQuery({ queryKey: ['qa', 'ir-inspections', id], queryFn: () => qa.get('/inspections?pageSize=50'), enabled: Boolean(q.data?.assess), retry: false }); usePageTitle(t('ir.title')); if (guard) return guard; const x = q.data;
  const before = async (action) => { if (action === 'reject' && !reason) throw Object.assign(new Error(t('ir.reasonNeeded')), { status: 400 }); if (reason || text || insId) await qa.post(`/inspection-requests/${x.id}/assess`, { reasonCode: reason || null, assessment: text || null, inspectionId: insId ? Number(insId) : null }); };
  return (
    <div data-testid="qa-ir-object" data-status={x.status} data-result={x.result ?? ''}><PageHeader id="ir-h" title={<>{x.docNo} <Status x={x} /> {x.result && <StatusBadge status={RES_TONE[x.result]} label={t(`ires.${x.result}`)} />}</>} meta={<><Link to="/qa/inspection-requests">{t('ir.title')}</Link> · {x.project} · {x.activity ?? '—'} · {t(`pt.${x.pointType}`)}{x.itpStepCode ? ` ${x.itpStepCode}` : ''} · {t('ir.wantedFor')} {fmtDate(x.requestedFor)}{x.ageDays != null ? ` · ${t('ir.age', { n: x.ageDays })}` : ''}{x.overdue ? ` · ${t('ir.overdue')}` : ''}{x.consultantRequired ? ` · ${t('ir.consultantNeeded')}` : ''}</>} />
      <p>{x.description}</p>
      {x.reinspectionOf && <p data-testid="ir-reinspection-of">{t('ir.reinspectionOf')} <Link to={`/qa/inspection-requests?id=${x.reinspectionOf.id}`}>{x.reinspectionOf.docNo}</Link></p>}
      {x.needsReinspection && <div className="mdm-banner" role="status" data-testid="ir-needs-reinspection"><p>{t('ir.needsReinspection')}</p>{canCreate && <Link to={`/qa/inspection-requests/new?reinspectionOfId=${x.id}`}>{t('ir.raiseReinspection')}</Link>}</div>}
      {x.reinspections.length > 0 && <p>{t('ir.reinspections')}: {x.reinspections.map((y) => <Link key={y.id} to={`/qa/inspection-requests?id=${y.id}`}>{y.docNo}</Link>)}</p>}
      {x.result && <div className="mdm-panel" data-testid="ir-outcome"><h2>{t('ir.outcome')}</h2><p>{t(`ires.${x.result}`)}{x.reasonLabel ? ` · ${x.reasonLabel}` : ''}</p>{x.assessment && <p>{x.assessment}</p>}{x.inspection && <p><Link to={`/qa/inspections?id=${x.inspection.id}`}>{x.inspection.docNo}</Link></p>}</div>}
      {x.assess && (
        <div className="mdm-panel no-print" data-testid="ir-assess"><h2>{t('ir.findings')}</h2><p className="muted">{t('ir.findingsHint')}</p>
          <div className="form-grid">
            <Field label={t('ir.reason')} name="reasonCode"><select value={reason} onChange={(e) => setReason(e.target.value)} style={sel} data-testid="ir-reason"><option value="">—</option>{REASONS.map((c) => <option key={c} value={c}>{t(`irr.${c}`)}</option>)}</select></Field>
            <Field label={t('ir.inspection')} name="inspectionId"><select value={insId} onChange={(e) => setInsId(e.target.value)} style={sel} data-testid="ir-inspection"><option value="">—</option>{(iq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.docNo} {i.template}</option>)}</select></Field>
            <Field label={t('ir.comments')} name="assessment"><textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} style={{ width: '100%' }} data-testid="ir-comments" /></Field></div></div>)}
      <DocBar kind="/inspection-requests" x={x} printName={`${x.docNo.replaceAll('/', '-')}.pdf`} beforeDecide={x.assess ? before : null} />
    </div>
  );
}
export default function InspectionRequestsPage() {
  const t = useT('qa');
  const common = useT('common');
  usePageTitle(t('ir.title'));
  const sp = useSearch();
  const id = Number(sp.get('id')) || null;
  const session = useSession();
  const permissions = session.data?.permissions ?? [];
  const canCreate = permissions.includes('qa.inspection_request.create');
  const canExport = permissions.includes('qa.inspection_request.export');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  const exportRegister = async () => {
    setExporting(true);
    setExportError(false);
    try {
      await qa.exportFile('/inspection-requests/export', 'inspection-requests.csv');
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };

  if (id) return <section aria-labelledby="ir-h"><Request key={id} id={id} canCreate={canCreate} /></section>;
  return (
    <section className="qa-inspection-requests" aria-labelledby="irl-h" data-testid="qa-irs">
      <PageHeader id="irl-h" title={t('ir.title')} subtitle={t('ir.intro')} />
      <div className="actions-row no-print">
        {canCreate && <Link className="btn" style={touch} to="/qa/inspection-requests/new">{t('ir.raise')}</Link>}
        <Link className="btn" style={touch} to="/qa/ir-analysis">{t('ira.title')}</Link>
        {canExport && <button type="button" className="btn" style={touch} disabled={exporting} aria-busy={exporting} onClick={exportRegister} data-testid="ir-export">
          {exporting ? common('working') : t('export')}
        </button>}
      </div>
      {exportError && <p className="field-error" role="alert">{t('exportFailed')}</p>}
      <ListReport
        address listCode="qa.inspection_requests" endpoint="/qa/inspection-requests" exportEndpoint="/ui/lists/qa.inspection_requests/export"
        exportPermission="qa.inspection_request.export" title={t('ir.title')} session={session.data} permission="qa.inspection_request.view"
        rowHref={(r) => `/qa/inspection-requests?id=${r.id}`} onOpen={(r) => navigateTo(`/qa/inspection-requests?id=${r.id}`)}
        cardFields={['docNo', 'activity', 'requestedFor', 'status']} statusKey="status" dateKey="requestedFor"
        empty={{ title: t('ir.emptyTitle'), text: t('ir.emptyBody') }}
      />
    </section>
  );
}

export function IrRaisePage() {
  const sp = useSearch();
  const re = Number(sp.get('reinspectionOfId')) || null;
  return <RaiseForm key={re ?? 'new'} re={re} />;
}

function RaiseForm({ re }) {
  const t = useT('qa');
  const common = useT('common');
  usePageTitle(t('ir.raise'));
  const { error, setError, run, busy } = useRunner();
  const attempt = useRef(null);
  const [f, setF] = useState(() => ({
    projectId: '', siteId: '', plannedPointId: '', activityId: '', pointType: 'HOLD', description: '',
    requestedFor: todayIst(), consultantRequired: false, reinspectionOfId: re ? String(re) : '',
  }));
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const oq = useQuery({
    queryKey: ['qa', 'ir-options'],
    queryFn: () => qa.get('/inspection-requests/options'),
    retry: false,
  });
  const pq = useQuery({
    queryKey: ['qa', 'ir-options', f.projectId],
    queryFn: () => qa.get(`/inspection-requests/options?projectId=${f.projectId}`),
    enabled: Boolean(f.projectId),
    retry: false,
  });
  const o = pq.data ?? oq.data;
  const projects = oq.data?.projects ?? [];
  const rejected = (o?.rejected ?? []).filter((r) => projects.some((p) => p.id === r.projectId));
  const source = rejected.find((r) => String(r.id) === f.reinspectionOfId);
  const projectId = f.projectId || (source ? String(source.projectId) : '');
  const points = (o?.points ?? []).filter((p) => String(p.projectId) === projectId);
  const sites = (o?.sites ?? []).filter((p) => String(p.projectId) === projectId);
  const activities = (o?.activities ?? []).filter((a) => String(a.projectId) === projectId);
  const needsDescription = !re && !f.plannedPointId;
  const labels = {
    projectId: t('project'), siteId: t('site'), plannedPointId: t('ir.point'), activityId: t('ir.activity'),
    requestedFor: t('ir.wantedFor'), reinspectionOfId: t('ir.reinspectionOf'), description: t('ir.what'),
  };
  const send = async (event) => {
    event.preventDefault();
    if (busy || attempt.current?.pending) return;
    const fields = {};
    if (!projectId) fields.projectId = t('form.required');
    if (re && (!source || String(source.projectId) !== projectId)) fields.reinspectionOfId = t('ir.reinspectionUnavailable');
    if (!re && !f.plannedPointId && !f.activityId) fields.activityId = t('form.required');
    if (needsDescription && !f.description.trim()) fields.description = t('form.required');
    if (!f.requestedFor || f.requestedFor < todayIst()) fields.requestedFor = t('ir.dateRequired');
    if (Object.keys(fields).length) { setError({ fields }); return; }

    const body = {
      projectId: Number(projectId), siteId: f.siteId ? Number(f.siteId) : null,
      plannedPointId: f.plannedPointId ? Number(f.plannedPointId) : null, activityId: f.activityId ? Number(f.activityId) : null,
      pointType: f.pointType, description: f.description || null, requestedFor: f.requestedFor,
      consultantRequired: f.consultantRequired, reinspectionOfId: source?.id ?? null, submit: true,
    };
    const fingerprint = JSON.stringify(body);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: globalThis.crypto.randomUUID() };
    const request = attempt.current;
    request.pending = true;
    try {
      const d = await run(() => qa.make('/inspection-requests', body, request.key), t('saved'));
      if (d) navigateTo(`/qa/inspection-requests?id=${d.id}`);
    } finally {
      request.pending = false;
    }
  };

  if (oq.error?.status === 403 || pq.error?.status === 403) return <NoPermission what={t('ir.raise')} permission="qa.inspection_request.create" />;
  return (
    <section aria-labelledby="irr-h" data-testid="qa-ir-raise">
      <PageHeader id="irr-h" title={t('ir.raise')} subtitle={<Link to="/qa/inspection-requests">{t('ir.title')}</Link>} />
      {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
      {pq.isError && <ErrorState error={pq.error} onRetry={pq.refetch} />}
      {oq.isPending && <Skeleton label={t('ir.raise')} rows={4} />}
      {o && !projects.length && <p className="mdm-banner" role="status">{t('form.noProjects')}</p>}
      {o && projects.length > 0 && (
        <form noValidate onChangeCapture={() => setError(null)} onSubmit={send} aria-labelledby="irr-h" aria-busy={busy}>
          <ErrorSummary formError={error?.form ? error : null} errors={error?.fields} labelOf={(name) => labels[name] ?? name} />
          <fieldset disabled={busy} style={{ minWidth: 0, border: 0, margin: 0, padding: 0 }}>
            <FormSection title={t('ir.details')} id="irr-details">
              <Field label={labels.projectId} name="projectId" error={error}>
                <select id={fieldId('projectId')} required value={projectId} onChange={(e) => {
                  const next = e.target.value;
                  setF((s) => ({ ...s, projectId: next, siteId: '', plannedPointId: '', activityId: '', reinspectionOfId: '' }));
                }} style={touch} data-testid="irr-project">
                  <option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
                </select>
              </Field>
              <Field label={labels.siteId} name="siteId" error={error}>
                <select id={fieldId('siteId')} disabled={!projectId} value={f.siteId} onChange={(e) => set('siteId', e.target.value)} style={touch}>
                  <option value="">—</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
                </select>
              </Field>
              {!re && <Field label={labels.plannedPointId} name="plannedPointId" error={error}>
                <select id={fieldId('plannedPointId')} disabled={!projectId} value={f.plannedPointId} onChange={(e) => {
                  const point = e.target.value;
                  setF((s) => ({ ...s, plannedPointId: point, activityId: '' }));
                }} style={touch} data-testid="irr-point">
                  <option value="">{t('ir.noPoint')}</option>{points.map((p) => <option key={p.id} value={p.id}>{p.activity} · {p.stepCode} ({t(`pt.${p.pointType}`)})</option>)}
                </select>
              </Field>}
              {!re && !f.plannedPointId && <>
                <Field label={labels.activityId} name="activityId" error={error}>
                  <select id={fieldId('activityId')} required disabled={!projectId || !pq.data} value={f.activityId} onChange={(e) => set('activityId', e.target.value)} style={touch} data-testid="irr-activity">
                    <option value="">—</option>{activities.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                  </select>
                </Field>
                <Field label={t('ir.pointType')} name="pointType" error={error}>
                  <select value={f.pointType} onChange={(e) => set('pointType', e.target.value)} style={touch}>{['HOLD', 'WITNESS', 'REVIEW', 'SURVEILLANCE'].map((p) => <option key={p} value={p}>{t(`pt.${p}`)}</option>)}</select>
                </Field>
              </>}
              {re && <Field label={labels.reinspectionOfId} name="reinspectionOfId" error={error}>
                <select id={fieldId('reinspectionOfId')} required value={source?.id ?? ''} onChange={(e) => set('reinspectionOfId', e.target.value)} style={touch} data-testid="irr-rejected">
                  <option value="">—</option>{rejected.filter((r) => !projectId || String(r.projectId) === projectId).map((r) => <option key={r.id} value={r.id}>{r.docNo} {r.description}</option>)}
                </select>
              </Field>}
              <Field label={labels.description} name="description" error={error}>
                <input id={fieldId('description')} required={needsDescription} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={500} style={touch} data-testid="irr-description" />
              </Field>
              <Field label={labels.requestedFor} name="requestedFor" error={error}>
                <input id={fieldId('requestedFor')} type="date" required value={f.requestedFor} min={todayIst()} onChange={(e) => set('requestedFor', e.target.value)} style={touch} data-testid="irr-date" />
              </Field>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 'var(--erp-target-large)' }}>
                <input type="checkbox" checked={f.consultantRequired} onChange={(e) => set('consultantRequired', e.target.checked)} style={{ minWidth: 24, minHeight: 24 }} data-testid="irr-consultant" />{t('ir.consultantNeeded')}
              </label>
            </FormSection>
            <div className="actions-row">
              <button type="submit" className="btn btn-primary" style={touch} disabled={busy} data-testid="irr-send">{busy ? common('working') : t('ir.sendRequest')}</button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
