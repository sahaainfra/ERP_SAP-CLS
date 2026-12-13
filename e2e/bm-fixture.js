// Part 27 (briefs P726–P728): the synthetic world of the report archive, the metric catalogue and the report catalogue.
import { expect } from '@playwright/test';
import { db, fill, H } from './hse-helpers.js';
import { bxWorld } from './bx-fixture.js';

// The world of e2e/bx-fixture.js (HWY with records, BLD with none, the p2701–p2708 flags), and:
//  - the IT administrator and the planner (they read the metric catalogue; the IT administrator queues the monthly capture);
//  - the site progress flag, so the report catalogue lists the site's own report;
//  - an approved progress period of HWY with its SPI and CPI (the project metric "SPI" has a source value; BLD has none);
//  - the monthly capture of the metrics, done;
//  - the director's morning reports of five days (yesterday back to five days before it) and one of the project manager's (yesterday), so the
//    archive has date boundaries to keep and another person's report it must not show.
export const BM_ROLES = ['ITADM', 'PLAN'];
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** @returns {Promise<any>} */
export async function bmWorld(request, tag) {
  const w = await bxWorld(request, tag);
  const d = db();
  try {
    for (const r of BM_ROLES) fill(d, 'iam_users', { company_id: w.c, username: w.u(r), display_name: w.u(r), roles_json: JSON.stringify([r]), email: `${w.u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.site.p1405', ?, 'P726 fixture', 0, 1)").run(w.c);
    w.progressPeriod = Number(d.prepare("INSERT INTO prs_periods (company_id, doc_no, org_project_id, period_type, period_start, period_end, status) VALUES (?, ?, ?, 'MONTH', ?, ?, 'APPROVED')")
      .run(w.c, `${w.T}-PRS1`, w.hwy, `${w.period}-01`, addDays(`${w.today.slice(0, 7)}-01`, -1)).lastInsertRowid);
    d.prepare('INSERT INTO prs_evm (company_id, org_project_id, period_id, period_end, spi, cpi) VALUES (?, ?, ?, ?, 8750, 9500)').run(w.c, w.hwy, w.progressPeriod, addDays(`${w.today.slice(0, 7)}-01`, -1));
  } finally { d.close(); }
  // the director's reports of five days and the project manager's of yesterday (each is its recipient's alone)
  w.days = [0, 1, 2, 3, 4].map((n) => addDays(w.reportDate, -n));
  w.reports = {};
  for (const day of w.days) w.reports[day] = await w.as('DIR', 'get', `/bi/morning-reports/current?date=${day}`);
  w.pmReport = await w.as('PM', 'get', `/bi/morning-reports/current?date=${w.reportDate}`);
  // the monthly capture of the metrics (as the IT administrator), so the catalogue has its history and the project metrics their observations
  await w.as('ITADM', 'post', '/bi/metrics/snapshots', {});
  await expect.poll(async () => (await (await request.get('/api/v1/bi/metrics', { headers: H('PD', w.c, w.u('PD')) })).json()).data?.freshness, { timeout: 30_000 }).toBe('CURRENT');
  const archive = await (await request.get('/api/v1/bi/morning-reports', { headers: H('DIR', w.c, w.u('DIR')) })).json();
  expect(archive.data.total).toBe(w.days.length);
  return w;
}
