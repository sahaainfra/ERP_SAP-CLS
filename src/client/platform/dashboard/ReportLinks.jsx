import IconBox from '../design/IconBox.jsx';
import Icon from '../design/Icon.jsx';
import Truncate from '../design/Truncate.jsx';
import { labelIn, useLang, useT } from '../i18n/index.js';
import { navigateTo } from '../../modules/core/pages/ui.jsx';
import { withDashFilters } from './layout.js';

// Link to existing reports when Home has no data source for an inline series.
// Use only navigation entries returned for this person and their working context.
export function ReportLinks({ pages, context, field = false, billing, cards = {} }) {
  const t = useT('plat');
  const language = useLang();
  const groups = [
    [t('board.progress'), 'erp.group.projects', ['/site/progress', '/site/productivity', '/site/control']],
    ...(!field ? [[t('board.cash'), 'erp.kpi.money', ['/finance/dashboard', '/bill/qs-dashboard', '/bill/control-tower'], billing]] : []),
    [t('board.approvals'), 'erp.action.approve', field ? ['/field/approvals', '/approvals'] : ['/approvals', '/admin/approvals'], cards.approvals],
    ...(!field ? [
      [t('board.safety'), 'erp.kpi.safety', ['/hse/dashboard', '/hse/observations'], cards.safety],
      [t('board.stock'), 'erp.group.supply', ['/inv/dashboard', '/inv/materials-dashboard'], cards.stock],
    ] : []),
    [t('board.messages'), 'erp.action.comment', ['/collab/messages', '/notifications'], cards.messages],
  ];
  return <div className="db-reports">
    {groups.map(([title, icon, paths, content]) => {
      const entries = paths.map(path => pages.find(p => p.route.split('?')[0] === path))
        .filter(p => p && (!p.requiresContext || context?.[p.requiresContext + 'Id']));
      if (!entries.length && !content) return null;
      return <section key={icon} className="db-report">
        <h2><IconBox name={icon} tint="blue" /><Truncate text={title} lines={2} /></h2>
        {content}
        {entries.map(p => {
          const to = withDashFilters(p.route, context);
          return <a key={p.route} href={to} onClick={e => {
            if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            navigateTo(to);
          }}><Truncate text={labelIn(p, language)} /><Icon name="erp.action.next" size={16} /></a>;
        })}
      </section>;
    })}
  </div>;
}
