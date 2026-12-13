// P757–P758: what the change to the shell's entry and the sign-in gate may not move, and the text it added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGUAGE_NAMES, STRINGS } from '../src/client/modules/iam/strings.js';
import { clearSession, sessionEnd, setSession, signOut, signedInUser } from '../src/client/platform/api/auth.js';
import { landsOnField } from '../src/shared/device/breakpoints.js';
import en from '../src/shared/i18n/locales/en/shell.js';
import hi from '../src/shared/i18n/locales/hi/shell.js';
import te from '../src/shared/i18n/locales/te/shell.js';

const holes = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('P758 the sign-in screen has the same text in English and Hindi, with the same blanks', () => {
  assert.deepEqual(Object.keys(STRINGS.hi).sort(), Object.keys(STRINGS.en).sort());
  for (const key of Object.keys(STRINGS.en)) assert.deepEqual(holes(STRINGS.hi[key]), holes(STRINGS.en[key]), key);
  for (const key of ['missing', 'tooShort', 'pinForm', 'signingIn', 'working', 'youSignedOut', 'passwordChanged']) assert.ok(STRINGS.en[key] && STRINGS.hi[key], key);
  // the notice for a session that ended keeps its first words, which an administrator's forced sign-out is known by (e2e/signin.spec.js)
  assert.match(STRINGS.en.signedOut, /^You were signed out\. Sign in again/);
  assert.notEqual(STRINGS.en.youSignedOut, STRINGS.en.signedOut);
  // each language is offered in its own words, so the way back to English reads "English" on the Hindi screen
  assert.deepEqual(LANGUAGE_NAMES, { en: 'English', hi: 'हिन्दी' });
  // a refusal never says which part was wrong: the client's checks are about empty or short fields only
  for (const key of ['missing', 'tooShort', 'pinForm']) assert.doesNotMatch(STRINGS.en[key], /exist|disabled|locked|wrong|unknown/i, key);
});

test('P757 the recovery screen has its text in English, Hindi and Telugu', () => {
  const table = (m) => m.default ?? m;
  for (const key of ['app.couldNotReachThe', 'app.unreachableBody', 'app.offlineBody', 'app.retrying', 'app.tryAgain', 'app.signOut']) {
    for (const [lang, m] of [['en', en], ['hi', hi], ['te', te]]) assert.ok(table(m)[key], `${lang} ${key}`);
  }
});

test('P757–P758 a session ended by the server and a sign-out by the person are told apart', async () => {
  setSession({ accessToken: 'a', user: { id: 1 } });
  clearSession();
  assert.equal(sessionEnd(), 'ended');
  assert.equal(signedInUser(), null);
  setSession({ accessToken: 'b', user: { id: 1 } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ data: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    await signOut().catch(() => {});
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(sessionEnd(), 'you');
  assert.equal(signedInUser(), null);
});

test('P757 the landing pages and the forms of the sign-in screen are kept', () => {
  // a field role lands on the field home; an office role on Home
  assert.equal(landsOnField(['SE']), true);
  assert.equal(landsOnField(['PM']), false);
  const app = readFileSync('src/client/App.jsx', 'utf8');
  assert.match(app, /findRoute\(onboarding \? '\/welcome' : field\.on && landsOnField\(s\?\.roles\) \? '\/field' : '\/home'\)/);
  assert.match(app, /useLegacyRedirect\(\{ ready: shellOn && migration\.on, go: toNewAddress \}\)/);
  // the recovery screen draws none of the person's pages, and keeps the development identity bar
  assert.match(app, /if \(!s\) return <Unreachable /);
  const login = readFileSync('src/client/modules/iam/pages/LoginPage.jsx', 'utf8');
  // every request the brief names is still made from the same place
  for (const path of ['/auth/mfa/enrol/begin', '/auth/captcha', '/auth/login', '/auth/mfa/verify', '/auth/mfa/send']) assert.ok(login.includes(`'${path}'`), path);
  // every form is checked here rather than by the browser, and every field can be marked
  assert.equal((login.match(/noValidate/g) ?? []).length, (login.match(/<form /g) ?? []).length);
  assert.equal((login.match(/<input name="(?!remember)/g) ?? []).length, (login.match(/\{\.\.\.marked\('/g) ?? []).length);
  assert.doesNotMatch(readFileSync('index.html', 'utf8'), /<title>Feature Flags/);
});
