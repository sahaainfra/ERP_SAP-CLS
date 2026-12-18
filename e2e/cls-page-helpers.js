import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { expect } from '@playwright/test';

// Shared set-up for the P120-P125 page checks (development-header mode, port 3100): a company, people, a browser for a role, and the overflow, touch-target and axe checks every page runs at three sizes.
export const SIZES = [[1280, 800], [768, 1024], [360, 740]];
export const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
export function watch(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|status of (400|401|403|404|409|410|422|429)|WebSocket|socket\.io|ERR_INTERNET_DISCONNECTED|Cannot reach the server/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}
// The CI shard shares a loopback address. Only synthetic setup may wait for
// the server's window. Reuse the exact same idempotency key on a retry.
async function send(request, method, path, options, setup = false) {
  let res = await request[method](`/api/v1${path}`, options);
  for (let attempt = 0; setup && res.status() === 429 && attempt < 2; attempt++) {
    const seconds = Number(res.headers()['retry-after']);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 60) break;
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    res = await request[method](`/api/v1${path}`, options);
  }
  return res;
}
const call = async (request, c, roles, user, method, path, data, ok, setup) => {
  const res = await send(request, method, path, { headers: H(roles, c, user), data }, setup);
  if (ok) expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
  return ok ? (await res.json()).data : res;
};
export const api = (request, c, roles, user, method, path, data, ok = true) =>
  call(request, c, roles, user, method, path, data, ok, ok && user === 'e2e-setup');
// Seed builders sometimes need the synthetic maker's identity to create their fixtures.
export const seedApi = (request, c, roles, user, method, path, data) =>
  call(request, c, roles, user, method, path, data, true, true);
export async function company(request, code) {
  const id = (await api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code, legalName: `${code} Infra Pvt Ltd`, shortName: code })).id;
  const get = await send(request, 'get', '/core/company-settings', { headers: H('SYSADM', id, 'e2e-setup') }, true);
  expect(get.status(), 'company settings lookup remained rate-limited').not.toBe(429);
  const version = get.ok() ? (await get.json()).data?.version : undefined;
  await api(request, id, 'SYSADM', 'e2e-setup', 'put', '/core/company-settings', { legalName: `${code} Infra Pvt Ltd`, reason: 'initial set-up', ...(version ? { version } : {}) });
  await api(request, id, 'SYSADM', 'e2e-setup', 'post', '/core/financial-years', { startDate: '2026-04-01' });
  await api(request, id, 'SYSADM', 'e2e-setup', 'post', '/core/number-series', { docType: 'SAMPLE_DOC', name: 'Sample documents', prefix: 'SMP', format: '{PREFIX}/{FY}/{SEQ:4}', resetRule: 'financial_year', reason: 'initial set-up' });
  return id;
}
/** People of the company, written straight into the run's throw-away database (the development-header mode has no sign-in to make them). */
export function people(c, list) {
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [name, roles, display] of list) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, name, display, JSON.stringify(roles), `${name}@example.com`);
  db.close();
}
/** Runs a statement on the run's database: used only to place synthetic events at chosen times. */
export function sql(statement, ...args) {
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const out = db.prepare(statement).run(...args);
  db.close();
  return out;
}
export const open = async (browser, info, c, roles, user, path, extra = {}) => {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, ...extra });
  const page = await context.newPage();
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: String(c) });
  if (path) await page.goto(path);
  return { page, context };
};
/** A headless browser has no microphone or camera: a silent tone and a blank picture stand in for them. */
export const fakeMedia = (page) => page.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = async (want) => {
    const ctx = new AudioContext(); const dest = ctx.createMediaStreamDestination(); ctx.createOscillator().connect(dest);
    const stream = new MediaStream(dest.stream.getAudioTracks());
    if (want?.video) { const cv = document.createElement('canvas'); cv.width = 320; cv.height = 240; cv.getContext('2d').fillRect(0, 0, 320, 240); cv.captureStream().getVideoTracks().forEach((t) => stream.addTrack(t)); }
    return stream;
  };
});
export const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
export const loadAxe = async (page) => page.evaluate(await readFile('node_modules/axe-core/axe.min.js', 'utf8'));
export const axeScan = async (root) => root.evaluate(async (node) => (await window.axe.run(node, {
  runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
})).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]));
/** Every visible target inside the page measures at least 44 by 44 CSS pixels. */
export const bigEnough = async (root, selector = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible') => {
  for (const target of await root.locator(selector).all()) {
    const box = await target.boundingBox();
    if (!box) continue;
    expect(Math.min(box.width, box.height), await target.evaluate((n) => n.outerHTML.slice(0, 140))).toBeGreaterThanOrEqual(44);
  }
};
/** The three sizes: no sideways scroll, big enough targets, no axe violation; a screenshot when CLS_CAPTURE names a folder. */
export async function everySize(page, root, name, { selector } = {}) {
  await loadAxe(page);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    await noOverflow(page);
    await bigEnough(root, selector);
    expect(await axeScan(root)).toEqual([]);
    if (process.env.CLS_CAPTURE) await page.screenshot({ path: `${process.env.CLS_CAPTURE}/${name}-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}
