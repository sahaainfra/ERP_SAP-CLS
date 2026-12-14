// P762–P763: what the change to the public verification page (`/verify` and `/verify/<code>`, VerifyPage, part 04.12) may not move, and the text it added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import enEng from '../src/shared/i18n/locales/en/eng.js';
import hiEng from '../src/shared/i18n/locales/hi/eng.js';

const holes = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const page = readFileSync('src/client/modules/eng/VerifyPage.jsx', 'utf8');
const api = readFileSync('src/client/platform/signatures/api.js', 'utf8');
const app = readFileSync('src/client/App.jsx', 'utf8');
const css = readFileSync('src/client/styles.css', 'utf8');

test('P762–P763 every key the page asks for, the status labels included, is in English and Hindi with the same blanks', () => {
  const keys = [...new Set([...page.matchAll(/'(verify\.[\w\u0900-\u097F]+)'/g)].map((m) => m[1]))];
  assert.ok(keys.length >= 40, String(keys.length));
  for (const k of keys) {
    assert.ok(enEng[k], `en.eng.${k}`);
    assert.ok(hiEng[k], `hi.eng.${k}`);
    assert.deepEqual(holes(hiEng[k]), holes(enEng[k]), k);
  }
  // the words people and the existing tests know are kept
  assert.equal(enEng['verify.genuine'], 'Genuine and current');
  assert.equal(enEng['verify.doNotRely'], 'Do not rely on this');
  assert.equal(enEng['verify.codeShape'], 'A code is 8 to 24 letters and digits, printed under the QR code.');
  assert.equal(enEng['verify.title'], 'Verify a document - ERP');
  // no status label or message is written into the page any more
  assert.doesNotMatch(page, /'Genuine and current'|'Not found'|'Superseded'|reference \$\{|data-label="/);
});

test('P762–P763 the check stays public: the same two requests with no session, both addresses lead to the page, the code keeps its shape', () => {
  assert.match(api, /const plain = async \(path, init\) => \{\n\s+const res = await fetch\(`\/api\/v1\/verify\/\$\{path\}`/);
  assert.doesNotMatch(api.slice(api.indexOf('const plain'), api.indexOf('export const verifyFile')), /x-company-id|x-user|authorization|credentials/i);
  assert.match(api, /export const verifyCode = \(code\) => plain\(encodeURIComponent\(code\)\);/);
  assert.match(api, /export const verifyFile = async \(code, file\) => plain\(`\$\{encodeURIComponent\(code\)\}\/file`, \{ method: 'POST'/);
  assert.match(app, /pathname === '\/verify' \|\| window\.location\.pathname\.startsWith\('\/verify\/'\)\) return <Suspense.*?><VerifyPage \/>/);
  assert.match(page, /const SHAPE = \/\^\[A-Z0-9\]\{8,24\}\$\/;/);
  assert.match(page, /c\.trim\(\)\.toUpperCase\(\)/);
  // the address follows a typed code without a new history entry; the file is compared with the code the result belongs to
  assert.match(page, /window\.history\.replaceState\(window\.history\.state, '', `\/verify\/\$\{value\}`\)/);
  assert.doesNotMatch(page, /pushState/);
  assert.match(page, /verifyFile\(state\.checked, file\)/);
});

test('P762–P763 a check that could not be made is told apart from an answer, and the button keeps the focus while it works', () => {
  assert.match(page, /const passing = \(err\) => !err\?\.status \|\| err\.status === 429 \|\| err\.status >= 500;/);
  assert.match(page, /if \(e\.status === 404\) next = \{ result: \{ found: false, status: 'UNKNOWN'/);
  assert.match(page, /aria-busy=\{state\.busy \? 'true' : undefined\}/);
  assert.doesNotMatch(page, /\sdisabled=\{/);
  assert.match(page, /<form className="srch-form" noValidate/);
});

test('P762–P763 the styles stay inside the page and use the tokens', () => {
  const block = css.slice(css.indexOf('/* P762–P763'), css.indexOf("[data-match='false']") + 1);
  assert.match(block, /\.verify-page \.btn \{[^}]*min-block-size: var\(--erp-target-min\)/);
  for (const line of block.split('\n').filter((l) => l.includes('{'))) assert.match(line, /^\.verify-/, line);
  assert.doesNotMatch(block.split('\n').filter((l) => !l.startsWith('/*')).join('\n'), /#[0-9a-f]{3,6}\b|\b(?!1px)\d+px/i); // a hairline border is the one length the ratchet allows
});
