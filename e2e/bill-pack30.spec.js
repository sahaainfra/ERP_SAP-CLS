import { test, expect } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, watch, world } from './hse-helpers.js';

// PACK-30 in the browser (ff.bill.pack30): the QS raises a cost claim for the value the client did not certify, from the approved certification; the
// client bill shows the secured advance on materials it pays; Prepare RA Bill takes the materials at site. Desktop and phone (360 px), no overflow.
const OUT = 'test-results/pack30';
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
async function decide(request, c, roles, user) { const tasks = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows; for (const t of tasks) await api(request, c, roles, user, 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'ok' }); return tasks.length; }
const flagOn = (d, c) => d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.bill.pack30', ?, 'PACK-30 browser fixture', 0, 1)").run(c);

test('PACK-30 a certification short of the bill raises a cost claim; the bill shows its secured advance; Prepare RA Bill takes the materials at site', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const t = `x${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['qs', 'QS'], ['qs2', 'QS'], ['acc', 'ACCMGR'], ['pd', 'PD']]);
  const d = db(); const own = JSON.stringify([{ stateCode: '27', gstin: '27AAACC1234A1Z5', tradeName: 'CLS Mumbai' }]); if (d.prepare('SELECT 1 FROM core_company_settings WHERE company_id = ?').get(c)) d.prepare('UPDATE core_company_settings SET gstins_json = ? WHERE company_id = ?').run(own, c); else fill(d, 'core_company_settings', { company_id: c, legal_name: 'CLS', gstins_json: own });
  const k = fill(d, 'ctr_contracts', { company_id: c, contract_no: `SHA/${t}`, org_project_id: s.A, title: 'Four-laning', contract_type: 'ITEM_RATE', original_paise: 100_000_000, revised_paise: 100_000_000, retention_bp: 500, payment_terms_json: JSON.stringify({ paymentDays: 28 }), status: 'APPROVED', contract_state: 'ACTIVE' });
  const ded = [{ kind: 'RETENTION', label: 'Retention', basis: 42_000_000, pct: 5, amount: 2_100_000, note: '5%', calc: 'est.percent_amount v1' }, { kind: 'TDS', label: 'Income-tax TDS', basis: 42_000_000, pct: 2, amount: 840_000, note: '2%', calc: 'est.percent_amount v1' }];
  const bid = fill(d, 'bill_client_bills', { company_id: c, bill_no: `SHA/${t}/RA-1`, org_project_id: s.A, contract_id: k, seq_no: 1, period_from: today.slice(0, 8) + '01', period_to: today, status: 'APPROVED', client_state: 'SENT', sent_on: today, gross_paise: 42_000_000, cum_gross_paise: 42_000_000, taxable_paise: 42_000_000, gst_pct_bp: 1800, supply: 'intra', gst_paise: 7_560_000, deductions_json: JSON.stringify(ded), deductions_paise: 2_940_000, net_paise: 46_620_000, escalation_paise: 0 });
  fill(d, 'bill_client_bill_items', { company_id: c, bill_id: bid, line_no: 1, item_kind: 'BOQ', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', rate_x4: 60_000_000, this_qty_th: 20_000, cum_qty_th: 20_000, this_amount_paise: 12_000_000, cum_amount_paise: 12_000_000 }); fill(d, 'bill_client_bill_items', { company_id: c, bill_id: bid, line_no: 2, item_kind: 'BOQ', item_code: '2.2', description: 'Reinforcement steel', uom: 'MT', rate_x4: 600_000_000, this_qty_th: 5_000, cum_qty_th: 5_000, this_amount_paise: 30_000_000, cum_amount_paise: 30_000_000 });
  d.prepare('UPDATE bill_client_bills SET net_paise = net_paise + 65775000 WHERE id = ?').run(bid); d.prepare("INSERT INTO bill_client_bill_secured (company_id, bill_id, input_json, calc_json, paid_paise, status) VALUES (?, ?, '[]', ?, 65775000, 'ACTIVE')").run(c, bid, JSON.stringify({ pct: 75, value: 87_700_000, calc: 'est.percent_amount v1', lines: [{ description: 'Cement OPC 53', uom: 'bag', qtyTh: 400_000, rateX4: 3_800_000, valuePaise: 15_200_000 }, { description: 'TMT bars 16 mm', uom: 'MT', qtyTh: 12_500, rateX4: 580_000_000, valuePaise: 72_500_000 }] }));
  const qs = await open(browser, info, c, 'QS', s.u('qs'), '/bill/certification-new'); const p = qs.page; const errors = watch(p);
  await expect(p.getByTestId('bill-ce-form')).toBeVisible(); await p.getByTestId('bill-ce-bill').selectOption(String(bid)); await p.getByTestId('bill-ce-certno').fill('CERT/P30'); await expect(p.getByTestId('bill-ce-line')).toHaveCount(2);
  await p.getByTestId('bill-ce-qty').first().fill('18'); await p.getByTestId('bill-ce-reason').first().fill('Two cubic metres rejected for honeycombing');
  await p.getByTestId('bill-ce-save').click(); await expect(p.getByTestId('bill-ce-object')).toBeVisible();
  await p.getByTestId('bill-submit').click(); await expect(p.getByTestId('bill-ce-object')).toHaveAttribute('data-status', 'SUBMITTED'); await decide(request, c, 'QS', s.u('qs2')); await p.reload(); await expect(p.getByTestId('bill-ce-object')).toHaveAttribute('data-status', 'APPROVED');
  await expect(p.getByTestId('bill-ce-claim')).toHaveCount(0); flagOn(d, c); await p.reload();
  await expect(p.getByTestId('bill-ce-claim')).toBeVisible(); await expect(p.getByTestId('bill-ce-claim')).toContainText('13,320'); await noOverflow(p); // 12,000 of work + 18 % GST - 5 % retention - 2 % TDS
  await p.getByTestId('bill-ce-claim').click(); const claimLink = p.getByRole('link', { name: /^Claim CL\// }); await expect(claimLink).toBeVisible(); await expect(p.getByTestId('bill-ce-claim')).toHaveCount(0); await noOverflow(p); await shot(p, '1-claim', info);
  await claimLink.click(); await expect(p.getByTestId('ctr-cl-object')).toBeVisible();
  await p.goto(`/bill/client-bills?id=${bid}`); await expect(p.getByTestId('bill-cb-object')).toBeVisible(); await p.getByTestId('bill-cb-tab-summary').click(); await expect(p.getByTestId('bill-cb-sum-secured')).toContainText('6,57,750'); await noOverflow(p); await shot(p, '2-secured', info);
  await p.goto('/bill/client-bill-new'); await expect(p.getByTestId('bill-cb-form')).toBeVisible(); await p.getByTestId('bill-cb-add-secured').click();
  await p.getByTestId('bill-cb-secured-desc').fill('Cement OPC 53'); await p.getByTestId('bill-cb-secured-uom').fill('bag'); await p.getByTestId('bill-cb-secured-qty').fill('400'); await p.getByTestId('bill-cb-secured-rate').fill('380');
  await expect(p.getByTestId('bill-cb-secured-row')).toHaveCount(1); await noOverflow(p); await shot(p, '3-prepare', info);
  expect(errors, errors.join('\n')).toEqual([]);
});
