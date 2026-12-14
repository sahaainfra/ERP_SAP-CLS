// Part 166.2 — device text sizing and responsive table labels.
import { test, expect } from '@playwright/test';
import { api, company, everySize, open, people, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100). Parts of the first UI v3 layer (closed PR #8) ported onto main's layer (166.2): the text size of
// this device in the account menu (S / M / L / XL, text-size.css) and the labels of the phone cards of tables (tableLabels.js).
// Standard: docs/erp/UI_V3_DESIGN_AND_MOBILE_STANDARD.md, M-03, M-04 and M-07.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const px = (page, sel) => page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

test('M-07 the text size of this device: chosen in the account menu, applied at once, kept after a reload, and the page still fits at every size', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(180_000);
  const c = await company(request, `TXS${run}`);
  people(c, [['txs-est', ['EST'], 'Esha Estimator']]);
  const b = await api(request, c, 'EST', 'txs-est', 'post', '/mdm/sor-books', { code: 'DSR-DL', name: 'CPWD Delhi Schedule of Rates', authority: 'CPWD', year: 2025, region: 'DL' });
  await api(request, c, 'EST', 'txs-est', 'put', `/mdm/sor-books/${b.id}/items`, { items: [{ itemCode: '5.1.2', description: 'Providing and laying RCC M25 in superstructure', uom: 'CUM', rate: '8000' }] });
  const { page } = await open(browser, info, c, 'EST', 'txs-est', `/admin/schedule-of-rates?book=${b.id}`);
  const errors = watch(page);
  await expect(page.getByTestId('sor-item')).toHaveCount(1);
  // normal: the generated tokens, untouched
  const normal = await px(page, '[data-testid="sor-detail"] h2');
  const body = await px(page, '[data-testid="sor-item"] td');
  await expect(page.locator('html')).not.toHaveAttribute('data-text-size', /s|l|xl/);
  await page.getByTestId('user-menu').click();
  await expect(page.getByTestId('text-size')).toHaveValue('m');
  await page.getByTestId('text-size').selectOption('xl');
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xl');
  expect(await px(page, '[data-testid="sor-item"] td')).toBeCloseTo(body * 1.25, 1);
  expect(await px(page, '[data-testid="sor-detail"] h2')).toBeGreaterThan(normal);
  await page.keyboard.press('Escape');
  // kept on this device after a reload, and the page fits with no cut-off target at every size
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xl');
  await expect(page.getByTestId('sor-item')).toHaveCount(1);
  await everySize(page, page.getByTestId('schedules-of-rates'), 'text-size-xl');
  // small text: smaller, but not the inputs of a touch screen (checked in the mobile project of ui-v3); back to normal restores the tokens
  await page.getByTestId('user-menu').click();
  await page.getByTestId('text-size').selectOption('s');
  expect(await px(page, '[data-testid="sor-item"] td')).toBeCloseTo(body * 0.9, 1);
  await page.getByTestId('text-size').selectOption('m');
  expect(await px(page, '[data-testid="sor-item"] td')).toBeCloseTo(body, 1);
  expect(errors).toEqual([]);
});

test('M-03 on a phone an input that is 16 px at normal text stays at least 16 px with small text, so focusing it does not zoom the page', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'mobile', 'A touch screen.');
  const c = await company(request, `TXP${run}`);
  people(c, [['txp-est', ['EST'], 'Esha Estimator']]);
  const { page } = await open(browser, info, c, 'EST', 'txp-est', '/admin/rate-library');
  await page.getByTestId('rl-new').click();
  const sizes = () => page.locator('main input, main select').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => parseFloat(getComputedStyle(e).fontSize)));
  const normal = await sizes();
  expect(normal.length).toBeGreaterThan(3);
  await page.evaluate(() => { document.documentElement.dataset.textSize = 's'; });
  const small = await sizes();
  normal.forEach((n, i) => { if (n >= 16) expect(small[i], `input ${i}`).toBeGreaterThanOrEqual(16); });
});

test('M-04 a table cell without a label takes its column name on a phone card; a label the page wrote is kept; an opted-out table is left alone', async ({ browser, request }, info) => {
  const c = await company(request, `TBL${run}`);
  people(c, [['tbl-est', ['EST'], 'Esha Estimator']]);
  const { page } = await open(browser, info, c, 'EST', 'tbl-est', '/admin/rate-library');
  const errors = watch(page);
  await expect(page.getByTestId('rate-library')).toBeVisible();
  // a table the page adds later, as a page written before the cards would: cells without labels, one with its own
  await page.evaluate(() => {
    const box = document.createElement('div');
    box.innerHTML = '<table data-testid="t-late"><thead><tr><th>Item</th><th>Quantity</th><th>Rate (₹)</th><th>Amount</th></tr></thead><tbody><tr><th scope="row">CEM-00001</th><td data-label="Qty">12</td><td>450.00</td><td>5,400.00</td></tr><tr><td colspan="3">Total</td><td>5,400.00</td></tr></tbody></table>'
      + '<div data-no-cards><table data-testid="t-off"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table></div>';
    document.querySelector('main').append(box);
  });
  const late = page.getByTestId('t-late');
  await expect(late.locator('td').nth(1)).toHaveAttribute('data-label', 'Rate (₹)');
  await expect(late.locator('td').nth(0)).toHaveAttribute('data-label', 'Qty');
  await expect(late.locator('td').nth(2)).toHaveAttribute('data-label', 'Amount');
  await expect(late.locator('td').nth(3)).not.toHaveAttribute('data-label', /.*/);
  await expect(late.locator('td').nth(4)).toHaveAttribute('data-label', 'Amount');
  await expect(page.getByTestId('t-off').locator('td[data-label]')).toHaveCount(0);
  // rows added later to a table already on the page are labelled too
  await page.evaluate(() => document.querySelector('[data-testid="t-late"] tbody').insertAdjacentHTML('beforeend', '<tr><th scope="row">SND-00001</th><td>3</td><td>1,850.00</td><td>5,550.00</td></tr>'));
  await expect(late.locator('tbody tr').last().locator('td').first()).toHaveAttribute('data-label', 'Quantity');
  // on a phone the card shows the name above the value
  if (info.project.name === 'mobile') expect(await late.locator('td').nth(1).evaluate((el) => getComputedStyle(el, '::before').content)).toBe('"Rate (₹)"');
  expect(errors).toEqual([]);
});
