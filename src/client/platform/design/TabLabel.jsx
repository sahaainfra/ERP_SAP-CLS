import { useT } from '../i18n/index.js';
import { useShellWidth } from '../shell/useShellWidth.js';
import Truncate from './Truncate.jsx';

export default function TabLabel({ name, text }) {
  const t = useT('common');
  const phone = !useShellWidth(600);
  return <Truncate text={phone ? t(`parts.${name}.short`) : text} aria-label={phone ? text : undefined} />;
}
