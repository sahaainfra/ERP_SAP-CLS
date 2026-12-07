import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { GEO, projEnggSeed } from './proj-engg-seed.js';

// Development-header mode (port 3100). The CLS checks of P331 Layers and Overlays, P332 Project 360, P333 Portfolio Overview, P334 Drawings Dashboard, P335 Drawing Register, P336 Drawing, P337
// Transmittals, P338 Transmittal, P339 Current Drawings for my Site and P340 RFI Dashboard: each figure the server's (the recipes of e2e/gis.spec.js, project360.spec.js, engg.spec.js and rfi.spec.js),
// the state of each page in the address (kept on reload and on Back), every form's problems said before anything is sent with the values kept and linked to the field, sending and deleting asked first,
// reasons asked on the page instead of a browser prompt, a change by another person refused and not overwritten, India time, the hidden pages reached from their parent and not the menu, a reader (the
// quantity surveyor for the map and Project 360, a quality control engineer for the drawings, the construction manager for the transmittals), a role that may not open the page, and three sizes. Each
// scenario checks desktop, tablet and phone itself.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const IST = /\d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2}/;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not(.sr-only), textarea:visible';
const viaMenu = async (page, path) => { await menu(page); await expect(page.locator(`nav a[href="${path}"]`).first()).toBeAttached(); };
const notInMenu = async (page, path) => { await menu(page); await expect(page.locator(`nav a[href="${path}"]`)).toHaveCount(0); };
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const download = async (page, click) => { const [d] = await Promise.all([page.waitForEvent('download'), click()]); return d.suggestedFilename(); };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test('FR-171 P331 Layers and Overlays: the server\'s layers and overlays, a layer and an overlay said first, sending and deleting asked, withdrawing asks why, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P331${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/proj/gis-config?projectId=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/proj/gis-config');
  await expect(page.getByTestId('gisc-asof')).toContainText(READ);
  await expect(page.getByTestId('gisc-layer-Site boundary and gates')).toHaveAttribute('data-status', 'APPROVED');
  await expect(page.getByTestId('gisc-layer-Site boundary and gates')).toHaveAttribute('data-live', '1');
  await expect(page.getByTestId('gisc-overlay-Site plan rev A')).toHaveAttribute('data-status', 'DRAFT');
  // a layer with a one-letter name and broken GeoJSON: said, linked, nothing sent, the content kept
  const posts = sent(page, /\/proj\/gis\/(layers|overlays)/);
  await page.getByTestId('gisc-f-name').fill('G');
  await page.getByTestId('gisc-f-content').fill('{"type": "FeatureCollection"');
  await page.getByTestId('gisc-f-save').click();
  await expect(page.getByTestId('gisc-layer-error')).toContainText(/2 to 120/);
  await expect(page.getByTestId('gisc-layer-error')).toContainText(/not GeoJSON/);
  await page.getByTestId('gisc-layer-error').getByRole('link').first().click();
  await expect(page.locator('#gisc-f-name')).toBeFocused();
  await expect(page.getByTestId('gisc-f-content')).toHaveValue('{"type": "FeatureCollection"');
  // an overlay with its corners reversed and an opacity of 4: said, nothing sent
  await page.getByTestId('gisc-o-name').fill('Site plan rev B'); await page.getByTestId('gisc-o-url').fill('https://example.com/plan-b.png');
  await page.getByTestId('gisc-o-s').fill('18.55'); await page.getByTestId('gisc-o-w').fill('73.83'); await page.getByTestId('gisc-o-n').fill('18.50'); await page.getByTestId('gisc-o-e').fill('73.88'); await page.getByTestId('gisc-o-opacity').fill('4');
  await page.getByTestId('gisc-o-save').click();
  await expect(page.getByTestId('gisc-overlay-error')).toContainText(/south-west corner/);
  await expect(page.getByTestId('gisc-overlay-error')).toContainText(/5 to 100/);
  await expect(page.getByTestId('gisc-o-name')).toHaveValue('Site plan rev B');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('gis-config'), 'p331-after', { selector: TARGETS });
  // sending and deleting the draft overlay are asked first with its name; dismissed: nothing sent
  let said = answer(page, false); await page.getByTestId(`gisc-overlay-submit-${g.overlay}`).click();
  expect(await said).toContain('Site plan rev A');
  said = answer(page, false); await page.getByTestId(`gisc-overlay-delete-${g.overlay}`).click();
  expect(await said).toContain('Site plan rev A');
  expect(posts).toEqual([]);
  // sent; withdrawing asks why on the page: too short said, then withdrawn
  said = answer(page, true); await page.getByTestId(`gisc-overlay-submit-${g.overlay}`).click(); await said;
  await expect(page.getByTestId('gisc-overlay-Site plan rev A')).toHaveAttribute('data-status', 'SUBMITTED');
  await page.getByTestId(`gisc-overlay-withdraw-${g.overlay}`).click();
  await page.getByTestId('gisc-reason').fill('no');
  await page.getByTestId('gisc-reason-go').click();
  await expect(page.getByTestId('gisc-reason-error')).toBeVisible();
  await page.getByTestId('gisc-reason').fill('The corners need checking on site');
  await page.getByTestId('gisc-reason-go').click();
  await expect(page.getByTestId('gisc-overlay-Site plan rev A')).not.toHaveAttribute('data-status', 'SUBMITTED');
  // a good layer is proposed
  await page.getByTestId('gisc-f-name').fill('Camp and stores'); await page.getByTestId('gisc-f-content').fill(GEO); await page.getByTestId('gisc-f-save').click();
  await expect(page.getByTestId('gisc-layer-Camp and stores')).toHaveAttribute('data-status', 'DRAFT');
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/proj/gis-config?projectId=${g.id}`);
  await expect(qs.page.getByTestId('gisc-layer-Site boundary and gates')).toBeVisible();
  await expect(qs.page.getByTestId('gisc-layer-form')).toHaveCount(0);
  await expect(qs.page.getByTestId('gisc-overlay-form')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/gis-config?projectId=${g.id}`, 'proj.gis.view');
});

test('FR-172 P332 Project 360: reached from the portfolio and not the menu, the server\'s health and figures, the tab and period in the address, the PDF, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P332${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/proj/project-360?projectId=${g.id}`);
  const errors = watch(page);
  await notInMenu(page, '/proj/project-360');
  await expect(page.getByTestId('p3-asof')).toContainText(READ);
  const x = await api(request, g.c, 'PM', g.U('pm'), 'get', `/proj/project-360?projectId=${g.id}`);
  await expect(page.getByTestId('project-360')).toHaveAttribute('data-health', x.health);
  await expect(page.getByTestId('p3-health-TIME')).toHaveAttribute('data-level', 'RED');
  await expect(page.getByTestId('p3-health-RISK')).toHaveAttribute('data-level', 'RED');
  await expect(page.getByTestId('p3-fig-risks-critical')).toContainText('1');
  await everySize(page, page.getByTestId('project-360'), 'p332-after', { selector: TARGETS });
  // the tab and the period in the address, kept on reload
  await page.getByTestId('tab-time').click();
  await expect(page).toHaveURL(/tab=time/);
  await page.reload();
  await expect(page.getByTestId('p3-tab-time')).toBeVisible();
  await page.getByTestId('p3-period').fill(g.day(60).slice(0, 7));
  await expect(page).toHaveURL(new RegExp(`period=${g.day(60).slice(0, 7)}`));
  await page.goBack();
  await expect(page.getByTestId('p3-tab-time')).toBeVisible();
  expect(await download(page, () => page.getByTestId('p3-export-pdf').click())).toMatch(/\.pdf$/);
  // a drill link opens the records behind
  await page.goto(`/proj/project-360?projectId=${g.id}`);
  await page.getByTestId('p3-fig-risks-critical').getByRole('link').click();
  await expect(page).toHaveURL(/\/proj\/risks/);
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), `/proj/project-360?projectId=${g.id}`);
  await expect(qs.page.getByTestId('project-360')).toBeVisible();
  await expect(qs.page.getByTestId('p3-export-pdf')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/proj/project-360?projectId=${g.id}`, 'proj.p360.view');
});

test('FR-173 P333 Portfolio Overview: the server\'s projects and health, the health and search in the address and kept on Back, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P333${run}`);
  const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/proj/portfolio');
  const errors = watch(page);
  await viaMenu(page, '/proj/portfolio');
  await expect(page.getByTestId('pf-asof')).toContainText(READ);
  const A = `${g.projectCode}`; const B = A.replace(/-A$/, '-B');
  await expect(page.getByTestId(`pf-card-${A}`)).toHaveAttribute('data-health', 'RED');
  await expect(page.getByTestId(`pf-card-${B}`)).toBeVisible();
  await everySize(page, page.getByTestId('portfolio'), 'p333-after', { selector: TARGETS });
  // the health in the address, kept on reload
  await page.getByTestId('pf-tile-RED').click();
  await expect(page).toHaveURL(/health=RED/);
  await page.reload();
  await expect(page.getByTestId('pf-tile-RED')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(`pf-card-${B}`)).toHaveCount(0);
  // a card opens Project 360 and Back returns to the same cards
  await page.getByTestId(`pf-card-${A}`).getByRole('link').first().click();
  await expect(page.getByTestId('project-360')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('pf-tile-RED')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('pf-clear').click();
  await page.getByTestId('pf-search').fill('Flyover');
  await expect(page).toHaveURL(/q=Flyover/);
  await expect(page.getByTestId(`pf-card-${A}`)).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('pf-search')).toHaveValue('Flyover');
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), '/proj/portfolio');
  await expect(qs.page.getByTestId(`pf-card-${A}`)).toBeVisible();
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/proj/portfolio', 'proj.p360.view');
});

test('FR-174 P334 Drawings Dashboard: the server\'s figures read in India time, the project in the address, the register linked for the project, read for QCE, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P334${run}`);
  const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), '/engg/dashboard');
  const errors = watch(page);
  await viaMenu(page, '/engg/dashboard');
  await expect(page.getByTestId('eg-dash-asof')).toContainText(READ);
  const d = await api(request, g.c, 'DOC', g.U('doc1'), 'get', `/engg/dashboard?projectId=${g.id}`);
  const total = d.tiles.find((x) => x.key === 'total').value;
  await expect(page.getByTestId('eg-tile-total')).toHaveAttribute('data-value', String(total));
  await expect(page.getByTestId('eg-tile-total')).toHaveAttribute('data-value', '2');
  await expect(page.getByTestId('eg-tile-ifc')).toHaveAttribute('data-value', '1');
  await page.getByTestId('eg-dash-project').selectOption(String(g.id));
  await expect(page).toHaveURL(new RegExp(`projectId=${g.id}`));
  await page.reload();
  await expect(page.getByTestId('eg-dash-project')).toHaveValue(String(g.id));
  await everySize(page, page.getByTestId('eg-dash'), 'p334-after', { selector: TARGETS });
  await page.getByTestId('eg-dash-links').getByRole('link', { name: /Drawing Register/ }).click();
  await expect(page).toHaveURL(/filter%5BprojectId%5D|filter\[projectId\]/);
  await expect(page.getByTestId('eg-drawings')).toContainText(g.strNo);
  await page.goBack();
  await expect(page.getByTestId('eg-dash-project')).toHaveValue(String(g.id));
  expect(errors).toEqual([]);
  const qce = await open(browser, info, g.c, 'QCE', g.U('qce'), '/engg/dashboard');
  await expect(qce.page.getByTestId('eg-tile-total')).toHaveAttribute('data-value', '2');
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/dashboard', 'engg.drawing.view');
});

test('FR-175 P335 Drawing Register: the server\'s drawings, a new drawing said first, the list state in the address and kept on Back, New by right, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P335${run}`);
  const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), `/engg/drawings?filter[projectId]=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/engg/drawings');
  await expect(page.getByTestId('eg-drawings')).toContainText(g.strNo);
  await expect(page.getByTestId('eg-drawings')).toContainText(g.ifaNo);
  // a drawing number of one character and a short title: said, linked, nothing sent, the values kept
  const posts = sent(page, /\/engg\/drawings$/);
  await page.getByTestId('eg-new').click();
  await expect(page.getByTestId('eg-f-project')).toHaveValue(String(g.id));
  await page.getByTestId('eg-f-no').fill('S');
  await page.getByTestId('eg-f-title').fill('Pi');
  await page.getByTestId('eg-f-label').fill('');
  await page.getByTestId('eg-create').click();
  await expect(page.getByTestId('eg-error')).toContainText(/drawing number/i);
  await expect(page.getByTestId('eg-error')).toContainText(/3 to 200/);
  await expect(page.getByTestId('eg-error')).toContainText(/revision/i);
  await page.getByTestId('eg-error').getByRole('link').first().click();
  await expect(page.locator('#eg-f-no')).toBeFocused();
  await expect(page.getByTestId('eg-f-title')).toHaveValue('Pi');
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('eg-drawings'), 'p335-after', { selector: TARGETS });
  await page.getByTestId('eg-new').click();
  // the search in the address with the project, kept on reload and on Back from a drawing
  const search = page.getByRole('searchbox').first();
  await search.fill('Abutment'); await search.press('Enter');
  await expect(page).toHaveURL(/Abutment/);
  await expect(page).toHaveURL(/projectId/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Abutment');
  await expect(page.getByTestId('eg-drawings')).not.toContainText('Pier 4 reinforcement');
  await page.getByRole('row', { name: /Abutment details/ }).getByRole('link').first().click();
  await expect(page.getByTestId('drawing')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Abutment');
  expect(errors).toEqual([]);
  const qce = await open(browser, info, g.c, 'QCE', g.U('qce'), `/engg/drawings?filter[projectId]=${g.id}`);
  await expect(qce.page.getByTestId('eg-drawings')).toContainText(g.strNo);
  await expect(qce.page.getByTestId('eg-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/drawings', 'engg.drawing.view');
});

test('FR-176 P336 Drawing: reached from the register and not the menu, the tab in the address, a revision and copies said first, a change by another person refused, cancelling asks why, history in India time, read-only for QCE, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P336${run}`);
  const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), `/engg/drawing?id=${g.str}`);
  const errors = watch(page);
  await notInMenu(page, '/engg/drawing');
  await expect(page.getByTestId('dwg-asof')).toContainText(READ);
  await expect(page.getByTestId('drawing')).toHaveAttribute('data-usable', '1');
  await expect(page.getByTestId('rev-A')).toHaveAttribute('data-status', 'ISSUED');
  await expect(page.getByTestId('dwg-history')).toContainText(IST);
  // a new revision without its label and with a short change note: said, linked, nothing sent, the values kept
  const posts = sent(page, /\/engg\/(drawings|revisions)\//);
  await page.getByTestId('rev-f-note').fill('bars');
  await page.getByTestId('rev-create').click();
  await expect(page.getByTestId('rev-error')).toContainText(/revision/i);
  await expect(page.getByTestId('rev-error')).toContainText(/at least 5/);
  await page.getByTestId('rev-error').getByRole('link').first().click();
  await expect(page.locator('#rev-f-label')).toBeFocused();
  await expect(page.getByTestId('rev-f-note')).toHaveValue('bars');
  // cancelling the drawing asks why on the page: too short said, closed, nothing sent
  await page.getByTestId('dwg-cancel').click();
  await page.getByTestId('dwg-reason').fill('no');
  await page.getByTestId('dwg-reason-go').click();
  await expect(page.getByTestId('dwg-reason-error')).toBeVisible();
  await page.getByTestId('dwg-reason-close').click();
  expect(posts).toEqual([]);
  await everySize(page, page.getByTestId('drawing'), 'p336-after', { selector: TARGETS });
  // another person changes the details meanwhile: this save is refused, not overwritten
  await page.getByTestId('dwg-edit').click();
  const x = await api(request, g.c, 'DOC', g.U('doc2'), 'get', `/engg/drawings/${g.str}`);
  await api(request, g.c, 'DOC', g.U('doc2'), 'patch', `/engg/drawings/${g.str}`, { packageName: 'Piers', rowVersion: x.rowVersion });
  await page.getByTestId('dwg-f-title').fill('Pier 4 reinforcement layout, revised');
  await page.getByTestId('dwg-save').click();
  await expect(page.getByTestId('dwg-edit-error')).toBeVisible();
  await expect(page.getByTestId('dwg-f-title')).toHaveValue('Pier 4 reinforcement layout, revised');
  // the tab in the address, kept on reload; copies said first
  await page.getByTestId('tab-copies').click();
  await expect(page).toHaveURL(/tab=copies/);
  await page.reload();
  await expect(page.getByTestId('dwg-copies')).toContainText(g.U('se'));
  await page.getByTestId('dist-send').click();
  await expect(page.getByTestId('dist-error')).toContainText(/issued revision/i);
  await expect(page.getByTestId('dist-error')).toContainText(/holder/i);
  await page.getByTestId('tab-transmittals').click();
  await expect(page.getByTestId('dwg-transmittals')).toContainText('TRN');
  expect(errors).toEqual([]);
  const qce = await open(browser, info, g.c, 'QCE', g.U('qce'), `/engg/drawing?id=${g.str}`);
  await expect(qce.page.getByTestId('drawing')).toBeVisible();
  await expect(qce.page.getByTestId('dwg-edit')).toHaveCount(0);
  await expect(qce.page.getByTestId('rev-create')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/engg/drawing?id=${g.str}`, 'engg.drawing.view');
});

test('FR-177 P337 Transmittals: the server\'s transmittals, a new one said first with the picks kept, the list state in the address and kept on Back, read for CM, denied to QCE and BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P337${run}`);
  const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), `/engg/transmittals?filter[projectId]=${g.id}`);
  const errors = watch(page);
  await viaMenu(page, '/engg/transmittals');
  await expect(page.getByTestId('eg-transmittals')).toContainText('Mehta Associates');
  // a party of one letter and nothing picked: said, linked, nothing sent
  const posts = sent(page, /\/engg\/transmittals$/);
  await page.getByTestId('tx-new').click();
  await expect(page.getByTestId('tx-f-project')).toHaveValue(String(g.id));
  await page.getByTestId('tx-f-party').fill('M');
  await page.getByTestId('tx-create').click();
  await expect(page.getByTestId('tx-error')).toContainText(/2 to 160/);
  await expect(page.getByTestId('tx-error')).toContainText(/at least one drawing/);
  await page.getByTestId('tx-error').getByRole('link').first().click();
  await expect(page.locator('#tx-f-party')).toBeFocused();
  expect(posts).toEqual([]);
  await page.getByTestId(`tx-pick-${g.strNo}`).check();
  await everySize(page, page.getByTestId('eg-transmittals'), 'p337-after', { selector: TARGETS });
  await page.getByTestId('tx-f-party').fill('Rao Consultants');
  await page.getByTestId('tx-create').click();
  await expect(page.getByTestId('tx-error')).toHaveCount(0);
  await expect(page.getByTestId('transmittal')).toHaveAttribute('data-status', 'DRAFT');
  expect(posts).toHaveLength(1);
  await page.goto(`/engg/transmittals?filter[projectId]=${g.id}`);
  const search = page.getByRole('searchbox').first();
  await search.fill('Mehta'); await search.press('Enter');
  await expect(page).toHaveURL(/Mehta/);
  await page.reload();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Mehta');
  await expect(page.getByTestId('eg-transmittals')).not.toContainText('Rao Consultants');
  await page.getByRole('row', { name: /Mehta Associates/ }).getByRole('link').first().click();
  await expect(page.getByTestId('transmittal')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox').first()).toHaveValue('Mehta');
  expect(errors).toEqual([]);
  const cm = await open(browser, info, g.c, 'CM', g.U('cm'), `/engg/transmittals?filter[projectId]=${g.id}`);
  await expect(cm.page.getByTestId('eg-transmittals')).toContainText('Mehta Associates');
  await expect(cm.page.getByTestId('tx-new')).toHaveCount(0);
  await denied(browser, info, g.c, 'QCE', g.U('qce'), '/engg/transmittals', 'engg.transmittal.view');
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/transmittals', 'engg.transmittal.view');
});

test('FR-178 P338 Transmittal: reached from the list and not the menu, issuing and deleting asked, cancelling asks why, responses said first and kept, amending opens the new one, read for CM, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P338${run}`);
  const { page } = await open(browser, info, g.c, 'DOC', g.U('doc1'), `/engg/transmittal?id=${g.tx}`);
  const errors = watch(page);
  await notInMenu(page, '/engg/transmittal');
  await expect(page.getByTestId('tx-asof')).toContainText(READ);
  await expect(page.getByTestId('transmittal')).toHaveAttribute('data-status', 'DRAFT');
  // issuing and deleting are asked first with the party; dismissed: nothing sent
  const acts = sent(page, /\/engg\/transmittals\/\d+/);
  let said = answer(page, false); await page.getByTestId('tx-submit').click();
  expect(await said).toContain('Mehta Associates');
  said = answer(page, false); await page.getByTestId('tx-delete').click();
  expect(await said).toContain('Mehta Associates');
  // cancelling asks why on the page: too short said, nothing sent
  await page.getByTestId('tx-cancel').click();
  await page.getByTestId('tx-reason').fill('no');
  await page.getByTestId('tx-reason-go').click();
  await expect(page.getByTestId('tx-reason-error')).toBeVisible();
  await page.getByTestId('tx-reason-close').click();
  expect(acts).toEqual([]);
  // issued; a code C without its comment: said, linked to the comment, the code kept, nothing sent
  said = answer(page, true); await page.getByTestId('tx-submit').click(); await said;
  await expect(page.getByTestId('transmittal')).toHaveAttribute('data-status', 'ISSUED');
  const resps = sent(page, /\/responses$/);
  await page.getByTestId(`tx-code-${g.strNo}`).selectOption('C');
  await page.getByTestId('tx-respond').click();
  await expect(page.getByTestId('tx-resp-error')).toContainText(/comments/);
  await page.getByTestId('tx-resp-error').getByRole('link').first().click();
  await expect(page.locator(`#tx-comment-${g.strNo}`)).toBeFocused();
  await expect(page.getByTestId(`tx-code-${g.strNo}`)).toHaveValue('C');
  expect(resps).toEqual([]);
  await everySize(page, page.getByTestId('transmittal'), 'p338-after', { selector: TARGETS });
  await page.getByTestId(`tx-comment-${g.strNo}`).fill('Lap lengths to be shown');
  await page.getByTestId('tx-respond').click();
  await expect(page.getByTestId(`tx-resp-${g.strNo}`)).toContainText('Lap lengths to be shown');
  await expect(page.getByTestId('tx-history')).toContainText(IST);
  // amending asks why and opens the new transmittal
  await page.getByTestId('tx-amend').click();
  await page.getByTestId('tx-reason').fill('The consultant asked for a second copy');
  await page.getByTestId('tx-reason-go').click();
  await expect(page).not.toHaveURL(new RegExp(`id=${g.tx}$`));
  await expect(page.getByTestId('transmittal')).toHaveAttribute('data-status', 'DRAFT');
  expect(errors).toEqual([]);
  const cm = await open(browser, info, g.c, 'CM', g.U('cm'), `/engg/transmittal?id=${g.tx}`);
  await expect(cm.page.getByTestId('transmittal')).toBeVisible();
  await expect(cm.page.getByTestId('tx-amend')).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), `/engg/transmittal?id=${g.tx}`, 'engg.transmittal.view');
});

test('FR-179 P339 Current Drawings for my Site: only the current IFC, the filters in the address, the copy acknowledged once, read for QCE, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P339${run}`);
  const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/engg/site');
  const errors = watch(page);
  await viaMenu(page, '/engg/site');
  await expect(page.getByTestId('site-asof')).toContainText(READ);
  await expect(page.getByTestId(`site-${g.strNo}`)).toHaveAttribute('data-revision', 'A');
  await expect(page.getByTestId(`site-${g.ifaNo}`)).toHaveCount(0);
  await expect(page.getByTestId(`site-copy-${g.strNo}`)).toContainText('not yet acknowledged');
  await everySize(page, page.getByTestId('eg-site'), 'p339-after', { selector: TARGETS });
  // the discipline in the address, kept on reload
  await page.getByTestId('site-discipline').selectOption('CIVIL');
  await expect(page).toHaveURL(/discipline=CIVIL/);
  await page.reload();
  await expect(page.getByTestId('site-discipline')).toHaveValue('CIVIL');
  await expect(page.getByTestId(`site-${g.strNo}`)).toHaveCount(0);
  await page.getByTestId('site-discipline').selectOption('');
  await expect(page).not.toHaveURL(/discipline=/);
  // acknowledged once, saying so
  const acks = sent(page, /\/ack/);
  await page.getByTestId(`site-ack-${g.strNo}`).click();
  await expect(page.getByTestId('site-note')).toContainText(g.strNo);
  await expect(page.getByTestId(`site-copy-${g.strNo}`)).toHaveText('Acknowledged');
  expect(acks).toHaveLength(1);
  expect(errors).toEqual([]);
  const qce = await open(browser, info, g.c, 'QCE', g.U('qce'), '/engg/site');
  await expect(qce.page.getByTestId(`site-${g.strNo}`)).toBeVisible();
  await expect(qce.page.getByTestId(`site-ack-${g.strNo}`)).toHaveCount(0);
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/site', 'engg.drawing.view');
});

test('FR-180 P340 RFI Dashboard: the server\'s figures read in India time, the project in the address, a tile opens the register for the project, read for QS, denied to BD', async ({ browser, request }, info) => {
  const g = await projEnggSeed(request, `P340${run}`);
  const { page } = await open(browser, info, g.c, 'DESIGN', g.U('des'), '/engg/rfi-dashboard');
  const errors = watch(page);
  await viaMenu(page, '/engg/rfi-dashboard');
  await expect(page.getByTestId('rfid-asof')).toContainText(READ);
  const d = await api(request, g.c, 'DESIGN', g.U('des'), 'get', `/engg/rfi-dashboard?projectId=${g.id}`);
  for (const x of d.tiles) await expect(page.getByTestId(`rfid-tile-${x.key}`)).toHaveAttribute('data-value', String(x.value));
  await expect(page.getByTestId('rfid-tile-critical')).toHaveAttribute('data-value', '1');
  await expect(page.getByTestId('rfid-critical')).toContainText('Sleeve clashes with beam B12 bars');
  await page.getByTestId('rfid-project').selectOption(String(g.id));
  await expect(page).toHaveURL(new RegExp(`projectId=${g.id}`));
  await page.reload();
  await expect(page.getByTestId('rfid-project')).toHaveValue(String(g.id));
  await everySize(page, page.getByTestId('rfi-dash'), 'p340-after', { selector: TARGETS });
  await page.getByTestId('rfid-tile-open').getByRole('link').click();
  await expect(page).toHaveURL(/\/engg\/rfis/);
  await page.goBack();
  await expect(page.getByTestId('rfid-project')).toHaveValue(String(g.id));
  expect(errors).toEqual([]);
  const qs = await open(browser, info, g.c, 'QS', g.U('qs'), '/engg/rfi-dashboard');
  await expect(qs.page.getByTestId('rfid-tile-critical')).toHaveAttribute('data-value', '1');
  await denied(browser, info, g.c, 'BD', g.U('bd'), '/engg/rfi-dashboard', 'engg.rfi.view');
});
