import { usePageTitle } from '../core/pages/ui.jsx';
import { useQuery } from '@tanstack/react-query';
import { useFlagOn } from '../../platform/shell/api.js';
import { ErrorState, NoPermission } from '../../platform/feedback/states.jsx';
import './ReferenceDocs.css';
import { api } from '../../platform/api/index.js';
import { OPERATOR_LABELS } from '../../platform/list/state.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// The List Report's documentation (part 03.03, section 7): how a register uses the component and the server contract, with the live
// description of the reference register's columns. The working example is Sample Material Requests.

const PROPS = [
  ['listCode', 'string', 'The list as the server declares it (defineList), for example ui.sample_requests. Saved views and column choices are kept per list.'],
  ['endpoint', 'string', 'The register\'s list address, for example /ui/sample-requests. Exports call endpoint + /export.'],
  ['title', 'string', 'Plural noun used in counts, empty states and the export file.'],
  ['permission', 'string', 'Named in the no-permission state.'],
  ['session', 'object', 'The shell\'s session: permissions decide which bulk actions, "New" and view sharing are offered.'],
  ['rowHref(row)', 'function', 'The record\'s address; the first cell is a link, so middle-click and Ctrl+click open it in a new tab.'],
  ['onOpen(row)', 'function', 'Opens the record in place (row click).'],
  ['cardFields', 'string[]', 'Columns shown on a phone (below 768 px the table becomes cards).'],
  ['statusKey', 'string', 'An enum column whose values become quick-filter chips.'],
  ['mineFilter', '{ key }', 'Adds "My records": key equals the signed-in person.'],
  ['dateKey', 'string', 'A date column for the presets: today, this month, last month, this quarter, this FY, last FY.'],
  ['bulkActions', '[{ id, label, permission, confirm, run(ids) }]', 'Shown when rows are selected and the person holds the permission; run returns { results: [{ id, label, ok, message }] }, summarised after.'],
  ['rowActions(row)', 'function', 'The row\'s actions menu: [{ label, onSelect, disabled }].'],
  ['newAction', '{ label, onClick, permission }', 'The "New" button.'],
  ['empty', '{ title, text }', 'What an empty register says, with "New" as the call to action.'],
];

const CONTRACT = [
  ['GET <endpoint>?q=&sort=-a,b&page=&pageSize=', 'pageSize 25, 50, 100 or 200; sort by any sortable column, several, "-" for descending'],
  ['filter[key]=v  or  filter[key][op]=v', `operators: ${Object.entries(OPERATOR_LABELS).map(([k, l]) => `${k} (${l})`).join(', ')}`],
  ['{ data, meta: { page, pageSize, total, totalPages, totals } }', 'totals of the numeric columns over the whole filtered set (masked values stay masked)'],
  ['GET /ui/lists/<code>', 'columns, types, operators; columns masked for the person cannot be sorted or filtered'],
  ['GET <endpoint>/export?format=xlsx|csv|pdf&<same query>', 'the screen\'s own query and masks; above core.export.max_rows a 202 and a background job (My Exports)'],
  ['GET|POST|PATCH|DELETE /ui/saved-views', 'personal views, or shared with roles and projects (ui.view.share); one default per person and list'],
  ['PATCH /ui/preferences { tableSettings: { <code>: { pageSize, columns, hidden, widths } } }', 'the person\'s column choices (the component saves them)'],
];

export default function ListReportDocsPage({ session }) {
  const tt = useT('uix');
  usePageTitle(tt('listReportDocs.listReport'));
  const canRead = session.permissions.includes('core.sample.use');
  const referenceEnabled = useFlagOn('ff.ui.p0302');
  return (
    <section className="reference-docs" aria-labelledby="page-title">
      <nav aria-label={tt('listReportDocs.breadcrumb')} className="breadcrumb">{tt('listReportDocs.administrationDesignSystemList')}</nav>
      <PageHeader id="page-title" title={tt('listReportDocs.listReport')} actions={canRead && referenceEnabled && <a className="btn btn-primary" href="/admin/sample-requests">{tt('listReportDocs.openTheReferenceRegister')}</a>} subtitle={tt('listReportDocs.oneComponentForEvery')} />
      <h2>{tt('listReportDocs.usingItInA')}</h2>
      <pre className="doc-code" tabIndex={0}><code>{`import ListReport from '../../platform/list/ListReport.jsx';

<ListReport listCode="ui.sample_requests" endpoint="/ui/sample-requests" title="Requests"
  permission="core.sample.use" session={session}
  rowHref={(r) => \`/admin/sample-requests?open=\${r.id}\`} onOpen={(r) => open(r.id)}
  statusKey="status" mineFilter={{ key: 'requestedBy' }} dateKey="docDate"
  bulkActions={[{ id: 'submit', label: 'Submit selected', permission: 'core.sample.use', run: (ids) => bulk('submit', ids) }]} />`}</code></pre>
      <div className="table-wrap" role="region" tabIndex={0} aria-label={tt('listReportDocs.properties')}>
        <table>
          <caption>{tt('listReportDocs.properties')}</caption>
          <thead><tr><th scope="col">{tt('listReportDocs.property')}</th><th scope="col">{tt('listReportDocs.type')}</th><th scope="col">{tt('listReportDocs.whatItDoes')}</th></tr></thead>
          <tbody>{PROPS.map(([p, t, w]) => <tr key={p}><td data-label={tt('listReportDocs.property')}><code>{p}</code></td><td data-label={tt('listReportDocs.type')}><code>{t}</code></td><td data-label={tt('listReportDocs.whatItDoes')}>{w}</td></tr>)}</tbody>
        </table>
      </div>
      <h2>{tt('listReportDocs.onTheServer')}</h2>
      <pre className="doc-code" tabIndex={0}><code>{`import { defineList, parseListRequest, runList } from '../../platform/list/index.js';

export const myList = defineList({ code: 'mod.things', label: 'Things', permission: 'mod.thing.view',
  from: 'mod_things t', where: 't.deleted_at IS NULL', searchable: ['t.name'], defaultSort: '-createdAt',
  columns: { name: { sql: 't.name', type: 'text', label: 'Name' }, amount: moneyColumn('t.amount', 'Amount', { total: true }) } });

list(actor, query) {
  const req = parseListRequest(myList, query);
  return runList(db, myList, req, { select: 't.*', scopeSql: authz.scopeFilter(actor, 'mod.thing.view', { project: 't.project_id' }).sql, params: {}, map: present });
}`}</code></pre>
      <div className="table-wrap" role="region" tabIndex={0} aria-label={tt('listReportDocs.contract')}>
        <table>
          <caption>{tt('listReportDocs.contract')}</caption>
          <thead><tr><th scope="col">{tt('listReportDocs.requestOrAnswer')}</th><th scope="col">{tt('listReportDocs.rules')}</th></tr></thead>
          <tbody>{CONTRACT.map(([r, w]) => <tr key={r}><td data-label={tt('listReportDocs.requestOrAnswer')}><code>{r}</code></td><td data-label={tt('listReportDocs.rules')}>{w}</td></tr>)}</tbody>
        </table>
      </div>
      <h2>{tt('listReportDocs.theReferenceRegisterS')}</h2>
      {canRead
        ? <ReferenceColumns session={session} />
        : <NoPermission what={tt('listReportDocs.columnsOfUiSample')} permission="core.sample.use" />}
    </section>
  );
}

function ReferenceColumns({ session }) {
  const tt = useT('uix');
  const query = useQuery({
    queryKey: ['ui', 'docs', 'columns', 'ui.sample_requests', session.companyId, session.user, session.roles, session.permissions],
    queryFn: async ({ signal }) => (await api.get('/ui/lists/ui.sample_requests', { signal })).data,
    retry: false,
  });
  if (query.error?.status === 403) {
    return <NoPermission what={tt('listReportDocs.columnsOfUiSample')} permission="core.sample.use" />;
  }
  if (query.isError) {
    return <ErrorState title={tt('listReportDocs.columnError')} error={query.error} onRetry={() => query.refetch()} />;
  }
  if (query.isPending) {
    return <p className="muted" role="status">{tt(query.fetchStatus === 'paused' ? 'listReportDocs.offline' : 'listReportDocs.loadingTheColumns')}</p>;
  }
  if (!query.data.columns.length) return <p role="status">{tt('listReportDocs.noColumns')}</p>;

  return (
    <div className="table-wrap" role="region" tabIndex={0} aria-label={tt('listReportDocs.columnsOfUiSample')}>
      <table>
        <caption className="visually-hidden">{tt('listReportDocs.columnsOfUiSample')}</caption>
        <thead><tr><th scope="col">{tt('listReportDocs.key')}</th><th scope="col">{tt('listReportDocs.label')}</th><th scope="col">{tt('listReportDocs.type')}</th><th scope="col">{tt('listReportDocs.sort')}</th><th scope="col">{tt('listReportDocs.operators')}</th><th scope="col">{tt('listReportDocs.total')}</th></tr></thead>
        <tbody>{query.data.columns.map((c) => <tr key={c.key}><td data-label={tt('listReportDocs.key')}><code>{c.key}</code></td><td data-label={tt('listReportDocs.label')}>{c.label}{c.masked ? " " + tt('listReportDocs.maskedForYou') : ''}</td><td data-label={tt('listReportDocs.type')}>{c.type}</td><td data-label={tt('listReportDocs.sort')}>{c.sortable ? tt('listReportDocs.yes') : tt('listReportDocs.no')}</td><td data-label={tt('listReportDocs.operators')}>{c.operators.join(', ') || '-'}</td><td data-label={tt('listReportDocs.total')}>{c.total ? tt('listReportDocs.yes') : ''}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
