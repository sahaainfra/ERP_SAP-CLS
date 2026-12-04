# P055 Dashboard Designer

The route is `/admin/dashboards` in W03 / M-UI. Baseline `164c858d4d445c58130d9e3465149d2c7479d72f`. Implementation `04d1b8bd6a142f42545547df5299fb276e63a50f`. The checkout contained the [dashboard discovery note](../../docs/erp/DISCOVERY/03.07.md) and [W03 overview floorplan](../w03/README.md). The standalone prompt contract, module contract and execution guide were unavailable.

## Workflow and data scope

Dashboard Designer requires `ui.dashboard.manage` and company flag `ff.ui.p0307`. SYSADM can use the menu and direct URL. SE is denied at both entry points. An SE account receives its role's approved layout in My Work. Turning the flag off hides the designer menu entry and blocks its direct URL.

The preview reads live widget values, units, refresh timestamps, chart series and drill destinations as the signed-in administrator. The dashboard, target role, project, site and period survive reload and Back in the URL. Changing role clears the unsaved name, layout and reason. A project or site unavailable in the current company requires the administrator to clear the selection before the preview resumes. Widget data and drill links are withheld while a new filter result is loading.

JSON export retains the dashboard, role and ordered layout. Import stages a draft. Invalid or duplicate places produce an error. Proposals and decisions follow the existing independent approval and audit flow. A history query failure now offers retry. On a phone each card shows the result before the arrangement controls.

## Acceptance results

| SYSADM viewport | Baseline | Updated | Result |
| --- | --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) | Passed |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) | Passed |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) | Passed |

All 12 designer browser scenarios passed against isolated companies. The populated fixture had one submitted and one draft request. The submitted KPI and register each showed one record within the selected project and site. The chart rendered and its exact-value table showed two requests. Switching to the prior financial year returned a zero KPI and an empty chart. Coverage also included keyboard drilldown and Back, a 44 px proposal action, imports and exports, role history retry, independent approval, field-user denial, company isolation and role layout inheritance.

Two additional signed-in browser checks confirmed that SYSADM returns to the requested dashboard and target role after password and MFA authentication on desktop and phone.

The production build, TypeScript, scoped ESLint and generated page audit passed. All 22 route-permission, device, widget and layout checks passed. The accessibility, PWA and route-checklist run passed 31 checks. Its mobile repeat of the route crawl was skipped because the desktop project checks all three widths.

## Visual checkpoint

All nine SUPADM captures exceeded the existing 1% pixel tolerance. Following the request to complete and merge the pending work, the linked captures were adopted as the new Dashboard Designer references.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [10,746 pixels (4.03%)](themes/admin-dashboards-light-360.png) | [31,493 pixels (4.00%)](themes/admin-dashboards-light-768.png) | [31,079 pixels (3.04%)](themes/admin-dashboards-light-1280.png) |
| dark | [10,744 pixels (4.03%)](themes/admin-dashboards-dark-360.png) | [31,142 pixels (3.96%)](themes/admin-dashboards-dark-768.png) | [30,774 pixels (3.01%)](themes/admin-dashboards-dark-1280.png) |
| high-contrast | [12,004 pixels (4.51%)](themes/admin-dashboards-high-contrast-360.png) | [40,248 pixels (5.12%)](themes/admin-dashboards-high-contrast-768.png) | [36,207 pixels (3.54%)](themes/admin-dashboards-high-contrast-1280.png) |
