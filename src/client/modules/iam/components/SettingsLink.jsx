import { Link } from '../../core/pages/ui.jsx';
import Icon from '../../../platform/design/Icon.jsx';
import { useT } from '../../../platform/i18n/index.js';

export default function SettingsLink() {
  const t = useT('shell');
  return <div className="iam-settings">
    <Link to="/account/settings"><Icon name="erp.action.settings" size={20} />{t('phone.settings')}</Link>
  </div>;
}
