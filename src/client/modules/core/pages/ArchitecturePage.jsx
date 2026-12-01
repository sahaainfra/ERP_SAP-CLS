import { useEffect, useMemo, useState } from 'react';
import { useArchitecture } from '../api/index.js';
import Markdown from '../../../platform/Markdown.jsx';
import { headingText, parseMarkdown, slug } from '../../../platform/markdown.js';
import { toCsv } from '../../../platform/format.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const SKELETON = [0, 1, 2, 3, 4];

function Problem({ title, children, error, onRetry }) {
  const t = useT('core');
  return (
    <div className={`state ${onRetry ? 'state-error' : ''}`} role="alert">
      <h2>{title}</h2>
      {children}
      {error?.correlationId && <p className="muted">{t('architecture.correlationId')}{' '}<code>{error.correlationId}</code></p>}
      {onRetry && <button type="button" className="btn" onClick={onRetry}>{t('architecture.tryAgain')}</button>}
    </div>
  );
}

export default function ArchitecturePage() {
  const t = useT('core');
  const query = useArchitecture();
  const [filter, setFilter] = useState('');
  const d = query.data;

  useEffect(() => {
    document.title = 'Architecture & API Conventions - Technical Console - ERP';
  }, []);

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
        <Problem title={t('architecture.couldNotLoadThe')} error={e} onRetry={() => query.refetch()}>
          <p>{e.message}</p>
        </Problem>
      );
    }
  } else if (!d) {
    body = (
      <div className="skeleton" aria-busy="true" aria-label={t('architecture.loadingTheArchitectureGuide')}>
        {SKELETON.map((i) => <div key={i} className="skeleton-row" />)}
      </div>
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

        <Markdown source={d.markdown} />

        <h2 id="modules-in-this-installation">{t('architecture.modulesInThisInstallation')}</h2>
        <div className="table-wrap">
          <table data-testid="modules-table">
            <thead><tr><th>{t('architecture.module')}</th><th>{t('architecture.name')}</th><th>{t('architecture.apiPrefix')}</th><th>{t('architecture.resources')}</th><th>{t('architecture.tables')}</th><th>{t('architecture.status')}</th></tr></thead>
            <tbody>
              {d.modules.map((m) => (
                <tr key={m.code}>
                  <td data-label="Module"><code>{m.code}</code></td>
                  <td data-label="Name">{m.name}</td>
                  <td data-label="API prefix"><code>{m.routePrefix}</code></td>
                  <td data-label="Resources">{m.resources.join(', ')}</td>
                  <td data-label="Tables">{m.tables.join(', ')}</td>
                  <td data-label="Status">{m.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 id="error-codes">{t('architecture.errorCodes')}</h2>
        <div className="toolbar">
          <label className="field field-inline">
            <span className="sr-only">{t('architecture.filterErrorCodes')}</span>
            <input type="search" placeholder={t('architecture.filterByCodeStatus')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          <button type="button" className="btn" onClick={exportCodes} disabled={codes.length === 0}>{t('architecture.exportCsv')}</button>
        </div>
        {codes.length === 0 ? (
          <div className="state">
            <h3>{t('architecture.noErrorCodeMatches')}</h3>
            <button type="button" className="btn" onClick={() => setFilter('')}>{t('architecture.clearFilter')}</button>
          </div>
        ) : (
          <div className="table-wrap">
            <table data-testid="error-codes-table">
              <thead><tr><th>{t('architecture.code')}</th><th>{t('architecture.http')}</th><th>{t('architecture.meaning')}</th><th>{t('architecture.whatToDo')}</th></tr></thead>
              <tbody>
                {codes.map((e) => (
                  <tr key={e.code}>
                    <td data-label="Code"><code>{e.code}</code></td>
                    <td data-label="HTTP">{e.status}</td>
                    <td data-label="Meaning">{e.meaning}</td>
                    <td data-label="What to do">{e.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h2 id="pagination-contract">{t('architecture.paginationContract')}</h2>
        <p>{t('architecture.maximumPageSize')}{' '}<strong>{d.pagination.limits.maxPageSize}</strong>{t('architecture.defaultQueryParameters', { defaultPageSize: d.pagination.limits.defaultPageSize ?? '' })}</p>
        <ul>{d.pagination.request.map((r) => <li key={r}>{r}</li>)}</ul>
        <p>{t('architecture.response')}{' '}<code>{d.pagination.response}</code></p>
      </>
    );
  }

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('architecture.breadcrumb')} className="breadcrumb">{t('architecture.administrationTechnicalConsoleArchitecture')}</nav>
      <PageHeader id="page-title" title={t('architecture.architectureApiConventionsGuide')} subtitle={t('architecture.forDevelopersAndAdministrators')} />
      {body}
    </section>
  );
}
