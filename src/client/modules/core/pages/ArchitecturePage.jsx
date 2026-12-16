import { Skeleton } from '../../../platform/feedback/states.jsx';
import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useArchitecture } from '../api/index.js';
import Markdown from '../../../platform/Markdown.jsx';
import { headingText, parseMarkdown, slug } from '../../../platform/markdown.js';
import { toCsv } from '../../../platform/format.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './architecture-page.css';

const modulesFields = [
  { key: 'code', label: 'architecture.module' },
  { key: 'name', label: 'architecture.name' },
  { key: 'routePrefix', label: 'architecture.apiPrefix' },
  { key: 'resources', label: 'architecture.resources' },
  { key: 'tables', label: 'architecture.tables' },
  { key: 'status', label: 'architecture.status', type: 'status' },
];
const codesFields = [
  { key: 'code', label: 'architecture.code' },
  { key: 'status', label: 'architecture.http', type: 'number' },
  { key: 'meaning', label: 'architecture.meaning' },
  { key: 'action', label: 'architecture.whatToDo' },
];

// Keep the browser responsive while laying out the long guide. Split only at
// section boundaries outside fenced code, preserving the shared Markdown parser.
function Guide({ source, children }) {
  const t = useT('core');
  const parts = useMemo(() => {
    const result = [];
    let start = 0;
    let fenced = false;
    for (const match of source.matchAll(/^```|^## /gm)) {
      if (match[0] === '```') fenced = !fenced;
      else if (!fenced && match.index - start >= 16000) {
        result.push(<Markdown key={start} source={source.slice(start, match.index)} />);
        start = match.index;
      }
    }
    result.push(<Markdown key={start} source={source.slice(start)} />);
    return result;
  }, [source]);
  const [count, setCount] = useState(1);
  const ready = count >= parts.length;
  useEffect(() => {
    if (ready) {
      // A link may have been followed before its section was mounted.
      const id = window.location.hash.slice(1);
      if (id) document.getElementById(id)?.scrollIntoView();
      return undefined;
    }
    const frame = requestAnimationFrame(() => setCount(n => n + 1));
    return () => cancelAnimationFrame(frame);
  }, [count, ready]);
  return <>
    {parts.slice(0, count)}
    {ready ? children : <Skeleton rows={3} label={t('architecture.loadingTheArchitectureGuide')} />}
  </>;
}

function Problem({ title, children, error, onRetry }) {
  const t = useT('core');
  return (
    <div className={`state ${onRetry ? 'state-error' : ''}`} role="alert">
      <h2>{title}</h2>
      {children}
      {error?.correlationId && <p className="muted">{t('architecture.correlationId')}{' '}<code>{error.correlationId}</code></p>}
      {onRetry && <button type="button" className="btn" onClick={onRetry}><Truncate text={t('architecture.tryAgain')} /></button>}
    </div>
  );
}

export default function ArchitecturePage() {
  const t = useT('core');
  const query = useArchitecture();
  const [filter, setFilter] = useState('');
  const search = useRef(null);
  const title = useRef(null);
  const retried = useRef(false);
  const d = query.data;

  useEffect(() => {
    if (d && !query.isError && retried.current) {
      title.current?.focus();
      retried.current = false;
    }
  }, [d, query.isError]);

  const retry = () => {
    retried.current = true;
    void query.refetch();
  };

  useEffect(() => {
    document.title = t('architecture.pageTitle');
  }, [t]);

  const contents = useMemo(
    () => (d ? parseMarkdown(d.markdown).filter((b) => b.t === 'heading' && b.level === 2).map((b) => ({ text: headingText(b), id: slug(headingText(b)) })) : []),
    [d],
  );
  const codes = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return (d?.errorCodes ?? []).filter((e) => !needle || `${e.code} ${e.status} ${e.meaning}`.toLowerCase().includes(needle));
  }, [d, filter]);

  const exportCodes = () => {
    const csv = toCsv(['Code', 'HTTP status', 'Meaning', 'What to do'], codes.map((e) => [e.code, e.status, e.meaning, e.action]));
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'error-codes.csv' }).click();
    URL.revokeObjectURL(url);
  };

  let body;
  if (query.isError) {
    const e = query.error;
    if (e.status === 403) {
      body = (
        <Problem title={t('architecture.youDoNotHave')}>
          <p>{t('architecture.itNeedsTheCore')}</p>
        </Problem>
      );
    } else if (e.status === 404) {
      body = (
        <Problem title={t('architecture.theArchitectureGuideIs')} error={e}>
          <p>{e.message}</p>
        </Problem>
      );
    } else {
      body = (
        <Problem title={t('architecture.couldNotLoadThe')} error={e} onRetry={retry}>
          <p>{e.message}</p>
        </Problem>
      );
    }
  } else if (!d) {
    body = (
      <Skeleton rows={5} label={t('architecture.loadingTheArchitectureGuide')} />
    );
  } else {
    body = (
      <>
        <nav aria-label={t('architecture.onThisPage')} className="toc">
          <strong>{t('architecture.onThisPage')}</strong>
          <ul>
            {contents.map((c) => <li key={c.id}><a href={`#${c.id}`}>{c.text}</a></li>)}
            <li><a href="#modules-in-this-installation">{t('architecture.modulesInThisInstallation')}</a></li>
            <li><a href="#error-codes">{t('architecture.errorCodes')}</a></li>
            <li><a href="#pagination-contract">{t('architecture.paginationContract')}</a></li>
          </ul>
        </nav>

        <Guide source={d.markdown}>
          <h2 id="modules-in-this-installation">{t('architecture.modulesInThisInstallation')}</h2>
          <p>{t('architecture.moduleCount', { count: d.modules.length })}</p>
          {d.modules.length > 0 && <CollectionTable t={t} title={t('architecture.modulesInThisInstallation')} rows={d.modules}
            fields={modulesFields} labelledBy="modules-in-this-installation" testId="modules-table">
            {(m) => (
                <tr key={m.code}>
                  <td data-label={t('architecture.module')}><code>{m.code}</code></td>
                  <td data-label={t('architecture.name')}><Truncate text={m.name} /></td>
                  <td data-label={t('architecture.apiPrefix')}><code>{m.routePrefix}</code></td>
                  <td data-label={t('architecture.resources')}>{m.resources.join(', ')}</td>
                  <td data-label={t('architecture.tables')}>{m.tables.join(', ')}</td>
                  <td data-label={t('architecture.status')}>{m.status}</td>
                </tr>
              )}
          </CollectionTable>}

          <h2 id="error-codes">{t('architecture.errorCodes')}</h2>
          <div className="toolbar">
            <label className="field field-inline">
              <span>{t('architecture.filterErrorCodes')}</span>
              <input ref={search} type="search" placeholder={t('architecture.filterByCodeStatus')} value={filter} onChange={(e) => setFilter(e.target.value)} />
            </label>
            <button type="button" className="btn" onClick={exportCodes} disabled={codes.length === 0}><Truncate text={t('architecture.exportCsv')} /></button>
          </div>
          <p role="status" aria-atomic="true">{t('architecture.codeCount', { shown: codes.length, total: d.errorCodes.length })}</p>
          {codes.length === 0 ? (
            <div className="state">
              <h3>{t(d.errorCodes.length ? 'architecture.noErrorCodeMatches' : 'architecture.emptyCatalog')}</h3>
              {d.errorCodes.length > 0 && <button type="button" className="btn" onClick={() => { setFilter(''); search.current?.focus(); }}><Truncate text={t('architecture.clearFilter')} /></button>}
            </div>
          ) : (
            <CollectionTable t={t} title={t('architecture.errorCodes')} rows={codes}
              fields={codesFields} labelledBy="error-codes" testId="error-codes-table">
              {(e) => (
                  <tr key={e.code}>
                    <td data-label={t('architecture.code')}><code>{e.code}</code></td>
                    <td data-label={t('architecture.http')}>{e.status}</td>
                    <td data-label={t('architecture.meaning')}><Truncate text={e.meaning} lines={2} /></td>
                    <td data-label={t('architecture.whatToDo')}><Truncate text={e.action} lines={2} /></td>
                  </tr>
                )}
            </CollectionTable>
          )}

          <h2 id="pagination-contract">{t('architecture.paginationContract')}</h2>
          <p>{t('architecture.maximumPageSize')}{' '}<strong>{d.pagination.limits.maxPageSize}</strong>{t('architecture.defaultQueryParameters', { defaultPageSize: d.pagination.limits.defaultPageSize ?? '' })}</p>
          <ul>{d.pagination.request.map((r) => <li key={r}>{r}</li>)}</ul>
          <p>{t('architecture.response')}{' '}<code>{d.pagination.response}</code></p>
        </Guide>
      </>
    );
  }

  return (
    <section data-setup-page="" className="architecture-report" aria-labelledby="page-title">
      <nav aria-label={t('architecture.breadcrumb')} className="breadcrumb">{t('architecture.administrationTechnicalConsoleArchitecture')}</nav>
      <PageHeader titleProps={{ ref: title, tabIndex: -1 }} id="page-title" title={t('architecture.architectureApiConventionsGuide')} subtitle={t('architecture.forDevelopersAndAdministrators')} />
      {body}
    </section>
  );
}
