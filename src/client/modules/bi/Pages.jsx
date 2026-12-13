import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { can, Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { bi, downloadProjectStatus } from './api.js';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { FormErrors, check, summary, useAct } from './biParts.jsx';

// The lifecycle states, the columns and the health of the Project Status report, shared by the catalogue (P728) and the builder (P730). P730:
// their words are the catalogue's (English and Hindi); a label the server sends is kept where the catalogue has no word for its code.
const STATES = ['SETUP', 'MOBILISATION', 'EXECUTION', 'SUSPENDED', 'SUBSTANTIALLY_COMPLETE', 'DLP', 'CLOSED', 'ARCHIVED'];
const statusKeys = ['code', 'name', 'stateLabel', 'statusLabel', 'health'];
const query = (state, page) => ({ page, ...(state ? { 'filter[state]': state } : {}) });
const HEALTH = ['NONE', 'RED', 'AMBER', 'GREEN'];
/** The catalogue's word for a code, or the server's label when it has none. */
const wordOf = (t, prefix, code, fallback) => { const k = `${prefix}.${code}`; const v = t(k); return v === k ? (fallback ?? code) : v; };
const statesOf = (t) => STATES.map((s) => [s, t(`pages.state.${s}`)]);
const columnsOf = (t, keys, server = []) => keys.map((key) => ({ key, label: wordOf(t, 'pages.col', key, server.find((c) => c.key === key)?.label) }));

function Result({ report, columns, onPage }) {
  const t = useT('bi');
  if (report.isPending) return <Skeleton label={t('pages.reportResults')} />;
  if (report.error?.status === 403) return <NoPermission what={t('pages.theReport')} permission="proj.project.view" />;
  if (report.error) return <ErrorState error={report.error} onRetry={report.refetch} />;
  const { data, meta } = report.data;
  if (!data.length) return <EmptyState title={t('pages.noMatchingProjects')} message={t('pages.noMatchingProjectsBody')} />;
  return (
    <>
      <CardGrid testid="bi-results">
        {data.map((row, index) => (
          <Card key={row.projectId ?? index} title={row.name}>
            <dl>
              {columns.filter(({ key }) => key !== 'name').map(({ key, label }) => (
                <div key={key}><dt>{label}</dt><dd>{key === 'health' && HEALTH.includes(row[key]) ? t(`pages.health.${row[key]}`) : row[key]}</dd></div>
              ))}
            </dl>
          </Card>
        ))}
      </CardGrid>
      <nav className="actions-row" aria-label={t('pages.reportResultsPagination')}>
        <button type="button" className="btn" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>{t('pages.previous')}</button>
        <span>{t('pages.pageOf', { page: meta.page ?? '', totalPages: meta.totalPages ?? '' })} · {meta.total}{' '}{t('pages.projects')}</span>
        <button type="button" className="btn" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>{t('pages.next')}</button>
      </nav>
    </>
  );
}

export function LifecycleFilter({ state, onChange, options }) {
  const t = useT('bi');
  return <Field name="bi-state" label={t('pages.lifecycleState')}>
    <select value={state} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('pages.allStates')}</option>
      {(options ?? statesOf(t)).map(([value, label]) => <option key={value} value={value}>{wordOf(t, 'pages.state', value, label)}</option>)}
    </select>
  </Field>;
}

// P728: the catalogue says how many reports the role may open and what the search found, with a way to clear it; a role with none is told so;
// a company without the catalogue (flag or gates) is told it is not available, not "something went wrong". The Project Status report says its
// filter, the projects it counts and when it was read; a filter with no project offers all states; the export shows that it runs and says what
// it downloaded or queued, or what refused it (the shared runner of biParts). The lifecycle filter and the result cards are the builder's too.
export function ReportCatalogue({ session }) {
  const t = useT('bi');
  const { dateTime } = useFormat();
  usePageTitle(t('pages.reportCatalogue'));
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [format, setFormat] = useState('csv');
  const [search, setSearch] = useState('');
  const params = query(state, page);
  const catalogue = useQuery({ queryKey: ['bi', 'catalogue'], queryFn: bi.catalogue, retry: false });
  const needle = search.trim().toLocaleLowerCase();
  const matches = catalogue.data?.filter(({ title }) => title.toLocaleLowerCase().includes(needle)) ?? [];
  const projectStatus = matches.find(({ code }) => code === 'project-status');
  const ownerReports = matches.filter(({ route }) => route);
  const report = useQuery({ queryKey: ['bi', 'report', params], queryFn: () => bi.report(params), enabled: Boolean(projectStatus), retry: false });
  const exp = useAct(); const [exported, setExported] = useState(null);
  const total = report.data?.meta?.total;
  const stateLabel = state ? wordOf(t, 'pages.state', state) : null;
  const download = async () => {
    setExported(null);
    const queued = await exp.go(() => downloadProjectStatus({ ...(state ? { 'filter[state]': state } : {}), format }));
    if (queued != null) setExported({ queued, text: t('pages.exportedOf', { n: total ?? 0, format: format.toUpperCase(), filter: stateLabel ?? t('pages.allStates') }) });
  };
  const clearSearch = <button type="button" className="btn" onClick={() => setSearch('')} data-testid="rc-clear">{t('pages.clearSearch')}</button>;
  const allStates = <button type="button" className="btn" onClick={() => { setState(''); setPage(1); }} data-testid="rc-all-states">{t('pages.showAllStates')}</button>;
  const unavailable = catalogue.error?.status === 404;
  return <section aria-labelledby="rc-h" className="fin-page fin-masters bi-rc" data-testid="bi-reports">
    <PageHeader id="rc-h" title={t('pages.reportCatalogue')} />
    {catalogue.isPending && <Skeleton label={t('pages.reportCatalogue2')} />}
    {unavailable && <div data-testid="bi-missing"><EmptyState title={t('pages.unavailable')} message={t('pages.unavailableBody')} /></div>}
    {catalogue.error && !unavailable && <ErrorState error={catalogue.error} onRetry={catalogue.refetch} />}
    {catalogue.isSuccess && <p className="muted" data-testid="rc-scope">{needle
      ? t('pages.scopeSearch', { n: matches.length, total: catalogue.data.length, q: search.trim() })
      : t('pages.scope', { n: catalogue.data.length })}</p>}
    {Boolean(catalogue.data?.length) && <div className="actions-row" data-testid="rc-filters">
      <Field name="bi-search" label={t('pages.findAReport')}>
        <input type="search" maxLength={80} value={search} onChange={(event) => setSearch(event.target.value)} data-testid="rc-search" />
      </Field>
      {needle && clearSearch}
    </div>}
    {catalogue.isSuccess && !catalogue.data.length && <EmptyState title={t('pages.noReportsForRole')} message={t('pages.noReportsForRoleBody')} />}
    {catalogue.isSuccess && catalogue.data.length > 0 && !matches.length && <EmptyState title={t('pages.noReportsFound')} message={t('pages.noReportsFoundBody', { q: search.trim() })} action={clearSearch} />}
    {projectStatus && <Section title={projectStatus.title} description={projectStatus.description}>
      <div className="actions-row">
        <LifecycleFilter state={state} onChange={(value) => { setState(value); setPage(1); setExported(null); }} />
        {projectStatus.formats.length > 0 && can(session, 'proj.project.export') && <>
          <Field name="bi-format" label={t('pages.exportFormat')}>
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              {projectStatus.formats.map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}
            </select>
          </Field>
          <button type="button" className="btn" disabled={exp.busy || report.isPending || report.isError} aria-busy={exp.busy || undefined} onClick={download} data-testid="rc-export">{exp.busy ? t('pages.exporting') : t('pages.export')}</button>
        </>}
      </div>
      {report.data && <p className="muted" data-testid="rc-report-scope">{t('pages.reportScope', { n: total, filter: stateLabel ?? t('pages.allStates'), at: dateTime(new Date(report.dataUpdatedAt).toISOString()) })}</p>}
      <FormErrors error={exp.error} testid="rc-export-errors" />
      {exported && <p role="status" data-testid="rc-exported">{exported.queued ? <>{t('pages.theExportIsQueued')}{' '}<Link to="/account/exports">{t('pages.openMyExports')}</Link>.</> : exported.text}</p>}
      {report.data && total === 0 && state ? <EmptyState title={t('pages.noMatchingProjects')} message={t('pages.noMatchingProjectsIn', { filter: stateLabel })} action={allStates} />
        : <Result report={report} columns={columnsOf(t, statusKeys)} onPage={setPage} />}
    </Section>}
    {Boolean(ownerReports.length) && <Section title={t('pages.moduleReports')} description={t('pages.moduleReportsBody')}>
      <ul data-testid="rc-module-reports">{ownerReports.map(({ code, route, title }) => <li key={code}><Link to={route}>{title}</Link></li>)}</ul>
    </Section>}
  </section>;
}

const blank = { name: '', fields: ['code', 'name', 'stateLabel'], state: '', groupBy: '', shared: false, role: '' };
const previewOf = ({ fields, state, groupBy }) => ({
  fields, ...query(state, 1), ...(groupBy ? { groupBy } : {}),
});
const ROLE = /^[A-Z][A-Z0-9-]{1,19}$/;
const rolesOf = (text) => text.split(',').map((r) => r.trim().toUpperCase()).filter(Boolean);

function ProjectCounts({ summary: counts, total }) {
  const t = useT('bi');
  if (!counts?.rows.length) return null;
  return <figure data-testid="rb-counts">
    <figcaption>{counts.groupBy === 'state' ? t('pages.countsByState') : t('pages.countsByStatus')}</figcaption>
    <ul>{counts.rows.map(({ code, label, count }) => {
      const word = counts.groupBy === 'state' ? wordOf(t, 'pages.state', code, label) : label;
      return <li key={code}>
        <span>{word} · {count}{' '}{t('pages.of', { total: total ?? '' })}</span>
        {' '}
        <meter min={0} max={total} value={count} aria-label={word} />
      </li>;
    })}</ul>
  </figure>;
}

// P730: the builder checks what the server checks before it saves (a name, at least one field, the role codes of a shared report) in a summary
// that takes the focus and keeps what was typed; a name already used (409) is said at the name; a report changed elsewhere (409) offers to
// reload it; a delete asks first; the preview says its projects, its filter and when it was read, and a state with no project offers all
// states; the export shows that it runs and says what it downloaded or queued (the shared runner of biParts). The saved report that is open is
// marked in the list.
export function ReportBuilder({ session }) {
  const t = useT('bi'); const tf = useT('fin'); const { dateTime } = useFormat();
  usePageTitle(t('pages.reportBuilder'));
  const [form, setForm] = useState(blank);
  const [active, setActive] = useState(null);
  const [notice, setNotice] = useState('');
  const [format, setFormat] = useState('csv');
  const [asking, setAsking] = useState(false);
  const [exported, setExported] = useState(null);
  const dataset = useQuery({ queryKey: ['bi', 'dataset'], queryFn: bi.dataset, retry: false });
  const saved = useQuery({ queryKey: ['bi', 'saved'], queryFn: bi.saved, enabled: Boolean(dataset.data), retry: false });
  const report = useQuery({ queryKey: ['bi', 'preview', active], queryFn: () => bi.preview(active), enabled: Boolean(active), retry: false });
  const save = useAct(); const remove = useAct(); const exp = useAct();
  const shareAllowed = can(session, 'ui.view.share');
  const columns = dataset.data ? columnsOf(t, dataset.data.columns.map(({ key }) => key), dataset.data.columns) : [];
  const update = (field, value) => setForm((prior) => ({ ...prior, [field]: value }));
  const reset = () => { save.setError(null); remove.setError(null); exp.setError(null); setExported(null); setAsking(false); };
  const problems = (needName) => ({
    'bi-name': needName && (!form.name.trim() || form.name.trim().length > 80) && t('pages.v.name'),
    'bi-fields': !form.fields.length && t('pages.v.fields'),
    'bi-roles': needName && shareAllowed && form.shared && (!rolesOf(form.role).length || !rolesOf(form.role).every((r) => ROLE.test(r))) && t('pages.v.roles'),
  });
  const preview = () => { setNotice(''); reset(); if (check(save.setError, problems(false), summary(tf))) setActive(previewOf(form)); };
  const submit = async (e) => {
    e.preventDefault(); setNotice(''); reset();
    if (!check(save.setError, problems(true), summary(tf))) return;
    const { role, ...config } = form;
    const res = await save.go(() => bi.save({ ...config, name: form.name.trim(), shared: shareAllowed && form.shared, roles: shareAllowed && form.shared ? rolesOf(role) : [] }));
    if (res) { setForm((prior) => ({ ...prior, name: prior.name.trim(), id: res.data.id, version: res.data.version })); setNotice(t('pages.savedOf', { name: form.name.trim() })); }
  };
  const open = (item) => {
    const state = item.config.filters.find((f) => f.key === 'state')?.value ?? '';
    const reportForm = { name: item.name, fields: item.config.columns, state, groupBy: item.config.groupBy ?? '', shared: item.isShared,
      role: item.shareScope.roles?.join(', ') ?? '', ...(item.mine ? { id: item.id, version: item.version } : {}) };
    setForm(reportForm);
    setActive(previewOf(reportForm));
    setNotice(item.mine ? '' : t('pages.sharedOpened'));
    reset();
  };
  const drop = async () => {
    const name = form.name;
    if (await remove.go(() => bi.remove(form))) { setForm(blank); setActive(null); setAsking(false); setNotice(t('pages.deletedOf', { name })); }
  };
  const download = async () => {
    setExported(null);
    const fieldsText = active.fields.map((key) => columns.find((c) => c.key === key)?.label ?? key).join(', ');
    const filter = active['filter[state]'] ? wordOf(t, 'pages.state', active['filter[state]']) : t('pages.allStates');
    const queued = await exp.go(() => downloadProjectStatus({ fields: active.fields.join(','), format, ...(active['filter[state]'] ? { 'filter[state]': active['filter[state]'] } : {}) }, true));
    if (queued != null) setExported({ queued, text: t('pages.builderExportedOf', { n: report.data?.meta?.total ?? 0, format: format.toUpperCase(), filter, fields: fieldsText }) });
  };
  // a name already used is said at the name; a report changed elsewhere offers to open it again from the list
  const conflict = save.error?.status === 409 || remove.error?.status === 409;
  const saveError = save.error?.status === 409 && !form.id ? { ...save.error, fields: { 'bi-name': save.error.form } } : save.error;
  const reload = conflict && form.id ? <button type="button" className="btn" onClick={async () => { const r = await saved.refetch(); const item = r.data?.find((x) => x.id === form.id); if (item) open(item); else { setForm(blank); setActive(null); reset(); } }} data-testid="rb-reload">{t('pages.reloadReport')}</button> : null;
  const activeState = active?.['filter[state]'];
  const labels = { 'bi-name': t('pages.reportName'), 'bi-fields': t('pages.fields'), 'bi-roles': t('pages.roleCodes') };
  return <section aria-labelledby="rb-h" className="fin-page fin-masters bi-rb" data-testid="bi-builder">
    <PageHeader id="rb-h" title={t('pages.reportBuilder')} />
    {dataset.isPending && <Skeleton label={t('pages.projectStatusDataset')} />}
    {dataset.error?.status === 403 && <NoPermission what={t('pages.theBuilder')} permission="proj.project.view" />}
    {dataset.error?.status === 404 && <div data-testid="bi-missing"><EmptyState title={t('pages.builderUnavailable')} message={t('pages.unavailableBody')} /></div>}
    {dataset.error && ![403, 404].includes(dataset.error.status) && <ErrorState error={dataset.error} onRetry={dataset.refetch} />}
    {dataset.data && <>
      <p className="muted" data-testid="rb-scope">{t('pages.builderScope')}</p>
      <Section title={dataset.data.title}>
        <form noValidate onSubmit={submit} className="stack-sm" data-testid="rb-form">
          <Field name="bi-name" label={t('pages.reportName')} error={saveError}><input name="bi-name" value={form.name} maxLength={80} required onChange={(e) => update('name', e.target.value)} /></Field>
          <LifecycleFilter state={form.state} onChange={(value) => update('state', value)} options={dataset.data.states} />
          <Field name="bi-group" label={t('pages.groupProjectCountBy')}>
            <select value={form.groupBy} onChange={(event) => update('groupBy', event.target.value)}>
              <option value="">{t('pages.noGrouping')}</option>
              {dataset.data.groups.map(([value, label]) => <option key={value} value={value}>{wordOf(t, 'pages.group', value, label)}</option>)}
            </select>
          </Field>
          <fieldset className="mdm-panel" aria-invalid={Boolean(saveError?.fields?.['bi-fields']) || undefined} aria-describedby={saveError?.fields?.['bi-fields'] ? 'rb-fields-err' : 'rb-fields-hint'}>
            <legend>{t('pages.fields')}</legend>
            <p className="muted small" id="rb-fields-hint">{t('pages.fieldsHint')}</p>
            {columns.map(({ key, label }) => <div key={key}><label className="check">
              <input type="checkbox" name="bi-fields" checked={form.fields.includes(key)} onChange={(e) => update('fields', e.target.checked ? [...form.fields, key] : form.fields.filter((f) => f !== key))} /> {label}
            </label></div>)}
            {saveError?.fields?.['bi-fields'] && <p className="field-error" id="rb-fields-err">{saveError.fields['bi-fields']}</p>}
          </fieldset>
          {shareAllowed && <Field name="bi-sharing" label={t('pages.visibility')}>
            <select value={form.shared ? 'shared' : 'personal'} onChange={(e) => update('shared', e.target.value === 'shared')}>
              <option value="personal">{t('pages.personal')}</option><option value="shared">{t('pages.sharedWithRoles')}</option>
            </select>
          </Field>}
          {shareAllowed && form.shared && <>
            <Field name="bi-roles" label={t('pages.roleCodes')} error={saveError}>
              <input name="bi-roles" value={form.role} required placeholder={t('pages.pmPd')} aria-describedby="rb-roles-hint" onChange={(e) => update('role', e.target.value)} />
            </Field>
            <p className="muted small" id="rb-roles-hint">{t('pages.rolesHint')}</p>
          </>}
          <FormErrors error={saveError ?? remove.error} labels={labels} testid="rb-errors" action={reload} />
          <div className="actions-row">
            <button type="button" className="btn" aria-busy={report.isFetching || undefined} onClick={preview} data-testid="rb-preview">{t('pages.preview')}</button>
            <button type="submit" className="btn btn-primary" disabled={save.busy || remove.busy} aria-busy={save.busy || undefined} data-testid="rb-save">{save.busy ? t('pages.saving') : t('pages.saveReport')}</button>
            <button type="button" className="btn" disabled={save.busy || remove.busy} onClick={() => { setForm(blank); setActive(null); setNotice(''); reset(); }}>{t('pages.newReport')}</button>
            {form.id && !asking && <button type="button" className="btn" disabled={save.busy || remove.busy} onClick={() => { reset(); setAsking(true); }} data-testid="rb-delete">{t('pages.deleteReport')}</button>}
          </div>
          {form.id && asking && <div className="stack-sm" role="group" aria-label={t('pages.deleteReport')} data-testid="rb-delete-ask">
            <p>{t('pages.deleteAsk', { name: form.name })}</p>
            <div className="actions-row">
              <button type="button" className="btn btn-danger" disabled={remove.busy} aria-busy={remove.busy || undefined} onClick={drop} data-testid="rb-delete-yes">{t('pages.deleteYes')}</button>
              <button type="button" className="btn" onClick={() => setAsking(false)}>{t('pages.keep')}</button>
            </div>
          </div>}
        </form>
        {notice && <p role="status" data-testid="rb-notice">{notice}</p>}
      </Section>
      {active && <Section title={t('pages.preview')}>
        {report.data && <p className="muted" data-testid="rb-preview-scope">{t('pages.reportScope', { n: report.data.meta.total, filter: activeState ? wordOf(t, 'pages.state', activeState) : t('pages.allStates'), at: dateTime(new Date(report.dataUpdatedAt).toISOString()) })}</p>}
        {report.isSuccess && <ProjectCounts summary={report.data.summary} total={report.data.meta.total} />}
        {dataset.data.formats.length > 0 && can(session, 'proj.project.export') && <div className="actions-row">
          <Field name="bi-preview-format" label={t('pages.exportFormat')}>
            <select value={format} onChange={(event) => setFormat(event.target.value)}>
              {dataset.data.formats.map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}
            </select>
          </Field>
          <button type="button" className="btn" disabled={exp.busy || !report.isSuccess} aria-busy={exp.busy || undefined} onClick={download} data-testid="rb-export">{exp.busy ? t('pages.exporting') : t('pages.exportRows')}</button>
        </div>}
        <FormErrors error={exp.error} testid="rb-export-errors" />
        {exported && <p role="status" data-testid="rb-exported">{exported.queued ? <>{t('pages.theExportIsQueued')}{' '}<Link to="/account/exports">{t('pages.openMyExports')}</Link>.</> : exported.text}</p>}
        {report.data && report.data.meta.total === 0 && activeState
          ? <EmptyState title={t('pages.noMatchingProjects')} message={t('pages.noMatchingProjectsIn', { filter: wordOf(t, 'pages.state', activeState) })}
            action={<button type="button" className="btn" onClick={() => { update('state', ''); setActive(previewOf({ ...form, state: '' })); }} data-testid="rb-all-states">{t('pages.showAllStates')}</button>} />
          : <Result report={report} columns={active.fields.map((key) => columns.find((c) => c.key === key))} onPage={(page) => setActive({ ...active, page })} />}
      </Section>}
      <Section title={t('pages.mySharedCustomReports')}>
        {saved.isPending && <Skeleton label={t('pages.savedReports')} />}
        {saved.error && <ErrorState error={saved.error} onRetry={saved.refetch} />}
        {saved.data?.length === 0 && <EmptyState title={t('pages.noSavedReports')} message={t('pages.noSavedReportsBody')} />}
        {saved.data?.length > 0 && <ul className="stack-sm" data-testid="rb-saved">{saved.data.map((item) => <li key={item.id} className="actions-row">
          <button type="button" className="btn" aria-current={(form.id === item.id) || undefined} disabled={save.busy || remove.busy} onClick={() => open(item)}>{item.name}</button>
          <span>{item.mine ? (item.isShared ? t('pages.sharedByYou') : t('pages.personal')) : t('pages.shared')}</span>
        </li>)}</ul>}
      </Section>
    </>}
  </section>;
}
