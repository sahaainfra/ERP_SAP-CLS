import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useAbout } from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { Field, usePageTitle } from './ui.jsx';
import { EmptyState, NoPermission, Skeleton } from '../../../platform/feedback/states.jsx';
import { todayIST } from '../../../../shared/dates.js';
import './about-page.css';
import { useT } from '../../../platform/i18n/index.js';

const rowsFields = [
  { key: 'id', label: 'about.migration' },
  { key: 'appliedAt', label: 'about.appliedAt', type: 'date' },
];

export default function AboutPage() {
  const t = useT('core');
  const query = useAbout();
  usePageTitle(t('about.aboutTitle'));
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const retried = useRef(false);
  const reportTitle = useRef(null);
  const d = query.isError ? null : query.data;
  const badRange = Boolean(from && to && from > to);
  const term = search.trim().toLowerCase();
  const filtered = Boolean(term || from || to);
  const rows = badRange ? [] : (d?.migrations ?? []).filter((migration) => {
    if (term && !migration.id.toLowerCase().includes(term)) return false;
    if (!from && !to) return true;
    const stamp = new Date(migration.appliedAt);
    if (!Number.isFinite(stamp.getTime())) return false;
    const day = todayIST(stamp);
    return (!from || day >= from) && (!to || day <= to);
  });
  const load = () => {
    retried.current = true;
    void query.refetch();
  };
  useEffect(() => {
    if (d && retried.current) {
      retried.current = false;
      reportTitle.current?.focus();
    }
  }, [d]);
  return (
    <section data-setup-page="" className="about-page" aria-labelledby="page-title">
      <nav aria-label={t('about.breadcrumb')} className="breadcrumb">{t('about.administrationAbout')}</nav>
      <PageHeader id="page-title" title={t('about.aboutBuildInformation')} subtitle={t('about.shownToAdministratorsOnly')} />

      {query.isPending && <Skeleton label={t('about.loadingBuildInformation')} rows={4} />}
      {query.isError && (query.error.status === 403 ? (
        <NoPermission what={t('about.aboutBuildInformation')} permission="core.about.view" />
      ) : (
        <div className="state state-error" role="alert" aria-busy={query.isFetching}>
          <h2>{t('about.couldNotLoadBuild')}</h2>
          <p>{query.error.message}</p>
          {query.error.correlationId && <p className="muted">{t('about.correlationId')}{' '}<code>{query.error.correlationId}</code></p>}
          <button type="button" className="btn" onClick={load} disabled={query.isFetching}>{query.isFetching ? t('about.loadingBuildInformation') : t('about.tryAgain')}</button>
        </div>
      ))}
      {d && (
        <>
          <dl className="facts">
            <div><dt>{t('about.version')}</dt><dd data-testid="about-version">{d.version}</dd></div>
            <div><dt>{t('about.buildId')}</dt><dd data-testid="about-build"><code>{d.buildId}</code></dd></div>
            <div><dt>{t('about.commit')}</dt><dd><code>{d.commit}</code></dd></div>
            <div><dt>{t('about.builtAt')}</dt><dd>{d.builtAt ? formatDateTime(d.builtAt) : t('about.localDevelopmentRun')}</dd></div>
            <div><dt>{t('about.deployedAt')}</dt><dd>{d.deployedAt ? formatDateTime(d.deployedAt) : t('about.notADeployedRelease')}</dd></div>
            <div><dt>{t('about.environment')}</dt><dd>{d.environment}</dd></div>
            <div><dt>{t('about.runtime')}</dt><dd>{t('about.node')}{' '}{d.node}</dd></div>
          </dl>
          <section aria-labelledby="about-migrations">
            <h2 id="about-migrations" ref={reportTitle} tabIndex={-1}>{t('about.migrationsApplied', { migrationsCount: d.migrations.length })}</h2>
            {d.migrations.length === 0 ? <EmptyState compact title={t('about.noMigrations')} /> : (
              <>
                <div className="toolbar about-migration-filters">
                  <Field label={t('about.searchMigrations')} name="migrationSearch">
                    <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
                  </Field>
                  <Field label={t('about.appliedFrom')} name="migrationFrom">
                    <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-invalid={badRange || undefined} aria-describedby={badRange ? 'about-invalid-range' : undefined} />
                  </Field>
                  <Field label={t('about.appliedThrough')} name="migrationTo">
                    <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={badRange || undefined} aria-describedby={badRange ? 'about-invalid-range' : undefined} />
                  </Field>
                  {filtered && <button type="button" className="btn" onClick={() => { setSearch(''); setFrom(''); setTo(''); }}><Truncate text={t('about.clearFilters')} /></button>}
                </div>
                <p className="muted small">{t('about.dateScope')}</p>
                {badRange ? <p id="about-invalid-range" role="alert" className="field-error">{t('about.invalidRange')}</p> : (
                  <>
                    <p role="status" data-testid="about-migration-total">{t('about.filteredTotal', { matches: rows.length, total: d.migrations.length })}</p>
                    {rows.length === 0 ? <EmptyState compact title={t('about.noMatches')} /> : (
                      <CollectionTable t={t} title={t('about.migrationResults')} rows={rows}
                        fields={rowsFields} wrapClass="about-migration-table">
                        {(m) => (
                            <tr key={m.id}>
                              <td data-label={t('about.migration')}><code>{m.id}</code></td>
                              <td data-label={t('about.appliedAt')}><time dateTime={m.appliedAt}>{formatDateTime(m.appliedAt)}</time></td>
                            </tr>
                          )}
                      </CollectionTable>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}
