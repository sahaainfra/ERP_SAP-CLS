import { useNavigation } from '../../platform/shell/api.js';
import { entryFor } from '../../platform/shell/nav.js';
import { useLang } from '../../platform/i18n/index.js';
import { Link } from '../core/pages/ui.jsx';

export default function WorkShortcut() {
  const nav = useNavigation();
  const lang = useLang();
  if (!entryFor(nav.data, '/agentic')) return null;
  return <Link to="/agentic">{{ en: 'Agentic Work Mode', hi: 'कार्य मोड', te: 'పని మోడ్' }[lang]}</Link>;
}
