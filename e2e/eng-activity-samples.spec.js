import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, sql, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100). P120 Project Activity Feed (part 04.14) and P121 Sample Documents (part 04.01): totals, IST day boundaries, pages past 200 entries, the address, drafts kept
// through errors, retries that do not duplicate, and access for the maker, an approver and an unrelated person. Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });

test('FR-04 P120 Project Activity Feed totals, IST dates, pages, address and scope', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P120');
  const pm = 'p120-pm';
  people(c, [[pm, ['PM'], 'Meera Manager'], ['p120-se', ['SE'], 'Suresh Engineer']]);
  const a = await api(request, c, 'PM', pm, 'post', '/iam/org/projects', { code: 'P120A', name: 'Ring Road', type: 'ROAD' });
  const b = await api(request, c, 'PM', pm, 'post', '/iam/org/projects', { code: 'P120B', name: 'Metro Depot', type: 'BUILDING' });
  const docs = [];
  for (const [title, amount] of [['Shuttering for the bridge', '12000.00'], ['Cement for the culvert', '48500.50'], ['Kerb stones', '9100.00']]) docs.push(await api(request, c, 'SE', 'p120-se', 'post', '/eng/sample-docs', { title, amount, projectId: a.id }));
  const other = await api(request, c, 'SE', 'p120-se', 'post', '/eng/sample-docs', { title: 'Depot crane hire', amount: '7000.00', projectId: b.id });
  const comment = (doc, body) => api(request, c, 'PM', pm, 'post', '/col/comments', { entity: 'sample_doc', id: String(doc.id), body });
  await comment(other, 'Only on the depot project');
  // two comments either side of midnight in India: 23:30 IST on 4 Dec and 00:30 IST on 5 Dec (both 4 Dec in UTC)
  const late = await comment(docs[0], 'Late check on 4 December');
  const early = await comment(docs[1], 'Early check on 5 December');
  sql('UPDATE col_comments SET created_at = ? WHERE id = ?', '2026-12-04T18:00:00.000Z', late.id);
  sql('UPDATE col_comments SET created_at = ? WHERE id = ?', '2026-12-04T19:00:00.000Z', early.id);
  const feed = async (q) => api(request, c, 'PM', pm, 'get', `/col/feed?projectId=${a.id}&limit=1${q}`);
  const server = await feed('');

  const { page } = await open(browser, info, c, 'PM', pm, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/projects/activity"]').first().click();
  const report = page.getByTestId('project-activity');
  await expect(report.getByRole('heading', { name: 'Project Activity Feed', level: 1 })).toBeVisible();
  await page.getByTestId('paf-project').selectOption(String(a.id));
  await expect(page).toHaveURL(new RegExp(`/projects/activity\\?project=${a.id}$`));
  await expect(page.getByTestId('paf-total')).toHaveText(String(server.total));
  await expect(page.getByTestId('paf-scope')).toContainText('India time (IST)');
  await expect(report.locator('[data-testid^="tl-"]')).toHaveCount(server.total);
  await expect(report).not.toContainText('Only on the depot project'); // no other project's activity
  await expect(report).not.toContainText('Depot crane hire');
  await everySize(page, report, 'p120-after', { selector: 'button:visible, select:visible, input:visible, .op-timeline a:visible' });

  // the IST day: 5 Dec holds the 00:30 comment and not the 23:30 one
  await report.getByLabel('From').fill('2026-12-05');
  await report.getByLabel('To').fill('2026-12-05');
  await expect(page).toHaveURL(/from=2026-12-05&to=2026-12-05/);
  await expect(page.getByTestId('paf-range')).toHaveText('05-Dec-2026 to 05-Dec-2026');
  const day = report.locator('[data-testid="tl-comment"]');
  await expect(day.filter({ hasText: 'Early check on 5 December' })).toHaveCount(1);
  await expect(day.filter({ hasText: 'Late check on 4 December' })).toHaveCount(0);
  await report.getByLabel('To').fill('2026-12-04');
  await expect(page.getByTestId('paf-range-error')).toBeVisible();
  await report.getByLabel('From').fill('2026-12-04');
  await expect(day.filter({ hasText: 'Late check on 4 December' })).toHaveCount(1);
  await expect(day.filter({ hasText: 'Early check on 5 December' })).toHaveCount(0);
  await page.getByTestId('paf-clear').click();
  await expect(page).toHaveURL(new RegExp(`project=${a.id}$`));
  await expect(page.getByTestId('paf-total')).toHaveText(String(server.total));

  // a search waits for typing to stop and lands in the address; nothing matching gives the empty state
  await report.getByLabel('Search').fill('culvert');
  await expect(page).toHaveURL(/q=culvert/);
  expect(Number(await page.getByTestId('paf-total').textContent())).toBe((await feed('&q=culvert')).total);
  await report.getByLabel('Search').fill('zzz-nothing');
  await expect(report.getByTestId('empty-state')).toBeVisible();
  await page.getByTestId('paf-clear').click();

  // past 200 entries: 210 more comments, then page 5 (entries 201 to 250) and back
  for (let i = 1; i <= 210; i += 1) await comment(docs[2], `Pour log ${String(i).padStart(3, '0')}`);
  const big = await feed('');
  await page.reload();
  await expect(page.getByTestId('paf-total')).toHaveText(String(big.total));
  await expect(page.getByTestId('paf-status')).toHaveText(`Entries 1 to 50 of ${big.total}, newest first.`);
  for (let p = 2; p <= 5; p += 1) await page.getByTestId('paf-older').click();
  await expect(page).toHaveURL(/page=5/);
  await expect(page.getByTestId('paf-status')).toHaveText(`Entries 201 to ${Math.min(250, big.total)} of ${big.total}, newest first.`);
  const fifth = await api(request, c, 'PM', pm, 'get', `/col/feed?projectId=${a.id}&limit=50&offset=200`);
  await expect(report.locator('[data-testid^="tl-"]')).toHaveCount(fifth.rows.length);
  await expect(page.locator('#paf-results')).toBeFocused();
  // the address brings the same page back after a reload and after Back
  await page.reload();
  await expect(page.getByTestId('paf-status')).toHaveText(`Entries 201 to ${Math.min(250, big.total)} of ${big.total}, newest first.`);
  await page.goto('/');
  await page.goBack();
  await expect(page.getByTestId('paf-status')).toContainText('Entries 201');
  // a shared link to a filtered page past the end moves to the last page
  await page.goto(`/projects/activity?project=${a.id}&kind=comment&page=40`);
  const comments = await feed('&kinds=comment');
  const lastPage = Math.ceil(comments.total / 50);
  await expect(page).toHaveURL(new RegExp(`page=${lastPage}`));
  await expect(page.getByRole('button', { name: /^Comments/ })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);

  // an approver (PD) and an auditor (AUD) hold the right; each sees only the records they may open, as the server counts them. AUD may not open sample documents, so their entries stay hidden.
  for (const [roles, user] of [['PD', 'p120-approver'], ['AUD', 'p120-auditor']]) {
    const expected = (await api(request, c, roles, user, 'get', `/col/feed?projectId=${a.id}&limit=1`)).total;
    expect(expected).toBe(roles === 'PD' ? big.total : 0);
    const o = await open(browser, info, c, roles, user, `/projects/activity?project=${a.id}`);
    await expect(o.page.getByTestId('paf-total')).toHaveText(String(expected));
  }
  // an unrelated person (EMP) has no right and no menu entry
  const emp = await open(browser, info, c, 'EMP', 'p120-employee', '/projects/activity');
  await expect(emp.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(emp.page)).locator('a[href="/projects/activity"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'p120-admin', 'patch', '/core/feature-flags/ff.eng.p0414', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Project Activity Feed access' });
  await page.goto('/projects/activity');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/projects/activity"]')).toHaveCount(0);
});

test('AC-01 FR-02 P121 Sample Documents validation, kept values, retries, conflicts, address and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, 'P121');
  const se = 'p121-maker';
  people(c, [[se, ['SE'], 'Suresh Engineer'], ['p121-approver', ['PM'], 'Meera Manager']]);
  for (const [title, amount] of [['Shuttering for the bridge', '12000.00'], ['Cement for the culvert', '48500.50'], ['Kerb stones', '9100.00']]) await api(request, c, 'SE', se, 'post', '/eng/sample-docs', { title, amount });
  const server = async (q = '') => api(request, c, 'SE', se, 'get', `/eng/sample-docs?limit=100${q}`);
  const { page, context } = await open(browser, info, c, 'SE', se, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/engine/sample-docs"]').first().click();
  const root = page.getByTestId('sample-docs');
  await expect(root.getByRole('heading', { name: 'Sample Documents', level: 1 })).toBeVisible();
  await expect(root.locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('sd-count')).toContainText(`${(await server()).total} document(s)`);

  // an untouched draft is not sent: the summary names both fields, takes focus and moves to the field
  await page.getByTestId('sd-new').click();
  const form = page.getByTestId('sd-new-form');
  await everySize(page, root, 'p121-after');
  let sent = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && /\/api\/v1\/eng\/sample-docs$/.test(r.url())) sent += 1; });
  await form.getByTestId('sd-save').click();
  const summary = form.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary.getByRole('link')).toHaveText(['Title: Give a title of at least 3 characters.', 'Amount (₹): Enter the amount in rupees.']);
  await summary.getByRole('link', { name: /^Amount/ }).click();
  await expect(form.getByTestId('sd-amount-input')).toBeFocused();
  expect(sent).toBe(0);
  // wrong values stay on screen with their messages
  await form.getByTestId('sd-title').fill('ab');
  await form.getByTestId('sd-amount-input').fill('12.345');
  await form.getByTestId('sd-save').click();
  await expect(summary.getByRole('link')).toHaveCount(2);
  await expect(form.getByTestId('sd-title')).toHaveValue('ab');
  await expect(form.getByTestId('sd-amount-input')).toHaveAttribute('aria-invalid', 'true');
  expect(sent).toBe(0);

  // the answer to Save is lost: the values stay, and Save again gives one document, not two
  await form.getByTestId('sd-title').fill('Scaffolding for pier 4');
  await form.getByTestId('sd-amount-input').fill('35000.00');
  await page.route('**/api/v1/eng/sample-docs', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  }, { times: 1 });
  await form.getByTestId('sd-save').click();
  await expect(summary).toContainText('The document could not be sent');
  await expect(form.getByTestId('sd-title')).toHaveValue('Scaffolding for pier 4');
  await form.getByTestId('sd-save').click();
  await expect(page.getByTestId('sd-notice')).toHaveText(/^WSD-\d+ saved as a draft\.$/);
  const made = (await server('&q=Scaffolding')).rows;
  expect(made).toHaveLength(1);
  await expect(page).toHaveURL(new RegExp(`open=${made[0].id}$`));
  await expect(page.getByTestId('sd-detail')).toContainText('Scaffolding for pier 4');

  // someone else changes the document while it is being edited: the conflict keeps the typed values until the latest version is loaded
  await page.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByTestId('sd-edit-form');
  await edit.getByTestId('sd-title').fill('Scaffolding for pier 4 and 5');
  const doc = await api(request, c, 'SE', se, 'get', `/eng/sample-docs/${made[0].id}`);
  await api(request, c, 'SE', se, 'put', `/eng/sample-docs/${doc.id}`, { title: 'Scaffolding for pier 4 (site office)', amount: '35000.00', version: doc.version });
  await edit.getByTestId('sd-save').click();
  await expect(edit.getByTestId('error-summary')).toContainText('changed by someone else');
  await expect(edit.getByTestId('sd-title')).toHaveValue('Scaffolding for pier 4 and 5');
  await edit.getByTestId('sd-reload').click();
  await expect(page.getByTestId('sd-edit-form').getByTestId('sd-title')).toHaveValue('Scaffolding for pier 4 (site office)');
  await page.getByTestId('sd-edit-form').getByRole('button', { name: 'Cancel' }).click();

  // no connection: Submit waits for it and says so, then is sent once when it returns
  await context.setOffline(true);
  await page.getByTestId('sd-submit').click();
  await expect(page.getByTestId('sd-waiting')).toContainText('Waiting for the connection');
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Workflow Instance', level: 1 })).toBeVisible();
  const submitted = await api(request, c, 'SE', se, 'get', `/eng/sample-docs/${doc.id}`);
  expect(submitted.status).toBe('IN_APPROVAL');
  expect(page.url()).toContain(`id=${submitted.workflow.id}`);
  // the answer to Submit is lost: the page reads the document back, says it went into approval and offers the approval, with no second submission
  const kerb = (await server('&q=Kerb')).rows[0];
  await page.goto(`/engine/sample-docs?open=${kerb.id}`);
  let submits = 0;
  await page.route('**/api/v1/eng/sample-docs/*/submit', async (route) => { submits += 1; expect((await route.fetch()).status()).toBeLessThan(300); await route.abort(); }, { times: 1 });
  await page.getByTestId('sd-submit').click();
  await expect(page.getByTestId('sd-notice')).toHaveText(`${kerb.docNo} was already submitted into approval. Open the approval below.`);
  await expect(page.getByTestId('sd-error')).toHaveCount(0);
  await expect(page.getByTestId('sd-submit')).toHaveCount(0);
  const kerbNow = await api(request, c, 'SE', se, 'get', `/eng/sample-docs/${kerb.id}`);
  expect([kerbNow.status, submits]).toEqual(['IN_APPROVAL', 1]);
  await page.getByTestId('sd-approval').getByRole('link', { name: 'Open the approval' }).click();
  await expect(page).toHaveURL(new RegExp(`id=${kerbNow.workflow.id}$`));

  // filters, page and open document live in the address
  await page.goto('/engine/sample-docs');
  await page.getByTestId('sd-status').selectOption('DRAFT');
  await expect(page).toHaveURL(/status=DRAFT$/);
  await expect(root.locator('tbody tr')).toHaveCount((await server('&status=DRAFT')).total);
  await page.getByTestId('sd-q').fill('culvert');
  await expect(page).toHaveURL(/status=DRAFT&q=culvert$/);
  await expect(root.locator('tbody tr')).toHaveCount(1);
  await root.getByRole('link', { name: /WSD-/ }).click();
  await expect(page).toHaveURL(/status=DRAFT&q=culvert&open=\d+$/);
  await page.reload();
  await expect(page.getByTestId('sd-detail')).toContainText('Cement for the culvert');
  await expect(page.getByTestId('sd-q')).toHaveValue('culvert');
  await page.getByTestId('sd-q').fill('zzz');
  await expect(root.getByTestId('empty-state').filter({ hasText: 'No document matches' })).toBeVisible();
  await page.getByTestId('sd-clear').click();
  await expect(root.locator('tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);

  // the approver sees the document but may not change or submit it; an unrelated person has no right and no menu entry
  const pm = await open(browser, info, c, 'PM', 'p121-approver', `/engine/sample-docs?open=${doc.id}`);
  await expect(pm.page.getByTestId('sd-detail')).toContainText('In approval');
  await expect(pm.page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(pm.page.getByTestId('sd-submit')).toHaveCount(0);
  const emp = await open(browser, info, c, 'EMP', 'p121-employee', '/engine/sample-docs');
  await expect(emp.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(emp.page)).locator('a[href="/engine/sample-docs"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'p121-admin', 'patch', '/core/feature-flags/ff.eng.p0401', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify Sample Documents access' });
  await page.goto('/engine/sample-docs');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/engine/sample-docs"]')).toHaveCount(0);
});
