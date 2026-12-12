// Parts 23.15 and 06.05 (briefs P683–P684): the JV partner statement and the item category mapping.
import { test, expect } from '@playwright/test';
import { H, api, iso, noOverflow, open } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { jvmWorld, userOf } from './jvm-fixture.js';

// P683–P684 at desktop, tablet and phone on the fixture of e2e/jvm-fixture.js (Tower A with last month's billing and cost and a 26 % partner; Tower B with
// nothing; the item categories all mapped but Hired transport, Paint using Civil's, a change of Tools waiting): the statement's project and range are kept in
// the address and checked; a range with nothing posted and a project that does not exist say so; a partner is added after its checks, and the server's
// refusals (the shares would reach 100 %, the partner already has a share) are said with what was typed kept; the mapping counts what changed, checks a
// change before it is sent, says a category sent meanwhile by someone else and drops it, sends the rest for the CFO, who approves it; read-only roles are
// offered nothing to change and the server agrees; the menu and the direct link refuse the roles without the grant.
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= jvmWorld(request, `jvm${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[info.project.name]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const status = (page, text) => page.getByRole('status').filter({ hasText: text });
const fyStart = () => { const t = iso(0); const y = Number(t.slice(0, 4)); return `${Number(t.slice(5, 7)) >= 4 ? y : y - 1}-04-01`; };

test('P683 JV partner statement: project and range kept and checked; nothing posted and a missing project say so; a partner added after its checks with the server refusals at their fields; read-only roles (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/jv');
  await expect(page.getByText('Choose a project')).toBeVisible();
  await expect(page.getByTestId('jv-from')).toHaveValue(fyStart());
  // Tower A: last month's billing and cost, split 74 / 26; the project is kept in the address and a reload keeps it
  await page.getByTestId('jv-project').selectOption(String(w.A));
  await expect(page).toHaveURL(new RegExp(`projectId=${w.A}$`));
  await expect(status(page, `Tower A, posted from ${fyStart()} to `)).toBeVisible();
  await expect(page.getByTestId('jv-lines')).toContainText('Revenue from operations');
  await expect(page.getByTestId('jv-shares')).toContainText(/Larsen Infra\s*26 %/);
  await expect(page.getByTestId('jv-shares')).toContainText(/own share\s*74 %/);
  await page.reload();
  await expect(page.getByTestId('jv-project')).toHaveValue(String(w.A));
  // an end before the start is said at its field and the figures stay
  await page.getByTestId('jv-to').fill(`${Number(fyStart().slice(0, 4))}-03-31`);
  await expect(page.getByTestId('jv-to')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('The end is on or after the start.')).toBeVisible();
  await expect(page.getByTestId('jv-shares')).toBeVisible();
  // only the cost falls in the second half of last month: the result is below nil and said so
  await page.getByTestId('jv-from').fill(`${w.last}-15`);
  await page.getByTestId('jv-to').fill(`${w.last}-28`);
  await expect(page).toHaveURL(new RegExp(`from=${w.last}-15`)); await expect(page).toHaveURL(new RegExp(`to=${w.last}-28`));
  await expect(page.getByTestId('jv-lines')).not.toContainText('Revenue from operations');
  await expect(page.getByTestId('jv-shares').locator('.num-neg').first()).toContainText('negative');
  // adding a partner: nothing typed is said in the summary that takes the focus
  await page.getByTestId('jv-save').click();
  await expect(page.getByTestId('jv-add-errors')).toBeFocused();
  await expect(page.getByTestId('jv-partner')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('jv-share')).toHaveAttribute('aria-invalid', 'true');
  // the partners would reach 106 %: the server's answer at the share, what was typed kept
  await page.getByTestId('jv-partner').fill('Shapoorji Infra');
  await page.getByTestId('jv-share').fill('80');
  await page.getByTestId('jv-save').click();
  await expect(page.getByTestId('jv-add-errors')).toContainText('would reach 106 %');
  await expect(page.getByTestId('jv-share')).toHaveValue('80');
  await expect(page.getByTestId('jv-partner')).toHaveValue('Shapoorji Infra');
  // a partner that already has a share is the server's conflict, said in the summary
  await page.getByTestId('jv-partner').fill('Larsen Infra');
  await page.getByTestId('jv-share').fill('10');
  await page.getByTestId('jv-save').click();
  await expect(page.getByTestId('jv-add-errors')).toContainText('That partner already has a share in the project.');
  await expect(page.getByTestId('jv-shares')).toContainText(/own share\s*74 %/);
  // a valid partner is added, the form emptied and the shares recalculated
  await page.getByTestId('jv-partner').fill('Shapoorji Infra');
  await page.getByTestId('jv-save').click();
  await expect(page.getByTestId('jv-note')).toHaveText('Shapoorji Infra added with 10 %.');
  await expect(page.getByTestId('jv-shares')).toContainText(/Shapoorji Infra\s*10 %/);
  await expect(page.getByTestId('jv-shares')).toContainText(/own share\s*64 %/);
  await expect(page.getByTestId('jv-partner')).toHaveValue('');
  // Tower B: nothing posted, no partner
  await page.getByTestId('jv-project').selectOption(String(w.B));
  await expect(page.getByTestId('jv-nothing')).toBeVisible();
  await expect(page.getByTestId('jv-shares')).toContainText(/own share\s*100 %/);
  await noOverflow(page);
  // a project of no one's says so, with the way back
  await page.goto('/finance/jv?projectId=999999');
  await expect(page.getByTestId('jv-missing')).toContainText('Project not found');
  await page.getByTestId('jv-missing').getByRole('button', { name: 'Pick another project' }).click();
  await expect(page.getByText('Choose a project')).toBeVisible();
  await context.close();
  // the director and the auditor read it; they are offered no partner and the server agrees
  for (const role of ['DIR', 'AUD']) {
    const r = await as(browser, info, w, role, `/finance/jv?projectId=${w.A}`);
    await expect(r.page.getByTestId('jv-shares')).toBeVisible();
    await expect(r.page.getByTestId('jv-add')).toHaveCount(0);
    await r.context.close();
  }
  const refused = await request.post('/api/v1/fin/jv-shares', { headers: H('DIR', w.c, userOf(w, 'DIR')), data: { projectId: w.A, partnerName: 'Someone Else', sharePct: 1 } });
  expect(refused.status()).toBe(403);
  // the finance executive has neither the menu entry nor the direct link
  const fin = await as(browser, info, w, 'FINEX', '/finance');
  await expect((await menu(fin.page)).locator('a[href="/finance/jv"]')).toHaveCount(0);
  await fin.page.goto('/finance/jv');
  await expect(fin.page.getByTestId('no-permission')).toBeVisible();
  await fin.context.close();
});

test('P684 category mapping: what changed counted and checked; a category sent meanwhile said and dropped; the rest sent and approved by the CFO; read-only roles; menu and direct link (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/category-mapping');
  const row = (code) => page.getByTestId('cm-row').filter({ hasText: new RegExp(`^${code} `) });
  await expect(page.getByTestId('cm-status')).toHaveText('1 of 15 active categories have no mapping: Hired transport.');
  await expect(row('PAINT')).toContainText('From CIVIL');
  await expect(row('TOOLS').getByRole('link', { name: `Change #${w.waiting.id} waiting` })).toBeVisible();
  await expect(row('TOOLS').locator('select')).toHaveCount(0);
  // untouched: nothing to send
  await expect(page.getByTestId('cm-send')).toHaveCount(0);
  await expect(page.getByTestId('cm-changed')).toHaveCount(0);
  // a cost code chosen without a consumption account, and no reason: said in the summary, the choice kept
  const options = await row('TRANSPORT').getByTestId('cm-costcode').locator('option').allTextContents();
  await row('TRANSPORT').getByTestId('cm-costcode').selectOption({ label: options.find((o) => o.startsWith('PLT-HIRE')) });
  await expect(page.getByTestId('cm-changed')).toHaveText('1 category(ies) changed and not sent yet.');
  await page.getByTestId('cm-save').click();
  await expect(page.getByTestId('cm-errors')).toBeFocused();
  await expect(page.getByTestId('cm-errors')).toContainText('Consumption account of Hired transport: Choose the consumption account.');
  await expect(page.getByTestId('cm-errors')).toContainText('Reason: Say why: at least 10 characters.');
  await expect(row('TRANSPORT').getByTestId('cm-expense')).toHaveAttribute('aria-invalid', 'true');
  await expect(row('TRANSPORT').getByTestId('cm-costcode').locator('option:checked')).toHaveText(/^PLT-HIRE/);
  // the summary's link takes the focus to the field
  await page.getByTestId('cm-errors').getByRole('link', { name: /Consumption account of Hired transport/ }).click();
  await expect(row('TRANSPORT').getByTestId('cm-expense')).toBeFocused();
  // Transport and Paint are changed; meanwhile another session sends Paint, so the server refuses (409): said, Paint dropped, Transport kept
  const expense = await row('TRANSPORT').getByTestId('cm-expense').locator('option').allTextContents();
  await row('TRANSPORT').getByTestId('cm-expense').selectOption({ label: expense.find((o) => o.startsWith('560002')) });
  await row('PAINT').getByTestId('cm-expense').selectOption({ label: expense.find((o) => o.startsWith('510001')) });
  await expect(page.getByTestId('cm-changed')).toHaveText('2 category(ies) changed and not sent yet.');
  const m = await api(request, w.c, 'ACCMGR', userOf(w, 'ACCMGR'), 'get', '/fin/category-mappings');
  const civil = m.rows.find((r) => r.code === 'CIVIL');
  await api(request, w.c, 'ACCMGR', userOf(w, 'ACCMGR'), 'post', '/fin/category-mappings', { rows: [{ categoryId: w.paint, inventoryAccountId: civil.mapping.inventory.id, expenseAccountId: civil.mapping.expense.id, costCodeId: civil.mapping.costCode.id }], reason: 'Paint booked like civil materials' });
  await page.getByTestId('cm-reason').fill('Hired transport goes to plant hire charges');
  await page.getByTestId('cm-save').click();
  await expect(page.getByTestId('cm-errors')).toContainText('already waiting for approval');
  await expect(row('PAINT')).toContainText('waiting');
  await expect(page.getByTestId('cm-changed')).toHaveText('1 category(ies) changed and not sent yet.');
  await expect(page.getByTestId('cm-reason')).toHaveValue('Hired transport goes to plant hire charges');
  // the rest is sent to the CFO
  await page.getByTestId('cm-save').click();
  await expect(page.getByTestId('cm-note')).toContainText('Item category mapping: 1 category was sent to the CFO for approval');
  await expect(row('TRANSPORT')).toContainText('waiting');
  await expect(page.getByTestId('cm-send')).toHaveCount(0);
  // a change discarded leaves nothing to send
  await row('CEMENT').getByTestId('cm-costcode').selectOption({ index: 0 });
  await expect(page.getByTestId('cm-changed')).toBeVisible();
  await page.getByTestId('cm-discard').click();
  await expect(page.getByTestId('cm-send')).toHaveCount(0);
  await noOverflow(page);
  await context.close();
  // the CFO approves the transport change (the maker cannot); the mapping is complete
  const change = (await api(request, w.c, 'CFO', userOf(w, 'CFO'), 'get', '/fin/changes?status=PENDING&entity=MAPPING')).rows.find((r) => r.change.rows.some((x) => x.categoryId === w.transport));
  const tasks = await api(request, w.c, 'CFO', userOf(w, 'CFO'), 'get', '/workflow/tasks?mine=assigned');
  const task = tasks.rows.find((x) => x.instance.id === change.instanceId);
  await api(request, w.c, 'CFO', userOf(w, 'CFO'), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'Agreed with the plant team' });
  const cfo = await as(browser, info, w, 'CFO', '/finance/category-mapping');
  await expect(cfo.page.getByTestId('cm-status')).toHaveText('Complete: all 15 active categories post to an account and a cost code.');
  await expect(cfo.page.getByTestId('cm-readonly')).toBeVisible();
  await expect(cfo.page.getByTestId('cm-expense')).toHaveCount(0);
  await cfo.context.close();
  // the project manager reads it; the server refuses its change
  const pm = await as(browser, info, w, 'PM', '/finance/category-mapping');
  await expect(pm.page.getByTestId('cm-readonly')).toBeVisible();
  await expect(pm.page.getByTestId('cm-expense')).toHaveCount(0);
  await pm.context.close();
  const refused = await request.post('/api/v1/fin/category-mappings', { headers: H('PM', w.c, userOf(w, 'PM')), data: { rows: [{ categoryId: w.transport, expenseAccountId: civil.mapping.expense.id }], reason: 'Not allowed to propose this' } });
  expect(refused.status()).toBe(403);
  // the site engineer has neither the menu entry nor the direct link
  const se = await as(browser, info, w, 'SE', '/');
  await expect((await menu(se.page)).locator('a[href="/finance/category-mapping"]')).toHaveCount(0);
  await se.page.goto('/finance/category-mapping');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await se.context.close();
});
