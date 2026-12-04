import { useAbout } from '../core/api/index.js';
import { useNavigation, useShellMode } from '../../platform/shell/api.js';
import { consoleGroup } from '../../platform/shell/nav.js';
import { QueryState, usePageTitle } from '../core/pages/ui.jsx';
import Icon from '../../platform/design/Icon.jsx';
import { confirmLeave } from '../../platform/forms/guard.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { fmtDateTime } from '../../../shared/dates.js';
import { useT } from '../../platform/i18n/index.js';

const go = (to) => (e) => {
  e.preventDefault();
  if (!confirmLeave()) return;
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

/** The Technical Console (FR-09): build information, feature flags, jobs and the like for administrators, kept out of business menus (BR-03). */
export default function ConsolePage({ session }) {
  const t = useT('uix');
  usePageTitle(t('console.technicalConsole'));
  const navQuery = useNavigation();
  const shellOn = useShellMode() === 'on';
  const showBuild = shellOn && session?.permissions?.includes('core.about.view') === true;
  const about = useAbout(showBuild);
  const pages = (consoleGroup(navQuery.data)?.pages ?? []).filter((p) => p.route !== '/admin/console');
  return (
    <section aria-labelledby="page-title">
      <PageHeader id="page-title" title={t('console.technicalConsole')} subtitle={t('console.forSystemAndIt')} />
      <QueryState query={navQuery} what="the console" />
      {showBuild && <QueryState query={about} what={t('console.buildInformation')} />}
      {showBuild && about.isSuccess && (
        <dl className="facts" aria-label={t('console.buildInformation')}>
          <div><dt>{t('console.version')}</dt><dd data-testid="console-version">{about.data.version}</dd></div>
          <div><dt>{t('console.buildId')}</dt><dd><code>{about.data.buildId}</code></dd></div>
          <div><dt>{t('console.environment')}</dt><dd>{about.data.environment}</dd></div>
          {about.data.builtAt && <div><dt>{t('console.builtAt')}</dt><dd><time dateTime={about.data.builtAt}>{fmtDateTime(about.data.builtAt)}</time></dd></div>}
        </dl>
      )}
      {navQuery.isSuccess && (
        <>
          <h2 id="console-pages">{t('console.consolePages')} ({pages.length})</h2>
          {pages.length === 0 ? <EmptyState compact title={t('console.noPages')} /> : (
            <ul className="lp-tiles" aria-labelledby="console-pages">
              {pages.map((p) => (
                <li key={p.code}>
                  <a href={p.route} onClick={go(p.route)} data-testid={`console-${p.code}`}>
                    <Icon name={p.icon ?? 'erp.action.info'} size={22} />
                    <strong>{p.label}</strong><span className="muted small">{p.keywords}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
