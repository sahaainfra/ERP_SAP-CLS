import { useEffect } from 'react';
import { useAbout } from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

export default function AboutPage() {
  const t = useT('core');
  const query = useAbout();
  const state = query.isError
    ? { status: query.error.status === 403 ? 'forbidden' : 'error', data: null, error: query.error }
    : query.data
      ? { status: 'ready', data: query.data, error: null }
      : { status: 'loading', data: null, error: null };
  const load = () => query.refetch();

  useEffect(() => {
    document.title = 'About - Administration - ERP';
  }, []);

  const d = state.data;
  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('about.breadcrumb')} className="breadcrumb">{t('about.administrationAbout')}</nav>
      <PageHeader id="page-title" title={t('about.aboutBuildInformation')} subtitle={t('about.shownToAdministratorsOnly')} />

      {state.status === 'loading' && (
        <div className="skeleton" aria-busy="true" aria-label={t('about.loadingBuildInformation')}>
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton-row" />)}
        </div>
      )}
      {state.status === 'forbidden' && (
        <div className="state" role="alert">
          <h2>{t('about.youDoNotHave')}</h2>
          <p>{t('about.viewingItNeedsThe')}</p>
        </div>
      )}
      {state.status === 'error' && (
        <div className="state state-error" role="alert">
          <h2>{t('about.couldNotLoadBuild')}</h2>
          <p>{state.error.message}</p>
          {state.error.correlationId && <p className="muted">{t('about.correlationId')}{' '}<code>{state.error.correlationId}</code></p>}
          <button type="button" className="btn" onClick={load}>{t('about.tryAgain')}</button>
        </div>
      )}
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
          <h2>{t('about.migrationsApplied', { migrationsCount: d.migrations.length ?? '' })})</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('about.migration')}</th><th>{t('about.appliedAt')}</th></tr></thead>
              <tbody>
                {d.migrations.map((m) => (
                  <tr key={m.id}>
                    <td data-label="Migration"><code>{m.id}</code></td>
                    <td data-label="Applied at">{formatDateTime(m.appliedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
