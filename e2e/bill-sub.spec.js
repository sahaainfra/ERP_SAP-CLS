import { test, expect } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, watch, world } from './hse-helpers.js';
import { evidence } from './output.js';

// Part 22.05 in the browser: the site engineer records a joint measurement against a work order item, the subcontractor coordinator records the subcontractor's signature, the QS verifies it; the QS prepares the subcontractor bill (the form shows the items, the recoveries and the net before saving), the chain approves it, and the bill goes out as a PDF.
const OUT = evidence('docs/erp/screenshots/bill-sub');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
async function decide(request, c, roles, user) { const tasks = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows; for (const t of tasks) await api(request, c, roles, user, 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'ok' }); return tasks.length; }
test('FR-01 FR-03 FR-05 Subcontractor measurement, signature, verification, bill with recoveries, approval', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const t = `s${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['se', 'SE'], ['sub', 'SUBCO'], ['qs', 'QS'], ['qs2', 'QS'], ['pm', 'PM'], ['pd', 'PD']]);
  const d = db(); const sub = fill(d, 'mdm_partners', { company_id: c, code: `SB-${t}`, legal_name: 'Shree Earthworks', constitution: 'PARTNERSHIP', partner_status: 'ACTIVE' }); fill(d, 'mdm_partner_roles', { company_id: c, partner_id: sub, partner_role: 'SUBCONTRACTOR' });
  const wo = fill(d, 'ctr_work_orders', { company_id: c, wo_no: `WO-${t}`, org_project_id: s.A, subcontractor_id: sub, wo_type: 'ITEM_RATE', title: 'Earthwork', status: 'APPROVED', wo_state: 'ACCEPTED', value_paise: 8_000_000, retention_bp: 500, sd_bp: 250, advance_bp: 0, advance_recovery_bp: 0, tds_section: '194C', gst_mode: 'FORWARD', gst_bp: 1800, payment_days: 30 });
  fill(d, 'ctr_wo_items', { company_id: c, wo_id: wo, line_no: 1, item_kind: 'CUSTOM', description: 'Earthwork in embankment', uom: 'cum', qty_th: 100_000, rate_x4: 8_000_000, amount_paise: 8_000_000 });
  const se = await open(browser, info, c, 'SE', s.u('se'), '/bill/sub-measure?new=1'); const p = se.page; const errors = watch(p);
  await expect(p.getByTestId('bill-sm-form')).toBeVisible(); await p.getByTestId('bill-sm-wo').selectOption(String(wo)); await p.getByTestId('bill-sm-item').selectOption({ index: 1 }); await p.getByTestId('bill-sm-description').fill('Embankment chainage 0 to 200'); await p.getByTestId('bill-sm-qty').fill('60'); await expect(p.getByTestId('bill-sm-room')).toContainText('100'); await noOverflow(p); await shot(p, '1-measure', info);
  await p.getByTestId('bill-sm-save').click(); await expect(p.getByTestId('bill-sm-object')).toBeVisible(); const murl = p.url().replace(/^https?:\/\/[^/]+/, ''); await expect(p.getByTestId('bill-sm-qty-value')).toContainText('60');
  const sb = await open(browser, info, c, 'SUBCO', s.u('sub'), murl); await sb.page.getByTestId('bill-sm-signer').fill('R. Patel'); await sb.page.getByTestId('bill-sm-sigref').fill('SIG-1'); await noOverflow(sb.page); await shot(sb.page, '2-sign', info); await sb.page.getByTestId('bill-sm-sign').click(); await expect(sb.page.getByTestId('bill-sm-object')).toHaveAttribute('data-state', 'SIGNED');
  const qs = await open(browser, info, c, 'QS', s.u('qs'), murl); await qs.page.getByTestId('bill-sm-verify').click(); await expect(qs.page.getByTestId('bill-sm-object')).toHaveAttribute('data-state', 'VERIFIED');
  await qs.page.goto('/bill/sub-bill-new'); await qs.page.getByTestId('bill-sb-wo').selectOption(String(wo)); await expect(qs.page.getByTestId('bill-sb-preview')).toBeVisible(); await expect(qs.page.getByTestId('bill-sb-preview-items').getByTestId('bill-sb-item')).toHaveCount(1);
  await qs.page.getByTestId('bill-sb-add-manual').click(); await qs.page.getByTestId('bill-sb-manual-amount').fill('500'); await qs.page.getByTestId('bill-sb-manual-reason').fill('Hire of the scaffolding'); await expect(qs.page.locator('[data-testid="bill-sb-preview"] [data-kind="RETENTION"]')).toHaveCount(1); await expect(qs.page.locator('[data-testid="bill-sb-preview"] [data-kind="TDS"]')).toHaveCount(1); await noOverflow(qs.page); await shot(qs.page, '3-prepare', info);
  await qs.page.getByTestId('bill-sb-save').click(); await expect(qs.page.getByTestId('bill-sb-object')).toBeVisible(); const url = qs.page.url().replace(/^https?:\/\/[^/]+/, ''); await expect(qs.page.getByTestId('bill-sb-gross')).toContainText('48,000'); await qs.page.getByTestId('bill-sb-tab-deductions').click(); await expect(qs.page.locator('[data-testid="bill-sb-deduction"][data-kind="CESS"]')).toHaveCount(1); await qs.page.getByTestId('bill-sb-tab-summary').click(); await noOverflow(qs.page); await shot(qs.page, '4-bill', info);
  await qs.page.getByTestId('bill-submit').click(); await expect(qs.page.getByTestId('bill-sb-object')).toHaveAttribute('data-status', 'SUBMITTED'); await decide(request, c, 'SE', s.u('se')); await decide(request, c, 'QS', s.u('qs2')); await decide(request, c, 'PM', s.u('pm')); await qs.page.reload(); await expect(qs.page.getByTestId('bill-sb-object')).toHaveAttribute('data-status', 'APPROVED'); await expect(qs.page.getByTestId('bill-sb-object')).toHaveAttribute('data-compliance', 'OK'); await shot(qs.page, '5-approved', info);
  const billId = new URL(qs.page.url()).searchParams.get('id');
  await expect.poll(async () => (await api(request, c, 'QS', s.u('qs'), 'get', `/bill/sub-bills/${billId}`)).payableState, { timeout: 20_000 }).toBe('POSTED');
  await qs.page.reload();
  await qs.page.getByTestId('bill-sb-tab-summary').click();
  await expect(qs.page.getByTestId('bill-sb-summary')).toContainText(/APB\/\d+/);
  await shot(qs.page, '7-payable-reference', info);
  const dl = qs.page.waitForEvent('download'); await qs.page.getByTestId('bill-print').click(); expect((await dl).suggestedFilename()).toMatch(/\.pdf$/);
  await qs.page.goto('/bill/sub-bills'); await expect(qs.page.getByTestId('bill-sub-bills')).toBeVisible(); await noOverflow(qs.page); await shot(qs.page, '6-list', info); await qs.page.goto('/bill/sub-measure'); await expect(qs.page.getByTestId('bill-sub-measure')).toBeVisible();
  const pd = await open(browser, info, c, 'PD', s.u('pd'), '/bill/sub-bill-new');
  await expect(pd.page.getByTestId('no-permission')).toBeVisible();
  await expect(pd.page.getByTestId('bill-sb-save')).toHaveCount(0); void url;
  expect(errors, errors.join('\n')).toEqual([]);
});
