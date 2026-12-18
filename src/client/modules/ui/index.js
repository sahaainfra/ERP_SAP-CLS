import { registerModule } from '../../platform/shell/registry.js';
import { registerFormPage } from '../../platform/forms/pages.js';
import { lazyPage } from '../../platform/shell/lazyPage.js';

// Each page is fetched when it is first opened (part 166.4); the routes themselves stay in the first download.
const StyleGuidePage = lazyPage(() => import('./StyleGuidePage.jsx'));
const FormsGalleryPage = lazyPage(() => import('./FormsGalleryPage.jsx'));
const MyDraftsPage = lazyPage(() => import('./MyDraftsPage.jsx'));
const SampleRequestsPage = lazyPage(() => import('./SampleRequestsPage.jsx'));
const MyExportsPage = lazyPage(() => import('./MyExportsPage.jsx'));
const ListReportDocsPage = lazyPage(() => import('./ListReportDocsPage.jsx'));
const ObjectPageDocsPage = lazyPage(() => import('./ObjectPageDocsPage.jsx'));
const LaunchpadPage = lazyPage(() => import('./LaunchpadPage.jsx'));
const NavigationRegistryPage = lazyPage(() => import('./NavigationRegistryPage.jsx'));
const ConsolePage = lazyPage(() => import('./ConsolePage.jsx'));
const FieldHomePage = lazyPage(() => import('./FieldHomePage.jsx'));
const ScannerPage = lazyPage(() => import('./ScannerPage.jsx'));
const WorkDeskPage = lazyPage(() => import('./WorkDesk.jsx'));
const MyWorkPage = lazyPage(() => import('./DashboardPages.jsx'), 'MyWorkPage');
const RequestsOverviewPage = lazyPage(() => import('./DashboardPages.jsx'), 'RequestsOverviewPage');
const DashboardDesignerPage = lazyPage(() => import('./DashboardDesignerPage.jsx'));
const AdvancedSearchPage = lazyPage(() => import('./AdvancedSearchPage.jsx'));
const SearchAdminPage = lazyPage(() => import('./SearchAdminPage.jsx'));
const TranslationsPage = lazyPage(() => import('./TranslationsPage.jsx'));
const MigrationTrackerPage = lazyPage(() => import('./MigrationTrackerPage.jsx'));
const PagePatternsPage = lazyPage(() => import('./PagePatternsPage.jsx'));

// Module "ui" (part 03.01): the design system. The style guide is listed for those with ui.styleguide.view; outside production the
// server also lets every signed-in person open it by its address. Part 03.07 adds My Work, the Requests Overview and the Dashboard Designer. Part 03.02 adds the form components gallery, each person's drafts
// and the reference form of the data-entry framework.
registerModule({
  code: 'ui',
  label: 'Design System',
  routes: [
    { path: '/search', label: 'Advanced Search', icon: 'erp.action.search', flag: 'ff.ui.p0308', Page: AdvancedSearchPage },
    { path: '/admin/search', label: 'Search Administration', icon: 'erp.action.settings', permission: 'ui.search.analytics', flag: 'ff.ui.p0308', Page: SearchAdminPage },
    { path: '/admin/translations', label: 'Translations', icon: 'erp.action.edit', permission: 'ui.translation.manage', flag: 'ff.ui.p0309', Page: TranslationsPage },
    { path: '/admin/migration', label: 'Screen Migration Tracker', icon: 'erp.insights.metrics', permission: 'ui.migration.view', flag: 'ff.ui.p0310', Page: MigrationTrackerPage },
    // The preview supplies its own signed-in navigation entry. Without it, a direct link must be refused.
    { path: '/agentic', label: 'shell.work.management', icon: 'erp.group.home', permission: 'self', flag: 'ff.ui.p0307', menu: false, Page: WorkDeskPage },
    { path: '/work', label: 'My Work', icon: 'erp.group.home', flag: 'ff.ui.p0307', Page: MyWorkPage },
    { path: '/admin/sample-requests/overview', label: 'Requests Overview', icon: 'erp.insights.metrics', permission: 'core.sample.use', flag: 'ff.ui.p0307', Page: RequestsOverviewPage },
    { path: '/admin/dashboards', label: 'Dashboard Designer', icon: 'erp.action.settings', permission: 'ui.dashboard.manage', flag: 'ff.ui.p0307', Page: DashboardDesignerPage },
    { path: '/field', label: 'Field Home', icon: 'erp.field.field', flag: 'ff.ui.p0306', Page: FieldHomePage },
    { path: '/field/scan', label: 'Scan', icon: 'erp.action.scan', flag: 'ff.ui.p0306', Page: ScannerPage },
    { path: '/home', label: 'Home', icon: 'erp.group.home', flag: 'ff.ui.p0305', Page: LaunchpadPage },
    { path: '/admin/navigation', label: 'Navigation Registry', icon: 'erp.action.sort', permission: 'ui.nav.manage', flag: 'ff.ui.p0305', Page: NavigationRegistryPage },
    { path: '/admin/console', label: 'Technical Console', icon: 'erp.tech.devapi', permission: 'ui.console.view', flag: 'ff.ui.p0305', Page: ConsolePage },
    { path: '/admin/design-system', label: 'Design System', icon: 'erp.group.admin', permission: 'ui.styleguide.view', flag: 'ff.ui.p0301', Page: StyleGuidePage },
    { path: '/admin/design-system/forms', label: 'Form Components', icon: 'erp.action.edit', permission: 'ui.styleguide.view', flag: 'ff.ui.p0302', Page: FormsGalleryPage },
    { path: '/account/drafts', label: 'My Drafts', icon: 'erp.state.draft', flag: 'ff.ui.p0302', Page: MyDraftsPage },
    { path: '/admin/design-system/lists', label: 'List Report', icon: 'erp.action.filter', permission: 'ui.styleguide.view', flag: 'ff.ui.p0303', Page: ListReportDocsPage },
    { path: '/admin/design-system/object-page', label: 'Object Page', icon: 'erp.action.info', permission: 'ui.styleguide.view', flag: 'ff.ui.p0304', Page: ObjectPageDocsPage },
    { path: '/admin/design-system/patterns', label: 'Page Patterns', icon: 'erp.insights.metrics', permission: 'ui.styleguide.view', flag: 'ff.ui.p16602', Page: PagePatternsPage },
    { path: '/account/exports', label: 'My Exports', icon: 'erp.action.export', flag: 'ff.ui.p0303', Page: MyExportsPage },
    { path: '/admin/sample-requests', label: 'Sample Material Requests', icon: 'erp.group.supply', permission: 'core.sample.use', flag: 'ff.ui.p0302', Page: SampleRequestsPage },
  ],
});

registerFormPage('ui.sample_request', (entityKey) => (entityKey ? `/admin/sample-requests?open=${entityKey}` : '/admin/sample-requests?new=1'));
