import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { can, Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { bi, downloadProjectStatus } from './api.js';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { FormErrors, useAct } from './biParts.jsx';

const statuses = [
  ['SETUP', 'Setup'], ['MOBILISATION', 'Mobilisation'], ['EXECUTION', 'Execution'],
  ['SUSPENDED', 'Suspended'], ['SUBSTANTIALLY_COMPLETE', 'Substantially complete'],
  ['DLP', 'Defect liability period'], ['CLOSED', 'Closed'], ['ARCHIVED', 'Archived'],
];
const statusColumns = [
  { key: 'code', label: 'Code' }, { key: 'name', label: 'Project' },
  { key: 'stateLabel', label: 'Lifecycle' }, { key: 'statusLabel', label: 'Approval status' },
  { key: 'health', label: 'Health' },
];
const query = (state, page) => ({ page, ...(state ? { 'filter[state]': state } : {}) });
const healthLabel = { NONE: 'Not started', RED: 'At risk', AMBER: 'Watch', GREEN: 'On track' };

function Result({ report, columns, onPage }) {
  const t = useT('bi');
  if (report.isPending) return <Skeleton label={t('pages.reportResults')} />;
  if (report.error?.status === 403) return <NoPermission what="the report" permission="proj.project.view" />;
  if (report.error) return <ErrorState error={report.error} onRetry={report.refetch} />;
  const { data, meta } = report.data;
  if (!data.length) return <EmptyState title={t('pages.noMatchingProjects')} message="Choose another lifecycle state or review your project scope." />;
  return (
    <>
      <CardGrid testid="bi-results">
        {data.map((row, index) => (
          <Card key={row.projectId ?? index} title={row.name}>
            <dl>
              {columns.filter(({ key }) => key !== 'name').map(({ key, label }) => (
                <div key={key}><dt>{label}</dt><dd>{key === 'health' ? (healthLabel[row[key]] ?? row[key]) : row[key]}</dd></div>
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

export function LifecycleFilter({ state, onChange, options = statuses }) {
  const t = useT('bi');
  return <Field name="bi-state" label={t('pages.lifecycleState')}>
    <select value={state} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('pages.allStates')}</option>
      {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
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
  const stateLabel = statuses.find(([k]) => k === state)?.[1];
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
        : <Result report={report} columns={statusColumns} onPage={setPage} />}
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

function ProjectCounts({ summary, total }) {
  const t = useT('bi');
  if (!summary?.rows.length) return null;
  const title = summary.groupBy === 'state' ? 'Projects by lifecycle' : 'Projects by approval status';
  return <figure>
    <figcaption>{title}</figcaption>
    <ul>{summary.rows.map(({ code, label, count }) => <li key={code}>
      <span>{label} · {count}{' '}{t('pages.of', { total: total ?? '' })}</span>
      {' '}
      <meter min={0} max={total} value={count} aria-label={label} />
    </li>)}</ul>
  </figure>;
}

export function ReportBuilder({ session }) {
  const t = useT('bi');
  usePageTitle(t('pages.reportBuilder'));
  const cache = useQueryClient();
  const [form, setForm] = useState(blank);
  const [active, setActive] = useState(null);
  const [notice, setNotice] = useState('');
  const [format, setFormat] = useState('csv');
  const dataset = useQuery({ queryKey: ['bi', 'dataset'], queryFn: bi.dataset, retry: false });
  const saved = useQuery({ queryKey: ['bi', 'saved'], queryFn: bi.saved, enabled: Boolean(dataset.data), retry: false });
  const report = useQuery({ queryKey: ['bi', 'preview', active], queryFn: () => bi.preview(active), enabled: Boolean(active), retry: false });
  const exportFile = useMutation({ mutationFn: () => downloadProjectStatus({
    fields: active.fields.join(','), format,
    ...(active['filter[state]'] ? { 'filter[state]': active['filter[state]'] } : {}),
  }, true) });
  const save = useMutation({ mutationFn: bi.save, onSuccess: ({ data }) => {
    setForm((prior) => ({ ...prior, id: data.id, version: data.version }));
    setNotice('Report saved.');
    cache.invalidateQueries({ queryKey: ['bi', 'saved'] });
  } });
  const remove = useMutation({ mutationFn: bi.remove, onSuccess: () => {
    setForm(blank);
    setActive(null);
    setNotice('Report deleted.');
    cache.invalidateQueries({ queryKey: ['bi', 'saved'] });
  } });
  const update = (field, value) => setForm((prior) => ({ ...prior, [field]: value }));
  const open = (item) => {
    const state = item.config.filters.find((f) => f.key === 'state')?.value ?? '';
    const reportForm = { name: item.name, fields: item.config.columns, state, groupBy: item.config.groupBy ?? '', shared: item.isShared,
      role: item.shareScope.roles?.join(', ') ?? '', ...(item.mine ? { id: item.id, version: item.version } : {}) };
    setForm(reportForm);
    setActive(previewOf(reportForm));
    setNotice(item.mine ? '' : 'Shared report opened. Save to make your own copy.');
    save.reset();
    remove.reset();
  };
  const shareAllowed = can(session, 'ui.view.share');
  return <section>
    <PageHeader title={t('pages.reportBuilder')} />
    {dataset.isPending && <Skeleton label={t('pages.projectStatusDataset')} />}
    {dataset.error?.status === 403 && <NoPermission what="the report builder" permission="proj.project.view" />}
    {dataset.error && dataset.error.status !== 403 && <ErrorState error={dataset.error} onRetry={dataset.refetch} />}
    {dataset.data && <>
      <Section title={dataset.data.title}>
        <form onSubmit={(e) => {
          e.preventDefault();
          const { role, ...config } = form;
          save.mutate({ ...config, shared: shareAllowed && form.shared,
            roles: shareAllowed && form.shared ? role.split(',').map((r) => r.trim()).filter(Boolean) : [] });
        }}>
          <Field name="bi-name" label={t('pages.reportName')}><input value={form.name} maxLength={80} required onChange={(e) => update('name', e.target.value)} /></Field>
          <LifecycleFilter state={form.state} onChange={(value) => update('state', value)} options={dataset.data.states} />
          <Field name="bi-group" label={t('pages.groupProjectCountBy')}>
            <select value={form.groupBy} onChange={(event) => update('groupBy', event.target.value)}>
              <option value="">{t('pages.noGrouping')}</option>
              {dataset.data.groups.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <fieldset className="mdm-panel">
            <legend>{t('pages.fields')}</legend>
            {dataset.data.columns.map(({ key, label }) => <div key={key}><label>
              <input type="checkbox" checked={form.fields.includes(key)} onChange={(e) => update('fields', e.target.checked ? [...form.fields, key] : form.fields.filter((f) => f !== key))} /> {label}
            </label></div>)}
          </fieldset>
          {shareAllowed && <Field name="bi-sharing" label={t('pages.visibility')}>
            <select value={form.shared ? 'shared' : 'personal'} onChange={(e) => update('shared', e.target.value === 'shared')}>
              <option value="personal">{t('pages.personal')}</option><option value="shared">{t('pages.sharedWithRoles')}</option>
            </select>
          </Field>}
          {shareAllowed && form.shared && <Field name="bi-roles" label={t('pages.roleCodes')}>
            <input value={form.role} required placeholder={t('pages.pmPd')} onChange={(e) => update('role', e.target.value)} />
          </Field>}
          <div className="actions-row">
            <button type="button" className="btn" disabled={!form.fields.length} onClick={() => setActive(previewOf(form))}>{t('pages.preview')}</button>
            <button type="submit" className="btn btn-primary" disabled={!form.fields.length || save.isPending}>{t('pages.saveReport')}</button>
            <button type="button" className="btn" disabled={save.isPending || remove.isPending} onClick={() => { setForm(blank); setActive(null); setNotice(''); save.reset(); remove.reset(); }}>{t('pages.newReport')}</button>
            {form.id && <button type="button" className="btn" disabled={save.isPending || remove.isPending} onClick={() => {
              if (window.confirm(`Delete ${form.name}?`)) remove.mutate(form);
            }}>{t('pages.deleteReport')}</button>}
          </div>
        </form>
        {notice && <p role="status">{notice}</p>}
        {(save.error || remove.error) && <ErrorState error={save.error ?? remove.error} />}
      </Section>
      {active && <Section title={t('pages.preview')}>
        {report.isSuccess && <ProjectCounts summary={report.data.summary} total={report.data.meta.total} />}
        {dataset.data.formats.length > 0 && can(session, 'proj.project.export') && <div className="actions-row">
          <Field name="bi-preview-format" label={t('pages.exportFormat')}>
            <select value={format} onChange={(event) => setFormat(event.target.value)}>
              {dataset.data.formats.map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}
            </select>
          </Field>
          <button type="button" className="btn" disabled={exportFile.isPending || !report.isSuccess} onClick={() => exportFile.mutate()}>{t('pages.exportRows')}</button>
        </div>}
        {exportFile.error && <ErrorState error={exportFile.error} />}
        {exportFile.data && <p role="status">{t('pages.theExportIsQueued')}{' '}<Link to="/account/exports">{t('pages.openMyExports')}</Link>.</p>}
        <Result report={report} columns={active.fields.map((key) => dataset.data.columns.find((c) => c.key === key))}
          onPage={(page) => setActive({ ...active, page })} />
      </Section>}
      <Section title={t('pages.mySharedCustomReports')}>
        {saved.isPending && <Skeleton label={t('pages.savedReports')} />}
        {saved.error && <ErrorState error={saved.error} onRetry={saved.refetch} />}
        {saved.data?.length === 0 && <EmptyState title={t('pages.noSavedReports')} message="Select fields above and save a report." />}
        {saved.data?.map((item) => <div key={item.id} className="actions-row">
          <button type="button" className="btn" disabled={save.isPending || remove.isPending} onClick={() => open(item)}>{item.name}</button>
          <span>{item.mine ? (item.isShared ? t('pages.sharedByYou') : t('pages.personal')) : t('pages.shared')}</span>
        </div>)}
      </Section>
    </>}
  </section>;
}
