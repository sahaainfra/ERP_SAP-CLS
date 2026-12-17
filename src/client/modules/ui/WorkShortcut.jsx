import { useNavigation } from '../../platform/shell/api.js';
import { entryFor } from '../../platform/shell/nav.js';
import { useT } from '../../platform/i18n/index.js';
import { Link } from '../core/pages/ui.jsx';

export default function WorkShortcut() {
  const nav = useNavigation();
  const t = useT('shell');
  if (!entryFor(nav.data, '/agentic')) return null;
  return <Link to="/agentic">{t('work.mode')}</Link>;
}
