import { DatabaseSync } from 'node:sqlite';
import { api, company, people } from './cls-page-helpers.js';

// Synthetic rate analyses for the list checks of P166 (Rate Analyses): a company with an estimator (makes them), a director (releases them), a quantity surveyor (reads them) and a site
// engineer (no access); the resources priced in the library and one work item, written straight into the run's throw-away database like the other rate specs do.
export async function analysesCompany(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = { est: `${t}-est`, dir: `${t}-dir`, qs: `${t}-qs`, se: `${t}-se` };
  people(c, [[u.est, ['EST'], 'Esha Estimator'], [u.dir, ['DIR'], 'Dev Director'], [u.qs, ['QS'], 'Qadir Surveyor'], [u.se, ['SE'], 'Seema Engineer']]);
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'RAL', 'Rate list test', 'RAL', '[]', '[]', 'EST', 'ACTIVE')").run(c).lastInsertRowid);
  const item = (ic, name, type, uom) => Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, search_text) VALUES (?, ?, ?, ?, ?, ?, '2026-01-01', 'ACTIVE', ?)").run(c, `${code}-${ic}`, name, type, cat, uom, name.toLowerCase()).lastInsertRowid);
  const it = { cement: item('CEM', 'Cement OPC 53', 'MATERIAL', 'MT'), sand: item('SND', 'Coarse sand', 'MATERIAL', 'CUM'), mason: item('MSN', 'Mason', 'LABOUR', 'DAY'), m25: item('M25', 'RCC M25 in superstructure', 'WORK_ITEM', 'CUM'), brick: item('BRK', 'Brick masonry in CM 1:6', 'WORK_ITEM', 'CUM') };
  db.close();
  for (const [i, v, uom] of [[it.cement, '7200', 'MT'], [it.sand, '1850', 'CUM'], [it.mason, '950', 'DAY']]) await api(request, c, 'EST', u.est, 'post', '/mdm/resource-rates', { itemId: i, rate: v, uom, basis: 'MARKET_SURVEY', effectiveFrom: '2026-01-01' });
  const lines = [{ itemId: it.cement, uom: 'MT', qty: '0.4' }, { itemId: it.sand, uom: 'CUM', qty: '0.45' }, { itemId: it.mason, uom: 'DAY', qty: '0.1' }];
  /** One analysis; `submit` sends it for release. */
  const analysis = (b) => api(request, c, 'EST', u.est, 'post', '/mdm/analyses', { basisQty: '1', basisUom: 'CUM', lines, ...b });
  /** The director releases a submitted analysis. */
  const release = async (id) => {
    const a = await api(request, c, 'EST', u.est, 'get', `/mdm/analyses/${id}`);
    const task = (await api(request, c, 'DIR', u.dir, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === a.instanceId);
    await api(request, c, 'DIR', u.dir, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked the components' });
  };
  return { c, u, it, lines, analysis, release };
}
