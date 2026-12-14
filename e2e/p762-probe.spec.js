// Briefs P762–P763: the probe of the public verification page, `/verify` (P762) and `/verify/<code>` (P763), VerifyPage (part 04.12,
// W02 / M-ENG), on the development-header server (port 3100). Nobody is signed in: the page sends no session headers.
// Run before the change (P762_OUT=audit-reports/p762-p763/baseline) and after it (…/result).
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { cancel, content, document, supersede, switchOff, tamper, verifyCompany } from './p762-fixture.js';

const OUT = process.env.P762_OUT ?? 'test-results/p762-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const slow = (ms) => async (r) => { await new Promise((res) => { setTimeout(res, ms); }); await r.continue().catch(() => {}); };
const down = (r) => r.abort('internetdisconnected');
// waits for an answer on the page (networkidle alone returns at once when the page was already idle, so a reload could beat the answer)
const answered = (page) => page.locator('[data-testid="verify-result"], [data-testid="verify-error"], [data-testid="verify-unreachable"]').first().waitFor({ timeout: 10_000 }).catch(() => {});
const check = async (page, code) => { await page.getByTestId('verify-code').fill(code); await page.getByTestId('verify-code').press('Enter'); await answered(page); await settle(page); };
const pdf = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });

// [name, make(request, info, shared) → { path, ... }, steps(page, made, request, shared)?, early?, before(page)?]
const ENTRIES = [
  ['verify-fresh', async () => ({ path: '/verify' })],
  ['verify-empty', async () => ({ path: '/verify' }), async (page) => { await page.getByTestId('verify-code').press('Enter'); await page.waitForTimeout(300); }],
  ['verify-short', async () => ({ path: '/verify' }), async (page) => { await check(page, 'xx'); }],
  ['verify-typed', async (rq, i, s) => ({ path: '/verify', doc: await document(rq, s.h) }), async (page, m) => { await check(page, m.doc.code); }],
  ['verify-typed-refresh', async (rq, i, s) => ({ path: '/verify', doc: await document(rq, s.h) }), async (page, m) => { await check(page, m.doc.code); await page.reload(); await settle(page); }],
  ['verify-unknown', async () => ({ path: '/verify' }), async (page) => { await check(page, 'ABCDEFGHJKLM'); }],
  ['verify-busy', async (rq, i, s) => ({ path: '/verify', doc: await document(rq, s.h) }), async (page, m) => {
    await page.route('**/api/v1/verify/*', slow(2500)); await page.getByTestId('verify-code').fill(m.doc.code); await page.getByTestId('verify-code').press('Enter'); await page.waitForTimeout(500);
  }, true],
  ['verify-unreachable', async (rq, i, s) => ({ path: '/verify', doc: await document(rq, s.h) }), async (page, m) => { await page.route('**/api/v1/verify/*', down); await check(page, m.doc.code); }],
  ['verify-server-error', async (rq, i, s) => ({ path: '/verify', doc: await document(rq, s.h) }), async (page, m) => {
    await page.route('**/api/v1/verify/*', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'The service is unavailable.', correlationId: '00000000-0000-4000-8000-000000000503' } }) }));
    await check(page, m.doc.code);
  }],
  // P763: the address the QR code carries
  ['code-valid', async (rq, i, s) => { const d = await document(rq, s.h); return { path: `/verify/${d.code}`, doc: d }; }],
  ['code-refresh', async (rq, i, s) => { const d = await document(rq, s.h); return { path: `/verify/${d.code}`, doc: d }; }, async (page) => { await page.reload(); await settle(page); }],
  ['code-lowercase', async (rq, i, s) => { const d = await document(rq, s.h); return { path: `/verify/${d.code.toLowerCase()}`, doc: d }; }],
  ['code-unsigned', async (rq, i, s) => { const d = await document(rq, s.h, { sign: false }); return { path: `/verify/${d.code}`, doc: d }; }],
  ['code-superseded', async (rq, i, s) => { const d = await document(rq, s.h); await supersede(rq, s.h, d); return { path: `/verify/${d.code}`, doc: d }; }],
  ['code-cancelled', async (rq, i, s) => { const d = await document(rq, s.h); await cancel(rq, s.h, d); return { path: `/verify/${d.code}`, doc: d }; }],
  ['code-tampered', async (rq, i, s) => { const d = await document(rq, s.h); tamper(d); return { path: `/verify/${d.code}`, doc: d }; }],
  ['code-unknown', async () => ({ path: '/verify/ABCDEFGHJKLM' })],
  ['code-malformed', async () => ({ path: '/verify/xx' })],
  ['code-flag-off', async (rq, i, s) => { const d = await document(rq, s.off); switchOff(s.off); return { path: `/verify/${d.code}`, doc: d }; }],
  ['code-unreachable', async (rq, i, s) => { const d = await document(rq, s.h); return { path: `/verify/${d.code}`, doc: d }; }, null, false, (page) => page.route('**/api/v1/verify/*', down)],
  ['code-back', async (rq, i, s) => { const a = await document(rq, s.h); const b = await document(rq, s.h); return { path: `/verify/${a.code}`, doc: a, other: b }; }, async (page, m) => { await page.goto(`/verify/${m.other.code}`); await settle(page); await page.goBack(); await settle(page); }],
  ['file-match', async (rq, i, s) => { const d = await document(rq, s.h); return { path: `/verify/${d.code}`, doc: d, file: await content(rq, s.h, d) }; }, async (page, m) => { await page.getByTestId('verify-file').setInputFiles(pdf('po.pdf', m.file)); await settle(page); }],
  ['file-mismatch', async (rq, i, s) => { const d = await document(rq, s.h); const f = await content(rq, s.h, d); f[f.length - 20] ^= 1; return { path: `/verify/${d.code}`, doc: d, file: f }; }, async (page, m) => { await page.getByTestId('verify-file').setInputFiles(pdf('po-changed.pdf', m.file)); await settle(page); }],
  ['file-busy', async (rq, i, s) => { const d = await document(rq, s.h); return { path: `/verify/${d.code}`, doc: d, file: await content(rq, s.h, d) }; }, async (page, m) => {
    await page.route('**/api/v1/verify/*/file', slow(2500)); await page.getByTestId('verify-file').setInputFiles(pdf('po.pdf', m.file)); await page.waitForTimeout(500);
  }, true],
  ['file-offline', async (rq, i, s) => { const d = await document(rq, s.h); return { path: `/verify/${d.code}`, doc: d, file: await content(rq, s.h, d) }; }, async (page, m) => { await page.route('**/api/v1/verify/*/file', down); await page.getByTestId('verify-file').setInputFiles(pdf('po.pdf', m.file)); await settle(page); }],
];

test('P762–P763 probe of the public verification page', async ({ browser, request }, info) => {
  test.setTimeout(1_200_000);
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const shared = { h: await verifyCompany(request, info), off: await verifyCompany(request, info, `VO${size[0].toUpperCase()}`) };
  const report = {};
  for (const [name, make, steps, early, before] of ENTRIES) {
    const entry = { errors: [], requests: [] };
    const made = await make(request, info, shared).catch((e) => { entry.makeError = String(e.message).slice(0, 300); return null; });
    if (!made) { report[name] = entry; continue; }
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => entry.errors.push(String(e.message)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) entry.errors.push(m.text().slice(0, 200)); });
    page.on('request', (r) => { if (/\/api\/v1\/verify\//.test(r.url())) entry.requests.push(`${r.method()} ${r.url().replace(/^https?:\/\/[^/]+\/api\/v1/, '').replace(/\/[A-Z0-9]{8,24}(\/|$)/i, '/<code>$1')} ${Object.keys(r.headers()).filter((k) => /^(authorization|x-erp-user|x-erp-roles|x-erp-company)$/.test(k)).join(',')}`.trim()); });
    if (before) await before(page, made, shared);
    await page.goto(made.path); await settle(page);
    await page.getByRole('heading').first().waitFor({ timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(300);
    if (steps) await steps(page, made, request, shared).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
    if (!early) { await settle(page); await page.waitForTimeout(300); }
    entry.url = page.url().replace(/^https?:\/\/[^/]+/, '').replace(/\/[A-Z0-9]{8,24}$/i, '/<code>');
    entry.title = await page.title();
    entry.heading = (await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => '')).trim().slice(0, 80);
    entry.headings = await page.locator('main :is(h1, h2, h3)').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()} ${n.textContent.trim().slice(0, 50)}`));
    entry.status = await page.getByTestId('verify-result').getAttribute('data-status').catch(() => null);
    entry.text = (await page.locator('main').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
    entry.controls = await page.locator('main :is(button, a, input, select, textarea):visible').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 40)}${n.disabled ? ' (disabled)' : ''}${n.getAttribute('aria-disabled') === 'true' ? ' (aria-disabled)' : ''}`));
    entry.small = await page.locator('main :is(button, a, select, input, textarea, summary):visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 30)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
    entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 240)));
    entry.statusText = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => (n.getAttribute('aria-label') || n.textContent).trim().slice(0, 240)));
    entry.invalid = await page.locator('main [aria-invalid=true]').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()} described by ${n.getAttribute('aria-describedby') ?? '-'}`));
    entry.focused = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''}${a.dataset?.testid ? `@${a.dataset.testid}` : ''} ${(a.textContent ?? '').trim().slice(0, 30)}`.trim() : null; });
    entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await loadAxe(page); entry.axe = await axeScan(page.locator('body')).catch((e) => String(e.message).slice(0, 120));
    await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
    report[name] = entry;
    await context.close();
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBe(ENTRIES.length);
});
