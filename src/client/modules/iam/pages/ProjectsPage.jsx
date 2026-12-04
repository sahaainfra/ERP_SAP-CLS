import { useRef, useState } from 'react';
import { formatDate } from '../../../platform/format.js';
import { FormDialog, QueryState, can, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useOrgDeactivate, useOrgItem, useOrgUpdate, useProjectStatus, useRequestActivation, useRequestGeofence } from '../api/org.js';
import GeofenceEditor from '../components/GeofenceEditor.jsx';
import { AssignDialog, HistoryPanel, ReasonDialog, RequestsPanel } from '../components/ObjectPanels.jsx';
import OrgList, { FieldInput, StatusChip, labelOf, readForm } from '../components/OrgList.jsx';
import { useAccess } from '../../../platform/access/Can.jsx';
import { canWith } from '../../../platform/access/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';
import './OrganisationPage.css';

/**
 * What the person may do here (part 02.04): a role held for one project lets them work on that project only, so a button for a record
 * asks about the record, and a button that adds a company-level record asks about the whole company. Without the role engine, the session.
 */
function useMay(session) {
  const access = useAccess();
  return {
    on: (permission, record) => (access ? canWith(access, permission, record) : can(session, permission)),
    company: (permission) => (access ? access.companyWide.includes(permission) : can(session, permission)),
  };
}

const PROJECT_TYPES = [['BUILDING', 'Building'], ['ROAD', 'Road'], ['BRIDGE', 'Bridge'], ['INDUSTRIAL', 'Industrial'], ['EPC', 'EPC'], ['WATER', 'Water'], ['RAIL', 'Rail'], ['OTHER', 'Other']];
const SITE_TYPES = [['SITE', 'Site'], ['CAMP', 'Camp'], ['STORE', 'Store'], ['PLANT', 'Plant'], ['OFFICE', 'Office']];

const PROJECT_FIELDS = [
  { name: 'code', label: 'Code', type: 'text', required: true, max: 30 }, { name: 'name', label: 'Name', type: 'text', required: true, max: 160 },
  { name: 'type', label: 'Type', type: 'select', options: PROJECT_TYPES, required: true }, { name: 'branchId', label: 'Branch', type: 'ref', ref: 'branches' },
  { name: 'clientName', label: 'Client', type: 'text', max: 160, hint: 'Linked to the customer master later' }, { name: 'startDate', label: 'Start date', type: 'date' }, { name: 'endDate', label: 'End date', type: 'date' },
  { name: 'pmUserId', label: 'Project manager (first assignment)', type: 'user', createOnly: true },
];
const SITE_FIELDS = [
  { name: 'code', label: 'Code', type: 'text', required: true, max: 30 }, { name: 'name', label: 'Name', type: 'text', required: true, max: 160 },
  { name: 'siteType', label: 'Site type', type: 'select', options: SITE_TYPES, required: true, default: 'SITE' }, { name: 'address', label: 'Address', type: 'textarea' },
  { name: 'workingStart', label: 'Working hours from', type: 'time' }, { name: 'workingEnd', label: 'Working hours to', type: 'time' }, { name: 'timezone', label: 'Time zone', type: 'text', max: 60, default: 'Asia/Kolkata' },
  { name: 'inChargeUserId', label: 'Site in-charge (first assignment)', type: 'user', createOnly: true },
];

const PROJECT_COLUMNS = [
  { key: 'code', label: 'Code', sort: 'code' }, { key: 'name', label: 'Name', sort: 'name' }, { key: 'type', label: 'Type', render: (r) => labelOf(PROJECT_TYPES, r.type), text: (r) => r.type, sort: 'type' },
  { key: 'branchName', label: 'Branch' }, { key: 'clientName', label: 'Client' }, { key: 'pmName', label: 'Project manager' }, { key: 'startDate', label: 'Start', render: (r) => (r.startDate ? formatDate(r.startDate) : ''), text: (r) => r.startDate, sort: 'startDate' },
  { key: 'siteCount', label: 'Sites' }, { key: 'status', label: 'Status', sort: 'status' },
];
const SITE_COLUMNS = [
  { key: 'code', label: 'Code', sort: 'code' }, { key: 'name', label: 'Name', sort: 'name' }, { key: 'siteType', label: 'Type', render: (r) => labelOf(SITE_TYPES, r.siteType), text: (r) => r.siteType, sort: 'type' },
  { key: 'address', label: 'Address' }, { key: 'inChargeName', label: 'In-charge' }, { key: 'geofence', label: 'Geofence', render: (r) => (r.geofence.type === 'NONE' ? 'None' : r.geofence.type === 'CIRCLE' ? `Circle ${r.geofence.radiusM} m` : 'Polygon'), text: (r) => r.geofence.type },
  { key: 'status', label: 'Status', sort: 'status' },
];

const Row = ({ label, children }) => <div className="kv"><dt>{label}</dt><dd>{children || '-'}</dd></div>;
const TABS = { project: [['details', 'Details'], ['sites', 'Sites'], ['approvals', 'Approvals'], ['timeline', 'Timeline']], site: [['details', 'Details'], ['geofence', 'Geofence'], ['approvals', 'Approvals'], ['timeline', 'Timeline']] };

function Tabs({ kind, tab, setTab }) {
  const sections = TABS[kind];
  function move(event) {
    const index = sections.findIndex(([id]) => id === tab);
    const last = sections.length - 1;
    const next = { ArrowLeft: (index + last) % sections.length, ArrowRight: (index + 1) % sections.length, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setTab(sections[next][0]);
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
  }
  return (
    <div onKeyDown={move} role="tablist" aria-label={`${kind} sections`} className="actions">
      {sections.map(([id, label]) => (
        <button key={id} type="button" role="tab" id={`otab-${id}`} aria-controls="project-object-panel" tabIndex={tab === id ? 0 : -1} aria-selected={tab === id} className={`btn${tab === id ? ' btn-primary' : ''}`} onClick={() => setTab(id)}>{label}</button>
      ))}
    </div>
  );
}

function EditDialog({ dialogRef, entity, row, fields, onDone }) {
  const update = useOrgUpdate(entity);
  const [error, setError] = useState(null);
  return (
    <FormDialog
      dialogRef={dialogRef}
      title={`Edit ${row?.code ?? ''}`}
      error={error}
      busy={update.isPending}
      onSubmit={async (f) => {
        setError(null);
        try {
          await update.mutateAsync({ id: row.id, version: row.version, ...readForm(f, fields, { creating: false }), reason: String(f.get('reason')) });
          dialogRef.current?.close();
          onDone('Saved.');
        } catch (err) {
          setError(errorInfo(err));
        }
      }}
    >
      <div key={`${row?.id}-${row?.version}`} className="form-grid">{fields.filter((s) => !s.createOnly).map((s) => <FieldInput key={s.name} spec={s} row={row} error={error} />)}</div>
    </FormDialog>
  );
}

function ProjectObject({ id, session, back, openSite }) {
  const t = useT('iam');
  const q = useOrgItem('projects', id);
  const [tab, setTab] = useState('details');
  const [notice, setNotice] = useState('');
  const edit = useRef(null);
  const assign = useRef(null);
  const activation = useRef(null);
  const statusDialog = useRef(null);
  const [move, setMove] = useState(null);
  const status = useProjectStatus();
  const request = useRequestActivation('projects');
  const p = q.isError ? undefined : q.data;
  const may = useMay(session);
  const manage = may.on('org.project.manage', { projectId: id });
  const moves = { ACTIVE: [['ON_HOLD', 'Put on hold'], ['COMPLETED', 'Mark completed']], ON_HOLD: [['ACTIVE', 'Resume'], ['COMPLETED', 'Mark completed']], COMPLETED: [['CLOSED', 'Close']] }[p?.status] ?? [];
  return (
    <section className="organisation-report projects-report" aria-labelledby="page-title">
      <nav aria-label={t('projects.breadcrumb')} className="breadcrumb"><a href="#back" onClick={(e) => { e.preventDefault(); back(); }}>{t('projects.projects')}</a> &rsaquo; {p?.code ?? '...'}</nav>
      <QueryState query={q} what="the project" permission="org.view" />
      {p && (
        <>
          <PageHeader id="page-title" title={<>{p.code} <span className="muted">{p.name}</span> <StatusChip status={p.status} /></>} actions={<><div className="actions">
              {manage && p.status !== 'CLOSED' && <button type="button" className="btn" onClick={() => edit.current?.showModal()}>{t('projects.edit')}</button>}
              {manage && p.status !== 'CLOSED' && <button type="button" className="btn" onClick={() => assign.current?.showModal()}>{t('projects.changeManager')}</button>}
              {manage && p.status === 'DRAFT' && <button type="button" className="btn btn-primary" onClick={() => activation.current?.showModal()}>{t('projects.requestActivation')}</button>}
              {manage && moves.map(([to, label]) => <button key={to} type="button" className="btn" onClick={() => { setMove({ to, label }); statusDialog.current?.showModal(); }}>{label}</button>)}
            </div></>} />
          <KpiRow>
            <div className="tile"><span className="tile-value">{p.siteCount}</span><span className="tile-label">{t('projects.sites')}</span></div>
            <div className="tile"><span className="tile-value">{p.pmName ?? t('projects.vacant')}</span><span className="tile-label">{t('projects.projectManager')}</span></div>
            <div className="tile"><span className="tile-value">{p.startDate ? formatDate(p.startDate) : '-'}</span><span className="tile-label">{t('projects.start')}</span></div>
            <div className="tile"><span className="tile-value">{p.endDate ? formatDate(p.endDate) : '-'}</span><span className="tile-label">{t('projects.end')}</span></div>
          </KpiRow>
          <p role="status" className="notice" data-testid="object-notice">{notice}</p>
          <Tabs kind="project" tab={tab} setTab={setTab} />
          <div id="project-object-panel" role="tabpanel" aria-labelledby={`otab-${tab}`}>
            {tab === 'details' && (
              <dl className="kv-list">
                <Row label={t('projects.type')}>{labelOf(PROJECT_TYPES, p.type)}</Row><Row label={t('projects.branch')}>{p.branchName}</Row><Row label={t('projects.client')}>{p.clientName}</Row>
                <Row label={t('projects.projectManager')}>{p.pmName}</Row><Row label={t('projects.createdBy')}>{p.createdBy}</Row>
              </dl>
            )}
            {tab === 'sites' && <OrgList reportScope={t('projects.projectScope', { code: p.code })} entity="sites" title={t('projects.sites')} noun="site" newLabel="New site" columns={SITE_COLUMNS} fields={SITE_FIELDS} fixedFilters={{ projectId: String(p.id) }} defaults={{ projectId: p.id }} controlled canManage={may.on('org.site.manage', { projectId: id }) && p.status !== 'CLOSED'} onOpen={(r) => openSite(r.id)} hint="A site belongs to exactly one project. A new site is a draft until it is activated through approval." />}
            {tab === 'approvals' && <RequestsPanel entity="projects" id={p.id} />}
            {tab === 'timeline' && <HistoryPanel entity="projects" id={p.id} canManage={manage} />}
          </div>
          <EditDialog dialogRef={edit} entity="projects" row={p} fields={PROJECT_FIELDS} onDone={setNotice} />
          <AssignDialog dialogRef={assign} entity="projects" row={p} role="PROJECT_MANAGER" onDone={setNotice} />
          <ReasonDialog dialogRef={activation} title={`Request activation of ${p.code}`} submitLabel="Send request" onDone={() => setNotice('The activation request was sent to the project director.')} onRun={(reason) => request.mutateAsync({ id: p.id, reason })}>
            <p className="muted">{t('projects.theProjectDirectorApproves')}</p>
          </ReasonDialog>
          <ReasonDialog dialogRef={statusDialog} title={`${move?.label ?? ''} ${p.code}`} submitLabel={move?.label} onDone={() => setNotice(`The project is now ${labelOf([], move?.to).toLowerCase()}.`)} onRun={(reason) => status.mutateAsync({ id: p.id, status: move.to, reason, version: p.version })}>
            <p className="muted">{t('projects.completingOrClosingA')}</p>
          </ReasonDialog>
        </>
      )}
    </section>
  );
}

function SiteObject({ id, session, back, openProject }) {
  const t = useT('iam');
  const q = useOrgItem('sites', id);
  const [tab, setTab] = useState('details');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState(null);
  const edit = useRef(null);
  const assign = useRef(null);
  const activation = useRef(null);
  const deactivate = useRef(null);
  const geofenceRequest = useRef(null);
  const update = useOrgUpdate('sites');
  const request = useRequestActivation('sites');
  const stop = useOrgDeactivate('sites');
  const geofence = useRequestGeofence();
  const [saveError, setSaveError] = useState(null);
  const s = q.isError ? undefined : q.data;
  const may = useMay(session);
  const manage = may.on('org.site.manage', { siteId: id, projectId: s?.projectId });
  const mayRequest = may.on('org.geofence.request', { siteId: id, projectId: s?.projectId });
  const value = draft ?? s?.geofence;
  const dirty = s && draft && JSON.stringify(draft) !== JSON.stringify(s.geofence);
  const valid = Boolean(draft && draft.type !== 'NONE') || draft?.type === 'NONE';

  const saveDirect = async () => {
    setSaveError(null);
    try {
      await update.mutateAsync({ id: s.id, version: s.version, geofenceType: draft.type, latitude: draft.latitude ?? null, longitude: draft.longitude ?? null, geofenceRadiusM: draft.radiusM ?? null, geofencePolygon: draft.polygon ?? null });
      setDraft(null);
      setNotice('The geofence was saved.');
    } catch (err) {
      setSaveError(errorInfo(err));
    }
  };
  return (
    <section className="organisation-report projects-report" aria-labelledby="page-title">
      <nav aria-label={t('projects.breadcrumb')} className="breadcrumb"><a href="#back" onClick={(e) => { e.preventDefault(); back(); }}>{t('projects.projects')}</a> &rsaquo; {s ? <a href="#project" onClick={(e) => { e.preventDefault(); openProject(s.projectId); }}>{s.projectCode}</a> : '...'} &rsaquo; {s?.code ?? '...'}</nav>
      <QueryState query={q} what="the site" permission="org.view" />
      {s && (
        <>
          <PageHeader id="page-title" title={<>{s.code} <span className="muted">{s.name}</span> <StatusChip status={s.status} /></>} actions={<><div className="actions">
              {manage && s.status !== 'INACTIVE' && <button type="button" className="btn" onClick={() => edit.current?.showModal()}>{t('projects.edit')}</button>}
              {manage && s.status !== 'INACTIVE' && <button type="button" className="btn" onClick={() => assign.current?.showModal()}>{t('projects.changeInCharge')}</button>}
              {manage && ['DRAFT', 'INACTIVE'].includes(s.status) && <button type="button" className="btn btn-primary" onClick={() => activation.current?.showModal()}>{t('projects.requestActivation')}</button>}
              {manage && s.status !== 'INACTIVE' && <button type="button" className="btn" onClick={() => deactivate.current?.showModal()}>{t('projects.deactivate')}</button>}
            </div></>} />
          <KpiRow>
            <div className="tile"><span className="tile-value">{s.inChargeName ?? t('projects.vacant')}</span><span className="tile-label">{t('projects.inCharge')}</span></div>
            <div className="tile"><span className="tile-value">{s.geofence.type === 'NONE' ? t('projects.none') : s.geofence.type === 'CIRCLE' ? `${s.geofence.radiusM} m circle` : t('projects.polygon')}</span><span className="tile-label">{t('projects.geofence')}</span></div>
            <div className="tile"><span className="tile-value">{s.workingStart && s.workingEnd ? `${s.workingStart} - ${s.workingEnd}` : '-'}</span><span className="tile-label">{t('projects.workingHours')}</span></div>
          </KpiRow>
          <p role="status" className="notice" data-testid="object-notice">{notice}</p>
          <Tabs kind="site" tab={tab} setTab={setTab} />
          <div id="project-object-panel" role="tabpanel" aria-labelledby={`otab-${tab}`}>
            {tab === 'details' && (
              <dl className="kv-list">
                <Row label={t('projects.project')}>{`${s.projectCode} ${s.projectName}`}</Row><Row label={t('projects.type')}>{labelOf(SITE_TYPES, s.siteType)}</Row><Row label={t('projects.address')}>{s.address}</Row>
                <Row label={t('projects.centre')}>{s.latitude != null ? `${s.latitude}, ${s.longitude}` : ''}</Row><Row label={t('projects.timeZone')}>{s.timezone}</Row><Row label={t('projects.createdBy')}>{s.createdBy}</Row>
              </dl>
            )}
            {tab === 'geofence' && (
              <>
                <p className="muted">
                  {s.status === 'DRAFT' ? t('projects.aDraftSiteTakes') : t('projects.theGeofenceOfAn')}
                </p>
                <GeofenceEditor key={`${s.id}-${s.version}`} value={value} onChange={setDraft} readOnly={!(s.status === 'DRAFT' ? manage : mayRequest)} />
                {saveError && <p className="field-error" role="alert">{saveError.form}</p>}
                <div className="actions">
                  {s.status === 'DRAFT' && manage && <button type="button" className="btn btn-primary" disabled={!dirty || !valid || update.isPending} onClick={saveDirect}>{t('projects.saveGeofence')}</button>}
                  {s.status !== 'DRAFT' && mayRequest && <button type="button" className="btn btn-primary" disabled={!dirty || !valid} onClick={() => geofenceRequest.current?.showModal()}>{t('projects.requestGeofenceChange')}</button>}
                  {dirty && <button type="button" className="btn" onClick={() => setDraft(null)}>{t('projects.discardChanges')}</button>}
                </div>
              </>
            )}
            {tab === 'approvals' && <RequestsPanel entity="sites" id={s.id} />}
            {tab === 'timeline' && <HistoryPanel entity="sites" id={s.id} canManage={manage} />}
          </div>
          <EditDialog dialogRef={edit} entity="sites" row={s} fields={SITE_FIELDS} onDone={setNotice} />
          <AssignDialog dialogRef={assign} entity="sites" row={s} role="IN_CHARGE" onDone={setNotice} />
          <ReasonDialog dialogRef={activation} title={`Request activation of ${s.code}`} submitLabel="Send request" onDone={() => setNotice('The activation request was sent to the project director.')} onRun={(reason) => request.mutateAsync({ id: s.id, reason })}>
            <p className="muted">{t('projects.theProjectDirectorApproves2')}</p>
          </ReasonDialog>
          <ReasonDialog dialogRef={deactivate} title={`Deactivate site ${s.code}`} submitLabel="Deactivate" onDone={() => setNotice('The site is now inactive.')} onRun={(reason) => stop.mutateAsync({ id: s.id, version: s.version, reason })}>
            <p className="muted">{t('projects.aSiteWithOpen')}</p>
          </ReasonDialog>
          <ReasonDialog dialogRef={geofenceRequest} title={`Request a geofence change for ${s.code}`} submitLabel="Send request" onDone={() => { setDraft(null); setNotice('The geofence change was sent to the system administrator for approval.'); setTab('approvals'); }}
            onRun={(reason) => geofence.mutateAsync({ id: s.id, reason, geofence: { type: draft.type, latitude: draft.latitude ?? null, longitude: draft.longitude ?? null, radiusM: draft.radiusM ?? null, polygon: draft.polygon ?? null } })}>
            <p className="muted">{t('projects.theSystemAdministratorDecides')}</p>
          </ReasonDialog>
        </>
      )}
    </section>
  );
}

export default function ProjectsPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('projects.projectsSites'));
  const [sel, setSel] = useState(null);
  const may = useMay(session);
  const scope = t('organisation.companyScope', { id: session.companyId });
  if (sel?.kind === 'project') return <ProjectObject id={sel.id} session={session} back={() => setSel(null)} openSite={(id) => setSel({ kind: 'site', id })} />;
  if (sel?.kind === 'site') return <SiteObject id={sel.id} session={session} back={() => setSel(null)} openProject={(id) => setSel({ kind: 'project', id })} />;
  return (
    <section className="organisation-report projects-report" aria-labelledby="page-title">
      <nav aria-label={t('projects.breadcrumb')} className="breadcrumb">{t('projects.administrationProjects')}</nav>
      <PageHeader id="page-title" title={t('projects.projectsSites')} />
      <section aria-labelledby="projects-heading">
        <h2 id="projects-heading">{t('projects.projects')}</h2>
        <OrgList reportScope={scope} entity="projects" title={t('projects.projects')} noun="project" columns={PROJECT_COLUMNS} fields={PROJECT_FIELDS} controlled canManage={may.company('org.project.manage')} onOpen={(r) => setSel({ kind: 'project', id: r.id })} filters={[{ name: 'type', label: 'Type', options: PROJECT_TYPES }]}
          hint="The basic project master. A new project is a draft until the project director and project control approve it; later parts enrich it." />
      </section>
      <section aria-labelledby="sites-heading">
        <h2 id="sites-heading">{t('projects.sites')}</h2>
        <OrgList reportScope={scope} entity="sites" title={t('projects.sites')} noun="site" columns={[{ key: 'code', label: 'Code', sort: 'code' }, { key: 'projectCode', label: 'Project' }, ...SITE_COLUMNS.slice(1)]} fields={SITE_FIELDS} controlled canManage={false} onOpen={(r) => setSel({ kind: 'site', id: r.id })} filters={[{ name: 'siteType', label: 'Type', options: SITE_TYPES }]} hint="Sites in your project scope. Add a site from its project." />
      </section>
    </section>
  );
}
