// P764–P766: what the change to the vendor's quotation page (`/vendor-quote`), the vendor's order page (`/vendor-po`) and the partner portal (`/portal`)
// may not move, and the text it added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import enProc from '../src/shared/i18n/locales/en/proc.js';
import hiProc from '../src/shared/i18n/locales/hi/proc.js';
import { portalLabel } from '../src/client/modules/portal/labels.js';

const holes = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const quote = readFileSync('src/client/modules/proc/VendorQuotePage.jsx', 'utf8');
const order = readFileSync('src/client/modules/proc/VendorPoPage.jsx', 'utf8');
const portal = readFileSync('src/client/modules/portal/Portal.jsx', 'utf8');
const failure = readFileSync('src/client/modules/portal/failure.js', 'utf8');
const app = readFileSync('src/client/App.jsx', 'utf8');
const main = readFileSync('src/client/main.jsx', 'utf8');
const css = readFileSync('src/client/styles.css', 'utf8');
const portalCss = readFileSync('src/client/modules/portal/portal.css', 'utf8');
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
const en = Object.fromEntries(flat(enProc));
const hi = Object.fromEntries(flat(hiProc));

test('P764–P765 every key the two vendor pages ask for is in English and Hindi with the same blanks', () => {
  for (const [source, area, least] of [[quote, 'vendorQuote', 50], [order, 'vendorPo', 60]]) {
    const keys = [...new Set([...source.matchAll(new RegExp(`'(${area}\\.\\w+)'`, 'g'))].map((m) => m[1]))];
    assert.ok(keys.length >= least, `${area}: ${keys.length}`);
    for (const k of keys) {
      assert.ok(en[k], `en.proc.${k}`);
      assert.ok(hi[k], `hi.proc.${k}`);
      assert.deepEqual(holes(hi[k]), holes(en[k]), k);
    }
  }
  assert.equal(en['vendorQuote.title'], 'Send your quotation - ERP');
  assert.equal(en['vendorPo.titleOf'], '{docNo} - Your purchase order - ERP');
  // the browser's prompt is gone: the reason for not quoting is asked on the page
  assert.doesNotMatch(quote, /window\.prompt/);
});

test('P764–P765 the link stays the proof: the same addresses, the same requests, and a link without its token is never sent', () => {
  assert.match(app, /pathname === '\/vendor-quote'\) return <Suspense.*?><VendorQuotePage \/>/);
  assert.match(app, /pathname === '\/vendor-po'\) return <Suspense.*?><VendorPoPage \/>/);
  for (const source of [quote, order]) {
    assert.match(source, /const token = \(\) => new URLSearchParams\(window\.location\.search\)\.get\('token'\) \?\? '';/);
    assert.match(source, /if \(!token\(\)\) \{ setGone\(t\('vendor(Quote|Po)\.incomplete'\)\); setView\('gone'\); return; \}/);
  }
  // the bodies the server checks are the ones sent before the change
  assert.match(quote, /vq\.submit\(token\(\), \{ quoteRef: f\.quoteRef\.trim\(\) \|\| null, validUntil: f\.validUntil, deliveryDays: Number\(f\.deliveryDays \|\| 0\), paymentTerms: f\.paymentTerms\.trim\(\) \|\| null, freightTerms: f\.freightTerms\.trim\(\) \|\| null, gstInclusive: f\.gstInclusive, deviations: f\.deviations\.trim\(\) \|\| null,/);
  assert.match(quote, /lines: rows\.filter\(\(r\) => r\.rate !== ''\)\.map\(\(r\) => \(\{ rfqLineId: r\.rfqLineId, offeredQty: num\(r\.offeredQty\), rate: Number\(r\.rate\),/);
  assert.match(quote, /vq\.decline\(token\(\), reason\.trim\(\) \|\| null\)/);
  assert.match(quote, /vq\.ask\(token\(\), question\.trim\(\)\)/);
  assert.match(order, /vpo\.ack\(token\(\), note\.trim\(\) \|\| null\)/);
  assert.match(order, /vpo\.dispatch\(token\(\), \{ dispatchDate: f\.dispatchDate, expectedArrival: f\.expectedArrival \|\| undefined, vehicleNo: f\.vehicleNo \|\| null, ewayBillNo: f\.ewayBillNo \|\| null, vendorInvoiceNo: f\.vendorInvoiceNo \|\| null, lrNo: f\.lrNo \|\| null, lines \}\)/);
  assert.match(order, /vpo\.milestone\(tk, m\.id, \{ forecastDate: e\.forecastDate \?\? m\.forecastDate \?\? null, actualDate: e\.actualDate \?\? m\.actualDate \?\? null, remarks: e\.remarks \?\? m\.remarks \?\? null \}\)/);
  // the old comparison that could never be true is gone
  assert.doesNotMatch(order, /!info\.status === /);
});

test('P764–P766 a request that could not be made is told apart from an answer, and a button keeps the focus while it works', () => {
  // P768: the portal's rule lives in failure.js, shared with its workspaces, and 429 is said as too many attempts rather than as no connection
  assert.match(failure, /export const unreachable = \(err\) => !err\?\.status \|\| err\.status >= 500;/);
  assert.match(failure, /export const passing = \(err\) => unreachable\(err\) \|\| err\.status === 429;/);
  for (const source of [quote, order, portal]) {
    if (source !== portal) assert.match(source, /const passing = \(err\) => !err\?\.status \|\| err\.status === 429 \|\| err\.status >= 500;/);
    assert.match(source, /aria-busy/);
    assert.doesNotMatch(source, /\sdisabled=\{/);
    assert.doesNotMatch(source, /style=\{\{/);
  }
  assert.match(quote, /<main id="main" className="vendor-page"/);
  assert.match(order, /<main id="main" className="vendor-page"/);
  assert.match(portal, /className="portal-form" noValidate/);
  assert.doesNotMatch(portal, /\srequired\b/);
});

test('P766 the portal keeps its entry, its invitation handling and one idempotency key per distinct request', () => {
  assert.match(main, /const invitationToken = new URLSearchParams\(window\.location\.hash\.slice\(1\)\)\.get\('invite'\);/);
  // the token still leaves the address bar; P767 resets an address under /portal/ to the alias at the same time
  assert.match(main, /if \(invitationToken \|\| strayed\) window\.history\.replaceState\(invitationToken \? \{ portalInvitation: true \} : null, '', home\);/);
  assert.match(portal, /if \(request\.current\?\.contents !== contents\) request\.current = \{ contents, key: crypto\.randomUUID\(\) \};/);
  assert.match(portal, /'Idempotency-Key': request\.current\.key/);
  assert.match(portal, /api\.post\('\/portal\/invitation', \{ token: invitationToken \}\)/);
  assert.match(portal, /token: invitationToken, password, code, termsVersion: invitation\.termsVersion,/);
  // a session the server no longer knows goes back to signing in: its token is forgotten with what it showed
  assert.match(portal, /if \(err\?\.status === 401 && session\) \{\s+sessionEnded\(\);/);
  assert.match(portal, /function sessionEnded\(\) \{\s+forget\(\);\s+setEnded\(true\);/);
  assert.match(portal, /function forget\(\) \{\s+setSession\(null\);\s+setProfile\(null\);/);
});

test('P766 every new portal label reads in Hindi and Telugu', () => {
  const labels = [...portal.matchAll(/\bt\('([^']+)'\)/g)].map((m) => m[1]);
  for (const m of portal.matchAll(/\[\(v[^\]]*?, '([^']+)'\]/g)) labels.push(m[1]);
  assert.ok(labels.length >= 40, String(labels.length));
  for (const label of new Set(labels)) {
    assert.notEqual(portalLabel('hi', label), label, `hi: ${label}`);
    assert.notEqual(portalLabel('te', label), label, `te: ${label}`);
  }
});

test('P764–P766 the styles stay inside the pages and use the tokens', () => {
  const block = css.slice(css.indexOf('/* P764–P765'), css.indexOf('.vendor-ask {'));
  assert.ok(block.length > 100);
  assert.match(css, /\.vendor-page \.btn \{[^}]*min-block-size: var\(--erp-target-large\)/);
  for (const line of block.split('\n').filter((l) => l.includes('{'))) assert.match(line, /^\.vendor-/, line);
  const own = portalCss.slice(portalCss.indexOf('/* P766'));
  assert.ok(own.length > 100);
  for (const text of [block, own]) assert.doesNotMatch(text.split('\n').filter((l) => !l.startsWith('/*')).join('\n'), /#[0-9a-f]{3,6}\b|\b\d+px/i);
  for (const line of own.split('\n').filter((l) => l.includes('{'))) assert.match(line, /^\.portal-/, line);
});
