import { registerModule } from '../../platform/shell/registry.js';
import { lazyPage } from '../../platform/shell/lazyPage.js';
import { registerFormPage } from '../../platform/forms/pages.js';

const AccountsPage = lazyPage(() => import('./Admin.jsx'), 'AccountsPage');
const InvitePage = lazyPage(() => import('./Admin.jsx'), 'InvitePage');

// P701: My Drafts opens a saved invitation draft in its form
registerFormPage('portal.invitation', () => '/admin/portal-invite');

registerModule({
  code: 'portal',
  label: 'External Portals',
  routes: [
    { path: '/admin/portal-users', label: 'Portal users', icon: 'erp.admin.iam', permission: 'portal.account.view', flag: 'ff.portal.p2501', Page: AccountsPage },
    { path: '/admin/portal-invite', label: 'Invite portal user', icon: 'erp.admin.iam', permission: 'portal.account.invite', flag: 'ff.portal.p2501', Page: InvitePage },
  ],
});
