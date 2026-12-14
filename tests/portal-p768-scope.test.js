// P768: the follow-ups to P764–P767 on the partner portal and the vendor links. What each change may do, and what it may not move: the token stays out
// of the address and of the browser's storage, the session stays in the page, and a request that could not be made is still told apart from an answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portalLabel } from '../src/client/modules/portal/labels.js';
import { passing, portalFailure, unreachable } from '../src/client/modules/portal/failure.js';
import en from '../src/shared/i18n/locales/en/proc.js';
import hi from '../src/shared/i18n/locales/hi/proc.js';

const read = (file) => readFileSync(file, 'utf8');
const main = read('src/client/main.jsx');
const portal = read('src/client/modules/portal/Portal.jsx');
const registration = read('src/client/modules/portal/VendorRegistration.jsx');
const workspaces = ['SupplierWorkspace', 'SubcontractorWorkspace', 'ClientWorkspace'].map((name) => [name, read(`src/client/modules/portal/${name}.jsx`)]);
const quote = read('src/client/modules/proc/VendorQuotePage.jsx');
const order = read('src/client/modules/proc/VendorPoPage.jsx');
const t = (label) => `[${label}]`;

test('P768 failure.js: no answer or a server failure is unreachable, 429 is too many attempts, and any other answer is the server\'s own', () => {
  for (const err of [null, undefined, {}, { status: 0 }, { status: 500 }, { status: 503 }]) assert.equal(unreachable(err), true, JSON.stringify(err));
  for (const err of [{ status: 400 }, { status: 401 }, { status: 404 }, { status: 409 }, { status: 429 }]) assert.equal(unreachable(err), false, JSON.stringify(err));
  assert.equal(passing({ status: 429 }), true);
  assert.equal(passing({ status: 404 }), false);
  assert.deepEqual(portalFailure({ status: 429, correlationId: 'c1' }, t), { status: 429, message: '[Too many attempts came from your connection. Wait a minute, then try again.]', correlationId: 'c1' });
  assert.deepEqual(portalFailure({ status: 0, correlationId: 'c2' }, t), { message: '[Could not reach the portal. Check your connection and try again.]', correlationId: 'c2' });
  const answer = { status: 404, message: 'Vendor registration is unavailable.' };
  assert.equal(portalFailure(answer, t), answer);
});

test('P768 each workspace hands a session the server no longer knows to the portal, and says any other failure in the portal\'s words', () => {
  for (const [name, source] of workspaces) {
    assert.match(source, /import \{ portalFailure \} from '\.\/failure\.js';/, name);
    assert.match(source, /const fail = \(err\) => \{ if \(err\?\.status === 401 && onSessionEnd\) \{ onSessionEnd\(\); return; \} setError\(portalFailure\(err, t\)\); \};/, name);
    assert.doesNotMatch(source, /setError\(err\)/, name);
    assert.match(portal, new RegExp(`<${name} [^>]*onSessionEnd=\\{sessionEnded\\} />`), name);
  }
  assert.match(portal, /function sessionEnded\(\) \{\s+forget\(\);\s+setEnded\(true\);\s+window\.history\.replaceState\(null, '', here\(\)\);/);
});

test('P768 each section has its own address; Back and Forward reopen sections only while signed in; the target is opened only if the account has it', () => {
  assert.match(portal, /window\.history\.pushState\(\{ portalSection: next \}, '', next === 'home' \? here\(\) : `\$\{here\(\)\}#\$\{next\}`\)/);
  assert.match(portal, /if \(push && next !== section\)/);
  assert.match(portal, /popped\.current = \(event\) => \{\s+if \(!profile\) return;/);
  assert.match(portal, /const next = sections\.some\(\(\[key\]\) => key === asked\) \? asked : 'home';/);
  assert.match(portal, /sectionsOf\(details\.data\)\.some\(\(\[key\]\) => key === asked\) \? asked : 'home'/);
  assert.match(portal, /window\.history\.replaceState\(\{ portalSection: target \}/);
  // a section name in the address is only letters and dashes: nothing else in the hash is read
  assert.match(portal, /return \/\^\[a-z\]\[a-z-\]\*\$\/\.test\(key\) \? key : null;/);
  // signing out drops the section's address with the session
  assert.match(portal, /forget\(\);\s+setEnded\(false\);\s+window\.history\.replaceState\(null, '', here\(\)\);/);
  // the session is still held in the page only
  assert.doesNotMatch(portal, /localStorage|sessionStorage/);
});

test('P768 an invitation page opened again: only that there was an invitation is kept in the page\'s history entry, never the token', () => {
  assert.match(main, /const invitationLost = !invitationToken && window\.history\.state\?\.portalInvitation === true;/);
  assert.match(main, /window\.history\.replaceState\(invitationToken \? \{ portalInvitation: true \} : null, '', home\);/);
  assert.doesNotMatch(main, /portalInvitation: invitationToken|portalInvitation: true, token/);
  assert.match(portal, /data-testid="portal-invitation-lost"/);
  // used, or left from its expired card: the flag goes, so a reload is a plain sign-in
  assert.equal((portal.match(/window\.history\.replaceState\(null, '', here\(\)\)/g) ?? []).length, 4);
  assert.equal((portal.match(/setLostInvitation\(false\)/g) ?? []).length, 2);
});

test('P768 the registration form is checked on the page, in the server\'s limits, and a second press is ignored', () => {
  assert.equal((registration.match(/className="portal-form" noValidate/g) ?? []).length, 2);
  assert.doesNotMatch(registration, /\srequired\b|\sminLength=|\sdisabled=\{/);
  for (const rule of ['companyCode: [LENGTH(1, 40)', 'legalName: [LENGTH(3, 160)', 'contactName: [LENGTH(2, 80)', 'address: [LENGTH(5, 300)', 'stateCode: [LENGTH(2, 3)']) assert.ok(registration.includes(rule), rule);
  assert.match(registration, /if \(pending\) return; \/\/ a second press while the first works is ignored/);
  assert.match(registration, /aria-invalid=\{problem \? 'true' : undefined\} aria-describedby=\{problem \? `reg-\$\{name\}-error` : undefined\}/);
  // one idempotency key per distinct registration, as before
  assert.match(registration, /if \(request\.current\?\.serialized !== serialized\) request\.current = \{ serialized, receipt: newReceipt\(\) \};/);
  assert.match(registration, /'Idempotency-Key': current\.receipt/);
});

test('P768 the vendor links say too many attempts as such, and a lost connection as before', () => {
  for (const [name, source, prefix] of [['quote', quote, 'vendorQuote'], ['order', order, 'vendorPo']]) {
    assert.match(source, /const tooMany = \(err\) => err\?\.status === 429;/, name);
    assert.match(source, /const passing = \(err\) => !err\?\.status \|\| err\.status === 429 \|\| err\.status >= 500;/, name);
    assert.match(source, new RegExp(`t\\(limited \\? '${prefix}\\.tooMany' : '${prefix}\\.unreachable'\\)`), name);
    assert.match(source, new RegExp(`t\\(limited \\? '${prefix}\\.titleTooMany' : '${prefix}\\.titleUnreachable'\\)`), name);
    for (const key of ['tooMany', 'titleTooMany']) {
      assert.ok(en[`${prefix}.${key}`], `${prefix}.${key} en`);
      assert.ok(hi[`${prefix}.${key}`] && hi[`${prefix}.${key}`] !== en[`${prefix}.${key}`], `${prefix}.${key} hi`);
    }
  }
});

test('P768 every new portal label reads in Hindi and Telugu', () => {
  for (const label of [
    'Too many attempts came from your connection. Wait a minute, then try again.',
    'This page was opened again, so your invitation is no longer on it. To set up your account, open the link in your invitation message again.',
    'Enter the ERP company code you were given.', 'Enter the legal business name, at least 3 characters.', 'Enter the contact name, at least 2 characters.',
    'Enter an email address, such as name@example.com.', 'Enter the registered address, at least 5 characters.', 'Enter the state code of 2 or 3 characters.',
    'Enter the access receipt you were given when you registered.',
  ]) {
    assert.ok(portal.includes(label) || registration.includes(label) || read('src/client/modules/portal/failure.js').includes(label), label);
    assert.notEqual(portalLabel('hi', label), label, `hi ${label}`);
    assert.notEqual(portalLabel('te', label), label, `te ${label}`);
  }
});
